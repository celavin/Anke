import { describe, expect, it } from 'vitest';
import {
  BattleEngine,
  CANONICAL_KAT_32_IDS,
  createDoubleElim8,
  createTournamentBracket,
  drawTournamentStateless,
  exportTournamentReport,
  getCurrentActiveRoundIndex,
  getMatchInitOptions,
  getReadyDoubleElimMatchIds,
  getTournamentMatchDetailStateless,
  listPresetFighters,
  resolvePostMatchRecovery,
  resolveTournamentMatchSeed,
  shuffleWithSeed,
  simulateDoubleElimAll,
  simulateTournamentAll,
  simulateTournamentMatch,
  simulateTournamentRound,
  simulateTournamentStateless,
} from '../engine';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';

describe('Tournament engine & bracket simulation', () => {
  it('defines canonical 32-fighter KAT pool with zero duplicates and excludes non-KAT fighters', () => {
    expect(CANONICAL_KAT_32_IDS).toHaveLength(32);
    expect(new Set(CANONICAL_KAT_32_IDS).size).toBe(32);
    for (const id of CANONICAL_KAT_32_IDS) {
      expect(FIGHTER_MAP[id]).toBeDefined();
    }
    const excluded = STARTER_FIGHTERS.filter((f) => !CANONICAL_KAT_32_IDS.includes(f.id)).map(
      (f) => f.id,
    );
    expect(excluded.sort()).toEqual([
      'bison',
      'chris',
      'chunli',
      'diego',
      'dio',
      'fei',
      'gojo',
      'ippo',
      'johnny',
      'jotaro',
      'jurota',
      'kanoh_martial',
      'kanoh_wu',
      'ken',
      'koga',
      'kyo',
      'mai',
      'musashi',
      'niko',
      'orochi',
      'raian_kure',
      'reiji',
      'retsu',
      'rolon',
      'ryu',
      'ryuki',
      'sekiro',
      'shen',
      'sukuna',
      'yujiro',
      'yumigahama',
      'yuzuha',
    ]);
  });

  it('builds deterministic brackets for sizes 4, 8, 16, and 32', () => {
    for (const size of [4, 8, 16, 32] as const) {
      const pool = CANONICAL_KAT_32_IDS.slice(0, size);
      const b1 = createTournamentBracket(pool, size, 'seed-alpha');
      const b2 = createTournamentBracket(pool, size, 'seed-alpha');
      const b3 = createTournamentBracket(pool, size, 'seed-beta');

      expect(b1.rounds).toHaveLength(Math.log2(size));
      expect(b1.rounds[0]).toHaveLength(size / 2);
      expect(b1.rounds[0].every((m) => m.status === 'ready')).toBe(true);
      expect(b1.rounds.slice(1).every((r) => r.every((m) => m.status === 'pending'))).toBe(true);
      expect(b1.rounds[0].map((m) => [m.fighterAId, m.fighterBId])).toEqual(
        b2.rounds[0].map((m) => [m.fighterAId, m.fighterBId]),
      );

      if (size >= 8) {
        expect(b1.rounds[0].map((m) => [m.fighterAId, m.fighterBId])).not.toEqual(
          b3.rounds[0].map((m) => [m.fighterAId, m.fighterBId]),
        );
      }
    }

    expect(() => createTournamentBracket(CANONICAL_KAT_32_IDS.slice(0, 7), 8, 'x')).toThrow();
    expect(shuffleWithSeed(['a', 'b', 'c', 'd'], 'same')).toEqual(
      shuffleWithSeed(['a', 'b', 'c', 'd'], 'same'),
    );
  });

  it('supports canonical unshuffled order and advances winners across rounds cleanly', () => {
    let bracket = createTournamentBracket(CANONICAL_KAT_32_IDS.slice(0, 8), 8, 'order-test', {
      shuffle: false,
    });
    expect(bracket.rounds[0][0].fighterAId).toBe('adam');
    expect(bracket.rounds[0][0].fighterBId).toBe('wakatsuki');

    bracket = simulateTournamentMatch(bracket, 0, 0, FIGHTER_MAP);
    bracket = simulateTournamentMatch(bracket, 0, 1, FIGHTER_MAP);

    const m0 = bracket.rounds[0][0];
    const m1 = bracket.rounds[0][1];
    expect(m0.status).toBe('finished');
    expect(m1.status).toBe('finished');
    expect(bracket.rounds[1][0].fighterAId).toBe(m0.winnerId);
    expect(bracket.rounds[1][0].fighterBId).toBe(m1.winnerId);
    expect(bracket.rounds[1][0].status).toBe('ready');

    expect(getCurrentActiveRoundIndex(bracket)).toBe(0);
    bracket = simulateTournamentRound(bracket, 0, FIGHTER_MAP);
    expect(getCurrentActiveRoundIndex(bracket)).toBe(1);
  });

  it('completes full 4/8/16/32 tournaments and deterministically replays every match detail', () => {
    for (const size of [4, 8, 16, 32] as const) {
      const pool = CANONICAL_KAT_32_IDS.slice(0, size);
      const initial = createTournamentBracket(pool, size, `kat-${size}-run`);
      const done = simulateTournamentAll(initial, FIGHTER_MAP);

      expect(done.championId).toBeTruthy();
      expect(FIGHTER_MAP[done.championId!]).toBeDefined();
      expect(getCurrentActiveRoundIndex(done)).toBe(-1);

      for (const round of done.rounds) {
        for (const m of round) {
          expect(m.status).toBe('finished');
          expect(m.winnerId).toBeTruthy();
          const replay = new BattleEngine(
            FIGHTER_MAP[m.fighterAId!],
            FIGHTER_MAP[m.fighterBId!],
            m.seed,
          ).runFullBattle(60);
          expect(replay.turn).toBe(m.turns);
          if (!m.wasDrawTiebreak) {
            const expectedWinnerId = replay.winner === 'A' ? m.fighterAId : m.fighterBId;
            expect(expectedWinnerId).toBe(m.winnerId);
          }
        }
      }
    }
  });

  it('stateless tournament API supports kat32 & dynamic kengan presets with deterministic draw/simulate/match', () => {
    const kenganList = listPresetFighters('kengan', STARTER_FIGHTERS, FIGHTER_MAP);
    expect(kenganList.count).toBe(40);
    expect(kenganList.fighters.some((f) => f.id === 'gojo' || f.id === 'kanoh_wu')).toBe(false);

    const tweaked = listPresetFighters('kengan', STARTER_FIGHTERS, FIGHTER_MAP, {
      exclude: ['申武龙', 'koga'],
      include: ['五条悟'],
    });
    expect(tweaked.count).toBe(39);
    expect(tweaked.fighters.some((f) => f.id === 'shen' || f.id === 'koga')).toBe(false);
    expect(tweaked.fighters.some((f) => f.id === 'gojo')).toBe(true);

    const draw1 = drawTournamentStateless({ preset: 'kengan', seed: 'api-s1' }, STARTER_FIGHTERS, FIGHTER_MAP);
    const draw2 = drawTournamentStateless({ preset: 'kengan', seed: 'api-s1' }, STARTER_FIGHTERS, FIGHTER_MAP);
    expect(draw1).toEqual(draw2);
    expect(draw1.r1).toHaveLength(16);
    expect(draw1.r1[0]).toMatchObject({ id: 'R1-M1', half: '左', quarter: 'A', next: 'R2-M1' });
    expect(draw1.r1[7]).toMatchObject({ id: 'R1-M8', half: '左', quarter: 'B', next: 'R2-M4' });
    expect(draw1.r1[8]).toMatchObject({ id: 'R1-M9', half: '右', quarter: 'C', next: 'R2-M5' });
    expect(draw1.r1[15]).toMatchObject({ id: 'R1-M16', half: '右', quarter: 'D', next: 'R2-M8' });

    const r1 = simulateTournamentStateless(
      { preset: 'kengan', seed: 'api-s1', upToRound: 1 },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(r1.completedRounds).toBe(1);
    expect(r1.champion).toBeNull();
    expect(r1.rounds).toHaveLength(2);

    const full = simulateTournamentStateless(
      { preset: 'kat32', seed: 'api-s2' },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(full.champion).toBeTruthy();
    expect(full.rounds[3].matches[0]).toMatchObject({ id: 'R4-M1', half: '左', next: 'R5-M1' });
    expect(full.rounds[3].matches[0].quarter).toBeUndefined();
    expect(full.rounds[4].matches[0]).toMatchObject({ id: 'R5-M1', half: '决赛' });
    expect(full.rounds[4].matches[0].next).toBeUndefined();

    const summary = getTournamentMatchDetailStateless(
      { preset: 'kat32', seed: 'api-s2', matchId: 'R1-M1', detail: 'summary' },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect('winner' in summary && summary.winner).toBe(full.rounds[0].matches[0].w);

    const turns = getTournamentMatchDetailStateless(
      { preset: 'kat32', seed: 'api-s2', matchId: 'R1-M1', detail: 'turns' },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect('turns' in turns && Array.isArray(turns.turns) && turns.turns.length).toBeGreaterThan(0);
  });

  it('8-player double elimination routes WB/LB/GF cleanly and determines podium', () => {
    const eightIds = ['kuroki', 'ohma', 'kanoh', 'gaolang', 'jurota', 'rolon', 'fei', 'shen'];
    const init = createDoubleElim8(eightIds, 'de-seed-1');
    expect(getReadyDoubleElimMatchIds(init)).toEqual([
      'WB-R1-M1',
      'WB-R1-M2',
      'WB-R1-M3',
      'WB-R1-M4',
    ]);

    const done = simulateDoubleElimAll(init, FIGHTER_MAP);
    expect(done.championId).toBeTruthy();
    expect(done.runnerUpId).toBeTruthy();
    expect(done.thirdPlaceId).toBeTruthy();
    expect(new Set([done.championId, done.runnerUpId, done.thirdPlaceId]).size).toBe(3);
    expect(getReadyDoubleElimMatchIds(done)).toHaveLength(0);
    // Either GF-R was played (finished) or skipped when WB champ won GF-M1
    const gfr = done.matches['GF-R'];
    expect(gfr.status === 'finished' || gfr.skipped === true).toBe(true);
  });

  it('resolveTournamentMatchSeed matches step-by-step arena play with simulateTournamentMatch', () => {
    const bracket = createTournamentBracket(CANONICAL_KAT_32_IDS, 32, '858629');
    for (let m = 0; m < 8; m++) {
      const target = bracket.rounds[0][m];
      const fA = FIGHTER_MAP[target.fighterAId!];
      const fB = FIGHTER_MAP[target.fighterBId!];
      const resolvedSeed = resolveTournamentMatchSeed(fA, fB, target.seed);

      const stepped = new BattleEngine(fA, fB, resolvedSeed);
      while (!stepped.state.finished && stepped.state.turn < 60) {
        stepped.stepTurn();
      }

      const simulated = simulateTournamentMatch(bracket, 0, m, FIGHTER_MAP).rounds[0][m];
      expect(resolvedSeed).toBe(simulated.seed);
      expect(stepped.state.turn).toBe(simulated.turns);
      expect(stepped.state.fighters.A.hp).toBe(simulated.finalHpA);
      expect(stepped.state.fighters.B.hp).toBe(simulated.finalHpB);
      if (!simulated.wasDrawTiebreak) {
        const steppedWinnerId = stepped.state.winner === 'A' ? target.fighterAId : target.fighterBId;
        expect(steppedWinnerId).toBe(simulated.winnerId);
      }
    }
  });

  it('supports deterministic battle-damage carryover and post-match recovery across rounds', () => {
    // Uninjured victory keeps HP and does not increment injury count
    const uninjured = resolvePostMatchRecovery(19, 19, 0, 'rec-0', false);
    expect(uninjured.injuryCount).toBe(0);
    expect(uninjured.afterHp).toBe(19);
    expect(uninjured.afterMaxHp).toBe(19);

    // High-HP fighter with light scratch never loses HP from treatment
    const scratch = resolvePostMatchRecovery(38, 40, 0, 'rec-scratch', true);
    expect(scratch.afterHp).toBeGreaterThanOrEqual(38);
    expect(scratch.afterMaxHp).toBe(40);

    // Full 32-fighter battle-damage tournament is deterministic and replays identically with initOptions
    const init = createTournamentBracket(CANONICAL_KAT_32_IDS, 32, 'bd-2026', {
      battleDamage: true,
    });
    const done = simulateTournamentAll(init, FIGHTER_MAP);
    expect(done.championId).toBeTruthy();

    // R1 winners populate R2 startHp / startMaxHp from winnerRecovery
    for (let m = 0; m < 16; m++) {
      const r1m = done.rounds[0][m];
      expect(r1m.winnerRecovery).toBeDefined();
      const r2m = done.rounds[1][Math.floor(m / 2)];
      if (m % 2 === 0) {
        expect(r2m.startHpA).toBe(r1m.winnerRecovery!.afterHp);
        expect(r2m.startMaxHpA).toBe(r1m.winnerRecovery!.afterMaxHp);
      } else {
        expect(r2m.startHpB).toBe(r1m.winnerRecovery!.afterHp);
        expect(r2m.startMaxHpB).toBe(r1m.winnerRecovery!.afterMaxHp);
      }
    }

    // Replaying every match with its carryover initOptions matches recorded outcome 100%
    for (const round of done.rounds) {
      for (const m of round) {
        const replay = new BattleEngine(
          FIGHTER_MAP[m.fighterAId!],
          FIGHTER_MAP[m.fighterBId!],
          m.seed,
          getMatchInitOptions(m),
        ).runFullBattle(60);
        expect(replay.turn).toBe(m.turns);
        expect(replay.fighters.A.hp).toBe(m.finalHpA);
        expect(replay.fighters.B.hp).toBe(m.finalHpB);
      }
    }

    // Stateless API with battleDamage=true matches direct engine simulation
    const stateless = simulateTournamentStateless(
      { preset: 'kat32', seed: 'bd-2026', battleDamage: true },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(stateless.champion).toBe(FIGHTER_MAP[done.championId!].name);
    expect(stateless.rounds[0].matches[0].rec).toBe(done.rounds[0][0].winnerRecovery?.summary);

    // Double elimination with battleDamage=true completes cleanly
    const deInit = createDoubleElim8(
      ['kuroki', 'ohma', 'kanoh', 'gaolang', 'jurota', 'rolon', 'fei', 'shen'],
      'de-bd-1',
      { battleDamage: true },
    );
    const deDone = simulateDoubleElimAll(deInit, FIGHTER_MAP);
    expect(deDone.championId).toBeTruthy();
    expect(deDone.matches['WB-R1-M1'].winnerRecovery).toBeDefined();
    expect(deDone.matches['WB-R1-M1'].loserRecovery).toBeDefined();
  });

  it('produces concise high-signal match summaries, highlights, startHp, and turn digests', () => {
    // R5-M1 of seed 7fe27dd0 (battleDamage=true): Kuroki (12/12, orig 22) vs Okubo (20/20)
    const finalDetail = getTournamentMatchDetailStateless(
      { preset: 'kat32', seed: '7fe27dd0', battleDamage: true, matchId: 'R5-M1', detail: 'turns' },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect('startHp' in finalDetail && finalDetail.startHp).toBe('12/12:20/20');
    if ('sideA' in finalDetail && Array.isArray(finalDetail.turns)) {
      expect(finalDetail.sideA.hp).toMatch(/^-?\d+\/12\(原22\)$/);
      // Normalized MVP label strips dice roll suffix
      if (finalDetail.sideB.mvp) {
        expect(finalDetail.sideB.mvp).not.toMatch(/\(\d*d\d+/);
      }
      // Highlights stay concise within 6 items and include winner summary
      expect(finalDetail.highlights.length).toBeLessThanOrEqual(6);
      expect(finalDetail.highlights.some((h) => h.includes('胜者：'))).toBe(true);
      expect(finalDetail.turns.length).toBeGreaterThan(0);
    }

    // R3-M4 of seed 7fe27dd0: low-damage Advance recoil must not crowd out KO in highlights
    const r3m4 = getTournamentMatchDetailStateless(
      { preset: 'kat32', seed: '7fe27dd0', battleDamage: true, matchId: 'R3-M4', detail: 'summary' },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    if ('highlights' in r3m4) {
      expect(r3m4.highlights.length).toBeLessThanOrEqual(6);
      expect(r3m4.highlights.some((h) => h.includes('凭神反噬'))).toBe(false);
      expect(r3m4.highlights.some((h) => h.includes('胜者：'))).toBe(true);
    }
  });

  it('grants one free post-match recovery without incrementing injuryCount when unscathed below maxHp', () => {
    // Full HP & unscathed -> stays full without rolling
    const full = resolvePostMatchRecovery(21, 21, 1, 'free-heal-full', false);
    expect(full.injuryCount).toBe(1);
    expect(full.afterHp).toBe(21);
    expect(full.afterMaxHp).toBe(21);
    expect(full.roll).toBeUndefined();
    expect(full.summary).toContain('无伤完胜');

    // Below maxHp & unscathed -> rolls free recovery, keeps injuryCount and maxHp unchanged
    const free = resolvePostMatchRecovery(16, 21, 2, 'free-heal-below', false);
    expect(free.injuryCount).toBe(2);
    expect(free.afterMaxHp).toBe(21);
    expect(free.roll).toBeGreaterThanOrEqual(1);
    expect(free.afterHp).toBeGreaterThanOrEqual(16);
    expect(free.afterHp).toBeLessThanOrEqual(21);
    expect(free.summary).toContain('无伤免费治疗');

    // Even at prevInjuryCount >= 3, free recovery must not lower maxHp cap
    const freeHighInj = resolvePostMatchRecovery(12, 21, 3, 'free-heal-cap', false);
    expect(freeHighInj.injuryCount).toBe(3);
    expect(freeHighInj.afterMaxHp).toBe(21);
  });

  it('produces identical shuffled brackets regardless of include/exclude or UI selection order', () => {
    // 1. CLI --include order invariance on exact-size kat32 pool
    const katDrawA = drawTournamentStateless(
      {
        preset: 'kat32',
        seed: 'order-inv-1',
        exclude: ['adam', 'nezu'],
        include: ['gojo', 'shen'],
      },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    const katDrawB = drawTournamentStateless(
      {
        preset: 'kat32',
        seed: 'order-inv-1',
        exclude: ['nezu', 'adam'],
        include: ['shen', 'gojo'],
      },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(katDrawA).toEqual(katDrawB);

    // 2. Manual UI pool selection in arbitrary order matches CLI stateless draw with same seed
    const customUiIds = [
      'shen',
      ...CANONICAL_KAT_32_IDS.filter((id) => id !== 'adam' && id !== 'nezu').reverse(),
      'gojo',
    ];
    const uiBracket = createTournamentBracket(customUiIds, 32, 'order-inv-1', { shuffle: true });
    const uiR1Pairs = uiBracket.rounds[0].map((m) => [
      FIGHTER_MAP[m.fighterAId!].name,
      FIGHTER_MAP[m.fighterBId!].name,
    ]);
    const cliR1Pairs = katDrawA.r1.map((m) => [m.a, m.b]);
    expect(uiR1Pairs).toEqual(cliR1Pairs);

    // 3. Oversized kengan pool draw is also invariant to --include order
    const kenganDrawA = drawTournamentStateless(
      {
        preset: 'kengan',
        seed: 'order-inv-2',
        exclude: ['koga'],
        include: ['gojo', 'sukuna', 'ryu'],
      },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    const kenganDrawB = drawTournamentStateless(
      {
        preset: 'kengan',
        seed: 'order-inv-2',
        exclude: ['koga'],
        include: ['ryu', 'gojo', 'sukuna'],
      },
      STARTER_FIGHTERS,
      FIGHTER_MAP,
    );
    expect(kenganDrawA).toEqual(kenganDrawB);

    // 4. Double elimination shuffle is also invariant to input order
    const deIds = ['kuroki', 'ohma', 'kanoh', 'gaolang', 'jurota', 'rolon', 'fei', 'shen'];
    const de1 = createDoubleElim8(deIds, 'de-order-inv');
    const de2 = createDoubleElim8([...deIds].reverse(), 'de-order-inv');
    expect(
      ['WB-R1-M1', 'WB-R1-M2', 'WB-R1-M3', 'WB-R1-M4'].map((id) => [
        de1.matches[id].fighterAId,
        de1.matches[id].fighterBId,
      ]),
    ).toEqual(
      ['WB-R1-M1', 'WB-R1-M2', 'WB-R1-M3', 'WB-R1-M4'].map((id) => [
        de2.matches[id].fighterAId,
        de2.matches[id].fighterBId,
      ]),
    );
  });

  it('keeps exported final battle report consistent with battle-damage tournament state', () => {
    const first8 = CANONICAL_KAT_32_IDS.slice(0, 8);
    const seeds = ['audit-73', ...Array.from({ length: 20 }, (_, i) => `audit-${i + 1}`)];

    for (const seed of seeds) {
      const init = createTournamentBracket(first8, 8, seed, {
        shuffle: true,
        battleDamage: true,
      });
      const done = simulateTournamentAll(init, FIGHTER_MAP);
      const finalMatch = done.rounds[done.rounds.length - 1][0];
      expect(finalMatch.status).toBe('finished');
      expect(done.championId).toBe(finalMatch.winnerId);

      const exportedJson = exportTournamentReport(done, FIGHTER_MAP, 'json', {
        includeFinalFullLog: true,
      });
      const parsed = JSON.parse(exportedJson);
      expect(parsed.battleDamage).toBe(true);
      expect(parsed.championId).toBe(done.championId);
      expect(parsed.finalBattle).toBeDefined();

      const fA = FIGHTER_MAP[finalMatch.fighterAId!];
      const fB = FIGHTER_MAP[finalMatch.fighterBId!];
      const expectedStartHpA = finalMatch.startHpA ?? fA.maxHp;
      const expectedStartHpB = finalMatch.startHpB ?? fB.maxHp;
      const expectedMaxHpA = finalMatch.startMaxHpA ?? fA.maxHp;
      const expectedMaxHpB = finalMatch.startMaxHpB ?? fB.maxHp;

      expect(parsed.finalBattle.recap.sideA.initialHp).toBe(expectedStartHpA);
      expect(parsed.finalBattle.recap.sideB.initialHp).toBe(expectedStartHpB);
      expect(parsed.finalBattle.recap.sideA.maxHp).toBe(expectedMaxHpA);
      expect(parsed.finalBattle.recap.sideB.maxHp).toBe(expectedMaxHpB);
      expect(parsed.finalBattle.recap.sideA.finalHp).toBe(finalMatch.finalHpA);
      expect(parsed.finalBattle.recap.sideB.finalHp).toBe(finalMatch.finalHpB);

      if (!finalMatch.wasDrawTiebreak) {
        const expectedWinnerSide = finalMatch.winnerId === finalMatch.fighterAId ? 'A' : 'B';
        expect(parsed.finalBattle.recap.winner).toBe(expectedWinnerSide);
      }
    }
  });

  it('records battle-damaged initialHp accurately even when only initialMaxHp is reduced', () => {
    const fA = FIGHTER_MAP.wakatsuki;
    const fB = FIGHTER_MAP.ohma;
    const engine = new BattleEngine(fA, fB, 'init-hp-clamp', {
      initialMaxHpA: 18,
      initialHpB: 15,
      initialMaxHpB: 17,
    });
    expect(engine.state.fighters.A.maxHp).toBe(18);
    expect(engine.state.fighters.A.hp).toBe(18);
    expect(engine.state.fighters.A.initialHp).toBe(18);
    expect(engine.state.fighters.B.maxHp).toBe(17);
    expect(engine.state.fighters.B.hp).toBe(15);
    expect(engine.state.fighters.B.initialHp).toBe(15);
  });
});
