import { describe, expect, test } from 'vitest';
import {
  BALANCE_SCHEMA_VERSION,
  CANONICAL_KAT_32_IDS,
  buildSideOutcomeStats,
  compareBalanceResults,
  computeSingleFighterTelemetry,
  computeTurnDistribution,
  computeWilsonInterval,
  computeWinRateDeltaPp,
  computeWinRatePct,
  formatComparisonReport,
  normalizeBalanceResult,
  resolveBalancePool,
  runSingleFighterBalanceExperiment,
} from '../engine';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';

describe('A2 样本可信度纯统计函数', () => {
  test('零样本与非法输入返回 null', () => {
    expect(computeWinRatePct(0, 0)).toBeNull();
    expect(computeWilsonInterval(0, 0)).toBeNull();
    expect(computeWilsonInterval(-1, 10)).toBeNull();
    expect(computeWilsonInterval(11, 10)).toBeNull();
    expect(computeWinRateDeltaPp(0, 0, 5, 10)).toBeNull();
    expect(computeTurnDistribution([])).toEqual({
      count: 0,
      mean: null,
      median: null,
      min: null,
      max: null,
    });
    const zeroSide = buildSideOutcomeStats({ wins: 0, losses: 0, draws: 0, total: 0 });
    expect(zeroSide.winRateRaw).toBeNull();
    expect(zeroSide.winRatePct).toBeNull();
    expect(zeroSide.wilson95).toBeNull();
  });

  test('全胜、全败、混有平局与奇数场次边界', () => {
    const allWin = computeWilsonInterval(10, 10)!;
    expect(allWin.upper).toBe(1);
    expect(allWin.lower).toBeGreaterThan(0.7);
    expect(allWin.lower).toBeLessThan(1);

    const allLoss = computeWilsonInterval(0, 10)!;
    expect(allLoss.lower).toBe(0);
    expect(allLoss.upper).toBeGreaterThan(0);
    expect(allLoss.upper).toBeLessThan(0.35);

    // 混有平局：wins=3, losses=1, draws=1, total=5 => 胜率 = 3/5 = 60%
    const withDraws = buildSideOutcomeStats({ wins: 3, losses: 1, draws: 1, total: 5 });
    expect(withDraws.winRatePct).toBe(60);
    expect(withDraws.draws).toBe(1);
    expect(withDraws.wilson95).not.toBeNull();
    expect(withDraws.wilson95!.lowerPct).toBeLessThan(60);
    expect(withDraws.wilson95!.upperPct).toBeGreaterThan(60);

    // 奇数与偶数长度中位数
    expect(computeTurnDistribution([10, 4, 7])).toEqual({
      count: 3,
      mean: 7,
      median: 7,
      min: 4,
      max: 10,
    });
    expect(computeTurnDistribution([10, 4, 7, 8])).toEqual({
      count: 4,
      mean: 7.25,
      median: 7.5,
      min: 4,
      max: 10,
    });
  });
});

describe('A1 单人平衡性实验与双版本对比', () => {
  test('kat32 池内外人数正确（池外 32 人，池内 31 人）且与 kengan 池区分', () => {
    const outPool = resolveBalancePool({
      targetId: 'fei',
      pool: 'kat32',
      fighterMap: FIGHTER_MAP,
      allFighters: STARTER_FIGHTERS,
    });
    expect(CANONICAL_KAT_32_IDS).not.toContain('fei');
    expect(outPool.opponents).toHaveLength(32);
    expect(outPool.poolId).toBe('kat32');

    const inPool = resolveBalancePool({
      targetId: 'ohma',
      pool: 'kat32',
      fighterMap: FIGHTER_MAP,
      allFighters: STARTER_FIGHTERS,
    });
    expect(CANONICAL_KAT_32_IDS).toContain('ohma');
    expect(inPool.opponents).toHaveLength(31);
    expect(inPool.opponents.some((o) => o.id === 'ohma')).toBe(false);

    const kenganPool = resolveBalancePool({
      targetId: 'fei',
      pool: 'kengan',
      fighterMap: FIGHTER_MAP,
      allFighters: STARTER_FIGHTERS,
    });
    expect(kenganPool.poolId).toBe('kengan');
    expect(kenganPool.poolLabel).not.toBe(outPool.poolLabel);
  });

  test('非法参数校验：未知 ID、重复项、空池、非法场次', () => {
    expect(() =>
      resolveBalancePool({
        targetId: 'not_exist',
        pool: 'kat32',
        fighterMap: FIGHTER_MAP,
        allFighters: STARTER_FIGHTERS,
      }),
    ).toThrow(/未知的目标角色/);

    expect(() =>
      resolveBalancePool({
        targetId: 'fei',
        opponentIds: ['ohma', 'ohma'],
        fighterMap: FIGHTER_MAP,
        allFighters: STARTER_FIGHTERS,
      }),
    ).toThrow(/重复/);

    expect(() =>
      resolveBalancePool({
        targetId: 'fei',
        opponentIds: ['fei'],
        fighterMap: FIGHTER_MAP,
        allFighters: STARTER_FIGHTERS,
      }),
    ).toThrow(/对手池为空/);

    expect(() =>
      runSingleFighterBalanceExperiment(
        {
          targetId: 'fei',
          opponentIds: ['ohma'],
          matchesPerOpponent: 0,
          seed: 's1',
        },
        FIGHTER_MAP,
        STARTER_FIGHTERS,
      ),
    ).toThrow(/正整数/);
  });

  test('同版本同配置重复运行一致、自比差值为零、与页面 runner 原始计数完全一致', () => {
    const oppIds = ['ohma', 'kanoh', 'kuroki', 'wakatsuki'];
    const r1 = runSingleFighterBalanceExperiment(
      {
        targetId: 'fei',
        opponentIds: oppIds,
        matchesPerOpponent: 7, // 奇数场次：A 侧 4 局，B 侧 3 局
        seed: 'lab01',
        includeMatchSummaries: true,
        experimentName: 'run-1',
        generatedAt: '2026-01-01T00:00:00.000Z',
        codeVersion: 'abc1234',
      },
      FIGHTER_MAP,
      STARTER_FIGHTERS,
    );
    const r2 = runSingleFighterBalanceExperiment(
      {
        targetId: 'fei',
        opponentIds: oppIds,
        matchesPerOpponent: 7,
        seed: 'lab01',
        includeMatchSummaries: true,
        experimentName: 'run-2',
        generatedAt: '2026-01-02T00:00:00.000Z',
        codeVersion: 'def5678',
      },
      FIGHTER_MAP,
      STARTER_FIGHTERS,
    );

    expect(r1.schemaVersion).toBe(BALANCE_SCHEMA_VERSION);
    expect(r1.config.totalBattles).toBe(28);
    // 奇数场次换边：每个对手 4 局 A 侧、3 局 B 侧
    expect(r1.summary.sideA.total).toBe(16);
    expect(r1.summary.sideB.total).toBe(12);
    expect(r1.summary.total.wins).toBe(r1.summary.sideA.wins + r1.summary.sideB.wins);
    expect(r1.summary.total.losses).toBe(r1.summary.sideA.losses + r1.summary.sideB.losses);
    expect(r1.summary.total.draws).toBe(r1.summary.sideA.draws + r1.summary.sideB.draws);

    // 排除 meta 与 anomalies 中的 codeVersion 元信息后完全一致
    const stripMeta = (res: typeof r1) => ({
      ...res,
      meta: undefined,
      anomalies: res.anomalies
        ? {
            ...res.anomalies,
            categories: Object.fromEntries(
              Object.entries(res.anomalies.categories).map(([k, arr]) => [
                k,
                arr.map((item) => ({ ...item, codeVersion: '' })),
              ]),
            ),
          }
        : undefined,
    });
    expect(stripMeta(r1)).toEqual(stripMeta(r2));

    // 与页面直接调用的 computeSingleFighterTelemetry 原始计数完全一致
    const uiRes = computeSingleFighterTelemetry(
      FIGHTER_MAP.fei,
      oppIds.map((id) => FIGHTER_MAP[id]),
      7,
      'lab01',
    );
    expect(r1.summary.total.wins).toBe(uiRes.profile.wins);
    expect(r1.summary.total.losses).toBe(uiRes.profile.losses);
    expect(r1.summary.total.draws).toBe(uiRes.profile.draws);
    expect(r1.summary.sideA.wins).toBe(uiRes.sideA?.wins);
    expect(r1.summary.sideB.wins).toBe(uiRes.sideB?.wins);

    // 文件自比：版本不同允许比较，所有差值为零
    const selfCmp = compareBalanceResults(r1, r2);
    expect(selfCmp.compatible).toBe(true);
    expect(selfCmp.overall?.deltaWinRatePp).toBe(0);
    expect(selfCmp.overall?.deltaWins).toBe(0);
    expect(selfCmp.overall?.deltaLosses).toBe(0);
    expect(selfCmp.overall?.deltaDraws).toBe(0);
    expect(selfCmp.sides?.sideA.deltaWinRatePp).toBe(0);
    expect(selfCmp.sides?.sideB.deltaWinRatePp).toBe(0);
    expect(selfCmp.matchFlips?.winToLoss).toBe(0);
    expect(selfCmp.matchFlips?.lossToWin).toBe(0);
    expect(selfCmp.matchFlips?.involvingDraw).toBe(0);
    expect(selfCmp.matchFlips?.unchanged).toBe(28);
  });

  test('样本不一致时停止直接配对；显式 --common-only 仅比较共同样本并显示剔除数', () => {
    const base = runSingleFighterBalanceExperiment(
      {
        targetId: 'fei',
        opponentIds: ['ohma', 'kanoh', 'kuroki'],
        matchesPerOpponent: 4,
        seed: 'lab02',
        includeMatchSummaries: true,
      },
      FIGHTER_MAP,
      STARTER_FIGHTERS,
    );
    const cand = runSingleFighterBalanceExperiment(
      {
        targetId: 'fei',
        opponentIds: ['ohma', 'kanoh', 'wakatsuki'],
        matchesPerOpponent: 4,
        seed: 'lab02',
        includeMatchSummaries: true,
      },
      FIGHTER_MAP,
      STARTER_FIGHTERS,
    );

    const strictCmp = compareBalanceResults(base, cand);
    expect(strictCmp.compatible).toBe(false);
    expect(strictCmp.mismatches.length).toBeGreaterThan(0);

    const commonCmp = compareBalanceResults(base, cand, { commonOnly: true });
    expect(commonCmp.compatible).toBe(true);
    expect(commonCmp.usedCommonSubset).toBe(true);
    expect(commonCmp.excludedOpponentsBaseline).toEqual(['kuroki']);
    expect(commonCmp.excludedOpponentsCandidate).toEqual(['wakatsuki']);
    expect(commonCmp.excludedMatchesBaseline).toBe(4);
    expect(commonCmp.excludedMatchesCandidate).toBe(4);
    expect(commonCmp.opponents).toHaveLength(2);
    expect(formatComparisonReport(commonCmp)).toContain('共同样本子集比较');
  });

  test('兼容旧版本缺失字段并标记为未知', () => {
    const legacy = {
      fighterId: 'fei',
      matchesPerOpponent: 2,
      baseSeed: 'old01',
      opponentBreakdown: [
        { opponentId: 'ohma', name: '十鬼蛇 王马', style: 'hybrid', wins: 1, losses: 1, draws: 0, total: 2, winRate: 50, avgTurns: 8 },
      ],
    };
    const norm = normalizeBalanceResult(legacy);
    expect(norm.config.targetId).toBe('fei');
    expect(norm.config.seedAlgorithm).toBe('未知');
    expect(norm.config.swapPolicy).toBe('未知');
    expect(norm.meta.codeVersion).toBe('未知');
    expect(norm.missingFields.length).toBeGreaterThan(0);
  });
});
