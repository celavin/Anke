import { expect, it, vi } from 'vitest';
import { BattleEngine } from '../engine/combatEngine';
import { gaolangFighter, kanohFighter, kurokiFighter, meguroFighter, nikaidoFighter, ohmaFighter } from '../fighters';

const dummy = { ...nikaidoFighter, skills: [], hooks: {} };
const hit = { attackerId: 'A', defenderId: 'B', source: 'normal_strike', label: '测试', amount: 1 } as const;

it('奇龙在对手无法行动时不会把自动胜利留给下一回合', () => {
  const e = new BattleEngine(nikaidoFighter, dummy, 1);
  e.state.fighters.B.cannotActNextTurn = true;
  e.stepTurn();
  expect(e.state.events.some(x => x.text.includes('奇龙】咒音'))).toBe(true);
  e.stepTurn();
  expect(e.state.events.some(x => x.turn === 2 && x.text.includes('拼点自动获胜'))).toBe(false);
});

it('奇龙只削减基础 ATK 也能触发哭泣者败北', () => {
  const e = new BattleEngine(nikaidoFighter, meguroFighter, 9);
  const c = e.getContext();
  const { A, B } = e.state.fighters;
  c.dealDamage({ ...hit, amount: B.hp });
  B.baseAtk = 210;
  A.def.skills[0].execute(c, A, B);
  expect(B.baseAtk).toBe(200);
  expect(e.state.winner).toBe('A');
});

it.each([1, 2])('痛苦击打自伤执行特大生死判定 %i', roll => {
  const e = new BattleEngine(dummy, meguroFighter);
  const c = e.getContext();
  const { A, B } = e.state.fighters;
  c.dealDamage({ ...hit, amount: B.hp });
  vi.spyOn(c.rng, 'd').mockReturnValue(roll);
  B.flags.painfulStrikeTriggered = true;
  B.def.hooks!.onTurnEnd!(c, B, A);
  expect(e.state.events.some(x => x.text.includes('特大伤害生死判定'))).toBe(true);
  if (roll === 1) {
    expect(B.baseAtk).toBe(220);
    expect(e.state.finished).toBe(false);
  } else {
    expect(e.state.winner).toBe('A');
  }
});

it('加奥朗按当前基础 ATK 判断强敌，未拼点时不沿用旧差值', () => {
  const e = new BattleEngine({ ...gaolangFighter, skills: [] }, dummy);
  const { A, B } = e.state.fighters;
  B.baseAtk = A.baseAtk;
  expect(e.getContext().dealDamage(hit)).toBe(2);
  e.state.lastClashDiff = 50;
  A.cannotActNextTurn = B.cannotActNextTurn = true;
  e.stepTurn();
  expect(e.state.lastClashDiff).toBe(0);
});

it('黑木第十回合魔枪被极·缩地闪避后不附加流血', () => {
  const e = new BattleEngine(kurokiFighter, ohmaFighter);
  const { A, B } = e.state.fighters;
  e.state.turn = 10;
  A.def.hooks!.onTurnStart!(e.getContext(), A, B);
  expect(B.flags.ohmaFirstStrikeSkillDodged).toBe(true);
  expect(B.bleedTurns).toBe(0);
});

it('原版加纳完全减免的技能不触发受伤适应，护甲实际吸收时触发', () => {
  const e = new BattleEngine(dummy, kanohFighter);
  const B = e.state.fighters.B;
  B.hp = 15;
  const skill = { ...hit, source: 'strike_skill' as const };
  e.getContext().dealDamage(skill);
  expect(B.armor).toBe(0);
  expect(B.scheduledEffects).toHaveLength(0);
  B.armor = 1;
  e.getContext().dealDamage({ ...skill, amount: 3 });
  expect(B.armor).toBe(1);
  expect(B.scheduledEffects).toHaveLength(1);
});

it('王马降到 5 HP 立即解除凭神，下一回合不重复扣 ATK', () => {
  const e = new BattleEngine(dummy, ohmaFighter);
  const { A, B } = e.state.fighters;
  B.hp = 6;
  B.def.skills[0].execute(e.getContext(), B, A);
  expect(B.flags.advanceActive).toBe(true);
  e.getContext().dealDamage({ ...hit, isTrueDamage: true });
  expect(B.flags.advanceActive).toBe(false);
  B.def.hooks!.onTurnStart!(e.getContext(), B, A);
  expect(B.baseAtk).toBe(B.def.baseAtk);
});

it('鬼鏖只反击命中的最高冷却打击技能，首次闪避不会污染普攻', () => {
  const skill = { ...nikaidoFighter.skills[0], category: 'strike' as const, ct: 7 };
  const e = new BattleEngine({ ...dummy, skills: [skill] }, ohmaFighter);
  const { A, B } = e.state.fighters;
  const c = e.getContext();
  const req = { ...hit, source: 'strike_skill' as const, skillId: skill.id, amount: 8 };
  B.def.hooks!.onBeforeSkillCast?.(c, A, B, skill);
  c.dealDamage(req);
  c.dealDamage(hit);
  expect(B.flags.ohmaDemonsbaneUsed).toBeFalsy();
  c.dealDamage(req);
  expect(B.flags.ohmaDemonsbaneUsed).toBe(true);
});

it('鬼鏖按倍率后减伤的结果判定致命伤', () => {
  const e = new BattleEngine(dummy, ohmaFighter);
  const { A, B } = e.state.fighters;
  B.hp = 4;
  B.flags.kongoDamageReduction = true;
  A.turnDamageMultiplier = 2;
  e.getContext().dealDamage({ ...hit, amount: 3 });
  // 3 × 2 - 1 金刚 - 1 不坏护甲 = 4
  expect(B.flags.ohmaDemonsbaneUsed).toBe(true);
  expect(B.hp).toBe(4);
});
