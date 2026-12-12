import { useMemo, useState } from 'react';
import {
  ANOMALY_CATEGORY_LABELS,
  aggregateMatchupsByMechanicTags,
  formatDeltaPp,
  formatPctOrDash,
  formatWilsonRange,
  replayAndVerifyAnomaly,
} from '../engine';
import type {
  AnomalyCategory,
  MatchAnomalyIndex,
  ReplayAnomalyEntry,
  ReplayVerificationResult,
  SingleFighterTelemetryResult,
} from '../engine';
import { FIGHTER_MAP } from '../fighters';
import { MECHANIC_TAG_LIST, getFighterMetadata } from '../fighters/metadata';
import { SKILL_CAT_LABELS } from './BattleShared';

export interface BalanceInsightsPanelProps {
  result: SingleFighterTelemetryResult;
  poolLabel?: string;
  anomalies?: MatchAnomalyIndex | null;
  onJumpToMatch?: (fighterAId: string, fighterBId: string, seed?: string) => void;
}

const ANOMALY_ORDER: AnomalyCategory[] = [
  'fastest_win',
  'longest_match',
  'lowest_hp_win',
  'biggest_comeback',
  'core_skill_unused_loss',
  'rare_skill_trigger',
  'fatal_self_damage_loss',
];

export function BalanceInsightsPanel({
  result,
  poolLabel,
  anomalies,
  onJumpToMatch,
}: BalanceInsightsPanelProps) {
  const [expandedTagId, setExpandedTagId] = useState<string | null>(null);
  const [activeAnomalyCat, setActiveAnomalyCat] = useState<AnomalyCategory>('fastest_win');
  const [replayVerify, setReplayVerify] = useState<ReplayVerificationResult | null>(null);

  const p = result.profile;

  const mechanicReport = useMemo(() => {
    return aggregateMatchupsByMechanicTags(
      result.opponentBreakdown.map((o) => ({
        opponentId: o.opponentId,
        name: o.name,
        wins: o.wins,
        losses: o.losses,
        draws: o.draws,
        total: o.total,
        avgTurns: o.avgTurns,
      })),
      MECHANIC_TAG_LIST,
      (id) => getFighterMetadata(id)?.mechanicTags,
    );
  }, [result.opponentBreakdown]);

  const handleVerifyReplay = (entry: ReplayAnomalyEntry) => {
    try {
      const res = replayAndVerifyAnomaly(entry, FIGHTER_MAP);
      setReplayVerify(res);
    } catch (err) {
      setReplayVerify(null);
      console.error(err);
    }
  };

  return (
    <div className="balance-insights-stack" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
      {/* A2 样本可信度与站位分布 */}
      <div className="panel" style={{ padding: '12px' }}>
        <div className="panel-header" style={{ marginBottom: '8px' }}>
          <h4>样本可信度与站位分布</h4>
          <span className="subtitle">
            {poolLabel ? `对手池：${poolLabel} · ` : ''}
            {result.opponentBreakdown.length} 名对手等权 × {result.matchesPerOpponent} 局 = {result.totalBattles} 局
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px', fontSize: '0.88rem' }}>
          <div className="kpi-card">
            <span className="kpi-label">总胜率 & 95% Wilson</span>
            <strong>{formatPctOrDash(p.matches > 0 ? (p.wins / p.matches) * 100 : null)}</strong>
            <span className="kpi-sub">
              {formatWilsonRange(result.wilson95)} · {p.wins}胜 {p.losses}负 {p.draws}平
            </span>
          </div>
          {result.sideA && result.sideB && (
            <div className="kpi-card">
              <span className="kpi-label">A / B 站位胜率</span>
              <strong>
                A {formatPctOrDash(result.sideA.winRatePct)} / B {formatPctOrDash(result.sideB.winRatePct)}
              </strong>
              <span className="kpi-sub">
                A侧 {result.sideA.total} 局 · B侧 {result.sideB.total} 局 · 差 {formatDeltaPp(result.sideDiffPp)}
              </span>
            </div>
          )}
          <div className="kpi-card">
            <span className="kpi-label">回合均值 / 中位数</span>
            <strong>
              {result.turnStats?.mean ?? p.avgTurns}T / {result.turnStats?.median ?? '—'}T
            </strong>
            <span className="kpi-sub">
              范围 {result.turnStats?.min ?? '—'}T ~ {result.turnStats?.max ?? '—'}T
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">败局原因细分</span>
            <strong>
              击倒 {p.defeatCauses.opponentKo} / 自伤 {p.defeatCauses.fatalSelfDamage} / 期限 {p.defeatCauses.deadlineExpired}
            </strong>
            <span className="kpi-sub">
              致命自伤占败局 {formatPctOrDash(p.defeatCauses.fatalSelfDamageLossRatePct)} · 含普通自伤败局 {p.defeatCauses.lossesWithOrdinarySelfDamage}
            </span>
          </div>
        </div>
        <p className="subtitle" style={{ marginTop: '6px', marginBottom: 0 }}>
          注：95% Wilson 区间仅描述抽样波动，不构成版本改动因果证明；平局计入总场次分母并单独列示。
        </p>
      </div>

      {/* A3 技能漏斗与形态覆盖率 */}
      {p.perSkillStats.length > 0 && (
        <div className="panel" style={{ padding: '12px' }}>
          <div className="panel-header" style={{ marginBottom: '8px' }}>
            <h4>技能执行漏斗与形态覆盖（A3）</h4>
            <span className="subtitle">
              基于真实执行路径记账 · 多段按单次执行去重
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', fontSize: '0.84rem' }}>
              <thead>
                <tr>
                  <th>技能</th>
                  <th>可用局率</th>
                  <th>可用后出手率</th>
                  <th>封锁 / 执行</th>
                  <th>察觉识破率 (免察/取消)</th>
                  <th>正伤 / 有效率</th>
                  <th>归属伤害 (占比)</th>
                  <th>未执行败局</th>
                </tr>
              </thead>
              <tbody>
                {p.perSkillStats.map((sk) => (
                  <tr key={sk.skillId}>
                    <td>
                      <strong>{sk.name}</strong>{' '}
                      <span className="subtitle">({SKILL_CAT_LABELS[sk.category]})</span>
                    </td>
                    <td>
                      {formatPctOrDash(sk.readyMatchRatePct)}
                      {sk.firstReadyTurnStats.median !== null ? ` (中位T${sk.firstReadyTurnStats.median})` : ''}
                    </td>
                    <td>
                      {formatPctOrDash(sk.executeGivenReadyRatePct)}
                      {sk.firstExecutedTurnStats.median !== null ? ` (中位T${sk.firstExecutedTurnStats.median})` : ''}
                    </td>
                    <td>
                      {sk.blockedCount} / {sk.executedCount}
                    </td>
                    <td>
                      {formatPctOrDash(sk.perceivedRatePct)} ({sk.perceptionBypassedCount}/{sk.damageCancelledCount})
                    </td>
                    <td>
                      {sk.positiveDamageRatePct !== null
                        ? formatPctOrDash(sk.positiveDamageRatePct)
                        : `${formatPctOrDash(sk.effectSuccessRatePct)} (辅)`}
                    </td>
                    <td>
                      {sk.totalDamage} ({formatPctOrDash(sk.damageShareOfTotalPct)})
                    </td>
                    <td>{sk.lossesNeverExecuted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.unattributedSkillDamageTotal > 0 && (
            <p className="subtitle" style={{ marginTop: '6px', marginBottom: 0 }}>
              无法归属到具体技能 ID 的技能伤害：{p.unattributedSkillDamageTotal}（场均 {p.avgUnattributedSkillDamagePerMatch}）
            </p>
          )}
          {p.untrackedSkills.length > 0 && (
            <p className="subtitle" style={{ marginTop: '4px', marginBottom: 0 }}>
              未纳入主动台账的被动/派生技：{p.untrackedSkills.map((u) => u.name).join('、')}
            </p>
          )}

          {p.formStats.length > 0 && (
            <div style={{ marginTop: '10px' }}>
              <strong style={{ fontSize: '0.86rem' }}>形态开启与回合末覆盖率</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                {p.formStats.map((f) => (
                  <span key={f.formKey} className="diag-pill">
                    【{f.label}】开启率 {formatPctOrDash(f.activationRatePct)} ({f.matchesActivated}局 · 首次中位
                    {f.firstActiveTurnStats.median !== null ? ` T${f.firstActiveTurnStats.median}` : ' —'}) · 回合末覆盖率{' '}
                    {formatPctOrDash(f.coverageRatePct)} ({f.activeSnapshots}/{f.totalSnapshots})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* A5 机制对位汇总 */}
      <div className="panel" style={{ padding: '12px' }}>
        <div className="panel-header" style={{ marginBottom: '8px' }}>
          <h4>机制标签对位汇总（A5）</h4>
          <span className="subtitle">
            共 {mechanicReport.totalOpponents} 名对手 · 未标注 {mechanicReport.untaggedCount} 人
          </span>
        </div>
        <p className="subtitle" style={{ marginTop: 0, marginBottom: '8px' }}>
          {mechanicReport.overlapNote} {mechanicReport.capabilityNote}
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%', fontSize: '0.84rem' }}>
            <thead>
              <tr>
                <th>机制标签</th>
                <th>对手数</th>
                <th>样本局数</th>
                <th>战绩 (胜-负-平)</th>
                <th>胜率 & 95% Wilson</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {mechanicReport.groups.map((g) => {
                const isOpen = expandedTagId === g.tagId;
                return (
                  <tr key={g.tagId}>
                    <td title={g.description}>
                      <strong>{g.label}</strong>
                    </td>
                    <td>{g.memberCount}</td>
                    <td>{g.totalMatches}</td>
                    <td>
                      {g.wins}-{g.losses}-{g.draws}
                    </td>
                    <td>
                      {formatPctOrDash(g.winRatePct)} {formatWilsonRange(g.wilson95)}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary btn-xs"
                        onClick={() => setExpandedTagId(isOpen ? null : g.tagId)}
                      >
                        {isOpen ? '收起成员' : '展开成员'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {expandedTagId && (
          <div style={{ marginTop: '8px', padding: '8px', borderRadius: '6px', background: 'var(--bg-subtle, rgba(128,128,128,0.08))' }}>
            {(() => {
              const g = mechanicReport.groups.find((x) => x.tagId === expandedTagId);
              if (!g) return null;
              return (
                <>
                  <div style={{ fontWeight: 600, marginBottom: '6px', fontSize: '0.85rem' }}>
                    【{g.label}】成员明细（{g.memberCount} 人）— {g.description}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '6px', fontSize: '0.82rem' }}>
                    {g.members.map((m) => (
                      <div key={m.opponentId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span>
                          {m.name}：{m.wins}W-{m.losses}L-{m.draws}D ({formatPctOrDash(m.winRatePct)})
                        </span>
                        {onJumpToMatch && (
                          <button
                            type="button"
                            className="btn-secondary btn-xs"
                            onClick={() => onJumpToMatch(result.fighterId, m.opponentId)}
                          >
                            对决
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>

      {/* A4 典型战报与异常样本索引 */}
      {anomalies && (
        <div className="panel" style={{ padding: '12px' }}>
          <div className="panel-header" style={{ marginBottom: '8px' }}>
            <h4>典型战报与异常样本（A4）</h4>
            <span className="subtitle">每类最多保留 {anomalies.maxPerCategory} 条轻量回放索引</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
            {ANOMALY_ORDER.map((cat) => {
              const cnt = anomalies.categories[cat]?.length ?? 0;
              return (
                <button
                  key={cat}
                  type="button"
                  className={activeAnomalyCat === cat ? 'btn-primary btn-xs' : 'btn-secondary btn-xs'}
                  onClick={() => {
                    setActiveAnomalyCat(cat);
                    setReplayVerify(null);
                  }}
                >
                  {ANOMALY_CATEGORY_LABELS[cat]} ({cnt})
                </button>
              );
            })}
          </div>
          {(anomalies.categories[activeAnomalyCat] ?? []).length === 0 ? (
            <p className="subtitle" style={{ margin: 0 }}>当前样本中无此类异常对局。</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.84rem' }}>
              {anomalies.categories[activeAnomalyCat].map((entry, idx) => (
                <div
                  key={`${entry.seed}-${idx}`}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    background: 'var(--bg-subtle, rgba(128,128,128,0.08))',
                  }}
                >
                  <span>
                    <strong>#{idx + 1}</strong> vs {entry.opponentName} [{entry.targetSide}侧] ·{' '}
                    {entry.metricLabel}: <strong>{entry.metricValue}</strong>
                    {entry.detailNote ? ` (${entry.detailNote})` : ''} · 预期 {entry.expected.turns}T / HP{' '}
                    {entry.expected.finalHpA}:{entry.expected.finalHpB}
                  </span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn-secondary btn-xs"
                      onClick={() => handleVerifyReplay(entry)}
                    >
                      核对回放
                    </button>
                    {onJumpToMatch && (
                      <button
                        type="button"
                        className="btn-primary btn-xs"
                        onClick={() => onJumpToMatch(entry.fighterAId, entry.fighterBId, entry.seed)}
                      >
                        擂台打开
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {replayVerify && (
            <div
              style={{
                marginTop: '8px',
                padding: '8px',
                borderRadius: '6px',
                fontSize: '0.83rem',
                border: `1px solid ${replayVerify.matched ? 'var(--accent, #2e7d32)' : '#c62828'}`,
              }}
            >
              <strong>
                {replayVerify.matched ? '回放校验通过（与原摘要完全一致）' : '回放校验发现差异（保留原摘要）'}
              </strong>
              <div>
                种子：<code>{replayVerify.entry.seed}</code> · 实测胜者：{replayVerify.replayedState.winner ?? 'draw'} ·{' '}
                {replayVerify.replayedState.turn}T · 终局 HP A={replayVerify.replayedState.fighters.A.hp} / B=
                {replayVerify.replayedState.fighters.B.hp}
              </div>
              {replayVerify.diffs.length > 0 && (
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                  {replayVerify.diffs.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
