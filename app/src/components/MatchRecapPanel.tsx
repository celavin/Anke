import { useMemo, useState } from 'react';
import { exportBattleHtmlReport, exportBattleReport, summarizeBattle } from '../engine';
import type { BattleHighlight, MatchRecap, ReportFormat, SideRecap } from '../engine';
import type { BattleState, LimbPart } from '../engine/types';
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
  comeback_clash: '极限反超',
  one_hp_survive: '绝境生还',
  dodge_streak: '连续回避',
  max_turn_damage: '单T爆发',
  first_transform: '首次解禁',
  finisher: '决胜技',
  low_prob: '低概率',
};

const LIMB_SHORT_LABELS: Record<LimbPart, string> = {
  left_arm: '左臂',
  right_arm: '右臂',
  left_leg: '左腿',
  right_leg: '右腿',
  face: '面部',
};

function HpTimelineChart({
  recap,
  highlights,
}: {
  recap: MatchRecap;
  highlights: BattleHighlight[];
}) {
  const [mode, setMode] = useState<'abs' | 'pct'>('abs');
  const pts = recap.hpTimeline;
  if (pts.length < 2) return null;

  const width = 560;
  const height = 116;
  const padL = 32;
  const padR = 14;
  const padT = 12;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxTurn = Math.max(1, pts[pts.length - 1].turn);
  const maxHpA = Math.max(1, recap.sideA.maxHp);
  const maxHpB = Math.max(1, recap.sideB.maxHp);
  const absMaxHp = Math.max(
    1,
    maxHpA,
    maxHpB,
    ...pts.map((p) => Math.max(p.hpA, p.hpB)),
  );

  const xOf = (turn: number) => padL + (turn / maxTurn) * plotW;
  const yOfRatio = (ratio: number) => padT + (1 - Math.max(0, Math.min(1, ratio))) * plotH;
  const ratioOf = (hp: number, fighterMaxHp: number) =>
    mode === 'abs' ? hp / absMaxHp : hp / fighterMaxHp;

  const polyA = pts
    .map((p) => `${xOf(p.turn).toFixed(1)},${yOfRatio(ratioOf(p.hpA, maxHpA)).toFixed(1)}`)
    .join(' ');
  const polyB = pts
    .map((p) => `${xOf(p.turn).toFixed(1)},${yOfRatio(ratioOf(p.hpB, maxHpB)).toFixed(1)}`)
    .join(' ');

  const hlByTurn = new Map<number, BattleHighlight[]>();
  for (const h of highlights) {
    if (h.turn <= 0) continue;
    const arr = hlByTurn.get(h.turn) ?? [];
    arr.push(h);
    hlByTurn.set(h.turn, arr);
  }

  const tickTurns: number[] = [0];
  if (maxTurn >= 4) tickTurns.push(Math.round(maxTurn / 2));
  tickTurns.push(maxTurn);

  const yTicks =
    mode === 'abs'
      ? [
          { ratio: 0, label: '0' },
          { ratio: 0.5, label: String(Math.round(absMaxHp / 2)) },
          { ratio: 1, label: String(absMaxHp) },
        ]
      : [
          { ratio: 0, label: '0%' },
          { ratio: 0.5, label: '50%' },
          { ratio: 1, label: '100%' },
        ];

  return (
    <div className="recap-chart-box">
      <div className="recap-chart-head">
        <div className="recap-chart-title-group">
          <span>HP 走势曲线</span>
          <div className="recap-chart-mode" role="group" aria-label="HP走势纵轴模式">
            <button
              type="button"
              className={`chart-mode-btn ${mode === 'abs' ? 'active' : ''}`}
              onClick={() => setMode('abs')}
            >
              绝对值
            </button>
            <button
              type="button"
              className={`chart-mode-btn ${mode === 'pct' ? 'active' : ''}`}
              onClick={() => setMode('pct')}
            >
              百分比
            </button>
          </div>
        </div>
        <div className="recap-chart-legend">
          <span className="chart-leg-a">
            <i />
            A · {recap.sideA.name}
          </span>
          <span className="chart-leg-b">
            <i />
            B · {recap.sideB.name}
          </span>
        </div>
      </div>
      <svg
        className="recap-hp-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${recap.sideA.name} 与 ${recap.sideB.name} 的 HP 走势图`}
      >
        {yTicks.map((tk) => {
          const y = yOfRatio(tk.ratio);
          return (
            <g key={tk.label}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} className="chart-grid-line" />
              <text x={padL - 5} y={y + 3} textAnchor="end" className="chart-axis-text">
                {tk.label}
              </text>
            </g>
          );
        })}

        {tickTurns.map((t, idx) => (
          <text
            key={`${t}-${idx}`}
            x={xOf(t)}
            y={height - 4}
            textAnchor="middle"
            className="chart-axis-text"
          >
            T{t}
          </text>
        ))}

        {Array.from(hlByTurn.entries()).map(([turn, items]) => {
          const x = xOf(turn);
          const titleText = items
            .map((i) => `[${HIGHLIGHT_BADGES[i.kind] ?? i.kind}] ${i.text}`)
            .join('\n');
          return (
            <g key={`hl-${turn}`}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} className="chart-hl-line" />
              <circle cx={x} cy={padT + 3} r={2.8} className="chart-hl-dot">
                <title>{`T${turn}\n${titleText}`}</title>
              </circle>
            </g>
          );
        })}

        <polyline fill="none" points={polyA} className="chart-line-a" />
        <polyline fill="none" points={polyB} className="chart-line-b" />

        {pts.map((p) => {
          const pctA = Math.round((Math.max(0, p.hpA) / maxHpA) * 100);
          const pctB = Math.round((Math.max(0, p.hpB) / maxHpB) * 100);
          return (
            <g key={`pt-${p.turn}`}>
              <circle
                cx={xOf(p.turn)}
                cy={yOfRatio(ratioOf(p.hpA, maxHpA))}
                r={2.6}
                className="chart-dot-a"
              >
                <title>{`T${p.turn} ${recap.sideA.name}: HP ${p.hpA}/${recap.sideA.maxHp} (${pctA}%)`}</title>
              </circle>
              <circle
                cx={xOf(p.turn)}
                cy={yOfRatio(ratioOf(p.hpB, maxHpB))}
                r={2.6}
                className="chart-dot-b"
              >
                <title>{`T${p.turn} ${recap.sideB.name}: HP ${p.hpB}/${recap.sideB.maxHp} (${pctB}%)`}</title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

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
  const atkDelta = recap.finalAtk - recap.baseAtk;

  const dynamicTags: Array<{ label: string; tone: string }> = [];
  if (s.hpHealed > 0) dynamicTags.push({ label: `回复 +${s.hpHealed}`, tone: 'tone-heal' });
  if (s.selfDamageTaken > 0) dynamicTags.push({ label: `自伤 -${s.selfDamageTaken}`, tone: 'tone-self' });
  if (s.lethalSaves > 0) dynamicTags.push({ label: `濒死续命 ${s.lethalSaves}次`, tone: 'tone-gold' });
  if (s.dodges > 0) dynamicTags.push({ label: `回避 ${s.dodges}`, tone: 'tone-heal' });
  if (s.crits > 0) dynamicTags.push({ label: `大成 ${s.crits}`, tone: 'tone-gold' });
  if (s.fumbles > 0) dynamicTags.push({ label: `大败 ${s.fumbles}`, tone: 'tone-self' });
  if (s.counterAttacks > 0) dynamicTags.push({ label: `反击 ${s.counterAttacks}`, tone: 'tone-info' });
  if (s.extraAttacks > 0) dynamicTags.push({ label: `追击 ${s.extraAttacks}`, tone: 'tone-info' });
  if (s.skillsPerceivedAsDefender > 0) {
    dynamicTags.push({ label: `识破对手 ${s.skillsPerceivedAsDefender}`, tone: 'tone-info' });
  }
  if (s.grapplesInitiated > 0) {
    dynamicTags.push({
      label: `组技 ${s.grapplesInitiated}${s.grappleTurnsControlled > 0 ? `(${s.grappleTurnsControlled}T)` : ''}`,
      tone: 'tone-purple',
    });
  }
  if (s.grappleEscapes > 0) dynamicTags.push({ label: `挣脱 ${s.grappleEscapes}`, tone: 'tone-heal' });
  if (s.stunsInflicted > 0) dynamicTags.push({ label: `致晕 ${s.stunsInflicted}`, tone: 'tone-info' });
  if (s.turnsLostToStun > 0) dynamicTags.push({ label: `失能 ${s.turnsLostToStun}T`, tone: 'tone-self' });
  if (s.limbBreaksInflicted > 0) dynamicTags.push({ label: `肢破 ${s.limbBreaksInflicted}`, tone: 'tone-warn' });
  if (recap.brokenLimbs.length > 0) {
    dynamicTags.push({
      label: `受损:${recap.brokenLimbs.map((l) => LIMB_SHORT_LABELS[l] ?? l).join('/')}`,
      tone: 'tone-self',
    });
  }
  if (recap.severeInjuryCount > 0) {
    dynamicTags.push({ label: `重伤 ${recap.severeInjuryCount}`, tone: 'tone-self' });
  }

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
          {recap.initialHp < recap.maxHp ? ` (入${recap.initialHp})` : ''}
          {recap.finalArmor > 0 ? ` · 甲${recap.finalArmor}` : ''}
          {atkDelta !== 0 ? ` · ATK${atkDelta > 0 ? `+${atkDelta}` : atkDelta}` : ''}
        </span>
      </div>

      <div className="recap-total-row">
        <span>
          有效总输出
          {s.overkillDamage > 0 ? (
            <small className="recap-sub-note">（实伤 {s.effectiveDamageDealt} · 溢伤 {s.overkillDamage}）</small>
          ) : null}
        </span>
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
          <span>拼点胜率{s.clashDiffCount > 0 ? ' / 均差' : ''}</span>
          <strong>
            {s.clashWins}/{s.clashTotal} ({recap.clashWinRate}%)
            {s.clashDiffCount > 0
              ? ` · ${s.clashDiffSum / s.clashDiffCount >= 0 ? '+' : ''}${(s.clashDiffSum / s.clashDiffCount).toFixed(0)}`
              : ''}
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
            {s.skillsCast} 次
            {s.skillsPerceivedByOpponent > 0 ? ` · 被破 ${s.skillsPerceivedByOpponent}` : ''}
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

      {recap.moveBreakdown.length > 1 || recap.topSkills.length > 0 ? (
        <details className="recap-move-details">
          <summary className="recap-mvp-row">
            <span>MVP 招式：</span>
            <strong>
              {recap.mvpMove ? `${recap.mvpMove.label}（共 ${recap.mvpMove.damage} 伤）` : '暂无'}
            </strong>
            <span className="recap-expand-hint">明细</span>
          </summary>
          <div className="recap-move-body">
            {recap.moveBreakdown.length > 0 && (
              <div className="recap-sub-list">
                <div className="recap-sub-title">招式伤害排行</div>
                {recap.moveBreakdown.slice(0, 6).map((m) => (
                  <div key={m.label} className="recap-move-item">
                    <span className="recap-move-name">{m.label}</span>
                    <span className="recap-move-val">
                      {m.damage} 伤 ({m.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
            {recap.topSkills.length > 0 && (
              <div className="recap-sub-list">
                <div className="recap-sub-title">主动技能释放</div>
                {recap.topSkills.map((sk) => (
                  <div key={sk.id} className="recap-move-item">
                    <span className="recap-move-name">{sk.name}</span>
                    <span className="recap-move-val">
                      {sk.uses} 次{sk.damage > 0 ? ` · ${sk.damage} 伤` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>
      ) : (
        <div className="recap-mvp-row">
          <span>MVP 招式：</span>
          <strong>
            {recap.mvpMove ? `${recap.mvpMove.label}（共 ${recap.mvpMove.damage} 伤）` : '暂无'}
          </strong>
        </div>
      )}
    </div>
  );
}

export function MatchRecapPanel({
  state,
  seed,
  compact = false,
  onJumpToHighlight,
  onOpenReader,
}: {
  state: BattleState;
  seed: string | number;
  compact?: boolean;
  onJumpToHighlight?: (highlight: BattleHighlight) => void;
  onOpenReader?: () => void;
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

  const handleDownloadHtml = () => {
    const html = exportBattleHtmlReport(state, seed, { collapseEnding: true });
    const filename = `${recap.sideA.name}_VS_${recap.sideB.name}_${seed}.html`;
    downloadTextFile(filename, html);
  };

  return (
    <div className={`stage-box recap-panel ${compact ? 'is-compact' : ''}`}>
      <div className="recap-header">
        <div>
          <div className="recap-title-line">
            <h3>战后复盘与战报导出</h3>
            {recap.battleTags.length > 0 && (
              <div className="recap-battle-tags">
                {recap.battleTags.map((tag) => (
                  <span key={tag} className="recap-battle-tag">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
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
          {onOpenReader && (
            <button type="button" className="btn-secondary btn-xs" onClick={onOpenReader}>
              阅读模式
            </button>
          )}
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
          <button
            type="button"
            className="btn-accent btn-xs"
            onClick={handleDownloadHtml}
            title="导出单文件离线 HTML 战报（默认折叠结局）"
          >
            离线 HTML
          </button>
        </div>
      </div>

      <HpTimelineChart recap={recap} highlights={recap.highlights} />

      <div className="recap-grid">
        <SideRecapCard recap={recap.sideA} isWinner={recap.winner === 'A'} turns={recap.turn} />
        <SideRecapCard recap={recap.sideB} isWinner={recap.winner === 'B'} turns={recap.turn} />
      </div>

      {recap.highlights.length > 0 && (
        <details className="recap-highlights" open={!compact}>
          <summary>
            名场面集锦（{recap.highlights.length}）
            {onJumpToHighlight && <span className="recap-expand-hint">点击回到现场</span>}
          </summary>
          <ul className="highlight-list">
            {recap.highlights.map((h, idx) => (
              <li
                key={`${h.turn}-${h.kind}-${h.eventIndex ?? idx}`}
                className={`hl-item hl-${h.kind} ${onJumpToHighlight ? 'is-clickable' : ''}`}
              >
                {onJumpToHighlight ? (
                  <button
                    type="button"
                    className="hl-jump-btn"
                    onClick={() => onJumpToHighlight(h)}
                    title={
                      h.eventIndex !== undefined
                        ? `跳转到 T${h.turn} 原始事件 #${h.eventIndex}`
                        : `跳转到 T${h.turn}`
                    }
                  >
                    <span className="hl-turn">T{h.turn}</span>
                    <span className="hl-tag">{HIGHLIGHT_BADGES[h.kind] ?? h.kind}</span>
                    <span className="hl-text">
                      {h.text}
                      {h.probability ? (
                        <small className="hl-prob-note">（{h.probability.basis}）</small>
                      ) : null}
                    </span>
                    <span className="hl-goto-arrow" aria-hidden="true">
                      定位 ↗
                    </span>
                  </button>
                ) : (
                  <>
                    <span className="hl-turn">T{h.turn}</span>
                    <span className="hl-tag">{HIGHLIGHT_BADGES[h.kind] ?? h.kind}</span>
                    <span className="hl-text">
                      {h.text}
                      {h.probability ? (
                        <small className="hl-prob-note">（{h.probability.basis}）</small>
                      ) : null}
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
