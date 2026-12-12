import type { CombatContext, FighterState } from './types';

export function checkAtkDefeat(ctx: CombatContext, target: FighterState): void {
  if (target.flags.damageBurnsAtk && target.baseAtk <= 200 && !ctx.state.finished) {
    ctx.forceWin(ctx.getOpponent(target.side).side, `${target.def.name} 基础 ATK 降至 ${target.baseAtk}（≤ 200）`);
  }
}

export function reduceBaseAtk(ctx: CombatContext, target: FighterState, amount: number): void {
  target.baseAtk = Math.max(1, target.baseAtk - amount);
  checkAtkDefeat(ctx, target);
}
