import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { diegoFighter as diego } from '../fighters';

function setup(hp = 24) {
  const dummy = { ...diego, id: 'dummy', name: '陪练', hooks: {}, skills: [
    { id: 'dummy_test', name: '测试', category: 'strike' as const, ct: 4, execute: vi.fn(), description: '' },
  ] };
  const engine = new BattleEngine(diego, dummy, 42, { initialHpA: hp });
  const ctx = engine.getContext();
  const { A: s, B: o } = ctx.state.fighters;
  const cast = (name: string) => diego.skills.find(skill => skill.id === 'diego_' + name)!.execute(ctx, s, o);
  const clash = (a: number, b: number) => {
    s.nextClashRoll = a;
    o.nextClashRoll = b;
    return ctx.runAtkClash()!;
  };
  const hit = (amount: number, isTrueDamage = false) => ctx.dealDamage({
    attackerId: 'B', defenderId: 'A', source: 'normal_strike', tier: 'large', amount, isTrueDamage, label: '测试',
  });
  return { ctx, s, o, cast, clash, hit, engine };
}

test('天才骑师按原始出目追踪，连续命中后清空，连续落败变身', () => {
  const { s, clash } = setup();
  expect(clash(55, 50).winner).toBe(s);
  expect(clash(51, 70).winner).toBe(s);
  expect(clash(51, 90).winner).toBe(s);
  expect(s.counters.lastRoll).toBeUndefined();
  clash(1, 90);
  clash(1, 90);
  expect(s.baseAtk).toBe(280);
  expect(s.basePerception).toBe(45);
});

test('动态视力阈值与抢占内道原始出目', () => {
  const { ctx, s, o, cast, clash } = setup(16);
  const check = ctx.rollPerceptionFor(s);
  vi.spyOn(ctx, 'rollPerceptionFor').mockReturnValue({ ...check, total: 75 });
  expect(clash(1, 80).winner).toBe(s);
  expect(clash(1, 79).winner).toBe(o);
  expect(clash(30, 20).winner).toBe(o);
  expect(clash(30, 21).winner).toBe(s);
  cast('lane');
  expect(clash(1, 79).winner).toBe(s);
  expect(clash(99, 1).replacementTier).toBe('xlarge');
  expect(o.nextTurnAtkMod).toBe(-15);
});

test('饥饿精神仅保命一次，重置冷却且变身不重复叠加', () => {
  const { ctx, s, hit } = setup();
  hit(8);
  expect(s.baseAtk).toBe(280);
  s.skillCooldowns.diego_tail = 5;
  hit(20);
  expect(s.hp).toBe(1);
  expect(ctx.getStat(s, 'atk')).toBe(310);
  expect(s.skillCooldowns.diego_tail).toBe(0);
  hit(1);
  expect(ctx.state.finished).toBe(true);
});

test('感染扣察觉、异变阻止技能并进入冷却，重击清层', () => {
  const { ctx, s, o, cast, hit } = setup(16);
  for (let i = 0; i < 3; i++) cast('virus');
  expect(ctx.getStat(o, 'perception')).toBe(20);
  vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(3);
  o.skillCooldowns.dummy_test = 0;
  ctx.runSkillPhaseFor(o, s, 'main');
  expect(o.def.skills[0].execute).not.toHaveBeenCalled();
  expect(o.skillCooldowns.dummy_test).toBe(4);
  expect(o.hp).toBe(22);
  expect(o.counters.infection).toBe(2);
  hit(3);
  expect(o.counters.infection).toBe(1);
});

test('第五层支配清空感染，无完好部位时追加真伤，猎杀重新感染', () => {
  const { ctx, o, cast } = setup(16);
  o.brokenLimbs = ['face', 'left_leg', 'right_leg', 'left_arm', 'right_arm'];
  o.counters.infection = 4;
  vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(5);
  cast('virus');
  expect(o.stunned).toBe(true);
  expect(o.hp).toBe(13);
  expect(o.counters.infection).toBe(1);
});

test('断尾解除既有组技，免疫新组技且只反击第一次非真伤', () => {
  const { ctx, s, o, hit, engine } = setup(16);
  const spec = { id: 'hold', name: '测试', duration: 3, escapeThreshold: 100 };
  ctx.state.activeGrapple = { controller: 'B', spec, turnsElapsed: 0, totalDuration: 3, atkLostByVictim: 0 };
  s.skillCooldowns.diego_tail = 0;
  s.skillCooldowns.diego_silver = s.skillCooldowns.diego_claw = 3;
  s.nextClashRoll = 75;
  o.nextClashRoll = 25;
  engine.stepTurn();
  expect(ctx.state.activeGrapple).toBeNull();
  expect(s.skillUseCounts.diego_tail).toBe(1);
  ctx.startGrapple(o, s, spec);
  expect(ctx.state.activeGrapple).toBeNull();
  const before = o.hp;
  expect(hit(1, true)).toBe(1);
  expect(hit(3)).toBe(0);
  expect(o.hp).toBe(before - 3);
  expect(hit(3)).toBe(3);
});

test('白银子弹取高，普通进攻后追加捕食', () => {
  const { ctx, s, o, engine } = setup(16);
  s.skillCooldowns.diego_silver = 0;
  s.skillCooldowns.diego_claw = s.skillCooldowns.diego_lane = 3;
  o.nextClashRoll = 70;
  vi.spyOn(ctx.rng, 'd').mockReturnValueOnce(2).mockReturnValueOnce(90).mockReturnValueOnce(4).mockReturnValueOnce(3);
  engine.stepTurn();
  expect(s.stats.clashWins).toBe(1);
  expect(o.counters.infection).toBe(1);
  expect(o.bleedTurns).toBe(3);
});

test('盲区直接结算一次特大伤害，不再掷受击表', () => {
  const { engine, ctx, s, o } = setup(16);
  s.nextClashRoll = 99;
  o.nextClashRoll = 1;
  const roll = vi.spyOn(ctx.rng, 'd');
  engine.stepTurn();
  expect(s.hp).toBe(12);
  expect(o.stats.normalHits).toBe(1);
  expect(roll).not.toHaveBeenCalledWith(10);
});

test('白银子弹失利时眩晕并额外扣除腿伤 ATK', () => {
  const { s, cast, clash } = setup(16);
  cast('silver');
  clash(5, 65);
  expect(s.stunned).toBe(true);
  expect(s.brokenLimbs[0]).toMatch(/_leg$/);
  expect(s.baseAtk).toBeLessThanOrEqual(265);
});
