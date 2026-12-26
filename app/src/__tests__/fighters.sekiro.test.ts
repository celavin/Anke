import { describe, expect, it } from 'vitest';
import { BattleEngine } from '../engine';
import {
  adamFighter,
  getFighterStatusItems,
  kurokiFighter,
  sekiroFighter,
  wakatsukiFighter,
} from '../fighters';

describe('Sekiro (狼「只狼」) mechanics', () => {
  it('initializes posture on both fighters and handles turn-end recovery thresholds & bleed block', () => {
    const engine = new BattleEngine(sekiroFighter, adamFighter, 701);
    const ctx = engine.getContext();
    const wolf = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    expect(wolf.counters.sekiroPosture).toBe(0);
    expect(adam.counters.sekiroPosture).toBe(0);

    // 半血以上回合末回复 2 点，半血及以下回复 1 点
    wolf.counters.sekiroPosture = 5;
    wolf.hp = 10; // > 7.5
    adam.counters.sekiroPosture = 5;
    adam.hp = Math.floor(adam.maxHp / 2); // <= maxHp / 2
    sekiroFighter.hooks!.onTurnEnd!(ctx, wolf, adam);
    expect(wolf.counters.sekiroPosture).toBe(3);
    expect(adam.counters.sekiroPosture).toBe(4);

    // 流血中回合末不回复躯干
    adam.bleedTurns = 2;
    sekiroFighter.hooks!.onTurnEnd!(ctx, wolf, adam);
    expect(adam.counters.sekiroPosture).toBe(4);

    // 状态展示：狼自身有躯干+回生，对手卡有跨角色躯干
    const wolfItems = getFighterStatusItems(wolf, adam);
    const adamItems = getFighterStatusItems(adam, wolf);
    expect(wolfItems.some((i) => i.key === 'sekiro:posture' && i.label.includes('/10'))).toBe(true);
    expect(wolfItems.some((i) => i.key === 'sekiro:resurrect' && i.label.includes('剩余 2 次'))).toBe(true);
    expect(adamItems.some((i) => i.key === 'shared:sekiro_posture' && i.label === '躯干：4/10')).toBe(true);
  });

  it('deflects narrow clash loss (diff <= 25), caps self posture at 9, and punishes heavy loss (diff > 25)', () => {
    const engine = new BattleEngine(sekiroFighter, adamFighter, 702);
    const ctx = engine.getContext();
    const wolf = engine.state.fighters.A;
    const adam = engine.state.fighters.B;

    // 窄幅落败（差值 20 <= 25）：取消对手受击表攻击，自身躯干在 9 点不崩架，对手 +3，下回合 ATK +10
    wolf.counters.sekiroPosture = 9;
    adam.counters.sekiroPosture = 1;
    const wolfHpBefore = wolf.hp;
    sekiroFighter.hooks!.onClashResolved!(ctx, wolf, adam, {
      won: false,
      selfTotal: 300,
      oppTotal: 320,
      overflow: 0,
      viaPredict: false,
    });
    expect(adam.customAttackOverride).toBeTypeOf('function');
    ctx.resolveStrikeAttack(adam, wolf);
    expect(wolf.hp).toBe(wolfHpBefore);
    expect(wolf.stunned).toBe(false);
    expect(wolf.counters.sekiroPosture).toBe(9);
    expect(wolf.nextTurnAtkMod).toBe(10);
    expect(adam.counters.sekiroPosture).toBe(4);

    // 先之先预判直胜（viaPredict: true）绕开弹开与大差值惩罚
    const postureBeforePredict = wolf.counters.sekiroPosture;
    sekiroFighter.hooks!.onClashResolved!(ctx, wolf, adam, {
      won: false,
      selfTotal: 280,
      oppTotal: 330,
      overflow: 0,
      viaPredict: true,
    });
    expect(adam.customAttackOverride).toBeUndefined();
    expect(wolf.counters.sekiroPosture).toBe(postureBeforePredict);

    // 大差值落败（差值 30 > 25）：不触发弹开，自身躯干 +3 达到 10 崩架眩晕并清零
    sekiroFighter.hooks!.onClashResolved!(ctx, wolf, adam, {
      won: false,
      selfTotal: 290,
      oppTotal: 320,
      overflow: 0,
      viaPredict: false,
    });
    expect(adam.customAttackOverride).toBeUndefined();
    expect(wolf.stunned).toBe(true);
    expect(wolf.counters.sekiroPosture).toBe(0);
  });

  it('triggers Deathblow on opponent full posture (6 true dmg when HP > 10, 10 true dmg when HP <= 10) and unlocks 2nd resurrection', () => {
    const engine = new BattleEngine(sekiroFighter, wakatsukiFighter, 703);
    const ctx = engine.getContext();
    const wolf = engine.state.fighters.A;
    const waka = engine.state.fighters.B;

    // 首次归零触发【龙胤回生】至 7 HP，清除眩晕流血与躯干，并锁定第 2 次回生
    wolf.stunned = true;
    wolf.bleedTurns = 3;
    wolf.counters.sekiroPosture = 8;
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 20,
      source: 'other',
      isTrueDamage: true,
      label: '测试致命伤',
    });
    expect(engine.state.finished).toBe(false);
    expect(wolf.hp).toBe(7);
    expect(wolf.stunned).toBe(false);
    expect(wolf.bleedTurns).toBe(0);
    expect(wolf.counters.sekiroPosture).toBe(0);
    expect(wolf.counters.sekiroResurrectCount).toBe(1);
    expect(wolf.flags.sekiroResurrectLocked).toBe(true);

    // 满躯干触发【忍杀】（对手 Hp > 10 → 6 点真伤）并解锁第 2 次回生
    waka.hp = 20;
    waka.armor = 5;
    waka.counters.sekiroPosture = 7;
    sekiroFighter.hooks!.onClashResolved!(ctx, wolf, waka, {
      won: false,
      selfTotal: 300,
      oppTotal: 310,
      overflow: 0,
      viaPredict: false,
    });
    ctx.resolveStrikeAttack(waka, wolf); // 弹开 +3 躯干 → 10 触发忍杀
    expect(waka.hp).toBe(14);
    expect(waka.armor).toBe(5); // 真实伤害穿甲
    expect(waka.counters.sekiroPosture).toBe(0);
    expect(wolf.flags.sekiroResurrectLocked).toBe(false);

    // 第 2 次归零可成功复活；第 3 次归零判负
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 20,
      source: 'other',
      isTrueDamage: true,
      label: '测试二次致命伤',
    });
    expect(engine.state.finished).toBe(false);
    expect(wolf.hp).toBe(7);
    expect(wolf.counters.sekiroResurrectCount).toBe(2);

    // 对手残血（Hp <= 10）满躯干触发【忍杀】→ 10 点真伤直接斩杀
    waka.hp = 10;
    waka.counters.sekiroPosture = 8;
    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 1,
      tier: 'small',
      source: 'normal_strike',
      label: '普通打击（小伤害）',
    });
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('A');
    expect(waka.hp).toBeLessThanOrEqual(0);
  });

  it('blocks second resurrection if Deathblow has not been triggered after first resurrection', () => {
    const engine = new BattleEngine(sekiroFighter, adamFighter, 704);
    const ctx = engine.getContext();
    const wolf = engine.state.fighters.A;

    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 20,
      source: 'other',
      isTrueDamage: true,
      label: '测试首杀',
    });
    expect(wolf.hp).toBe(7);
    expect(wolf.flags.sekiroResurrectLocked).toBe(true);

    // 未忍杀前再次归零，直接失败
    ctx.dealDamage({
      attackerId: 'B',
      defenderId: 'A',
      amount: 10,
      source: 'other',
      isTrueDamage: true,
      label: '测试二杀',
    });
    expect(engine.state.finished).toBe(true);
    expect(engine.state.winner).toBe('B');
  });

  it('triggers Mikiri only on perceived strike active skills and executes Firecracker / Ichimonji / Mortal Blade accurately', () => {
    const engine = new BattleEngine(sekiroFighter, adamFighter, 705);
    const ctx = engine.getContext();
    const wolf = engine.state.fighters.A;
    const adam = engine.state.fighters.B;
    adam.basePerception = -200; // 确保技能测试不被随机识破

    // 识破：仅对打击系生效
    const hpBeforeMikiri = adam.hp;
    sekiroFighter.hooks!.onSkillPerceived!(ctx, wolf, adam, 'throw', '假投技');
    expect(adam.counters.sekiroPosture).toBe(0);
    sekiroFighter.hooks!.onSkillPerceived!(ctx, wolf, adam, 'strike', '假打击技');
    expect(adam.hp).toBe(hpBeforeMikiri - 1);
    expect(adam.counters.sekiroPosture).toBe(4);
    expect(adam.nextTurnAtkMod).toBe(-10);

    // 忍义手·爆竹：ATK -20、阻止回合末回躯干、对手拼点落败额外 +2 躯干
    const firecracker = sekiroFighter.skills.find((s) => s.id === 'sekiro_firecracker')!;
    firecracker.execute(ctx, wolf, adam);
    expect(adam.turnBonusAtk).toBe(-20);
    sekiroFighter.hooks!.onClashOutcome!(ctx, wolf, adam, true);
    expect(adam.counters.sekiroPosture).toBe(6);
    sekiroFighter.hooks!.onTurnEnd!(ctx, wolf, adam);
    expect(adam.counters.sekiroPosture).toBe(6); // 未恢复

    // 苇名一文字·二连：2 次 2 点伤，每次自身躯干 -2，两次均命中总计给对手 +4 躯干（通用 +2 + 二连额外 +2）
    adam.counters.sekiroPosture = 0;
    wolf.counters.sekiroPosture = 6;
    const ichimonji = sekiroFighter.skills.find((s) => s.id === 'sekiro_ichimonji')!;
    const adamHpBeforeIchi = adam.hp;
    ichimonji.execute(ctx, wolf, adam);
    expect(adam.hp).toBe(adamHpBeforeIchi - 4);
    expect(wolf.counters.sekiroPosture).toBe(2);
    expect(adam.counters.sekiroPosture).toBe(4);

    // 不死斩·拜泪：自伤 2 点非致命 + 5 点真伤 + 2 回合流血 + 2 点躯干
    wolf.hp = 2; // 测试非致命保底 1 HP
    adam.hp = 20;
    adam.armor = 4;
    adam.counters.sekiroPosture = 0;
    const mortalBlade = sekiroFighter.skills.find((s) => s.id === 'sekiro_mortal_blade')!;
    mortalBlade.execute(ctx, wolf, adam);
    expect(wolf.hp).toBe(1);
    expect(adam.hp).toBe(15);
    expect(adam.armor).toBe(4);
    expect(adam.bleedTurns).toBe(2);
    expect(adam.counters.sekiroPosture).toBe(2);
  });

  it('handles Sekiro mirror match without double posture gain or double turn-end recovery', () => {
    const engine = new BattleEngine(sekiroFighter, sekiroFighter, 706);
    const ctx = engine.getContext();
    const a = engine.state.fighters.A;
    const b = engine.state.fighters.B;

    ctx.dealDamage({
      attackerId: 'A',
      defenderId: 'B',
      amount: 1,
      tier: 'small',
      source: 'normal_strike',
      label: '普通打击（小伤害）',
    });
    expect(b.counters.sekiroPosture).toBe(2); // 不能被叠成 4

    b.counters.sekiroPosture = 6;
    sekiroFighter.hooks!.onTurnEnd!(ctx, a, b);
    sekiroFighter.hooks!.onTurnEnd!(ctx, b, a);
    expect(b.counters.sekiroPosture).toBe(4); // 只回复 1 次（2 点），不能回成 2

    // 跑完整场战斗与黑木对局，确保无异常且正常终结
    const mirrorFull = new BattleEngine(sekiroFighter, sekiroFighter, 707).runFullBattle(60);
    expect(mirrorFull.finished).toBe(true);
    const vsKuroki = new BattleEngine(sekiroFighter, kurokiFighter, 708).runFullBattle(60);
    expect(vsKuroki.finished).toBe(true);
  });
});
