import { summarizeBattle } from './analytics';
import type { BattleHighlight } from './analytics';
import { BattleEngine } from './combatEngine';
import { exportBattleReport } from './reportExport';
import type { ReportFormat } from './reportExport';
import {
  CANONICAL_KAT_32_IDS,
  canonicalizeFighterIdsForShuffle,
  createTournamentBracket,
  getMatchInitOptions,
  shuffleWithSeed,
  simulateTournamentAll,
  simulateTournamentMatch,
  simulateTournamentRound,
} from './tournament';
import type { TournamentMatch, TournamentSize, TournamentState } from './tournament';
import type { FighterDefinition } from './types';
import {
  NON_CANON_POOL_EXCLUDED_IDS,
  getPresetPoolIds,
} from '../fighters/metadata';

export { NON_CANON_POOL_EXCLUDED_IDS };
export type TournamentPreset = 'kat32' | 'kengan';
export type MatchDetailLevel = 'summary' | 'turns' | 'full';

export interface StatelessBracketParams {
  preset?: TournamentPreset;
  size?: TournamentSize;
  seed: string;
  shuffle?: boolean;
  battleDamage?: boolean;
  exclude?: string[];
  include?: string[];
}

export interface CompactMatchSummary {
  id: string;
  a: string;
  b: string;
  half: '左' | '右' | '决赛';
  quarter?: 'A' | 'B' | 'C' | 'D';
  next?: string;
  startHp?: string;
  status?: 'pending' | 'ready' | 'finished';
  w?: string;
  hp?: string;
  t?: number;
  reason?: string;
  tiebreak?: boolean;
  rec?: string;
}

export interface CompactRoundSummary {
  r: number;
  name: string;
  matches: CompactMatchSummary[];
}

function parseOptionalInteger(
  value: number | undefined,
  label: string,
  options: { min?: number } = {},
): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`${label}必须为有限整数，当前值：${String(value)}`);
  }
  if (options.min !== undefined && value < options.min) {
    throw new Error(`${label}不能小于 ${options.min}，当前值：${value}`);
  }
  return value;
}

function normalizeFighterToken(token: string): string {
  return token.trim().toLowerCase().replace(/\s+/g, '');
}

function resolveFighterIdByToken(
  token: string,
  allFighters: readonly FighterDefinition[],
): string {
  const norm = normalizeFighterToken(token);
  const found = allFighters.find(
    (f) =>
      f.id.toLowerCase() === norm ||
      normalizeFighterToken(f.name) === norm,
  );
  if (!found) {
    throw new Error(`未找到角色：${token}`);
  }
  return found.id;
}

export function resolvePresetPoolIds(
  preset: TournamentPreset,
  allFighters: readonly FighterDefinition[],
  options?: { exclude?: string[]; include?: string[] },
): string[] {
  const orderedIds = allFighters.map((f) => f.id);
  const baseIds =
    preset === 'kat32'
      ? [...CANONICAL_KAT_32_IDS]
      : getPresetPoolIds('kengan', orderedIds);

  const excludeSet = new Set(
    (options?.exclude ?? [])
      .filter((t) => t.trim().length > 0)
      .map((t) => resolveFighterIdByToken(t, allFighters)),
  );
  const result = baseIds.filter((id) => !excludeSet.has(id));
  const existingSet = new Set(result);

  for (const raw of options?.include ?? []) {
    if (!raw.trim()) continue;
    const id = resolveFighterIdByToken(raw, allFighters);
    if (!existingSet.has(id)) {
      result.push(id);
      existingSet.add(id);
    }
  }

  return result;
}

export function listPresetFighters(
  preset: TournamentPreset,
  allFighters: readonly FighterDefinition[],
  fighterMap: Record<string, FighterDefinition>,
  options?: { exclude?: string[]; include?: string[] },
) {
  const ids = resolvePresetPoolIds(preset, allFighters, options);
  return {
    preset,
    count: ids.length,
    fighters: ids
      .map((id) => fighterMap[id])
      .filter(Boolean)
      .map((f) => ({
        id: f.id,
        name: f.name,
        style: f.style,
        atk: f.baseAtk,
        hp: f.maxHp,
      })),
  };
}

function buildInitialBracket(
  params: StatelessBracketParams,
  allFighters: readonly FighterDefinition[],
): { bracket: TournamentState; preset: TournamentPreset; poolSize: number; size: TournamentSize } {
  const preset: TournamentPreset = params.preset ?? 'kat32';
  const size: TournamentSize = params.size ?? 32;
  const seed = params.seed || 'tourney2026';
  const poolIds = resolvePresetPoolIds(preset, allFighters, {
    exclude: params.exclude,
    include: params.include,
  });

  if (poolIds.length < size) {
    throw new Error(`调整后的名单池仅有 ${poolIds.length} 人，不足 ${size} 人赛制`);
  }

  let selectedIds: string[];
  let shouldShuffleBracket = params.shuffle !== false;
  if (poolIds.length > size) {
    selectedIds = shuffleWithSeed(
      canonicalizeFighterIdsForShuffle(poolIds),
      `${seed}-pool`,
    ).slice(0, size);
    shouldShuffleBracket = false; // already deterministically shuffled by seed-pool
  } else {
    selectedIds = poolIds;
  }

  const bracket = createTournamentBracket(selectedIds, size, seed, {
    shuffle: shouldShuffleBracket,
    battleDamage: Boolean(params.battleDamage),
  });
  return { bracket, preset, poolSize: poolIds.length, size };
}

function nameOf(id: string | null, fighterMap: Record<string, FighterDefinition>): string {
  if (!id) return '待定';
  return fighterMap[id]?.name ?? id;
}

function getMatchTopology(
  roundIndex: number,
  matchIndex: number,
  roundMatchCount: number,
  totalRounds: number,
): { half: '左' | '右' | '决赛'; quarter?: 'A' | 'B' | 'C' | 'D'; next?: string } {
  if (roundIndex >= totalRounds - 1) {
    return { half: '决赛' };
  }
  const half: '左' | '右' = matchIndex < roundMatchCount / 2 ? '左' : '右';
  const next = `R${roundIndex + 2}-M${Math.floor(matchIndex / 2) + 1}`;
  if (roundMatchCount >= 4) {
    const quarters = ['A', 'B', 'C', 'D'] as const;
    const quarter = quarters[Math.floor((matchIndex * 4) / roundMatchCount)];
    return { half, quarter, next };
  }
  return { half, next };
}

function formatStartHpPair(
  m: TournamentMatch,
  fighterMap: Record<string, FighterDefinition>,
): string | undefined {
  if (!m.fighterAId && !m.fighterBId) return undefined;
  const fA = m.fighterAId ? fighterMap[m.fighterAId] : undefined;
  const fB = m.fighterBId ? fighterMap[m.fighterBId] : undefined;
  const fmt = (hp: number | undefined, max: number | undefined, baseMax: number | undefined) => {
    if (baseMax === undefined) return '?';
    const curHp = hp ?? baseMax;
    const curMax = max ?? baseMax;
    return curHp === curMax && curMax === baseMax ? `${curHp}` : `${curHp}/${curMax}`;
  };
  return `${fmt(m.startHpA, m.startMaxHpA, fA?.maxHp)}:${fmt(m.startHpB, m.startMaxHpB, fB?.maxHp)}`;
}

function toCompactMatch(
  m: TournamentMatch,
  roundMatchCount: number,
  totalRounds: number,
  battleDamage: boolean,
  fighterMap: Record<string, FighterDefinition>,
): CompactMatchSummary {
  const topo = getMatchTopology(m.roundIndex, m.matchIndex, roundMatchCount, totalRounds);
  const base: CompactMatchSummary = {
    id: m.id,
    a: nameOf(m.fighterAId, fighterMap),
    b: nameOf(m.fighterBId, fighterMap),
    ...topo,
  };
  if (battleDamage) {
    const startHp = formatStartHpPair(m, fighterMap);
    if (startHp) base.startHp = startHp;
  }
  if (m.status !== 'finished') {
    base.status = m.status;
    return base;
  }
  base.w = nameOf(m.winnerId, fighterMap);
  base.hp = `${m.finalHpA ?? 0}:${m.finalHpB ?? 0}`;
  base.t = m.turns;
  base.reason = m.winReason;
  if (m.wasDrawTiebreak) {
    base.tiebreak = true;
  }
  if (battleDamage && m.winnerRecovery) {
    base.rec = m.winnerRecovery.summary;
  }
  return base;
}

export function drawTournamentStateless(
  params: StatelessBracketParams,
  allFighters: readonly FighterDefinition[],
  fighterMap: Record<string, FighterDefinition>,
) {
  const { bracket, preset, poolSize, size } = buildInitialBracket(params, allFighters);
  const totalRounds = bracket.rounds.length;
  const r1Count = bracket.rounds[0].length;
  const battleDamage = Boolean(bracket.battleDamage);
  return {
    preset,
    poolSize,
    size,
    seed: bracket.seed,
    ...(battleDamage ? { battleDamage: true } : {}),
    totalRounds,
    r1: bracket.rounds[0].map((m) => ({
      id: m.id,
      a: nameOf(m.fighterAId, fighterMap),
      b: nameOf(m.fighterBId, fighterMap),
      ...getMatchTopology(m.roundIndex, m.matchIndex, r1Count, totalRounds),
      ...(battleDamage ? { startHp: formatStartHpPair(m, fighterMap) } : {}),
    })),
  };
}

export function simulateTournamentStateless(
  params: StatelessBracketParams & {
    upToRound?: number;
    round?: number;
  },
  allFighters: readonly FighterDefinition[],
  fighterMap: Record<string, FighterDefinition>,
) {
  const { bracket: init, preset, poolSize, size } = buildInitialBracket(params, allFighters);
  const totalRounds = init.rounds.length;
  const requestedUpToRound = parseOptionalInteger(params.upToRound, 'upToRound');
  const requestedRound = parseOptionalInteger(params.round, 'round', { min: 1 });
  const targetUpTo =
    requestedUpToRound !== undefined
      ? Math.max(0, Math.min(totalRounds, requestedUpToRound))
      : totalRounds;

  let state = init;
  if (targetUpTo >= totalRounds) {
    state = simulateTournamentAll(state, fighterMap);
  } else {
    for (let r = 0; r < targetUpTo; r++) {
      state = simulateTournamentRound(state, r, fighterMap);
    }
  }

  const battleDamage = Boolean(state.battleDamage);
  const allRounds: CompactRoundSummary[] = state.rounds.map((matches, idx) => ({
    r: idx + 1,
    name: state.roundNames[idx],
    matches: matches.map((m) => toCompactMatch(m, matches.length, totalRounds, battleDamage, fighterMap)),
  }));

  // Only include rounds that are finished or currently ready (unless specific round requested)
  const visibleRounds =
    requestedRound !== undefined
      ? allRounds.filter((r) => r.r === requestedRound)
      : allRounds.filter((r) => r.matches.some((m) => m.status !== 'pending'));

  return {
    preset,
    poolSize,
    size,
    seed: state.seed,
    ...(battleDamage ? { battleDamage: true } : {}),
    completedRounds: targetUpTo,
    totalRounds,
    champion: state.championId ? nameOf(state.championId, fighterMap) : null,
    rounds: visibleRounds,
  };
}

function parseMatchId(matchId: string): { roundIndex: number; matchIndex: number } | null {
  const m = matchId.trim().toUpperCase().match(/^R(\d+)-M(\d+)$/);
  if (!m) return null;
  const roundIndex = Number(m[1]) - 1;
  const matchIndex = Number(m[2]) - 1;
  if (roundIndex < 0 || matchIndex < 0) return null;
  return { roundIndex, matchIndex };
}

const SURVIVAL_HIGHLIGHT_RE =
  /维持在 \d+ 点|锁 ?\d+ ?(血|HP)|锁定 \d+ HP|HP 归零前|HP 归零后不倒|免死|复活|续命|挣脱组技瞬间反刺/;

function scoreHighlight(h: BattleHighlight): number {
  if (h.kind === 'ko') return 100;
  if (SURVIVAL_HIGHLIGHT_RE.test(h.text)) return 90;
  const dmgMatch = h.text.match(/造成[^点]*?(\d+)\s*点伤害/);
  if (dmgMatch) {
    const dmg = Number(dmgMatch[1]);
    if (dmg >= 7) return 75 + Math.min(dmg, 15);
  }
  if (h.kind === 'limb_break') return 70;
  if (h.kind === 'crit' || h.kind === 'fumble') return 60;
  return 50;
}

function selectCompactHighlights(highlights: BattleHighlight[], maxCount = 6): string[] {
  if (highlights.length <= maxCount) {
    return highlights.map((h) => `T${h.turn} ${h.text}`);
  }
  const ranked = highlights
    .map((h, idx) => ({ h, idx, score: scoreHighlight(h) }))
    .sort((a, b) => b.score - a.score || b.idx - a.idx)
    .slice(0, maxCount)
    .sort((a, b) => a.idx - b.idx);
  return ranked.map(({ h }) => `T${h.turn} ${h.text}`);
}

export function getTournamentMatchDetailStateless(
  params: StatelessBracketParams & {
    matchId: string;
    detail?: MatchDetailLevel;
    format?: ReportFormat;
  },
  allFighters: readonly FighterDefinition[],
  fighterMap: Record<string, FighterDefinition>,
) {
  const parsed = parseMatchId(params.matchId);
  if (!parsed) {
    throw new Error(`无效的场次 ID：${params.matchId}（示例：R1-M1、R3-M2）`);
  }

  const { bracket: init, preset, size } = buildInitialBracket(params, allFighters);
  const { roundIndex, matchIndex } = parsed;
  if (!init.rounds[roundIndex]?.[matchIndex]) {
    throw new Error(`场次 ${params.matchId} 超出 ${size} 人赛制范围`);
  }

  // Simulate prerequisite rounds + the target match
  let state = init;
  for (let r = 0; r < roundIndex; r++) {
    state = simulateTournamentRound(state, r, fighterMap);
  }
  state = simulateTournamentMatch(state, roundIndex, matchIndex, fighterMap);

  const match = state.rounds[roundIndex][matchIndex];
  const fA = match.fighterAId ? fighterMap[match.fighterAId] : undefined;
  const fB = match.fighterBId ? fighterMap[match.fighterBId] : undefined;
  if (!fA || !fB) {
    throw new Error(`场次 ${params.matchId} 选手信息缺失`);
  }

  const initOptions = state.battleDamage ? getMatchInitOptions(match) : undefined;
  const battleState = new BattleEngine(fA, fB, match.seed, initOptions).runFullBattle(60);
  const detail: MatchDetailLevel = params.detail ?? 'summary';
  const battleDamage = Boolean(state.battleDamage);

  if (detail === 'full') {
    const format: ReportFormat = params.format ?? 'anke';
    const report = exportBattleReport(battleState, match.seed, format);
    return {
      preset,
      size,
      seed: state.seed,
      ...(battleDamage ? { battleDamage: true } : {}),
      matchId: match.id,
      roundName: state.roundNames[roundIndex],
      a: fA.name,
      b: fB.name,
      effectiveSeed: match.seed,
      tiebreak: Boolean(match.wasDrawTiebreak),
      ...(battleDamage && match.winnerRecovery ? { rec: match.winnerRecovery.summary } : {}),
      format,
      report: format === 'json' ? JSON.parse(report) : report,
    };
  }

  const recap = summarizeBattle(battleState);
  const formatFinalHp = (finalHp: number, curMax: number, baseMax: number) =>
    battleDamage && curMax < baseMax ? `${finalHp}/${curMax}(原${baseMax})` : `${finalHp}/${curMax}`;
  const summary = {
    preset,
    size,
    seed: state.seed,
    ...(battleDamage ? { battleDamage: true } : {}),
    matchId: match.id,
    roundName: state.roundNames[roundIndex],
    effectiveSeed: match.seed,
    ...(battleDamage ? { startHp: formatStartHpPair(match, fighterMap) } : {}),
    winner: nameOf(match.winnerId, fighterMap),
    turns: match.turns,
    reason: match.winReason,
    tiebreak: Boolean(match.wasDrawTiebreak),
    ...(battleDamage && match.winnerRecovery ? { rec: match.winnerRecovery.summary } : {}),
    sideA: {
      name: recap.sideA.name,
      hp: formatFinalHp(recap.sideA.finalHp, recap.sideA.maxHp, fA.maxHp),
      dmg: recap.sideA.stats.totalDamageDealt,
      clash: `${recap.sideA.stats.clashWins}/${recap.sideA.stats.clashTotal}(${recap.sideA.clashWinRate}%)`,
      mvp: recap.sideA.mvpMove ? `${recap.sideA.mvpMove.label}(${recap.sideA.mvpMove.damage})` : '-',
    },
    sideB: {
      name: recap.sideB.name,
      hp: formatFinalHp(recap.sideB.finalHp, recap.sideB.maxHp, fB.maxHp),
      dmg: recap.sideB.stats.totalDamageDealt,
      clash: `${recap.sideB.stats.clashWins}/${recap.sideB.stats.clashTotal}(${recap.sideB.clashWinRate}%)`,
      mvp: recap.sideB.mvpMove ? `${recap.sideB.mvpMove.label}(${recap.sideB.mvpMove.damage})` : '-',
    },
    highlights: selectCompactHighlights(recap.highlights, 6),
  };

  if (detail === 'summary') {
    return summary;
  }

  // detail === 'turns': concise 1-entry-per-turn digest
  const turns = battleState.history.map((snap) => {
    const keyEvents = snap.events
      .filter(
        (e) =>
          e.kind === 'skill' ||
          e.kind === 'damage' ||
          e.kind === 'grapple' ||
          e.kind === 'limb_break' ||
          e.kind === 'ko' ||
          e.kind === 'crit' ||
          e.kind === 'status' ||
          (e.kind === 'fumble' && Boolean(e.tableDisplay)),
      )
      .map((e) => e.text);
    const clashWinner =
      snap.lastClash && snap.lastClash.winner !== 'draw'
        ? snap.lastClash.winner === 'A'
          ? fA.name
          : fB.name
        : snap.lastClash
          ? '平'
          : undefined;
    return {
      t: snap.turn,
      hp: `${snap.hpA}:${snap.hpB}`,
      clash: clashWinner,
      events: keyEvents,
    };
  });

  return {
    ...summary,
    turns,
  };
}
