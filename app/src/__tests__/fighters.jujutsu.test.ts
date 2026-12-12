import { describe, expect, it } from 'vitest';
import { BattleEngine, batchSimulate } from '../engine';
import { adamFighter, cosmoFighter, gojoFighter, kurokiFighter, sukunaFighter } from '../fighters';

describe('Gojo & Sukuna jujutsu mechanics', () => {
  it('Gojo 无下限·不可侵 blocks only once per turn (shared by small strike, direct skill, grapple), pierced by true/ignoreArmor without consuming charge, and disabled by burnout or opponent domain', () => {
    const engine = new BattleEngine(cosmoFighter, gojoFighter, 42);
    const ctx = engine.getContext();
    const cosmo = engine.state.fighters.A;
    const gojo = engine.state.fighters.B;

    // True damage & ignoreArmor pierce without consuming Infinity charge
    const hp0 = gojo.hp;
    const trueDmg = ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 2,
      source: 'strike_skill',
      isTrueDamage: true,
      label: '真实穿透测试',
    });
    expect(trueDmg).toBe(2);
    expect(gojo.flags.infinityUsedThisTurn).toBe(false);

    const pierceDmg = ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 2,
      source: 'strike_skill',
      ignoreArmor: true,
      label: '无视护甲测试',
    });
    expect(pierceDmg).toBe(2);
    expect(gojo.flags.infinityUsedThisTurn).toBe(false);

    // First direct skill damage is cancelled and consumes this turn's charge
    const blocked1 = ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 5,
      source: 'strike_skill',
      label: '第一次直接技能',
    });
    expect(blocked1).toBe(0);
    expect(gojo.flags.infinityUsedThisTurn).toBe(true);
    expect(gojo.hp).toBe(hp0 - 4);

    // Second event in same turn (small strike or grapple) is NOT blocked
    const secondHit = ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 1,
      tier: 'small',
      source: 'normal_strike',
      label: '第二次小伤害',
    });
    expect(secondHit).toBe(1);

    // Next turn resets Infinity: grapple start consumes the charge
    gojoFighter.hooks!.onTurnStart!(ctx, gojo, cosmo);
    expect(gojo.flags.infinityUsedThisTurn).toBe(false);
    ctx.startGrapple(cosmo, gojo, cosmoFighter.defaultGrapple!(ctx, cosmo, gojo));
    expect(engine.state.activeGrapple).toBeNull();
    expect(gojo.flags.infinityUsedThisTurn).toBe(true);

    // Burnout or opponent domain disables Infinity
    gojoFighter.hooks!.onTurnStart!(ctx, gojo, cosmo);
    gojo.counters.burnoutTurns = 1;
    expect(
      ctx.dealDamage({
        attackerId: 'A',
        defenderId: 'B',
        amount: 3,
        source: 'strike_skill',
        label: '熔断期命中',
      }),
    ).toBe(3);

    gojo.counters.burnoutTurns = 0;
    cosmo.counters.domainTurns = 1;
    expect(
      ctx.dealDamage({
        attackerId: 'A',
        defenderId: 'B',
        amount: 3,
        source: 'strike_skill',
        label: '敌方领域期命中',
      }),
    ).toBe(3);
  });

  it('Gojo 六眼 grants +20 seen-skill perception (kept in burnout), unlocks 茈 after casting 苍 & 赫 (even if perceived, not if blocked before execution)', () => {
    const engine = new BattleEngine(gojoFighter, kurokiFighter, 101);
    const ctx = engine.getContext();
    const gojo = engine.state.fighters.A;
    const kuroki = engine.state.fighters.B;

    expect(gojo.flags.senseFirstSeenBonus).toBe(true);
    const blue = gojoFighter.skills.find((s) => s.id === 'gojo_blue')!;
    const red = gojoFighter.skills.find((s) => s.id === 'gojo_red')!;
    const purple = gojoFighter.skills.find((s) => s.id === 'gojo_hollow_purple')!;

    // Initially locked
    expect(purple.canUse!(ctx, gojo, kuroki)).toBe(false);

    // Simulated skillUseCounts increment (e.g. blocked before execute) must NOT unlock 茈
    gojo.skillUseCounts.gojo_blue = 1;
    gojo.skillUseCounts.gojo_red = 1;
    expect(purple.canUse!(ctx, gojo, kuroki)).toBe(false);

    // Even when opponent perceives 苍 and 赫 (high perception), executing them unlocks 茈
    kuroki.basePerception = 200;
    blue.execute(ctx, gojo, kuroki);
    expect(gojo.flags.gojoCastBlue).toBe(true);
    expect(purple.canUse!(ctx, gojo, kuroki)).toBe(false);

    red.execute(ctx, gojo, kuroki);
    expect(gojo.flags.gojoCastRed).toBe(true);
    expect(purple.canUse!(ctx, gojo, kuroki)).toBe(true);

    // During burnout, active skills cannot be used, but 六眼 records & +20 seen perception remain
    gojo.counters.burnoutTurns = 2;
    expect(purple.canUse!(ctx, gojo, kuroki)).toBe(false);
    expect(gojo.flags.senseFirstSeenBonus).toBe(true);
    expect(gojo.flags.gojoCastBlue && gojo.flags.gojoCastRed).toBe(true);
  });

  it('Sukuna 御厨子 appends 解 when target was not bleeding and 捌 when already bleeding (once per turn, disabled in burnout)', () => {
    const engine = new BattleEngine(sukunaFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const sukuna = engine.state.fighters.A;
    const adam = engine.state.fighters.B;
    adam.armor = 3;

    // 1st normal strike against non-bleeding target -> appends 解 (2T bleed, no extra direct dmg)
    const hpBefore1 = adam.hp;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 4,
      tier: 'medium',
      source: 'normal_strike',
      label: '普通打击1',
    });
    expect(adam.hp).toBe(hpBefore1 - 1); // 4 - 3 armor = 1
    expect(adam.bleedTurns).toBe(2);
    expect(sukuna.flags.sukunaKitchenUsedThisTurn).toBe(true);

    // 2nd normal strike same turn does NOT trigger 御厨子 again
    adam.armor = 3;
    const hpBefore2 = adam.hp;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 4,
      tier: 'medium',
      source: 'normal_strike',
      label: '普通打击2',
    });
    expect(adam.hp).toBe(hpBefore2 - 1); // only normal strike damage (4 - 3 armor), no 捌

    // Next turn, target already bleeding (bleedTurns = 1) -> appends 捌 (2 ignoreArmor dmg, does not refresh bleed)
    sukunaFighter.hooks!.onTurnStart!(ctx, sukuna, adam);
    adam.armor = 3;
    adam.bleedTurns = 1;
    const hpBefore3 = adam.hp;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 4,
      tier: 'medium',
      source: 'normal_strike',
      label: '普通打击3',
    });
    expect(adam.hp).toBe(hpBefore3 - 1 - 2); // 1 normal + 2 ignoreArmor 捌
    expect(adam.bleedTurns).toBe(1); // bleed NOT refreshed

    // During burnout, 御厨子 does not trigger
    sukunaFighter.hooks!.onTurnStart!(ctx, sukuna, adam);
    sukuna.counters.burnoutTurns = 1;
    adam.bleedTurns = 0;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 4,
      tier: 'medium',
      source: 'normal_strike',
      label: '熔断期普通打击',
    });
    expect(adam.bleedTurns).toBe(0);
  });

  it('Sukuna 灶·「开」 unlocks only after 伏魔御厨子 resolves: normal T6->T7 window, domain clash loss, delayed domain, and stunned missed window', () => {
    const fuga = sukunaFighter.skills.find((s) => s.id === 'sukuna_fuga')!;
    const dismantle = sukunaFighter.skills.find((s) => s.id === 'sukuna_dismantle')!;
    const shrine = sukunaFighter.skills.find((s) => s.id === 'sukuna_malevolent_shrine')!;
    const voidDomain = gojoFighter.skills.find((s) => s.id === 'gojo_unlimited_void')!;

    // Priority: 灶 > 解·连斩
    expect(fuga.priority!).toBeGreaterThan(dismantle.priority!);

    // Case 1: Normal T6 open -> T6 end resolves -> T7 available
    const e1 = new BattleEngine(sukunaFighter, adamFighter, 42);
    const c1 = e1.getContext();
    const s1 = e1.state.fighters.A;
    const a1 = e1.state.fighters.B;
    e1.state.turn = 6;
    shrine.execute(c1, s1, a1);
    expect(s1.counters.domainTurns).toBe(2);
    expect(fuga.canUse!(c1, s1, a1)).toBe(false); // before first resolution
    sukunaFighter.hooks!.onTurnEnd!(c1, s1, a1);
    expect(s1.counters.domainTurns).toBe(1);
    expect(s1.flags.sukunaFugaUnlocked).toBe(true);
    e1.state.turn = 7;
    expect(fuga.canUse!(c1, s1, a1)).toBe(true);

    // Case 2: Missed window (stunned on T7 -> domain expires at T7 end -> 灶 locked)
    sukunaFighter.hooks!.onTurnEnd!(c1, s1, a1);
    expect(s1.counters.domainTurns).toBe(0);
    expect(s1.counters.burnoutTurns).toBe(2);
    expect(fuga.canUse!(c1, s1, a1)).toBe(false);

    // Case 3: Domain clash loss -> domain shattered, no resolution, 灶 never unlocked
    const e2 = new BattleEngine(sukunaFighter, gojoFighter, 2026);
    const c2 = e2.getContext();
    const s2 = e2.state.fighters.A;
    const g2 = e2.state.fighters.B;
    g2.basePerception = 200; // guarantee Gojo wins domain clash
    shrine.execute(c2, s2, g2);
    voidDomain.execute(c2, g2, s2);
    expect(s2.counters.domainTurns).toBe(0);
    expect(s2.counters.burnoutTurns).toBe(2);
    expect(s2.flags.sukunaFugaUnlocked).toBe(false);
    expect(fuga.canUse!(c2, s2, g2)).toBe(false);

    // Case 4: Delayed domain open on T7 -> resolves at T7 end -> T8 available (not tied to fixed turn 7)
    const e3 = new BattleEngine(sukunaFighter, adamFighter, 99);
    const c3 = e3.getContext();
    const s3 = e3.state.fighters.A;
    const a3 = e3.state.fighters.B;
    e3.state.turn = 7;
    expect(fuga.canUse!(c3, s3, a3)).toBe(false);
    shrine.execute(c3, s3, a3);
    expect(fuga.canUse!(c3, s3, a3)).toBe(false);
    sukunaFighter.hooks!.onTurnEnd!(c3, s3, a3);
    e3.state.turn = 8;
    expect(fuga.canUse!(c3, s3, a3)).toBe(true);
  });

  it('Gojo vs Sukuna 20-match simulation completes cleanly with zero draws', () => {
    const res = batchSimulate(gojoFighter, sukunaFighter, 20, 2026);
    expect(res.total).toBe(20);
    expect(res.draws).toBe(0);
    expect(res.winsA + res.winsB).toBe(20);
    expect(res.avgTurns).toBeLessThan(30);
  });
});
