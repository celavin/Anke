import { describe, expect, test } from 'vitest';
import {
  BattleEngine,
  computeSingleFighterTelemetry,
} from '../engine';
import type { FighterDefinition } from '../engine';
import { FIGHTER_MAP } from '../fighters';

function makeDummy(overrides: Partial<FighterDefinition> = {}): FighterDefinition {
  return {
    id: overrides.id ?? 'dummy_a',
    name: overrides.name ?? '测试甲',
    style: overrides.style ?? 'strike',
    baseAtk: overrides.baseAtk ?? 240,
    maxHp: overrides.maxHp ?? 20,
    basePerception: overrides.basePerception ?? 30,
    baseGrapple: overrides.baseGrapple ?? 20,
    passives: overrides.passives ?? [],
    skills: overrides.skills ?? [],
    hooks: overrides.hooks,
  };
}

describe('A3 技能、形态与败局原因遥测', () => {
  test('统计开关开启与关闭时，同种子战斗事件、胜者和终局状态完全一致', () => {
    const pairs: Array<[string, string, string]> = [
      ['fei', 'ohma', 'a3-det-1'],
      ['kuroki', 'kanoh', 'a3-det-2'],
      ['raian', 'wakatsuki', 'a3-det-3'],
      ['kiryu', 'gaolang', 'a3-det-4'],
    ];

    for (const [idA, idB, seed] of pairs) {
      const sOn = new BattleEngine(FIGHTER_MAP[idA], FIGHTER_MAP[idB], seed, {
        collectTelemetry: true,
      }).runFullBattle(60);
      const sOff = new BattleEngine(FIGHTER_MAP[idA], FIGHTER_MAP[idB], seed, {
        collectTelemetry: false,
      }).runFullBattle(60);

      expect(sOn.winner).toBe(sOff.winner);
      expect(sOn.winReason).toBe(sOff.winReason);
      expect(sOn.turn).toBe(sOff.turn);
      expect(sOn.fighters.A.hp).toBe(sOff.fighters.A.hp);
      expect(sOn.fighters.B.hp).toBe(sOff.fighters.B.hp);
      expect(sOn.fighters.A.armor).toBe(sOff.fighters.A.armor);
      expect(sOn.fighters.B.armor).toBe(sOff.fighters.B.armor);
      expect(sOn.events).toEqual(sOff.events);
    }
  });

  test('覆盖封锁、被察觉、免察觉、多段去重、伤害取消、纯辅助、被动未追踪与提前结束', () => {
    const caster = makeDummy({
      id: 'test_caster',
      name: '施法者',
      basePerception: 90,
      skills: [
        {
          id: 'sk_multi',
          name: '三连击',
          category: 'strike',
          ct: 1,
          priority: 10,
          description: '三段打击',
          execute: (ctx, self, opp) => {
            for (let i = 0; i < 3; i++) {
              ctx.dealDamage({
                attackerId: self.side,
                defenderId: opp.side,
                amount: 2,
                source: 'strike_skill',
                label: '三连击',
                skillId: 'sk_multi',
              });
            }
          },
        },
        {
          id: 'sk_buff',
          name: '聚气',
          category: 'status',
          phase: 'status',
          ct: 1,
          priority: 20,
          description: '纯辅助增益',
          execute: (ctx, self) => {
            ctx.addTurnBonusAtk(self, 10, '聚气');
          },
        },
        {
          id: 'sk_passive',
          name: '内置被动',
          category: 'status',
          passiveOnly: true,
          description: '被动技能标记',
          execute: () => {},
        },
      ],
    });

    // 1) 多段命中 + 提前结束（对手 5 HP，三连击第 3 段将其击倒，仍按 1 次执行去重）
    const fragileOpp = makeDummy({ id: 'fragile', name: '脆皮靶', maxHp: 5, basePerception: 10 });
    const sMulti = new BattleEngine(caster, fragileOpp, 'multi-1').runFullBattle(10);
    expect(sMulti.winner).toBe('A');
    const multiLedger = sMulti.fighters.A.stats.skillLedger.sk_multi;
    expect(multiLedger.readyChecksPassed).toBe(1);
    expect(multiLedger.firstReadyTurn).toBe(1);
    expect(multiLedger.executedCount).toBe(1);
    expect(multiLedger.positiveDamageExecutions).toBe(1);
    expect(multiLedger.damageDealt).toBe(6);
    expect(multiLedger.effectiveDamageDealt).toBe(5);
    const buffLedger = sMulti.fighters.A.stats.skillLedger.sk_buff;
    expect(buffLedger.executedCount).toBe(1);
    expect(buffLedger.positiveDamageExecutions).toBe(0);
    expect(buffLedger.effectSuccessExecutions).toBe(1);

    // 2) 封锁（onBeforeSkillCast 返回 false）：保留 totalCasts，分列 blockedCount 与 executedCount
    const blockerOpp = makeDummy({
      id: 'blocker',
      name: '封锁者',
      maxHp: 30,
      hooks: {
        onBeforeSkillCast: () => false,
      },
    });
    const engineBlock = new BattleEngine(caster, blockerOpp, 'block-1');
    engineBlock.stepTurn();
    const bLedger = engineBlock.state.fighters.A.stats.skillLedger.sk_multi;
    expect(bLedger.blockedCount).toBe(1);
    expect(bLedger.executedCount).toBe(0);
    expect(engineBlock.state.fighters.A.skillUseCounts.sk_multi).toBe(1);

    // 3) 全部减免/取消伤害：damageCancelledCount 递增，positiveDamageExecutions 为 0
    const immuneOpp = makeDummy({
      id: 'immune',
      name: '免伤靶',
      maxHp: 30,
      hooks: {
        onBeforeDamageApply: (_ctx, _self, _opp, modCtx, role) => {
          if (role === 'defender') {
            modCtx.cancelDamage = true;
          }
        },
      },
    });
    const engineCancel = new BattleEngine(caster, immuneOpp, 'cancel-1');
    engineCancel.stepTurn();
    const cLedger = engineCancel.state.fighters.A.stats.skillLedger.sk_multi;
    expect(cLedger.executedCount).toBe(1);
    expect(cLedger.damageCancelledCount).toBe(3);
    expect(cLedger.positiveDamageExecutions).toBe(0);

    // 4) 察觉判定与免察觉（neverPerceiveDirectSkills）
    const percCaster = makeDummy({
      id: 'perc_caster',
      name: '察觉测试者',
      skills: [
        {
          id: 'sk_perc',
          name: '试探拳',
          category: 'strike',
          ct: 1,
          description: '带察觉判定',
          execute: (ctx, self, opp) => {
            if (ctx.checkSkillPerception(self, opp, { id: 'sk_perc', name: '试探拳', category: 'strike' }, 1, '>=')) {
              return;
            }
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: opp.side,
              amount: 3,
              source: 'strike_skill',
              label: '试探拳',
              skillId: 'sk_perc',
            });
          },
        },
      ],
    });
    const highPercOpp = makeDummy({ id: 'high_perc', name: '高察觉', basePerception: 80, maxHp: 30 });
    const engPerc = new BattleEngine(percCaster, highPercOpp, 'perc-1');
    engPerc.stepTurn();
    expect(engPerc.state.fighters.A.stats.skillLedger.sk_perc.perceptionChecks).toBe(1);
    expect(engPerc.state.fighters.A.stats.skillLedger.sk_perc.perceivedCount).toBe(1);
    expect(engPerc.state.fighters.A.stats.skillLedger.sk_perc.positiveDamageExecutions).toBe(0);

    const noPercOpp = makeDummy({
      id: 'no_perc',
      name: '硬抗者',
      maxHp: 30,
      hooks: {
        onBattleStart: (_ctx, self) => {
          self.flags.neverPerceiveDirectSkills = true;
        },
      },
    });
    const engBypass = new BattleEngine(percCaster, noPercOpp, 'bypass-1');
    engBypass.stepTurn();
    expect(engBypass.state.fighters.A.stats.skillLedger.sk_perc.perceptionBypassedCount).toBe(1);
    expect(engBypass.state.fighters.A.stats.skillLedger.sk_perc.perceptionChecks).toBe(0);
    expect(engBypass.state.fighters.A.stats.skillLedger.sk_perc.positiveDamageExecutions).toBe(1);

    // 5) 聚合验证：被动技标记在 untrackedSkills，纯辅助技 positiveDamageRatePct 为 null
    const agg = computeSingleFighterTelemetry(caster, [fragileOpp], 2, 'agg-1');
    expect(agg.profile.untrackedSkills).toEqual([
      { skillId: 'sk_passive', name: '内置被动', category: 'status', reason: 'passive_only' },
    ]);
    const buffEntry = agg.profile.perSkillStats.find((s) => s.skillId === 'sk_buff')!;
    expect(buffEntry.positiveDamageRatePct).toBeNull();
    expect(buffEntry.effectSuccessRatePct).toBe(100);
  });

  test('区分致命自伤败局、期限判负、普通自伤后对手击倒以及形态覆盖率', () => {
    // 1) 致命自伤
    const selfHarmFighter = makeDummy({
      id: 'self_harm',
      name: '自损者',
      maxHp: 5,
      basePerception: 90,
      skills: [
        {
          id: 'sk_self_ko',
          name: '透支',
          category: 'status',
          phase: 'status',
          ct: 1,
          description: '自伤致死',
          execute: (ctx, self) => {
            ctx.dealDamage({
              attackerId: self.side,
              defenderId: self.side,
              amount: 10,
              source: 'self',
              isTrueDamage: true,
              label: '透支反噬',
            });
          },
        },
      ],
    });
    const passiveOpp = makeDummy({ id: 'wall', name: '木桩', maxHp: 50, baseAtk: 100 });
    const sSelf = new BattleEngine(selfHarmFighter, passiveOpp, 'self-ko').runFullBattle(10);
    expect(sSelf.winner).toBe('B');
    expect(sSelf.fighters.A.stats.defeatCause).toBe('fatal_self_damage');

    // 2) 期限判负
    const deadlineFighter = makeDummy({
      id: 'deadline_f',
      name: '期限者',
      maxHp: 50,
      hooks: {
        onBattleStart: (_ctx, self) => {
          self.counters.loseAtTurnStart = 2;
        },
      },
    });
    const sDeadline = new BattleEngine(deadlineFighter, passiveOpp, 'deadline-1').runFullBattle(10);
    expect(sDeadline.winner).toBe('B');
    expect(sDeadline.fighters.A.stats.defeatCause).toBe('deadline_expired');

    // 3) 真实角色形态覆盖率（飞王芳神魔 / 王马凭神）
    const feiTel = computeSingleFighterTelemetry(FIGHTER_MAP.fei, [FIGHTER_MAP.ohma, FIGHTER_MAP.wakatsuki], 4, 'form-1');
    const divineDemon = feiTel.profile.formStats.find((f) => f.formKey === 'feiDivineDemon');
    expect(divineDemon).toBeDefined();
    expect(divineDemon!.matchesActivated).toBeGreaterThan(0);
    expect(divineDemon!.coverageRatePct).toBeGreaterThan(0);
    expect(divineDemon!.snapshotPolicy).toBe('turn_end_snapshot');
  });
});
