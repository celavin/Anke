import type { CombatContext, FighterState } from '../engine/types';

/**
 * 判断五条悟的【无下限·不可侵】当前是否处于生效状态。
 */
export function isInfinityActive(gojo: FighterState, opponent: FighterState): boolean {
  return (
    (gojo.counters.burnoutTurns ?? 0) <= 0 &&
    !opponent.flags.domainAmplificationThisTurn &&
    (opponent.counters.domainTurns ?? 0) <= 0
  );
}

/**
 * 为宿傩累积【魔虚罗适应·空间解析】层数，并在达到 5 层时解锁【世界斩击】。
 */
export function grantSukunaAdaptation(
  ctx: CombatContext,
  sukuna: FighterState,
  reason: string,
): void {
  const stacks = (sukuna.counters.adaptationStacks ?? 0) + 1;
  sukuna.counters.adaptationStacks = stacks;
  if (stacks === 5) {
    ctx.log('status', `【魔虚罗适应·法轮转动】空间解析完成（5/5），解锁【世界斩击】！`);
  } else {
    ctx.log('status', `【魔虚罗适应】${reason} → 空间解析 ${stacks}/5`);
  }
}

/**
 * 结算咒术师【领域展开】及双方同时开域时的【领域对拼】。
 */
export function resolveDomainExpansion(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  opts: { domainName: string; openBarrierBonus?: number },
): void {
  self.counters.domainUses = (self.counters.domainUses ?? 0) + 1;
  if ((opponent.counters.domainTurns ?? 0) > 0) {
    const selfRoll = ctx.rng.d(100);
    const oppRoll = ctx.rng.d(100);
    const selfBonus = (opts.openBarrierBonus ?? 0) + (self.counters.blackFlashCount ?? 0) * 5;
    const oppBonus =
      (opponent.flags.openBarrierDomain ? 5 : 0) + (opponent.counters.blackFlashCount ?? 0) * 5;
    const selfTotal = ctx.getStat(self, 'perception', 'normal') + selfBonus + selfRoll;
    const oppTotal = ctx.getStat(opponent, 'perception', 'normal') + oppBonus + oppRoll;

    ctx.log(
      'skill',
      `【领域对拼】${self.def.name}「${opts.domainName}」(${selfTotal}) VS ${opponent.def.name}(${oppTotal})！`,
    );

    if (selfTotal >= oppTotal) {
      self.counters.domainTurns = 2;
      self.flags.openBarrierDomain = Boolean(opts.openBarrierBonus);
      opponent.counters.domainTurns = 0;
      opponent.flags.openBarrierDomain = false;
      opponent.counters.burnoutTurns = 2;
      opponent.flags.justEnteredBurnout = true;
      ctx.log(
        'status',
        `${self.def.name} 领域对拼压胜！${opponent.def.name} 领域碎裂，陷入 2 回合【术式熔断】！`,
      );
    } else {
      self.counters.domainTurns = 0;
      self.flags.openBarrierDomain = false;
      self.counters.burnoutTurns = 2;
      self.flags.justEnteredBurnout = true;
      ctx.log(
        'status',
        `${self.def.name} 领域对拼落败！领域碎裂，陷入 2 回合【术式熔断】！`,
      );
    }
    return;
  }

  self.counters.domainTurns = 2;
  self.flags.openBarrierDomain = Boolean(opts.openBarrierBonus);
  ctx.log('status', `${self.def.name} 展开【领域展开·${opts.domainName}】（持续 2 回合）！`);
}

/**
 * 回合初统一处理领域展延标记清理与反转术式回血净化。
 */
export function runJujutsuTurnStart(ctx: CombatContext, self: FighterState): void {
  self.flags.domainAmplificationThisTurn = false;
  self.flags.justEnteredBurnout = false;

  if (self.hp > 0 && self.hp < self.maxHp && (self.counters.rctCharges ?? 0) > 0) {
    self.counters.rctCharges -= 1;
    const heal = Math.min(2, self.maxHp - self.hp);
    self.hp += heal;
    self.bleedTurns = 0;
    self.severeInjuryCount = Math.max(0, self.severeInjuryCount - 1);
    ctx.log(
      'status',
      `【反转术式】${self.def.name} 回复 ${heal} 点 HP 并净化伤势（HP ${self.hp}/${self.maxHp}，剩余出力 ${self.counters.rctCharges}）`,
    );
  }
}

/**
 * 回合末结算领域必中效果、领域到期进入熔断，以及熔断倒计时递减。
 */
export function tickDomainOrBurnoutAtTurnEnd(
  ctx: CombatContext,
  self: FighterState,
  opponent: FighterState,
  onDomainSureHit: () => void,
): void {
  if (ctx.state.finished) return;

  if ((self.counters.domainTurns ?? 0) > 0) {
    if ((opponent.counters.domainTurns ?? 0) <= 0) {
      onDomainSureHit();
    }
    if (ctx.state.finished) return;
    self.counters.domainTurns -= 1;
    if (self.counters.domainTurns <= 0) {
      self.counters.domainTurns = 0;
      self.flags.openBarrierDomain = false;
      self.counters.burnoutTurns = 2;
      ctx.log('status', `${self.def.name} 领域解除，进入 2 回合【术式熔断】！`);
    }
  } else if ((self.counters.burnoutTurns ?? 0) > 0) {
    if (self.flags.justEnteredBurnout) {
      self.flags.justEnteredBurnout = false;
      return;
    }
    self.counters.burnoutTurns -= 1;
    if (self.counters.burnoutTurns <= 0) {
      self.counters.burnoutTurns = 0;
      ctx.log('status', `${self.def.name}【术式熔断】结束，生得术式恢复！`);
    }
  }
}
