import type { CombatContext, FighterState, SkillDefinition } from '../engine/types';

export type Action = (ctx: CombatContext, self: FighterState, foe: FighterState) => void;

export function skill(
  info: Pick<SkillDefinition, 'id' | 'name' | 'flavor' | 'description'>,
  ct: number,
  threshold: number,
  bonus: number,
  action: Action,
  oncePerMatch = false,
  failure?: Action,
): SkillDefinition {
  const { id, name } = info;
  const category = threshold ? 'strike' : 'status';
  return {
    ...info,
    category,
    ct,
    oncePerMatch,
    execute(c, s, o) {
      if (bonus) c.addTurnBonusAtk(s, bonus, name);
      if (threshold && c.checkSkillPerception(s, o, { id, name, category }, threshold, '>=')) {
        failure?.(c, s, o);
      } else if (!c.state.finished) action(c, s, o);
    },
  };
}

export function hit(
  c: CombatContext,
  s: FighterState,
  o: FighterState,
  label: string,
  amount: number,
  isTrueDamage = false,
  unavoidable = false,
  source: 'strike_skill' | 'other' = 'strike_skill',
) {
  if (c.state.finished) return 0;
  const skillId = s.def.skills.find((x) => x.name === label)?.id;
  return c.dealDamage({
    skillId,
    attackerId: s.side,
    defenderId: o.side,
    label,
    amount,
    isTrueDamage,
    unavoidable,
    source,
  });
}

export function strike(source: string) {
  return source === 'strike_skill' || source === 'normal_strike';
}

export function applyDrop(s: FighterState) {
  s.counters.activeDrop = Math.min(s.basePerception, s.counters.nextDrop ?? 0);
  s.basePerception -= s.counters.activeDrop;
  s.counters.nextDrop = 0;
}
export function restore(s: FighterState) {
  s.basePerception += s.counters.activeDrop ?? 0;
  s.counters.activeDrop = 0;
}
