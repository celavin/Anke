import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { buildEffectiveDamageTable } from '../engine/damageTable';
import { ippoFighter as ippo } from '../fighters';

function setup() {
  const dummy = { ...ippo, id: 'dummy', name: '陪练', hooks: {}, skills: [], passives: [], maxHp: 100 };
  const c = new BattleEngine(ippo, dummy, 42).getContext();
  const { A: s, B: o } = c.state.fighters;
  const cast = (name: string) => ippo.skills.find(k => k.id === 'ippo_' + name)!.execute(c, s, o);
  const hit = (amount: number, tier?: 'large' | 'small') =>
    c.dealDamage({ attackerId: 'B', defenderId: 'A', amount, tier, label: '测试', source: 'normal_strike' });
  const clash = (turn: number, won: boolean) => {
    c.state.turn = turn;
    (won ? s : o).flags.autoWinClashThisTurn = true;
    const result = c.runAtkClash()!;
    expect(result.winner.side).toBe(won ? 'A' : 'B');
    return () => c.resolveStrikeAttack(result.winner, result.loser);
  };
  const perception = (total: number) => {
    const base = c.rollPerceptionFor(o);
    return vi.spyOn(c, 'rollPerceptionFor').mockReturnValue({ ...base, total });
  };
  return { c, s, o, cast, hit, clash, perception };
}

test('挑战者减伤、成长、残血察觉和一次保命', () => {
  const { c, s, hit } = setup();
  expect(hit(3, 'small')).toBe(2);
  hit(12, 'large');
  expect(s.baseAtk).toBe(260);
  expect(c.getStat(s, 'perception', 'anti_status')).toBe(30);
  expect(c.getStat(s, 'perception', 'anti_skill')).toBe(10);
  vi.spyOn(c.rng, 'd').mockReturnValue(40);
  hit(30);
  expect(s.hp).toBe(1);
  expect(c.dealDamage({ attackerId: 'A', defenderId: 'B', amount: 2, source: 'normal_strike', label: '测试' })).toBe(4);
  hit(1);
  expect(c.state.finished).toBe(true);
});

test('潜步胜时替换回避格，败时承伤增加，贴身拳击仅在落后 1~20 点时反超', () => {
  const { c, s, o, cast, clash, hit } = setup();
  const boost = ippo.hooks!.onAfterClashRoll!;
  expect(boost(c, s, o, 300, 320)?.selfBonus).toBe(21);
  expect(boost(c, s, o, 300, 321)).toBeUndefined();
  cast('step');
  expect(s.turnBonusAtk).toBe(30);
  clash(1, true);
  expect(buildEffectiveDamageTable(c, s, o).finalSlots.some(k => k.kind === 'dodge')).toBe(false);
  clash(2, false);
  expect(hit(2)).toBe(3);
});

test('连续腹击永久削攻，使羚羊拳附带眩晕', () => {
  const { c, o, cast } = setup();
  const medium = () => c.dealDamage({ attackerId: 'A', defenderId: 'B', amount: 3,
    source: 'normal_strike', label: '测试', tier: 'medium' });
  medium();
  expect(o.hp).toBe(95);
  expect(o.baseAtk).toBe(255);
  expect(o.nextTurnAtkMod).toBe(-20);
  medium();
  expect(o.baseAtk).toBe(250);
  vi.spyOn(c, 'checkSkillPerception').mockReturnValue(false);
  cast('gazelle');
  expect(o.stunned).toBe(true);
});

test('隔回合胜利不累计，连胜仅替换一次普攻，第五拳眩晕', () => {
  const { c, s, o, clash, perception } = setup();
  const checks = perception(69);
  vi.spyOn(c.rng, 'd').mockReturnValue(2);
  clash(1, true);
  clash(3, true);
  expect(s.customAttackOverride).toBeUndefined();
  clash(4, true)();
  expect(s.flags.ippoRoll).toBe(true);
  expect(o.hp).toBe(90);
  expect(o.stunned).toBe(true);
  expect(checks).toHaveBeenCalledTimes(4);
  expect(s.stats.normalAttacks).toBe(0);
});

test('新型轮摆只急停一次，羚羊拳冷却不变，第二次落败仅首击增伤', () => {
  const { c, s, o, cast, clash, hit, perception } = setup();
  perception(70);
  cast('new');
  const hp = o.hp;
  vi.spyOn(c, 'checkSkillPerception').mockReturnValue(false);
  const cd = s.skillCooldowns.ippo_gazelle;
  clash(6, false)();
  expect(s.hp).toBe(27);
  expect(o.hp).toBeLessThan(hp);
  expect(s.skillCooldowns.ippo_gazelle).toBe(cd);
  expect(s.flags.ippoRoll).toBe(true);
  clash(7, false);
  expect(s.flags.ippoRoll).toBe(false);
  expect(hit(2)).toBe(5);
  expect(hit(2)).toBe(2);
});

test('察觉达到 95 时解除轮摆并反击', () => {
  const { c, s, o, cast, perception } = setup();
  perception(95);
  const strike = vi.spyOn(c, 'resolveStrikeAttack').mockImplementation(() => {});
  cast('new');
  expect(strike).toHaveBeenCalledWith(o, s, { isCounter: true });
  expect(s.flags.ippoRoll).toBe(false);
});

test.each(['眩晕', '组技'])('%s 中断新型轮摆并清除急停', kind => {
  const { c, s, o, cast, perception } = setup();
  perception(94);
  cast('new');
  expect(s.flags.ippoBrake).toBe(true);
  if (kind === '眩晕') c.applyStun(s, 'skill');
  else c.startGrapple(o, s, { id: 'test', name: '测试', duration: 2, escapeThreshold: 80 });
  expect(s.flags.ippoRoll).toBe(false);
  expect(s.flags.ippoBrake).toBe(false);
});
