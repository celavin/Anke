import type { DoubleElimMatch, DoubleElimState } from './doubleElim';
import type { TournamentMatch, TournamentSize, TournamentState } from './tournament';
import type { FighterDefinition } from './types';

export interface DrawRevealState {
  instanceId: string;
  totalSlots: number;
  revealedSlotCount: number;
}

export interface TournamentWatchState {
  instanceId: string;
  /** When true, finished matches not yet in revealedMatchIds are masked from the viewer */
  enabled: boolean;
  revealedMatchIds: string[];
}

export interface MaskedTournamentMatch extends TournamentMatch {
  slotAPlaceholder?: string;
  slotBPlaceholder?: string;
  /** True when the underlying match is already finished in engine state, but hidden in watch mode */
  isHiddenFinished?: boolean;
}

export interface MaskedDoubleElimMatch extends DoubleElimMatch {
  slotAPlaceholder?: string;
  slotBPlaceholder?: string;
  isHiddenFinished?: boolean;
}

export interface PreMatchBrief {
  matchId: string;
  fighterA: FighterDefinition;
  fighterB: FighterDefinition;
  entryHpA: number;
  entryMaxHpA: number;
  entryInjuriesA: number;
  entryHpB: number;
  entryMaxHpB: number;
  entryInjuriesB: number;
  pathA: string[];
  pathB: string[];
  /** Strictly factual broadcast notes derived from revealed results & entry state */
  facts: string[];
}

let tourneyInstanceSeq = 0;

export function createTournamentInstanceId(prefix = 'tourney'): string {
  tourneyInstanceSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${tourneyInstanceSeq.toString(36)}`;
}

export function createDrawRevealState(
  totalSlots: number,
  revealAllImmediately = true,
  instanceId = createTournamentInstanceId('draw'),
): DrawRevealState {
  return {
    instanceId,
    totalSlots,
    revealedSlotCount: revealAllImmediately ? totalSlots : 0,
  };
}

export function revealNextDrawSlot(state: DrawRevealState): DrawRevealState {
  if (state.revealedSlotCount >= state.totalSlots) return state;
  return { ...state, revealedSlotCount: state.revealedSlotCount + 1 };
}

export function revealNextDrawZone(state: DrawRevealState, size: TournamentSize): DrawRevealState {
  const zoneSize = size === 32 ? 8 : size === 16 ? 8 : size === 8 ? 4 : 2;
  const nextBoundary = Math.min(
    state.totalSlots,
    (Math.floor(state.revealedSlotCount / zoneSize) + 1) * zoneSize,
  );
  if (nextBoundary <= state.revealedSlotCount) return state;
  return { ...state, revealedSlotCount: nextBoundary };
}

export function revealAllDrawSlots(state: DrawRevealState): DrawRevealState {
  if (state.revealedSlotCount >= state.totalSlots) return state;
  return { ...state, revealedSlotCount: state.totalSlots };
}

export function createTournamentWatchState(
  instanceId = createTournamentInstanceId('watch'),
  enabled = false,
): TournamentWatchState {
  return {
    instanceId,
    enabled,
    revealedMatchIds: [],
  };
}

export function markMatchRevealed(
  watch: TournamentWatchState,
  matchId: string,
): TournamentWatchState {
  if (watch.revealedMatchIds.includes(matchId)) return watch;
  return {
    ...watch,
    revealedMatchIds: [...watch.revealedMatchIds, matchId],
  };
}

export function markMatchesRevealed(
  watch: TournamentWatchState,
  matchIds: readonly string[],
): TournamentWatchState {
  const set = new Set(watch.revealedMatchIds);
  let changed = false;
  for (const id of matchIds) {
    if (!set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  return changed ? { ...watch, revealedMatchIds: Array.from(set) } : watch;
}

export function getSingleElimPrereqMatchIds(match: Pick<TournamentMatch, 'roundIndex' | 'matchIndex'>): [string, string] | null {
  if (match.roundIndex <= 0) return null;
  const prevRound = match.roundIndex; // 1-based previous round number
  const m1 = match.matchIndex * 2 + 1;
  const m2 = match.matchIndex * 2 + 2;
  return [`R${prevRound}-M${m1}`, `R${prevRound}-M${m2}`];
}

export const DOUBLE_ELIM_PREREQS: Record<string, { slotA?: string; slotB?: string }> = {
  'WB-R2-M1': { slotA: 'WB-R1-M1', slotB: 'WB-R1-M2' },
  'WB-R2-M2': { slotA: 'WB-R1-M3', slotB: 'WB-R1-M4' },
  'WB-F-M1': { slotA: 'WB-R2-M1', slotB: 'WB-R2-M2' },
  'LB-R1-M1': { slotA: 'WB-R1-M1', slotB: 'WB-R1-M2' },
  'LB-R1-M2': { slotA: 'WB-R1-M3', slotB: 'WB-R1-M4' },
  'LB-R2-M1': { slotA: 'LB-R1-M1', slotB: 'WB-R2-M2' },
  'LB-R2-M2': { slotA: 'LB-R1-M2', slotB: 'WB-R2-M1' },
  'LB-R3-M1': { slotA: 'LB-R2-M1', slotB: 'LB-R2-M2' },
  'LB-F-M1': { slotA: 'LB-R3-M1', slotB: 'WB-F-M1' },
  'GF-M1': { slotA: 'WB-F-M1', slotB: 'LB-F-M1' },
  'GF-R': { slotA: 'GF-M1', slotB: 'GF-M1' },
};

export function getSingleElimUnrevealedPrereqs(
  bracket: TournamentState,
  matchId: string,
  revealedSet: ReadonlySet<string>,
): string[] {
  const map = new Map<string, TournamentMatch>();
  for (const r of bracket.rounds) {
    for (const m of r) map.set(m.id, m);
  }
  const missing: string[] = [];
  const visited = new Set<string>();
  const dfs = (id: string) => {
    const m = map.get(id);
    if (!m) return;
    const prereqs = getSingleElimPrereqMatchIds(m);
    if (!prereqs) return;
    for (const pid of prereqs) {
      if (visited.has(pid)) continue;
      visited.add(pid);
      dfs(pid);
      if (!revealedSet.has(pid)) {
        missing.push(pid);
      }
    }
  };
  dfs(matchId);
  return missing;
}

export function getDoubleElimUnrevealedPrereqs(
  matchId: string,
  revealedSet: ReadonlySet<string>,
): string[] {
  const missing: string[] = [];
  const visited = new Set<string>();
  const dfs = (id: string) => {
    const p = DOUBLE_ELIM_PREREQS[id];
    if (!p) return;
    for (const pid of [p.slotA, p.slotB]) {
      if (!pid || visited.has(pid)) continue;
      visited.add(pid);
      dfs(pid);
      if (!revealedSet.has(pid)) {
        missing.push(pid);
      }
    }
  };
  dfs(matchId);
  return missing;
}

export function getNextUnrevealedSingleElimMatch(
  bracket: TournamentState,
  revealedSet: ReadonlySet<string>,
): TournamentMatch | null {
  for (const round of bracket.rounds) {
    for (const m of round) {
      if (revealedSet.has(m.id)) continue;
      const prereqs = getSingleElimPrereqMatchIds(m);
      const prereqsOk = !prereqs || (revealedSet.has(prereqs[0]) && revealedSet.has(prereqs[1]));
      if (prereqsOk && (m.status === 'ready' || m.status === 'finished')) {
        return m;
      }
    }
  }
  return null;
}

export function getNextUnrevealedDoubleElimMatch(
  de: DoubleElimState,
  revealedSet: ReadonlySet<string>,
): DoubleElimMatch | null {
  const order: string[] = [
    ...de.wbOrder[0],
    ...de.lbOrder[0],
    ...de.wbOrder[1],
    ...de.lbOrder[1],
    ...de.lbOrder[2],
    ...de.wbOrder[2],
    ...de.lbOrder[3],
    de.gfOrder[0],
    de.gfOrder[1],
  ];
  for (const id of order) {
    const m = de.matches[id];
    if (!m || m.skipped || revealedSet.has(id)) continue;
    const p = DOUBLE_ELIM_PREREQS[id];
    const okA = !p?.slotA || revealedSet.has(p.slotA);
    const okB = !p?.slotB || revealedSet.has(p.slotB);
    if (okA && okB && (m.status === 'ready' || m.status === 'finished')) {
      return m;
    }
  }
  return null;
}

/**
 * Derive a spoiler-safe view of a single-elimination bracket from the same draw & watch visibility state.
 * Never reveals hidden winners, subsequent slots, battle damage carried from unrevealed matches, or champion.
 */
export function maskSingleElimBracket(
  bracket: TournamentState,
  draw: DrawRevealState,
  watch: TournamentWatchState,
): {
  rounds: MaskedTournamentMatch[][];
  championId: string | null;
  visibleFinishedCount: number;
  totalMatchCount: number;
} {
  const revealedSet = new Set(watch.revealedMatchIds);
  const watchOn = watch.enabled;
  let visibleFinishedCount = 0;
  let totalMatchCount = 0;

  const rounds: MaskedTournamentMatch[][] = bracket.rounds.map((round, rIdx) =>
    round.map((m, mIdx) => {
      totalMatchCount += 1;
      const prereqs = getSingleElimPrereqMatchIds(m);

      // Determine slot A/B visibility
      let showA = true;
      let showB = true;
      let slotAPlaceholder: string | undefined;
      let slotBPlaceholder: string | undefined;

      if (rIdx === 0) {
        const idxA = mIdx * 2;
        const idxB = mIdx * 2 + 1;
        if (idxA >= draw.revealedSlotCount) {
          showA = false;
          slotAPlaceholder = `待抽签 #${idxA + 1}`;
        }
        if (idxB >= draw.revealedSlotCount) {
          showB = false;
          slotBPlaceholder = `待抽签 #${idxB + 1}`;
        }
      } else if (watchOn && prereqs) {
        if (!revealedSet.has(prereqs[0])) {
          showA = false;
          slotAPlaceholder = `${prereqs[0]} 胜者`;
        }
        if (!revealedSet.has(prereqs[1])) {
          showB = false;
          slotBPlaceholder = `${prereqs[1]} 胜者`;
        }
      }

      const isMatchResultVisible =
        m.status === 'finished' && (!watchOn || revealedSet.has(m.id)) && showA && showB;

      if (isMatchResultVisible) {
        visibleFinishedCount += 1;
      }

      const isHiddenFinished = m.status === 'finished' && !isMatchResultVisible;
      const visibleFighterA = showA ? m.fighterAId : null;
      const visibleFighterB = showB ? m.fighterBId : null;
      const derivedStatus: TournamentMatch['status'] = isMatchResultVisible
        ? 'finished'
        : visibleFighterA && visibleFighterB
          ? 'ready'
          : 'pending';

      return {
        ...m,
        fighterAId: visibleFighterA,
        fighterBId: visibleFighterB,
        slotAPlaceholder,
        slotBPlaceholder,
        status: derivedStatus,
        isHiddenFinished,
        winnerId: isMatchResultVisible ? m.winnerId : null,
        loserId: isMatchResultVisible ? m.loserId : null,
        turns: isMatchResultVisible ? m.turns : 0,
        winReason: isMatchResultVisible ? m.winReason : '',
        finalHpA: isMatchResultVisible ? m.finalHpA : undefined,
        finalHpB: isMatchResultVisible ? m.finalHpB : undefined,
        startHpA: showA ? m.startHpA : undefined,
        startMaxHpA: showA ? m.startMaxHpA : undefined,
        startInjuriesA: showA ? m.startInjuriesA : undefined,
        startHpB: showB ? m.startHpB : undefined,
        startMaxHpB: showB ? m.startMaxHpB : undefined,
        startInjuriesB: showB ? m.startInjuriesB : undefined,
        winnerRecovery: isMatchResultVisible ? m.winnerRecovery : undefined,
        loserRecovery: isMatchResultVisible ? m.loserRecovery : undefined,
      };
    }),
  );

  const finalRound = rounds[rounds.length - 1];
  const finalMatch = finalRound?.[0];
  const championId =
    finalMatch && finalMatch.status === 'finished' ? finalMatch.winnerId : null;

  return {
    rounds,
    championId,
    visibleFinishedCount,
    totalMatchCount,
  };
}

/**
 * Derive a spoiler-safe view of an 8-fighter double-elimination bracket.
 */
export function maskDoubleElimBracket(
  de: DoubleElimState,
  draw: DrawRevealState,
  watch: TournamentWatchState,
): {
  matches: Record<string, MaskedDoubleElimMatch>;
  championId: string | null;
  runnerUpId: string | null;
  thirdPlaceId: string | null;
  visibleFinishedCount: number;
  totalActiveCount: number;
} {
  const revealedSet = new Set(watch.revealedMatchIds);
  const watchOn = watch.enabled;
  const masked: Record<string, MaskedDoubleElimMatch> = {};
  let visibleFinishedCount = 0;
  let totalActiveCount = 0;

  for (const [id, m] of Object.entries(de.matches)) {
    const prereq = DOUBLE_ELIM_PREREQS[id];
    let showA = true;
    let showB = true;
    let slotAPlaceholder: string | undefined = m.slotAHint;
    let slotBPlaceholder: string | undefined = m.slotBHint;

    if (m.section === 'WB' && m.roundIndex === 0) {
      const idxA = m.matchIndex * 2;
      const idxB = m.matchIndex * 2 + 1;
      if (idxA >= draw.revealedSlotCount) {
        showA = false;
        slotAPlaceholder = `待抽签 #${idxA + 1}`;
      }
      if (idxB >= draw.revealedSlotCount) {
        showB = false;
        slotBPlaceholder = `待抽签 #${idxB + 1}`;
      }
    } else if (watchOn && prereq) {
      if (prereq.slotA && !revealedSet.has(prereq.slotA)) {
        showA = false;
      }
      if (prereq.slotB && !revealedSet.has(prereq.slotB)) {
        showB = false;
      }
    }

    // GF-R skipped status should not leak before GF-M1 is revealed!
    const gf1Revealed = !watchOn || revealedSet.has('GF-M1');
    const visibleSkipped = id === 'GF-R' ? (gf1Revealed ? m.skipped : false) : m.skipped;

    const isMatchResultVisible =
      !visibleSkipped &&
      m.status === 'finished' &&
      (!watchOn || revealedSet.has(id)) &&
      showA &&
      showB;

    if (!visibleSkipped) {
      totalActiveCount += 1;
      if (isMatchResultVisible) visibleFinishedCount += 1;
    }

    const visibleA = showA && !(id === 'GF-R' && !gf1Revealed) ? m.fighterAId : null;
    const visibleB = showB && !(id === 'GF-R' && !gf1Revealed) ? m.fighterBId : null;
    const derivedStatus: DoubleElimMatch['status'] = visibleSkipped
      ? 'finished'
      : isMatchResultVisible
        ? 'finished'
        : visibleA && visibleB
          ? 'ready'
          : 'pending';

    masked[id] = {
      ...m,
      skipped: visibleSkipped,
      fighterAId: visibleA,
      fighterBId: visibleB,
      slotAPlaceholder,
      slotBPlaceholder,
      status: derivedStatus,
      isHiddenFinished: !visibleSkipped && m.status === 'finished' && !isMatchResultVisible,
      winnerId: isMatchResultVisible ? m.winnerId : null,
      loserId: isMatchResultVisible ? m.loserId : null,
      turns: isMatchResultVisible ? m.turns : 0,
      winReason: isMatchResultVisible ? m.winReason : '',
      finalHpA: isMatchResultVisible ? m.finalHpA : undefined,
      finalHpB: isMatchResultVisible ? m.finalHpB : undefined,
      startHpA: showA ? m.startHpA : undefined,
      startMaxHpA: showA ? m.startMaxHpA : undefined,
      startInjuriesA: showA ? m.startInjuriesA : undefined,
      startHpB: showB ? m.startHpB : undefined,
      startMaxHpB: showB ? m.startMaxHpB : undefined,
      startInjuriesB: showB ? m.startInjuriesB : undefined,
      winnerRecovery: isMatchResultVisible ? m.winnerRecovery : undefined,
      loserRecovery: isMatchResultVisible ? m.loserRecovery : undefined,
    };
  }

  const gf1 = masked['GF-M1'];
  const gfr = masked['GF-R'];
  const lbf = masked['LB-F-M1'];

  const gfFinished =
    (gf1?.status === 'finished' && gfr?.skipped) ||
    (gfr?.status === 'finished' && !gfr?.skipped);
  const championId = gfFinished ? de.championId : null;
  const runnerUpId = gfFinished ? de.runnerUpId : null;
  const thirdPlaceId = lbf?.status === 'finished' ? de.thirdPlaceId : null;

  return {
    matches: masked,
    championId,
    runnerUpId,
    thirdPlaceId,
    visibleFinishedCount,
    totalActiveCount,
  };
}

/**
 * Build a strictly factual pre-match comparison card using only revealed tournament history.
 */
export function buildPreMatchBrief(
  match: TournamentMatch,
  revealedMatches: readonly TournamentMatch[],
  fighterMap: Record<string, FighterDefinition>,
  battleDamage: boolean,
): PreMatchBrief | null {
  if (!match.fighterAId || !match.fighterBId) return null;
  const fA = fighterMap[match.fighterAId];
  const fB = fighterMap[match.fighterBId];
  if (!fA || !fB) return null;

  const entryHpA = battleDamage ? (match.startHpA ?? fA.maxHp) : fA.maxHp;
  const entryMaxHpA = battleDamage ? (match.startMaxHpA ?? fA.maxHp) : fA.maxHp;
  const entryInjuriesA = battleDamage ? (match.startInjuriesA ?? 0) : 0;

  const entryHpB = battleDamage ? (match.startHpB ?? fB.maxHp) : fB.maxHp;
  const entryMaxHpB = battleDamage ? (match.startMaxHpB ?? fB.maxHp) : fB.maxHp;
  const entryInjuriesB = battleDamage ? (match.startInjuriesB ?? 0) : 0;

  const getPath = (fid: string): string[] => {
    const steps: string[] = [];
    for (const rm of revealedMatches) {
      if (rm.status !== 'finished') continue;
      if (rm.winnerId === fid && rm.loserId) {
        const opp = fighterMap[rm.loserId]?.name ?? rm.loserId;
        steps.push(`${rm.id} 胜 ${opp} (${rm.turns}T)`);
      } else if (rm.loserId === fid && rm.winnerId) {
        const opp = fighterMap[rm.winnerId]?.name ?? rm.winnerId;
        steps.push(`${rm.id} 负 ${opp} (${rm.turns}T)`);
      }
    }
    return steps;
  };

  const pathA = getPath(fA.id);
  const pathB = getPath(fB.id);

  const priorMeetings = revealedMatches.filter(
    (rm) =>
      rm.status === 'finished' &&
      ((rm.fighterAId === fA.id && rm.fighterBId === fB.id) ||
        (rm.fighterAId === fB.id && rm.fighterBId === fA.id)),
  );

  const facts: string[] = [];
  if (priorMeetings.length === 0) {
    facts.push('本届赛事首次交锋');
  } else {
    const winsA = priorMeetings.filter((m) => m.winnerId === fA.id).length;
    const winsB = priorMeetings.filter((m) => m.winnerId === fB.id).length;
    facts.push(`本届此前交手 ${priorMeetings.length} 次（${fA.name} ${winsA} - ${winsB} ${fB.name}）`);
  }

  if (battleDamage) {
    if (entryHpA < fA.maxHp || entryInjuriesA > 0) {
      facts.push(`${fA.name} 带伤出战（入场 HP ${entryHpA}/${entryMaxHpA}，伤 ${entryInjuriesA}）`);
    }
    if (entryHpB < fB.maxHp || entryInjuriesB > 0) {
      facts.push(`${fB.name} 带伤出战（入场 HP ${entryHpB}/${entryMaxHpB}，伤 ${entryInjuriesB}）`);
    }
  }

  const atkDiff = fA.baseAtk - fB.baseAtk;
  if (Math.abs(atkDiff) >= 15) {
    const higher = atkDiff > 0 ? fA.name : fB.name;
    facts.push(`${higher} 基础 ATK 领先 ${Math.abs(atkDiff)} 点`);
  }

  const deMatch = match as Partial<DoubleElimMatch>;
  if (deMatch.section === 'LB') {
    facts.push('败者组生死战：落败即淘汰');
  } else if (deMatch.id === 'GF-R') {
    facts.push('败者组逆袭触发总决赛重置局：一战定冠军');
  }

  return {
    matchId: match.id,
    fighterA: fA,
    fighterB: fB,
    entryHpA,
    entryMaxHpA,
    entryInjuriesA,
    entryHpB,
    entryMaxHpB,
    entryInjuriesB,
    pathA,
    pathB,
    facts,
  };
}
