import type { CombatContext, FighterState } from '../engine/types';

// 命中第一段后即使触发了变身，本次施放的剩余判定仍沿用施放前的初见状态。
export function stagePerception(defender: FighterState, id: string) {
  const seen = defender.seenSkillIds.includes(id);
  const learning = defender.flags.learnActiveOnly;
  const skip = !seen && defender.flags.allowFirstActive;
  const bonus = learning && seen && !defender.flags.zeroPerception
    ? defender.counters.senseFirstSeenBonusAmount ?? 0 : 0;
  return { seen, learning, skip, bonus };
}

// 这类技能按通过次数分支。整次施放共用初见状态，只有全部避开才算识破。
export function triplePerception(
  ctx: CombatContext,
  caster: FighterState,
  defender: FighterState,
  id: string,
  name: string,
  thresholds: [number, number, number],
): number {
  const { seen, learning, skip, bonus } = stagePerception(defender, id);
  if (!seen) defender.seenSkillIds.push(id);
  if (skip) {
    ctx.log('skill', defender.def.name + '【武之极致】初见【' + name + '】，放弃全部三次察觉。');
    return 0;
  }
  const rolls = thresholds.map(
    () => ctx.rollPerceptionFor(defender, 'anti_skill', bonus, '武之极致').total,
  );
  const passes = rolls.filter((value, index) => value >= thresholds[index]).length;
  ctx.log(
    'skill',
    defender.def.name +
      '【' +
      name +
      '】三重察觉判定（' +
      thresholds.join('/') +
      '）：[' +
      rolls.join(' / ') +
      '] → 通过 ' +
      passes +
      ' 次',
  );
  if (learning && passes === thresholds.length) {
    defender.def.hooks?.onSkillPerceived?.(ctx, defender, caster, 'strike', name, id);
  }
  return passes;
}
