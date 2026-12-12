import { expect, test, vi } from 'vitest';
import { BattleEngine } from '../engine';
import { resolveLimbBreak } from '../engine/damageTable';
import { canSealSkill } from '../engine/skillSeal';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';

const star = 'hatsumi_stardrop';

test.each([5, 6, 7, 8, 9])('右腿肢破 %i 只封印丛云三连，无目标时仍扣血', roll => {
  const engine = new BattleEngine(FIGHTER_MAP.okubo, FIGHTER_MAP.hatsumi, 42);
  const ctx = engine.getContext();
  const { B } = engine.state.fighters;
  const hp = B.hp;
  const dice = vi.spyOn(ctx.rng, 'd');
  for (const part of ['right_leg', 'left_leg'] as const) {
    dice.mockReturnValueOnce(roll);
    resolveLimbBreak(ctx, B, part);
    expect(B.sealedSkillIds).toEqual(['hatsumi_kumo_sanren']);
  }
  expect(B.hp).toBe(hp - (roll <= 6 ? 4 : 8));
  expect(engine.state.events.some(e => e.text.includes('封印未生效'))).toBe(true);
  expect(engine.state.events.some(e => e.text.includes('星落】被封印'))).toBe(false);
});

for (const fighter of STARTER_FIGHTERS) {
  for (const skill of fighter.skills) {
    if (/无法被.*封锁/.test(skill.description)) {
      test(`${skill.id} 的免封声明与标记一致`, () => expect(skill.unblockable).toBe(true));
    }
    if (!skill.unblockable || skill.passiveOnly) continue;
    test(`${skill.id} 不可选为封印目标，封锁和拆招不能阻止施放`, () => {
      const execute = vi.fn();
      const block = vi.fn(() => false);
      const engine = new BattleEngine(
        { ...fighter, skills: [{ ...skill, canUse: () => true, execute }] },
        { ...FIGHTER_MAP.kuroki, hooks: { onBeforeSkillCast: block } }, 42,
      );
      const { A, B } = engine.state.fighters;
      expect(canSealSkill(A, skill)).toBe(false);
      A.flags.skillsSealedThisTurn = true;
      A.allSkillsSealedUntilPerception = 100;
      A.sealedSkillIds.push(skill.id);
      A.skillCooldowns[skill.id] = 0;
      engine.getContext().runSkillPhaseFor(A, B, skill.phase ?? 'main');
      expect(block).not.toHaveBeenCalled();
      expect(execute).toHaveBeenCalledOnce();
    });
  }
}

test.each(['kanoh_wu', 'kanoh_martial'])('星落不会消耗 %s 的被动龙弹，后续普通投技仍可被打断', id => {
  const engine = new BattleEngine(FIGHTER_MAP.hatsumi, FIGHTER_MAP[id], 42);
  const ctx = engine.getContext();
  const { A, B } = engine.state.fighters;
  A.skillCooldowns[star] = 0;
  A.flags.skillsSealedThisTurn = true;
  const perception = vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(false);
  ctx.runSkillPhaseFor(A, B, 'main');
  expect(perception).toHaveBeenCalledWith(A, B, expect.objectContaining({ id: star }), 80, '>=');
  expect(A.hp).toBe(A.def.maxHp);
  expect(B.hp).toBeLessThan(B.def.maxHp);
  expect(ctx.dealDamage({ attackerId: 'A', defenderId: 'B', source: 'throw_skill', amount: 3, label: '普通投技' })).toBe(0);
  expect(A.hp).toBeLessThan(A.def.maxHp);
});

test('大久保连携不能选中已封印的主动技能', () => {
  const engine = new BattleEngine(FIGHTER_MAP.okubo, FIGHTER_MAP.hatsumi, 42);
  const ctx = engine.getContext();
  const { A, B } = engine.state.fighters;
  const punch = A.def.skills.find(s => s.id === 'okubo_face_punch')!;
  A.sealedSkillIds = A.def.skills.filter(s => !s.passiveOnly && s !== punch).map(s => s.id);
  vi.spyOn(ctx.rng, 'd').mockImplementation(sides => sides);
  punch.execute(ctx, A, B);
  expect(engine.state.events.some(e => e.text.includes('强化版【综合流组系技】'))).toBe(true);
});

test.each([['ken', 'ken_dragonlash'], ['bison', 'bison_knee']])('%s 追击不能绕过封印', (id, skillId) => {
  const engine = new BattleEngine(FIGHTER_MAP[id], FIGHTER_MAP.hatsumi, 42);
  const ctx = engine.getContext();
  const { A, B } = engine.state.fighters;
  const check = vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(true);
  const trigger = () => A.def.hooks!.onDamageTierResolved!(ctx, A, B, 'large', 4, 'attacker');
  A.sealedSkillIds.push(skillId);
  trigger();
  expect(check).not.toHaveBeenCalled();
  A.sealedSkillIds = [];
  trigger();
  expect(check).toHaveBeenCalledOnce();
});

test('肯仍能回避，但无法用已封印的升龙拳反击', () => {
  const engine = new BattleEngine(FIGHTER_MAP.ken, FIGHTER_MAP.hatsumi, 42);
  const ctx = engine.getContext();
  const { A } = engine.state.fighters;
  A.sealedSkillIds.push('ken_shoryuken');
  vi.spyOn(ctx.rng, 'd').mockReturnValue(1);
  const check = vi.spyOn(ctx, 'checkSkillPerception');
  expect(ctx.dealDamage({ attackerId: 'B', defenderId: 'A', tier: 'large', source: 'normal_strike', amount: 4, label: '大伤害' })).toBe(0);
  expect(A.flags.saved).toBe(true);
  expect(check).not.toHaveBeenCalled();
});

test('星落被察觉后不造成伤害，仍消耗本场次数', () => {
  const engine = new BattleEngine(FIGHTER_MAP.hatsumi, FIGHTER_MAP.muteba, 42);
  const ctx = engine.getContext();
  const { A, B } = engine.state.fighters;
  A.skillCooldowns[star] = 0;
  A.flags.skillsSealedThisTurn = true;
  vi.spyOn(ctx, 'checkSkillPerception').mockReturnValue(true);
  ctx.runSkillPhaseFor(A, B, 'main');
  expect(B.hp).toBe(B.def.maxHp);
  expect(A.skillUseCounts[star]).toBe(1);
  expect(A.stats.skillsBlocked).toBe(0);
});
