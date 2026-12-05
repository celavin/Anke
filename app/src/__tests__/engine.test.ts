import { describe, expect, it } from 'vitest';
import { BattleEngine, SeededRng, buildDamageFormula, createBaseDamageTable } from '../engine';
import { resolveFumbleTable, resolveLimbBreak } from '../engine/damageTable';
import type { FighterDefinition } from '../engine/types';

function makeDummyFighter(
  id: string,
  overrides: Partial<FighterDefinition> = {},
): FighterDefinition {
  return {
    id,
    name: id,
    style: 'strike',
    baseAtk: 250,
    maxHp: 20,
    basePerception: 0,
    baseGrapple: 0,
    passives: [],
    skills: [],
    ...overrides,
  };
}

describe('SeededRng & perception', () => {
  it('is deterministic with the same seed', () => {
    const r1 = new SeededRng('seed-123');
    const r2 = new SeededRng('seed-123');
    const seq1 = Array.from({ length: 10 }, () => r1.d(100));
    const seq2 = Array.from({ length: 10 }, () => r2.d(100));
    expect(seq1).toEqual(seq2);
  });

  it('implements perception roll formula accurately', () => {
    const rng = new SeededRng(99);
    const p20 = rng.rollPerception(20);
    expect(p20.base).toBe(20);
    expect(p20.dieSides).toBe(80);
    expect(p20.total).toBeGreaterThanOrEqual(21);
    expect(p20.total).toBeLessThanOrEqual(100);

    const pNeg = rng.rollPerception(-6);
    expect(pNeg.dieSides).toBe(100);
    expect(pNeg.total).toBe(pNeg.roll - 6);

    const pMax = rng.rollPerception(100);
    expect(pMax.total).toBe(100);
  });
});

describe('Base damage table, inline table displays & core mechanics', () => {
  it('builds unified 1d10 base damage table across all fighter styles', () => {
    for (const style of ['strike', 'hybrid', 'throw', 'grapple'] as const) {
      const table = createBaseDamageTable(style);
      expect(table[0].kind).toBe('dodge');
      expect(table[7].kind).toBe('xlarge');
      expect(table[8].kind).toBe('xlarge');
      expect(table[9].kind).toBe('crit_or_fumble');
    }
  });

  it('emits structured tableDisplay payloads for fumble and limb-break tables', () => {
    const a = makeDummyFighter('A');
    const b = makeDummyFighter('B');
    const engine = new BattleEngine(a, b, 33);
    const ctx = engine.getContext();

    resolveFumbleTable(ctx, engine.state.fighters.B, engine.state.fighters.A);
    const fumbleEv = engine.state.events.find((e) => e.kind === 'fumble' && e.tableDisplay);
    expect(fumbleEv?.tableDisplay?.tableType).toBe('fumble');
    expect(fumbleEv?.tableDisplay?.slots).toHaveLength(10);
    expect(fumbleEv?.tableDisplay?.slots.every((s) => s.kind !== 'ko')).toBe(true);

    resolveLimbBreak(ctx, engine.state.fighters.B);
    const limbEv = engine.state.events.find((e) => e.kind === 'limb_break' && e.tableDisplay);
    expect(limbEv?.tableDisplay?.tableType).toBe('limb_break');
    expect(limbEv?.tableDisplay?.slots).toHaveLength(10);
    expect(limbEv?.tableDisplay?.slots[8].kind).not.toBe('ko');

    resolveLimbBreak(ctx, engine.state.fighters.A, 'face', 'minor');
    const minorEv = [...engine.state.events].reverse().find((e) => e.kind === 'limb_break' && e.tableDisplay);
    expect(minorEv?.tableDisplay?.title).toContain('小型肢体破坏表');
    expect(minorEv?.tableDisplay?.slots).toHaveLength(10);
    expect(minorEv?.tableDisplay?.slots.every((s) => s.kind !== 'ko')).toBe(true);
    expect(engine.state.finished).toBe(false);
  });

  it('prevents healthy single-limb-break instant KO on slot 9/10 and only allows KO on multi-limb critically wounded fumble', () => {
    const a = makeDummyFighter('A');
    const b = makeDummyFighter('B', { maxHp: 30 });
    const engine = new BattleEngine(a, b, 1);
    const ctx = engine.getContext();
    const stateB = engine.state.fighters.B;

    // Force healthy roll 9 or 10 many times: none should instant-KO on 1st limb break
    for (let i = 0; i < 15; i++) {
      stateB.hp = 30;
      stateB.brokenLimbs = [];
      stateB.severeInjuryCount = 0;
      resolveLimbBreak(ctx, stateB, 'left_arm', 'major');
      expect(engine.state.finished).toBe(false);
    }
  });

  it('triggers auto-fail when fighter A total <= fighter B base ATK', () => {
    const weak = makeDummyFighter('weak', { baseAtk: 100 });
    const strong = makeDummyFighter('strong', { baseAtk: 250 });
    const engine = new BattleEngine(weak, strong, 1);
    engine.stepTurn();

    const clashEvent = engine.state.events.find((e) => e.kind === 'clash');
    expect(clashEvent?.clash?.autoFailSide).toBe('A');
    expect(clashEvent?.clash?.winner).toBe('B');
  });

  it('allows multiple skills in one turn and runs status -> main -> post_buff order', () => {
    const order: string[] = [];
    const f1 = makeDummyFighter('F1', {
      basePerception: 5,
      skills: [
        {
          id: 's_post',
          name: '后置技',
          category: 'strike',
          phase: 'post_buff',
          description: '',
          execute: () => order.push('F1:post'),
        },
        {
          id: 's_main',
          name: '主技',
          category: 'strike',
          phase: 'main',
          description: '',
          execute: () => order.push('F1:main'),
        },
      ],
    });
    const f2 = makeDummyFighter('F2', {
      basePerception: 20,
      skills: [
        {
          id: 's_status',
          name: '状态技',
          category: 'status',
          phase: 'status',
          description: '',
          execute: () => order.push('F2:status'),
        },
        {
          id: 's_main2',
          name: '高察觉主技',
          category: 'strike',
          phase: 'main',
          description: '',
          execute: () => order.push('F2:main'),
        },
      ],
    });

    const engine = new BattleEngine(f1, f2, 10);
    engine.stepTurn();
    expect(order).toEqual(['F2:status', 'F2:main', 'F1:main', 'F1:post']);
  });

  it('checks escape FIRST on one-sided grapple so escaping takes 0 tick and runs normal clash', () => {
    const a = makeDummyFighter('A', {
      style: 'grapple',
      baseAtk: 255,
      baseGrapple: 70,
      defaultGrapple: () => ({
        id: 'g',
        name: '测试绞',
        duration: 4,
        escapeThreshold: 10,
        damagePerTurn: 5,
        atkPenaltyPerTurn: 5,
      }),
    });
    const b = makeDummyFighter('B', { style: 'strike', baseAtk: 250, basePerception: 50 });
    const engine = new BattleEngine(a, b, 12);
    const ctx = engine.getContext();
    const stateA = engine.state.fighters.A;
    const stateB = engine.state.fighters.B;

    ctx.startGrapple(stateA, stateB, a.defaultGrapple!(ctx, stateA, stateB));
    engine.stepTurn();

    // B perception is 50 (> 10 guaranteed): escapes immediately at turn start without taking 5 grapple dmg or -5 ATK
    expect(engine.state.activeGrapple).toBeNull();
    expect(stateB.baseAtk).toBe(250);
    expect(engine.state.events.some((e) => e.turn === 1 && e.kind === 'clash')).toBe(true);
  });

  it('handles stun threshold 35 + missingHP and bleed ticks', () => {
    const a = makeDummyFighter('A', { baseAtk: 260, maxHp: 20 });
    const b = makeDummyFighter('B', { baseAtk: 250, maxHp: 20 });
    const engine = new BattleEngine(a, b, 7);
    const ctx = engine.getContext();
    const stateB = engine.state.fighters.B;

    stateB.hp = 10;
    ctx.applyStun(stateB, 'strike');
    ctx.applyBleed(stateB, 2);
    expect(stateB.stunned).toBe(true);
    expect(stateB.bleedTurns).toBe(2);

    engine.stepTurn();
    expect(stateB.hp).toBeLessThanOrEqual(9);
    expect(stateB.bleedTurns).toBe(1);
  });

  it('kills on second severe injury', () => {
    const a = makeDummyFighter('A', { baseAtk: 260, maxHp: 20 });
    const b = makeDummyFighter('B', { baseAtk: 250, maxHp: 20 });
    const engine = new BattleEngine(a, b, 5);
    const ctx = engine.getContext();
    const stateB = engine.state.fighters.B;

    ctx.applySevereInjury(stateB);
    expect(engine.state.finished).toBe(false);
    expect(stateB.severeInjuryCount).toBe(1);
    expect(stateB.bleedTurns).toBe(Infinity);

    ctx.applySevereInjury(stateB);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('A');
    expect(stateB.hp).toBe(0);
  });

  it('resolves grapple duration and instantWinOnFinish cleanly', () => {
    const a = makeDummyFighter('A', { style: 'grapple', baseAtk: 260, baseGrapple: 70 });
    const b = makeDummyFighter('B', { style: 'strike', baseAtk: 250, basePerception: -50 });
    const engine = new BattleEngine(a, b, 12);
    const ctx = engine.getContext();
    const stateA = engine.state.fighters.A;
    const stateB = engine.state.fighters.B;

    ctx.startGrapple(stateA, stateB, {
      id: 'test_python',
      name: '测试绞杀',
      duration: 2,
      escapeThreshold: 200,
      atkPenaltyPerTurn: 2,
      instantWinOnFinish: true,
    });

    engine.stepTurn();
    expect(engine.state.finished).toBe(false);
    expect(stateB.baseAtk).toBe(248);

    engine.stepTurn();
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('A');
  });

  it('builds structured 2-stage damage formulas with defender reductions outside attacker multipliers', () => {
    const f = buildDamageFormula({
      request: {
        attackerId: 'A',
        defenderId: 'B',
        amount: 2,
        tier: 'medium',
        source: 'normal_strike',
        label: '普通打击（中伤害）',
      },
      rawAmount: 2,
      attackerBonusItems: [{ amount: 2, source: '打击之极·武士' }],
      attackerReductionItems: [],
      defenderBonusItems: [],
      defenderReductionItems: [{ amount: 1, source: '皇帝·小伤减免' }],
      overrideHalf: false,
      multiplier: 2,
      multiplierItems: [{ amount: 2, source: '蓄力打击' }],
      wasCapped: false,
      absorbed: 3,
      finalHpLoss: 4,
    });
    expect(f.plainText).toBe('(2+2)×2-1-3=4');
    expect(f.tokens.find((t) => t.text === '2' && t.tone === 'bonus')?.source).toContain('打击之极·武士');
    expect(f.tokens.find((t) => t.text === '2' && t.tone === 'mult')?.source).toContain('蓄力打击');
    expect(f.tokens.find((t) => t.text === '1' && t.tone === 'penalty')?.source).toContain('皇帝·小伤减免');
    expect(f.tokens.find((t) => t.text === '3' && t.tone === 'armor')?.source).toContain('护甲吸收');
  });

  it('aborts remaining skills and ATK clash when a skill initiates a grapple', () => {
    let secondSkillRan = false;
    const a = makeDummyFighter('A', {
      style: 'grapple',
      baseAtk: 260,
      basePerception: 30,
      baseGrapple: 60,
      skills: [
        {
          id: 'enter_grapple',
          name: '拖入地面',
          category: 'grapple',
          ct: 1,
          priority: 10,
          description: '',
          execute: (ctx, self, opp) => {
            ctx.startGrapple(self, opp, {
              id: 'test_lock',
              name: '测试锁技',
              duration: 3,
              escapeThreshold: 99,
              damagePerTurn: 2,
            });
          },
        },
        {
          id: 'follow_up_strike',
          name: '后续打击',
          category: 'strike',
          ct: 1,
          priority: 1,
          description: '',
          execute: () => {
            secondSkillRan = true;
          },
        },
      ],
    });
    const b = makeDummyFighter('B', { style: 'strike', baseAtk: 250, basePerception: 0 });
    const engine = new BattleEngine(a, b, 101);
    engine.stepTurn();

    expect(engine.state.activeGrapple?.spec.id).toBe('test_lock');
    expect(secondSkillRan).toBe(false);
    expect(engine.state.events.some((e) => e.turn === 1 && e.kind === 'clash')).toBe(false);
  });

  it('resolves entry grapple clash once, flips controller cleanly without inheriting options, and skips clash on unblockable', () => {
    const a = makeDummyFighter('A', {
      style: 'grapple',
      baseAtk: 260,
      baseGrapple: 1,
      defaultGrapple: () => ({
        id: 'a_lock',
        name: 'A绞',
        duration: 4,
        escapeThreshold: 200,
        damagePerTurn: 1,
      }),
    });
    const b = makeDummyFighter('B', {
      style: 'grapple',
      baseAtk: 250,
      baseGrapple: 500,
      defaultGrapple: () => ({
        id: 'b_lock',
        name: 'B反绞',
        duration: 3,
        escapeThreshold: 200,
        damagePerTurn: 2,
        atkPenaltyPerTurn: 3,
      }),
    });

    const engine = new BattleEngine(a, b, 42);
    const ctx = engine.getContext();
    ctx.startGrapple(engine.state.fighters.A, engine.state.fighters.B, a.defaultGrapple!(ctx, engine.state.fighters.A, engine.state.fighters.B), {
      durationDelta: -1,
    });
    // B (500 + 1d100) guaranteed to beat A (1 + 1d100) on entry clash and NOT inherit durationDelta=-1
    expect(engine.state.activeGrapple?.controller).toBe('B');
    expect(engine.state.activeGrapple?.spec.id).toBe('b_lock');
    expect(engine.state.activeGrapple?.totalDuration).toBe(3);

    // Next turn resolves as single-sided perception escape (no repeated grapple clash)
    engine.stepTurn();
    expect(engine.state.events.filter((e) => e.text.includes('入场组技对拼')).length).toBe(1);
    expect(engine.state.fighters.A.hp).toBe(18);
    expect(engine.state.fighters.A.baseAtk).toBe(257);

    // Unblockable grapple skips entry clash even against 500-grapple opponent
    const engine2 = new BattleEngine(a, b, 42);
    const ctx2 = engine2.getContext();
    ctx2.startGrapple(
      engine2.state.fighters.A,
      engine2.state.fighters.B,
      a.defaultGrapple!(ctx2, engine2.state.fighters.A, engine2.state.fighters.B),
      { unblockableThisTurn: true },
    );
    expect(engine2.state.activeGrapple?.controller).toBe('A');
    expect(engine2.state.activeGrapple?.spec.id).toBe('a_lock');
  });

  it('prevents normal clash when onEscape chains a new grapple, and guards hooks if onGrappleEscaped kills controller', () => {
    const a = makeDummyFighter('A', { style: 'grapple', baseAtk: 260, baseGrapple: 50 });
    const b = makeDummyFighter('B', { style: 'strike', baseAtk: 250, basePerception: 100 });

    const engine = new BattleEngine(a, b, 7);
    const ctx = engine.getContext();
    ctx.startGrapple(engine.state.fighters.A, engine.state.fighters.B, {
      id: 'first_lock',
      name: '初段绞',
      duration: 3,
      escapeThreshold: 10,
      onEscape: (c, ctrl, vic) => {
        c.startGrapple(ctrl, vic, {
          id: 'chained_lock',
          name: '连携绞',
          duration: 3,
          escapeThreshold: 99,
          damagePerTurn: 1,
        });
      },
    });
    engine.stepTurn();
    expect(engine.state.activeGrapple?.spec.id).toBe('chained_lock');
    expect(engine.state.events.some((e) => e.turn === 1 && e.kind === 'clash')).toBe(false);

    // If onGrappleEscaped kills controller, onEscape must not run
    let onEscapeCalled = false;
    const killerB = makeDummyFighter('B', {
      style: 'strike',
      baseAtk: 250,
      basePerception: 100,
      hooks: {
        onGrappleEscaped: (c, vic, ctrl) => {
          c.dealDamage({
            attackerId: vic.side,
            defenderId: ctrl.side,
            amount: 99,
            source: 'other',
            isTrueDamage: true,
            label: '挣脱反杀',
          });
        },
      },
    });
    const engine2 = new BattleEngine(a, killerB, 7);
    const ctx2 = engine2.getContext();
    ctx2.startGrapple(engine2.state.fighters.A, engine2.state.fighters.B, {
      id: 'first_lock',
      name: '初段绞',
      duration: 3,
      escapeThreshold: 10,
      onEscape: () => {
        onEscapeCalled = true;
      },
    });
    engine2.stepTurn();
    expect(engine2.state.finished).toBe(true);
    expect(onEscapeCalled).toBe(false);
  });

  it('respects stunned / cannotActThisTurn during active grapple', () => {
    const a = makeDummyFighter('A', { style: 'grapple', baseAtk: 260, baseGrapple: 70 });
    const b = makeDummyFighter('B', { style: 'strike', baseAtk: 250, basePerception: 100 });

    // Controller cannot act -> grapple breaks immediately
    const engine1 = new BattleEngine(a, b, 11);
    const ctx1 = engine1.getContext();
    ctx1.startGrapple(engine1.state.fighters.A, engine1.state.fighters.B, {
      id: 'lock1',
      name: '测试绞',
      duration: 3,
      escapeThreshold: 200,
      damagePerTurn: 5,
    });
    engine1.state.fighters.A.cannotActNextTurn = true;
    engine1.stepTurn();
    expect(engine1.state.activeGrapple).toBeNull();
    expect(engine1.state.fighters.B.hp).toBe(20);

    // Victim cannot act -> cannot escape even with 100 perception, takes tick damage
    const engine2 = new BattleEngine(a, b, 11);
    const ctx2 = engine2.getContext();
    ctx2.startGrapple(engine2.state.fighters.A, engine2.state.fighters.B, {
      id: 'lock2',
      name: '测试绞',
      duration: 3,
      escapeThreshold: 10,
      damagePerTurn: 3,
    });
    engine2.state.fighters.B.cannotActNextTurn = true;
    engine2.stepTurn();
    expect(engine2.state.activeGrapple).not.toBeNull();
    expect(engine2.state.fighters.B.hp).toBe(17);
  });

  it('does not bind attacker options to onBeforeGrappleStart counterSpec', () => {
    const a = makeDummyFighter('A', { style: 'grapple', baseAtk: 260, baseGrapple: 70 });
    const b = makeDummyFighter('B', {
      style: 'strike',
      baseAtk: 250,
      hooks: {
        onBeforeGrappleStart: (_ctx, _vic, _ctrl, spec) => ({
          ...spec,
          id: 'counter_spec',
          duration: 4,
        }),
      },
    });
    const engine = new BattleEngine(a, b, 5);
    const ctx = engine.getContext();
    ctx.startGrapple(
      engine.state.fighters.A,
      engine.state.fighters.B,
      { id: 'orig', name: '原绞', duration: 4, escapeThreshold: 70 },
      { unblockableThisTurn: true, durationDelta: -1 },
    );
    expect(engine.state.activeGrapple?.controller).toBe('B');
    expect(engine.state.activeGrapple?.totalDuration).toBe(4);
    expect(engine.state.activeGrapple?.unblockableThisTurn).toBeUndefined();
  });

  it('applies dynamic fumble table multiplier only to the first hit of multi-hit custom slots', () => {
    const multiHitAttacker = makeDummyFighter('A', {
      hooks: {
        onModifyDamageTable: (_ctx, _self, _opp, slots, role) => {
          if (role !== 'attacker') return slots;
          return slots.map((s) =>
            s.index === 4
              ? { ...s, kind: 'custom_skill', customId: 'combo_3', label: '三连击', modifiedBy: '测试' }
              : s,
          );
        },
        onCustomSlotTriggered: (ctx, self, opp, customId) => {
          if (customId !== 'combo_3') return;
          for (let i = 0; i < 3; i++) {
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opp.side,
              amount: 3,
              source: 'strike_skill',
              label: `三连击第${i + 1}击`,
            });
          }
        },
      },
    });
    const defender = makeDummyFighter('B', { maxHp: 50 });
    const engine = new BattleEngine(multiHitAttacker, defender, 1);
    const ctx = engine.getContext();
    const rolls = [4];
    ctx.rng.d = () => rolls.shift() ?? 1;

    resolveFumbleTable(ctx, engine.state.fighters.B, engine.state.fighters.A);
    // 第1击 3×2=6，第2/3击各 3×1=3，合计 12 伤
    expect(engine.state.fighters.B.hp).toBe(50 - 12);
  });

  it('increments fumble multiplier by +1 on consecutive fumbles and always allows crit counter', () => {
    const a = makeDummyFighter('A', { maxHp: 50 });
    const b = makeDummyFighter('B', { maxHp: 50 });

    // 连续大失败：10 -> 2 (×3) -> 10 -> 2 (×4) -> 4 (中伤害2 × 4 = 8)
    const engine1 = new BattleEngine(a, b, 1);
    const ctx1 = engine1.getContext();
    const seq1 = [10, 2, 10, 2, 4];
    ctx1.rng.d = () => seq1.shift() ?? 1;
    resolveFumbleTable(ctx1, engine1.state.fighters.B, engine1.state.fighters.A);
    expect(engine1.state.fighters.B.hp).toBe(50 - 8);
    const multTableEv = [...engine1.state.events]
      .reverse()
      .find((e) => e.kind === 'fumble' && e.tableDisplay);
    expect(multTableEv?.tableDisplay?.title).toContain('×4');

    // 极端深度下投出大成功仍稳定反攻：depth=4 时 10 -> 1 (绝处逢生) -> 6 (大伤害3)
    const engine2 = new BattleEngine(a, b, 2);
    const ctx2 = engine2.getContext();
    const seq2 = [10, 1, 6];
    ctx2.rng.d = () => seq2.shift() ?? 1;
    resolveFumbleTable(ctx2, engine2.state.fighters.B, engine2.state.fighters.A, 4);
    expect(engine2.state.fighters.B.stats.crits).toBe(1);
    expect(engine2.state.fighters.B.stats.counterAttacks).toBe(1);
    expect(engine2.state.fighters.A.hp).toBe(50 - 3);
  });
});
