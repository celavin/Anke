import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { buildEffectiveDamageTable } from '../engine/damageTable';
import { reijiFighter } from '../fighters';

function setup() {
  const dummy = { ...reijiFighter, id: 'dummy', hooks: {}, skills: [], passives: [] };
  const ctx = new BattleEngine(reijiFighter, dummy, 42).getContext();
  const { A: s, B: o } = ctx.state.fighters;
  const dice = vi.spyOn(ctx.rng, 'd');
  const clash = (...rolls: number[]) => {
    rolls.forEach(r => dice.mockReturnValueOnce(r));
    return ctx.runAtkClash()?.winner.side;
  };
  const cast = (id: string) => reijiFighter.skills.find(skill => skill.id === 'reiji_' + id)!.execute(ctx, s, o);
  return { ctx, s, o, dice, clash, cast };
}

test('反超一点，利息向上取整；还清当次不能续借或计作重骰', () => {
  const { ctx, s, o, clash } = setup();
  expect(clash(25, 51)).toBe('A');
  expect(s.counters.debt).toBe(41);
  expect(ctx.state.lastClashDiff).toBe(1);
  reijiFighter.hooks!.onTurnStart!(ctx, s, o);
  expect(clash(92, 60)).toBe('B');
  expect(s.counters.debt).toBe(0);
  expect(s.stats.clashRerolls).toBe(0);
});

test('额度不足不借，直觉公开的低骰只掷一次', () => {
  const { s, clash, dice } = setup();
  expect(clash(10, 50)).toBe('B');
  expect(clash(10, 60)).toBe('B');
  expect(clash(55, 60)).toBe('A');
  expect(dice).toHaveBeenCalledTimes(6);
  expect(s.counters.losses).toBe(0);
});

test('做局抢攻后让出攻击权，仅本回合修改受击表', () => {
  const { ctx, s, o, clash } = setup();
  s.counters.losses = 2;
  expect(clash(70)).toBe('B');
  expect(o.hp).toBe(20);
  expect(s.counters.losses).toBe(0);
  const dodges = () => buildEffectiveDamageTable(ctx, o, s).finalSlots.filter(x => x.kind === 'dodge').length;
  expect(dodges()).toBe(5);
  reijiFighter.hooks!.onTurnStart!(ctx, s, o);
  expect(dodges()).toBe(1);
});

test('双倍下注扩大额度，借点加伤先于倍率，技能不翻倍', () => {
  const { ctx, s, o, clash, cast } = setup();
  cast('double');
  expect(clash(20, 20, 40, 45)).toBe('A');
  expect(s.counters.debt).toBe(69);
  const hit = { attackerId: 'A', defenderId: 'B', amount: 2, label: '测试' } as const;
  ctx.dealDamage({ ...hit, source: 'normal_strike' });
  expect(o.hp).toBe(13);
  ctx.dealDamage({ ...hit, source: 'strike_skill' });
  expect(o.hp).toBe(11);
  ctx.dealDamage({ ...hit, attackerId: 'B', defenderId: 'A', source: 'normal_strike' });
  expect(s.hp).toBe(21);
});

test('空头支票按差值还债，失败追加负债，零钱优先还债', () => {
  const { s, o, clash, cast } = setup();
  s.counters.debt = 40;
  cast('check');
  clash(80, 55);
  expect(s.counters.debt).toBe(15);
  clash(20, 60);
  expect(s.counters.debt).toBe(35);
  cast('change');
  expect(s.counters.debt).toBe(20);
  expect(o.hp).toBe(25);
});

test('利息触发强制执行，地下劳动永久停贷', () => {
  const { s, clash } = setup();
  s.counters.debt = 60;
  clash(50, 60, 10);
  expect(s.counters.debt).toBe(0);
  expect(s.baseAtk).toBe(240);
  expect(clash(60, 61)).toBe('B');
});

test('支票催收致死后不再攻击', () => {
  const { s, cast, clash, ctx } = setup();
  s.counters.debt = 50;
  s.hp = 5;
  cast('check');
  expect(clash(20, 80, 3)).toBeUndefined();
  expect(ctx.state.finished).toBe(true);
});

test('抵押仅选完好四肢，之后可免息借取 60 点', () => {
  const { s, cast, clash, dice } = setup();
  s.brokenLimbs = ['left_arm', 'right_arm', 'right_leg'];
  s.counters.debt = 40;
  s.hp = 10;
  dice.mockReturnValueOnce(1).mockReturnValueOnce(1);
  cast('last');
  expect(s.brokenLimbs).toContain('left_leg');
  expect(s.counters.debt).toBe(0);
  s.baseAtk = 270;
  expect(clash(20, 79)).toBe('A');
  expect(s.counters.debt).toBe(60);
});
