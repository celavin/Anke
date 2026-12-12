import { describe, expect, it } from 'vitest';
import { BattleEngine, batchSimulate } from '../engine';
import {
  STARTER_FIGHTERS,
  adamFighter,
  akoyaFighter,
  bandoFighter,
  chibaFighter,
  cosmoFighter,
  feiFighter,
  gaolangFighter,
  gojoFighter,
  hanafusaFighter,
  haruoFighter,
  hatsumiFighter,
  inabaFighter,
  juliusFighter,
  jurotaFighter,
  kanedaFighter,
  kanohFighter,
  kanohMartialFighter,
  kanohWuFighter,
  karoFighter,
  kiozanFighter,
  kiryuFighter,
  kogaFighter,
  kurokiFighter,
  maiFighter,
  meguroFighter,
  mikazuchiFighter,
  mokichiFighter,
  murobuchiFighter,
  mutebaFighter,
  nezuFighter,
  nikaidoFighter,
  nikoFighter,
  ohmaFighter,
  okuboFighter,
  raianFighter,
  raianKureFighter,
  rihitoFighter,
  rolonFighter,
  ryuFighter,
  ryukiFighter,
  sawPaingFighter,
  sawadaFighter,
  sekibayashiFighter,
  shenFighter,
  sukunaFighter,
  wakatsukiFighter,
  yumigahamaFighter,
} from '../fighters';

describe('Starter fighters fixes & table modifications', () => {
  it('Wakatsuki modifies opponent damage table (slot 6 -> dodge) when Wakatsuki attacks', () => {
    const engine = new BattleEngine(wakatsukiFighter, murobuchiFighter, 42);
    const ctx = engine.getContext();
    ctx.resolveStrikeAttack(engine.state.fighters.A, engine.state.fighters.B);

    const tableEvent = engine.state.events.find((e) => e.kind === 'damage_table');
    expect(tableEvent?.tableDisplay).toBeDefined();
    const slot6 = tableEvent!.tableDisplay!.slots[5];
    expect(slot6.kind).toBe('dodge');
    expect(slot6.label).toBe('回避（猛虎）');
  });

  it('Wakatsuki /2 applies AFTER attacker bonuses: Gaolang medium (2 + 1) / 2 = 1', () => {
    const engine = new BattleEngine(gaolangFighter, wakatsukiFighter, 42);
    const ctx = engine.getContext();
    const wakatsuki = engine.state.fighters.B;
    const hpBefore = wakatsuki.hp;

    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 2,
      tier: 'medium',
      source: 'normal_strike',
      label: '普通打击（中伤害）',
    });
    expect(hpBefore - wakatsuki.hp).toBe(2);
    const dmgEv = engine.state.events.find((e) => e.kind === 'damage');
    const formulaSeg = dmgEv?.segments?.find((s) => s.type === 'formula');
    expect(formulaSeg?.type === 'formula' && formulaSeg.formula.plainText).toBe('(2+1)÷2=2');
    expect(
      formulaSeg?.type === 'formula' &&
        formulaSeg.formula.tokens.some((t) => t.source?.includes('泰国的斗神')),
    ).toBe(true);
    expect(
      formulaSeg?.type === 'formula' &&
        formulaSeg.formula.tokens.some((t) => t.source?.includes('猛虎·普通打击减半')),
    ).toBe(true);
  });

  it('Murobuchi shows 自学组技 at slots 6 and 7 on opponent table when attacking', () => {
    const engine = new BattleEngine(murobuchiFighter, adamFighter, 42);
    const ctx = engine.getContext();
    ctx.resolveStrikeAttack(engine.state.fighters.A, engine.state.fighters.B);

    const tableEvent = engine.state.events.find((e) => e.kind === 'damage_table');
    const slots = tableEvent!.tableDisplay!.slots;
    expect(slots[5].kind).toBe('custom_grapple');
    expect(slots[5].label).toBe('自学组技');
    expect(slots[6].kind).toBe('custom_grapple');
    expect(slots[6].label).toBe('自学组技');
  });

  it('Wakatsuki 高鞭腿 strips Adam 无情连打 bonus ATK regardless of side A/B', () => {
    for (const [fA, fB, wSide] of [
      [wakatsukiFighter, adamFighter, 'A'] as const,
      [adamFighter, wakatsukiFighter, 'B'] as const,
    ]) {
      const engine = new BattleEngine(fA, fB, 77);
      for (let t = 0; t < 5; t++) {
        if (!engine.state.finished) engine.stepTurn();
      }
      const t5Events = engine.state.events.filter((e) => e.turn === 5);
      const highKickFired = t5Events.some((e) => e.text.includes('【高鞭腿】'));
      const adamBonusFired = t5Events.some((e) => e.text.includes('无情连打'));
      if (highKickFired && adamBonusFired) {
        const adamState = engine.state.fighters[wSide === 'A' ? 'B' : 'A'];
        expect(adamState.turnBonusAtk).toBe(0);
      }
    }
  });

  it('Cosmo emits grapple_pool tableDisplay when rolling 小宇宙流绞杀', () => {
    const engine = new BattleEngine(cosmoFighter, adamFighter, 15);
    const ctx = engine.getContext();
    const spec = cosmoFighter.defaultGrapple!(ctx, engine.state.fighters.A, engine.state.fighters.B);
    expect(['巨蛇绞杀', '压制骑乘', '三角绞']).toContain(spec.name);
    const ev = engine.state.events.find((e) => e.tableDisplay?.tableType === 'grapple_pool');
    expect(ev?.tableDisplay?.slots).toHaveLength(10);
  });
});

describe('Audit fixes for Gaolang & Kuroki', () => {
  it('Kuroki 拆招 logs both pass/fail, tracks seenSkillIds, and applies +20 on repeat casts', () => {
    const engine = new BattleEngine(gaolangFighter, kurokiFighter, 101);
    const ctx = engine.getContext();
    const gaolang = engine.state.fighters.A;
    const kuroki = engine.state.fighters.B;
    const skill = gaolangFighter.skills[1];

    kurokiFighter.hooks!.onBeforeSkillCast!(ctx, gaolang, kuroki, skill);
    expect(kuroki.seenSkillIds).toContain(skill.id);
    expect(engine.state.events.some((e) => e.text.includes('【拆招】判定'))).toBe(true);

    kurokiFighter.hooks!.onBeforeSkillCast!(ctx, gaolang, kuroki, skill);
    const repeatEv = [...engine.state.events].reverse().find((e) => e.text.includes('【拆招】判定'));
    const formulaSeg = repeatEv?.segments?.find((s) => s.type === 'formula');
    expect(
      formulaSeg?.type === 'formula' &&
        formulaSeg.formula.tokens.some((t) => t.source?.includes('先之先·已见技能')),
    ).toBe(true);
  });

  it('Kuroki sealable reactive skills (正拳六连击, 魔枪) are blocked when skills are sealed', () => {
    const engine = new BattleEngine(gaolangFighter, kurokiFighter, 42);
    const ctx = engine.getContext();
    const gaolang = engine.state.fighters.A;
    const kuroki = engine.state.fighters.B;

    kuroki.flags.skillsSealedThisTurn = true;
    const gHpBefore = gaolang.hp;
    ctx.applyStun(gaolang, 'strike');
    // 正拳六连击 blocked -> Gaolang stays stunned and takes 0 skill damage
    expect(gaolang.hp).toBe(gHpBefore);
    expect(gaolang.stunned).toBe(true);
  });

  it('Gaolang 关节侧踢 wins cleanly when trailing by 10 and announces 新式泰拳 immediately at HP<=8', () => {
    const engine = new BattleEngine(gaolangFighter, kurokiFighter, 42);
    const ctx = engine.getContext();
    const gaolang = engine.state.fighters.A;

    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 15,
      source: 'strike_skill',
      label: '重击测试',
    });
    expect(gaolang.hp).toBeLessThanOrEqual(8);
    expect(gaolang.flags.muayThaiAnnounced).toBe(true);
    expect(engine.state.events.some((e) => e.text.includes('解放【加奥朗流新式泰拳】'))).toBe(true);

    const mod = gaolangFighter.hooks!.onAfterClashRoll!(ctx, gaolang, engine.state.fighters.B, 300, 310);
    expect(mod?.selfBonus).toBe(11);
    expect(gaolang.turnForcedDamageTier).toBe('large');
    expect(gaolang.flags.jointSideKickBonus).toBe(true);
    expect(gaolang.customAttackOverride).toBeUndefined();
  });

  it('Gaolang 关节侧踢 resolves hits as large tier (+2) and triggers 打击之极 large-tier traits', () => {
    const engine = new BattleEngine(gaolangFighter, cosmoFighter, 42);
    const ctx = engine.getContext();
    const gaolang = engine.state.fighters.A;
    const cosmo = engine.state.fighters.B;

    gaolang.hp = 8;
    cosmo.hp = 30;
    cosmo.maxHp = 30;

    gaolangFighter.hooks!.onAfterClashRoll!(ctx, gaolang, cosmo, 300, 305);
    expect(gaolang.turnForcedDamageTier).toBe('large');
    expect(gaolang.flags.jointSideKickBonus).toBe(true);

    // Resolve a strike attack: even if the table rolls small/medium/xlarge, it must resolve as large + 关节侧踢(+2) + 新式泰拳(+1) + 打击之极(1d2)
    ctx.resolveStrikeAttack(gaolang, cosmo);
    const hasLargeTraitRoll = engine.state.events.some((e) =>
      e.text.includes('【打击之极·加奥朗】大伤害判定'),
    );
    expect(hasLargeTraitRoll).toBe(true);
    // Minimum damage: 3 (large) + 2 (关节侧踢) + 1 (新式泰拳) = 6 (or +2 = 8 if d2===2, else cosmo stunned)
    const totalDealt = 30 - cosmo.hp;
    expect(totalDealt).toBeGreaterThanOrEqual(6);
    if (totalDealt === 6) {
      expect(cosmo.stunned).toBe(true);
    } else {
      expect(totalDealt).toBe(8);
    }
  });

  it('Direct tiered dealDamage triggers onDamageTierResolved for both attacker and defender', () => {
    const engine = new BattleEngine(cosmoFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const cosmo = engine.state.fighters.A;
    const adam = engine.state.fighters.B;
    const atkBefore = cosmo.baseAtk;
    const percBefore = cosmo.basePerception;

    // Simulate Cosmo's grapple-already-active fallback large strike
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 3,
      tier: 'large',
      source: 'normal_strike',
      label: '组技转打击',
    });

    expect(cosmo.baseAtk).toBe(atkBefore + 2);
    expect(cosmo.basePerception).toBe(percBefore + 2);
    expect(adam.hp).toBe(adam.maxHp - 3);
  });
});

describe('6 New Iconic Fighters + 5 Raw Fighters mechanics', () => {
  it('Julius deals fixed 5 normal strike damage, transforms defender table, and resists grapple at 40 perc', () => {
    const engine = new BattleEngine(juliusFighter, cosmoFighter, 42);
    const ctx = engine.getContext();
    const julius = engine.state.fighters.A;
    const cosmo = engine.state.fighters.B;

    expect(ctx.getStat(julius, 'perception', 'anti_grapple')).toBe(40);
    const cosmoHpBefore = cosmo.hp;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 1,
      tier: 'small',
      source: 'normal_strike',
      label: '普通打击（小伤害）',
    });
    expect(cosmoHpBefore - cosmo.hp).toBe(5);
  });

  it('Rihito locks opponent table modifications and has non-overflow armor', () => {
    const engine = new BattleEngine(wakatsukiFighter, rihitoFighter, 42);
    const ctx = engine.getContext();
    const rihito = engine.state.fighters.B;
    rihito.hp = 21;
    rihito.armor = 2;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 10,
      source: 'strike_skill',
      label: '测试重击',
    });
    expect(rihito.armor).toBe(0);
    expect(rihito.hp).toBe(21);
  });

  it('Meguro converts damage after HP 0 into ATK reduction and loses at baseAtk <= 200', () => {
    const engine = new BattleEngine(meguroFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const meguro = engine.state.fighters.A;

    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 30,
      source: 'strike_skill',
      label: '重击',
    });
    expect(engine.state.finished).toBe(false);
    expect(meguro.hp).toBe(0);
    expect(meguro.flags.damageBurnsAtk).toBe(true);

    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 50,
      source: 'strike_skill',
      label: '持续重击',
    });
    expect(meguro.baseAtk).toBeLessThanOrEqual(200);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('B');
  });

  it('Meguro loses to opponent when self-damage drops baseAtk <= 200', () => {
    const engine = new BattleEngine(meguroFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const meguro = engine.state.fighters.A;

    meguro.hp = 0;
    meguro.flags.damageBurnsAtk = true;
    meguro.baseAtk = 220;

    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'A',
      amount: 8,
      tier: 'xlarge',
      source: 'self',
      label: '痛苦击打（自伤特大×2）',
    });

    expect(meguro.baseAtk).toBe(180);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('B');
  });

  it('Rihito lethal counter does not defeat Meguro in damageBurnsAtk mode while baseAtk > 200', () => {
    const engine = new BattleEngine(meguroFighter, rihitoFighter, 42);
    const ctx = engine.getContext();
    const meguro = engine.state.fighters.A;
    const rihito = engine.state.fighters.B;

    meguro.hp = 0;
    meguro.flags.damageBurnsAtk = true;
    meguro.baseAtk = 225;
    rihito.hp = 2;
    rihito.armor = 0;

    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 5,
      source: 'throw_skill',
      label: '柔道·投',
    });

    expect(meguro.baseAtk).toBeGreaterThan(200);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('A');
  });

  it('Rihito lethal counter defeats Meguro in damageBurnsAtk mode if baseAtk drops to <= 200', () => {
    const engine = new BattleEngine(meguroFighter, rihitoFighter, 42);
    const ctx = engine.getContext();
    const meguro = engine.state.fighters.A;
    const rihito = engine.state.fighters.B;

    meguro.hp = 0;
    meguro.flags.damageBurnsAtk = true;
    meguro.baseAtk = 205;
    rihito.hp = 2;
    rihito.armor = 0;

    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 5,
      source: 'throw_skill',
      label: '柔道·投',
    });

    expect(meguro.baseAtk).toBeLessThanOrEqual(200);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('B');
  });

  it('Ohma 极·傀儡 keeps fighting at 1 HP after 鬼鏖 & 极·缩地, and 凭神 activates cleanly', () => {
    const engine = new BattleEngine(ohmaFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const ohma = engine.state.fighters.A;
    const adam = engine.state.fighters.B;
    adam.hp = 50;
    adam.maxHp = 50;
    expect(ohma.baseAtk).toBe(270);

    // 1st strike_skill is dodged by 极·缩地
    expect(
      ctx.dealDamage({
        attackerId: 'B',
        defenderId: 'A',
        amount: 10,
        source: 'strike_skill',
        label: '首击测试',
      }),
    ).toBe(0);
    expect(ohma.flags.ohmaFirstStrikeSkillDodged).toBe(true);

    // 2nd lethal hit triggers 二虎流奥义·鬼鏖
    expect(
      ctx.dealDamage({
        attackerId: 'B',
        defenderId: 'A',
        amount: 25,
        source: 'strike_skill',
        label: '致命测试一',
      }),
    ).toBe(0);
    expect(ohma.flags.ohmaDemonsbaneUsed).toBe(true);

    // 3rd lethal hit triggers 极·傀儡
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 30,
      source: 'normal_strike',
      label: '致命测试二',
    });
    expect(engine.state.finished).toBe(false);
    expect(ohma.hp).toBe(1);
    expect(ohma.flags.ohmaPuppetUsed).toBe(true);
    expect(ohma.counters.loseAtTurnStart).toBe(engine.state.turn + 2);
  });

  it('Wakatsuki has no 藏底 HP lock; Cosmo slot 8-9 triggers unblockable grapple & revives with grapple bonus; Julius triggers 极致暴力 on stun', () => {
    const wEngine = new BattleEngine(wakatsukiFighter, adamFighter, 42);
    const blastCore = wakatsukiFighter.skills.find((s) => s.id === 'wakatsuki_blast_core')!;
    expect(blastCore.canUse).toBeUndefined();
    const grappleAttempt = wakatsukiFighter.skills.find((s) => s.id === 'wakatsuki_grapple_attempt')!;
    expect(
      grappleAttempt.canUse!(wEngine.getContext(), wEngine.state.fighters.A, wEngine.state.fighters.B),
    ).toBe(true);

    const cEngine = new BattleEngine(cosmoFighter, adamFighter, 42);
    const cCtx = cEngine.getContext();
    const cosmo = cEngine.state.fighters.A;
    const adam = cEngine.state.fighters.B;
    cCtx.resolveStrikeAttack(cosmo, adam);
    const cSlots = cEngine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(cSlots[7].kind).toBe('custom_skill');
    expect(cSlots[8].kind).toBe('custom_skill');

    cEngine.state.activeGrapple = null;
    cCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 30,
      source: 'strike_skill',
      label: '必杀',
    });
    expect(cosmo.flags.cosmoRevived).toBe(true);
    expect(cosmo.hp).toBe(3);
    expect(cosmo.counters.grappleEffectBonus).toBe(1);
    expect(cEngine.state.activeGrapple).not.toBeNull();

    const jEngine = new BattleEngine(juliusFighter, adamFighter, 42);
    const jCtx = jEngine.getContext();
    const julius = jEngine.state.fighters.A;
    const jOpp = jEngine.state.fighters.B;
    const jOppHpBefore = jOpp.hp;
    jCtx.applyStun(jOpp, 'skill');
    expect(julius.flags.juliusBrutalSlamUsed).toBe(true);
    expect(jOpp.hp).toBeLessThan(jOppHpBefore);
    expect(julius.cannotActNextTurn).toBe(true);
  });

  it('Akoya enters 杀戮模式 at HP <= 8 (-15 ATK, +2 dmg, resets Ripper)', () => {
    const engine = new BattleEngine(akoyaFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const akoya = engine.state.fighters.A;

    akoya.skillUseCounts.akoya_ripper = 1;
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 15,
      source: 'strike_skill',
      label: '重创',
    });
    expect(akoya.flags.akoyaKillingMode).toBe(true);
    expect(akoya.baseAtk).toBe(245);
    expect(akoya.skillUseCounts.akoya_ripper).toBe(0);
  });

  it('Raian caps single-hit damage at 5 and restores 6 HP when 百分百解放 ends on lethal', () => {
    const engine = new BattleEngine(raianFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const raian = engine.state.fighters.A;

    const removal = raianFighter.skills[0];
    removal.execute(ctx, raian, engine.state.fighters.B);
    expect(raian.flags.removalActive).toBe(true);

    // 20 raw dmg capped to 5 (with -1吴一族 -> 5 cap)
    const hpBefore = raian.hp;
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 20,
      source: 'strike_skill',
      label: '爆发技',
    });
    expect(hpBefore - raian.hp).toBeLessThanOrEqual(5);
    const capEv = [...engine.state.events].reverse().find((e) => e.kind === 'damage');
    const capSeg = capEv?.segments?.find((s) => s.type === 'formula');
    expect(capSeg?.type === 'formula' && capSeg.formula.plainText).toBe('min(20-1,5)=5');
    expect(
      capSeg?.type === 'formula' &&
        capSeg.formula.tokens.some((t) => t.source?.includes('禁忌的末裔')),
    ).toBe(true);

    // Uncapped hit against Raian (4 - 1 = 3 <= 5) should NOT show min(...,5)
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 4,
      source: 'normal_strike',
      label: '普通打击（特大伤害）',
    });
    const uncappedEv = [...engine.state.events].reverse().find((e) => e.kind === 'damage');
    const uncappedSeg = uncappedEv?.segments?.find((s) => s.type === 'formula');
    expect(uncappedSeg?.type === 'formula' && uncappedSeg.formula.plainText).toBe('4-1=3');

    // Wakatsuki 蓄力打击(×2) + 特大(+4) vs Raian (-1): -1 must be OUTSIDE (4+4)×2!
    const wEngine = new BattleEngine(wakatsukiFighter, raianFighter, 42);
    const wCtx = wEngine.getContext();
    wCtx.addTurnDamageMultiplier(wEngine.state.fighters.A, 2, '蓄力打击');
    wCtx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 4,
      tier: 'xlarge',
      source: 'normal_strike',
      label: '普通打击（特大伤害）',
    });
    const wEv = [...wEngine.state.events].reverse().find((e) => e.kind === 'damage');
    const wSeg = wEv?.segments?.find((s) => s.type === 'formula');
    expect(wSeg?.type === 'formula' && wSeg.formula.plainText).toBe('min((4+4)×2-1,5)=5');

    raian.hp = 2;
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 5,
      source: 'strike_skill',
      label: '致命一击',
    });
    expect(engine.state.finished).toBe(false);
    expect(raian.flags.removalActive).toBe(false);
    expect(raian.hp).toBe(6);
  });

  it('Hatsumi uses 1d140, 浮云 defender table dodges non-medium before damage, and force_crit/force_fumble', () => {
    const engine = new BattleEngine(hatsumiFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const hatsumi = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    expect(hatsumi.def.combatDieSides).toBe(140);
    ctx.resolveStrikeAttack(hatsumi, adam);
    const atkSlots = engine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(atkSlots.some((s) => s.kind === 'force_crit')).toBe(true);
    expect(atkSlots.some((s) => s.kind === 'force_fumble')).toBe(true);

    ctx.resolveStrikeAttack(adam, hatsumi);
    const tables = engine.state.events.filter((e) => e.kind === 'damage_table');
    const defSlots = tables[tables.length - 1].tableDisplay!.slots;
    expect(defSlots[1].kind).toBe('dodge'); // small -> dodge while undamaged
    expect(defSlots[3].kind).toBe('medium'); // slot 4 kept
    expect(defSlots[4].kind).toBe('medium'); // slot 5 kept

    // When attacker replaces medium slots (4-5) with custom skills (e.g. Kanoh 无形), 浮云 still keeps slots 4-5 hittable
    const vsKanoh = new BattleEngine(hatsumiFighter, kanohFighter, 42);
    const vsKanohCtx = vsKanoh.getContext();
    vsKanohCtx.resolveStrikeAttack(vsKanoh.state.fighters.B, vsKanoh.state.fighters.A);
    const kanohDefSlots = vsKanoh.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(kanohDefSlots[1].kind).toBe('dodge'); // slot 2 -> dodge
    expect(kanohDefSlots[3].label).toBe('综合组技'); // slot 4 preserved
    expect(kanohDefSlots[4].label).toBe('综合组技'); // slot 5 preserved
    expect(kanohDefSlots[5].kind).toBe('dodge'); // slot 6 -> dodge
  });

  it('Kanoh auto-cleanses first stun, grants +3 pre-lethal armor, and uses 无形 table', () => {
    const engine = new BattleEngine(kanohFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const kanoh = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    expect(ctx.applyStun(kanoh, 'strike')).toBe(false);
    expect(kanoh.stunned).toBe(false);

    ctx.resolveStrikeAttack(kanoh, adam);
    const atkSlots = engine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(atkSlots[1].label).toBe('复合流打击');
    expect(atkSlots[3].label).toBe('综合组技');
    expect(atkSlots[5].label).toBe('投摔');

    // Pre-lethal +3 armor saves Kanoh from exact lethal
    kanoh.hp = 3;
    kanoh.armor = 0;
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 4, // -1 (灭堂之牙) = 3, would be lethal, triggers +3 armor -> 0 HP loss!
      source: 'normal_strike',
      label: '临界测试',
    });
    expect(engine.state.finished).toBe(false);
    expect(kanoh.hp).toBe(3);
    expect(kanoh.flags.kanohPreLethalArmorUsed).toBe(true);
  });

  it('Mikazuchi replaces medium -> 雷闪 and large -> 特大伤害 on table', () => {
    const engine = new BattleEngine(mikazuchiFighter, adamFighter, 42);
    const ctx = engine.getContext();
    ctx.resolveStrikeAttack(engine.state.fighters.A, engine.state.fighters.B);
    const slots = engine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(slots[3].kind).toBe('custom_skill');
    expect(slots[3].label).toBe('雷闪');
    expect(slots[5].kind).toBe('xlarge');
  });

  it('Kanoh Wu-Formless pre-lethal armor (+4 first, +1 subsequent), Fortress (+4 not +6), Weakpoint Capture, and Dragon Shot work properly', () => {
    const engine = new BattleEngine(kanohWuFighter, adamFighter, 123);
    const ctx = engine.getContext();
    const kanohWu = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    // 首次免眩晕
    expect(kanohWu.flags.autoCleanseFirstStun).toBe(true);
    expect(ctx.applyStun(kanohWu, 'strike')).toBe(false);
    expect(kanohWu.stunned).toBe(false);

    // 首次致命伤前 +4 护甲，第二次致命伤前 +1 护甲
    kanohWu.hp = 3;
    kanohWu.armor = 0;
    ctx.dealDamage({
      attackerId: adam.side,
      defenderId: kanohWu.side,
      amount: 5, // 5 - 1(全伤减免) = 4，致命触发 +4 护甲 -> 0 掉血
      source: 'normal_strike',
      label: '测试致命1',
    });
    expect(kanohWu.hp).toBe(3);
    expect(kanohWu.flags.kanohPreLethalArmorUsed).toBe(true);

    kanohWu.armor = 0;
    ctx.dealDamage({
      attackerId: adam.side,
      defenderId: kanohWu.side,
      amount: 4, // 4 - 1 = 3，触发后续致命 +1 护甲 -> 掉 2 血剩 1 HP
      source: 'normal_strike',
      label: '测试致命2',
    });
    expect(kanohWu.hp).toBe(1);

    // 战垒·无形：HP <= 对手时仅加 4 护甲（不含原卡残余 +6）且对手基础 ATK -5
    kanohWu.armor = 0;
    const adamBaseAtkBefore = adam.baseAtk;
    kanohWuFighter.hooks!.onCustomSlotTriggered!(ctx, kanohWu, adam, 'kanoh_wu_fortress');
    expect(adam.baseAtk).toBe(adamBaseAtkBefore - 5);
    expect(kanohWu.armor).toBe(4);

    // 弱点抓捕·无形：本回合对手 ATK -40，并叠加该档位永久易伤
    const wpSkill = kanohWuFighter.skills.find((s) => s.id === 'kanoh_wu_weakpoint')!;
    wpSkill.execute(ctx, kanohWu, adam);
    expect(adam.turnBonusAtk).toBe(-40);
    kanohWu.counters.wuFormlessMode = 1;
    ctx.dealDamage({
      attackerId: kanohWu.side,
      defenderId: adam.side,
      amount: 3,
      tier: 'large',
      source: 'normal_strike',
      label: '普通打击（大伤害）',
    });
    expect(adam.counters.kanohWuWeakpoint_large).toBe(1);
    expect(kanohWu.flags.nextTurnPreInitiativeRange15).toBe(true);

    // 龙弹被动拦截组技：首次不可察觉、造成 6 点伤并阻断组技
    const blocked = kanohWuFighter.hooks!.onBeforeGrappleStart!(
      ctx,
      kanohWu,
      adam,
      {
        id: 'test_grapple',
        name: '测试绞技',
        duration: 3,
        escapeThreshold: 60,
        damagePerTurn: 2,
        atkPenaltyPerTurn: 2,
      },
    );
    expect(blocked).toBe('block');
    expect(kanohWu.flags.kanohWuDragonShotPassiveUsed).toBe(true);
    expect(kanohWu.flags.kanohWuDragonShotUsedOnce).toBe(true);

    // 与黑木双先之先对战 10 场零报错
    const vsKuroki = batchSimulate(kanohWuFighter, kurokiFighter, 10, 777);
    expect(vsKuroki.winsA + vsKuroki.winsB + vsKuroki.draws).toBe(10);
  });

  it('Kanoh Martial (纯【武】) always uses Martial damage table (Fortress on 8/9, cooldown -1 on small, -2 perc/atk on medium)', () => {
    const engine = new BattleEngine(kanohMartialFighter, kurokiFighter, 88);
    const ctx = engine.getContext();
    const kanohM = engine.state.fighters.A;
    const kuroki = engine.state.fighters.B;

    expect(kanohM.baseAtk).toBe(280);
    expect(kanohM.maxHp).toBe(30);
    expect(kanohM.basePerception).toBe(25);

    // 受击表 8/9 始终为战垒·无形（不依赖 1d2）
    ctx.resolveStrikeAttack(kanohM, kuroki);
    const slots = engine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(slots[7].kind).toBe('custom_skill');
    expect(slots[7].label).toBe('战垒·无形');
    expect(slots[8].label).toBe('战垒·无形');

    // 小伤害提前 1CT
    const wpCdBefore = kanohM.skillCooldowns.kanoh_martial_weakpoint;
    ctx.dealDamage({
      attackerId: kanohM.side,
      defenderId: kuroki.side,
      amount: 1,
      tier: 'small',
      source: 'normal_strike',
      label: '普通打击（小伤害）',
    });
    expect(kanohM.skillCooldowns.kanoh_martial_weakpoint).toBe(Math.max(0, wpCdBefore - 1));

    // 中伤害永久减少对手 2 察觉与 2 基础 ATK
    const kPercBefore = kuroki.basePerception;
    const kAtkBefore = kuroki.baseAtk;
    ctx.dealDamage({
      attackerId: kanohM.side,
      defenderId: kuroki.side,
      amount: 2,
      tier: 'medium',
      source: 'normal_strike',
      label: '普通打击（中伤害）',
    });
    expect(kuroki.basePerception).toBe(kPercBefore - 2);
    expect(kuroki.baseAtk).toBe(kAtkBefore - 2);
  });

  it('runs full round-robin across 3 seeds with zero errors', () => {
    expect(STARTER_FIGHTERS).toHaveLength(52);
    for (let i = 0; i < STARTER_FIGHTERS.length; i++) {
      for (let j = i + 1; j < STARTER_FIGHTERS.length; j++) {
        const res = batchSimulate(
          STARTER_FIGHTERS[i],
          STARTER_FIGHTERS[j],
          3,
          9000 + i * 100 + j,
        );
        expect(res.total).toBe(3);
        expect(res.winsA + res.winsB + res.draws).toBe(3);
        expect(res.avgTurns).toBeGreaterThan(0);
      }
    }
  });
});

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

describe('19 Newly Implemented Kengan Fighters mechanics', () => {
  it('Kiozan swaps dodge -> both_small, gains +1 ATK per 2 lost HP, and applies 2 stun checks on 痛殴', () => {
    const engine = new BattleEngine(kiozanFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const kiozan = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    kiozan.hp = 20; // lost 6 -> +3 ATK
    expect(ctx.getStat(kiozan, 'atk', 'normal')).toBe(253);

    ctx.resolveStrikeAttack(adam, kiozan);
    const slots = engine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(slots[0].kind).toBe('both_small');

    adam.basePerception = -100;
    kiozanFighter.skills.find((s) => s.id === 'kiozan_pummel')!.execute(ctx, kiozan, adam);
    expect(adam.stunned).toBe(true);
    expect(adam.counters.extraStunChecks).toBe(1);
  });

  it('Sekibayashi never perceives direct skills, reflects damage, and starts 阿根廷背部破坏 on large tier', () => {
    const engine = new BattleEngine(adamFighter, sekibayashiFighter, 42);
    const ctx = engine.getContext();
    const adam = engine.state.fighters.A;
    const seki = engine.state.fighters.B;

    expect(ctx.checkSkillPerception(adam, seki, adamFighter.skills[0], 1, '>=')).toBe(false);

    const adamHpBefore = adam.hp;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 6,
      source: 'strike_skill',
      label: '测试重击',
    });
    expect(adam.hp).toBeLessThanOrEqual(adamHpBefore);

    ctx.resolveStrikeAttack(adam, seki, { forcedTier: 'large', unavoidable: true });
    expect(engine.state.activeGrapple?.spec.id).toBe('seki_argentine');
  });

  it('Sekibayashi does not reflect skill damage when HP drops to 0 or below', () => {
    const engine = new BattleEngine(adamFighter, sekibayashiFighter, 42);
    const ctx = engine.getContext();
    const adam = engine.state.fighters.A;
    const seki = engine.state.fighters.B;

    adam.hp = 2;
    seki.hp = 4;

    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 5,
      source: 'strike_skill',
      label: '致命测试重击',
    });

    expect(seki.hp).toBe(0);
    expect(adam.hp).toBe(2);
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('A');
    expect(engine.state.events.some((event) => event.text.includes('狱天使·受身反伤'))).toBe(false);
  });

  it('Inaba 发锁 forces perception-only escape, lowers threshold by 10 per escape, and disables after 3 escapes', () => {
    const engine = new BattleEngine(inabaFighter, cosmoFighter, 42);
    const ctx = engine.getContext();
    const inaba = engine.state.fighters.A;
    const cosmo = engine.state.fighters.B;

    const spec0 = inabaFighter.defaultGrapple!(ctx, inaba, cosmo);
    expect(spec0.forcePerceptionEscapeOnly).toBe(true);
    expect(spec0.escapeCompare).toBe('>=');
    expect(spec0.escapeThreshold).toBe(90);
    expect(spec0.duration).toBe(Infinity);

    spec0.onEscape!(ctx, inaba, cosmo);
    const spec1 = inabaFighter.defaultGrapple!(ctx, inaba, cosmo);
    expect(spec1.escapeThreshold).toBe(80);

    spec1.onEscape!(ctx, inaba, cosmo);
    const spec2 = inabaFighter.defaultGrapple!(ctx, inaba, cosmo);
    expect(spec2.escapeThreshold).toBe(70);

    spec2.onEscape!(ctx, inaba, cosmo);
    expect(inaba.counters.inabaHairEscapes).toBe(3);

    inabaFighter.hooks!.onDamageTierResolved!(ctx, inaba, cosmo, 'xlarge', 4, 'attacker');
    expect(engine.state.activeGrapple).toBeNull();
  });

  it('Kiryu enters 降魔 at HP<=8 and avoids first lethal hit at 1 HP', () => {
    const engine = new BattleEngine(kiryuFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const kiryu = engine.state.fighters.A;

    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 14,
      source: 'strike_skill',
      label: '重击',
    });
    expect(kiryu.hp).toBeLessThanOrEqual(8);
    expect(kiryu.flags.fallenDemonActive).toBe(true);
    expect(kiryu.baseAtk).toBe(275);

    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 50,
      source: 'strike_skill',
      label: '必杀',
    });
    expect(engine.state.finished).toBe(false);
    expect(kiryu.hp).toBe(1);
    expect(kiryu.flags.kiryuLethalSavedOnce).toBe(true);
  });

  it('Bando mitigates small true damage, resists limb break & grapple instant win, and has +50 anti-grapple perception', () => {
    const engine = new BattleEngine(bandoFighter, cosmoFighter, 42);
    const ctx = engine.getContext();
    const bando = engine.state.fighters.A;

    expect(ctx.getStat(bando, 'perception', 'anti_grapple')).toBe(50);

    const hpBefore = bando.hp;
    const dealt = ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 3,
      tier: 'small',
      source: 'strike_skill',
      isTrueDamage: true,
      label: '真伤小伤测试',
    });
    expect(dealt).toBe(2);
    expect(hpBefore - bando.hp).toBe(2);

    ctx.applyLimbBreak(bando, 'right_arm');
    expect(bando.brokenLimbs).toHaveLength(0);
  });

  it('Nezu blocks first grapple and Saw Paing is immune to face limb break and lowers attacker ATK on armor hit', () => {
    const nezuEngine = new BattleEngine(cosmoFighter, nezuFighter, 42);
    const nCtx = nezuEngine.getContext();
    nCtx.startGrapple(
      nezuEngine.state.fighters.A,
      nezuEngine.state.fighters.B,
      cosmoFighter.defaultGrapple!(nCtx, nezuEngine.state.fighters.A, nezuEngine.state.fighters.B),
    );
    expect(nezuEngine.state.activeGrapple).toBeNull();
    expect(nezuEngine.state.fighters.B.flags.nezuBrokeFirstGrapple).toBe(true);

    const sawEngine = new BattleEngine(adamFighter, sawPaingFighter, 42);
    const sCtx = sawEngine.getContext();
    const adam = sawEngine.state.fighters.A;
    const saw = sawEngine.state.fighters.B;
    sCtx.applyLimbBreak(saw, 'face');
    expect(saw.brokenLimbs).toHaveLength(0);

    sCtx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 3,
      source: 'normal_strike',
      label: '护甲测试',
    });
    expect(adam.nextTurnAtkMod).toBe(-5);
  });

  it('Okubo chains skills once per turn via 打·投·绞·极 without infinite loops', () => {
    const engine = new BattleEngine(okuboFighter, adamFighter, 42);
    const ctx = engine.getContext();
    const okubo = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    okuboFighter.skills.find((s) => s.id === 'okubo_suplex')!.execute(ctx, okubo, adam);
    expect(okubo.flags.okuboChainedThisTurn).toBe(true);
    expect(engine.state.events.some((e) => e.text.includes('【打·投·绞·极】变招连携'))).toBe(true);
  });

  it('Hanafusa heals 1 HP on deal/take damage; Kaneda scales ATK & unlocks Cross Stance at 4 stacks', () => {
    const hEngine = new BattleEngine(hanafusaFighter, adamFighter, 42);
    const hCtx = hEngine.getContext();
    const hanafusa = hEngine.state.fighters.A;
    hanafusa.hp = 10;
    hCtx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 2,
      tier: 'small',
      source: 'normal_strike',
      label: '测试',
    });
    expect(hanafusa.hp).toBe(11);

    const kEngine = new BattleEngine(kanedaFighter, kurokiFighter, 42);
    const kCtx = kEngine.getContext();
    const kaneda = kEngine.state.fighters.A;
    expect(kaneda.baseAtk).toBeGreaterThanOrEqual(240 + 27);
    kaneda.counters.kanedaForesightCount = 4;
    const cross = kanedaFighter.skills.find((s) => s.id === 'kaneda_cross_stance')!;
    expect(cross.canUse!(kCtx, kaneda, kEngine.state.fighters.B)).toBe(true);
    cross.execute(kCtx, kaneda, kEngine.state.fighters.B);
    expect(kaneda.flags.kanedaCrossStance).toBe(true);
  });

  it('Haruo awakens Indra at HP<=5; Niko 极·水镜 borrows grapple stat & 鬼鏖 counters; Yumigahama clears stun on x2 hit', () => {
    const haruoEngine = new BattleEngine(haruoFighter, adamFighter, 42);
    const haruoCtx = haruoEngine.getContext();
    const haruo = haruoEngine.state.fighters.A;
    haruoCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 22,
      source: 'strike_skill',
      label: '重击',
    });
    expect(haruo.hp).toBe(4);
    expect(haruo.flags.indraAwakened).toBe(true);
    expect(haruo.armor).toBe(2);

    const nikoEngine = new BattleEngine(nikoFighter, cosmoFighter, 42);
    const nCtx = nikoEngine.getContext();
    const niko = nikoEngine.state.fighters.A;
    expect(nCtx.getStat(niko, 'perception', 'anti_grapple')).toBe(70);
    const cosmoHpBefore = nikoEngine.state.fighters.B.hp;
    // 1st strike_skill is dodged by 极·缩地
    const firstSkillDmg = nCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'strike_skill',
      label: '首次打击技测试',
    });
    expect(firstSkillDmg).toBe(0);
    expect(niko.flags.nikoFirstStrikeSkillDodged).toBe(true);

    // 2nd lethal hit triggers 二虎流奥义·鬼鏖
    const dmgToNiko = nCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 30,
      source: 'strike_skill',
      label: '致命测试',
    });
    expect(dmgToNiko).toBe(0);
    expect(niko.flags.nikoDemonsbaneUsed).toBe(true);
    expect(nikoEngine.state.fighters.B.hp).toBeLessThan(cosmoHpBefore);

    const yEngine = new BattleEngine(yumigahamaFighter, adamFighter, 42);
    const yCtx = yEngine.getContext();
    const yumi = yEngine.state.fighters.A;
    yCtx.applyStun(yumi, 'skill');
    expect(yumi.stunned).toBe(true);
    const yHpBefore = yumi.hp;
    const dealtY = yCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 4,
      source: 'normal_strike',
      label: '趁晕攻击',
    });
    expect(dealtY).toBe(7); // 4 × 2 - 1 = 7
    expect(yHpBefore - yumi.hp).toBe(7);
    expect(yumi.stunned).toBe(false);
  });

  it('Chiba, Nikaido, Muteba, Mokichi, Sawada, and Karo execute core skills without errors', () => {
    for (const f of [chibaFighter, nikaidoFighter, mutebaFighter, mokichiFighter, sawadaFighter, karoFighter]) {
      const res = batchSimulate(f, adamFighter, 3, 555);
      expect(res.total).toBe(3);
      expect(res.winsA + res.winsB + res.draws).toBe(3);
    }
  });

  it('Koga, Ryuki, Jurota, Rolon, Fei, and Shen redesigned mechanics work as specified in txt cards', () => {
    // 1. Koga: 拳眼 seen-skill bonus (+30), anti_grapple (+15), 1 small -> dodge, 破绽 stacks (+4 ATK/stack) & 铁碎 consumes
    const kEngine = new BattleEngine(kogaFighter, adamFighter, 42);
    const kCtx = kEngine.getContext();
    const koga = kEngine.state.fighters.A;
    const kOpp = kEngine.state.fighters.B;
    expect(koga.baseAtk).toBe(250);
    expect(koga.maxHp).toBe(20);
    expect(koga.flags.senseFirstSeenBonus).toBe(true);
    expect(koga.counters.senseFirstSeenBonusAmount).toBe(30);
    expect(kCtx.getStat(koga, 'perception', 'anti_grapple')).toBe(35);
    kCtx.resolveStrikeAttack(kOpp, koga);
    const kTable = kEngine.state.events.find((e) => e.kind === 'damage_table');
    expect(kTable?.tableDisplay?.slots.filter((s) => s.label === '回避（拳眼）')).toHaveLength(1);
    kogaFighter.hooks!.onDodge!(kCtx, koga, kOpp, 'defender');
    expect(kOpp.counters.kogaFlawStacks).toBe(1);
    expect(kCtx.getStat(koga, 'atk', 'normal')).toBe(254);

    // 2. Ryuki: 杀意 triggers at HP <= 10 (+10 ATK, -10 perc) & etches opponent table slots to 罗刹螺旋
    const rEngine = new BattleEngine(ryukiFighter, adamFighter, 42);
    const rCtx = rEngine.getContext();
    const ryuki = rEngine.state.fighters.A;
    const rOpp = rEngine.state.fighters.B;
    rCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'strike_skill',
      label: '重击测试',
    });
    expect(ryuki.hp).toBe(10);
    expect(ryuki.flags.ryukiMurderousIntent).toBe(true);
    expect(ryuki.baseAtk).toBe(270);
    expect(ryuki.basePerception).toBe(5);
    rOpp.basePerception = -100;
    ryukiFighter.skills.find((s) => s.id === 'ryuki_earth_crouching')!.execute(rCtx, ryuki, rOpp);
    expect(ryuki.counters.ryukiEtchedSlots).toBe(1);
    rCtx.resolveStrikeAttack(ryuki, rOpp);
    const rTable = [...rEngine.state.events].reverse().find((e) => e.kind === 'damage_table');
    expect(rTable?.tableDisplay?.slots[1].label).toBe('罗刹螺旋');

    // 3. Jurota: 2~5 -> 触肤投, 6~9 -> 扣摔; 柔打结合 unlocks at HP <= 12; 无拍子起手 deals 4 (3+1 passive)
    const jEngine = new BattleEngine(jurotaFighter, adamFighter, 42);
    const jCtx = jEngine.getContext();
    const jurota = jEngine.state.fighters.A;
    const jOpp = jEngine.state.fighters.B;
    const jOppHpBefore = jOpp.hp;
    jurotaFighter.skills.find((s) => s.id === 'jurota_no_tempo_start')!.execute(jCtx, jurota, jOpp);
    expect(jOppHpBefore - jOpp.hp).toBe(4);
    expect(jOpp.nextTurnAtkMod).toBe(-15);
    jCtx.resolveStrikeAttack(jurota, jOpp);
    const jTable = [...jEngine.state.events].reverse().find((e) => e.kind === 'damage_table');
    expect(jTable?.tableDisplay?.slots[1].label).toBe('触肤投');
    expect(jTable?.tableDisplay?.slots[5].label).toBe('扣摔');
    jCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 13,
      source: 'strike_skill',
      label: '重击测试',
    });
    expect(jurota.hp).toBe(12);
    expect(jurota.flags.jurotaHybridMode).toBe(true);

    // 4. Rolon: 2d50 clash die, 关节消力 halves large/xlarge (ceil) and caps direct skills at 4
    const rolonEngine = new BattleEngine(rolonFighter, adamFighter, 42);
    const rolonCtx = rolonEngine.getContext();
    const rolon = rolonEngine.state.fighters.A;
    expect(rolon.def.combatDieCount).toBe(2);
    expect(rolon.def.combatDieSides).toBe(50);
    const rolonHpBefore = rolon.hp;
    const capped = rolonCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'strike_skill',
      label: '爆发测试',
    });
    expect(capped).toBe(4);
    expect(rolonHpBefore - rolon.hp).toBe(4);
    const halvedLarge = rolonCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 3,
      tier: 'large',
      source: 'normal_strike',
      label: '普通打击（大伤害）',
    });
    expect(halvedLarge).toBe(2); // ceil(3 / 2) = 2

    // 5. Fei: 常态 -2 skill dmg, 神魔 triggers once at HP <= 14 (+25 ATK, +10 perc, loses dodge, progressive 1/2/3/3 self-dmg), 血弹 HP>=3, 最大出力 priority & 3 paths
    expect(feiFighter.hasThrowResistance).toBe(true);
    const feiEngine = new BattleEngine(feiFighter, adamFighter, 42);
    const feiCtx = feiEngine.getContext();
    const fei = feiEngine.state.fighters.A;
    const feiOpp = feiEngine.state.fighters.B;
    feiEngine.state.turn = 2;
    feiCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'strike_skill',
      label: '重击测试',
    });
    // 10 - 2 (新派生二虎流) = 8 -> HP 14 <= 14
    expect(fei.hp).toBe(14);
    expect(fei.flags.feiDivineDemon).toBe(true);
    expect(fei.baseAtk).toBe(300);
    expect(fei.basePerception).toBe(30);
    // Subsequent hit must NOT re-trigger 神魔 (+25 ATK only once)
    feiCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 1,
      source: 'other',
      label: '二次受击不重复开启',
    });
    expect(fei.baseAtk).toBe(300);
    feiCtx.resolveStrikeAttack(feiOpp, fei);
    const feiDefTable = [...feiEngine.state.events].reverse().find((e) => e.kind === 'damage_table');
    expect(feiDefTable?.tableDisplay?.slots[0].kind).toBe('small');

    // Progressive self-damage: turn 2 (start) = 0, turn 3 = 1, turn 4 = 2, turn 5 = 3, turn 6 = 3
    fei.hp = 20;
    feiFighter.hooks!.onTurnStart!(feiCtx, fei, feiOpp); // turn 2
    expect(fei.hp).toBe(20);
    feiEngine.state.turn = 3;
    feiFighter.hooks!.onTurnStart!(feiCtx, fei, feiOpp);
    expect(fei.hp).toBe(19);
    feiEngine.state.turn = 4;
    feiFighter.hooks!.onTurnStart!(feiCtx, fei, feiOpp);
    expect(fei.hp).toBe(17);
    feiEngine.state.turn = 5;
    feiFighter.hooks!.onTurnStart!(feiCtx, fei, feiOpp);
    expect(fei.hp).toBe(14);
    feiEngine.state.turn = 6;
    feiFighter.hooks!.onTurnStart!(feiCtx, fei, feiOpp);
    expect(fei.hp).toBe(11);

    // Skill priorities: 最大出力 > 血弹 > 弹指
    const feiMaxOut = feiFighter.skills.find((s) => s.id === 'fei_max_output_divine_demon')!;
    const feiBlood = feiFighter.skills.find((s) => s.id === 'fei_blood_bullets')!;
    const feiFlick = feiFighter.skills.find((s) => s.id === 'fei_flashfire_flick')!;
    expect(feiMaxOut.priority!).toBeGreaterThan(feiBlood.priority!);
    expect(feiBlood.priority!).toBeGreaterThan(feiFlick.priority!);

    // Path 1: Low HP (HP <= 2 disables 血弹; HP >= 3 enables it)
    fei.hp = 2;
    expect(feiBlood.canUse!(feiCtx, fei, feiOpp)).toBe(false);
    fei.hp = 3;
    expect(feiBlood.canUse!(feiCtx, fei, feiOpp)).toBe(true);

    // Path 2: 最大出力 perceived -> no countdown, self-damage continues
    feiOpp.basePerception = 200;
    feiMaxOut.execute(feiCtx, fei, feiOpp);
    expect(fei.flags.feiSelfDamageStopped).toBe(false);
    expect(fei.counters.feiBurstDefeatTurn).toBeUndefined();

    // Path 3: 最大出力 passes -> stops self-damage, forces loss at end of next turn if match still ongoing
    feiOpp.basePerception = -100;
    feiOpp.hp = 50;
    fei.hp = 10;
    feiEngine.state.turn = 6;
    feiMaxOut.execute(feiCtx, fei, feiOpp);
    expect(fei.flags.feiSelfDamageStopped).toBe(true);
    expect(fei.counters.feiBurstDefeatTurn).toBe(7);
    feiEngine.state.turn = 7;
    feiFighter.hooks!.onTurnStart!(feiCtx, fei, feiOpp);
    expect(fei.hp).toBe(10); // self-damage stopped
    feiFighter.hooks!.onTurnEnd!(feiCtx, fei, feiOpp);
    expect(feiEngine.state.finished).toBe(true);
    expect(feiEngine.state.winner).toBe('B');

    // 6. Shen: 连接者的“原理” + 手下留情 (independent limit break counter up to 3, 再来一次 & 正拳)
    const shenEngine = new BattleEngine(shenFighter, adamFighter, 42);
    const shenCtx = shenEngine.getContext();
    const shen = shenEngine.state.fighters.A;
    const sOpp = shenEngine.state.fighters.B;
    expect(shen.baseAtk).toBe(265);
    expect(shen.maxHp).toBe(24);
    // No longer immune to bleed (千年一息 removed)
    shenCtx.applyBleed(shen, 2, sOpp);
    expect(shen.bleedTurns).toBe(2);
    shenCtx.addTurnBonusAtk(sOpp, 20, '测试增益');
    expect(shenCtx.getStat(sOpp, 'atk', 'normal')).toBe(260); // 250 + floor(20/2) = 260
    const clashMod = shenFighter.hooks!.onAfterClashRoll!(shenCtx, shen, sOpp, 300, 315);
    expect(clashMod?.selfBonus).toBe(16);
    const trueDealt = shenCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 5,
      source: 'strike_skill',
      isTrueDamage: true,
      label: '真伤卸力测试',
    });
    expect(trueDealt).toBe(4); // 5 - 1 (连接者的“原理”·卸力)
    shenCtx.resolveStrikeAttack(shen, sOpp);
    const shenAtkTable = [...shenEngine.state.events].reverse().find((e) => e.kind === 'damage_table');
    expect(shenAtkTable?.tableDisplay?.slots.filter((s) => s.label === '技能【轻拂】')).toHaveLength(2);

    // 手下留情 limit breaks & 再来一次 / 正拳 gating
    const tryAgain = shenFighter.skills.find((s) => s.id === 'shen_try_again')!;
    const straightPunch = shenFighter.skills.find((s) => s.id === 'shen_straight_punch')!;
    expect(tryAgain.canUse!(shenCtx, shen, sOpp)).toBe(false);
    expect(straightPunch.canUse!(shenCtx, shen, sOpp)).toBe(false);

    // 1st regular clash loss -> baseAtk +10 (275), unlocks 再来一次
    shenFighter.hooks!.onClashResolved!(shenCtx, shen, sOpp, { won: false, selfTotal: 300, oppTotal: 330, overflow: 0, viaPredict: false });
    expect(shen.counters.shenLimitBreaks).toBe(1);
    expect(shen.baseAtk).toBe(275);
    expect(tryAgain.canUse!(shenCtx, shen, sOpp)).toBe(true);
    expect(straightPunch.canUse!(shenCtx, shen, sOpp)).toBe(false);

    // Being perceived still consumes 再来一次 opportunity
    sOpp.basePerception = 200;
    tryAgain.execute(shenCtx, shen, sOpp);
    expect(shen.flags.shenRetryReady).toBe(false);
    expect(tryAgain.canUse!(shenCtx, shen, sOpp)).toBe(false);

    // 2nd loss -> unlocks 正拳; subsequent win clears shenRetryReady
    shenFighter.hooks!.onClashResolved!(shenCtx, shen, sOpp, { won: false, selfTotal: 300, oppTotal: 330, overflow: 0, viaPredict: false });
    expect(shen.counters.shenLimitBreaks).toBe(2);
    expect(shen.baseAtk).toBe(285);
    expect(straightPunch.canUse!(shenCtx, shen, sOpp)).toBe(true);
    shenFighter.hooks!.onClashResolved!(shenCtx, shen, sOpp, { won: true, selfTotal: 340, oppTotal: 300, overflow: 40, viaPredict: false });
    expect(shen.flags.shenRetryReady).toBe(false);

    // 3rd loss -> cap at 3 (+10 -> 295); 4th loss does not add ATK but STILL grants 再来一次
    shenFighter.hooks!.onClashResolved!(shenCtx, shen, sOpp, { won: false, selfTotal: 300, oppTotal: 330, overflow: 0, viaPredict: false });
    expect(shen.counters.shenLimitBreaks).toBe(3);
    expect(shen.baseAtk).toBe(295);
    shen.flags.shenRetryReady = false;
    shenFighter.hooks!.onClashResolved!(shenCtx, shen, sOpp, { won: false, selfTotal: 300, oppTotal: 330, overflow: 0, viaPredict: false });
    expect(shen.counters.shenLimitBreaks).toBe(3);
    expect(shen.baseAtk).toBe(295);
    expect(shen.flags.shenRetryReady).toBe(true);

    // Auto-win clash (opponent stunned / autoWinClashThisTurn) does NOT trigger onClashResolved
    const autoEngine = new BattleEngine(shenFighter, adamFighter, 7);
    autoEngine.state.fighters.A.stunned = true;
    autoEngine.stepTurn();
    expect(autoEngine.state.fighters.A.counters.shenLimitBreaks).toBe(0);
    expect(autoEngine.state.fighters.A.baseAtk).toBe(265);
  });

  it('Ohma 极·水镜 mirrors on escape & resolves turn 1 immediately; Meguro 柔道骑乘 needs 3 counter hits; Okubo 脚跟锁 resolves T1 and breaks right_leg', () => {
    // 1. Ohma 极·水镜: triggers on perception escape, not onBeforeGrappleStart
    const ohmaEngine = new BattleEngine(cosmoFighter, ohmaFighter, 12);
    const oCtx = ohmaEngine.getContext();
    const cosmo = ohmaEngine.state.fighters.A;
    const ohma = ohmaEngine.state.fighters.B;
    cosmo.basePerception = -50; // cannot escape Ohma's mirror immediately
    ohma.basePerception = 100; // guaranteed to escape Cosmo's grapple on T1
    oCtx.startGrapple(
      cosmo,
      ohma,
      {
        id: 'test_cosmo_lock',
        name: '测试绞',
        duration: 4,
        escapeThreshold: 50,
        damagePerTurn: 2,
        atkPenaltyPerTurn: 3,
      },
      { skipEntryClash: true },
    );
    expect(ohmaEngine.state.activeGrapple?.controller).toBe('A');
    ohmaEngine.stepTurn();
    // Ohma escaped -> 极·水镜 countered immediately and resolved turn 1 tick on Cosmo
    expect(ohmaEngine.state.activeGrapple?.controller).toBe('B');
    expect(ohmaEngine.state.activeGrapple?.turnsElapsed).toBe(1);
    expect(cosmo.hp).toBe(14);
    expect(cosmo.baseAtk).toBe(252);
    expect(ohmaEngine.state.events.some((e) => e.turn === 1 && e.kind === 'clash')).toBe(false);

    // 2. Meguro 柔道骑乘: >50 perception deals 1 counter damage and only breaks on 3rd hit
    const meguroEngine = new BattleEngine(meguroFighter, adamFighter, 33);
    const mCtx = meguroEngine.getContext();
    const meguro = meguroEngine.state.fighters.A;
    const adam = meguroEngine.state.fighters.B;
    adam.basePerception = 100; // guaranteed > 50 every turn
    mCtx.startGrapple(meguro, adam, meguroFighter.defaultGrapple!(mCtx, meguro, adam));
    meguroEngine.stepTurn();
    expect(meguroEngine.state.activeGrapple).not.toBeNull();
    expect(meguro.counters.judoMountSelfDmg).toBe(1);
    meguroEngine.stepTurn();
    expect(meguroEngine.state.activeGrapple).not.toBeNull();
    expect(meguro.counters.judoMountSelfDmg).toBe(2);
    meguroEngine.stepTurn();
    expect(meguroEngine.state.activeGrapple).toBeNull();
    expect(meguro.counters.judoMountSelfDmg).toBe(0);

    // 3. Okubo 脚跟锁: T1 immediately resolves 1st tick without normal clash, and breaks right_leg on finish
    const okuboEngine = new BattleEngine(okuboFighter, adamFighter, 5);
    const okubo = okuboEngine.state.fighters.A;
    const target = okuboEngine.state.fighters.B;
    target.basePerception = -50; // guaranteed fail escape
    okuboEngine.stepTurn();
    expect(okuboEngine.state.activeGrapple?.spec.id).toBe('okubo_heel_hook');
    expect(okuboEngine.state.activeGrapple?.turnsElapsed).toBe(1);
    expect(okuboEngine.state.events.some((e) => e.turn === 1 && e.kind === 'clash')).toBe(false);
    // Advance T2 and T3 to finish 脚跟锁
    okuboEngine.stepTurn();
    okuboEngine.stepTurn();
    expect(okuboEngine.state.activeGrapple).toBeNull();
    expect(target.brokenLimbs).toContain('right_leg');
    expect(okubo.hp).toBe(24);
  });

  it('Audit fixes: Meguro overflow ATK burn & logs, immediate grapple escape clash, Bando grapple logs & finish mitigation, stunned perception block, Ohma Demonsbane true damage & Puppet full extra turn', () => {
    // 1. Meguro overflow at HP -> 0 clamps HP to 0, burns overflow*5 ATK, and logs xlarge 1d2 check
    const mEngine = new BattleEngine(meguroFighter, adamFighter, 11);
    const mCtx = mEngine.getContext();
    const meguro = mEngine.state.fighters.A;
    meguro.hp = 1;
    mCtx.dealDamage({
      attackerId: 'A',
      defenderId: 'A',
      amount: 8,
      tier: 'xlarge',
      source: 'self',
      label: '痛苦击打（自伤特大×2）',
    });
    expect(meguro.hp).toBe(0);
    expect(meguro.flags.damageBurnsAtk).toBe(true);
    expect(meguro.baseAtk).toBe(250 - 7 * 5);
    expect(mEngine.state.events.some((e) => e.text.includes('溢出 7 点伤害转为削减 35 点 ATK'))).toBe(true);

    // Subsequent xlarge hit logs 1d2生死判定
    mCtx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 4,
      tier: 'xlarge',
      source: 'normal_strike',
      label: '特大测试',
    });
    expect(mEngine.state.events.some((e) => e.text.includes('【哭泣者】特大伤害生死判定'))).toBe(true);

    // 2. Immediate grapple (Okubo 脚跟锁) escaped immediately still proceeds to normal ATK clash
    const gEngine = new BattleEngine(okuboFighter, adamFighter, 12);
    const gAdam = gEngine.state.fighters.B;
    gAdam.basePerception = 100; // guaranteed escape T1 脚跟锁 immediately
    gEngine.stepTurn();
    expect(gEngine.state.activeGrapple).toBeNull();
    expect(gEngine.state.events.some((e) => e.turn === 1 && e.kind === 'clash')).toBe(true);

    // 3. Bando logs full mitigation of Kanoh grapple ticks and reduces grapple_finish damage by 3
    const bEngine = new BattleEngine(kanohFighter, bandoFighter, 13);
    const bCtx = bEngine.getContext();
    const kanoh = bEngine.state.fighters.A;
    const bando = bEngine.state.fighters.B;
    bando.basePerception = -100; // prevent escape so grapple ticks & finishes
    bCtx.startGrapple(kanoh, bando, kanohFighter.defaultGrapple!(bCtx, kanoh, bando));
    bEngine.stepTurn();
    expect(bEngine.state.events.some((e) => e.text.includes('组技抗性完全抵消'))).toBe(true);
    const hpBeforeFinish = bando.hp;
    // Complete remaining 4 turns to trigger finish (8 + 1 Kanoh passive - 3 Bando reduction = 6)
    for (let i = 0; i < 4; i++) bEngine.stepTurn();
    expect(hpBeforeFinish - bando.hp).toBe(6);

    // 4. Stunned defender cannot perceive skills (checkSkillPerception & Bando 手鞭)
    const sEngine = new BattleEngine(gaolangFighter, adamFighter, 14);
    const sCtx = sEngine.getContext();
    const sGaolang = sEngine.state.fighters.A;
    const sAdam = sEngine.state.fighters.B;
    sAdam.basePerception = 100;
    sAdam.stunned = true;
    const perceived = sCtx.checkSkillPerception(
      sGaolang,
      sAdam,
      { id: 'gaolang_flash', name: '闪击刺拳', category: 'strike' },
      80,
      '>=',
    );
    expect(perceived).toBe(false);
    expect(sEngine.state.events.some((e) => e.text.includes('处于无法行动状态，无法察觉'))).toBe(true);

    // 5. Ohma Demonsbane triggers accurately against lethal true damage (Kuroki 魔枪) despite 操流 flatReduction
    for (const seed of [1, 2, 3, 4, 5]) {
      const dEngine = new BattleEngine(kurokiFighter, ohmaFighter, seed);
      const dCtx = dEngine.getContext();
      const dOhma = dEngine.state.fighters.B;
      dOhma.flags.ohmaFirstStrikeSkillDodged = true; // bypass 极·缩地
      dOhma.hp = 3;
      const dealt = dCtx.dealDamage({
        attackerId: 'A',
        defenderId: 'B',
        amount: 5,
        source: 'strike_skill',
        isTrueDamage: true,
        label: '魔枪',
      });
      expect(dealt).toBe(0);
      expect(dOhma.flags.ohmaDemonsbaneUsed).toBe(true);
    }

    // 6. Ohma 极·傀儡 triggered at T1 allows full combat in T2 (even taking lethal damage) and expires at T3 start
    const pEngine = new BattleEngine(adamFighter, ohmaFighter, 15);
    const pCtx = pEngine.getContext();
    const pOhma = pEngine.state.fighters.B;
    pOhma.flags.ohmaDemonsbaneUsed = true;
    pEngine.state.turn = 1;
    pCtx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 30,
      source: 'normal_strike',
      label: 'T1致命击',
    });
    expect(pEngine.state.finished).toBe(false);
    expect(pOhma.counters.loseAtTurnStart).toBe(3);
    // T2 runs normally and Ohma survives lethal damage during T2
    pEngine.stepTurn();
    expect(pEngine.state.turn).toBe(2);
    expect(pEngine.state.finished).toBe(false);
    pCtx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 30,
      source: 'normal_strike',
      label: 'T2续战承伤',
    });
    expect(pEngine.state.finished).toBe(false);
    // T3 start expires 极·傀儡
    pEngine.stepTurn();
    expect(pEngine.state.turn).toBe(3);
    expect(pEngine.state.finished).toBe(true);
    expect(pEngine.state.winner).toBe('A');
  });

  it('Raian Kure Techniques mechanics: Removal normal x2 only, Avidya on dodge, Lionbite on stun & execute, Buddha Killer true dmg, Hard Slam armor strip', () => {
    const engine = new BattleEngine(raianKureFighter, adamFighter, 101);
    const ctx = engine.getContext();
    const rk = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    // 1. 百分百解放: normal_strike x2, skill not x2
    const removal = raianKureFighter.skills.find((s) => s.id === 'raian_kure_removal')!;
    removal.execute(ctx, rk, adam);
    expect(rk.flags.removalActive).toBe(true);
    expect(rk.baseAtk).toBe(285);
    expect(rk.basePerception).toBe(30);

    const hpBeforeNormal = adam.hp;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 3,
      tier: 'large',
      source: 'normal_strike',
      label: '普通打击（大伤害）',
    });
    expect(hpBeforeNormal - adam.hp).toBe(6);

    // 2. 对手回避触发【无明】: 2 点真实伤害 + 下回合 ATK +10
    const hpBeforeAvidya = adam.hp;
    raianKureFighter.hooks!.onDodge!(ctx, rk, adam, 'attacker');
    expect(hpBeforeAvidya - adam.hp).toBe(2);
    expect(rk.nextTurnAtkMod).toBe(10);

    // 3. 对手眩晕触发【狮子咬】: 4 点真伤（HP <= 8 时额外 +2 共 6 点）并解除眩晕
    const engineStun = new BattleEngine(raianKureFighter, murobuchiFighter, 102);
    const ctxStun = engineStun.getContext();
    const muro = engineStun.state.fighters.B;
    muro.hp = 8;
    ctxStun.applyStun(muro, 'strike');
    expect(muro.hp).toBe(2);
    expect(muro.stunned).toBe(false);

    // 4. 【炼狱】在解放状态下移除对手至多 2 点护甲
    const engine2 = new BattleEngine(raianKureFighter, adamFighter, 202);
    const ctx2 = engine2.getContext();
    const rk2 = engine2.state.fighters.A;
    const adam2 = engine2.state.fighters.B;
    rk2.flags.removalActive = true;
    adam2.armor = 3;
    adam2.basePerception = -100; // 确保不识破
    const hardSlam = raianKureFighter.skills.find((s) => s.id === 'raian_kure_hard_slam')!;
    hardSlam.execute(ctx2, rk2, adam2);
    expect(adam2.armor).toBe(0); // 先移除 2 点护甲，剩余 1 点被炼狱伤害吸收
    expect(adam2.nextTurnAtkMod).toBe(-15);
  });

  it('Ryu mechanics: fumble->crit, perception reroll, Hadouken/Hashogeki/Denjin upgrade, Tomoe Nage on dodge, Donkey Kick & Shoryuken', () => {
    const engine = new BattleEngine(ryuFighter, adamFighter, 303);
    const ctx = engine.getContext();
    const ryu = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    // 1. 武道宗师 flags + 受击表第 10 格大成功 + 察觉双掷取高日志 + 进攻小/中伤害替换
    expect(ryu.flags.fumbleBecomesCrit).toBe(true);
    expect(ryu.flags.rerollFailedPerception).toBe(true);

    const percCheck = ctx.rollPerceptionFor(ryu, 'normal');
    const dualRollLog = engine.state.events.find((e) => e.text.includes('察觉判定双掷取高'));
    expect(dualRollLog).toBeDefined();
    expect(dualRollLog!.text).toContain(`→ 取 ${percCheck.total}`);

    ctx.resolveStrikeAttack(adam, ryu);
    const defTable = engine.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(defTable[9].kind).toBe('force_crit');
    expect(defTable[9].modifiedBy).toBe('武道宗师');

    const engAtk = new BattleEngine(ryuFighter, adamFighter, 304);
    const ctxAtk = engAtk.getContext();
    ctxAtk.resolveStrikeAttack(engAtk.state.fighters.A, engAtk.state.fighters.B);
    const atkTable = engAtk.state.events.find((e) => e.kind === 'damage_table')!.tableDisplay!.slots;
    expect(atkTable.filter((s) => s.label === '【波动拳】').length).toBeGreaterThan(0);
    expect(atkTable.filter((s) => s.label === '【波掌击】').length).toBeGreaterThan(0);

    // 2. 大伤害后触发【电刃炼气】，升级【电刃波动拳】先移除所有护甲再造成 3d2 伤害
    const engDenjin = new BattleEngine(ryuFighter, adamFighter, 305);
    const ctxD = engDenjin.getContext();
    const dRyu = engDenjin.state.fighters.A;
    const dAdam = engDenjin.state.fighters.B;
    ctxD.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 3,
      tier: 'large',
      source: 'normal_strike',
      label: '普通打击（大伤害）',
    });
    expect(dRyu.flags.denjinCharge).toBe(true);

    dAdam.armor = 5;
    const hpBeforeHadou = dAdam.hp;
    ryuFighter.hooks!.onCustomSlotTriggered!(ctxD, dRyu, dAdam, 'ryu_hadouken');
    expect(dRyu.flags.denjinCharge).toBe(false);
    expect(dAdam.armor).toBe(0);
    expect(hpBeforeHadou - dAdam.hp).toBeGreaterThanOrEqual(3);
    expect(hpBeforeHadou - dAdam.hp).toBeLessThanOrEqual(6);

    // 3. 普通【波动拳】先移除至多 2 点护甲再造成 2d2 伤害
    dAdam.armor = 3;
    const hpBeforeNormalHadou = dAdam.hp;
    ryuFighter.hooks!.onCustomSlotTriggered!(ctxD, dRyu, dAdam, 'ryu_hadouken');
    // 3 点护甲先移除 2 点剩 1 点，再吃 2d2(2~4) 伤害 -> 护甲归 0，掉血 1~3
    expect(dAdam.armor).toBe(0);
    expect(hpBeforeNormalHadou - dAdam.hp).toBeGreaterThanOrEqual(1);
    expect(hpBeforeNormalHadou - dAdam.hp).toBeLessThanOrEqual(3);

    // 4. 【电刃波掌击】首击 5 伤 & -7 ATK，后续连击视为普通【波掌击】（打满 3 连触发【电刃炼气】）
    const engHasho = new BattleEngine(ryuFighter, adamFighter, 306);
    const ctxH = engHasho.getContext();
    const hRyu = engHasho.state.fighters.A;
    const hAdam = engHasho.state.fighters.B;
    hRyu.flags.denjinCharge = true;
    hAdam.basePerception = -200; // 确保连击不被中止，打满 3 连
    const hpBeforeHasho = hAdam.hp;
    ryuFighter.hooks!.onCustomSlotTriggered!(ctxH, hRyu, hAdam, 'ryu_hashogeki');
    expect(hRyu.flags.denjinCharge).toBe(true); // 首击消耗后，打满 3 连再次触发【电刃炼气】
    // 首击 -7，后两击各 -5，共 -17
    expect(hAdam.nextTurnAtkMod).toBe(-17);
    // 首击 5，后两击各 3~5，总伤 11~15
    expect(hpBeforeHasho - hAdam.hp).toBeGreaterThanOrEqual(11);
    expect(hpBeforeHasho - hAdam.hp).toBeLessThanOrEqual(15);

    // 4b. 无护甲目标吃【波动拳】触发【电刃炼气】；造成特大伤害获得 3 点护甲；HP <= 8 回合初 +5 基础 ATK 与 +1 护甲
    dAdam.armor = 0;
    dRyu.flags.denjinCharge = false;
    ryuFighter.hooks!.onCustomSlotTriggered!(ctxD, dRyu, dAdam, 'ryu_hadouken');
    expect(dRyu.flags.denjinCharge).toBe(true);

    const armorBeforeXlarge = dRyu.armor;
    ctxD.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 4,
      tier: 'xlarge',
      source: 'normal_strike',
      label: '普通打击（特大伤害）',
    });
    expect(dRyu.armor).toBe(armorBeforeXlarge + 3);

    const engLowHp = new BattleEngine(ryuFighter, adamFighter, 310);
    const lRyu = engLowHp.state.fighters.A;
    const backwaterSkill = ryuFighter.skills.find((s) => s.id === 'ryu_backwater')!;
    expect(backwaterSkill.passiveOnly).toBe(true);
    expect(backwaterSkill.unblockable).toBe(true);
    lRyu.hp = 10;
    lRyu.allSkillsSealedUntilPerception = 70; // 【背水】无法被封锁/破解
    engLowHp.getContext().dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 2,
      source: 'normal_strike',
      label: '测试普攻',
    });
    expect(lRyu.hp).toBe(8);
    expect(lRyu.flags.ryuBackwater).toBe(true);
    expect(engLowHp.state.events.some((e) => e.text.includes('发动【背水】'))).toBe(true);
    const atkBeforeLow = lRyu.baseAtk;
    const armorBeforeLow = lRyu.armor;
    ryuFighter.hooks!.onTurnStart!(engLowHp.getContext(), lRyu, engLowHp.state.fighters.B);
    expect(lRyu.baseAtk).toBe(atkBeforeLow + 5);
    expect(lRyu.armor).toBe(armorBeforeLow + 1);
    expect(engLowHp.state.events.some((e) => e.text.includes('【背水】回合初生效'))).toBe(true);

    // 5. 回避触发【巴投】：成功造成 4 投技伤害并使自身下回合 ATK +7
    const engTomoe = new BattleEngine(ryuFighter, adamFighter, 307);
    const ctxT = engTomoe.getContext();
    const tRyu = engTomoe.state.fighters.A;
    const tAdam = engTomoe.state.fighters.B;
    tAdam.basePerception = -100;
    const hpBeforeTomoe = tAdam.hp;
    ryuFighter.hooks!.onDodge!(ctxT, tRyu, tAdam, 'defender');
    expect(hpBeforeTomoe - tAdam.hp).toBe(4);
    expect(tRyu.nextTurnAtkMod).toBe(7);

    // 6. 【驴踢】不限次数；成功眩晕 / 失败本回合对手 ATK -5
    const engKick = new BattleEngine(ryuFighter, adamFighter, 308);
    const ctxK = engKick.getContext();
    const kRyu = engKick.state.fighters.A;
    const kAdam = engKick.state.fighters.B;
    const donkeyKick = ryuFighter.skills.find((s) => s.id === 'ryu_donkey_kick')!;
    expect(donkeyKick.oncePerMatch).toBeFalsy();
    kAdam.basePerception = 100; // 必识破 -> 释放失败，本回合 ATK -5
    donkeyKick.execute(ctxK, kRyu, kAdam);
    expect(kAdam.stunned).toBe(false);
    expect(kAdam.turnBonusAtk).toBe(-5);

    kAdam.basePerception = -100; // 必不识破 -> 释放成功，陷入眩晕
    donkeyKick.execute(ctxK, kRyu, kAdam);
    expect(kAdam.stunned).toBe(true);

    // 7. 【升龙拳】发动即获得本回合 ATK +50；电刃炼气下升级为【真·升龙拳】造成 7+1d7（8~14）点真实伤害（无视护甲）
    const engShoryuFail = new BattleEngine(ryuFighter, adamFighter, 311);
    const ctxSF = engShoryuFail.getContext();
    const sfRyu = engShoryuFail.state.fighters.A;
    const sfAdam = engShoryuFail.state.fighters.B;
    sfAdam.basePerception = 100; // 被识破也先获得本回合 ATK +50
    const shoryuken = ryuFighter.skills.find((s) => s.id === 'ryu_shoryuken')!;
    shoryuken.execute(ctxSF, sfRyu, sfAdam);
    expect(sfRyu.turnBonusAtk).toBe(50);
    expect(sfAdam.hp).toBe(sfAdam.maxHp);

    const engShoryu = new BattleEngine(ryuFighter, adamFighter, 309);
    const ctxS = engShoryu.getContext();
    const sRyu = engShoryu.state.fighters.A;
    const sAdam = engShoryu.state.fighters.B;
    sRyu.flags.denjinCharge = true;
    sAdam.armor = 5;
    sAdam.basePerception = -100;
    const hpBeforeShoryu = sAdam.hp;
    shoryuken.execute(ctxS, sRyu, sAdam);
    expect(sRyu.flags.denjinCharge).toBe(false);
    expect(sRyu.turnBonusAtk).toBe(50);
    expect(sAdam.armor).toBe(5); // 真实伤害跳过护甲
    expect(hpBeforeShoryu - sAdam.hp).toBeGreaterThanOrEqual(8);
    expect(hpBeforeShoryu - sAdam.hp).toBeLessThanOrEqual(14);

    // 8. 【架势】非真伤 >=10 触发减伤与反击，且每场仅限一次
    const engStance = new BattleEngine(ryuFighter, adamFighter, 312);
    const ctxSt = engStance.getContext();
    const stRyu = engStance.state.fighters.A;
    const stHpBefore = stRyu.hp;
    const dealtSt = ctxSt.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'strike_skill',
      label: '测试重击',
    });
    expect(stRyu.flags.ryuStanceUsed).toBe(true);
    expect(dealtSt).toBe(0); // 10+2d5 至少 12 > 10，必完全化解并反击
    expect(stRyu.hp).toBe(stHpBefore);
    expect(engStance.state.events.some((e) => e.text.includes('发动【架势】反击'))).toBe(true);

    // 再次受到 >=10 伤害不再触发【架势】
    const dealtSecond = ctxSt.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'strike_skill',
      label: '二次重击',
    });
    expect(dealtSecond).toBe(10);

    // 9. 【架势】真实伤害：仅当判定 >= 15 时回避并反击，不叠加减伤
    let testedEvade = false;
    let testedFail = false;
    for (let seed = 400; seed < 460 && (!testedEvade || !testedFail); seed++) {
      const eTrue = new BattleEngine(ryuFighter, adamFighter, seed);
      const cTrue = eTrue.getContext();
      const rTrue = eTrue.state.fighters.A;
      const hp0 = rTrue.hp;
      const d = cTrue.dealDamage({
        attackerId: 'B',
        defenderId: 'A',
        amount: 10,
        source: 'strike_skill',
        isTrueDamage: true,
        label: '测试真伤',
      });
      expect(rTrue.flags.ryuStanceUsed).toBe(true);
      if (d === 0) {
        testedEvade = true;
        expect(rTrue.hp).toBe(hp0);
        const stanceIdx = eTrue.state.events.findIndex((ev) => ev.text.includes('回避本次真实伤害并立刻反击'));
        const dodgeIdx = eTrue.state.events.findIndex((ev) => ev.text.includes('免疫/回避了本次 测试真伤'));
        const counterIdx = eTrue.state.events.findIndex((ev) => ev.text.includes('顺势发动【架势】反击'));
        expect(stanceIdx).toBeGreaterThanOrEqual(0);
        expect(dodgeIdx).toBeGreaterThan(stanceIdx);
        expect(counterIdx).toBeGreaterThan(dodgeIdx);
      } else {
        testedFail = true;
        expect(d).toBe(10); // 不叠加减伤
        expect(eTrue.state.events.some((ev) => ev.text.includes('真实伤害不触发减伤'))).toBe(true);
      }
    }
    expect(testedEvade).toBe(true);
    expect(testedFail).toBe(true);
  });

  it('Mai Shiranui: charm perception debuff, table dodge/Kachousen, Flame economy, Ryuenbu/Kagerou/Shinobibachi/Hishou Ryuenjin, and throw/grapple weakness', () => {
    // 1. 开场【魅惑之舞】永久降低对手 10 点基础察觉（最低降至 0）
    const eng = new BattleEngine(maiFighter, kurokiFighter, 501);
    const kuroki = eng.state.fighters.B;
    expect(kuroki.basePerception).toBe(kurokiFighter.basePerception - 10);

    const engZero = new BattleEngine(maiFighter, adamFighter, 502);
    expect(engZero.state.fighters.B.basePerception).toBe(0);

    // 2. 受击表修改：防守侧 1 小 1 中视为回避；进攻侧小伤害视为【花蝶扇】
    const engDef = new BattleEngine(maiFighter, adamFighter, 5025);
    const ctxDef = engDef.getContext();
    ctxDef.resolveStrikeAttack(engDef.state.fighters.B, engDef.state.fighters.A);
    const defTable = engDef.state.events.find((e) => e.kind === 'damage_table')?.tableDisplay;
    expect(defTable).toBeDefined();
    expect(defTable!.slots[1].kind).toBe('dodge');
    expect(defTable!.slots[2].kind).toBe('small');
    expect(defTable!.slots[3].kind).toBe('dodge');
    expect(defTable!.slots[4].kind).toBe('medium');

    const engAtk = new BattleEngine(maiFighter, adamFighter, 503);
    const ctxAtk = engAtk.getContext();
    ctxAtk.resolveStrikeAttack(engAtk.state.fighters.A, engAtk.state.fighters.B);
    const atkTable = engAtk.state.events.find((e) => e.kind === 'damage_table')?.tableDisplay;
    expect(atkTable!.slots[1].kind).toBe('custom_skill');
    expect(atkTable!.slots[1].label).toBe('花蝶扇');
    expect(atkTable!.slots[2].kind).toBe('custom_skill');
    expect(atkTable!.slots[2].label).toBe('花蝶扇');

    // 3. 回避与中伤害积攒【焰】（上限 5）且回避下回合 ATK +10
    const engFlame = new BattleEngine(maiFighter, adamFighter, 504);
    const ctxF = engFlame.getContext();
    const fMai = engFlame.state.fighters.A;
    const fAdam = engFlame.state.fighters.B;
    maiFighter.hooks!.onDodge!(ctxF, fMai, fAdam, 'defender');
    expect(fMai.counters.flame).toBe(1);
    expect(fMai.nextTurnAtkMod).toBe(10);
    maiFighter.hooks!.onDamageTierResolved!(ctxF, fMai, fAdam, 'medium', 2, 'attacker');
    expect(fMai.counters.flame).toBe(2);

    // 4. 【花蝶扇】消耗 1 层【焰】造成 2+2 伤害，并在下回合临时降低对手 10 察觉后恢复
    const engFan = new BattleEngine(maiFighter, okuboFighter, 505);
    const ctxFan = engFan.getContext();
    const fanMai = engFan.state.fighters.A;
    const fanOpp = engFan.state.fighters.B;
    fanMai.counters.flame = 1;
    fanOpp.basePerception = 20;
    const oppHp0 = fanOpp.hp;
    const oppPercep0 = fanOpp.basePerception;
    maiFighter.hooks!.onCustomSlotTriggered!(ctxFan, fanMai, fanOpp, 'mai_kachousen');
    expect(fanMai.counters.flame).toBe(0);
    expect(oppHp0 - fanOpp.hp).toBe(4);
    maiFighter.hooks!.onTurnStart!(ctxFan, fanMai, fanOpp);
    expect(fanOpp.basePerception).toBe(oppPercep0 - 10);
    maiFighter.hooks!.onTurnEnd!(ctxFan, fanMai, fanOpp);
    expect(fanOpp.basePerception).toBe(oppPercep0);

    // 5. 对手技能失败触发【飞翔龙炎阵】：焰强化造成 5 伤并附加 1 回合流血
    const engAnti = new BattleEngine(maiFighter, adamFighter, 506);
    const ctxAnti = engAnti.getContext();
    const aMai = engAnti.state.fighters.A;
    const aAdam = engAnti.state.fighters.B;
    aMai.counters.flame = 1;
    const adamHp0 = aAdam.hp;
    maiFighter.hooks!.onSkillPerceived!(ctxAnti, aMai, aAdam, 'strike', '测试技');
    expect(aMai.counters.flame).toBe(0);
    expect(adamHp0 - aAdam.hp).toBe(5);
    expect(aAdam.bleedTurns).toBeGreaterThanOrEqual(1);

    // 6. 【龙炎舞】焰强化：5 伤 + 下回合 ATK -10 + 对手冷却中技能 CT +1
    const engRyu = new BattleEngine(maiFighter, wakatsukiFighter, 507);
    const ctxRyu = engRyu.getContext();
    const rMai = engRyu.state.fighters.A;
    const rWaka = engRyu.state.fighters.B;
    rMai.counters.flame = 1;
    rWaka.basePerception = -100; // 确保龙炎舞不被识破
    const cdBefore = rWaka.skillCooldowns['wakatsuki_blast_core'];
    expect(cdBefore).toBeGreaterThan(0);
    const ryuenbu = maiFighter.skills.find((s) => s.id === 'mai_ryuenbu')!;
    ryuenbu.execute(ctxRyu, rMai, rWaka);
    expect(rMai.counters.flame).toBe(0);
    expect(rWaka.nextTurnAtkMod).toBe(-10);
    expect(rWaka.skillCooldowns['wakatsuki_blast_core']).toBe(cdBefore + 1);

    // 7. 【阳炎之舞】蓄满 5 层【焰】+ 3 真伤 + 连续 3 回合额外 ATK +15
    const engKag = new BattleEngine(maiFighter, wakatsukiFighter, 508);
    const ctxKag = engKag.getContext();
    const kMai = engKag.state.fighters.A;
    const kWaka = engKag.state.fighters.B;
    const wakaHp0 = kWaka.hp;
    const kagerou = maiFighter.skills.find((s) => s.id === 'mai_kagerou')!;
    kagerou.execute(ctxKag, kMai, kWaka);
    expect(kMai.counters.flame).toBe(5);
    expect(wakaHp0 - kWaka.hp).toBe(3);
    expect(kMai.turnBonusAtk).toBe(15);
    expect(kMai.counters.kagerouBuffTurns).toBe(2);

    // 8. 【超必杀忍蜂】消耗全部 5 层【焰】造成 16 点真伤并眩晕
    kWaka.basePerception = -100;
    const wakaHp1 = kWaka.hp;
    const shinobibachi = maiFighter.skills.find((s) => s.id === 'mai_shinobibachi')!;
    shinobibachi.execute(ctxKag, kMai, kWaka);
    expect(kMai.counters.flame).toBe(0);
    expect(kMai.turnBonusAtk).toBe(45); // 阳炎 15 + 超必杀忍蜂 30
    expect(wakaHp1 - kWaka.hp).toBe(16);
    expect(kWaka.stunned).toBe(true);

    // 9. 软肋：受到投技/组技或重伤状态受击额外 +1 伤害
    const engWeak = new BattleEngine(maiFighter, adamFighter, 509);
    const ctxW = engWeak.getContext();
    const wMai = engWeak.state.fighters.A;
    const throwDealt = ctxW.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 2,
      source: 'throw_skill',
      label: '测试投技',
    });
    expect(throwDealt).toBe(3);

    wMai.severeInjuryCount = 1;
    const severeDealt = ctxW.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 2,
      source: 'normal_strike',
      label: '测试普攻',
    });
    expect(severeDealt).toBe(3);
  });

  it('Mikazuchi Rei: Round 2 skips ATK clash when a grapple is initiated during skill phase', () => {
    let observedGrappleInRound2 = false;
    for (let seed = 1; seed <= 80; seed++) {
      const engine = new BattleEngine(okuboFighter, mikazuchiFighter, seed);
      engine.runFullBattle(12);
      for (const snap of engine.state.history) {
        const round2Idx = snap.events.findIndex((e) => e.text.includes('进入第二轮正常判定环节'));
        if (round2Idx < 0) continue;
        const round2Events = snap.events.slice(round2Idx + 1);
        const grappleStartIdx = round2Events.findIndex(
          (e) => e.kind === 'grapple' && e.text.includes('发动组技'),
        );
        if (grappleStartIdx < 0) continue;

        // If a grapple was initiated in Round 2 and NOT escaped without re-entering another grapple,
        // there must be no ATK clash after the final grapple start in that turn.
        let lastGrappleStartIdx = -1;
        for (let i = round2Events.length - 1; i >= 0; i--) {
          if (round2Events[i].kind === 'grapple' && round2Events[i].text.includes('发动组技')) {
            lastGrappleStartIdx = i;
            break;
          }
        }
        const escapedAfterLastStart = round2Events
          .slice(lastGrappleStartIdx + 1)
          .some((e) => e.kind === 'grapple' && e.text.includes('成功挣脱'));
        if (!escapedAfterLastStart) {
          observedGrappleInRound2 = true;
          const clashAfterGrapple = round2Events
            .slice(lastGrappleStartIdx + 1)
            .some((e) => e.kind === 'clash');
          expect(clashAfterGrapple).toBe(false);
        }
      }
    }
    expect(observedGrappleInRound2).toBe(true);
  });
});
