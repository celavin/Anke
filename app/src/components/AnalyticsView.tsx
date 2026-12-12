import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CANONICAL_KAT_32_IDS,
  POOL_LABELS,
  buildRosterDiagnostics,
  exportRosterTelemetry,
  exportSingleFighterTelemetry,
} from '../engine';
import { BalanceInsightsPanel } from './BalanceInsightsPanel';
import { SimulationScheduler } from '../engine/simScheduler';
import type {
  FighterTelemetryProfile,
  FighterTournamentStats,
  MatchupMatrixResult,
  MultiTournamentResult,
  SingleFighterTelemetryResult,
  TelemetryExportFormat,
  TournamentSize,
  WinReasonCategory,
} from '../engine';
import { EmptyIcons, EmptyState } from './EmptyState';
import { ALL_FIGHTER_IDS, FIGHTER_MAP, STARTER_FIGHTERS, getPresetPoolIds } from '../fighters';
import { SKILL_CAT_LABELS, STYLE_LABELS, copyTextToClipboard, downloadTextFile } from './BattleShared';

type AnalyticsTab = 'matrix' | 'telemetry' | 'tourney';
type PoolScope = 'kat32' | 'kengan' | 'all' | 'custom';
type TelemetrySubMode = 'roster' | 'single';
type TourneySortField =
  | 'championRate'
  | 'finalsRate'
  | 'semifinalsRate'
  | 'round1ExitRate'
  | 'matchWinRate'
  | 'avgWinsPerEntry';
type TelemetrySortField =
  | 'winRate'
  | 'avgTurns'
  | 'avgDamageDealtPerTurn'
  | 'avgDamageTakenPerTurn'
  | 'clashWinRate'
  | 'avgNormalAttacksPerTurn'
  | 'normalHitRate'
  | 'skillsCastPerTurn'
  | 'skillPerceivedByOpponentRate'
  | 'avgDodgesPerMatch';

const KENGAN_CANON_IDS = getPresetPoolIds('kengan', ALL_FIGHTER_IDS);

const WIN_REASON_LABELS: Record<WinReasonCategory, string> = {
  hp_zero: 'HP归零',
  grapple_finish: '组技终结',
  severe_injury: '重伤致死',
  limb_break: '肢体破坏',
  atk_burn: 'ATK耗尽',
  draw: '平局',
  other: '其他',
};

function resolvePoolIds(scope: PoolScope, customIds: string[]): string[] {
  if (scope === 'kat32' || scope === 'kengan' || scope === 'all') {
    return getPresetPoolIds(scope, ALL_FIGHTER_IDS);
  }
  return customIds.filter((id) => Boolean(FIGHTER_MAP[id]));
}

/**
 * 热力图单元格只输出「强度」和「方向」，具体色相与透明度上限
 * 交给 CSS（--heat-win / --heat-loss / --heat-neutral），这样才能跟随主题切换。
 */
function getHeatmapCellStyle(winRate: number): React.CSSProperties {
  const clamped = Math.max(0, Math.min(100, winRate));
  const diff = (clamped - 50) / 50;
  if (Math.abs(diff) < 0.08) {
    return {
      '--heat': 'var(--heat-neutral)',
      '--heat-a': '0.14',
      '--heat-text': 'var(--heat-neutral-text)',
    } as React.CSSProperties;
  }
  if (diff > 0) {
    return {
      '--heat': 'var(--heat-win)',
      '--heat-a': (0.14 + diff * 0.4).toFixed(2),
      '--heat-text': 'var(--heat-win-text)',
    } as React.CSSProperties;
  }
  return {
    '--heat': 'var(--heat-loss)',
    '--heat-a': (0.14 + Math.abs(diff) * 0.42).toFixed(2),
    '--heat-text': 'var(--heat-loss-text)',
  } as React.CSSProperties;
}

function getShortName(name: string): string {
  const base = name.split('·')[0].split(' ').pop() ?? name;
  return base.length > 4 ? base.slice(0, 4) : base;
}

function CustomPoolDrawer({
  selectedIds,
  onChange,
  minRequired,
  disabled,
  expanded,
  onToggleExpand,
}: {
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  minRequired: number;
  disabled: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const [search, setSearch] = useState('');
  const [styleFilter, setStyleFilter] = useState<'all' | 'strike' | 'hybrid' | 'throw' | 'grapple'>('all');
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return STARTER_FIGHTERS.filter((f) => {
      if (styleFilter !== 'all' && f.style !== styleFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !(f.title ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, styleFilter]);

  const toggleId = (id: string) => {
    if (disabled) return;
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const count = selectedIds.length;
  const enough = count >= minRequired;

  return (
    <div className="custom-pool-drawer">
      <div className="custom-pool-summary">
        <div className="custom-pool-summary-left">
          <button
            type="button"
            className="btn-secondary btn-xs"
            onClick={onToggleExpand}
          >
            {expanded ? '收起名单' : '展开选人'}
          </button>
          <span className={`custom-pool-count ${enough ? 'ok' : 'warn'}`}>
            已选 <strong>{count}</strong> / {STARTER_FIGHTERS.length} 人
            {!enough && `（至少需 ${minRequired} 人）`}
          </span>
        </div>

        <div className="custom-pool-presets">
          <button
            type="button"
            className="btn-pill"
            disabled={disabled}
            onClick={() => onChange([...CANONICAL_KAT_32_IDS])}
          >
            填入原著32强
          </button>
          <button
            type="button"
            className="btn-pill"
            disabled={disabled}
            onClick={() => onChange([...KENGAN_CANON_IDS])}
          >
            填入拳愿正统({KENGAN_CANON_IDS.length})
          </button>
          <button
            type="button"
            className="btn-pill"
            disabled={disabled}
            onClick={() => onChange([...ALL_FIGHTER_IDS])}
          >
            全选
          </button>
          <button
            type="button"
            className="btn-pill"
            disabled={disabled}
            onClick={() => onChange([])}
          >
            清空
          </button>
        </div>
      </div>

      {expanded && (
        <div className="custom-pool-body">
          <div className="custom-pool-filter-row">
            <input
              type="text"
              className="pool-search"
              placeholder="搜索角色名或称号..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="size-pills">
              {(
                [
                  ['all', '全部'],
                  ['strike', '打击'],
                  ['hybrid', '复合'],
                  ['throw', '投'],
                  ['grapple', '组'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn-pill ${styleFilter === key ? 'active' : ''}`}
                  onClick={() => setStyleFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="custom-pool-chips">
            {filtered.map((f) => {
              const active = selectedSet.has(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={disabled}
                  className={`pool-chip ${active ? 'active' : ''}`}
                  title={`${f.name} · ${STYLE_LABELS[f.style]} · ATK ${f.baseAtk} / HP ${f.maxHp}`}
                  onClick={() => toggleId(f.id)}
                >
                  <i className={`style-dot style-dot-${f.style}`} />
                  <span className="pool-chip-name">{f.name}</span>
                  {active && <span className="pool-chip-check">✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function PoolScopePills({
  scope,
  customCount,
  disabled,
  onSelect,
}: {
  scope: PoolScope;
  customCount: number;
  disabled: boolean;
  onSelect: (next: PoolScope) => void;
}) {
  return (
    <div className="size-pills">
      <button
        type="button"
        className={`btn-pill ${scope === 'kat32' ? 'active' : ''}`}
        disabled={disabled}
        onClick={() => onSelect('kat32')}
      >
        原著32强
      </button>
      <button
        type="button"
        className={`btn-pill ${scope === 'kengan' ? 'active' : ''}`}
        disabled={disabled}
        onClick={() => onSelect('kengan')}
        title="包含原著32强、弓浜光、二虎、光我、龙鬼、岚山（不含联动与加纳双形态）"
      >
        拳愿正统({KENGAN_CANON_IDS.length})
      </button>
      <button
        type="button"
        className={`btn-pill ${scope === 'all' ? 'active' : ''}`}
        disabled={disabled}
        onClick={() => onSelect('all')}
      >
        全员({ALL_FIGHTER_IDS.length})
      </button>
      <button
        type="button"
        className={`btn-pill ${scope === 'custom' ? 'active' : ''}`}
        disabled={disabled}
        onClick={() => onSelect('custom')}
      >
        自定义({customCount})
      </button>
    </div>
  );
}

function FighterTelemetryDetailCard({
  result,
  onOpenMatchupInArena,
}: {
  result: SingleFighterTelemetryResult;
  onOpenMatchupInArena: (fighterAId: string, fighterBId: string) => void;
}) {
  const [exportFormat, setExportFormat] = useState<TelemetryExportFormat>('json');
  const [copied, setCopied] = useState(false);

  const p: FighterTelemetryProfile = result.profile;

  const handleCopy = async () => {
    const content = exportSingleFighterTelemetry(result, exportFormat);
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const content = exportSingleFighterTelemetry(result, exportFormat);
    const ext = exportFormat === 'markdown' ? 'md' : exportFormat;
    downloadTextFile(`${p.name}_深度数据_${result.baseSeed}.${ext}`, content);
  };

  const winEntries = (Object.entries(p.winReasons) as Array<[WinReasonCategory, number]>).filter(
    ([, cnt]) => cnt > 0,
  );
  const lossEntries = (Object.entries(p.lossReasons) as Array<[WinReasonCategory, number]>).filter(
    ([, cnt]) => cnt > 0,
  );

  return (
    <section className="stage-box telemetry-detail-card">
      <div className="recap-header">
        <div>
          <h3>
            {p.name}
            {p.title ? `「${p.title}」` : ''} · <span className={`tier-badge tier-${p.tier}`}>{p.tier}</span>
          </h3>
          <span className="subtitle">
            {STYLE_LABELS[p.style]} · ATK {p.baseAtk} · HP {p.maxHp}
            {p.startingArmor > 0 ? ` · 护甲 ${p.startingArmor}` : ''} · 察觉 {p.basePerception} · 组技 {p.baseGrapple} ｜{' '}
            {p.matches} 场（{p.wins}胜 {p.losses}负 {p.draws}平 · {p.winRate}%） · 种子 {result.baseSeed}
          </span>
        </div>

        <div className="export-bar">
          <select
            className="compact-select"
            value={exportFormat}
            onChange={(e) => setExportFormat(e.target.value as TelemetryExportFormat)}
            aria-label="导出格式"
          >
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
            <option value="markdown">Markdown 诊断</option>
          </select>
          <button type="button" className="btn-primary btn-xs" onClick={handleCopy}>
            {copied ? '已复制 ✓' : '复制'}
          </button>
          <button type="button" className="btn-secondary btn-xs" onClick={handleDownload}>
            下载
          </button>
        </div>
      </div>

      <div className="telemetry-kpi-grid">
        <div className="telemetry-kpi">
          <span>每回合输出</span>
          <strong>{p.avgDamageDealtPerTurn} 伤/T</strong>
          <small>
            场均 {p.avgDamageDealtPerMatch}（溢伤 {p.avgOverkillDamagePerMatch}）· 峰值{' '}
            {p.peakSingleHit ? `${p.peakSingleHit.amount}` : '-'}
          </small>
        </div>
        <div className="telemetry-kpi">
          <span>承伤与减免（场均）</span>
          <strong>{p.avgDamageTakenPerTurn} 伤/T</strong>
          <small>
            掉 {p.avgDamageTakenPerMatch} · 甲吸 {p.avgArmorAbsorbedPerMatch} · 被动减 {p.avgPassiveMitigatedPerMatch}
          </small>
        </div>
        <div className="telemetry-kpi">
          <span>ATK 拼点胜率</span>
          <strong>{p.clashWinRate}%</strong>
          <small>
            均差 {p.avgClashDiff >= 0 ? `+${p.avgClashDiff}` : p.avgClashDiff} · 胜场残血 {p.avgRemainingHpOnWin} HP
          </small>
        </div>
        <div className="telemetry-kpi">
          <span>普攻 & 命中</span>
          <strong>
            {p.avgNormalAttacksPerTurn}/T ({p.normalHitRate}%)
          </strong>
          <small>反击 {p.avgCounterAttacksPerMatch} · 追击 {p.avgExtraAttacksPerMatch}</small>
        </div>
        <div className="telemetry-kpi">
          <span>技能频率</span>
          <strong>
            {p.avgSkillsCastPerMatch}/场 ({p.skillsCastPerTurn}/T)
          </strong>
          <small>被识破 {p.skillPerceivedByOpponentRate}% · 识破他人 {p.avgSkillsPerceivedAsDefenderPerMatch}</small>
        </div>
        <div className="telemetry-kpi">
          <span>闪避 / 大成 / 大败</span>
          <strong>
            {p.avgDodgesPerMatch} / {p.avgCritsPerMatch} / {p.avgFumblesPerMatch}
          </strong>
          <small>均回合 {p.avgTurns}T（胜 {p.avgWinTurns} / 负 {p.avgLossTurns}）</small>
        </div>
        <div className="telemetry-kpi">
          <span>组技与控制（场均）</span>
          <strong>
            组 {p.avgGrapplesInitiatedPerMatch} ({p.avgGrappleTurnsControlledPerMatch}T) · 晕 {p.avgStunsInflictedPerMatch} · 破 {p.avgLimbBreaksInflictedPerMatch}
          </strong>
          <small>
            挣脱率 {p.grappleEscapeRate}% · 失能 {p.avgTurnsLostToStunPerMatch}T · 重伤 {p.avgSevereInjuriesTakenPerMatch}
          </small>
        </div>
        <div className="telemetry-kpi">
          <span>续航与自伤（场均）</span>
          <strong>
            +{p.avgHpHealedPerMatch} / -{p.avgSelfDamagePerMatch} HP
          </strong>
          <small>濒死续命 {p.avgLethalSavesPerMatch} 次 · 胜/败分布见下方</small>
        </div>
      </div>

      <div>
        <div className="dmg-stack-bar" aria-label="伤害来源构成">
          <div className="dmg-stack-seg seg-normal" style={{ width: `${p.damageSharePct.normal}%` }} title={`普通打击 ${p.damageSharePct.normal}%`} />
          <div className="dmg-stack-seg seg-skill" style={{ width: `${p.damageSharePct.skill}%` }} title={`主动技能 ${p.damageSharePct.skill}%`} />
          <div className="dmg-stack-seg seg-grapple" style={{ width: `${p.damageSharePct.grapple}%` }} title={`组技伤害 ${p.damageSharePct.grapple}%`} />
          <div className="dmg-stack-seg seg-other" style={{ width: `${p.damageSharePct.other}%` }} title={`流血/其他 ${p.damageSharePct.other}%`} />
        </div>
        <div className="dmg-legend" style={{ marginTop: 6 }}>
          <span className="dmg-legend-item"><i className="dmg-dot seg-normal" />普攻 {p.avgDamageBySource.normal} ({p.damageSharePct.normal}%)</span>
          <span className="dmg-legend-item"><i className="dmg-dot seg-skill" />技能 {p.avgDamageBySource.skill} ({p.damageSharePct.skill}%)</span>
          <span className="dmg-legend-item"><i className="dmg-dot seg-grapple" />组技 {p.avgDamageBySource.grapple} ({p.damageSharePct.grapple}%)</span>
          <span className="dmg-legend-item"><i className="dmg-dot seg-other" />其他 {p.avgDamageBySource.other} ({p.damageSharePct.other}%)</span>
        </div>
      </div>

      <div className="reason-chips">
        <span className="reason-chip">
          <strong>胜因：</strong>
          {winEntries.length > 0
            ? winEntries.map(([k, cnt]) => `${WIN_REASON_LABELS[k]} ${cnt}`).join(' · ')
            : '暂无'}
        </span>
        <span className="reason-chip">
          <strong>败因：</strong>
          {lossEntries.length > 0
            ? lossEntries.map(([k, cnt]) => `${WIN_REASON_LABELS[k]} ${cnt}`).join(' · ')
            : '暂无'}
        </span>
      </div>

      <div className="telemetry-detail-tables">
        <div>
          <h4 className="detail-subhead">逐技能统计（主动技）</h4>
          {p.perSkillStats.length === 0 ? (
            <div className="subtitle">无主动技能条目。</div>
          ) : (
            <div className="analytics-table-scroll" style={{ maxHeight: 230 }}>
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>技能</th>
                    <th>类</th>
                    <th>CT</th>
                    <th>发动/场</th>
                    <th>累计伤</th>
                    <th>单次均伤</th>
                  </tr>
                </thead>
                <tbody>
                  {p.perSkillStats.map((sk) => (
                    <tr key={sk.skillId}>
                      <td>
                        <strong>{sk.name}</strong>
                        {sk.totalCasts === 0 && <span className="dead-skill-badge">零触发</span>}
                      </td>
                      <td>{SKILL_CAT_LABELS[sk.category] ?? sk.category}</td>
                      <td>
                        {sk.ct ? `CT${sk.ct}` : '-'}
                        {sk.oncePerMatch ? '·限1' : ''}
                      </td>
                      <td>{sk.avgCastsPerMatch}</td>
                      <td>{sk.totalDamage}</td>
                      <td>{sk.avgDamagePerCast}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div>
          <h4 className="detail-subhead">
            全对手对位（{result.opponentBreakdown.length} 人 · 点击跳转对决）
          </h4>
          <div className="analytics-table-scroll" style={{ maxHeight: 230 }}>
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>对手</th>
                  <th>胜-负-平</th>
                  <th>胜率</th>
                  <th>均T</th>
                </tr>
              </thead>
              <tbody>
                {result.opponentBreakdown.map((o, idx) => (
                  <tr
                    key={o.opponentId}
                    onClick={() => onOpenMatchupInArena(p.fighterId, o.opponentId)}
                    title="点击跳转自由对决"
                  >
                    <td>{idx + 1}</td>
                    <td><strong>{o.name}</strong></td>
                    <td>{o.wins}-{o.losses}-{o.draws}</td>
                    <td className={o.winRate >= 55 ? 'pos' : o.winRate <= 45 ? 'neg' : ''}>
                      <strong>{o.winRate}%</strong>
                    </td>
                    <td>{o.avgTurns}T</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

export function AnalyticsView({
  onOpenMatchupInArena,
}: {
  onOpenMatchupInArena: (fighterAId: string, fighterBId: string) => void;
}) {
  const [subTab, setSubTab] = useState<AnalyticsTab>('matrix');

  // --- Matrix state ---
  const [matrixPool, setMatrixPool] = useState<PoolScope>('kengan');
  const [matrixCustomIds, setMatrixCustomIds] = useState<string[]>(() => [...KENGAN_CANON_IDS]);
  const [matrixCustomOpen, setMatrixCustomOpen] = useState(true);
  const [matchesPerPair, setMatchesPerPair] = useState<4 | 10 | 20>(10);
  const [matrixSeed, setMatrixSeed] = useState('matrix2026');
  const [matrixRunning, setMatrixRunning] = useState(false);
  const [matrixPaused, setMatrixPaused] = useState(false);
  const [matrixProgress, setMatrixProgress] = useState({ done: 0, total: 0 });
  const [matrixResult, setMatrixResult] = useState<MatchupMatrixResult | null>(null);
  const [lastMatrixRun, setLastMatrixRun] = useState<{
    fighterIds: string[];
    matchesPerPair: 4 | 10 | 20;
    seed: string;
  } | null>(null);
  const [styleFilter, setStyleFilter] = useState<'all' | 'strike' | 'hybrid' | 'throw' | 'grapple'>('all');
  const [tierSearch, setTierSearch] = useState('');
  const [selectedFighterId, setSelectedFighterId] = useState<string | null>(null);
  const matrixSchedulerRef = useRef<SimulationScheduler | null>(null);

  // --- Deep Telemetry state ---
  const [telemetryMode, setTelemetryMode] = useState<TelemetrySubMode>('roster');
  const [rosterExportFmt, setRosterExportFmt] = useState<TelemetryExportFormat>('json');
  const [includeMatrixInJson, setIncludeMatrixInJson] = useState(false);
  const [rosterCopied, setRosterCopied] = useState(false);
  const [telemetrySort, setTelemetrySort] = useState<TelemetrySortField>('winRate');
  const [telemetrySortAsc, setTelemetrySortAsc] = useState(false);
  const [telemetryInspectId, setTelemetryInspectId] = useState<string | null>(null);

  // --- Single fighter deep dive ---
  const [singleTargetId, setSingleTargetId] = useState<string>(STARTER_FIGHTERS[0].id);
  const [singlePool, setSinglePool] = useState<PoolScope>('kengan');
  const [singleCustomIds, setSingleCustomIds] = useState<string[]>(() => [...KENGAN_CANON_IDS]);
  const [singleCustomOpen, setSingleCustomOpen] = useState(true);
  const [singleMatchesPerOpp, setSingleMatchesPerOpp] = useState<number>(20);
  const [singleSeed, setSingleSeed] = useState('single2026');
  const [singleRunning, setSingleRunning] = useState(false);
  const [singlePaused, setSinglePaused] = useState(false);
  const [singleProgress, setSingleProgress] = useState({ done: 0, total: 0 });
  const [singleResult, setSingleResult] = useState<SingleFighterTelemetryResult | null>(null);
  const [lastSingleRun, setLastSingleRun] = useState<{
    targetId: string;
    opponentIds: string[];
    matchesPerOpp: number;
    seed: string;
  } | null>(null);
  const singleSchedulerRef = useRef<SimulationScheduler | null>(null);

  // --- Multi-tournament state ---
  const [tourneyPool, setTourneyPool] = useState<PoolScope>('kat32');
  const [tourneyCustomIds, setTourneyCustomIds] = useState<string[]>(() => [...KENGAN_CANON_IDS]);
  const [tourneyCustomOpen, setTourneyCustomOpen] = useState(true);
  const [tourneyBracketSize, setTourneyBracketSize] = useState<TournamentSize>(32);
  const [tourneyRuns, setTourneyRuns] = useState<50 | 100 | 200 | 500>(100);
  const [tourneySeed, setTourneySeed] = useState('monte2026');
  const [tourneyBattleDamage, setTourneyBattleDamage] = useState(false);
  const [tourneyRunning, setTourneyRunning] = useState(false);
  const [tourneyPaused, setTourneyPaused] = useState(false);
  const [tourneyProgress, setTourneyProgress] = useState({ done: 0, total: 0 });
  const [tourneyResult, setTourneyResult] = useState<MultiTournamentResult | null>(null);
  const [lastTourneyRun, setLastTourneyRun] = useState<{
    poolIds: string[];
    bracketSize: TournamentSize;
    runs: 50 | 100 | 200 | 500;
    battleDamage: boolean;
    seed: string;
  } | null>(null);
  const [sortField, setSortField] = useState<TourneySortField>('championRate');
  const [sortAsc, setSortAsc] = useState(false);
  const tourneySchedulerRef = useRef<SimulationScheduler | null>(null);

  useEffect(() => {
    return () => {
      matrixSchedulerRef.current?.dispose();
      matrixSchedulerRef.current = null;
      singleSchedulerRef.current?.dispose();
      singleSchedulerRef.current = null;
      tourneySchedulerRef.current?.dispose();
      tourneySchedulerRef.current = null;
    };
  }, []);

  const activeMatrixIds = useMemo(
    () => resolvePoolIds(matrixPool, matrixCustomIds),
    [matrixPool, matrixCustomIds],
  );
  const activeSingleIds = useMemo(
    () => resolvePoolIds(singlePool, singleCustomIds),
    [singlePool, singleCustomIds],
  );
  const activeTourneyIds = useMemo(
    () => resolvePoolIds(tourneyPool, tourneyCustomIds),
    [tourneyPool, tourneyCustomIds],
  );

  const stopMatrix = () => {
    matrixSchedulerRef.current?.cancel();
    setMatrixRunning(false);
    setMatrixPaused(false);
  };

  const toggleMatrixPause = () => {
    const sched = matrixSchedulerRef.current;
    if (!sched || !matrixRunning) return;
    if (matrixPaused) {
      sched.resume();
      setMatrixPaused(false);
    } else {
      sched.pause();
      setMatrixPaused(true);
    }
  };

  const generateRandomSeed = (prefix: 'm' | 's' | 't') =>
    `${prefix}-${Date.now().toString(36).slice(-5)}-${Math.floor(Math.random() * 900 + 100)}`;

  const startMatrix = (override?: {
    fighterIds: string[];
    matchesPerPair: 4 | 10 | 20;
    seed: string;
  }) => {
    const targetIds = override ? override.fighterIds : activeMatrixIds;
    const pairCount = override ? override.matchesPerPair : matchesPerPair;
    if (targetIds.length < 2) return;
    stopMatrix();
    const rawSeed = (override ? override.seed : matrixSeed).trim();
    const resolvedSeed = rawSeed || generateRandomSeed('m');
    if (resolvedSeed !== matrixSeed) {
      setMatrixSeed(resolvedSeed);
    }
    setLastMatrixRun({
      fighterIds: [...targetIds],
      matchesPerPair: pairCount,
      seed: resolvedSeed,
    });
    if (!matrixSchedulerRef.current) {
      matrixSchedulerRef.current = new SimulationScheduler();
    }
    const totalPairs = (targetIds.length * (targetIds.length - 1)) / 2;
    setMatrixRunning(true);
    setMatrixPaused(false);
    setMatrixProgress({ done: 0, total: totalPairs });
    if (!override && matrixPool === 'custom') setMatrixCustomOpen(false);

    matrixSchedulerRef.current.start(
      {
        mode: 'matrix',
        fighterIds: [...targetIds],
        matchesPerPair: pairCount,
        baseSeed: resolvedSeed,
      },
      {
        onProgress: (p) => setMatrixProgress({ done: p.done, total: p.total }),
        onPaused: () => setMatrixPaused(true),
        onCancelled: () => {
          setMatrixRunning(false);
          setMatrixPaused(false);
        },
        onComplete: (res) => {
          setMatrixResult(res);
          setTelemetryInspectId((prev) =>
            prev && res.telemetry[prev] ? prev : res.fighterIds[0] ?? null,
          );
          setMatrixRunning(false);
          setMatrixPaused(false);
        },
        onError: () => {
          setMatrixRunning(false);
          setMatrixPaused(false);
        },
      },
    );
  };

  const stopSingle = () => {
    singleSchedulerRef.current?.cancel();
    setSingleRunning(false);
    setSinglePaused(false);
  };

  const toggleSinglePause = () => {
    const sched = singleSchedulerRef.current;
    if (!sched || !singleRunning) return;
    if (singlePaused) {
      sched.resume();
      setSinglePaused(false);
    } else {
      sched.pause();
      setSinglePaused(true);
    }
  };

  const startSingle = (override?: {
    targetId: string;
    opponentIds: string[];
    matchesPerOpp: number;
    seed: string;
  }) => {
    stopSingle();
    const targetId = override ? override.targetId : singleTargetId;
    const target = FIGHTER_MAP[targetId];
    if (!target) return;
    const oppIds = (override ? override.opponentIds : activeSingleIds).filter(
      (id) => id !== target.id && Boolean(FIGHTER_MAP[id]),
    );
    if (oppIds.length < 1) return;
    const perOpp = override ? override.matchesPerOpp : singleMatchesPerOpp;
    const rawSeed = (override ? override.seed : singleSeed).trim();
    const resolvedSeed = rawSeed || generateRandomSeed('s');
    if (resolvedSeed !== singleSeed) {
      setSingleSeed(resolvedSeed);
    }
    setLastSingleRun({
      targetId: target.id,
      opponentIds: [...oppIds],
      matchesPerOpp: perOpp,
      seed: resolvedSeed,
    });
    if (!singleSchedulerRef.current) {
      singleSchedulerRef.current = new SimulationScheduler();
    }
    setSingleRunning(true);
    setSinglePaused(false);
    setSingleProgress({ done: 0, total: oppIds.length });
    if (!override && singlePool === 'custom') setSingleCustomOpen(false);

    singleSchedulerRef.current.start(
      {
        mode: 'single',
        targetId: target.id,
        opponentIds: [...oppIds],
        matchesPerOpponent: perOpp,
        baseSeed: resolvedSeed,
      },
      {
        onProgress: (p) => setSingleProgress({ done: p.done, total: p.total }),
        onPaused: () => setSinglePaused(true),
        onCancelled: () => {
          setSingleRunning(false);
          setSinglePaused(false);
        },
        onComplete: (res) => {
          setSingleResult(res);
          setSingleRunning(false);
          setSinglePaused(false);
        },
        onError: () => {
          setSingleRunning(false);
          setSinglePaused(false);
        },
      },
    );
  };

  const stopTourney = () => {
    tourneySchedulerRef.current?.cancel();
    setTourneyRunning(false);
    setTourneyPaused(false);
  };

  const toggleTourneyPause = () => {
    const sched = tourneySchedulerRef.current;
    if (!sched || !tourneyRunning) return;
    if (tourneyPaused) {
      sched.resume();
      setTourneyPaused(false);
    } else {
      sched.pause();
      setTourneyPaused(true);
    }
  };

  const startTourney = (override?: {
    poolIds: string[];
    bracketSize: TournamentSize;
    runs: 50 | 100 | 200 | 500;
    battleDamage: boolean;
    seed: string;
  }) => {
    const poolIds = override ? override.poolIds : activeTourneyIds;
    const bracketSize = override ? override.bracketSize : tourneyBracketSize;
    const runs = override ? override.runs : tourneyRuns;
    const battleDamage = override ? override.battleDamage : tourneyBattleDamage;
    if (poolIds.length < bracketSize) return;
    stopTourney();
    const rawSeed = (override ? override.seed : tourneySeed).trim();
    const resolvedSeed = rawSeed || generateRandomSeed('t');
    if (resolvedSeed !== tourneySeed) {
      setTourneySeed(resolvedSeed);
    }
    setLastTourneyRun({
      poolIds: [...poolIds],
      bracketSize,
      runs,
      battleDamage,
      seed: resolvedSeed,
    });
    if (!tourneySchedulerRef.current) {
      tourneySchedulerRef.current = new SimulationScheduler();
    }
    setTourneyRunning(true);
    setTourneyPaused(false);
    setTourneyProgress({ done: 0, total: runs });
    if (!override && tourneyPool === 'custom') setTourneyCustomOpen(false);

    tourneySchedulerRef.current.start(
      {
        mode: 'tourney',
        poolIds: [...poolIds],
        bracketSize,
        runs,
        baseSeed: resolvedSeed,
        battleDamage,
      },
      {
        onProgress: (p) => setTourneyProgress({ done: p.done, total: p.total }),
        onPaused: () => setTourneyPaused(true),
        onCancelled: () => {
          setTourneyRunning(false);
          setTourneyPaused(false);
        },
        onComplete: (res) => {
          setTourneyResult(res);
          setTourneyRunning(false);
          setTourneyPaused(false);
        },
        onError: () => {
          setTourneyRunning(false);
          setTourneyPaused(false);
        },
      },
    );
  };

  const filteredTierList = useMemo(() => {
    if (!matrixResult) return [];
    const q = tierSearch.trim().toLowerCase();
    return matrixResult.tierList.filter((t) => {
      if (styleFilter !== 'all' && t.style !== styleFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !(t.title ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [matrixResult, styleFilter, tierSearch]);

  const sortedTelemetryProfiles = useMemo(() => {
    if (!matrixResult) return [];
    const q = tierSearch.trim().toLowerCase();
    const list = matrixResult.fighterIds
      .map((id) => matrixResult.telemetry[id])
      .filter((p): p is FighterTelemetryProfile => {
        if (!p) return false;
        if (styleFilter !== 'all' && p.style !== styleFilter) return false;
        if (q && !p.name.toLowerCase().includes(q) && !(p.title ?? '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
    list.sort((a, b) => {
      const diff = a[telemetrySort] - b[telemetrySort];
      return telemetrySortAsc ? diff : -diff;
    });
    return list;
  }, [matrixResult, styleFilter, tierSearch, telemetrySort, telemetrySortAsc]);

  const rosterDiagnostics = useMemo(() => {
    if (!matrixResult) return null;
    const profiles = matrixResult.fighterIds
      .map((id) => matrixResult.telemetry[id])
      .filter((p): p is FighterTelemetryProfile => Boolean(p));
    return buildRosterDiagnostics(profiles);
  }, [matrixResult]);

  const inspectedRosterResult = useMemo<SingleFighterTelemetryResult | null>(() => {
    if (!matrixResult) return null;
    const id = telemetryInspectId ?? matrixResult.fighterIds[0];
    if (!id || !matrixResult.telemetry[id]) return null;
    const profile = matrixResult.telemetry[id];
    const oppCells = Object.values(matrixResult.cells[id] ?? {});
    const opponentBreakdown = oppCells
      .map((c) => {
        const opp = FIGHTER_MAP[c.fighterBId];
        return {
          opponentId: c.fighterBId,
          name: opp?.name ?? c.fighterBId,
          style: opp?.style ?? 'strike',
          wins: c.winsA,
          losses: c.winsB,
          draws: c.draws,
          total: c.total,
          winRate: c.winRateA,
          avgTurns: c.avgTurns,
        };
      })
      .sort((a, b) => b.winRate - a.winRate);

    return {
      fighterId: id,
      matchesPerOpponent: matrixResult.matchesPerPair,
      totalBattles: profile.matches,
      baseSeed: matrixResult.baseSeed,
      profile,
      opponentBreakdown,
    };
  }, [matrixResult, telemetryInspectId]);

  const sortedTourneyEntries = useMemo(() => {
    if (!tourneyResult) return [];
    const copy = [...tourneyResult.entries];
    copy.sort((a, b) => {
      const diff = a[sortField] - b[sortField];
      return sortAsc ? diff : -diff;
    });
    return copy;
  }, [tourneyResult, sortField, sortAsc]);

  const tourneyKpis = useMemo(() => {
    if (!tourneyResult || tourneyResult.entries.length === 0) return null;
    let topChamp: FighterTournamentStats = tourneyResult.entries[0];
    let topSemi: FighterTournamentStats = tourneyResult.entries[0];
    let topR1Exit: FighterTournamentStats = tourneyResult.entries[0];
    for (const e of tourneyResult.entries) {
      if (e.championRate > topChamp.championRate) topChamp = e;
      if (e.semifinalsRate > topSemi.semifinalsRate) topSemi = e;
      if (e.round1ExitRate > topR1Exit.round1ExitRate) topR1Exit = e;
    }
    return { topChamp, topSemi, topR1Exit };
  }, [tourneyResult]);

  const toggleTourneySort = (field: TourneySortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const toggleTelemetrySort = (field: TelemetrySortField) => {
    if (telemetrySort === field) {
      setTelemetrySortAsc((v) => !v);
    } else {
      setTelemetrySort(field);
      setTelemetrySortAsc(false);
    }
  };

  const handleCopyRosterTelemetry = async () => {
    if (!matrixResult) return;
    const text = exportRosterTelemetry(matrixResult, rosterExportFmt, {
      includePairwiseMatrix: includeMatrixInJson,
    });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setRosterCopied(true);
      window.setTimeout(() => setRosterCopied(false), 1800);
    }
  };

  const handleDownloadRosterTelemetry = () => {
    if (!matrixResult) return;
    const text = exportRosterTelemetry(matrixResult, rosterExportFmt, {
      includePairwiseMatrix: includeMatrixInJson,
    });
    const ext = rosterExportFmt === 'markdown' ? 'md' : rosterExportFmt;
    downloadTextFile(`拳愿全员数据统计_${matrixResult.baseSeed}.${ext}`, text);
  };

  const matrixPct =
    matrixProgress.total > 0 ? Math.round((matrixProgress.done / matrixProgress.total) * 100) : 0;
  const singlePct =
    singleProgress.total > 0 ? Math.round((singleProgress.done / singleProgress.total) * 100) : 0;
  const tourneyPct =
    tourneyProgress.total > 0 ? Math.round((tourneyProgress.done / tourneyProgress.total) * 100) : 0;

  return (
    <div className="analytics-shell">
      <div className="analytics-subtabs">
        <button
          type="button"
          className={`mode-tab ${subTab === 'matrix' ? 'active' : ''}`}
          onClick={() => setSubTab('matrix')}
        >
          天梯与热力图
        </button>
        <button
          type="button"
          className={`mode-tab ${subTab === 'telemetry' ? 'active' : ''}`}
          onClick={() => setSubTab('telemetry')}
        >
          深度数据与导出
        </button>
        <button
          type="button"
          className={`mode-tab ${subTab === 'tourney' ? 'active' : ''}`}
          onClick={() => setSubTab('tourney')}
        >
          批量淘汰赛统计
        </button>
      </div>

      {subTab === 'matrix' && (
        <>
          <div className="compact-toolbar">
            <div className="compact-toolbar-row">
              <div className="size-selector">
                <span className="tool-label">循环池</span>
                <PoolScopePills
                  scope={matrixPool}
                  customCount={matrixCustomIds.length}
                  disabled={matrixRunning}
                  onSelect={(next) => {
                    setMatrixPool(next);
                    if (next === 'custom') setMatrixCustomOpen(true);
                  }}
                />
              </div>

              <div className="size-selector">
                <span className="tool-label">每对场次</span>
                <div className="size-pills">
                  {([4, 10, 20] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={`btn-pill ${matchesPerPair === cnt ? 'active' : ''}`}
                      disabled={matrixRunning}
                      onClick={() => setMatchesPerPair(cnt)}
                    >
                      {cnt}场
                    </button>
                  ))}
                </div>
              </div>

              <label className="tourney-seed-label">
                种子
                <input
                  value={matrixSeed}
                  disabled={matrixRunning}
                  onChange={(e) => setMatrixSeed(e.target.value)}
                  placeholder="留空则自动随机"
                />
              </label>

              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={matrixRunning}
                onClick={() => setMatrixSeed(generateRandomSeed('m'))}
              >
                随机种子
              </button>

              <div className="btn-group toolbar-cta">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={matrixRunning || activeMatrixIds.length < 2}
                  onClick={() => startMatrix()}
                >
                  {matrixRunning ? `计算中 ${matrixPct}%` : `开始循环（${activeMatrixIds.length}人）`}
                </button>
                {lastMatrixRun && !matrixRunning && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => startMatrix(lastMatrixRun)}
                    title={`使用上次条件重跑（${lastMatrixRun.fighterIds.length}人 · 每对${lastMatrixRun.matchesPerPair}场 · 种子 ${lastMatrixRun.seed}）`}
                  >
                    同条件重跑
                  </button>
                )}
                {matrixRunning && (
                  <>
                    <button type="button" className="btn-secondary" onClick={toggleMatrixPause}>
                      {matrixPaused ? '继续' : '暂停'}
                    </button>
                    <button type="button" className="btn-accent" onClick={stopMatrix}>
                      停止
                    </button>
                  </>
                )}
              </div>
            </div>

            {matrixPool === 'custom' && (
              <CustomPoolDrawer
                selectedIds={matrixCustomIds}
                onChange={setMatrixCustomIds}
                minRequired={2}
                disabled={matrixRunning}
                expanded={matrixCustomOpen}
                onToggleExpand={() => setMatrixCustomOpen((v) => !v)}
              />
            )}
          </div>

          {matrixRunning && (
            <div className="stage-box progress-card">
              <div className="progress-head">
                <span>两两循环对抗模拟中</span>
                <strong>
                  {matrixProgress.done} / {matrixProgress.total} 对（{matrixPct}%）
                </strong>
              </div>
              <div className="progress-bar-track">
                <div className="progress-bar-fill" style={{ width: `${matrixPct}%` }} />
              </div>
            </div>
          )}

          {!matrixResult && !matrixRunning && (
            <EmptyState
              icon={EmptyIcons.matrix}
              title="还没有循环赛数据"
              hint="选择参与循环的斗技者池后点击「开始循环」，将生成 T0~T4 胜率天梯、N×N 克制热力图及全员深度指标。"
            />
          )}

          {matrixResult && (
            <div className="analytics-stack">
              <section className="stage-box">
                <div className="pool-header">
                  <div>
                    <h3>
                      强度天梯（{matrixResult.fighterIds.length} 人 · 共 {matrixResult.totalBattles.toLocaleString()} 场 · 种子 {matrixResult.baseSeed}）
                    </h3>
                    <span className="subtitle">点击行高亮下方热力图对应行/列</span>
                  </div>
                  <div className="pool-filters">
                    <input
                      type="text"
                      className="pool-search"
                      placeholder="搜索角色..."
                      value={tierSearch}
                      onChange={(e) => setTierSearch(e.target.value)}
                    />
                    <div className="size-pills">
                      {(
                        [
                          ['all', '全部'],
                          ['strike', '打击'],
                          ['hybrid', '复合'],
                          ['throw', '投'],
                          ['grapple', '组'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={`btn-pill ${styleFilter === key ? 'active' : ''}`}
                          onClick={() => setStyleFilter(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="analytics-table-scroll">
                  <table className="analytics-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>评级</th>
                        <th>斗技者</th>
                        <th>流派</th>
                        <th>均胜率</th>
                        <th>优 / 均 / 劣</th>
                        <th>均T</th>
                        <th>最克制</th>
                        <th>最大天敌</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTierList.map((entry) => {
                        const globalRank =
                          matrixResult.tierList.findIndex((x) => x.fighterId === entry.fighterId) + 1;
                        const isSel = selectedFighterId === entry.fighterId;
                        return (
                          <tr
                            key={entry.fighterId}
                            className={isSel ? 'row-selected' : ''}
                            onClick={() =>
                              setSelectedFighterId((prev) =>
                                prev === entry.fighterId ? null : entry.fighterId,
                              )
                            }
                          >
                            <td>{globalRank}</td>
                            <td>
                              <span className={`tier-badge tier-${entry.tier}`}>{entry.tier}</span>
                            </td>
                            <td>
                              <strong>{entry.name}</strong>
                              {entry.title && <span className="table-sub">{entry.title}</span>}
                            </td>
                            <td>
                              <span className={`style-tag style-${entry.style}`}>
                                {STYLE_LABELS[entry.style]}
                              </span>
                            </td>
                            <td>
                              <div className="rate-cell">
                                <div className="mini-bar-track">
                                  <div
                                    className="mini-bar-fill"
                                    style={{ width: `${entry.avgWinRate}%` }}
                                  />
                                </div>
                                <strong>{entry.avgWinRate}%</strong>
                              </div>
                            </td>
                            <td className="matchup-split">
                              <span className="pos">{entry.favorableCount}</span> /{' '}
                              <span>{entry.evenCount}</span> /{' '}
                              <span className="neg">{entry.unfavorableCount}</span>
                            </td>
                            <td>{entry.avgTurns}T</td>
                            <td>
                              {entry.bestMatchup
                                ? `${entry.bestMatchup.name} (${entry.bestMatchup.winRate}%)`
                                : '-'}
                            </td>
                            <td>
                              {entry.worstMatchup
                                ? `${entry.worstMatchup.name} (${entry.worstMatchup.winRate}%)`
                                : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="stage-box">
                <div className="pool-header">
                  <div>
                    <h3>克制关系热力图（行 VS 列 胜率 %）</h3>
                    <span className="subtitle">绿=优势，红=劣势 · 点击格子跳转自由对决</span>
                  </div>
                  {selectedFighterId && (
                    <button
                      type="button"
                      className="btn-secondary btn-xs"
                      onClick={() => setSelectedFighterId(null)}
                    >
                      取消高亮（{FIGHTER_MAP[selectedFighterId]?.name}）
                    </button>
                  )}
                </div>

                <div className="heatmap-scroll">
                  <table className="heatmap-table">
                    <thead>
                      <tr>
                        <th className="hm-corner">A \ B</th>
                        {matrixResult.fighterIds.map((colId) => {
                          const f = FIGHTER_MAP[colId];
                          const colActive = selectedFighterId === colId;
                          return (
                            <th
                              key={colId}
                              className={`hm-col-head ${colActive ? 'hm-col-active' : ''}`}
                              title={f?.name}
                            >
                              {getShortName(f?.name ?? colId)}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixResult.fighterIds.map((rowId) => {
                        const rowF = FIGHTER_MAP[rowId];
                        const rowActive = selectedFighterId === rowId;
                        return (
                          <tr key={rowId} className={rowActive ? 'hm-row-active' : ''}>
                            <th
                              className="hm-row-head"
                              title={`${rowF?.name}（点击高亮）`}
                              onClick={() =>
                                setSelectedFighterId((prev) => (prev === rowId ? null : rowId))
                              }
                            >
                              {rowF?.name ?? rowId}
                            </th>
                            {matrixResult.fighterIds.map((colId) => {
                              if (rowId === colId) {
                                return (
                                  <td key={colId} className="hm-cell hm-diag">
                                    —
                                  </td>
                                );
                              }
                              const cell = matrixResult.cells[rowId]?.[colId];
                              if (!cell) return <td key={colId} className="hm-cell">-</td>;
                              const colF = FIGHTER_MAP[colId];
                              const colActive = selectedFighterId === colId;
                              return (
                                <td
                                  key={colId}
                                  className={`hm-cell ${colActive ? 'hm-col-active' : ''}`}
                                  style={getHeatmapCellStyle(cell.winRateA)}
                                  title={`${rowF?.name} VS ${colF?.name}：胜率 ${cell.winRateA}%（${cell.winsA}胜 / ${cell.winsB}负 / ${cell.draws}平，共 ${cell.total} 局，均 ${cell.avgTurns}T${cell.total <= 10 ? ' · 低样本提示' : ''}）`}
                                  onClick={() => onOpenMatchupInArena(rowId, colId)}
                                >
                                  <div>{Math.round(cell.winRateA)}</div>
                                  {cell.total <= 10 && (
                                    <div style={{ fontSize: '0.62rem', opacity: 0.85, lineHeight: 1.1 }}>
                                      {cell.winsA}-{cell.winsB}-{cell.draws}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {subTab === 'telemetry' && (
        <>
          <div className="compact-toolbar">
            <div className="compact-toolbar-row">
              <div className="size-pills">
                <button
                  type="button"
                  className={`btn-pill ${telemetryMode === 'roster' ? 'active' : ''}`}
                  onClick={() => setTelemetryMode('roster')}
                >
                  全员多维数据
                </button>
                <button
                  type="button"
                  className={`btn-pill ${telemetryMode === 'single' ? 'active' : ''}`}
                  onClick={() => setTelemetryMode('single')}
                >
                  单选手专项体检
                </button>
              </div>

              {telemetryMode === 'roster' && !matrixResult && (
                <>
                  <PoolScopePills
                    scope={matrixPool}
                    customCount={matrixCustomIds.length}
                    disabled={matrixRunning}
                    onSelect={(next) => {
                      setMatrixPool(next);
                      if (next === 'custom') setMatrixCustomOpen(true);
                    }}
                  />
                  <div className="btn-group toolbar-cta">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={matrixRunning || activeMatrixIds.length < 2}
                      onClick={() => startMatrix()}
                    >
                      {matrixRunning ? `采集中 ${matrixPct}%` : `采集样本（${activeMatrixIds.length}人）`}
                    </button>
                    {matrixRunning && (
                      <>
                        <button type="button" className="btn-secondary" onClick={toggleMatrixPause}>
                          {matrixPaused ? '继续' : '暂停'}
                        </button>
                        <button type="button" className="btn-accent" onClick={stopMatrix}>
                          停止
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}

              {telemetryMode === 'single' && (
                <>
                  <label className="tourney-seed-label">
                    目标角色
                    <select
                      value={singleTargetId}
                      disabled={singleRunning}
                      onChange={(e) => setSingleTargetId(e.target.value)}
                    >
                      {STARTER_FIGHTERS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}（{STYLE_LABELS[f.style]}）
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="size-selector">
                    <span className="tool-label">对手池</span>
                    <PoolScopePills
                      scope={singlePool}
                      customCount={singleCustomIds.length}
                      disabled={singleRunning}
                      onSelect={(next) => {
                        setSinglePool(next);
                        if (next === 'custom') setSingleCustomOpen(true);
                      }}
                    />
                  </div>

                  <div className="size-selector">
                    <span className="tool-label">场次/人</span>
                    <div className="size-pills">
                      {([20, 50, 100, 200, 500, 1000] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          className={`btn-pill ${singleMatchesPerOpp === cnt ? 'active' : ''}`}
                          disabled={singleRunning}
                          onClick={() => setSingleMatchesPerOpp(cnt)}
                        >
                          {cnt}场
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={singleMatchesPerOpp}
                        disabled={singleRunning}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(5000, Math.floor(Number(e.target.value) || 1)));
                          setSingleMatchesPerOpp(v);
                        }}
                        title="自定义每名对手场次（1~5000）"
                        style={{ width: '68px', padding: '2px 6px', fontSize: '0.82rem' }}
                      />
                    </div>
                  </div>

                  <label className="tourney-seed-label">
                    种子
                    <input
                      value={singleSeed}
                      disabled={singleRunning}
                      onChange={(e) => setSingleSeed(e.target.value)}
                      placeholder="留空则自动随机"
                    />
                  </label>

                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={singleRunning}
                    onClick={() => setSingleSeed(generateRandomSeed('s'))}
                  >
                    随机种子
                  </button>

                  <div className="btn-group toolbar-cta">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={singleRunning || activeSingleIds.filter((id) => id !== singleTargetId).length < 1}
                      onClick={() => startSingle()}
                    >
                      {singleRunning
                        ? `体检中 ${singlePct}%`
                        : `开始体检（${(activeSingleIds.filter((id) => id !== singleTargetId).length * singleMatchesPerOpp).toLocaleString()}局）`}
                    </button>
                    {lastSingleRun && !singleRunning && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => startSingle(lastSingleRun)}
                        title={`使用上次条件重跑（${FIGHTER_MAP[lastSingleRun.targetId]?.name ?? lastSingleRun.targetId} · ${lastSingleRun.opponentIds.length}名对手 · 每人${lastSingleRun.matchesPerOpp}场 · 种子 ${lastSingleRun.seed}）`}
                      >
                        同条件重跑
                      </button>
                    )}
                    {singleRunning && (
                      <>
                        <button type="button" className="btn-secondary" onClick={toggleSinglePause}>
                          {singlePaused ? '继续' : '暂停'}
                        </button>
                        <button type="button" className="btn-accent" onClick={stopSingle}>
                          停止
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {telemetryMode === 'roster' && !matrixResult && matrixPool === 'custom' && (
              <CustomPoolDrawer
                selectedIds={matrixCustomIds}
                onChange={setMatrixCustomIds}
                minRequired={2}
                disabled={matrixRunning}
                expanded={matrixCustomOpen}
                onToggleExpand={() => setMatrixCustomOpen((v) => !v)}
              />
            )}

            {telemetryMode === 'single' && singlePool === 'custom' && (
              <CustomPoolDrawer
                selectedIds={singleCustomIds}
                onChange={setSingleCustomIds}
                minRequired={2}
                disabled={singleRunning}
                expanded={singleCustomOpen}
                onToggleExpand={() => setSingleCustomOpen((v) => !v)}
              />
            )}
          </div>

          {telemetryMode === 'roster' ? (
            <>
              {matrixRunning && (
                <div className="stage-box progress-card">
                  <div className="progress-head">
                    <span>正在采集全员战斗数据...</span>
                    <strong>
                      {matrixProgress.done} / {matrixProgress.total} 对（{matrixPct}%）
                    </strong>
                  </div>
                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${matrixPct}%` }} />
                  </div>
                </div>
              )}

              {!matrixResult && !matrixRunning && (
                <EmptyState
                  icon={EmptyIcons.telemetry}
                  title="还没有采集到样本"
                  hint="点击上方「采集样本」，或在「天梯与热力图」中运行一次循环赛，即可查看并导出全员多维数据。"
                />
              )}

              {matrixResult && rosterDiagnostics && (
                <div className="analytics-stack">
                  <div className="telemetry-export-bar">
                    <div className="tourney-export-left">
                      <strong>数据导出</strong>
                      <div className="diag-strip">
                        <span className="diag-pill">
                          {matrixResult.fighterIds.length} 人 · {matrixResult.totalBattles.toLocaleString()} 场 · 种子 {matrixResult.baseSeed}
                        </span>
                        {rosterDiagnostics.overpowered.length > 0 && (
                          <span className="diag-pill">
                            T0(≥72%) {rosterDiagnostics.overpowered.length}人
                          </span>
                        )}
                        {rosterDiagnostics.underpowered.length > 0 && (
                          <span className="diag-pill warn">
                            弱势(≤28%) {rosterDiagnostics.underpowered.length}人
                          </span>
                        )}
                        {rosterDiagnostics.deadSkills.length > 0 && (
                          <span className="diag-pill warn">
                            零触发技 {rosterDiagnostics.deadSkills.length}个
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="tourney-export-right">
                      <select
                        className="compact-select"
                        value={rosterExportFmt}
                        onChange={(e) => setRosterExportFmt(e.target.value as TelemetryExportFormat)}
                        aria-label="数据导出格式"
                      >
                        <option value="json">JSON</option>
                        <option value="csv">CSV</option>
                        <option value="markdown">Markdown 诊断</option>
                      </select>
                      {rosterExportFmt === 'json' && (
                        <label className="check-label">
                          <input
                            type="checkbox"
                            checked={includeMatrixInJson}
                            onChange={(e) => setIncludeMatrixInJson(e.target.checked)}
                          />
                          附带矩阵
                        </label>
                      )}
                      <button
                        type="button"
                        className="btn-primary btn-xs"
                        onClick={handleCopyRosterTelemetry}
                      >
                        {rosterCopied ? '已复制 ✓' : '复制'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-xs"
                        onClick={handleDownloadRosterTelemetry}
                      >
                        下载
                      </button>
                    </div>
                  </div>

                  <section className="stage-box">
                    <div className="pool-header">
                      <div>
                        <h3>全员指标总表</h3>
                        <span className="subtitle">点击表头排序 · 点击行在下方展开单人画像</span>
                      </div>
                      <div className="pool-filters">
                        <input
                          type="text"
                          className="pool-search"
                          placeholder="搜索角色..."
                          value={tierSearch}
                          onChange={(e) => setTierSearch(e.target.value)}
                        />
                        <div className="size-pills">
                          {(
                            [
                              ['all', '全部'],
                              ['strike', '打击'],
                              ['hybrid', '复合'],
                              ['throw', '投'],
                              ['grapple', '组'],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              className={`btn-pill ${styleFilter === key ? 'active' : ''}`}
                              onClick={() => setStyleFilter(key)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="analytics-table-scroll">
                      <table className="analytics-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>斗技者</th>
                            <th>流派</th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('winRate')}>
                              胜率 {telemetrySort === 'winRate' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('avgTurns')}>
                              均T {telemetrySort === 'avgTurns' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('avgDamageDealtPerTurn')}>
                              输出/T {telemetrySort === 'avgDamageDealtPerTurn' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('avgDamageTakenPerTurn')}>
                              掉血/T {telemetrySort === 'avgDamageTakenPerTurn' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('clashWinRate')}>
                              拼点% {telemetrySort === 'clashWinRate' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('normalHitRate')}>
                              命中% {telemetrySort === 'normalHitRate' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('skillsCastPerTurn')}>
                              技能/T {telemetrySort === 'skillsCastPerTurn' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('skillPerceivedByOpponentRate')}>
                              被识破% {telemetrySort === 'skillPerceivedByOpponentRate' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                            <th className="sortable" onClick={() => toggleTelemetrySort('avgDodgesPerMatch')}>
                              闪避 {telemetrySort === 'avgDodgesPerMatch' ? (telemetrySortAsc ? '↑' : '↓') : ''}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortedTelemetryProfiles.map((p, idx) => {
                            const isSel = inspectedRosterResult?.fighterId === p.fighterId;
                            return (
                              <tr
                                key={p.fighterId}
                                className={isSel ? 'row-selected' : ''}
                                onClick={() => setTelemetryInspectId(p.fighterId)}
                              >
                                <td>{idx + 1}</td>
                                <td>
                                  <span className={`tier-badge tier-${p.tier}`} style={{ marginRight: 6 }}>
                                    {p.tier}
                                  </span>
                                  <strong>{p.name}</strong>
                                </td>
                                <td>
                                  <span className={`style-tag style-${p.style}`}>
                                    {STYLE_LABELS[p.style]}
                                  </span>
                                </td>
                                <td><strong>{p.winRate}%</strong></td>
                                <td>{p.avgTurns}T</td>
                                <td className="pos">{p.avgDamageDealtPerTurn}</td>
                                <td className="neg">{p.avgDamageTakenPerTurn}</td>
                                <td>{p.clashWinRate}%</td>
                                <td>{p.normalHitRate}%</td>
                                <td>{p.skillsCastPerTurn}</td>
                                <td>{p.skillPerceivedByOpponentRate}%</td>
                                <td>{p.avgDodgesPerMatch}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {inspectedRosterResult && (
                    <FighterTelemetryDetailCard
                      result={inspectedRosterResult}
                      onOpenMatchupInArena={onOpenMatchupInArena}
                    />
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              {singleRunning && (
                <div className="stage-box progress-card">
                  <div className="progress-head">
                    <span>单选手专项对位模拟中...</span>
                    <strong>
                      {singleProgress.done} / {singleProgress.total} 名对手（{singlePct}%）
                    </strong>
                  </div>
                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${singlePct}%` }} />
                  </div>
                </div>
              )}

              {!singleResult && !singleRunning && (
                <EmptyState
                  icon={EmptyIcons.single}
                  title="还没有单选手体检数据"
                  hint="选择目标角色与对手池后点击「开始体检」，生成逐技能统计与全对手对位明细。"
                />
              )}

              {singleResult && (
                <>
                  <FighterTelemetryDetailCard
                    result={singleResult}
                    onOpenMatchupInArena={onOpenMatchupInArena}
                  />
                  <BalanceInsightsPanel
                    result={singleResult}
                    poolLabel={POOL_LABELS[singlePool]}
                    anomalies={singleResult.anomalies}
                    onJumpToMatch={(a, b) => onOpenMatchupInArena(a, b)}
                  />
                </>
              )}
            </>
          )}
        </>
      )}

      {subTab === 'tourney' && (
        <>
          <div className="compact-toolbar">
            <div className="compact-toolbar-row">
              <div className="size-selector">
                <span className="tool-label">参赛名单池</span>
                <PoolScopePills
                  scope={tourneyPool}
                  customCount={tourneyCustomIds.length}
                  disabled={tourneyRunning}
                  onSelect={(next) => {
                    setTourneyPool(next);
                    if (next === 'custom') setTourneyCustomOpen(true);
                  }}
                />
              </div>

              <div className="size-selector">
                <span className="tool-label">赛制规模</span>
                <div className="size-pills">
                  {([4, 8, 16, 32] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`btn-pill ${tourneyBracketSize === sz ? 'active' : ''}`}
                      disabled={tourneyRunning}
                      onClick={() => setTourneyBracketSize(sz)}
                    >
                      {sz}人
                    </button>
                  ))}
                </div>
              </div>

              <div className="size-selector">
                <span className="tool-label">模拟届数</span>
                <div className="size-pills">
                  {([50, 100, 200, 500] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={`btn-pill ${tourneyRuns === cnt ? 'active' : ''}`}
                      disabled={tourneyRunning}
                      onClick={() => setTourneyRuns(cnt)}
                    >
                      {cnt}届
                    </button>
                  ))}
                </div>
              </div>

              <label className="tourney-seed-label">
                种子
                <input
                  value={tourneySeed}
                  disabled={tourneyRunning}
                  onChange={(e) => setTourneySeed(e.target.value)}
                  placeholder="留空则自动随机"
                />
              </label>

              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={tourneyRunning}
                onClick={() => setTourneySeed(generateRandomSeed('t'))}
              >
                随机种子
              </button>

              <label
                className="check-label tourney-damage-toggle"
                title="开启后：赛后按累计受伤次数掷 1d10 医务室恢复表，第 3 次受伤起锁定 HP 上限"
              >
                <input
                  type="checkbox"
                  checked={tourneyBattleDamage}
                  disabled={tourneyRunning}
                  onChange={(e) => setTourneyBattleDamage(e.target.checked)}
                />
                开启战损
              </label>

              <div className="btn-group toolbar-cta">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={tourneyRunning || activeTourneyIds.length < tourneyBracketSize}
                  onClick={() => startTourney()}
                  title={
                    activeTourneyIds.length < tourneyBracketSize
                      ? `当前池子仅 ${activeTourneyIds.length} 人，不足 ${tourneyBracketSize} 人赛制`
                      : undefined
                  }
                >
                  {tourneyRunning
                    ? `连跑中 ${tourneyPct}%`
                    : `模拟 ${tourneyRuns} 届（${activeTourneyIds.length}抽${tourneyBracketSize}）`}
                </button>
                {lastTourneyRun && !tourneyRunning && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => startTourney(lastTourneyRun)}
                    title={`使用上次条件重跑（${lastTourneyRun.poolIds.length}抽${lastTourneyRun.bracketSize} · ${lastTourneyRun.runs}届${lastTourneyRun.battleDamage ? ' · 战损' : ''} · 种子 ${lastTourneyRun.seed}）`}
                  >
                    同条件重跑
                  </button>
                )}
                {tourneyRunning && (
                  <>
                    <button type="button" className="btn-secondary" onClick={toggleTourneyPause}>
                      {tourneyPaused ? '继续' : '暂停'}
                    </button>
                    <button type="button" className="btn-accent" onClick={stopTourney}>
                      停止
                    </button>
                  </>
                )}
              </div>
            </div>

            {tourneyPool === 'custom' && (
              <CustomPoolDrawer
                selectedIds={tourneyCustomIds}
                onChange={setTourneyCustomIds}
                minRequired={tourneyBracketSize}
                disabled={tourneyRunning}
                expanded={tourneyCustomOpen}
                onToggleExpand={() => setTourneyCustomOpen((v) => !v)}
              />
            )}
          </div>

          {tourneyRunning && (
            <div className="stage-box progress-card">
              <div className="progress-head">
                <span>
                  正在连跑 {tourneyBracketSize} 人单败淘汰赛{tourneyBattleDamage ? '（战损模式）' : ''}
                </span>
                <strong>
                  {tourneyProgress.done} / {tourneyProgress.total} 届（{tourneyPct}%）
                </strong>
              </div>
              <div className="progress-bar-track">
                <div className="progress-bar-fill" style={{ width: `${tourneyPct}%` }} />
              </div>
            </div>
          )}

          {!tourneyResult && !tourneyRunning && (
            <EmptyState
              icon={EmptyIcons.tourney}
              title="还没有批量淘汰赛统计"
              hint="选择参赛池与赛制规模（4/8/16/32 人）后点击模拟，统计真实淘汰赛下的夺冠率、四强率与一轮游风险。"
            />
          )}

          {tourneyResult && tourneyKpis && (
            <div className="analytics-stack">
              <div className="kpi-grid">
                <div className="kpi-card">
                  <span className="kpi-label">模拟规模</span>
                  <strong>{tourneyResult.runs} 届</strong>
                  <span className="kpi-sub">
                    {tourneyResult.poolSize}抽{tourneyResult.bracketSize} · {tourneyResult.totalMatches.toLocaleString()} 场
                    {tourneyResult.battleDamage ? ' · 战损模式' : ''} · 种子 {tourneyResult.baseSeed}
                  </span>
                </div>
                <div className="kpi-card">
                  <span className="kpi-label">夺冠王</span>
                  <strong>{tourneyKpis.topChamp.name}</strong>
                  <span className="kpi-sub">
                    夺冠率 {tourneyKpis.topChamp.championRate}%（{tourneyKpis.topChamp.championships} 冠）
                  </span>
                </div>
                <div className="kpi-card">
                  <span className="kpi-label">最稳四强</span>
                  <strong>{tourneyKpis.topSemi.name}</strong>
                  <span className="kpi-sub">四强率 {tourneyKpis.topSemi.semifinalsRate}%</span>
                </div>
                <div className="kpi-card">
                  <span className="kpi-label">一轮游之王</span>
                  <strong>{tourneyKpis.topR1Exit.name}</strong>
                  <span className="kpi-sub">首轮出局率 {tourneyKpis.topR1Exit.round1ExitRate}%</span>
                </div>
              </div>

              <section className="stage-box">
                <div className="pool-header">
                  <h3>淘汰赛战绩总榜</h3>
                  <span className="subtitle">
                    点击表头排序 · 参赛池 {tourneyResult.poolSize} 人 / {tourneyResult.bracketSize} 人单败
                    {tourneyResult.battleDamage ? ' · 战损模式' : ''} · 种子 {tourneyResult.baseSeed}
                  </span>
                </div>

                <div className="analytics-table-scroll">
                  <table className="analytics-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>斗技者</th>
                        <th>流派</th>
                        <th>参赛届</th>
                        <th className="sortable" onClick={() => toggleTourneySort('championRate')}>
                          夺冠 {sortField === 'championRate' ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                        <th className="sortable" onClick={() => toggleTourneySort('finalsRate')}>
                          决赛% {sortField === 'finalsRate' ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                        <th className="sortable" onClick={() => toggleTourneySort('semifinalsRate')}>
                          四强% {sortField === 'semifinalsRate' ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                        <th className="sortable" onClick={() => toggleTourneySort('round1ExitRate')}>
                          一轮游% {sortField === 'round1ExitRate' ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                        <th className="sortable" onClick={() => toggleTourneySort('matchWinRate')}>
                          单场胜% {sortField === 'matchWinRate' ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                        <th className="sortable" onClick={() => toggleTourneySort('avgWinsPerEntry')}>
                          均胜场 {sortField === 'avgWinsPerEntry' ? (sortAsc ? '↑' : '↓') : ''}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedTourneyEntries.map((e, idx) => (
                        <tr key={e.fighterId}>
                          <td>{idx + 1}</td>
                          <td>
                            <strong>{e.name}</strong>
                            {e.title && <span className="table-sub">{e.title}</span>}
                          </td>
                          <td>
                            <span className={`style-tag style-${e.style}`}>
                              {STYLE_LABELS[e.style]}
                            </span>
                          </td>
                          <td>{e.appearances}</td>
                          <td>
                            <div className="rate-cell">
                              <div className="mini-bar-track">
                                <div
                                  className="mini-bar-fill is-gold"
                                  style={{ width: `${Math.min(100, e.championRate * 2)}%` }}
                                />
                              </div>
                              <strong>
                                {e.championships} ({e.championRate}%)
                              </strong>
                            </div>
                          </td>
                          <td>{e.finalsRate}%</td>
                          <td>
                            <div className="rate-cell">
                              <div className="mini-bar-track">
                                <div
                                  className="mini-bar-fill"
                                  style={{ width: `${e.semifinalsRate}%` }}
                                />
                              </div>
                              <span>{e.semifinalsRate}%</span>
                            </div>
                          </td>
                          <td className="neg">{e.round1ExitRate}%</td>
                          <td>{e.matchWinRate}%</td>
                          <td>{e.avgWinsPerEntry}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
