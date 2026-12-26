import { describe, expect, it, vi } from 'vitest';
import { BattleEngine } from '../engine';
import type { FighterHooks } from '../engine/types';
import { orochiFighter, ohmaFighter, ryuFighter } from '../fighters';
import { FIGHTER_STATUS_PROVIDERS } from '../fighters/statusDisplay';

function setup(reverse = false, hooks: FighterHooks = {}) {
  const dummy = { ...orochiFighter, id: 'dummy', name: '对手', skills: [], hooks, maxHp: 100 };
  const engine = reverse ? new BattleEngine(dummy, orochiFighter, 1208) : new BattleEngine(orochiFighter, dummy, 1208);
  const ctx = engine.getContext();
  const self = engine.state.fighters[reverse ? 'B' : 'A'];
  const opp = ctx.getOpponent(self.side);
  const dice = self.publicDice!;
  const cast = (name: string) => orochiFighter.skills.find(s => s.name === name)!.execute(ctx, self, opp);
  const clash = (roll: number) => {
    opp.nextClashRoll = roll;
    return ctx.runAtkClash()?.winner.side;
  };
  const damage = (amount: number, isTrueDamage = false) => ctx.dealDamage({
    attackerId: opp.side, defenderId: self.side, amount, source: 'strike_skill', label: '测试', isTrueDamage,
  });
  return { engine, ctx, self, opp, dice, cast, clash, damage };
}

describe('大蛇「地球意志」', () => {
  it.each([false, true])('双方站位均按原稿选骰，终照共 12 点真伤，反向站位 %s', reverse => {
    const { ctx, self, opp, dice, clash, cast } = setup(reverse);
    expect(dice.remaining).toHaveLength(8);
    expect(dice.remaining).toEqual(setup(reverse).dice.remaining);
    dice.remaining = [8, 17, 32, 46, 58, 71, 86, 99];
    for (const roll of [40, 95, 61, 97, 70]) clash(roll);
    expect(dice.heaven).toEqual([46, 99, 71, 86]);
    expect(dice.earth).toEqual([8]);
    expect(dice.remaining).toEqual([17, 32, 58]);
    expect(FIGHTER_STATUS_PROVIDERS.orochi(self, opp).map(x => x.label).join()).toContain('17 / 32 / 58');
    const rng = vi.spyOn(ctx.rng, 'd').mockReturnValue(65);
    opp.armor = 20;
    cast('阳光普照');
    expect(rng).toHaveBeenCalledTimes(1);
    expect(opp.hp).toBe(88);
    expect(opp.armor).toBe(20);
    expect(dice.heaven).toEqual([]);
    expect(dice.earth).toEqual([8]);
  });

  it('同点只移除一枚，平局重掷也只消耗一枚', () => {
    const { dice, clash, ctx } = setup();
    dice.remaining = [20, 20];
    vi.spyOn(ctx.rng, 'd').mockReturnValue(19);
    clash(20);
    expect(dice.heaven).toEqual([20]);
    expect(dice.remaining).toEqual([20]);
  });

  it('技能对拼与突袭不扣公开骰，自动胜利也不扣骰', () => {
    const { ctx, dice, self, opp } = setup();
    ctx.runAtkClash(self);
    opp.stunned = true;
    ctx.runAtkClash();
    expect(dice.remaining.length).toBe(8);
  });

  it('誓约先压低对手骰点，再按转移后的 ATK 选择最小胜骰', () => {
    const { ctx, cast, dice, clash } = setup(true);
    dice.remaining = [10, 11, 51, 99];
    vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
    cast('誓约');
    expect(clash(90)).toBe('B');
    expect(dice.heaven).toEqual([11]);
  });

  it('解除只截取一次达标的单项增益，允许公开骰突破 100', () => {
    const { ctx, dice, opp, self } = setup();
    dice.remaining = [8, 50];
    ctx.addTurnBonusAtk(opp, 19, '小幅');
    ctx.addTurnBonusAtk(opp, 100, '爆发');
    ctx.addTurnBonusAtk(opp, 20, '追加');
    expect(opp.turnBonusAtk).toBe(39);
    expect(dice.remaining).toEqual([50, 108]);
    expect(self.baseAtk).toBe(260);
  });

  it('免疫眩晕和流血，肢破移骰逐步放宽上限，显齐只返还一次', () => {
    const { ctx, dice, self, opp, damage } = setup();
    expect(ctx.applyStun(self, 'skill')).toBe(false);
    ctx.applyBleed(self, 3);
    expect(self.bleedTurns).toBe(0);
    expect(damage(20, true)).toBe(5);
    ctx.applyLimbBreak(self);
    expect(damage(20)).toBe(6);
    for (let i = 0; i < 3; i++) ctx.applyLimbBreak(self);
    expect(dice.earth).toHaveLength(4);
    expect(self.brokenLimbs).toEqual([]);
    expect(damage(11)).toBe(11);
    expect(opp.hp).toBe(95);
  });

  it('普通打击的小中伤害分别触发火阑降与秡', () => {
    const { ctx, self, opp } = setup();
    vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(2).mockReturnValueOnce(4);
    ctx.resolveStrikeAttack(self, opp);
    expect(opp.hp).toBe(96);
    opp.armor = 10;
    ctx.resolveStrikeAttack(self, opp);
    expect([opp.hp, opp.armor]).toEqual([92, 0]);
  });

  it('混仅抽取实际损失，超出治疗上限的部分转为护甲', () => {
    const { ctx, self, opp, cast } = setup();
    vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
    self.hp = 28;
    opp.hp = 16;
    cast('混');
    expect([opp.hp, self.hp, self.armor]).toEqual([10, 30, 4]);
  });

  it('阳光普照跳过受击反应，保命仍触发一次混且不计冷却', () => {
    const after = vi.fn();
    const { ctx, self, opp, cast } = setup(false, {
      onAfterDamageApply: after,
      onLethal(_, f) { f.hp = 6; return true; },
    });
    vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(true);
    const cd = self.skillCooldowns.orochi_soul;
    opp.hp = 3;
    cast('阳光普照');
    expect(opp.hp).toBe(3);
    expect(after).toHaveBeenCalledTimes(1);
    expect(self.skillCooldowns.orochi_soul).toBe(cd);
    cast('阳光普照');
    expect(opp.hp).toBe(6);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('阳光普照等值造成 1 点，结束当前回合，下回合照常拼点', () => {
    const { engine, ctx, self, opp, dice } = setup();
    dice.heaven = [15, 50, 90];
    self.skillCooldowns.orochi_sun = 0;
    self.skillCooldowns.orochi_oath = 0;
    vi.spyOn(ctx.rng, 'd').mockReturnValue(50);
    engine.stepTurn();
    expect(opp.hp).toBe(93);
    expect(self.stats.clashTotal).toBe(0);
    expect(self.skillUseCounts.orochi_oath).toBeUndefined();
    opp.nextClashRoll = 1;
    vi.restoreAllMocks();
    engine.stepTurn();
    expect(self.stats.clashTotal).toBe(1);
  });

  it.each([ohmaFighter, ryuFighter])('阳光普照的致命一击不能被 $name 反击', fighter => {
    const engine = new BattleEngine(orochiFighter, fighter, 19);
    const ctx = engine.getContext();
    const { A: self, B: opp } = engine.state.fighters;
    // 单独验证阳光普照。保命后追加的【混】本身可以被鬼鏖反击。
    self.flags.soulUsed = true;
    opp.hp = 2;
    orochiFighter.skills.find(s => s.id === 'orochi_sun')!.execute(ctx, self, opp);
    expect(opp.flags.ryuStanceUsed).toBeFalsy();
    expect(opp.flags.ohmaDemonsbaneUsed).toBeFalsy();
    expect(self.hp).toBe(30);
  });

  it('王马在极·傀儡保命后能够以鬼鏖反击追加的混', () => {
    const engine = new BattleEngine(orochiFighter, ohmaFighter, 19);
    const { A: self, B: opp } = engine.state.fighters;
    opp.hp = 2;
    orochiFighter.skills.find(s => s.id === 'orochi_sun')!.execute(engine.getContext(), self, opp);
    expect(opp.flags.ohmaPuppetUsed).toBe(true);
    expect(self.flags.soulUsed).toBe(true);
    expect(opp.flags.ohmaDemonsbaneUsed).toBe(true);
  });

  it('下回合增益在生效时被解除，不消耗本回合次数', () => {
    const { engine, ctx, opp, self, dice } = setup();
    dice.remaining = [2, 80];
    ctx.addNextTurnAtkMod(opp, 20, '测试');
    expect(dice.remaining).toEqual([2, 80]);
    self.cannotActNextTurn = opp.cannotActNextTurn = true;
    engine.stepTurn();
    expect(opp.turnBonusAtk).toBe(0);
    expect(dice.remaining).toEqual([22, 80]);
  });

  it('末骰先完成攻击再轮回，前两次重置并降血，第三次直接判负', () => {
    const { engine, ctx, self, opp } = setup();
    self.flags.reactiveSkillsOnly = true;
    vi.spyOn(ctx.rng, 'd').mockReturnValue(2);
    for (let i = 1; i <= 3; i++) {
      self.publicDice!.remaining = [99];
      opp.nextClashRoll = 1;
      engine.stepTurn();
      if (i < 3) {
        expect(self.publicDice!.remaining.length).toBe(8);
        expect(self.publicDice!.earth).toEqual([]);
        expect(self.maxHp).toBe(30 - 10 * i);
        expect(self.hp).toBe(self.maxHp);
        expect(self.baseAtk).toBe(260 + 15 * i);
        expect(opp.hp).toBe(100 - 10 * i);
        expect(self.skillUseCounts.orochi_sun).toBeUndefined();
      }
    }
    expect(engine.state.winner).toBe(opp.side);
    expect(opp.hp).toBe(76);
  });
});
