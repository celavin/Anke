import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { johnnyFighter as johnny } from '../fighters';

function setup(mirror = false) {
  const dummy = { ...johnny, id: 'dummy', maxHp: 22, skills: [], passives: [], hooks: {} };
  const ctx = new BattleEngine(johnny, mirror ? johnny : dummy, 42).getContext();
  const { A: s, B: o } = ctx.state.fighters;
  const dice = vi.spyOn(ctx.rng, 'd');
  const rolls = (...values: number[]) => values.forEach(n => dice.mockReturnValueOnce(n));
  function clash(win: boolean) {
    s.nextClashRoll = win ? 100 : 1;
    o.nextClashRoll = win ? 1 : 100;
    return ctx.runAtkClash();
  }
  const available = () => johnny.skills.filter(k => !k.passiveOnly && k.canUse?.(ctx, s, o)).map(k => k.name);
  const cast = (name: string) => johnny.skills.find(k => k.name === name)!.execute(ctx, s, o);
  return { ctx, s, o, dice, rolls, clash, available, cast };
}

test('爪弹射偏也计次，第二次失败不提前留孔，阶段加成互斥', () => {
  const { ctx, s, o, rolls, clash, available } = setup();
  expect(available()).toEqual([]);
  rolls(1, 6);
  clash(true);
  expect(s.counters.act).toBe(1);
  clash(false);
  expect(o.hp).toBe(19);
  expect(s.flags.hole).toBeFalsy();
  expect(available()).toEqual(['回转的残迹']);
  expect(ctx.getStat(s, 'atk')).toBe(260);
  expect(s.skillCooldowns.johnny_trace).toBe(0);
  expect(clash(false)?.winner).toBe(o);
  expect(s.flags.hole).toBe(true);
  expect(clash(false)).toBeNull();
  expect(s.flags.hole).toBe(false);
  expect(available()).toEqual(['第五课']);
  expect(ctx.getStat(s, 'atk')).toBe(270);
  s.hp = 15;
  expect(ctx.getStat(s, 'atk')).toBe(285);
});

test('残迹被回避只留一个弹孔，胜出消耗一次', () => {
  const { s, o, ctx, clash, cast } = setup();
  s.counters.act = 2;
  vi.spyOn(ctx, 'checkSkillPerception').mockReturnValueOnce(true).mockReturnValueOnce(false);
  cast('回转的残迹');
  expect(s.flags.hole).toBe(true);
  clash(true);
  clash(true);
  expect(o.hp).toBe(18);
  cast('回转的残迹');
  expect(o.hp).toBe(15);
  expect(s.flags.hole).toBe(false);
});

test('防守方进入弹孔并反击，第五课用加值进化，受击表恢复', () => {
  const { ctx, s, o, rolls, cast, available } = setup();
  s.counters.act = 3;
  rolls(8, 4, 6);
  ctx.resolveStrikeAttack(o, s);
  expect([s.hp, o.hp, s.counters.lessonBonus]).toEqual([26, 20, 2]);
  cast('第五课');
  expect(s.hp).toBe(25);
  expect(available()).toEqual(['牙·ACT4']);
  expect(ctx.getStat(s, 'atk')).toBe(295);
  expect(s.skillCooldowns.johnny_act4).toBe(0);
  rolls(8);
  ctx.resolveStrikeAttack(o, s);
  expect(s.hp).toBe(21);
});

test('镜像反击受深度限制', () => {
  const { ctx, s, o, dice } = setup(true);
  s.counters.act = o.counters.act = 3;
  dice.mockReturnValue(6);
  ctx.resolveStrikeAttack(o, s);
  expect(dice).toHaveBeenCalledTimes(5);
  expect([s.counters.lessonBonus, o.counters.lessonBonus]).toEqual([6, 4]);
});

test('第五课自伤致命时停止进化', () => {
  const { ctx, s, cast } = setup();
  s.counters.act = 3;
  s.hp = 1;
  cast('第五课');
  expect(ctx.state.finished).toBe(true);
  expect(s.counters.act).toBe(3);
});

test('无限回转只取 ACT4 期间最高单次扣血，持续重复', () => {
  const { ctx, s, o, cast, rolls } = setup();
  const hit = (amount: number) => ctx.dealDamage({ attackerId: 'A', defenderId: 'B', amount,
    label: '测试', source: 'normal_strike' });
  hit(6);
  s.counters.act = 4;
  hit(1);
  expect(s.counters.spin).toBe(1);
  vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
  rolls(4);
  cast('牙·ACT4');
  hit(2);
  expect(s.counters.spin).toBe(4);
  johnny.hooks!.onTurnEnd!(ctx, s, o);
  johnny.hooks!.onTurnEnd!(ctx, s, o);
  expect(o.hp).toBe(1);
});

test.each([[5, 240], [6, 320], [7, 320], [8, 295]])('第五课出目 %i 的加成与进化边界', (roll, atk) => {
  const { ctx, s, o, rolls, cast } = setup();
  s.counters.act = 3;
  expect(johnny.skills.find(k => k.id === 'johnny_lesson')?.ct).toBe(2);
  rolls(roll);
  cast('第五课');
  expect([s.hp, o.hp]).toEqual([25, 22]);
  expect(s.counters.act).toBe(roll === 8 ? 4 : 3);
  expect(ctx.getStat(s, 'atk')).toBe(atk);
});
