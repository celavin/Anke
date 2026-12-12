import { describe, expect, it } from 'vitest';
import {
  BattleEngine,
  CANONICAL_KAT_32_IDS,
  computeMatchupMatrix,
  computeSingleFighterTelemetry,
  createMatchupMatrixRunner,
  createMultiTournamentRunner,
  createSingleFighterTelemetryRunner,
  createTournamentBracket,
  exportTournamentReport,
  getMatchInitOptions,
  simulateManyTournaments,
  simulateTournamentAll,
} from '../engine';
import type { BattleInitOptions } from '../engine';
import type { BattleState, FighterState } from '../engine/types';
import { FIGHTER_MAP } from '../fighters';

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function summarizeFighterBaseline(f: FighterState) {
  return {
    hp: f.hp,
    initialHp: f.initialHp,
    maxHp: f.maxHp,
    armor: f.armor,
    severeInjuryCount: f.severeInjuryCount,
    brokenLimbs: [...f.brokenLimbs],
    totalDamageDealt: f.stats.totalDamageDealt,
    effectiveDamageDealt: f.stats.effectiveDamageDealt,
    overkillDamage: f.stats.overkillDamage,
    totalDamageTaken: f.stats.totalDamageTaken,
    damageBySource: { ...f.stats.damageBySource },
    clashWins: f.stats.clashWins,
    clashTotal: f.stats.clashTotal,
    normalAttacks: f.stats.normalAttacks,
    normalHits: f.stats.normalHits,
    skillsCast: f.stats.skillsCast,
    skillPerceptionChecksAgainst: f.stats.skillPerceptionChecksAgainst,
    skillsPerceivedByOpponent: f.stats.skillsPerceivedByOpponent,
    stunsTaken: f.stats.stunsTaken,
    limbBreaksTaken: f.stats.limbBreaksTaken,
    hpHealed: f.stats.hpHealed,
  };
}

export function extractBattleFingerprint(state: BattleState) {
  const eventSequence = state.events.map((ev) => {
    const clashPart = ev.clash
      ? `C:${ev.clash.winner}:${ev.clash.sideA.roll ?? '-'}:${ev.clash.sideB.roll ?? '-'}`
      : '';
    const tablePart = ev.tableDisplay
      ? `T:${ev.tableDisplay.tableType}:${ev.tableDisplay.rawRoll}:${ev.tableDisplay.finalRoll}`
      : '';
    return `${ev.turn}|${ev.kind}|${clashPart}|${tablePart}`;
  });
  return {
    turn: state.turn,
    winner: state.winner,
    eventCount: state.events.length,
    eventHash: fnv1aHash(eventSequence.join('\n')),
    sideA: summarizeFighterBaseline(state.fighters.A),
    sideB: summarizeFighterBaseline(state.fighters.B),
  };
}

interface GoldenScenario {
  name: string;
  fighterA: string;
  fighterB: string;
  seed: string;
  initOptions?: BattleInitOptions;
  expected: ReturnType<typeof extractBattleFingerprint>;
}

const GOLDEN_SCENARIOS: GoldenScenario[] = [
  {
    name: 'normal_strike_and_counter (ohma vs kuroki)',
    fighterA: 'ohma',
    fighterB: 'kuroki',
    seed: 'e0-strike-counter-1',
    expected: {
      turn: 12,
      winner: 'A',
      eventCount: 144,
      eventHash: '4c839ffc',
      sideA: {
        hp: 1,
        initialHp: 21,
        maxHp: 21,
        armor: 2,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 28,
        effectiveDamageDealt: 23,
        overkillDamage: 5,
        totalDamageTaken: 29,
        damageBySource: { normal: 6, skill: 22, grapple: 0, other: 0 },
        clashWins: 5,
        clashTotal: 12,
        normalAttacks: 5,
        normalHits: 4,
        skillsCast: 11,
        skillPerceptionChecksAgainst: 8,
        skillsPerceivedByOpponent: 7,
        stunsTaken: 2,
        limbBreaksTaken: 0,
        hpHealed: 2,
      },
      sideB: {
        hp: -2,
        initialHp: 22,
        maxHp: 22,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 23,
        effectiveDamageDealt: 19,
        overkillDamage: 4,
        totalDamageTaken: 28,
        damageBySource: { normal: 8, skill: 13, grapple: 0, other: 2 },
        clashWins: 7,
        clashTotal: 12,
        normalAttacks: 9,
        normalHits: 5,
        skillsCast: 0,
        skillPerceptionChecksAgainst: 0,
        skillsPerceivedByOpponent: 0,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
    },
  },
  {
    name: 'grapple_flow (cosmo vs akoya)',
    fighterA: 'cosmo',
    fighterB: 'akoya',
    seed: 'e0-grapple-1',
    expected: {
      turn: 31,
      winner: 'A',
      eventCount: 175,
      eventHash: '4dfa7e90',
      sideA: {
        hp: 3,
        initialHp: 16,
        maxHp: 16,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 22,
        effectiveDamageDealt: 22,
        overkillDamage: 0,
        totalDamageTaken: 17,
        damageBySource: { normal: 0, skill: 2, grapple: 20, other: 0 },
        clashWins: 0,
        clashTotal: 4,
        normalAttacks: 0,
        normalHits: 0,
        skillsCast: 8,
        skillPerceptionChecksAgainst: 7,
        skillsPerceivedByOpponent: 0,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
      sideB: {
        hp: 0,
        initialHp: 22,
        maxHp: 22,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 17,
        effectiveDamageDealt: 16,
        overkillDamage: 1,
        totalDamageTaken: 22,
        damageBySource: { normal: 6, skill: 11, grapple: 0, other: 0 },
        clashWins: 4,
        clashTotal: 4,
        normalAttacks: 4,
        normalHits: 2,
        skillsCast: 3,
        skillPerceptionChecksAgainst: 2,
        skillsPerceivedByOpponent: 1,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
    },
  },
  {
    name: 'form_change (ohma vs raian)',
    fighterA: 'ohma',
    fighterB: 'raian',
    seed: 'e0-form-change-1',
    expected: {
      turn: 13,
      winner: 'A',
      eventCount: 98,
      eventHash: '15ef3660',
      sideA: {
        hp: 4,
        initialHp: 21,
        maxHp: 21,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 33,
        effectiveDamageDealt: 31,
        overkillDamage: 2,
        totalDamageTaken: 18,
        damageBySource: { normal: 20, skill: 8, grapple: 5, other: 0 },
        clashWins: 5,
        clashTotal: 8,
        normalAttacks: 5,
        normalHits: 5,
        skillsCast: 9,
        skillPerceptionChecksAgainst: 2,
        skillsPerceivedByOpponent: 1,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 1,
      },
      sideB: {
        hp: -2,
        initialHp: 28,
        maxHp: 28,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: ['right_leg'],
        totalDamageDealt: 10,
        effectiveDamageDealt: 10,
        overkillDamage: 0,
        totalDamageTaken: 36,
        damageBySource: { normal: 10, skill: 0, grapple: 0, other: 0 },
        clashWins: 3,
        clashTotal: 8,
        normalAttacks: 3,
        normalHits: 2,
        skillsCast: 1,
        skillPerceptionChecksAgainst: 0,
        skillsPerceivedByOpponent: 0,
        stunsTaken: 0,
        limbBreaksTaken: 1,
        hpHealed: 6,
      },
    },
  },
  {
    name: 'one_time_safeguard (kuroki vs wakatsuki)',
    fighterA: 'kuroki',
    fighterB: 'wakatsuki',
    seed: 'e0-safeguard-1',
    expected: {
      turn: 6,
      winner: 'A',
      eventCount: 64,
      eventHash: 'b348a1d8',
      sideA: {
        hp: 6,
        initialHp: 22,
        maxHp: 22,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 31,
        effectiveDamageDealt: 28,
        overkillDamage: 3,
        totalDamageTaken: 16,
        damageBySource: { normal: 5, skill: 24, grapple: 0, other: 2 },
        clashWins: 4,
        clashTotal: 6,
        normalAttacks: 5,
        normalHits: 1,
        skillsCast: 0,
        skillPerceptionChecksAgainst: 0,
        skillsPerceivedByOpponent: 0,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
      sideB: {
        hp: -3,
        initialHp: 28,
        maxHp: 28,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 16,
        effectiveDamageDealt: 16,
        overkillDamage: 0,
        totalDamageTaken: 31,
        damageBySource: { normal: 16, skill: 0, grapple: 0, other: 0 },
        clashWins: 2,
        clashTotal: 6,
        normalAttacks: 2,
        normalHits: 0,
        skillsCast: 3,
        skillPerceptionChecksAgainst: 1,
        skillsPerceivedByOpponent: 1,
        stunsTaken: 1,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
    },
  },
  {
    name: 'battle_damaged_entry (wakatsuki vs ohma)',
    fighterA: 'wakatsuki',
    fighterB: 'ohma',
    seed: 'e0-battle-damage-1',
    initOptions: {
      initialHpA: 14,
      initialMaxHpA: 18,
      initialHpB: 12,
      initialMaxHpB: 16,
    },
    expected: {
      turn: 3,
      winner: 'B',
      eventCount: 31,
      eventHash: '99b00d3c',
      sideA: {
        hp: 0,
        initialHp: 14,
        maxHp: 18,
        armor: 0,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 6,
        effectiveDamageDealt: 6,
        overkillDamage: 0,
        totalDamageTaken: 14,
        damageBySource: { normal: 6, skill: 0, grapple: 0, other: 0 },
        clashWins: 2,
        clashTotal: 3,
        normalAttacks: 2,
        normalHits: 2,
        skillsCast: 1,
        skillPerceptionChecksAgainst: 0,
        skillsPerceivedByOpponent: 0,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
      sideB: {
        hp: 5,
        initialHp: 12,
        maxHp: 16,
        armor: 1,
        severeInjuryCount: 0,
        brokenLimbs: [],
        totalDamageDealt: 14,
        effectiveDamageDealt: 14,
        overkillDamage: 0,
        totalDamageTaken: 7,
        damageBySource: { normal: 3, skill: 11, grapple: 0, other: 0 },
        clashWins: 1,
        clashTotal: 3,
        normalAttacks: 1,
        normalHits: 0,
        skillsCast: 2,
        skillPerceptionChecksAgainst: 0,
        skillsPerceivedByOpponent: 0,
        stunsTaken: 0,
        limbBreaksTaken: 0,
        hpHealed: 0,
      },
    },
  },
];

describe('E0 Deterministic Acceptance Baseline', () => {
  for (const sc of GOLDEN_SCENARIOS) {
    it(`matches golden battle fingerprint: ${sc.name}`, () => {
      const state = new BattleEngine(
        FIGHTER_MAP[sc.fighterA],
        FIGHTER_MAP[sc.fighterB],
        sc.seed,
        sc.initOptions,
      ).runFullBattle(60);
      expect(extractBattleFingerprint(state)).toEqual(sc.expected);
    });
  }

  it('single-fighter runner produces identical results across batch sizes and matches golden baseline', () => {
    const subset = [
      FIGHTER_MAP.ohma,
      FIGHTER_MAP.kanoh,
      FIGHTER_MAP.kuroki,
      FIGHTER_MAP.cosmo,
      FIGHTER_MAP.wakatsuki,
    ];
    const syncRes = computeSingleFighterTelemetry(FIGHTER_MAP.ohma, subset, 6, 'e0-single-batch');

    expect(syncRes.totalBattles).toBe(24);
    expect(syncRes.profile.wins).toBe(18);
    expect(syncRes.profile.losses).toBe(6);
    expect(syncRes.profile.draws).toBe(0);
    expect(syncRes.profile.avgTurns).toBe(11.75);
    expect(syncRes.profile.avgDamageDealtPerTurn).toBe(2.28);
    expect(
      syncRes.opponentBreakdown.map((o) => ({ id: o.opponentId, w: o.wins, l: o.losses, d: o.draws })),
    ).toEqual([
      { id: 'cosmo', w: 6, l: 0, d: 0 },
      { id: 'wakatsuki', w: 5, l: 1, d: 0 },
      { id: 'kanoh', w: 4, l: 2, d: 0 },
      { id: 'kuroki', w: 3, l: 3, d: 0 },
    ]);

    for (const batchSize of [1, 2, 5, 100]) {
      const runner = createSingleFighterTelemetryRunner(FIGHTER_MAP.ohma, subset, 6, 'e0-single-batch');
      while (!runner.step(batchSize)) {
        // continue
      }
      expect(runner.finalize()).toEqual(syncRes);
    }
  });

  it('matchup matrix runner produces identical results across batch sizes and matches golden baseline', () => {
    const subset = [
      FIGHTER_MAP.ohma,
      FIGHTER_MAP.kanoh,
      FIGHTER_MAP.kuroki,
      FIGHTER_MAP.cosmo,
      FIGHTER_MAP.wakatsuki,
    ];
    const syncRes = computeMatchupMatrix(subset, 4, 'e0-matrix-batch');

    expect(syncRes.totalBattles).toBe(40);
    expect(syncRes.tierList.map((t) => ({ id: t.fighterId, wr: t.avgWinRate }))).toEqual([
      { id: 'kuroki', wr: 87.5 },
      { id: 'ohma', wr: 68.8 },
      { id: 'kanoh', wr: 62.5 },
      { id: 'wakatsuki', wr: 25 },
      { id: 'cosmo', wr: 6.3 },
    ]);

    for (const batchSize of [1, 2, 3, 50]) {
      const runner = createMatchupMatrixRunner(subset, 4, 'e0-matrix-batch');
      while (!runner.step(batchSize)) {
        // continue
      }
      expect(runner.finalize()).toEqual(syncRes);
    }
  });

  it('multi-tournament runner produces identical results across batch sizes and matches golden baseline', () => {
    const first8 = CANONICAL_KAT_32_IDS.slice(0, 8);
    const syncRes = simulateManyTournaments({
      poolIds: first8,
      fighterMap: FIGHTER_MAP,
      bracketSize: 8,
      runs: 12,
      baseSeed: 'e0-tourney-batch',
      battleDamage: true,
    });

    expect(syncRes.runs).toBe(12);
    expect(syncRes.totalMatches).toBe(84);
    expect(
      syncRes.entries.map((r) => ({
        id: r.fighterId,
        champ: r.championships,
        fin: r.finalsCount,
        w: r.totalWins,
        m: r.totalMatches,
      })),
    ).toEqual([
      { id: 'ohma', champ: 10, fin: 10, w: 31, m: 33 },
      { id: 'gaolang', champ: 1, fin: 4, w: 12, m: 23 },
      { id: 'akoya', champ: 1, fin: 3, w: 8, m: 19 },
      { id: 'adam', champ: 0, fin: 2, w: 8, m: 20 },
      { id: 'wakatsuki', champ: 0, fin: 2, w: 8, m: 20 },
      { id: 'kiozan', champ: 0, fin: 1, w: 8, m: 20 },
      { id: 'meguro', champ: 0, fin: 1, w: 6, m: 18 },
      { id: 'murobuchi', champ: 0, fin: 1, w: 3, m: 15 },
    ]);

    for (const batchSize of [1, 3, 7, 50]) {
      const runner = createMultiTournamentRunner({
        poolIds: first8,
        fighterMap: FIGHTER_MAP,
        bracketSize: 8,
        runs: 12,
        baseSeed: 'e0-tourney-batch',
        battleDamage: true,
      });
      while (!runner.step(batchSize)) {
        // continue
      }
      expect(runner.finalize()).toEqual(syncRes);
    }
  });

  it('audit-73 battle-damage tournament matches golden final, direct replay, and JSON export', () => {
    const first8 = CANONICAL_KAT_32_IDS.slice(0, 8);
    const init = createTournamentBracket(first8, 8, 'audit-73', {
      shuffle: true,
      battleDamage: true,
    });
    const done = simulateTournamentAll(init, FIGHTER_MAP);
    const finalMatch = done.rounds[done.rounds.length - 1][0];

    expect(done.championId).toBe('wakatsuki');
    expect({
      fighterAId: finalMatch.fighterAId,
      fighterBId: finalMatch.fighterBId,
      seed: finalMatch.seed,
      winnerId: finalMatch.winnerId,
      startHpA: finalMatch.startHpA,
      startHpB: finalMatch.startHpB,
      startMaxHpA: finalMatch.startMaxHpA,
      startMaxHpB: finalMatch.startMaxHpB,
      finalHpA: finalMatch.finalHpA,
      finalHpB: finalMatch.finalHpB,
      wasDrawTiebreak: finalMatch.wasDrawTiebreak,
    }).toEqual({
      fighterAId: 'wakatsuki',
      fighterBId: 'ohma',
      seed: 'audit-73-R3-M1',
      winnerId: 'wakatsuki',
      startHpA: 28,
      startHpB: 17,
      startMaxHpA: 28,
      startMaxHpB: 21,
      finalHpA: 28,
      finalHpB: 1,
      wasDrawTiebreak: false,
    });

    // Direct replay via getMatchInitOptions
    const fA = FIGHTER_MAP[finalMatch.fighterAId!];
    const fB = FIGHTER_MAP[finalMatch.fighterBId!];
    const initOpts = getMatchInitOptions(finalMatch);
    const replayed = new BattleEngine(fA, fB, finalMatch.seed, initOpts).runFullBattle(60);
    expect(replayed.fighters.A.initialHp).toBe(28);
    expect(replayed.fighters.B.initialHp).toBe(17);
    expect(replayed.fighters.A.hp).toBe(finalMatch.finalHpA);
    expect(replayed.fighters.B.hp).toBe(finalMatch.finalHpB);
    expect(replayed.winner).toBe('A');

    // JSON export with final full log
    const parsed = JSON.parse(
      exportTournamentReport(done, FIGHTER_MAP, 'json', { includeFinalFullLog: true }),
    );
    expect(parsed.battleDamage).toBe(true);
    expect(parsed.championId).toBe('wakatsuki');
    expect(parsed.finalBattle.recap.sideA.initialHp).toBe(28);
    expect(parsed.finalBattle.recap.sideB.initialHp).toBe(17);
    expect(parsed.finalBattle.recap.sideA.finalHp).toBe(finalMatch.finalHpA);
    expect(parsed.finalBattle.recap.sideB.finalHp).toBe(finalMatch.finalHpB);
    expect(parsed.finalBattle.recap.winner).toBe('A');
  });
});
