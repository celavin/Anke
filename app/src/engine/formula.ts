import type { CalcFormulaDisplay, CalcToken, DamageRequest, DamageTier, ModifierItem } from './types';

const TIER_SOURCE_LABELS: Record<DamageTier, string> = {
  small: '基础小伤害',
  medium: '基础中伤害',
  large: '基础大伤害',
  xlarge: '基础特大伤害',
};

export interface BuildDamageFormulaParams {
  request: DamageRequest;
  rawAmount: number;
  overrideFixedSource?: string;
  attackerBonusItems: ModifierItem[];
  attackerReductionItems: ModifierItem[];
  defenderBonusItems: ModifierItem[];
  defenderReductionItems: ModifierItem[];
  overrideHalf: boolean;
  overrideHalfSource?: string;
  multiplier: number;
  multiplierItems: ModifierItem[];
  maxDamageCap?: number;
  maxDamageCapSource?: string;
  wasCapped?: boolean;
  absorbed: number;
  noArmorOverflow?: boolean;
  finalHpLoss: number;
  isAtkBurn?: boolean;
  mitigateTrueDamage?: boolean;
}

function appendSignedItems(tokens: CalcToken[], items: ModifierItem[], defaultTone: 'bonus' | 'penalty'): void {
  for (const item of items) {
    if (item.amount === 0) continue;
    const isPositive = defaultTone === 'bonus' ? item.amount > 0 : false;
    tokens.push({ text: defaultTone === 'bonus' ? (item.amount > 0 ? '+' : '-') : '-', tone: 'op' });
    tokens.push({
      text: String(Math.abs(item.amount)),
      source: `${item.source} (${defaultTone === 'bonus' ? (item.amount > 0 ? `+${item.amount}` : item.amount) : `-${item.amount}`})`,
      tone: isPositive ? 'bonus' : 'penalty',
    });
  }
}

export function buildDamageFormula(p: BuildDamageFormulaParams): CalcFormulaDisplay {
  const tokens: CalcToken[] = [];
  const baseSource = p.overrideFixedSource
    ? p.overrideFixedSource
    : p.request.tier
      ? TIER_SOURCE_LABELS[p.request.tier]
      : p.request.label;

  tokens.push({
    text: String(p.rawAmount),
    source: baseSource,
    tone: 'base',
  });

  // Stage 1: Attacker additive modifiers + multipliers
  if (!p.request.isTrueDamage) {
    appendSignedItems(tokens, p.attackerBonusItems, 'bonus');
    appendSignedItems(tokens, p.attackerReductionItems, 'penalty');
  }

  const hasAtkAddSub = tokens.length > 1;
  const activeMults = [...p.multiplierItems];
  const productMult = activeMults.reduce((m, x) => m * x.amount, 1);
  if (p.multiplier !== 1 && Math.abs(p.multiplier - productMult) > 1e-6 && productMult !== 0) {
    activeMults.push({
      amount: Number((p.multiplier / productMult).toFixed(2)),
      source: '伤害倍率',
    });
  }

  let wrappedByMult = false;
  if (p.multiplier !== 1 && activeMults.length > 0) {
    if (hasAtkAddSub) {
      tokens.unshift({ text: '(', tone: 'op' });
      tokens.push({ text: ')', tone: 'op' });
      wrappedByMult = true;
    }
    for (const m of activeMults) {
      if (m.amount === 1) continue;
      tokens.push({ text: '×', tone: 'op' });
      tokens.push({
        text: String(m.amount),
        source: `${m.source} (×${m.amount})`,
        tone: 'mult',
      });
    }
  }

  // Stage 2: Defender mitigation (÷2, flat defender vulnerability/reduction, single-hit cap)
  if (!p.request.isTrueDamage) {
    if (p.overrideHalf) {
      if (hasAtkAddSub && !wrappedByMult) {
        tokens.unshift({ text: '(', tone: 'op' });
        tokens.push({ text: ')', tone: 'op' });
      }
      tokens.push({ text: '÷', tone: 'op' });
      tokens.push({
        text: '2',
        source: p.overrideHalfSource ?? '伤害减半 (÷2)',
        tone: 'mult',
      });
    }

    appendSignedItems(tokens, p.defenderBonusItems, 'bonus');
    appendSignedItems(tokens, p.defenderReductionItems, 'penalty');

    if (p.wasCapped && p.maxDamageCap !== undefined) {
      tokens.unshift({ text: 'min(', tone: 'op' });
      tokens.push({ text: ',', tone: 'op' });
      tokens.push({
        text: String(p.maxDamageCap),
        source: `${p.maxDamageCapSource ?? '单次伤害上限'} (上限 ${p.maxDamageCap})`,
        tone: 'penalty',
      });
      tokens.push({ text: ')', tone: 'op' });
    }
  } else if (p.mitigateTrueDamage && p.defenderReductionItems.length > 0) {
    appendSignedItems(tokens, p.defenderReductionItems, 'penalty');
  }

  if (p.absorbed > 0) {
    tokens.push({ text: '-', tone: 'op' });
    tokens.push({
      text: String(p.absorbed),
      source: p.noArmorOverflow ? `护甲吸收 ${p.absorbed}（溢出伤害无效）` : `护甲吸收 (-${p.absorbed})`,
      tone: 'armor',
    });
  }

  const hasOps = tokens.length > 1;
  if (hasOps) {
    tokens.push({ text: '=', tone: 'op' });
    tokens.push({
      text: String(p.finalHpLoss),
      source: p.isAtkBurn ? '最终基础ATK削减' : '最终HP扣减',
      tone: 'result',
    });
  } else if (tokens.length === 1) {
    tokens[0] = {
      ...tokens[0],
      source: `${tokens[0].source} (${p.finalHpLoss})`,
    };
  }

  const plainText = tokens.map((t) => t.text).join('');
  return { tokens, plainText, result: p.finalHpLoss };
}

export function buildSumFormula(
  base: number,
  baseSource: string,
  extras: ModifierItem[],
  dieInfo?: { roll: number; label: string },
  resultSource = '最终总值',
): CalcFormulaDisplay {
  const tokens: CalcToken[] = [
    {
      text: String(base),
      source: `${baseSource} (${base})`,
      tone: 'base',
    },
  ];

  let total = base;
  for (const item of extras) {
    if (item.amount === 0) continue;
    total += item.amount;
    if (item.amount > 0) {
      tokens.push({ text: '+', tone: 'op' });
      tokens.push({
        text: String(item.amount),
        source: `${item.source} (+${item.amount})`,
        tone: 'bonus',
      });
    } else {
      tokens.push({ text: '-', tone: 'op' });
      tokens.push({
        text: String(Math.abs(item.amount)),
        source: `${item.source} (${item.amount})`,
        tone: 'penalty',
      });
    }
  }

  if (dieInfo) {
    total += dieInfo.roll;
    tokens.push({ text: '+', tone: 'op' });
    tokens.push({
      text: String(dieInfo.roll),
      source: `${dieInfo.label} (${dieInfo.roll})`,
      tone: 'dice',
    });
  }

  if (tokens.length > 1) {
    tokens.push({ text: '=', tone: 'op' });
    tokens.push({
      text: String(total),
      source: `${resultSource} (${total})`,
      tone: 'result',
    });
  }

  const plainText = tokens.map((t) => t.text).join('');
  return { tokens, plainText, result: total };
}
