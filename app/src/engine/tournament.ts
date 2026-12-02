import { BattleEngine } from './combatEngine';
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
}

export interface TournamentState {
  size: TournamentSize;
  seed: string;
  roundNames: string[];
  rounds: TournamentMatch[][];
  championId: string | null;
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

export function createTournamentBracket(
  fighterIds: readonly string[],
  size: TournamentSize,
  seed: string,
  options: { shuffle?: boolean } = {},
): TournamentState {
  if (fighterIds.length !== size) {
    throw new Error(`需要恰好 ${size} 名选手才能创建淘汰赛，当前只有 ${fighterIds.length} 名`);
  }

  const ordered = options.shuffle === false ? [...fighterIds] : shuffleWithSeed(fighterIds, seed);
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
  };
}

export function resolveTournamentMatchSeed(
  fighterA: FighterDefinition,
  fighterB: FighterDefinition,
  baseSeed: string,
): string {
  const first = new BattleEngine(fighterA, fighterB, baseSeed).runFullBattle(60);
  if (first.winner !== 'draw') {
    return baseSeed;
  }
  for (let ot = 1; ot <= 3; ot++) {
    const otSeed = `${baseSeed}-ot${ot}`;
    const otResult = new BattleEngine(fighterA, fighterB, otSeed).runFullBattle(60);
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

  let effectiveSeed = target.seed;
  let result = new BattleEngine(fA, fB, effectiveSeed).runFullBattle(60);

  for (let ot = 1; ot <= 3 && result.winner === 'draw'; ot++) {
    const otSeed = `${target.seed}-ot${ot}`;
    const otResult = new BattleEngine(fA, fB, otSeed).runFullBattle(60);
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
  };

  let championId = state.championId;
  if (roundIndex + 1 < nextRounds.length) {
    const nextMatchIndex = Math.floor(matchIndex / 2);
    const nextMatch = nextRounds[roundIndex + 1][nextMatchIndex];
    if (matchIndex % 2 === 0) {
      nextMatch.fighterAId = winnerId;
    } else {
      nextMatch.fighterBId = winnerId;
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
