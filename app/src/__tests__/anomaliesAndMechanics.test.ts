import { describe, expect, test } from 'vitest';
import {
  MatchAnomalyCollector,
  aggregateMatchupsByMechanicTags,
  computeSingleFighterTelemetry,
  replayAndVerifyAnomaly,
  runSingleFighterBalanceExperiment,
} from '../engine';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';
import { MECHANIC_TAG_LIST, getFighterMetadata } from '../fighters/metadata';

describe('A4 典型战报与异常样本索引及回放校验', () => {
  test('批量模拟采集有限容量回放索引，支持按需回放并核对一致与不一致场景', () => {
    const res = runSingleFighterBalanceExperiment(
      {
        targetId: 'fei',
        opponentIds: ['ohma', 'wakatsuki', 'kuroki', 'adam'],
        matchesPerOpponent: 6,
        seed: 'a4-test-1',
        codeVersion: 'v1-abc',
        maxAnomaliesPerCategory: 3,
      },
      FIGHTER_MAP,
      STARTER_FIGHTERS,
    );

    expect(res.anomalies).toBeDefined();
    const cats = res.anomalies!.categories;
    expect(res.anomalies!.maxPerCategory).toBe(3);

    for (const list of Object.values(cats)) {
      expect(list.length).toBeLessThanOrEqual(3);
    }
    expect(cats.longest_match.length).toBeGreaterThan(0);
    // 同分按 globalIndex 稳定排序
    for (let i = 1; i < cats.longest_match.length; i++) {
      const prev = cats.longest_match[i - 1];
      const curr = cats.longest_match[i];
      expect(prev.metricValue).toBeGreaterThanOrEqual(curr.metricValue);
      if (prev.metricValue === curr.metricValue) {
        expect(prev.globalIndex).toBeLessThan(curr.globalIndex);
      }
    }

    // 正常回放核对完全一致
    const sample = cats.fastest_win[0] ?? cats.longest_match[0];
    const okVerify = replayAndVerifyAnomaly(sample, FIGHTER_MAP, 'v1-abc');
    expect(okVerify.matched).toBe(true);
    expect(okVerify.versionChanged).toBe(false);
    expect(okVerify.diffs).toHaveLength(0);

    // 版本变化提示
    const verVerify = replayAndVerifyAnomaly(sample, FIGHTER_MAP, 'v2-def');
    expect(verVerify.matched).toBe(true);
    expect(verVerify.versionChanged).toBe(true);
    expect(verVerify.diffs.some((d) => d.includes('代码版本已变化'))).toBe(true);

    // 预期结果被篡改时保留原摘要并报告差异
    const tampered = {
      ...sample,
      expected: {
        ...sample.expected,
        turns: sample.expected.turns + 99,
      },
    };
    const diffVerify = replayAndVerifyAnomaly(tampered, FIGHTER_MAP, 'v1-abc');
    expect(diffVerify.matched).toBe(false);
    expect(diffVerify.diffs.some((d) => d.includes('回合数不一致'))).toBe(true);
    expect(diffVerify.entry.expected.turns).toBe(sample.expected.turns + 99);
  });

  test('MatchAnomalyCollector 可直接挂接在 computeSingleFighterTelemetry 回调上', () => {
    const collector = new MatchAnomalyCollector({ maxPerCategory: 2, codeVersion: 'direct-test' });
    computeSingleFighterTelemetry(
      FIGHTER_MAP.ohma,
      [FIGHTER_MAP.adam, FIGHTER_MAP.rihito],
      4,
      'a4-hook-1',
      {
        onBattleComplete: (ev) => collector.observe(ev),
      },
    );
    const index = collector.finalize();
    expect(index.categories.longest_match.length).toBeLessThanOrEqual(2);
    expect(index.categories.rare_skill_trigger.length).toBeGreaterThan(0);
  });
});

describe('A5 机制标签对位汇总', () => {
  test('按共享角色资料分组汇总，允许一对手多标签、统计未标注人数并保留逐人明细', () => {
    const report = aggregateMatchupsByMechanicTags(
      [
        { opponentId: 'ohma', name: '十鬼蛇 王马', wins: 3, losses: 1, draws: 0, total: 4, avgTurns: 6.5 },
        { opponentId: 'wakatsuki', name: '若槻 武士', wins: 2, losses: 2, draws: 0, total: 4, avgTurns: 7.0 },
        { opponentId: 'untagged_dummy', name: '未标注测试角色', wins: 1, losses: 0, draws: 1, total: 2, avgTurns: 5.0 },
      ],
      MECHANIC_TAG_LIST,
      (id) => getFighterMetadata(id)?.mechanicTags,
    );

    expect(report.totalOpponents).toBe(3);
    expect(report.untaggedCount).toBe(1);
    expect(report.untaggedMembers[0].opponentId).toBe('untagged_dummy');
    expect(report.overlapNote).toContain('不可直接相加');
    expect(report.capabilityNote).toContain('具备该机制能力');

    // ohma 同时具有 safeguard / counter / form_change / grapple / self_damage
    const safeguardGroup = report.groups.find((g) => g.tagId === 'safeguard');
    const counterGroup = report.groups.find((g) => g.tagId === 'counter');
    expect(safeguardGroup?.members.some((m) => m.opponentId === 'ohma')).toBe(true);
    expect(counterGroup?.members.some((m) => m.opponentId === 'ohma')).toBe(true);
    expect(safeguardGroup?.wilson95).not.toBeNull();
  });
});
