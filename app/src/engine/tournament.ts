import { BattleEngine } from './combatEngine';
import type { BattleInitOptions } from './combatEngine';
import { SeededRng } from './rng';
import type { FighterDefinition } from './types';

export type TournamentSize = 4 | 8 | 16 | 32;

export const CANONICAL_KAT_32_IDS: readonly string[] = [
  'adam',
  'wakatsuki',
  'gaolang',
  'murobuchi',
  'akoya',
  'kiozan',
  'meguro',
  'ohma',
  'sekibayashi',
  'chiba',
  'nikaido',
  'inaba',
  'kiryu',
  'bando',
  'nezu',
  'raian',
  'muteba',
  'hatsumi',
  'mikazuchi',
  'mokichi',
  'okubo',
  'kuroki',
  'hanafusa',
  'kaneda',
  'sawada',
  'saw_paing',
  'haruo',
  'cosmo',
  'karo',
  'julius',
  'rihito',
  'kanoh',
];

export interface PostMatchRecoveryInfo {
  injuryCount: number;
  roll?: number;
  critSubRoll?: 1 | 2;
  beforeHp: number;
  afterHp: number;
  beforeMaxHp: number;
  afterMaxHp: number;
  summary: string;
}

export interface TournamentMatch {
  id: string;
  roundIndex: number;
  matchIndex: number;
  fighterAId: string | null;
  fighterBId: string | null;
  seed: string;
  status: 'pending' | 'ready' | 'finished';
  winnerId: string | null;
  loserId: string | null;
  turns: number;
  winReason: string;
  finalHpA?: number;
  finalHpB?: number;
  wasDrawTiebreak?: boolean;
  startHpA?: number;
  startMaxHpA?: number;
  startInjuriesA?: number;
  startHpB?: number;
  startMaxHpB?: number;
  startInjuriesB?: number;
  winnerRecovery?: PostMatchRecoveryInfo;
  loserRecovery?: PostMatchRecoveryInfo;
}

export interface TournamentState {
  size: TournamentSize;
  seed: string;
  roundNames: string[];
  rounds: TournamentMatch[][];
  championId: string | null;
  battleDamage?: boolean;
}

export function getRoundNames(size: TournamentSize): string[] {
  switch (size) {
    case 4:
      return ['半决赛', '决赛'];
    case 8:
      return ['八强赛', '半决赛', '决赛'];
    case 16:
      return ['第一轮 (16强)', '八强赛', '半决赛', '决赛'];
    case 32:
      return ['第一轮 (32强)', '第二轮 (16强)', '八强赛', '半决赛', '决赛'];
  }
}

export function shuffleWithSeed<T>(items: readonly T[], seed: string): T[] {
  const rng = new SeededRng(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng.nextFloat() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const CANONICAL_KAT_32_INDEX = new Map<string, number>(
  CANONICAL_KAT_32_IDS.map((id, idx) => [id, idx]),
);

/**
 * 在随机洗牌前将选手 ID 列表规范化为与输入顺序无关的固定全序：
 * 原著 32 强保持 CANONICAL_KAT_32_IDS 原序（兼容全部历史 kat32 种子），其余角色按 ID 字典序排列。
 */
export function canonicalizeFighterIdsForShuffle(fighterIds: readonly string[]): string[] {
  return [...fighterIds].sort((a, b) => {
    const idxA = CANONICAL_KAT_32_INDEX.get(a);
    const idxB = CANONICAL_KAT_32_INDEX.get(b);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

export function createTournamentBracket(
  fighterIds: readonly string[],
  size: TournamentSize,
  seed: string,
  options: { shuffle?: boolean; battleDamage?: boolean } = {},
): TournamentState {
  if (fighterIds.length !== size) {
    throw new Error(`需要恰好 ${size} 名选手才能创建淘汰赛，当前只有 ${fighterIds.length} 名`);
  }

  const ordered =
    options.shuffle === false
      ? [...fighterIds]
      : shuffleWithSeed(canonicalizeFighterIdsForShuffle(fighterIds), seed);
  const roundNames = getRoundNames(size);
  const rounds: TournamentMatch[][] = [];

  for (let r = 0; r < roundNames.length; r++) {
    const matchCount = size / Math.pow(2, r + 1);
    const roundMatches: TournamentMatch[] = [];
    for (let m = 0; m < matchCount; m++) {
      const fighterAId = r === 0 ? ordered[m * 2] : null;
      const fighterBId = r === 0 ? ordered[m * 2 + 1] : null;
      roundMatches.push({
        id: `R${r + 1}-M${m + 1}`,
        roundIndex: r,
        matchIndex: m,
        fighterAId,
        fighterBId,
        seed: `${seed}-R${r + 1}-M${m + 1}`,
        status: r === 0 ? 'ready' : 'pending',
        winnerId: null,
        loserId: null,
        turns: 0,
        winReason: '',
      });
    }
    rounds.push(roundMatches);
  }

  return {
    size,
    seed,
    roundNames,
    rounds,
    championId: null,
    battleDamage: Boolean(options.battleDamage),
  };
}

export function getMatchInitOptions(match: TournamentMatch): BattleInitOptions | undefined {
  if (
    match.startHpA === undefined &&
    match.startMaxHpA === undefined &&
    match.startHpB === undefined &&
    match.startMaxHpB === undefined
  ) {
    return undefined;
  }
  return {
    initialHpA: match.startHpA,
    initialMaxHpA: match.startMaxHpA,
    initialHpB: match.startHpB,
    initialMaxHpB: match.startMaxHpB,
  };
}

export function resolvePostMatchRecovery(
  beforeHp: number,
  beforeMaxHp: number,
  prevInjuryCount: number,
  recoverySeed: string,
  tookDamage: boolean,
): PostMatchRecoveryInfo {
  const safeBeforeHp = Math.max(1, Math.min(beforeMaxHp, beforeHp));
  if (!tookDamage && safeBeforeHp >= beforeMaxHp) {
    return {
      injuryCount: prevInjuryCount,
      beforeHp,
      afterHp: safeBeforeHp,
      beforeMaxHp,
      afterMaxHp: beforeMaxHp,
      summary: `无伤完胜 → ${safeBeforeHp}/${beforeMaxHp}`,
    };
  }

  const isFreeRecovery = !tookDamage;
  const injuryCount = isFreeRecovery ? prevInjuryCount : prevInjuryCount + 1;
  const tableTier = Math.max(1, injuryCount);
  const rng = new SeededRng(recoverySeed);
  const roll = rng.d(10);
  let critSubRoll: 1 | 2 | undefined;
  let isFull = false;
  let base = 16;
  let bonus = 0;

  if (tableTier === 1) {
    base = 16;
    if (roll === 4) bonus = 3;
    else if (roll === 5) bonus = 6;
    else if (roll === 6) bonus = 8;
    else if (roll >= 7 && roll <= 9) isFull = true;
  } else if (tableTier === 2) {
    base = 14;
    if (roll === 4) bonus = 3;
    else if (roll === 5) bonus = 6;
    else if (roll === 6) bonus = 8;
    else if (roll === 7) bonus = 10;
    else if (roll === 8 || roll === 9) isFull = true;
  } else if (tableTier === 3) {
    base = 12;
    if (roll === 4) bonus = 3;
    else if (roll === 5) bonus = 6;
    else if (roll === 6) bonus = 8;
    else if (roll === 7) bonus = 10;
    else if (roll === 8) bonus = 12;
    else if (roll === 9) isFull = true;
  } else {
    base = 10;
    if (roll === 4) bonus = 2;
    else if (roll === 5) bonus = 3;
    else if (roll === 6) bonus = 5;
    else if (roll === 7) bonus = 7;
    else if (roll === 8) bonus = 10;
    else if (roll === 9) isFull = true;
  }

  if (roll === 10) {
    critSubRoll = rng.d(2) as 1 | 2;
    if (critSubRoll === 1) {
      isFull = true;
    } else {
      bonus = 0;
    }
  }

  const rawTarget = isFull
    ? beforeMaxHp
    : Math.min(beforeMaxHp, Math.max(safeBeforeHp, base + bonus));
  const afterMaxHp = !isFreeRecovery && injuryCount >= 3 ? rawTarget : beforeMaxHp;
  const afterHp = Math.min(afterMaxHp, rawTarget);
  const capMark = afterMaxHp < beforeMaxHp ? '↓' : '';
  const critText = critSubRoll ? `(1d2=${critSubRoll})` : '';

  return {
    injuryCount,
    roll,
    critSubRoll,
    beforeHp,
    afterHp,
    beforeMaxHp,
    afterMaxHp,
    summary: isFreeRecovery
      ? `无伤免费治疗 1d10=${roll}${critText} → ${afterHp}/${afterMaxHp}`
      : `伤${injuryCount} 1d10=${roll}${critText} → ${afterHp}/${afterMaxHp}${capMark}`,
  };
}

export function resolveTournamentMatchSeed(
  fighterA: FighterDefinition,
  fighterB: FighterDefinition,
  baseSeed: string,
  initOptions?: BattleInitOptions,
): string {
  const first = new BattleEngine(fighterA, fighterB, baseSeed, initOptions).runFullBattle(60);
  if (first.winner !== 'draw') {
    return baseSeed;
  }
  for (let ot = 1; ot <= 3; ot++) {
    const otSeed = `${baseSeed}-ot${ot}`;
    const otResult = new BattleEngine(fighterA, fighterB, otSeed, initOptions).runFullBattle(60);
    if (otResult.winner !== 'draw') {
      return otSeed;
    }
  }
  return baseSeed;
}

export function simulateTournamentMatch(
  state: TournamentState,
  roundIndex: number,
  matchIndex: number,
  fighterMap: Record<string, FighterDefinition>,
): TournamentState {
  const target = state.rounds[roundIndex]?.[matchIndex];
  if (!target || target.status !== 'ready' || !target.fighterAId || !target.fighterBId) {
    return state;
  }

  const fA = fighterMap[target.fighterAId];
  const fB = fighterMap[target.fighterBId];
  if (!fA || !fB) {
    return state;
  }

  const initOptions = state.battleDamage ? getMatchInitOptions(target) : undefined;
  let effectiveSeed = target.seed;
  let result = new BattleEngine(fA, fB, effectiveSeed, initOptions).runFullBattle(60);

  for (let ot = 1; ot <= 3 && result.winner === 'draw'; ot++) {
    const otSeed = `${target.seed}-ot${ot}`;
    const otResult = new BattleEngine(fA, fB, otSeed, initOptions).runFullBattle(60);
    if (otResult.winner !== 'draw') {
      effectiveSeed = otSeed;
      result = otResult;
      break;
    }
  }

  const finalHpA = result.fighters.A.hp;
  const finalHpB = result.fighters.B.hp;
  let winnerSide: 'A' | 'B';
  let winReason = result.winReason ?? '';
  let wasDrawTiebreak = false;

  if (result.winner === 'A' || result.winner === 'B') {
    winnerSide = result.winner;
  } else {
    wasDrawTiebreak = true;
    const pctA = finalHpA / Math.max(1, result.fighters.A.maxHp);
    const pctB = finalHpB / Math.max(1, result.fighters.B.maxHp);
    winnerSide = pctA >= pctB ? 'A' : 'B';
    winReason = `加时未分胜负，残血比例判定 ${winnerSide === 'A' ? fA.name : fB.name} 胜出`;
  }

  const winnerId = winnerSide === 'A' ? target.fighterAId : target.fighterBId;
  const loserId = winnerSide === 'A' ? target.fighterBId : target.fighterAId;

  let winnerRecovery: PostMatchRecoveryInfo | undefined;
  if (state.battleDamage && roundIndex + 1 < state.rounds.length) {
    const winnerStartHp =
      winnerSide === 'A' ? (target.startHpA ?? fA.maxHp) : (target.startHpB ?? fB.maxHp);
    const winnerStartMaxHp =
      winnerSide === 'A' ? (target.startMaxHpA ?? fA.maxHp) : (target.startMaxHpB ?? fB.maxHp);
    const winnerPrevInjuries =
      winnerSide === 'A' ? (target.startInjuriesA ?? 0) : (target.startInjuriesB ?? 0);
    const winnerFinalHp = winnerSide === 'A' ? finalHpA : finalHpB;
    const tookDamage = winnerFinalHp < winnerStartHp;
    winnerRecovery = resolvePostMatchRecovery(
      winnerFinalHp,
      winnerStartMaxHp,
      winnerPrevInjuries,
      `${effectiveSeed}-recovery`,
      tookDamage,
    );
  }

  const nextRounds = state.rounds.map((round) => round.map((m) => ({ ...m })));
  nextRounds[roundIndex][matchIndex] = {
    ...target,
    seed: effectiveSeed,
    status: 'finished',
    winnerId,
    loserId,
    turns: result.turn,
    winReason,
    finalHpA,
    finalHpB,
    wasDrawTiebreak,
    winnerRecovery,
  };

  let championId = state.championId;
  if (roundIndex + 1 < nextRounds.length) {
    const nextMatchIndex = Math.floor(matchIndex / 2);
    const nextMatch = nextRounds[roundIndex + 1][nextMatchIndex];
    if (matchIndex % 2 === 0) {
      nextMatch.fighterAId = winnerId;
      if (winnerRecovery) {
        nextMatch.startHpA = winnerRecovery.afterHp;
        nextMatch.startMaxHpA = winnerRecovery.afterMaxHp;
        nextMatch.startInjuriesA = winnerRecovery.injuryCount;
      }
    } else {
      nextMatch.fighterBId = winnerId;
      if (winnerRecovery) {
        nextMatch.startHpB = winnerRecovery.afterHp;
        nextMatch.startMaxHpB = winnerRecovery.afterMaxHp;
        nextMatch.startInjuriesB = winnerRecovery.injuryCount;
      }
    }
    if (nextMatch.fighterAId && nextMatch.fighterBId) {
      nextMatch.status = 'ready';
    }
  } else {
    championId = winnerId;
  }

  return {
    ...state,
    rounds: nextRounds,
    championId,
  };
}

export function getCurrentActiveRoundIndex(state: TournamentState): number {
  return state.rounds.findIndex((round) => round.some((m) => m.status === 'ready'));
}

export function simulateTournamentRound(
  state: TournamentState,
  roundIndex: number,
  fighterMap: Record<string, FighterDefinition>,
): TournamentState {
  const round = state.rounds[roundIndex];
  if (!round) return state;
  let next = state;
  for (let m = 0; m < round.length; m++) {
    if (next.rounds[roundIndex][m].status === 'ready') {
      next = simulateTournamentMatch(next, roundIndex, m, fighterMap);
    }
  }
  return next;
}

export function simulateTournamentAll(
  state: TournamentState,
  fighterMap: Record<string, FighterDefinition>,
): TournamentState {
  let next = state;
  for (let r = 0; r < next.rounds.length; r++) {
    next = simulateTournamentRound(next, r, fighterMap);
  }
  return next;
}
