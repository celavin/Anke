import { describe, expect, it, vi } from 'vitest';
import { BattleEngine } from '../engine';
import { adamFighter, kyoFighter } from '../fighters';

function setup(slot = 6, roll = 65) {
  const dummy = { ...adamFighter, baseAtk: 285, maxHp: 100, hooks: {}, skills: [] };
  const engine = new BattleEngine(kyoFighter, dummy, 42);
  const ctx = engine.getContext();
  const { A: kyo, B: foe } = engine.state.fighters;
  vi.spyOn(ctx.rng, 'd').mockImplementation(sides => sides === 10 ? slot : sides === 100 ? roll : 1);
  kyo.nextClashRoll = 100;
  foe.nextClashRoll = 1;
  return { engine, ctx, kyo, foe };
}

describe('草薙京', () => {
  it.each([
    [6, 30, 4, 71], [6, 31, 7, 1], [6, 64, 7, 34], [6, 65, 12, 100],
    [6, 89, 12, 77], [6, 90, 15, 100], [2, 49, 4, 34], [2, 50, 7, 86],
    [4, 60, 7, 76], [4, 61, 5, 36], [4, 75, 9, 81],
  ])('受击表 %i，预掷 %i → 伤害 %i，剩余 %i', (slot, roll, damage, left) => {
    const { engine, kyo, foe } = setup(slot, roll);
    engine.stepTurn();
    expect(foe.hp).toBe(100 - damage);
    expect(kyo.counters.kyoRoll).toBe(left);
  });

  it('反转后落后十点发动鬼烧，无式保留至下一次胜利', () => {
    const { engine, kyo, foe } = setup(6, 89);
    engine.stepTurn();
    expect(kyo.flags.kyoReady).toBe(true);
    expect(kyo.counters.kyoRoll).toBe(77);
    foe.nextClashRoll = 87;
    engine.stepTurn();
    expect(kyo.hp).toBe(30);
    expect(foe.hp).toBe(85);
    expect(kyo.flags.kyoReady).toBe(true);
    foe.nextClashRoll = 1;
    foe.armor = 2;
    engine.stepTurn();
    expect(foe.hp).toBe(78);
    expect(kyo.flags.kyoUsed).toBe(true);
    expect(kyo.flags.kyoReady).toBe(false);
  });

  it('无式用过后不再反转，零点预掷骰不重掷', () => {
    const { engine, kyo, foe } = setup();
    kyo.flags.kyoUsed = true;
    engine.stepTurn();
    expect(kyo.counters.kyoRoll).toBe(0);
    foe.nextClashRoll = 10;
    engine.stepTurn();
    expect(foe.hp).toBe(85);
    expect(kyo.flags.kyoReady).toBeFalsy();
  });

  it('预掷骰遇到无法行动时过期', () => {
    const { engine, kyo } = setup();
    engine.stepTurn();
    kyo.cannotActNextTurn = true;
    engine.stepTurn();
    expect(kyo.nextClashRoll).toBeUndefined();
    expect(kyo.counters.kyoDue).toBe(0);
  });

  it.each([[20, 9], [30, 10], [40, 1]])('大蛇薙对 %i 点，跳过普通拼点', (roll, damage) => {
    const { engine, kyo, foe } = setup(1);
    kyo.skillCooldowns.kyo_flame = 0;
    kyo.nextClashRoll = 30;
    foe.nextClashRoll = roll;
    engine.stepTurn();
    expect(foe.hp).toBe(100 - damage);
    expect(kyo.stats.clashTotal).toBe(0);
    expect(foe.stats.counterAttacks).toBe(roll > 30 ? 1 : 0);
  });

  it('七十五式·改将回避转为毒咬', () => {
    const { engine, kyo, foe } = setup(1, 30);
    kyo.skillCooldowns.kyo_kick = 0;
    engine.stepTurn();
    expect(foe.hp).toBe(93);
  });
});
