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
  exportBattleReport,
  exportRosterTelemetry,
  exportSingleFighterTelemetry,
  exportTournamentReport,
  simulateManyTournaments,
  simulateTournamentAll,
  summarizeBattle,
} from '../engine';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';

describe('Battle Analytics & Recap', () => {
  it('accurately tracks FighterBattleStats and summarizeBattle invariants', () => {
    const fA = FIGHTER_MAP.ohma;
    const fB = FIGHTER_MAP.kuroki;
    const state = new BattleEngine(fA, fB, 'recap-seed-1').runFullBattle(60);
    const recap = summarizeBattle(state);

    for (const side of [recap.sideA, recap.sideB]) {
      const s = side.stats;
      const sumBySource =
        s.damageBySource.normal +
        s.damageBySource.skill +
        s.damageBySource.grapple +
        s.damageBySource.other;
      expect(s.totalDamageDealt).toBe(sumBySource);
      expect(s.effectiveDamageDealt + s.overkillDamage).toBe(s.totalDamageDealt);
      expect(s.totalDamageTaken).toBeGreaterThanOrEqual(0);
      expect(s.hpHealed).toBeGreaterThanOrEqual(0);
      expect(s.overheal).toBeGreaterThanOrEqual(0);
      expect(s.clashWins).toBeLessThanOrEqual(s.clashTotal);
      expect(s.normalHits).toBeLessThanOrEqual(s.normalAttacks);
      expect(s.skillsPerceivedByOpponent).toBeLessThanOrEqual(s.skillPerceptionChecksAgainst);
      expect(s.stunsTaken).toBeGreaterThanOrEqual(0);
      expect(s.limbBreaksTaken).toBeGreaterThanOrEqual(0);
      if (side.mvpMove) {
        const maxFromMap = Math.max(...Object.values(s.damageByLabel));
        expect(side.mvpMove.damage).toBe(maxFromMap);
      }
      expect(Array.isArray(side.moveBreakdown)).toBe(true);
    }

    expect(recap.hpTimeline[0]).toEqual({
      turn: 0,
      hpA: fA.maxHp,
      hpB: fB.maxHp,
    });
    expect(recap.hpTimeline.length).toBe(state.history.length + 1);
    expect(Array.isArray(recap.battleTags)).toBe(true);

    // Verify exact ctx.heal accounting even when starting with battle-damaged initialHp
    const dmgEngine = new BattleEngine(FIGHTER_MAP.raian, FIGHTER_MAP.adam, 'heal-acc-seed', {
      initialHpA: 10,
    });
    expect(dmgEngine.state.fighters.A.initialHp).toBe(10);
    const healed = dmgEngine.getContext().heal(dmgEngine.state.fighters.A, 5, '测试治疗', { silent: true });
    expect(healed).toBe(5);
    expect(dmgEngine.state.fighters.A.stats.hpHealed).toBe(5);
    expect(dmgEngine.state.fighters.A.stats.overheal).toBe(0);
    const overHealed = dmgEngine.getContext().heal(dmgEngine.state.fighters.A, 100, '过量治疗', { silent: true });
    expect(overHealed).toBe(FIGHTER_MAP.raian.maxHp - 15);
    expect(dmgEngine.state.fighters.A.stats.overheal).toBe(100 - overHealed);

    for (let i = 1; i < recap.highlights.length; i++) {
      expect(recap.highlights[i].turn).toBeGreaterThanOrEqual(recap.highlights[i - 1].turn);
    }
  });

  it('computes symmetric deterministic matchup matrix, tier list, and telemetry profiles', () => {
    const subset = [FIGHTER_MAP.ohma, FIGHTER_MAP.kanoh, FIGHTER_MAP.kuroki, FIGHTER_MAP.adam];
    const syncRes = computeMatchupMatrix(subset, 4, 'mat-seed');

    const runner = createMatchupMatrixRunner(subset, 4, 'mat-seed');
    while (!runner.step(2)) {
      // step in chunks
    }
    const chunkRes = runner.finalize();
    expect(chunkRes).toEqual(syncRes);

    expect(syncRes.totalBattles).toBe(6 * 4);
    for (let i = 1; i < syncRes.tierList.length; i++) {
      expect(syncRes.tierList[i - 1].avgWinRate).toBeGreaterThanOrEqual(
        syncRes.tierList[i].avgWinRate,
      );
    }

    for (const f of subset) {
      const prof = syncRes.telemetry[f.id];
      expect(prof).toBeDefined();
      expect(prof.matches).toBe(12);
      expect(prof.avgDamageDealtPerTurn).toBeGreaterThanOrEqual(0);
      expect(prof.avgDamageTakenPerTurn).toBeGreaterThanOrEqual(0);
      expect(prof.clashWinRate).toBeGreaterThanOrEqual(0);
      expect(prof.clashWinRate).toBeLessThanOrEqual(100);
      expect(prof.avgNormalAttacksPerMatch).toBeGreaterThanOrEqual(0);
      expect(prof.skillsCastPerTurn).toBeGreaterThanOrEqual(0);
      expect(prof.perSkillStats).toHaveLength(f.skills.filter((s) => !s.passiveOnly).length);
    }

    const cellAB = syncRes.cells.ohma.kanoh;
    const cellBA = syncRes.cells.kanoh.ohma;
    expect(cellAB.total).toBe(4);
    expect(cellAB.winsA).toBe(cellBA.winsB);
    expect(cellAB.winsB).toBe(cellBA.winsA);
    expect(cellAB.draws).toBe(cellBA.draws);
  });

  it('computes single-fighter deep telemetry consistently via sync and chunked runners', () => {
    const subset = [FIGHTER_MAP.ohma, FIGHTER_MAP.kanoh, FIGHTER_MAP.kuroki, FIGHTER_MAP.adam];
    const syncSingle = computeSingleFighterTelemetry(FIGHTER_MAP.ohma, subset, 4, 'single-seed');
    const runner = createSingleFighterTelemetryRunner(FIGHTER_MAP.ohma, subset, 4, 'single-seed');
    while (!runner.step(1)) {
      // step opponent by opponent
    }
    const chunkSingle = runner.finalize();
    expect(chunkSingle).toEqual(syncSingle);

    expect(syncSingle.totalBattles).toBe(12);
    expect(syncSingle.opponentBreakdown).toHaveLength(3);
    expect(syncSingle.opponentBreakdown.some((o) => o.opponentId === 'ohma')).toBe(false);
    expect(syncSingle.profile.matches).toBe(12);
  });

  it('simulates multi-tournament Monte Carlo stats accurately and deterministically', () => {
    const pool = CANONICAL_KAT_32_IDS.slice(0, 8);
    const opts = {
      poolIds: pool,
      bracketSize: 8 as const,
      runs: 12,
      baseSeed: 'monte-test',
      fighterMap: FIGHTER_MAP,
    };
    const syncRes = simulateManyTournaments(opts);
    const runner = createMultiTournamentRunner(opts);
    while (!runner.step(5)) {
      // step in chunks
    }
    const chunkRes = runner.finalize();
    expect(chunkRes).toEqual(syncRes);

    const sumChamps = syncRes.entries.reduce((s, e) => s + e.championships, 0);
    const sumFinals = syncRes.entries.reduce((s, e) => s + e.finalsCount, 0);
    const sumSemis = syncRes.entries.reduce((s, e) => s + e.semifinalsCount, 0);
    const sumR1Exits = syncRes.entries.reduce((s, e) => s + e.round1ExitCount, 0);

    expect(syncRes.battleDamage).toBe(false);
    expect(sumChamps).toBe(12);
    expect(sumFinals).toBe(24);
    expect(sumSemis).toBe(48);
    expect(sumR1Exits).toBe(48);

    const dmgRes1 = simulateManyTournaments({ ...opts, battleDamage: true });
    const dmgRes2 = simulateManyTournaments({ ...opts, battleDamage: true });
    expect(dmgRes1.battleDamage).toBe(true);
    expect(dmgRes1).toEqual(dmgRes2);
    expect(dmgRes1.entries.reduce((s, e) => s + e.championships, 0)).toBe(12);
    expect(dmgRes1.entries.reduce((s, e) => s + e.finalsCount, 0)).toBe(24);
    expect(dmgRes1.entries.reduce((s, e) => s + e.semifinalsCount, 0)).toBe(48);
    expect(dmgRes1.entries.reduce((s, e) => s + e.round1ExitCount, 0)).toBe(48);
  });

  it('exports battle, tournament, and telemetry reports in Anke, Markdown, CSV, and JSON formats', () => {
    const state = new BattleEngine(FIGHTER_MAP.wakatsuki, FIGHTER_MAP.julius, 'rep-seed').runFullBattle(60);
    const ankeBattle = exportBattleReport(state, 'rep-seed', 'anke');
    const mdBattle = exportBattleReport(state, 'rep-seed', 'markdown');
    const jsonBattle = JSON.parse(exportBattleReport(state, 'rep-seed', 'json'));

    expect(ankeBattle).toContain('【平行世界的拳愿淘汰赛 · 安科战报】');
    expect(ankeBattle).toContain('若槻 武士');
    expect(mdBattle).toContain('# 战报：若槻 武士 VS 尤里乌斯·莱因哈特');
    expect(jsonBattle.schemaVersion).toBe('1.0');
    expect(jsonBattle.kind).toBe('kengan_anke_single_battle');
    expect(Array.isArray(jsonBattle.events)).toBe(true);

    const bracket = simulateTournamentAll(
      createTournamentBracket(STARTER_FIGHTERS.slice(0, 4).map((f) => f.id), 4, 'tr-seed'),
      FIGHTER_MAP,
    );
    const ankeTourney = exportTournamentReport(bracket, FIGHTER_MAP, 'anke', {
      includeFinalFullLog: true,
    });
    const mdTourney = exportTournamentReport(bracket, FIGHTER_MAP, 'markdown', {
      includeFinalFullLog: true,
    });
    const jsonTourney = JSON.parse(
      exportTournamentReport(bracket, FIGHTER_MAP, 'json', { includeFinalFullLog: true }),
    );

    expect(ankeTourney).toContain('4人淘汰赛战报');
    expect(mdTourney).toContain('# 4人淘汰赛战报');
    expect(jsonTourney.kind).toBe('kengan_anke_tournament');
    expect(jsonTourney.finalBattle?.kind).toBe('kengan_anke_single_battle');

    const subset = [FIGHTER_MAP.ohma, FIGHTER_MAP.kanoh, FIGHTER_MAP.kuroki, FIGHTER_MAP.adam];
    const matrix = computeMatchupMatrix(subset, 4, 'exp-mat');
    const rosterJson = JSON.parse(
      exportRosterTelemetry(matrix, 'json', { includePairwiseMatrix: true }),
    );
    const rosterCsv = exportRosterTelemetry(matrix, 'csv').replace(/^\uFEFF/, '').trim();
    const rosterMd = exportRosterTelemetry(matrix, 'markdown');

    expect(rosterJson.schemaVersion).toBe('1.0');
    expect(rosterJson.kind).toBe('kengan_anke_roster_telemetry');
    expect(rosterJson.fighters).toHaveLength(4);
    expect(rosterJson.pairwiseWinRateMatrix).toBeDefined();
    expect(rosterCsv.split('\n')).toHaveLength(5);
    expect(rosterMd).toContain('## 自动异常与平衡诊断');
    expect(rosterMd).toContain('## 全员核心战斗指标总表');

    const single = computeSingleFighterTelemetry(FIGHTER_MAP.ohma, subset, 4, 'exp-single');
    const singleJson = JSON.parse(exportSingleFighterTelemetry(single, 'json'));
    const singleCsv = exportSingleFighterTelemetry(single, 'csv').replace(/^\uFEFF/, '').trim();
    const singleMd = exportSingleFighterTelemetry(single, 'markdown');

    expect(singleJson.kind).toBe('kengan_anke_single_fighter_telemetry');
    expect(singleJson.opponentBreakdown).toHaveLength(3);
    expect(singleCsv.split('\n')).toHaveLength(4);
    expect(singleMd).toContain('## 逐技能发动与输出明细');
    expect(singleMd).toContain('## 全对手对位胜率表');
  });
});
