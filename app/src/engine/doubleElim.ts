import { BattleEngine } from './combatEngine';
import {
  canonicalizeFighterIdsForShuffle,
  getMatchInitOptions,
  resolvePostMatchRecovery,
  shuffleWithSeed,
} from './tournament';
import type { PostMatchRecoveryInfo, TournamentMatch } from './tournament';
import type { FighterDefinition } from './types';

export type DoubleElimSection = 'WB' | 'LB' | 'GF';

export interface DoubleElimMatch extends TournamentMatch {
  section: DoubleElimSection;
  stageLabel: string;
  slotAHint?: string;
  slotBHint?: string;
  skipped?: boolean;
}

export interface DoubleElimState {
  size: 8;
  seed: string;
  matches: Record<string, DoubleElimMatch>;
  wbOrder: [string[], string[], string[]];
  lbOrder: [string[], string[], string[], string[]];
  gfOrder: [string, string];
  championId: string | null;
  runnerUpId: string | null;
  thirdPlaceId: string | null;
  battleDamage?: boolean;
}

interface RouteTarget {
  matchId: string;
  slot: 'A' | 'B';
}

const ROUTES: Record<string, { win?: RouteTarget; lose?: RouteTarget }> = {
  'WB-R1-M1': { win: { matchId: 'WB-R2-M1', slot: 'A' }, lose: { matchId: 'LB-R1-M1', slot: 'A' } },
  'WB-R1-M2': { win: { matchId: 'WB-R2-M1', slot: 'B' }, lose: { matchId: 'LB-R1-M1', slot: 'B' } },
  'WB-R1-M3': { win: { matchId: 'WB-R2-M2', slot: 'A' }, lose: { matchId: 'LB-R1-M2', slot: 'A' } },
  'WB-R1-M4': { win: { matchId: 'WB-R2-M2', slot: 'B' }, lose: { matchId: 'LB-R1-M2', slot: 'B' } },
  'WB-R2-M1': { win: { matchId: 'WB-F-M1', slot: 'A' }, lose: { matchId: 'LB-R2-M2', slot: 'B' } },
  'WB-R2-M2': { win: { matchId: 'WB-F-M1', slot: 'B' }, lose: { matchId: 'LB-R2-M1', slot: 'B' } },
  'WB-F-M1': { win: { matchId: 'GF-M1', slot: 'A' }, lose: { matchId: 'LB-F-M1', slot: 'B' } },
  'LB-R1-M1': { win: { matchId: 'LB-R2-M1', slot: 'A' } },
  'LB-R1-M2': { win: { matchId: 'LB-R2-M2', slot: 'A' } },
  'LB-R2-M1': { win: { matchId: 'LB-R3-M1', slot: 'A' } },
  'LB-R2-M2': { win: { matchId: 'LB-R3-M1', slot: 'B' } },
  'LB-R3-M1': { win: { matchId: 'LB-F-M1', slot: 'A' } },
  'LB-F-M1': { win: { matchId: 'GF-M1', slot: 'B' } },
};

function makeMatch(
  id: string,
  section: DoubleElimSection,
  roundIndex: number,
  matchIndex: number,
  stageLabel: string,
  seed: string,
  fighterAId: string | null = null,
  fighterBId: string | null = null,
  slotAHint?: string,
  slotBHint?: string,
): DoubleElimMatch {
  return {
    id,
    section,
    roundIndex,
    matchIndex,
    stageLabel,
    fighterAId,
    fighterBId,
    slotAHint,
    slotBHint,
    seed: `${seed}-${id}`,
    status: fighterAId && fighterBId ? 'ready' : 'pending',
    winnerId: null,
    loserId: null,
    turns: 0,
    winReason: '',
  };
}

export function createDoubleElim8(
  fighterIds: readonly string[],
  seed: string,
  options: { shuffle?: boolean; battleDamage?: boolean } = {},
): DoubleElimState {
  if (fighterIds.length !== 8) {
    throw new Error(`8 人双败赛制需要恰好 8 名选手，当前只有 ${fighterIds.length} 名`);
  }
  const ordered =
    options.shuffle === false
      ? [...fighterIds]
      : shuffleWithSeed(canonicalizeFighterIdsForShuffle(fighterIds), seed);

  const list: DoubleElimMatch[] = [
    // Winners Bracket
    makeMatch('WB-R1-M1', 'WB', 0, 0, '胜者组首轮', seed, ordered[0], ordered[1]),
    makeMatch('WB-R1-M2', 'WB', 0, 1, '胜者组首轮', seed, ordered[2], ordered[3]),
    makeMatch('WB-R1-M3', 'WB', 0, 2, '胜者组首轮', seed, ordered[4], ordered[5]),
    makeMatch('WB-R1-M4', 'WB', 0, 3, '胜者组首轮', seed, ordered[6], ordered[7]),
    makeMatch('WB-R2-M1', 'WB', 1, 0, '胜者组半决赛', seed, null, null, 'WB-R1-M1 胜', 'WB-R1-M2 胜'),
    makeMatch('WB-R2-M2', 'WB', 1, 1, '胜者组半决赛', seed, null, null, 'WB-R1-M3 胜', 'WB-R1-M4 胜'),
    makeMatch('WB-F-M1', 'WB', 2, 0, '胜者组决赛', seed, null, null, 'WB半决赛1 胜', 'WB半决赛2 胜'),

    // Losers Bracket
    makeMatch('LB-R1-M1', 'LB', 0, 0, '败者组 R1', seed, null, null, 'WB-R1-M1 败', 'WB-R1-M2 败'),
    makeMatch('LB-R1-M2', 'LB', 0, 1, '败者组 R1', seed, null, null, 'WB-R1-M3 败', 'WB-R1-M4 败'),
    makeMatch('LB-R2-M1', 'LB', 1, 0, '败者组 R2', seed, null, null, 'LB-R1-M1 胜', 'WB半决赛2 败'),
    makeMatch('LB-R2-M2', 'LB', 1, 1, '败者组 R2', seed, null, null, 'LB-R1-M2 胜', 'WB半决赛1 败'),
    makeMatch('LB-R3-M1', 'LB', 2, 0, '败者组半决赛', seed, null, null, 'LB-R2-M1 胜', 'LB-R2-M2 胜'),
    makeMatch('LB-F-M1', 'LB', 3, 0, '败者组决赛', seed, null, null, 'LB半决赛 胜', 'WB决赛 败'),

    // Grand Finals
    makeMatch('GF-M1', 'GF', 0, 0, '总决赛', seed, null, null, '胜者组冠军', '败者组冠军'),
    makeMatch('GF-R', 'GF', 1, 0, '总决赛重置局', seed, null, null, '若败者组胜出', '触发一局决胜'),
  ];

  const matches = Object.fromEntries(list.map((m) => [m.id, m]));
  return {
    size: 8,
    seed,
    matches,
    wbOrder: [
      ['WB-R1-M1', 'WB-R1-M2', 'WB-R1-M3', 'WB-R1-M4'],
      ['WB-R2-M1', 'WB-R2-M2'],
      ['WB-F-M1'],
    ],
    lbOrder: [
      ['LB-R1-M1', 'LB-R1-M2'],
      ['LB-R2-M1', 'LB-R2-M2'],
      ['LB-R3-M1'],
      ['LB-F-M1'],
    ],
    gfOrder: ['GF-M1', 'GF-R'],
    championId: null,
    runnerUpId: null,
    thirdPlaceId: null,
    battleDamage: Boolean(options.battleDamage),
  };
}

function assignSlot(
  matches: Record<string, DoubleElimMatch>,
  target: RouteTarget,
  fighterId: string,
  recovery?: PostMatchRecoveryInfo,
): void {
  const m = { ...matches[target.matchId] };
  if (target.slot === 'A') {
    m.fighterAId = fighterId;
    if (recovery) {
      m.startHpA = recovery.afterHp;
      m.startMaxHpA = recovery.afterMaxHp;
      m.startInjuriesA = recovery.injuryCount;
    }
  } else {
    m.fighterBId = fighterId;
    if (recovery) {
      m.startHpB = recovery.afterHp;
      m.startMaxHpB = recovery.afterMaxHp;
      m.startInjuriesB = recovery.injuryCount;
    }
  }
  if (m.fighterAId && m.fighterBId && m.status === 'pending') {
    m.status = 'ready';
  }
  matches[target.matchId] = m;
}

export function simulateDoubleElimMatch(
  state: DoubleElimState,
  matchId: string,
  fighterMap: Record<string, FighterDefinition>,
): DoubleElimState {
  const target = state.matches[matchId];
  if (!target || target.status !== 'ready' || !target.fighterAId || !target.fighterBId) {
    return state;
  }
  const fA = fighterMap[target.fighterAId];
  const fB = fighterMap[target.fighterBId];
  if (!fA || !fB) return state;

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

  let winnerSide: 'A' | 'B';
  let wasDrawTiebreak = false;
  let winReason = result.winReason ?? '';
  if (result.winner === 'A' || result.winner === 'B') {
    winnerSide = result.winner;
  } else {
    wasDrawTiebreak = true;
    const ratioA = result.fighters.A.hp / result.fighters.A.maxHp;
    const ratioB = result.fighters.B.hp / result.fighters.B.maxHp;
    winnerSide = ratioA >= ratioB ? 'A' : 'B';
    winReason = `3次加时仍平，按残血比例裁定 ${winnerSide === 'A' ? fA.name : fB.name} 胜出`;
  }

  const winnerId = winnerSide === 'A' ? target.fighterAId : target.fighterBId;
  const loserId = winnerSide === 'A' ? target.fighterBId : target.fighterAId;
  const route = ROUTES[matchId];

  const needWinnerRecovery =
    Boolean(state.battleDamage) &&
    (Boolean(route?.win) || (matchId === 'GF-M1' && winnerId !== target.fighterAId));
  const needLoserRecovery =
    Boolean(state.battleDamage) &&
    (Boolean(route?.lose) || (matchId === 'GF-M1' && winnerId !== target.fighterAId));

  let winnerRecovery: PostMatchRecoveryInfo | undefined;
  let loserRecovery: PostMatchRecoveryInfo | undefined;

  if (needWinnerRecovery) {
    const wStartHp = winnerSide === 'A' ? (target.startHpA ?? fA.maxHp) : (target.startHpB ?? fB.maxHp);
    const wStartMax = winnerSide === 'A' ? (target.startMaxHpA ?? fA.maxHp) : (target.startMaxHpB ?? fB.maxHp);
    const wPrevInj = winnerSide === 'A' ? (target.startInjuriesA ?? 0) : (target.startInjuriesB ?? 0);
    const wFinalHp = winnerSide === 'A' ? result.fighters.A.hp : result.fighters.B.hp;
    winnerRecovery = resolvePostMatchRecovery(
      wFinalHp,
      wStartMax,
      wPrevInj,
      `${effectiveSeed}-recovery`,
      wFinalHp < wStartHp,
    );
  }

  if (needLoserRecovery) {
    const lSide = winnerSide === 'A' ? 'B' : 'A';
    const lStartHp = lSide === 'A' ? (target.startHpA ?? fA.maxHp) : (target.startHpB ?? fB.maxHp);
    const lStartMax = lSide === 'A' ? (target.startMaxHpA ?? fA.maxHp) : (target.startMaxHpB ?? fB.maxHp);
    const lPrevInj = lSide === 'A' ? (target.startInjuriesA ?? 0) : (target.startInjuriesB ?? 0);
    const lFinalHp = lSide === 'A' ? result.fighters.A.hp : result.fighters.B.hp;
    loserRecovery = resolvePostMatchRecovery(
      lFinalHp,
      lStartMax,
      lPrevInj,
      `${effectiveSeed}-recovery-loser`,
      lFinalHp < lStartHp || lFinalHp <= 0,
    );
  }

  const nextMatches: Record<string, DoubleElimMatch> = { ...state.matches };
  nextMatches[matchId] = {
    ...target,
    seed: effectiveSeed,
    status: 'finished',
    winnerId,
    loserId,
    turns: result.turn,
    winReason,
    finalHpA: result.fighters.A.hp,
    finalHpB: result.fighters.B.hp,
    wasDrawTiebreak,
    winnerRecovery,
    loserRecovery,
  };

  let championId = state.championId;
  let runnerUpId = state.runnerUpId;
  let thirdPlaceId = state.thirdPlaceId;

  if (route?.win) assignSlot(nextMatches, route.win, winnerId, winnerRecovery);
  if (route?.lose) assignSlot(nextMatches, route.lose, loserId, loserRecovery);

  if (matchId === 'LB-F-M1') {
    thirdPlaceId = loserId;
  } else if (matchId === 'GF-M1') {
    if (winnerId === target.fighterAId) {
      // Winners Bracket champion wins cleanly -> no reset needed
      championId = winnerId;
      runnerUpId = loserId;
      nextMatches['GF-R'] = { ...nextMatches['GF-R'], skipped: true };
    } else {
      // Losers Bracket champion wins -> Bracket Reset!
      nextMatches['GF-R'] = {
        ...nextMatches['GF-R'],
        fighterAId: target.fighterAId,
        fighterBId: target.fighterBId,
        startHpA: loserRecovery?.afterHp,
        startMaxHpA: loserRecovery?.afterMaxHp,
        startInjuriesA: loserRecovery?.injuryCount,
        startHpB: winnerRecovery?.afterHp,
        startMaxHpB: winnerRecovery?.afterMaxHp,
        startInjuriesB: winnerRecovery?.injuryCount,
        status: 'ready',
        skipped: false,
      };
    }
  } else if (matchId === 'GF-R') {
    championId = winnerId;
    runnerUpId = loserId;
  }

  return {
    ...state,
    matches: nextMatches,
    championId,
    runnerUpId,
    thirdPlaceId,
  };
}

export function getReadyDoubleElimMatchIds(state: DoubleElimState): string[] {
  const orderedIds = [
    ...state.wbOrder.flat(),
    ...state.lbOrder.flat(),
    ...state.gfOrder,
  ];
  return orderedIds.filter((id) => state.matches[id]?.status === 'ready');
}

export function simulateDoubleElimWave(
  state: DoubleElimState,
  fighterMap: Record<string, FighterDefinition>,
): DoubleElimState {
  const readyIds = getReadyDoubleElimMatchIds(state);
  let curr = state;
  for (const id of readyIds) {
    curr = simulateDoubleElimMatch(curr, id, fighterMap);
  }
  return curr;
}

export function simulateDoubleElimAll(
  state: DoubleElimState,
  fighterMap: Record<string, FighterDefinition>,
): DoubleElimState {
  let curr = state;
  for (let guard = 0; guard < 10; guard++) {
    const ready = getReadyDoubleElimMatchIds(curr);
    if (ready.length === 0) break;
    curr = simulateDoubleElimWave(curr, fighterMap);
  }
  return curr;
}
