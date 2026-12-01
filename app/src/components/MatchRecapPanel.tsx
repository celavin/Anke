import { useMemo, useState } from 'react';
import { exportBattleReport, summarizeBattle } from '../engine';
import type { ReportFormat, SideRecap } from '../engine';
import type { BattleState } from '../engine/types';
import { STYLE_LABELS, copyTextToClipboard, downloadTextFile } from './BattleShared';

const SOURCE_COLORS: Record<'normal' | 'skill' | 'grapple' | 'other', string> = {
  normal: 'seg-normal',
  skill: 'seg-skill',
  grapple: 'seg-grapple',
  other: 'seg-other',
};

const HIGHLIGHT_BADGES: Record<string, string> = {
  crit: '大成功',
  fumble: '大失败',
  limb_break: '肢体破坏',
  ko: '终结',
  clutch: '关键转折',
};

function SideRecapCard({
  recap,
  isWinner,
  turns,
}: {
  recap: SideRecap;
  isWinner: boolean;
  turns: number;
}) {
  const s = recap.stats;
  const safeTurns = Math.max(1, turns);
  const activeBreakdown = recap.damageBreakdown.filter((seg) => seg.amount > 0);
  const totalMitigated = s.armorAbsorbed + s.passiveMitigated;
  const hpHealed = Math.max(0, recap.finalHp + s.totalDamageTaken - recap.maxHp);

  const dynamicTags: Array<{ label: string; tone: string }> = [];
  if (hpHealed > 0) dynamicTags.push({ label: `回复 +${hpHealed}`, tone: 'tone-heal' });
  if (s.selfDamageTaken > 0) dynamicTags.push({ label: `自伤 -${s.selfDamageTaken}`, tone: 'tone-self' });
  if (s.lethalSaves > 0) dynamicTags.push({ label: `濒死续命 ${s.lethalSaves}次`, tone: 'tone-gold' });
  if (s.dodges > 0) dynamicTags.push({ label: `回避 ${s.dodges}`, tone: 'tone-heal' });
  if (s.crits > 0) dynamicTags.push({ label: `大成 ${s.crits}`, tone: 'tone-gold' });
  if (s.fumbles > 0) dynamicTags.push({ label: `大败 ${s.fumbles}`, tone: 'tone-self' });
  if (s.counterAttacks > 0) dynamicTags.push({ label: `反击 ${s.counterAttacks}`, tone: 'tone-info' });
  if (s.stunsInflicted > 0) dynamicTags.push({ label: `致晕 ${s.stunsInflicted}`, tone: 'tone-info' });
  if (s.limbBreaksInflicted > 0) dynamicTags.push({ label: `肢破 ${s.limbBreaksInflicted}`, tone: 'tone-warn' });
  if (s.grapplesInitiated > 0) dynamicTags.push({ label: `组技 ${s.grapplesInitiated}`, tone: 'tone-purple' });

  return (
    <div className={`recap-side-card ${isWinner ? 'win' : ''}`}>
      <div className="recap-side-head">
        <div>
          <span className="side-badge">{recap.side}</span>
          <strong>{recap.name}</strong>
          <span className={`style-tag style-${recap.style}`}>{STYLE_LABELS[recap.style]}</span>
        </div>
        <span className="recap-hp-note">
          HP {recap.finalHp}/{recap.maxHp}
          {recap.finalArmor > 0 ? ` · 甲${recap.finalArmor}` : ''}
        </span>
      </div>

      <div className="recap-total-row">
        <span>有效总输出</span>
        <strong>{s.totalDamageDealt}</strong>
      </div>

      <div className="dmg-stack-bar" aria-label={`${recap.name} 伤害构成`}>
        {s.totalDamageDealt > 0 ? (
          activeBreakdown.map((seg) => (
            <div
              key={seg.key}
              className={`dmg-stack-seg ${SOURCE_COLORS[seg.key]}`}
              style={{ width: `${seg.pct}%` }}
              title={`${seg.label}：${seg.amount}（${seg.pct}%）`}
            />
          ))
        ) : (
          <div className="dmg-stack-empty" />
        )}
      </div>

      <div className="dmg-legend">
        {activeBreakdown.length > 0 ? (
          activeBreakdown.map((seg) => (
            <span key={seg.key} className="dmg-legend-item">
              <i className={`dmg-dot ${SOURCE_COLORS[seg.key]}`} />
              {seg.label} {seg.amount} ({seg.pct}%)
            </span>
          ))
        ) : (
          <span className="dmg-legend-item">暂无有效伤害</span>
        )}
      </div>

      <div className="recap-metrics">
        <div className="recap-metric">
          <span>每T输出 / 每T掉血</span>
          <strong>
            {(s.totalDamageDealt / safeTurns).toFixed(2)} / {(s.totalDamageTaken / safeTurns).toFixed(2)}
          </strong>
        </div>
        <div className="recap-metric">
          <span>拼点胜率</span>
          <strong>
            {s.clashWins}/{s.clashTotal} ({recap.clashWinRate}%)
          </strong>
        </div>
        <div className="recap-metric">
          <span>普攻出手 / 命中</span>
          <strong>
            {s.normalAttacks} 次 / {s.normalHits} 中
          </strong>
        </div>
        <div className="recap-metric">
          <span>技能释放 / 被识破</span>
          <strong>
            {s.skillsCast} 次{s.skillsPerceivedByOpponent > 0 ? ` · 识破 ${s.skillsPerceivedByOpponent} 次` : ''}
          </strong>
        </div>
        <div className="recap-metric">
          <span>总减免（甲 + 被动）</span>
          <strong>
            {totalMitigated > 0 ? `${totalMitigated}（甲 ${s.armorAbsorbed} + 被动 ${s.passiveMitigated}）` : '0'}
          </strong>
        </div>
        <div className="recap-metric">
          <span>单次最高</span>
          <strong>
            {s.maxSingleHit ? `${s.maxSingleHit.amount} (${s.maxSingleHit.label})` : '0'}
          </strong>
        </div>
      </div>

      {dynamicTags.length > 0 && (
        <div className="recap-tag-row">
          {dynamicTags.map((tag) => (
            <span key={tag.label} className={`recap-tag ${tag.tone}`}>
              {tag.label}
            </span>
          ))}
        </div>
      )}

      <div className="recap-mvp-row">
        <span>MVP 招式：</span>
        <strong>
          {recap.mvpMove ? `${recap.mvpMove.label}（共 ${recap.mvpMove.damage} 伤）` : '暂无'}
        </strong>
      </div>
    </div>
  );
}

export function MatchRecapPanel({
  state,
  seed,
  compact = false,
}: {
  state: BattleState;
  seed: string | number;
  compact?: boolean;
}) {
  const [format, setFormat] = useState<ReportFormat>('anke');
  const [copied, setCopied] = useState(false);

  const recap = useMemo(
    () => summarizeBattle(state),
    [state, state.turn, state.events.length, state.finished],
  );

  const handleCopy = async () => {
    const content = exportBattleReport(state, seed, format);
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const content = exportBattleReport(state, seed, format);
    const ext = format === 'markdown' ? 'md' : format === 'json' ? 'json' : 'txt';
    const filename = `${recap.sideA.name}_VS_${recap.sideB.name}_${seed}.${ext}`;
    downloadTextFile(filename, content);
  };

  return (
    <div className={`stage-box recap-panel ${compact ? 'is-compact' : ''}`}>
      <div className="recap-header">
        <div>
          <h3>战后复盘与战报导出</h3>
          <span className="subtitle">
            共 {recap.turn} 回合 ·{' '}
            {recap.finished
              ? recap.winner === 'draw'
                ? `平局（${recap.winReason}）`
                : `胜者：${recap.winner === 'A' ? recap.sideA.name : recap.sideB.name}`
              : '进行中实时统计'}
          </span>
        </div>

        <div className="export-bar">
          <select
            className="compact-select"
            value={format}
            onChange={(e) => setFormat(e.target.value as ReportFormat)}
            aria-label="战报导出格式"
          >
            <option value="anke">安科贴吧风</option>
            <option value="markdown">Markdown</option>
            <option value="json">JSON</option>
          </select>
          <button type="button" className="btn-primary btn-xs" onClick={handleCopy}>
            {copied ? '已复制 ✓' : '复制战报'}
          </button>
          <button type="button" className="btn-secondary btn-xs" onClick={handleDownload}>
            下载战报
          </button>
        </div>
      </div>

      <div className="recap-grid">
        <SideRecapCard recap={recap.sideA} isWinner={recap.winner === 'A'} turns={recap.turn} />
        <SideRecapCard recap={recap.sideB} isWinner={recap.winner === 'B'} turns={recap.turn} />
      </div>

      {recap.highlights.length > 0 && (
        <details className="recap-highlights" open={!compact}>
          <summary>名场面集锦（{recap.highlights.length}）</summary>
          <ul className="highlight-list">
            {recap.highlights.map((h, idx) => (
              <li key={`${h.turn}-${h.kind}-${idx}`} className={`hl-item hl-${h.kind}`}>
                <span className="hl-turn">T{h.turn}</span>
                <span className="hl-tag">{HIGHLIGHT_BADGES[h.kind] ?? h.kind}</span>
                <span className="hl-text">{h.text}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
