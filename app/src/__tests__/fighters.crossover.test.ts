import { describe, expect, it } from 'vitest';
import { BattleEngine } from '../engine';
import {
  adamFighter,
  kurokiFighter,
  maiFighter,
  okuboFighter,
  ryuFighter,
  wakatsukiFighter,
} from '../fighters';

describe('Crossover Fighters (Ryu & Mai Shiranui) mechanics', () => {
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
});
