import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { buildEffectiveDamageTable } from '../engine/damageTable';
import { jotaroFighter as fighter } from '../fighters';
import type { SkillDefinition } from '../engine/types';

function setup(skills: SkillDefinition[] = []) {
  const dummy = { ...fighter, id: 'dummy', name: '陪练', maxHp: 80, hooks: {}, skills, passives: [] };
  const ctx = new BattleEngine(fighter, dummy, 42).getContext();
  const { A: s, B: o } = ctx.state.fighters;
  const dice = vi.spyOn(ctx.rng, 'd');
  const rolls = (...values: number[]) => values.forEach(n => dice.mockReturnValueOnce(n));
  const cast = (id: string) => fighter.skills.find(k => k.id === 'jotaro_' + id)!.execute(ctx, s, o);
  const hit = (amount: number) => ctx.dealDamage({
    attackerId: 'B', defenderId: 'A', amount, label: '测试', source: 'normal_strike',
  });
  return { s, o, ctx, dice, rolls, cast, hit };
}

test('愤怒满 8 立即记录五秒，时间开始流动顺序及最后一击翻倍', () => {
  const { s, o, ctx, rolls, hit } = setup();
  const damage = vi.spyOn(ctx, 'dealDamage');
  rolls(2, 7, 9, 5, 10);
  hit(8);
  expect(s.hp).toBe(16);
  expect(o.hp).toBe(57);
  const shots = damage.mock.calls.slice(1).map(([request]) => request);
  expect(shots.map(r => r.amount)).toEqual([3, 3, 4, 3, 10]);
  expect(shots[2].isTrueDamage).toBe(true);
  expect(shots[4].tier).toBe('xlarge');
});

test('观察只预掷一次，转为全力一击后立即结束', () => {
  const { dice, rolls, cast, o } = setup();
  rolls(1, 4);
  cast('stop');
  expect(dice).toHaveBeenCalledTimes(2);
  expect(o.hp).toBe(76);
});

test('五次接近后补打，六击以上追加眩晕', () => {
  const { rolls, cast, o } = setup();
  rolls(2, 2, 2, 2, 2, 1, 2, 2, 2, 1, 1, 1);
  cast('stop');
  expect(o.hp).toBe(65);
  expect(o.nextTurnAtkMod).toBe(-20);
  rolls(7, 8, 7, 2, 3);
  cast('stop');
  expect(o.hp).toBe(53);
  expect(o.stunned).toBe(true);
});

test('致命伤害不能抢救；时间开始流动击倒后不再出拳', () => {
  const a = setup();
  a.hit(24);
  expect(a.ctx.state.finished).toBe(true);
  expect(a.o.hp).toBe(80);
  const b = setup();
  b.o.hp = 1;
  b.rolls(7, 7, 7, 7, 7);
  const damage = vi.spyOn(b.ctx, 'dealDamage');
  b.hit(8);
  expect(damage).toHaveBeenCalledTimes(2);
  expect(b.ctx.state.finished).toBe(true);
});

test('愤怒只算实际扣血，眩晕和肢破可触发，冷却持续后两回合', () => {
  const { rolls, s, ctx, o, hit } = setup();
  s.armor = 2;
  hit(5);
  expect(s.counters.rage).toBe(3);
  ctx.applyStun(s, 'skill');
  expect(s.counters.rage).toBe(5);
  rolls(10, 1);
  ctx.applyLimbBreak(s, 'left_arm');
  expect(s.counters.timeStopRest).toBe(2);
  for (let i = 0; i < 3; i++) {
    hit(1);
    expect(s.counters.rage).toBe(0);
    fighter.hooks!.onTurnEnd!(ctx, s, o);
    ctx.state.turn++;
  }
  hit(1);
  expect(s.counters.rage).toBe(1);
});

test('我赌上我母亲的灵魂逆转拼点，胜者只记一次，未逆转则败方眩晕', () => {
  const a = setup();
  a.rolls(45, 40, 50, 60);
  a.cast('card');
  expect(a.ctx.runAtkClash()?.winner).toBe(a.s);
  expect(a.o.hp).toBe(76);
  expect(a.s.stats.clashWins).toBe(1);
  const b = setup();
  b.rolls(20, 35, 45, 55);
  b.cast('card');
  expect(b.ctx.runAtkClash()?.winner).toBe(b.o);
  expect(b.s.stunned).toBe(true);
});

test('同一主动技只抢先一步一次，大伤害中断并保留冷却', () => {
  const execute = vi.fn();
  const { s, o, ctx, rolls } = setup([{ id: 'punch', name: '拳', category: 'strike', ct: 3, description: '', execute }]);
  const use = () => {
    o.skillCooldowns.punch = 0;
    ctx.runSkillPhaseFor(o, s, 'main');
  };
  use();
  rolls(6);
  use();
  expect(o.skillCooldowns.punch).toBe(3);
  expect(o.hp).toBe(77);
  use();
  expect(execute).toHaveBeenCalledTimes(2);
});

test('白金之星·吸气保留正面修正，改表只持续一回合', () => {
  const { s, o, ctx, cast } = setup();
  s.stunned = true;
  s.bleedTurns = 3;
  ctx.addTurnBonusAtk(s, 5, '增益');
  ctx.addTurnBonusAtk(s, -12, '减益');
  cast('focus');
  expect(s.turnBonusAtk).toBe(5);
  expect(s.stunned).toBe(false);
  expect(s.bleedTurns).toBe(0);
  expect(buildEffectiveDamageTable(ctx, s, o).finalSlots[0].kind).toBe('medium');
  fighter.hooks!.onTurnStart!(ctx, s, o);
  expect(buildEffectiveDamageTable(ctx, s, o).finalSlots[0].kind).toBe('dodge');
});

test('拼点差 30 追加一次受击表，小伤害启动有上限的连打', () => {
  const { ctx, s, o, rolls } = setup();
  rolls(80, 50, 2, 4, 4, 4, 4, 4);
  ctx.runAtkClash();
  expect(s.stats.extraAttacks).toBe(1);
  expect(o.hp).toBe(75);
});

test('单次损失 16 点 Hp 保留余怒，冷却结束后再停一次', () => {
  const { ctx, s, o, hit, rolls } = setup();
  rolls(10, 10);
  hit(16);
  expect(s.counters.rage).toBe(8);
  for (let i = 0; i < 3; i++) {
    fighter.hooks!.onTurnEnd!(ctx, s, o);
    ctx.state.turn++;
    fighter.hooks!.onTurnStart!(ctx, s, o);
  }
  expect(s.counters.rage).toBe(0);
  expect(o.hp).toBe(72);
});

test.each([0, 1, 2, 3, 4, 5, 6, 7])('欧拉连打掷出 %i 个 2，仅触发对应档位', twos => {
  const { rolls, cast, ctx, o } = setup();
  const limb = vi.spyOn(ctx, 'applyLimbBreak').mockImplementation(() => {});
  const damage = vi.spyOn(ctx, 'dealDamage');
  rolls(6, ...Array.from({ length: 7 }, (_, i) => i < twos ? 2 : 1), ...Array(7).fill(2));
  cast('rapid');
  expect(80 - o.hp).toBe(7 + twos + (twos === 7 ? 14 : 0));
  expect(o.nextTurnAtkMod).toBe(twos === 3 || twos === 4 ? -20 : 0);
  expect(o.stunned).toBe(twos === 5);
  expect(limb).toHaveBeenCalledTimes(twos >= 6 ? 1 : 0);
  if (twos === 6) expect(limb).toHaveBeenCalledWith(o, 'face');
  if (twos === 7) {
    expect(limb).toHaveBeenCalledWith(o);
    expect(damage.mock.calls[1][0].isTrueDamage).toBe(true);
  }
});

test('首段击倒时不再掷七页欧拉', () => {
  const { rolls, cast, o, dice } = setup();
  o.hp = 14;
  rolls(...Array(7).fill(2));
  cast('five');
  expect(dice).toHaveBeenCalledTimes(7);
});
