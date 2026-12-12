import type { CombatContext, FighterState, SkillDefinition } from './types';

export function canSealSkill(target: FighterState, skill: SkillDefinition): boolean {
  return !skill.passiveOnly && !skill.unblockable && !target.sealedSkillIds.includes(skill.id);
}

// 连携和追击可绕过冷却，但仍受单技封印和全局封锁限制。
export function isSkillSealed(ctx: CombatContext, self: FighterState, skill: SkillDefinition): boolean {
  return !skill.unblockable && (ctx.areSkillsSealed(self) || self.sealedSkillIds.includes(skill.id));
}
