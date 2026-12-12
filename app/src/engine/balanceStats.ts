/**
 * 平衡性实验纯统计函数（任务 A2）
 *
 * 约定：
 * - 所有比率与置信区间均基于原始整数计数计算，展示时再按需舍入。
 * - 胜率口径：wins / total（平局单列，不计入分子、计入分母）。
 * - 零样本（total <= 0）返回 null，由调用方渲染为空值或占位符。
 */

export const WILSON_Z_95 = 1.959963984540054;

export interface RawOutcomeCounts {
  wins: number;
  losses: number;
  draws: number;
  total: number;
}

export interface WilsonInterval {
  /** 0..1 原始下界 */
  lower: number;
  /** 0..1 原始上界 */
  upper: number;
  /** 0..100 百分比下界（保留 1 位小数，仅用于展示） */
  lowerPct: number;
  /** 0..100 百分比上界（保留 1 位小数，仅用于展示） */
  upperPct: number;
  /** 置信水平（默认 0.95） */
  confidence: number;
}

export interface SideOutcomeStats extends RawOutcomeCounts {
  /** 0..100 原始胜率（未舍入）；零样本为 null */
  winRateRaw: number | null;
  /** 0..100 展示用胜率（1 位小数）；零样本为 null */
  winRatePct: number | null;
  /** 95% Wilson 胜率区间；零样本为 null */
  wilson95: WilsonInterval | null;
}

export interface TurnDistributionStats {
  count: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
}

export interface PoolWeightingNote {
  poolId: string;
  poolLabel: string;
  opponentCount: number;
  matchesPerOpponent: number;
  totalBattles: number;
  weighting: 'equal_opponent' | 'by_matches';
  note: string;
}

export function roundTo(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * 基于原始胜场与总场次计算胜率（0..100，未舍入）。
 * 平局计入 total 但不计入 wins。
 */
export function computeWinRateRaw(wins: number, total: number): number | null {
  if (!Number.isFinite(wins) || !Number.isFinite(total) || total <= 0) {
    return null;
  }
  if (wins < 0 || wins > total) {
    return null;
  }
  return (wins / total) * 100;
}

export function computeWinRatePct(wins: number, total: number, digits = 1): number | null {
  const raw = computeWinRateRaw(wins, total);
  return raw === null ? null : roundTo(raw, digits);
}

/**
 * 计算 95% Wilson 置信区间（支持自定义 z 值）。
 * 零样本或非法计数返回 null。
 */
export function computeWilsonInterval(
  wins: number,
  total: number,
  z: number = WILSON_Z_95,
): WilsonInterval | null {
  if (!Number.isFinite(wins) || !Number.isFinite(total) || total <= 0) {
    return null;
  }
  if (wins < 0 || wins > total) {
    return null;
  }
  const p = wins / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denom;
  const lower = wins === 0 ? 0 : Math.max(0, center - half);
  const upper = wins === total ? 1 : Math.min(1, center + half);
  return {
    lower,
    upper,
    lowerPct: roundTo(lower * 100, 1),
    upperPct: roundTo(upper * 100, 1),
    confidence: z === WILSON_Z_95 ? 0.95 : 0,
  };
}

export function buildSideOutcomeStats(counts: RawOutcomeCounts): SideOutcomeStats {
  const winRateRaw = computeWinRateRaw(counts.wins, counts.total);
  return {
    wins: counts.wins,
    losses: counts.losses,
    draws: counts.draws,
    total: counts.total,
    winRateRaw,
    winRatePct: winRateRaw === null ? null : roundTo(winRateRaw, 1),
    wilson95: computeWilsonInterval(counts.wins, counts.total),
  };
}

/**
 * 计算两个原始计数之间的胜率差（candidate - baseline，单位：百分点 pp）。
 * 使用原始计数相减后再舍入，避免两次舍入误差叠加。
 */
export function computeWinRateDeltaPp(
  baselineWins: number,
  baselineTotal: number,
  candidateWins: number,
  candidateTotal: number,
  digits = 2,
): number | null {
  const baseRaw = computeWinRateRaw(baselineWins, baselineTotal);
  const candRaw = computeWinRateRaw(candidateWins, candidateTotal);
  if (baseRaw === null || candRaw === null) return null;
  return roundTo(candRaw - baseRaw, digits);
}

/**
 * 计算回合数分布（均值、中位数、最小、最大）。
 */
export function computeTurnDistribution(turns: readonly number[]): TurnDistributionStats {
  if (turns.length === 0) {
    return { count: 0, mean: null, median: null, min: null, max: null };
  }
  const sorted = [...turns].sort((a, b) => a - b);
  let sum = 0;
  for (const t of sorted) {
    sum += t;
  }
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;

  return {
    count: sorted.length,
    mean: roundTo(sum / sorted.length, 2),
    median: roundTo(median, 1),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

export function formatPctOrDash(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${roundTo(value, digits).toFixed(digits)}%`;
}

export function formatWilsonRange(interval: WilsonInterval | null | undefined): string {
  if (!interval) return '—';
  return `[${interval.lowerPct.toFixed(1)}%, ${interval.upperPct.toFixed(1)}%]`;
}

export function formatDeltaPp(delta: number | null | undefined, digits = 2): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return '—';
  const rounded = roundTo(delta, digits);
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(digits)}pp`;
}
