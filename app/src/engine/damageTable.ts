import { canSealSkill } from './skillSeal';
import type {
  CombatContext,
  DamageSlot,
  DamageTier,
  FighterState,
  FighterStyle,
  LimbBreakSeverity,
  LimbPart,
  RollTableDisplay,
  RollTableSlot,
} from './types';

export const TIER_BASE_DAMAGE: Record<DamageTier, number> = {
  small: 1,
  medium: 2,
  large: 3,
  xlarge: 4,
};

export const TIER_LABELS: Record<DamageTier, string> = {
  small: '小伤害',
  medium: '中伤害',
  large: '大伤害',
  xlarge: '特大伤害',
};

const LIMB_LABELS: Record<LimbPart, string> = {
  left_arm: '左臂',
  right_arm: '右臂',
  left_leg: '左腿',
  right_leg: '右腿',
  face: '面部',
};

export function createBaseDamageTable(_attackerStyle?: FighterStyle): DamageSlot[] {
  return [
    { index: 1, kind: 'dodge', label: '回避' },
    { index: 2, kind: 'small', label: '小伤害' },
    { index: 3, kind: 'small', label: '小伤害' },
    { index: 4, kind: 'medium', label: '中伤害' },
    { index: 5, kind: 'medium', label: '中伤害' },
    { index: 6, kind: 'large', label: '大伤害' },
    { index: 7, kind: 'large', label: '大伤害' },
    { index: 8, kind: 'xlarge', label: '特大伤害' },
    { index: 9, kind: 'xlarge', label: '特大伤害' },
    { index: 10, kind: 'crit_or_fumble', label: '大成功/大失败' },
  ];
}

export function buildEffectiveDamageTable(
  ctx: CombatContext,
  attacker: FighterState,
  defender: FighterState,
): { baseSlots: DamageSlot[]; finalSlots: DamageSlot[] } {
  const baseSlots = createBaseDamageTable();
  let finalSlots = baseSlots.map((slot) => ({ ...slot }));

  if (!defender.flags.immuneToOpponentTableMod && attacker.def.hooks?.onModifyDamageTable) {
    finalSlots = attacker.def.hooks.onModifyDamageTable(
      ctx,
      attacker,
      defender,
      finalSlots,
      'attacker',
    );
  }

  if (!attacker.flags.immuneToOpponentTableMod && defender.def.hooks?.onModifyDamageTable) {
    finalSlots = defender.def.hooks.onModifyDamageTable(
      ctx,
      defender,
      attacker,
      finalSlots,
      'defender',
    );
  }

  return { baseSlots, finalSlots };
}

export function buildFumbleDamageTable(
  ctx: CombatContext,
  attacker: FighterState,
  victim: FighterState,
  multiplier = 2,
): DamageSlot[] {
  const { finalSlots } = buildEffectiveDamageTable(ctx, attacker, victim);
  return finalSlots.map((slot) => {
    if (slot.index === 10) {
      return { index: 10, kind: 'crit_or_fumble', label: '大成功/大失败' };
    }
    const severeSuffix = slot.index === 9 ? '+重伤' : '';
    switch (slot.kind) {
      case 'dodge':
      case 'force_crit':
        return {
          index: slot.index,
          kind: 'small',
          label: `小伤害×${multiplier}${severeSuffix}`,
          modifiedBy: slot.modifiedBy,
        };
      case 'force_fumble':
      case 'crit_or_fumble':
        return {
          index: slot.index,
          kind: 'xlarge',
          label: `特大伤害×${multiplier}${severeSuffix}`,
          modifiedBy: slot.modifiedBy,
        };
      case 'random_grapple':
      case 'custom_grapple':
        return {
          ...slot,
          label: `${slot.label}（免察觉）${severeSuffix}`,
        };
      case 'small':
      case 'medium':
      case 'large':
      case 'xlarge':
      case 'custom_skill':
      default:
        return {
          ...slot,
          label: `${slot.label}×${multiplier}${severeSuffix}`,
        };
    }
  });
}

export function triggerDefensiveSlot(ctx: CombatContext, defender: FighterState, attacker: FighterState, slot: DamageSlot) {
  const id = slot.customId ?? slot.label;
  ctx.observeSkill(defender, id, slot.label);
  defender.def.hooks?.onCustomSlotTriggered?.(ctx, defender, attacker, id);
}

export function resolveFumbleTable(
  ctx: CombatContext,
  victim: FighterState,
  attacker: FighterState,
  depth = 0,
  multiplier = 2,
): void {
  if (ctx.state.finished) return;
  const resolveFumbleTier = (baseTier: DamageTier): DamageTier =>
    attacker.turnForcedDamageTier ?? (attacker.flags.allHitsAsXlarge ? 'xlarge' : baseTier);

  if (multiplier >= 12) {
    const tier = resolveFumbleTier('large');
    ctx.log(
      'fumble',
      `${victim.def.name} 连续大失败判定达到上限，按${TIER_LABELS[tier]}×${multiplier}结算`,
    );
    ctx.withFumbleMultiplier(attacker, victim, multiplier, () => {
      ctx.dealDamage({
        attackerId: attacker.side,
        defenderId: victim.side,
        amount: TIER_BASE_DAMAGE[tier],
        tier,
        source: 'normal_strike',
        label: `大失败（${TIER_LABELS[tier]}×${multiplier}）`,
      });
    });
    return;
  }

  const fumbleSlots = buildFumbleDamageTable(ctx, attacker, victim, multiplier);
  const roll = ctx.rng.d(10);
  const hitSlot = fumbleSlots[roll - 1];
  const tableDisplay: RollTableDisplay = {
    tableType: 'fumble',
    title: `${victim.def.name} 大失败表${multiplier > 2 ? `（×${multiplier}）` : ''}`,
    diceLabel: '1d10',
    rawRoll: roll,
    finalRoll: roll,
    resultLabel: hitSlot.label,
    slots: fumbleSlots.map((s) => ({
      index: s.index,
      label: s.label,
      kind: s.kind,
      modifiedBy: s.modifiedBy,
    })),
  };
  ctx.log('fumble', `${victim.def.name} 大失败表【1d10：${roll}】→ ${hitSlot.label}`, {
    tableDisplay,
  });

  if (roll === 10) {
    const subRoll = ctx.rng.d(2);
    ctx.log('fumble', `大失败表命中 10 号位，再判定【1d2：${subRoll}】`);
    if (subRoll === 1 || victim.flags.fumbleBecomesCrit) {
      victim.stats.crits += 1;
      const note = subRoll !== 1 ? '（大失败视为大成功）' : '';
      ctx.log('crit', `${victim.def.name} 绝处逢生${note}，转为反击大成功！`);
      ctx.resolveStrikeAttack(victim, attacker, {
        isCounter: true,
        recursionDepth: Math.min(depth + 1, 4),
      });
    } else {
      victim.stats.fumbles += 1;
      const nextMult = multiplier + 1;
      ctx.log('fumble', `${victim.def.name} 连续大失败！伤害倍率提升至 ×${nextMult}！`);
      resolveFumbleTable(ctx, victim, attacker, depth, nextMult);
    }
    return;
  }

  const isNine = roll === 9;
  ctx.withFumbleMultiplier(attacker, victim, multiplier, () => {
    switch (hitSlot.kind) {
      case 'small':
      case 'medium':
      case 'large':
      case 'xlarge': {
        const tier = resolveFumbleTier(hitSlot.kind);
        ctx.dealDamage({
          attackerId: attacker.side,
          defenderId: victim.side,
          amount: TIER_BASE_DAMAGE[tier],
          tier,
          source: 'normal_strike',
          label: `大失败（${TIER_LABELS[tier]}×${multiplier}${isNine ? '+重伤' : ''}）`,
        });
        break;
      }
      case 'random_grapple':
      case 'custom_grapple': {
        if (ctx.state.activeGrapple) {
          const tier = resolveFumbleTier('large');
          ctx.dealDamage({
            attackerId: attacker.side,
            defenderId: victim.side,
            amount: TIER_BASE_DAMAGE[tier],
            tier,
            source: 'normal_strike',
            label: `大失败（组技转打击·${TIER_LABELS[tier]}×${multiplier}${isNine ? '+重伤' : ''}）`,
          });
          break;
        }
        const customFn =
          hitSlot.customId && attacker.def.customGrapples?.[hitSlot.customId];
        const spec = customFn
          ? customFn(ctx, attacker, victim)
          : attacker.def.defaultGrapple?.(ctx, attacker, victim);
        if (spec) {
          attacker.flags.nextGrappleUnblockable = false;
          ctx.startGrapple(attacker, victim, spec, { unblockableThisTurn: true });
        } else {
          const tier = resolveFumbleTier('large');
          ctx.dealDamage({
            attackerId: attacker.side,
            defenderId: victim.side,
            amount: TIER_BASE_DAMAGE[tier],
            tier,
            source: 'normal_strike',
            label: `大失败（${TIER_LABELS[tier]}×${multiplier}${isNine ? '+重伤' : ''}）`,
          });
        }
        break;
      }
      case 'custom_skill': {
        if (hitSlot.customOwner === 'defender') {
          triggerDefensiveSlot(ctx, victim, attacker, hitSlot);
          break;
        }
        attacker.def.hooks?.onCustomSlotTriggered?.(
          ctx,
          attacker,
          victim,
          hitSlot.customId ?? hitSlot.label,
        );
        break;
      }
      default: {
        const tier = resolveFumbleTier('small');
        ctx.dealDamage({
          attackerId: attacker.side,
          defenderId: victim.side,
          amount: TIER_BASE_DAMAGE[tier],
          tier,
          source: 'normal_strike',
          label: `大失败（${TIER_LABELS[tier]}×${multiplier}${isNine ? '+重伤' : ''}）`,
        });
        break;
      }
    }
  });

  if (isNine && !ctx.state.finished) {
    ctx.applySevereInjury(victim);
  }
}

const MINOR_LIMB_BREAK_SLOTS: RollTableSlot[] = [
  { index: 1, label: 'ATK-5', kind: 'small' },
  { index: 2, label: 'ATK-5', kind: 'small' },
  { index: 3, label: 'ATK-5', kind: 'small' },
  { index: 4, label: 'ATK-5', kind: 'small' },
  { index: 5, label: 'ATK-8 / 面部察觉-3', kind: 'medium' },
  { index: 6, label: 'ATK-8 / 面部察觉-3', kind: 'medium' },
  { index: 7, label: 'ATK-8 / 面部察觉-3', kind: 'medium' },
  { index: 8, label: 'HP-2+ATK-5', kind: 'large' },
  { index: 9, label: 'HP-2+ATK-5', kind: 'large' },
  { index: 10, label: '大成功/大失败', kind: 'crit_or_fumble' },
];

const LIMB_BREAK_SLOTS: RollTableSlot[] = [
  { index: 1, label: 'ATK-10', kind: 'small' },
  { index: 2, label: 'ATK-10', kind: 'small' },
  { index: 3, label: 'ATK-10', kind: 'small' },
  { index: 4, label: 'ATK-10', kind: 'small' },
  { index: 5, label: 'HP-2+尝试封印技能', kind: 'medium' },
  { index: 6, label: 'HP-2+尝试封印技能', kind: 'medium' },
  { index: 7, label: 'HP-4+尝试封印技能', kind: 'large' },
  { index: 8, label: 'HP-4+尝试封印技能', kind: 'large' },
  { index: 9, label: 'ATK-10+HP-4+尝试封印技能', kind: 'xlarge' },
  { index: 10, label: '大成功/大失败', kind: 'crit_or_fumble' },
];

function sealRandomActiveSkill(ctx: CombatContext, victim: FighterState): void {
  const sealable = victim.def.skills.filter(
    (s) => s.category !== 'status' && canSealSkill(victim, s),
  );
  if (sealable.length > 0) {
    const targetSkill = sealable[ctx.rng.d(sealable.length) - 1];
    victim.sealedSkillIds.push(targetSkill.id);
    ctx.log('limb_break', `${victim.def.name} 技能【${targetSkill.name}】被封印至本场结束！`);
  } else {
    ctx.log('limb_break', `${victim.def.name} 没有可封印的非状态主动技能，封印未生效。`);
  }
}

export function resolveLimbBreak(
  ctx: CombatContext,
  victim: FighterState,
  part?: LimbPart,
  severity: LimbBreakSeverity = 'major',
): void {
  if (ctx.state.finished) return;
  if (victim.def.hooks?.onReplaceLimbBreak?.(ctx, victim)) return;
  if (victim.flags.immuneToLimbBreak) {
    ctx.log('limb_break', `${victim.def.name} 免疫肢体破坏效果`);
    return;
  }

  const allParts: LimbPart[] = ['left_arm', 'right_arm', 'left_leg', 'right_leg', 'face'];
  const unbroken = allParts.filter((p) => !victim.brokenLimbs.includes(p));
  const chosenPart =
    part ??
    (unbroken.length > 0
      ? unbroken[ctx.rng.d(unbroken.length) - 1]
      : allParts[ctx.rng.d(allParts.length) - 1]);

  if (victim.flags.immuneToNonFaceLimbBreak && chosenPart !== 'face') {
    ctx.log('limb_break', `${victim.def.name} 对非面部（${LIMB_LABELS[chosenPart]}）肢体破坏免疫！`);
    return;
  }
  if (victim.flags.immuneToFaceLimbBreak && chosenPart === 'face') {
    ctx.log('limb_break', `${victim.def.name} 对头部/面部肢体破坏免疫！`);
    return;
  }
  if (victim.flags.immuneToGrappleLimbBreak && Boolean(ctx.state.activeGrapple)) {
    ctx.log('limb_break', `${victim.def.name} 免疫绞技造成的肢体破坏效果！`);
    return;
  }

  if (!victim.brokenLimbs.includes(chosenPart)) {
    victim.brokenLimbs.push(chosenPart);
    victim.def.hooks?.onLimbBroken?.(ctx, victim, chosenPart);
    if (ctx.state.finished) return;
  }

  // 重复受创也算一次伤害事件，但不重复触发首次破坏钩子。
  victim.def.hooks?.onLimbInjury?.(ctx, victim, chosenPart);
  if (ctx.state.finished) return;
  const opponent = ctx.getOpponent(victim.side);
  opponent.def.hooks?.onOpponentLimbInjury?.(ctx, opponent, victim, chosenPart);
  if (ctx.state.finished) return;
  const applyAtkLoss = (loss: number) => {
    const before = victim.baseAtk;
    victim.baseAtk = Math.max(1, before - loss);
    victim.def.hooks?.onLimbAtkLoss?.(victim, chosenPart, before - victim.baseAtk);
  };
  const faceMult = victim.flags.doubleFaceLimbBreak && chosenPart === 'face' ? 2 : 1;
  const scaleVal = (base: number) => {
    const mult = base * faceMult;
    return victim.flags.halfLimbBreakDamage ? Math.floor(mult / 2) : mult;
  };

  const slots = severity === 'minor' ? MINOR_LIMB_BREAK_SLOTS : LIMB_BREAK_SLOTS;
  const severityTag = severity === 'minor' ? '小型' : '标准';
  const roll = ctx.rng.d(10);
  const hitSlot = slots[roll - 1];
  const tableDisplay: RollTableDisplay = {
    tableType: 'limb_break',
    title: `${victim.def.name} ${severityTag}肢体破坏表（${LIMB_LABELS[chosenPart]}）`,
    diceLabel: '1d10',
    rawRoll: roll,
    finalRoll: roll,
    resultLabel: hitSlot.label,
    slots,
  };

  ctx.log(
    'limb_break',
    `${victim.def.name} ${LIMB_LABELS[chosenPart]}遭到${severityTag}破坏！肢体破坏表【1d10：${roll}】→ ${hitSlot.label}`,
    { tableDisplay },
  );

  const attacker = ctx.getOpponent(victim.side);
  victim.stats.limbBreaksTaken += 1;
  attacker.stats.limbBreaksInflicted += 1;

  if (severity === 'minor') {
    if (roll >= 1 && roll <= 4) {
      const atkLoss = scaleVal(5);
      applyAtkLoss(atkLoss);
      ctx.log('limb_break', `${victim.def.name} 基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）`);
    } else if (roll >= 5 && roll <= 7) {
      if (chosenPart === 'face') {
        const percLoss = scaleVal(3);
        const atkLoss = scaleVal(5);
        victim.basePerception = Math.max(0, victim.basePerception - percLoss);
        applyAtkLoss(atkLoss);
        ctx.log(
          'limb_break',
          `${victim.def.name} 面部受创，基础察觉 -${percLoss}（当前 ${victim.basePerception}），ATK -${atkLoss}（当前 ${victim.baseAtk}）`,
        );
      } else {
        const atkLoss = scaleVal(8);
        applyAtkLoss(atkLoss);
        ctx.log('limb_break', `${victim.def.name} 基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）`);
      }
    } else if (roll === 8 || roll === 9) {
      const atkLoss = scaleVal(5);
      const hpLoss = scaleVal(2);
      applyAtkLoss(atkLoss);
      ctx.log('limb_break', `${victim.def.name} 基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）`);
      if (hpLoss > 0) {
        ctx.dealDamage({
          attackerId: attacker.side,
          defenderId: victim.side,
          amount: hpLoss,
          source: 'other',
          isTrueDamage: true,
          label: '小型肢体破坏伤',
        });
      }
    } else {
      const subRoll = ctx.rng.d(2);
      if (subRoll === 1) {
        ctx.log('crit', `${victim.def.name} 小型肢体破坏大成功，强行撑住未受影响！`);
      } else {
        const atkLoss = scaleVal(10);
        const hpLoss = scaleVal(2);
        applyAtkLoss(atkLoss);
        ctx.log('limb_break', `${victim.def.name} 小型肢体破坏大失败！基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）`);
        if (hpLoss > 0) {
          ctx.dealDamage({
            attackerId: attacker.side,
            defenderId: victim.side,
            amount: hpLoss,
            source: 'other',
            isTrueDamage: true,
            label: '小型肢体破坏大失败伤',
          });
        }
      }
    }
    return;
  }

  // Major limb break
  if (roll >= 1 && roll <= 4) {
    const atkLoss = scaleVal(10);
    applyAtkLoss(atkLoss);
    ctx.log('limb_break', `${victim.def.name} 基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）`);
  } else if (roll >= 5 && roll <= 8) {
    const hpLoss = scaleVal(roll <= 6 ? 2 : 4);
    if (hpLoss > 0) {
      ctx.dealDamage({
        attackerId: attacker.side,
        defenderId: victim.side,
        amount: hpLoss,
        source: 'other',
        isTrueDamage: true,
        label: '肢体破坏伤',
      });
    }
    if (!ctx.state.finished) {
      sealRandomActiveSkill(ctx, victim);
    }
  } else if (roll === 9) {
    const atkLoss = scaleVal(10);
    const hpLoss = scaleVal(4);
    applyAtkLoss(atkLoss);
    ctx.log('limb_break', `${victim.def.name} 基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）`);
    if (hpLoss > 0) {
      ctx.dealDamage({
        attackerId: attacker.side,
        defenderId: victim.side,
        amount: hpLoss,
        source: 'other',
        isTrueDamage: true,
        label: '严重肢体破坏伤',
      });
    }
    if (!ctx.state.finished) {
      sealRandomActiveSkill(ctx, victim);
    }
  } else {
    const subRoll = ctx.rng.d(2);
    if (subRoll === 1) {
      ctx.log('crit', `${victim.def.name} 肢体破坏判定大成功，强行撑住未受影响！`);
    } else if (victim.brokenLimbs.length >= 2 && victim.hp <= 6 && !victim.flags.immuneToLimbBreakKo) {
      ctx.forceWin(ctx.getOpponent(victim.side).side, `${victim.def.name} 多处肢体破坏且伤重不支，失去作战能力`);
    } else {
      const atkLoss = scaleVal(10);
      applyAtkLoss(atkLoss);
      ctx.log('limb_break', `${victim.def.name} 肢体破坏大失败，基础 ATK -${atkLoss}（当前 ${victim.baseAtk}）并陷入重伤！`);
      ctx.applySevereInjury(victim);
    }
  }
}
