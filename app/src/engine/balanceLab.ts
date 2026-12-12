/**
 * 平衡性单人实验与双版本对比引擎（任务 A1）
 *
 * 复用 `createSingleFighterTelemetryRunner`，保证与前端统计页使用完全相同的
 * 种子算法（`${baseSeed}-single-${target.id}-${opp.id}-${k}`）和换边策略（偶数局 A，奇数局 B）。
 */

import { createSingleFighterTelemetryRunner } from './analytics';
import type {
  FighterTelemetryProfile,
  SingleBattleCompleteEvent,
  SingleBattleSummary,
  SingleFighterTelemetryResult,
} from './analytics';
import {
  buildSideOutcomeStats,
  computeTurnDistribution,
  computeWilsonInterval,
  computeWinRateDeltaPp,
  computeWinRatePct,
  formatDeltaPp,
  formatPctOrDash,
  formatWilsonRange,
  roundTo,
} from './balanceStats';
import type {
  RawOutcomeCounts,
  SideOutcomeStats,
  TurnDistributionStats,
  WilsonInterval,
} from './balanceStats';
import { MatchAnomalyCollector } from './matchAnomalies';
import type { MatchAnomalyIndex } from './matchAnomalies';
import { CANONICAL_KAT_32_IDS } from './tournament';
import { NON_CANON_POOL_EXCLUDED_IDS } from './tournamentApi';
import type { FighterDefinition, FighterStyle } from './types';

export const BALANCE_SCHEMA_VERSION = 1;

export type BalancePoolPreset = 'kat32' | 'kengan' | 'all' | 'custom';

export type SeedAlgorithmId =
  | 'single_fighter_v1'
  | 'matchup_matrix_v1'
  | 'multi_tournament_v1'
  | 'legacy_numeric_balance_lab';

export const POOL_LABELS: Record<BalancePoolPreset, string> = {
  kat32: '原著32强',
  kengan: '拳愿正统',
  all: '全部角色',
  custom: '自定义对手池',
};

export interface BalanceExperimentMeta {
  generatedAt: string;
  experimentName?: string;
  codeVersion: string;
  gitDirty: boolean | null;
  appVersion: string;
}

export interface BalanceInitialConditions {
  battleDamage: boolean;
  customInit: boolean;
}

export interface BalanceExperimentConfig {
  targetId: string;
  targetName: string;
  poolId: BalancePoolPreset;
  poolLabel: string;
  /** 实际参与对战的有序对手 ID（已排除目标本人） */
  opponentIds: string[];
  matchesPerOpponent: number;
  totalBattles: number;
  maxTurns: number;
  initialConditions: BalanceInitialConditions;
  seed: string | number;
  seedType: 'string' | 'number';
  seedAlgorithm: SeedAlgorithmId;
  swapPolicy: 'even_A_odd_B';
  includeMatchSummaries: boolean;
}

export interface BalanceOpponentRow {
  opponentId: string;
  name: string;
  style: FighterStyle;
  wins: number;
  losses: number;
  draws: number;
  total: number;
  winRatePct: number | null;
  wilson95: WilsonInterval | null;
  sideA: SideOutcomeStats;
  sideB: SideOutcomeStats;
  avgTurns: number;
  medianTurns: number | null;
}

export interface BalanceExperimentSummary {
  total: RawOutcomeCounts;
  winRatePct: number | null;
  wilson95: WilsonInterval | null;
  sideA: SideOutcomeStats;
  sideB: SideOutcomeStats;
  /** A 侧胜率减去 B 侧胜率（百分点 pp） */
  sideDiffPp: number | null;
  turns: TurnDistributionStats;
  poolWeighting: {
    poolId: BalancePoolPreset;
    poolLabel: string;
    opponentCount: number;
    matchesPerOpponent: number;
    totalBattles: number;
    weighting: 'equal_opponent';
    note: string;
  };
}

export interface BalanceExperimentResult {
  schemaVersion: number;
  meta: BalanceExperimentMeta;
  config: BalanceExperimentConfig;
  summary: BalanceExperimentSummary;
  opponents: BalanceOpponentRow[];
  profile: FighterTelemetryProfile;
  matchSummaries?: SingleBattleSummary[];
  /** A4 典型战报与异常样本有限回放索引 */
  anomalies?: MatchAnomalyIndex;
}

export interface RunBalanceExperimentOptions {
  targetId: string;
  pool?: BalancePoolPreset;
  opponentIds?: readonly string[];
  matchesPerOpponent: number;
  seed: string | number;
  maxTurns?: number;
  includeMatchSummaries?: boolean;
  experimentName?: string;
  codeVersion?: string;
  gitDirty?: boolean | null;
  appVersion?: string;
  generatedAt?: string;
  onBattleComplete?: (event: SingleBattleCompleteEvent) => void;
  /** 是否采集 A4 典型战报与异常样本索引（默认 true） */
  collectAnomalies?: boolean;
  /** A4 每类最多保留条数（默认 5） */
  maxAnomaliesPerCategory?: number;
}

export interface ResolveBalancePoolInput {
  targetId: string;
  pool?: BalancePoolPreset;
  opponentIds?: readonly string[];
  fighterMap: Record<string, FighterDefinition>;
  allFighters: readonly FighterDefinition[];
}

export interface ResolvedBalancePool {
  target: FighterDefinition;
  poolId: BalancePoolPreset;
  poolLabel: string;
  opponents: FighterDefinition[];
}

export function resolveBalancePool(input: ResolveBalancePoolInput): ResolvedBalancePool {
  const { targetId, pool, opponentIds, fighterMap, allFighters } = input;
  const trimmedTarget = targetId.trim();
  if (!trimmedTarget) {
    throw new Error('必须指定目标角色 ID（--fighter）');
  }
  const target = fighterMap[trimmedTarget];
  if (!target) {
    throw new Error(`未知的目标角色 ID：${trimmedTarget}`);
  }

  let poolId: BalancePoolPreset;
  let rawIds: string[];

  if (opponentIds && opponentIds.length > 0) {
    poolId = 'custom';
    rawIds = opponentIds.map((id) => id.trim()).filter((id) => id.length > 0);
    if (rawIds.length === 0) {
      throw new Error('自定义对手列表不能为空');
    }
    const seen = new Set<string>();
    const duplicates: string[] = [];
    const unknown: string[] = [];
    for (const id of rawIds) {
      if (seen.has(id)) {
        duplicates.push(id);
      } else {
        seen.add(id);
      }
      if (!fighterMap[id]) {
        unknown.push(id);
      }
    }
    if (unknown.length > 0) {
      throw new Error(`未知的对手角色 ID：${unknown.join(', ')}`);
    }
    if (duplicates.length > 0) {
      throw new Error(`对手列表包含重复 ID：${duplicates.join(', ')}`);
    }
  } else {
    poolId = pool ?? 'kat32';
    if (poolId === 'custom') {
      throw new Error('使用 custom 池时必须提供 --opponents 参数');
    }
    if (poolId === 'kat32') {
      rawIds = [...CANONICAL_KAT_32_IDS];
    } else if (poolId === 'kengan') {
      rawIds = allFighters
        .filter((f) => !NON_CANON_POOL_EXCLUDED_IDS.has(f.id))
        .map((f) => f.id);
    } else if (poolId === 'all') {
      rawIds = allFighters.map((f) => f.id);
    } else {
      throw new Error(`未知的对手池标识：${String(poolId)}（可选：kat32, kengan, all, custom）`);
    }
  }

  const filteredIds = rawIds.filter((id) => id !== target.id);
  if (filteredIds.length === 0) {
    throw new Error(`排除目标角色 ${target.id} 后对手池为空`);
  }

  const opponents = filteredIds.map((id) => {
    const def = fighterMap[id];
    if (!def) {
      throw new Error(`池中存在未注册的角色 ID：${id}`);
    }
    return def;
  });

  return {
    target,
    poolId,
    poolLabel: POOL_LABELS[poolId],
    opponents,
  };
}

export function validatePositiveInt(value: number, label: string): number {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${label}必须为正整数，当前值：${String(value)}`);
  }
  return value;
}

export function buildExperimentResultFromTelemetry(
  telemetry: SingleFighterTelemetryResult,
  resolved: ResolvedBalancePool,
  meta: BalanceExperimentMeta,
  options: {
    includeMatchSummaries: boolean;
    anomalies?: MatchAnomalyIndex;
  },
): BalanceExperimentResult {
  const { target, poolId, poolLabel, opponents } = resolved;
  const oppOrder = new Map<string, number>(opponents.map((o, i) => [o.id, i]));
  const emptySide = buildSideOutcomeStats({ wins: 0, losses: 0, draws: 0, total: 0 });
  const oppRows: BalanceOpponentRow[] = [...telemetry.opponentBreakdown]
    .sort((a, b) => (oppOrder.get(a.opponentId) ?? 0) - (oppOrder.get(b.opponentId) ?? 0))
    .map((row) => ({
      opponentId: row.opponentId,
      name: row.name,
      style: row.style,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      total: row.total,
      winRatePct: computeWinRatePct(row.wins, row.total, 1),
      wilson95: row.wilson95 ?? computeWilsonInterval(row.wins, row.total),
      sideA: row.sideA ?? emptySide,
      sideB: row.sideB ?? emptySide,
      avgTurns: row.avgTurns,
      medianTurns: row.medianTurns ?? null,
    }));

  const totalCounts: RawOutcomeCounts = {
    wins: telemetry.profile.wins,
    losses: telemetry.profile.losses,
    draws: telemetry.profile.draws,
    total: telemetry.profile.matches,
  };

  return {
    schemaVersion: BALANCE_SCHEMA_VERSION,
    meta,
    config: {
      targetId: target.id,
      targetName: target.name,
      poolId,
      poolLabel,
      opponentIds: opponents.map((o) => o.id),
      matchesPerOpponent: telemetry.matchesPerOpponent,
      totalBattles: telemetry.totalBattles,
      maxTurns: telemetry.maxTurns ?? 60,
      initialConditions: {
        battleDamage: false,
        customInit: false,
      },
      seed: telemetry.baseSeed,
      seedType: typeof telemetry.baseSeed === 'number' ? 'number' : 'string',
      seedAlgorithm: telemetry.seedAlgorithm ?? 'single_fighter_v1',
      swapPolicy: telemetry.swapPolicy ?? 'even_A_odd_B',
      includeMatchSummaries: options.includeMatchSummaries,
    },
    summary: {
      total: totalCounts,
      winRatePct: computeWinRatePct(totalCounts.wins, totalCounts.total, 1),
      wilson95: telemetry.wilson95 ?? computeWilsonInterval(totalCounts.wins, totalCounts.total),
      sideA: telemetry.sideA ?? emptySide,
      sideB: telemetry.sideB ?? emptySide,
      sideDiffPp: telemetry.sideDiffPp ?? null,
      turns: telemetry.turnStats ?? { count: 0, mean: null, median: null, min: null, max: null },
      poolWeighting: {
        poolId,
        poolLabel,
        opponentCount: opponents.length,
        matchesPerOpponent: telemetry.matchesPerOpponent,
        totalBattles: telemetry.totalBattles,
        weighting: 'equal_opponent',
        note: `对手池：${poolLabel}（${opponents.length} 名对手，每名对手等权 ${telemetry.matchesPerOpponent} 局，合计 ${telemetry.totalBattles} 局）`,
      },
    },
    opponents: oppRows,
    profile: telemetry.profile,
    ...(options.includeMatchSummaries && telemetry.matchSummaries
      ? { matchSummaries: telemetry.matchSummaries }
      : {}),
    ...(options.anomalies !== undefined ? { anomalies: options.anomalies } : {}),
  };
}

export function runSingleFighterBalanceExperiment(
  options: RunBalanceExperimentOptions,
  fighterMap: Record<string, FighterDefinition>,
  allFighters: readonly FighterDefinition[],
): BalanceExperimentResult {
  const matchesPerOpponent = validatePositiveInt(options.matchesPerOpponent, '每对手场次（--matches）');
  const maxTurns = validatePositiveInt(options.maxTurns ?? 60, '回合上限（--max-turns）');

  if (options.seed === '' || options.seed === null || options.seed === undefined) {
    throw new Error('必须提供非空种子（--seed）');
  }

  const resolved = resolveBalancePool({
    targetId: options.targetId,
    pool: options.pool,
    opponentIds: options.opponentIds,
    fighterMap,
    allFighters,
  });

  const includeMatchSummaries = Boolean(options.includeMatchSummaries);
  const collectAnomalies = options.collectAnomalies ?? true;
  const anomalyCollector = collectAnomalies
    ? new MatchAnomalyCollector({
        maxPerCategory: options.maxAnomaliesPerCategory ?? 5,
        maxTurns,
        codeVersion: options.codeVersion ?? 'unknown',
      })
    : null;

  const runner = createSingleFighterTelemetryRunner(
    resolved.target,
    resolved.opponents,
    matchesPerOpponent,
    options.seed,
    {
      maxTurns,
      recordMatchSummaries: includeMatchSummaries,
      onBattleComplete:
        anomalyCollector || options.onBattleComplete
          ? (ev) => {
              anomalyCollector?.observe(ev);
              options.onBattleComplete?.(ev);
            }
          : undefined,
    },
  );
  runner.step(runner.totalOpponents + 1);
  const telemetry = runner.finalize();

  const meta: BalanceExperimentMeta = {
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    ...(options.experimentName ? { experimentName: options.experimentName } : {}),
    codeVersion: options.codeVersion ?? 'unknown',
    gitDirty: options.gitDirty ?? null,
    appVersion: options.appVersion ?? 'unknown',
  };

  return buildExperimentResultFromTelemetry(telemetry, resolved, meta, {
    includeMatchSummaries,
    anomalies: anomalyCollector ? anomalyCollector.finalize() : undefined,
  });
}

// ============================================================================
// 兼容旧版本结果读取与双版本对比
// ============================================================================

export interface NormalizedBalanceResult {
  schemaVersion: number | null;
  meta: {
    generatedAt: string;
    experimentName: string;
    codeVersion: string;
    gitDirty: boolean | null;
    appVersion: string;
  };
  config: {
    targetId: string;
    targetName: string;
    poolId: string;
    poolLabel: string;
    opponentIds: string[];
    matchesPerOpponent: number;
    totalBattles: number;
    maxTurns: number | null;
    initialConditions: {
      battleDamage: boolean | null;
      customInit: boolean | null;
    };
    seed: string | number | null;
    seedType: string;
    seedAlgorithm: string;
    swapPolicy: string;
  };
  summary: {
    total: RawOutcomeCounts;
    winRatePct: number | null;
    wilson95: WilsonInterval | null;
    sideA: SideOutcomeStats | null;
    sideB: SideOutcomeStats | null;
    turns: TurnDistributionStats | null;
  };
  opponents: BalanceOpponentRow[];
  profile: FighterTelemetryProfile | null;
  matchSummaries: SingleBattleSummary[] | null;
  missingFields: string[];
}

export function normalizeBalanceResult(raw: unknown): NormalizedBalanceResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('结果文件不是有效的 JSON 对象');
  }
  const obj = raw as Record<string, unknown>;
  const missingFields: string[] = [];

  const schemaVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : null;
  if (schemaVersion === null) missingFields.push('schemaVersion');

  const rawMeta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;
  const rawConfig = (obj.config && typeof obj.config === 'object' ? obj.config : {}) as Record<string, unknown>;
  const rawSummary = (obj.summary && typeof obj.summary === 'object' ? obj.summary : {}) as Record<string, unknown>;

  const targetId =
    typeof rawConfig.targetId === 'string'
      ? rawConfig.targetId
      : typeof obj.fighterId === 'string'
        ? obj.fighterId
        : '未知';
  if (targetId === '未知') missingFields.push('config.targetId');

  const rawOpps = Array.isArray(obj.opponents)
    ? (obj.opponents as BalanceOpponentRow[])
    : Array.isArray(obj.opponentBreakdown)
      ? (obj.opponentBreakdown as Array<Record<string, unknown>>).map((row) => ({
          opponentId: String(row.opponentId ?? ''),
          name: String(row.name ?? row.opponentId ?? ''),
          style: (row.style as FighterStyle) ?? 'strike',
          wins: Number(row.wins ?? 0),
          losses: Number(row.losses ?? 0),
          draws: Number(row.draws ?? 0),
          total: Number(row.total ?? 0),
          winRatePct: computeWinRatePct(Number(row.wins ?? 0), Number(row.total ?? 0), 1),
          wilson95: computeWilsonInterval(Number(row.wins ?? 0), Number(row.total ?? 0)),
          sideA: (row.sideA as SideOutcomeStats) ?? buildSideOutcomeStats({ wins: 0, losses: 0, draws: 0, total: 0 }),
          sideB: (row.sideB as SideOutcomeStats) ?? buildSideOutcomeStats({ wins: 0, losses: 0, draws: 0, total: 0 }),
          avgTurns: Number(row.avgTurns ?? 0),
          medianTurns: typeof row.medianTurns === 'number' ? row.medianTurns : null,
        }))
      : [];

  const opponentIds = Array.isArray(rawConfig.opponentIds)
    ? rawConfig.opponentIds.map(String)
    : rawOpps.map((o) => o.opponentId);

  const rawProfile = (obj.profile && typeof obj.profile === 'object' ? obj.profile : null) as FighterTelemetryProfile | null;

  const totalCounts: RawOutcomeCounts =
    rawSummary.total && typeof rawSummary.total === 'object'
      ? (rawSummary.total as RawOutcomeCounts)
      : rawProfile
        ? {
            wins: rawProfile.wins,
            losses: rawProfile.losses,
            draws: rawProfile.draws,
            total: rawProfile.matches,
          }
        : rawOpps.reduce(
            (acc, o) => ({
              wins: acc.wins + o.wins,
              losses: acc.losses + o.losses,
              draws: acc.draws + o.draws,
              total: acc.total + o.total,
            }),
            { wins: 0, losses: 0, draws: 0, total: 0 },
          );

  const seed =
    typeof rawConfig.seed === 'string' || typeof rawConfig.seed === 'number'
      ? rawConfig.seed
      : typeof obj.baseSeed === 'string' || typeof obj.baseSeed === 'number'
        ? obj.baseSeed
        : null;
  if (seed === null) missingFields.push('config.seed');

  const seedType =
    typeof rawConfig.seedType === 'string'
      ? rawConfig.seedType
      : seed !== null
        ? typeof seed
        : '未知';

  const seedAlgorithm =
    typeof rawConfig.seedAlgorithm === 'string'
      ? rawConfig.seedAlgorithm
      : typeof obj.seedAlgorithm === 'string'
        ? obj.seedAlgorithm
        : '未知';
  if (seedAlgorithm === '未知') missingFields.push('config.seedAlgorithm');

  const swapPolicy =
    typeof rawConfig.swapPolicy === 'string'
      ? rawConfig.swapPolicy
      : typeof obj.swapPolicy === 'string'
        ? obj.swapPolicy
        : '未知';
  if (swapPolicy === '未知') missingFields.push('config.swapPolicy');

  const maxTurns =
    typeof rawConfig.maxTurns === 'number'
      ? rawConfig.maxTurns
      : typeof obj.maxTurns === 'number'
        ? obj.maxTurns
        : null;
  if (maxTurns === null) missingFields.push('config.maxTurns');

  const rawInit =
    rawConfig.initialConditions && typeof rawConfig.initialConditions === 'object'
      ? (rawConfig.initialConditions as Record<string, unknown>)
      : null;

  const sideA =
    rawSummary.sideA && typeof rawSummary.sideA === 'object'
      ? (rawSummary.sideA as SideOutcomeStats)
      : null;
  const sideB =
    rawSummary.sideB && typeof rawSummary.sideB === 'object'
      ? (rawSummary.sideB as SideOutcomeStats)
      : null;
  if (!sideA || !sideB) missingFields.push('summary.sideA/sideB');

  const turns =
    rawSummary.turns && typeof rawSummary.turns === 'object'
      ? (rawSummary.turns as TurnDistributionStats)
      : null;

  return {
    schemaVersion,
    meta: {
      generatedAt: typeof rawMeta.generatedAt === 'string' ? rawMeta.generatedAt : '未知',
      experimentName: typeof rawMeta.experimentName === 'string' ? rawMeta.experimentName : '未命名',
      codeVersion: typeof rawMeta.codeVersion === 'string' ? rawMeta.codeVersion : '未知',
      gitDirty: typeof rawMeta.gitDirty === 'boolean' ? rawMeta.gitDirty : null,
      appVersion: typeof rawMeta.appVersion === 'string' ? rawMeta.appVersion : '未知',
    },
    config: {
      targetId,
      targetName:
        typeof rawConfig.targetName === 'string'
          ? rawConfig.targetName
          : rawProfile?.name ?? targetId,
      poolId: typeof rawConfig.poolId === 'string' ? rawConfig.poolId : '未知',
      poolLabel: typeof rawConfig.poolLabel === 'string' ? rawConfig.poolLabel : '未知',
      opponentIds,
      matchesPerOpponent:
        typeof rawConfig.matchesPerOpponent === 'number'
          ? rawConfig.matchesPerOpponent
          : typeof obj.matchesPerOpponent === 'number'
            ? obj.matchesPerOpponent
            : rawOpps[0]?.total ?? 0,
      totalBattles:
        typeof rawConfig.totalBattles === 'number'
          ? rawConfig.totalBattles
          : totalCounts.total,
      maxTurns,
      initialConditions: {
        battleDamage: typeof rawInit?.battleDamage === 'boolean' ? rawInit.battleDamage : null,
        customInit: typeof rawInit?.customInit === 'boolean' ? rawInit.customInit : null,
      },
      seed,
      seedType,
      seedAlgorithm,
      swapPolicy,
    },
    summary: {
      total: totalCounts,
      winRatePct: computeWinRatePct(totalCounts.wins, totalCounts.total, 1),
      wilson95: computeWilsonInterval(totalCounts.wins, totalCounts.total),
      sideA,
      sideB,
      turns,
    },
    opponents: rawOpps,
    profile: rawProfile,
    matchSummaries: Array.isArray(obj.matchSummaries)
      ? (obj.matchSummaries as SingleBattleSummary[])
      : null,
    missingFields,
  };
}

export interface CompareOptions {
  /** 是否在样本不完全一致时显式选取共同样本进行比较 */
  commonOnly?: boolean;
  /** 逐局翻转样例最多展示条数（默认 10） */
  maxFlipExamples?: number;
}

export interface OpponentDiffRow {
  opponentId: string;
  name: string;
  baseline: RawOutcomeCounts & { winRatePct: number | null; avgTurns: number };
  candidate: RawOutcomeCounts & { winRatePct: number | null; avgTurns: number };
  deltaWinRatePp: number | null;
  deltaWins: number;
  deltaLosses: number;
  deltaDraws: number;
  deltaAvgTurns: number;
}

export interface SkillDiffRow {
  skillId: string;
  name: string;
  baselineCasts: number;
  candidateCasts: number;
  deltaCasts: number;
  baselineAvgCasts: number;
  candidateAvgCasts: number;
  deltaAvgCasts: number;
  baselineDamage: number;
  candidateDamage: number;
  deltaDamage: number;
  baselineAvgDmgPerCast: number;
  candidateAvgDmgPerCast: number;
  deltaAvgDmgPerCast: number;
}

export interface MatchFlipSummary {
  pairedMatches: number;
  unchanged: number;
  winToLoss: number;
  lossToWin: number;
  winToDraw: number;
  drawToWin: number;
  lossToDraw: number;
  drawToLoss: number;
  involvingDraw: number;
  examples: Array<{
    opponentId: string;
    opponentName: string;
    matchIndex: number;
    targetSide: 'A' | 'B';
    seed: string;
    baselineOutcome: 'win' | 'loss' | 'draw';
    candidateOutcome: 'win' | 'loss' | 'draw';
    baselineTurns: number;
    candidateTurns: number;
  }>;
}

export interface BalanceComparisonResult {
  compatible: boolean;
  usedCommonSubset: boolean;
  mismatches: string[];
  warnings: string[];
  baselineMeta: NormalizedBalanceResult['meta'];
  candidateMeta: NormalizedBalanceResult['meta'];
  targetId: string;
  targetName: string;
  seed: string | number | null;
  seedAlgorithm: string;
  excludedOpponentsBaseline: string[];
  excludedOpponentsCandidate: string[];
  excludedMatchesBaseline: number;
  excludedMatchesCandidate: number;
  overall?: {
    baseline: SideOutcomeStats;
    candidate: SideOutcomeStats;
    deltaWinRatePp: number | null;
    deltaWins: number;
    deltaLosses: number;
    deltaDraws: number;
    baselineAvgTurns: number | null;
    candidateAvgTurns: number | null;
    deltaAvgTurns: number | null;
    baselineMedianTurns: number | null;
    candidateMedianTurns: number | null;
    deltaMedianTurns: number | null;
  };
  sides?: {
    sideA: {
      baseline: SideOutcomeStats | null;
      candidate: SideOutcomeStats | null;
      deltaWinRatePp: number | null;
    };
    sideB: {
      baseline: SideOutcomeStats | null;
      candidate: SideOutcomeStats | null;
      deltaWinRatePp: number | null;
    };
  };
  opponents: OpponentDiffRow[];
  skills: SkillDiffRow[];
  matchFlips: MatchFlipSummary | null;
}

function aggregateCountsFromOpponents(rows: readonly BalanceOpponentRow[]): {
  total: RawOutcomeCounts;
  sideA: RawOutcomeCounts;
  sideB: RawOutcomeCounts;
  weightedTurnsSum: number;
} {
  const total = { wins: 0, losses: 0, draws: 0, total: 0 };
  const sideA = { wins: 0, losses: 0, draws: 0, total: 0 };
  const sideB = { wins: 0, losses: 0, draws: 0, total: 0 };
  let weightedTurnsSum = 0;

  for (const row of rows) {
    total.wins += row.wins;
    total.losses += row.losses;
    total.draws += row.draws;
    total.total += row.total;
    weightedTurnsSum += row.avgTurns * row.total;

    if (row.sideA) {
      sideA.wins += row.sideA.wins;
      sideA.losses += row.sideA.losses;
      sideA.draws += row.sideA.draws;
      sideA.total += row.sideA.total;
    }
    if (row.sideB) {
      sideB.wins += row.sideB.wins;
      sideB.losses += row.sideB.losses;
      sideB.draws += row.sideB.draws;
      sideB.total += row.sideB.total;
    }
  }
  return { total, sideA, sideB, weightedTurnsSum };
}

export function compareBalanceResults(
  rawBaseline: unknown,
  rawCandidate: unknown,
  options?: CompareOptions,
): BalanceComparisonResult {
  const base = normalizeBalanceResult(rawBaseline);
  const cand = normalizeBalanceResult(rawCandidate);
  const commonOnly = Boolean(options?.commonOnly);
  const maxFlipExamples = options?.maxFlipExamples ?? 10;

  const mismatches: string[] = [];
  const warnings: string[] = [];

  if (base.missingFields.length > 0) {
    warnings.push(`baseline 缺失字段（已按未知处理）：${base.missingFields.join(', ')}`);
  }
  if (cand.missingFields.length > 0) {
    warnings.push(`candidate 缺失字段（已按未知处理）：${cand.missingFields.join(', ')}`);
  }

  let fatalConfigMismatch = false;
  if (base.config.targetId !== cand.config.targetId) {
    mismatches.push(`目标角色不一致：baseline=${base.config.targetId} vs candidate=${cand.config.targetId}`);
    fatalConfigMismatch = true;
  }
  if (base.config.seed !== cand.config.seed || base.config.seedType !== cand.config.seedType) {
    mismatches.push(
      `基础种子或类型不一致：baseline=${String(base.config.seed)}(${base.config.seedType}) vs candidate=${String(cand.config.seed)}(${cand.config.seedType})`,
    );
    fatalConfigMismatch = true;
  }
  if (base.config.seedAlgorithm !== cand.config.seedAlgorithm) {
    mismatches.push(
      `种子算法不一致：baseline=${base.config.seedAlgorithm} vs candidate=${cand.config.seedAlgorithm}`,
    );
    fatalConfigMismatch = true;
  }
  if (base.config.swapPolicy !== cand.config.swapPolicy) {
    mismatches.push(
      `换边策略不一致：baseline=${base.config.swapPolicy} vs candidate=${cand.config.swapPolicy}`,
    );
    fatalConfigMismatch = true;
  }
  if (base.config.maxTurns !== cand.config.maxTurns) {
    mismatches.push(
      `回合上限不一致：baseline=${String(base.config.maxTurns ?? '未知')} vs candidate=${String(cand.config.maxTurns ?? '未知')}`,
    );
    fatalConfigMismatch = true;
  }
  if (
    base.config.initialConditions.battleDamage !== cand.config.initialConditions.battleDamage ||
    base.config.initialConditions.customInit !== cand.config.initialConditions.customInit
  ) {
    mismatches.push('初始条件配置不一致');
    fatalConfigMismatch = true;
  }

  const baseOppMap = new Map(base.opponents.map((o) => [o.opponentId, o]));
  const candOppMap = new Map(cand.opponents.map((o) => [o.opponentId, o]));
  const excludedOpponentsBaseline = base.config.opponentIds.filter((id) => !candOppMap.has(id));
  const excludedOpponentsCandidate = cand.config.opponentIds.filter((id) => !baseOppMap.has(id));
  const commonOppIds = base.config.opponentIds.filter((id) => candOppMap.has(id));

  const opponentsDiffer =
    excludedOpponentsBaseline.length > 0 || excludedOpponentsCandidate.length > 0;
  if (opponentsDiffer) {
    mismatches.push(
      `对手集合不一致：baseline 独有 ${excludedOpponentsBaseline.length} 人（${excludedOpponentsBaseline.slice(0, 5).join(', ')}），candidate 独有 ${excludedOpponentsCandidate.length} 人（${excludedOpponentsCandidate.slice(0, 5).join(', ')}）`,
    );
  }

  const matchesPerOppDiffer = base.config.matchesPerOpponent !== cand.config.matchesPerOpponent;
  if (matchesPerOppDiffer) {
    mismatches.push(
      `每对手场次不一致：baseline=${base.config.matchesPerOpponent} vs candidate=${cand.config.matchesPerOpponent}`,
    );
  }

  const canUseCommonSubset =
    commonOnly &&
    !fatalConfigMismatch &&
    commonOppIds.length > 0 &&
    (!matchesPerOppDiffer || Boolean(base.matchSummaries && cand.matchSummaries));

  if (mismatches.length > 0 && !canUseCommonSubset) {
    if (commonOnly && matchesPerOppDiffer && (!base.matchSummaries || !cand.matchSummaries)) {
      mismatches.push('每对手场次不同且缺少逐局摘要（matchSummaries），无法按共同样本截取比较');
    }
    return {
      compatible: false,
      usedCommonSubset: false,
      mismatches,
      warnings,
      baselineMeta: base.meta,
      candidateMeta: cand.meta,
      targetId: base.config.targetId,
      targetName: base.config.targetName,
      seed: base.config.seed,
      seedAlgorithm: base.config.seedAlgorithm,
      excludedOpponentsBaseline,
      excludedOpponentsCandidate,
      excludedMatchesBaseline: 0,
      excludedMatchesCandidate: 0,
      opponents: [],
      skills: [],
      matchFlips: null,
    };
  }

  const usedCommonSubset = mismatches.length > 0 && canUseCommonSubset;
  let excludedMatchesBaseline = 0;
  let excludedMatchesCandidate = 0;

  let baseCommonOpps: BalanceOpponentRow[] = [];
  let candCommonOpps: BalanceOpponentRow[] = [];
  let matchFlips: MatchFlipSummary | null = null;

  const commonOppSet = new Set(commonOppIds);

  if (usedCommonSubset && matchesPerOppDiffer && base.matchSummaries && cand.matchSummaries) {
    // 按 (opponentId, matchIndex) 取交集
    const baseByKey = new Map<string, SingleBattleSummary>();
    for (const m of base.matchSummaries) {
      if (commonOppSet.has(m.opponentId)) {
        baseByKey.set(`${m.opponentId}#${m.matchIndex}`, m);
      }
    }
    const pairedBase: SingleBattleSummary[] = [];
    const pairedCand: SingleBattleSummary[] = [];
    for (const cm of cand.matchSummaries) {
      if (!commonOppSet.has(cm.opponentId)) continue;
      const bm = baseByKey.get(`${cm.opponentId}#${cm.matchIndex}`);
      if (bm) {
        pairedBase.push(bm);
        pairedCand.push(cm);
      }
    }
    excludedMatchesBaseline = base.matchSummaries.length - pairedBase.length;
    excludedMatchesCandidate = cand.matchSummaries.length - pairedCand.length;

    const rebuildRows = (
      summaries: SingleBattleSummary[],
      refMap: Map<string, BalanceOpponentRow>,
    ): BalanceOpponentRow[] => {
      const grouped = new Map<string, SingleBattleSummary[]>();
      for (const s of summaries) {
        const list = grouped.get(s.opponentId) ?? [];
        list.push(s);
        grouped.set(s.opponentId, list);
      }
      return commonOppIds.map((oppId) => {
        const list = grouped.get(oppId) ?? [];
        const ref = refMap.get(oppId)!;
        const total = { wins: 0, losses: 0, draws: 0, total: 0 };
        const sideA = { wins: 0, losses: 0, draws: 0, total: 0 };
        const sideB = { wins: 0, losses: 0, draws: 0, total: 0 };
        const turns: number[] = [];
        for (const s of list) {
          total.total += 1;
          turns.push(s.turns);
          const side = s.targetSide === 'A' ? sideA : sideB;
          side.total += 1;
          if (s.outcome === 'win') {
            total.wins += 1;
            side.wins += 1;
          } else if (s.outcome === 'loss') {
            total.losses += 1;
            side.losses += 1;
          } else {
            total.draws += 1;
            side.draws += 1;
          }
        }
        const turnDist = computeTurnDistribution(turns);
        return {
          opponentId: oppId,
          name: ref.name,
          style: ref.style,
          wins: total.wins,
          losses: total.losses,
          draws: total.draws,
          total: total.total,
          winRatePct: computeWinRatePct(total.wins, total.total, 1),
          wilson95: computeWilsonInterval(total.wins, total.total),
          sideA: buildSideOutcomeStats(sideA),
          sideB: buildSideOutcomeStats(sideB),
          avgTurns: turnDist.mean ?? 0,
          medianTurns: turnDist.median,
        };
      });
    };

    baseCommonOpps = rebuildRows(pairedBase, baseOppMap);
    candCommonOpps = rebuildRows(pairedCand, candOppMap);
    matchFlips = computeMatchFlips(pairedBase, pairedCand, maxFlipExamples);
  } else {
    baseCommonOpps = commonOppIds.map((id) => baseOppMap.get(id)!);
    candCommonOpps = commonOppIds.map((id) => candOppMap.get(id)!);
    excludedMatchesBaseline = excludedOpponentsBaseline.reduce(
      (sum, id) => sum + (baseOppMap.get(id)?.total ?? 0),
      0,
    );
    excludedMatchesCandidate = excludedOpponentsCandidate.reduce(
      (sum, id) => sum + (candOppMap.get(id)?.total ?? 0),
      0,
    );

    if (base.matchSummaries && cand.matchSummaries) {
      const baseFiltered = base.matchSummaries.filter((m) => commonOppSet.has(m.opponentId));
      const candFiltered = cand.matchSummaries.filter((m) => commonOppSet.has(m.opponentId));
      matchFlips = computeMatchFlips(baseFiltered, candFiltered, maxFlipExamples);
    }
  }

  const baseAgg = aggregateCountsFromOpponents(baseCommonOpps);
  const candAgg = aggregateCountsFromOpponents(candCommonOpps);

  const overallBaseStats = buildSideOutcomeStats(baseAgg.total);
  const overallCandStats = buildSideOutcomeStats(candAgg.total);

  const baseAvgTurns =
    !usedCommonSubset && base.summary.turns?.mean !== null && base.summary.turns?.mean !== undefined
      ? base.summary.turns.mean
      : baseAgg.total.total > 0
        ? roundTo(baseAgg.weightedTurnsSum / baseAgg.total.total, 2)
        : null;
  const candAvgTurns =
    !usedCommonSubset && cand.summary.turns?.mean !== null && cand.summary.turns?.mean !== undefined
      ? cand.summary.turns.mean
      : candAgg.total.total > 0
        ? roundTo(candAgg.weightedTurnsSum / candAgg.total.total, 2)
        : null;

  const baseMedianTurns = !usedCommonSubset ? (base.summary.turns?.median ?? null) : null;
  const candMedianTurns = !usedCommonSubset ? (cand.summary.turns?.median ?? null) : null;

  const sideABase = !usedCommonSubset
    ? base.summary.sideA
    : baseAgg.sideA.total > 0
      ? buildSideOutcomeStats(baseAgg.sideA)
      : null;
  const sideACand = !usedCommonSubset
    ? cand.summary.sideA
    : candAgg.sideA.total > 0
      ? buildSideOutcomeStats(candAgg.sideA)
      : null;
  const sideBBase = !usedCommonSubset
    ? base.summary.sideB
    : baseAgg.sideB.total > 0
      ? buildSideOutcomeStats(baseAgg.sideB)
      : null;
  const sideBCand = !usedCommonSubset
    ? cand.summary.sideB
    : candAgg.sideB.total > 0
      ? buildSideOutcomeStats(candAgg.sideB)
      : null;

  const opponentDiffs: OpponentDiffRow[] = commonOppIds
    .map((oppId, idx) => {
      const b = baseCommonOpps[idx];
      const c = candCommonOpps[idx];
      return {
        opponentId: oppId,
        name: c.name || b.name,
        baseline: {
          wins: b.wins,
          losses: b.losses,
          draws: b.draws,
          total: b.total,
          winRatePct: b.winRatePct,
          avgTurns: b.avgTurns,
        },
        candidate: {
          wins: c.wins,
          losses: c.losses,
          draws: c.draws,
          total: c.total,
          winRatePct: c.winRatePct,
          avgTurns: c.avgTurns,
        },
        deltaWinRatePp: computeWinRateDeltaPp(b.wins, b.total, c.wins, c.total, 2),
        deltaWins: c.wins - b.wins,
        deltaLosses: c.losses - b.losses,
        deltaDraws: c.draws - b.draws,
        deltaAvgTurns: roundTo(c.avgTurns - b.avgTurns, 2),
      };
    })
    .sort((a, b) => Math.abs(b.deltaWinRatePp ?? 0) - Math.abs(a.deltaWinRatePp ?? 0));

  const skillDiffs: SkillDiffRow[] = [];
  if (base.profile?.perSkillStats || cand.profile?.perSkillStats) {
    const baseMap = new Map((base.profile?.perSkillStats ?? []).map((s) => [s.skillId, s]));
    const candMap = new Map((cand.profile?.perSkillStats ?? []).map((s) => [s.skillId, s]));
    const allSkillIds = Array.from(new Set([...baseMap.keys(), ...candMap.keys()]));
    for (const skillId of allSkillIds) {
      const b = baseMap.get(skillId);
      const c = candMap.get(skillId);
      const bCasts = b?.totalCasts ?? 0;
      const cCasts = c?.totalCasts ?? 0;
      const bAvgCasts = b?.avgCastsPerMatch ?? 0;
      const cAvgCasts = c?.avgCastsPerMatch ?? 0;
      const bDmg = b?.totalDamage ?? 0;
      const cDmg = c?.totalDamage ?? 0;
      const bAvgDmg = b?.avgDamagePerCast ?? 0;
      const cAvgDmg = c?.avgDamagePerCast ?? 0;
      skillDiffs.push({
        skillId,
        name: c?.name ?? b?.name ?? skillId,
        baselineCasts: bCasts,
        candidateCasts: cCasts,
        deltaCasts: cCasts - bCasts,
        baselineAvgCasts: bAvgCasts,
        candidateAvgCasts: cAvgCasts,
        deltaAvgCasts: roundTo(cAvgCasts - bAvgCasts, 2),
        baselineDamage: bDmg,
        candidateDamage: cDmg,
        deltaDamage: cDmg - bDmg,
        baselineAvgDmgPerCast: bAvgDmg,
        candidateAvgDmgPerCast: cAvgDmg,
        deltaAvgDmgPerCast: roundTo(cAvgDmg - bAvgDmg, 2),
      });
    }
  }

  return {
    compatible: true,
    usedCommonSubset,
    mismatches,
    warnings,
    baselineMeta: base.meta,
    candidateMeta: cand.meta,
    targetId: base.config.targetId,
    targetName: base.config.targetName,
    seed: base.config.seed,
    seedAlgorithm: base.config.seedAlgorithm,
    excludedOpponentsBaseline,
    excludedOpponentsCandidate,
    excludedMatchesBaseline,
    excludedMatchesCandidate,
    overall: {
      baseline: overallBaseStats,
      candidate: overallCandStats,
      deltaWinRatePp: computeWinRateDeltaPp(
        overallBaseStats.wins,
        overallBaseStats.total,
        overallCandStats.wins,
        overallCandStats.total,
        2,
      ),
      deltaWins: overallCandStats.wins - overallBaseStats.wins,
      deltaLosses: overallCandStats.losses - overallBaseStats.losses,
      deltaDraws: overallCandStats.draws - overallBaseStats.draws,
      baselineAvgTurns: baseAvgTurns,
      candidateAvgTurns: candAvgTurns,
      deltaAvgTurns:
        baseAvgTurns !== null && candAvgTurns !== null
          ? roundTo(candAvgTurns - baseAvgTurns, 2)
          : null,
      baselineMedianTurns: baseMedianTurns,
      candidateMedianTurns: candMedianTurns,
      deltaMedianTurns:
        baseMedianTurns !== null && candMedianTurns !== null
          ? roundTo(candMedianTurns - baseMedianTurns, 1)
          : null,
    },
    sides: {
      sideA: {
        baseline: sideABase,
        candidate: sideACand,
        deltaWinRatePp:
          sideABase && sideACand
            ? computeWinRateDeltaPp(sideABase.wins, sideABase.total, sideACand.wins, sideACand.total, 2)
            : null,
      },
      sideB: {
        baseline: sideBBase,
        candidate: sideBCand,
        deltaWinRatePp:
          sideBBase && sideBCand
            ? computeWinRateDeltaPp(sideBBase.wins, sideBBase.total, sideBCand.wins, sideBCand.total, 2)
            : null,
      },
    },
    opponents: opponentDiffs,
    skills: skillDiffs,
    matchFlips,
  };
}

function computeMatchFlips(
  baseList: readonly SingleBattleSummary[],
  candList: readonly SingleBattleSummary[],
  maxExamples: number,
): MatchFlipSummary {
  const baseByKey = new Map<string, SingleBattleSummary>();
  for (const m of baseList) {
    baseByKey.set(`${m.opponentId}#${m.matchIndex}`, m);
  }

  let pairedMatches = 0;
  let unchanged = 0;
  let winToLoss = 0;
  let lossToWin = 0;
  let winToDraw = 0;
  let drawToWin = 0;
  let lossToDraw = 0;
  let drawToLoss = 0;
  const examples: MatchFlipSummary['examples'] = [];

  for (const cm of candList) {
    const bm = baseByKey.get(`${cm.opponentId}#${cm.matchIndex}`);
    if (!bm) continue;
    pairedMatches += 1;
    if (bm.outcome === cm.outcome) {
      unchanged += 1;
      continue;
    }
    if (bm.outcome === 'win' && cm.outcome === 'loss') winToLoss += 1;
    else if (bm.outcome === 'loss' && cm.outcome === 'win') lossToWin += 1;
    else if (bm.outcome === 'win' && cm.outcome === 'draw') winToDraw += 1;
    else if (bm.outcome === 'draw' && cm.outcome === 'win') drawToWin += 1;
    else if (bm.outcome === 'loss' && cm.outcome === 'draw') lossToDraw += 1;
    else if (bm.outcome === 'draw' && cm.outcome === 'loss') drawToLoss += 1;

    if (examples.length < maxExamples) {
      examples.push({
        opponentId: cm.opponentId,
        opponentName: cm.opponentName,
        matchIndex: cm.matchIndex,
        targetSide: cm.targetSide,
        seed: cm.seed,
        baselineOutcome: bm.outcome,
        candidateOutcome: cm.outcome,
        baselineTurns: bm.turns,
        candidateTurns: cm.turns,
      });
    }
  }

  return {
    pairedMatches,
    unchanged,
    winToLoss,
    lossToWin,
    winToDraw,
    drawToWin,
    lossToDraw,
    drawToLoss,
    involvingDraw: winToDraw + drawToWin + lossToDraw + drawToLoss,
    examples,
  };
}

export function formatComparisonReport(cmp: BalanceComparisonResult): string {
  const lines: string[] = [];
  lines.push(`=== 平衡性对比报告：${cmp.targetName} (${cmp.targetId}) ===`);
  lines.push(
    `Baseline : ${cmp.baselineMeta.experimentName} | code=${cmp.baselineMeta.codeVersion}${cmp.baselineMeta.gitDirty === true ? ' (dirty)' : ''} | time=${cmp.baselineMeta.generatedAt}`,
  );
  lines.push(
    `Candidate: ${cmp.candidateMeta.experimentName} | code=${cmp.candidateMeta.codeVersion}${cmp.candidateMeta.gitDirty === true ? ' (dirty)' : ''} | time=${cmp.candidateMeta.generatedAt}`,
  );
  lines.push(`种子: ${String(cmp.seed ?? '未知')} | 算法: ${cmp.seedAlgorithm}`);

  if (cmp.warnings.length > 0) {
    lines.push('');
    lines.push('提示：');
    for (const w of cmp.warnings) lines.push(`  - ${w}`);
  }

  if (!cmp.compatible) {
    lines.push('');
    lines.push('【样本不一致，已停止直接配对】');
    for (const m of cmp.mismatches) lines.push(`  - ${m}`);
    lines.push('如需仅按共同对手/共同场次比较，请显式传入 --common-only。');
    return lines.join('\n');
  }

  if (cmp.usedCommonSubset) {
    lines.push('');
    lines.push(
      `【共同样本子集比较】剔除 baseline 对手 ${cmp.excludedOpponentsBaseline.length} 人（${cmp.excludedMatchesBaseline} 局），剔除 candidate 对手 ${cmp.excludedOpponentsCandidate.length} 人（${cmp.excludedMatchesCandidate} 局）`,
    );
  }

  if (cmp.overall) {
    const o = cmp.overall;
    lines.push('');
    lines.push('【总体变化】');
    lines.push(
      `  胜率: ${formatPctOrDash(o.baseline.winRatePct)} ${formatWilsonRange(o.baseline.wilson95)} -> ${formatPctOrDash(o.candidate.winRatePct)} ${formatWilsonRange(o.candidate.wilson95)} (${formatDeltaPp(o.deltaWinRatePp)})`,
    );
    lines.push(
      `  战绩: ${o.baseline.wins}胜/${o.baseline.losses}负/${o.baseline.draws}平 (${o.baseline.total}局) -> ${o.candidate.wins}胜/${o.candidate.losses}负/${o.candidate.draws}平 (${o.candidate.total}局)`,
    );
    lines.push(
      `  回合: 均值 ${o.baselineAvgTurns ?? '—'} -> ${o.candidateAvgTurns ?? '—'} (${o.deltaAvgTurns !== null ? (o.deltaAvgTurns > 0 ? `+${o.deltaAvgTurns}` : `${o.deltaAvgTurns}`) : '—'}) | 中位数 ${o.baselineMedianTurns ?? '—'} -> ${o.candidateMedianTurns ?? '—'}`,
    );
  }

  if (cmp.sides) {
    const { sideA, sideB } = cmp.sides;
    lines.push('');
    lines.push('【A/B 站位拆分】');
    lines.push(
      `  A侧: ${formatPctOrDash(sideA.baseline?.winRatePct)} (${sideA.baseline?.total ?? 0}局) -> ${formatPctOrDash(sideA.candidate?.winRatePct)} (${sideA.candidate?.total ?? 0}局) | 差值 ${formatDeltaPp(sideA.deltaWinRatePp)}`,
    );
    lines.push(
      `  B侧: ${formatPctOrDash(sideB.baseline?.winRatePct)} (${sideB.baseline?.total ?? 0}局) -> ${formatPctOrDash(sideB.candidate?.winRatePct)} (${sideB.candidate?.total ?? 0}局) | 差值 ${formatDeltaPp(sideB.deltaWinRatePp)}`,
    );
  }

  if (cmp.matchFlips) {
    const f = cmp.matchFlips;
    lines.push('');
    lines.push(
      `【逐局配对变化】共配对 ${f.pairedMatches} 局：不变 ${f.unchanged} | 胜→负 ${f.winToLoss} | 负→胜 ${f.lossToWin} | 涉平局变化 ${f.involvingDraw}（胜→平 ${f.winToDraw} / 平→胜 ${f.drawToWin} / 负→平 ${f.lossToDraw} / 平→负 ${f.drawToLoss}）`,
    );
    for (const ex of f.examples) {
      lines.push(
        `  - vs ${ex.opponentName}(${ex.opponentId}) #${ex.matchIndex} [${ex.targetSide}侧] ${ex.baselineOutcome}(${ex.baselineTurns}T) -> ${ex.candidateOutcome}(${ex.candidateTurns}T) | seed=${ex.seed}`,
      );
    }
  }

  if (cmp.opponents.length > 0) {
    lines.push('');
    lines.push('【逐对手变化（按胜率差绝对值降序，前 15 名）】');
    for (const row of cmp.opponents.slice(0, 15)) {
      lines.push(
        `  - ${row.name.padEnd(8)} (${row.opponentId}): ${formatPctOrDash(row.baseline.winRatePct)} -> ${formatPctOrDash(row.candidate.winRatePct)} (${formatDeltaPp(row.deltaWinRatePp)}) | ${row.baseline.wins}W/${row.baseline.losses}L/${row.baseline.draws}D -> ${row.candidate.wins}W/${row.candidate.losses}L/${row.candidate.draws}D`,
      );
    }
  }

  if (cmp.skills.length > 0) {
    lines.push('');
    lines.push('【技能表现变化】');
    for (const sk of cmp.skills) {
      const signCasts = sk.deltaCasts > 0 ? `+${sk.deltaCasts}` : `${sk.deltaCasts}`;
      const signDmg = sk.deltaDamage > 0 ? `+${sk.deltaDamage}` : `${sk.deltaDamage}`;
      lines.push(
        `  - ${sk.name} (${sk.skillId}): 施放 ${sk.baselineCasts} -> ${sk.candidateCasts} (${signCasts}) | 伤害 ${sk.baselineDamage} -> ${sk.candidateDamage} (${signDmg}) | 均伤/次 ${sk.baselineAvgDmgPerCast} -> ${sk.candidateAvgDmgPerCast}`,
      );
    }
  }

  return lines.join('\n');
}
