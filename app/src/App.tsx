import { useEffect, useRef, useState } from 'react';
import {
  BattleLogList,
  FormulaInline,
  SKILL_CAT_LABELS,
  STYLE_LABELS,
  copyTextToClipboard,
} from './components/BattleShared';
import { AnalyticsView } from './components/AnalyticsView';
import { FighterCodexView } from './components/FighterCodexView';
import { FighterStatusSection } from './components/FighterStatusSection';
import { MatchRecapPanel } from './components/MatchRecapPanel';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';
import { ThemeToggle } from './components/ThemeToggle';
import { TournamentView } from './components/TournamentView';
import type { ActiveTournamentMatch } from './components/TournamentView';
import { MOBILE_ARENA_QUERY } from './styles/breakpoints';
import {
  BattleEngine,
  buildEffectiveDamageTable,
  exportBattleReport,
} from './engine';
import type { BatchSimulationResult, BattleInitOptions } from './engine';
import { SimulationScheduler } from './engine/simScheduler';
import type { FighterState } from './engine/types';
import { FIGHTER_MAP, STARTER_FIGHTERS } from './fighters';

type AppMode = 'arena' | 'codex' | 'kat32' | 'custom' | 'analytics';

const SKILL_NAME_MAP: Record<string, string> = Object.fromEntries(
  STARTER_FIGHTERS.flatMap((f) => f.skills.map((s) => [s.id, s.name])),
);

function FighterPanel({
  engine,
  fighter,
  opponent,
  selectedFighterId,
  onSelectFighter,
  isWinner,
  isInGrappleControl,
  isGrappleVictim,
  onHover,
  onLeave,
}: {
  engine: BattleEngine;
  fighter: FighterState;
  opponent: FighterState;
  selectedFighterId: string;
  onSelectFighter: (id: string) => void;
  isWinner: boolean;
  isInGrappleControl: boolean;
  isGrappleVictim: boolean;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  const [detailsExpanded, setDetailsExpanded] = useState(true);
  const ctx = engine.getContext();
  const hpPct = Math.max(0, Math.min(100, (fighter.hp / fighter.maxHp) * 100));
  const atkDelta = fighter.baseAtk - fighter.def.baseAtk;
  const percDelta = fighter.basePerception - fighter.def.basePerception;
  const dieCount = fighter.def.combatDieCount ?? 1;
  const dieSides = fighter.def.combatDieSides ?? 100;
  const previewTable = buildEffectiveDamageTable(ctx, opponent, fighter).finalSlots;

  const turnAtkSource =
    fighter.turnBonusAtkItems.length > 0
      ? fighter.turnBonusAtkItems
          .map((x) => `${x.source} (${x.amount > 0 ? `+${x.amount}` : x.amount})`)
          .join('、')
      : undefined;
  const nextAtkSource =
    fighter.nextTurnAtkModItems.length > 0
      ? fighter.nextTurnAtkModItems
          .map((x) => `${x.source} (${x.amount > 0 ? `+${x.amount}` : x.amount})`)
          .join('、')
      : undefined;
  const multSource =
    fighter.turnDamageMultiplierItems.length > 0
      ? fighter.turnDamageMultiplierItems.map((x) => `${x.source} (×${x.amount})`).join('、')
      : undefined;

  return (
    <section className={`fighter-card ${isWinner ? 'fighter-winner' : ''} ${detailsExpanded ? '' : 'is-folded'}`}>
      <div className="fighter-header">
        <div className="fighter-identity">
          <div className="fighter-picker-row">
            <span className="side-badge">{fighter.side}</span>
            <select
              className="fighter-name-select"
              aria-label={`选择选手 ${fighter.side}`}
              value={selectedFighterId}
              onChange={(e) => onSelectFighter(e.target.value)}
            >
              {STARTER_FIGHTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}（{STYLE_LABELS[f.style]}）
                </option>
              ))}
            </select>
          </div>
          {fighter.def.title && <span className="fighter-title">「{fighter.def.title}」</span>}
        </div>
        <div className="fighter-header-actions">
          <span className={`style-tag style-${fighter.def.style}`}>
            {STYLE_LABELS[fighter.def.style]}
          </span>
          <button
            type="button"
            className="btn-ghost btn-xs fighter-fold-btn"
            onClick={() => setDetailsExpanded((v) => !v)}
            aria-expanded={detailsExpanded}
            title={detailsExpanded ? '收起受击表、被动特质与技能列表' : '展开受击表、被动特质与技能列表'}
          >
            {detailsExpanded ? '收起详情' : '展开详情'}
          </button>
        </div>
      </div>

      <div className="hp-block">
        <div className="hp-label">
          <span>
            HP: <strong>{fighter.hp}</strong> / {fighter.maxHp}
            {fighter.turnDamageDealt > 0 && (
              <span className="turn-dmg-note">（本T输出 {fighter.turnDamageDealt}）</span>
            )}
          </span>
          {fighter.armor > 0 && (
            <span className="armor-badge">
              护甲 {fighter.armor}
              {fighter.flags.noArmorOverflow ? '·无溢出' : ''}
            </span>
          )}
        </div>
        <div className="hp-bar-track">
          <div
            className={`hp-bar-fill ${hpPct <= 30 ? 'low' : hpPct <= 60 ? 'mid' : ''}`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-box">
          <span className="stat-name">ATK</span>
          <span className="stat-val">
            {fighter.baseAtk}
            {atkDelta !== 0 && (
              <span className={`stat-delta ${atkDelta > 0 ? 'pos' : 'neg'}`}>
                {' '}
                ({atkDelta > 0 ? `+${atkDelta}` : atkDelta})
              </span>
            )}
          </span>
          <div className="stat-sub">
            {fighter.turnBonusAtk !== 0 && (
              <span
                className={`stat-chip ${fighter.turnBonusAtk > 0 ? 'pos' : 'neg'} ${turnAtkSource ? 'has-tip' : ''}`}
                onMouseEnter={turnAtkSource ? (e) => onHover(turnAtkSource, e) : undefined}
                onMouseMove={turnAtkSource ? (e) => onHover(turnAtkSource, e) : undefined}
                onMouseLeave={turnAtkSource ? onLeave : undefined}
                title={turnAtkSource}
              >
                本T {fighter.turnBonusAtk > 0 ? `+${fighter.turnBonusAtk}` : fighter.turnBonusAtk}
              </span>
            )}
            {fighter.nextTurnAtkMod !== 0 && (
              <span
                className={`stat-chip ${fighter.nextTurnAtkMod > 0 ? 'pos' : 'neg'} ${nextAtkSource ? 'has-tip' : ''}`}
                onMouseEnter={nextAtkSource ? (e) => onHover(nextAtkSource, e) : undefined}
                onMouseMove={nextAtkSource ? (e) => onHover(nextAtkSource, e) : undefined}
                onMouseLeave={nextAtkSource ? onLeave : undefined}
                title={nextAtkSource}
              >
                下T {fighter.nextTurnAtkMod > 0 ? `+${fighter.nextTurnAtkMod}` : fighter.nextTurnAtkMod}
              </span>
            )}
          </div>
        </div>

        <div className="stat-box">
          <span className="stat-name">察觉</span>
          <span className="stat-val">
            {fighter.basePerception}
            {percDelta !== 0 && (
              <span className={`stat-delta ${percDelta > 0 ? 'pos' : 'neg'}`}>
                {' '}
                ({percDelta > 0 ? `+${percDelta}` : percDelta})
              </span>
            )}
          </span>
          <div className="stat-sub">
            {(fighter.counters.skillPerceptionBonus ?? 0) > 0 && (
              <span className="stat-chip pos">
                对技能 +{fighter.counters.skillPerceptionBonus}
              </span>
            )}
          </div>
        </div>

        <div className="stat-box">
          <span className="stat-name">组技</span>
          <span className="stat-val">{fighter.baseGrapple}</span>
          <div className="stat-sub">
            <span className="stat-muted">
              {fighter.def.defaultGrapple ? '具备组技' : '无组技'}
            </span>
          </div>
        </div>
      </div>

      <div className="meta-strip">
        <span className="meta-chip">拼点 {dieCount}d{dieSides}</span>
        {fighter.turnDamageMultiplier !== 1 && (
          <span
            className={`meta-chip mult ${multSource ? 'has-tip' : ''}`}
            onMouseEnter={multSource ? (e) => onHover(multSource, e) : undefined}
            onMouseMove={multSource ? (e) => onHover(multSource, e) : undefined}
            onMouseLeave={multSource ? onLeave : undefined}
            title={multSource}
          >
            本T伤害 ×{fighter.turnDamageMultiplier}
          </span>
        )}
        {fighter.turnClashRollFloor !== undefined && (
          <span className="meta-chip mult">出目保底 {fighter.turnClashRollFloor}</span>
        )}
        {fighter.flags.immuneToOpponentTableMod && (
          <span className="meta-chip lock">受击表锁定</span>
        )}
      </div>

      <FighterStatusSection
        fighter={fighter}
        opponent={opponent}
        isInGrappleControl={isInGrappleControl}
        isGrappleVictim={isGrappleVictim}
        skillNameMap={SKILL_NAME_MAP}
      />

      {detailsExpanded && (
        <>
          <details className="card-section-details">
            <summary>实时受击表预览（被 {opponent.def.name} 攻击）</summary>
            <div className="mini-table-grid">
              {previewTable.map((slot) => {
                const tip = slot.modifiedBy ? `由【${slot.modifiedBy}】修改` : undefined;
                return (
                  <div
                    key={slot.index}
                    className={`mini-slot ${slot.modifiedBy ? 'dt-mod has-tip' : ''}`}
                    onMouseEnter={tip ? (e) => onHover(tip, e) : undefined}
                    onMouseMove={tip ? (e) => onHover(tip, e) : undefined}
                    onMouseLeave={tip ? onLeave : undefined}
                    title={tip}
                  >
                    <span className="mini-num">{slot.index}</span>
                    <span className="mini-label">{slot.label}</span>
                  </div>
                );
              })}
            </div>
          </details>

          <details className="card-section-details" open>
            <summary>被动特质（{fighter.def.passives.length}）</summary>
            {fighter.def.passives.map((p) => (
              <div key={p.name} className="passive-item">
                <strong>【{p.name}】</strong>
                <span>{p.description}</span>
              </div>
            ))}
          </details>

          <div className="skills-section">
            <h3>技能列表（{fighter.def.skills.length}）</h3>
            <ul>
              {fighter.def.skills.map((skill) => {
                const cd = fighter.skillCooldowns[skill.id] ?? 0;
                const uses = fighter.skillUseCounts[skill.id] ?? 0;
                const sealed = fighter.sealedSkillIds.includes(skill.id);
                const exhausted = Boolean(skill.oncePerMatch && uses > 0);
                const condOk = skill.canUse ? skill.canUse(ctx, fighter, opponent) : true;

                let badge = skill.passiveOnly ? '被动触发' : '就绪';
                let badgeCls = skill.passiveOnly ? 'passive' : 'ready';
                if (sealed) {
                  badge = '已封印';
                  badgeCls = 'sealed';
                } else if (exhausted) {
                  badge = '已用完';
                  badgeCls = 'used';
                } else if (!skill.passiveOnly && cd > 0) {
                  badge = `CD ${cd}`;
                  badgeCls = 'cd';
                } else if (!skill.passiveOnly && !condOk) {
                  badge = '条件未满';
                  badgeCls = 'locked';
                }

                return (
                  <li key={skill.id} className="skill-item" title={skill.description}>
                    <div className="skill-top">
                      <div className="skill-title-wrap">
                        <span className={`skill-cat skill-cat-${skill.category}`}>
                          {SKILL_CAT_LABELS[skill.category]}
                        </span>
                        <span className="skill-name">【{skill.name}】</span>
                      </div>
                      <span className={`cd-badge ${badgeCls}`}>{badge}</span>
                    </div>
                    <div className="skill-tags">
                      {skill.triggerLabel && <span className="skill-tag warn">{skill.triggerLabel}</span>}
                      {skill.ct && <span className="skill-tag">CT{skill.ct}</span>}
                      {skill.oncePerMatch && <span className="skill-tag">限一次</span>}
                      {skill.unblockable && <span className="skill-tag warn">免封/破</span>}
                      {skill.phase === 'post_buff' && <span className="skill-tag">后置阶段</span>}
                      {uses > 0 && <span className="skill-tag">已用 {uses} 次</span>}
                    </div>
                    <p className="skill-desc">{skill.description}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>('arena');
  const [fighterAId, setFighterAId] = useState<string>(STARTER_FIGHTERS[0].id);
  const [fighterBId, setFighterBId] = useState<string>(STARTER_FIGHTERS[2].id);
  const [seedInput, setSeedInput] = useState<string>('20261128');
  const [engine, setEngine] = useState<BattleEngine>(
    () =>
      new BattleEngine(
        FIGHTER_MAP[STARTER_FIGHTERS[0].id],
        FIGHTER_MAP[STARTER_FIGHTERS[2].id],
        '20261128',
      ),
  );
  const [, setTick] = useState(0);
  const [batchResult, setBatchResult] = useState<BatchSimulationResult | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const batchSchedulerRef = useRef<SimulationScheduler | null>(null);
  const [expandAllTables, setExpandAllTables] = useState(false);
  const [centerTab, setCenterTab] = useState<'log' | 'recap'>('log');
  const [quickCopied, setQuickCopied] = useState(false);
  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [activeTourneyMatch, setActiveTourneyMatch] = useState<ActiveTournamentMatch | null>(null);
  const [battleInitOptions, setBattleInitOptions] = useState<BattleInitOptions | undefined>(undefined);
  const [mobileArenaTab, setMobileArenaTab] = useState<'battle' | 'A' | 'B'>('battle');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_ARENA_QUERY).matches : false,
  );
  const logScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia(MOBILE_ARENA_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleFormulaHover = (text: string, e: React.MouseEvent<HTMLElement>) => {
    const pad = 12;
    const estWidth = Math.min(320, Math.max(120, text.length * 11 + 24));
    const maxX = Math.max(pad, window.innerWidth - estWidth - pad);
    const x = Math.min(Math.max(pad, e.clientX + 12), maxX);
    const y = e.clientY - 38 < pad ? Math.min(window.innerHeight - 48, e.clientY + 18) : e.clientY - 38;
    setTooltip({ text, x, y });
  };
  const handleFormulaLeave = () => {
    setTooltip(null);
  };

  useEffect(() => {
    if (!tooltip) return;
    const dismiss = () => setTooltip(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('click', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('click', dismiss);
    };
  }, [tooltip]);

  const fA = FIGHTER_MAP[fighterAId];
  const fB = FIGHTER_MAP[fighterBId];

  const resetBattle = (nextA = fighterAId, nextB = fighterBId, nextSeed = seedInput) => {
    const sameSetup = nextA === fighterAId && nextB === fighterBId && nextSeed === seedInput;
    const nextInit = sameSetup ? battleInitOptions : undefined;
    if (!sameSetup) {
      setBattleInitOptions(undefined);
    }
    setEngine(new BattleEngine(FIGHTER_MAP[nextA], FIGHTER_MAP[nextB], nextSeed, nextInit));
    setBatchResult(null);
    setCenterTab('log');
    setActiveTourneyMatch((prev) =>
      prev &&
      prev.fighterAId === nextA &&
      prev.fighterBId === nextB &&
      prev.seed === nextSeed
        ? prev
        : null,
    );
    setTick((t) => t + 1);
  };

  const handleReplayInArena = (
    nextA: string,
    nextB: string,
    nextSeed: string,
    initOptions?: BattleInitOptions,
  ) => {
    setActiveTourneyMatch(null);
    setBattleInitOptions(initOptions);
    setFighterAId(nextA);
    setFighterBId(nextB);
    setSeedInput(nextSeed);
    setEngine(new BattleEngine(FIGHTER_MAP[nextA], FIGHTER_MAP[nextB], nextSeed, initOptions));
    setBatchResult(null);
    setCenterTab('log');
    setTick((t) => t + 1);
    setMobileArenaTab('battle');
    setAppMode('arena');
  };

  const handlePlayTourneyMatchInArena = (req: ActiveTournamentMatch) => {
    setActiveTourneyMatch(req);
    setBattleInitOptions(req.initOptions);
    setFighterAId(req.fighterAId);
    setFighterBId(req.fighterBId);
    setSeedInput(req.seed);
    setEngine(
      new BattleEngine(FIGHTER_MAP[req.fighterAId], FIGHTER_MAP[req.fighterBId], req.seed, req.initOptions),
    );
    setBatchResult(null);
    setCenterTab('log');
    setTick((t) => t + 1);
    setMobileArenaTab('battle');
    setAppMode('arena');
  };

  const handleOpenMatchupInArena = (nextA: string, nextB: string) => {
    setActiveTourneyMatch(null);
    setBattleInitOptions(undefined);
    setFighterAId(nextA);
    setFighterBId(nextB);
    setEngine(new BattleEngine(FIGHTER_MAP[nextA], FIGHTER_MAP[nextB], seedInput));
    setBatchResult(null);
    setCenterTab('log');
    setTick((t) => t + 1);
    setMobileArenaTab('battle');
    setAppMode('arena');
  };

  const handleQuickCopyReport = async () => {
    const ok = await copyTextToClipboard(
      exportBattleReport(engine.state, seedInput, 'anke', 'debug'),
    );
    if (ok) {
      setQuickCopied(true);
      window.setTimeout(() => setQuickCopied(false), 1800);
    }
  };

  const handleStep = () => {
    engine.stepTurn();
    setTick((t) => t + 1);
  };

  const handleAuto = () => {
    engine.runFullBattle(60);
    setTick((t) => t + 1);
  };

  const handleRandomSeed = () => {
    const newSeed = String(Math.floor(Math.random() * 1_000_000));
    setSeedInput(newSeed);
    resetBattle(fighterAId, fighterBId, newSeed);
  };

  useEffect(() => {
    return () => {
      batchSchedulerRef.current?.dispose();
      batchSchedulerRef.current = null;
    };
  }, []);

  const stopBatch = () => {
    batchSchedulerRef.current?.cancel();
    setBatchRunning(false);
  };

  const handleBatch = () => {
    if (batchRunning) {
      stopBatch();
      return;
    }
    const autoSeed = Math.floor(Math.random() * 900_000) + 100_000;
    if (!batchSchedulerRef.current) {
      batchSchedulerRef.current = new SimulationScheduler();
    }
    setBatchRunning(true);
    setBatchProgress({ done: 0, total: 500 });
    batchSchedulerRef.current.start(
      {
        mode: 'free_batch',
        fighterAId: fA.id,
        fighterBId: fB.id,
        count: 500,
        baseSeed: autoSeed,
      },
      {
        onProgress: (p) => setBatchProgress({ done: p.done, total: p.total }),
        onComplete: (res) => {
          setBatchResult(res);
          setBatchRunning(false);
        },
        onCancelled: () => setBatchRunning(false),
        onError: () => setBatchRunning(false),
      },
    );
  };

  const state = engine.state;
  const latestSnapshot = state.history[state.history.length - 1];

  useEffect(() => {
    const el = logScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [state.events.length, state.turn, state.finished, centerTab]);

  useEffect(() => {
    if (!state.finished || !activeTourneyMatch || activeTourneyMatch.committed) return;
    activeTourneyMatch.commitResult();
    setActiveTourneyMatch((prev) => (prev ? { ...prev, committed: true } : null));
  }, [state.finished, activeTourneyMatch]);

  // 切换模式时把滚动位置归位：window 与各视图内部滚动容器都要复位，
  // 否则从淘汰赛（长页面）跳回自由对决时会停在半截位置，需要手动上滑。
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const resetScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      const shell = document.querySelector('.app-shell');
      if (!shell) return;
      shell.querySelectorAll<HTMLElement>('*').forEach((el) => {
        if (el.scrollTop !== 0) el.scrollTop = 0;
        if (el.scrollLeft !== 0) el.scrollLeft = 0;
      });
      // 战报流例外：它要停在最新一条，而不是回到开头
      const log = logScrollRef.current;
      if (log) log.scrollTop = log.scrollHeight;
    };

    resetScroll();
    // 视图用 display:none 切换，布局在下一帧才生效，追加一次兜底
    const raf = window.requestAnimationFrame(resetScroll);
    return () => window.cancelAnimationFrame(raf);
  }, [appMode]);

  return (
    <div className={`app-shell ${appMode === 'arena' ? 'has-mobile-dock is-arena-mode' : ''}`}>
      <header className="top-bar">
        <div className="title-area">
          <div className="title-top-row">
            <div className="title-brand">
              <h1>平行世界的拳愿淘汰赛</h1>
              <span className="subtitle">安科战斗引擎 · 已收录 {STARTER_FIGHTERS.length} 名斗技者</span>
            </div>
            <nav className="mode-tabs" aria-label="玩法模式切换">
              <button
                type="button"
                className={`mode-tab ${appMode === 'arena' ? 'active' : ''}`}
                onClick={() => setAppMode('arena')}
              >
                自由对决
              </button>
              <button
                type="button"
                className={`mode-tab ${appMode === 'kat32' ? 'active' : ''}`}
                onClick={() => setAppMode('kat32')}
              >
                32人淘汰赛
              </button>
              <button
                type="button"
                className={`mode-tab ${appMode === 'custom' ? 'active' : ''}`}
                onClick={() => setAppMode('custom')}
              >
                自定义淘汰赛
              </button>
              <button
                type="button"
                className={`mode-tab ${appMode === 'analytics' ? 'active' : ''}`}
                onClick={() => setAppMode('analytics')}
              >
                战力天梯与热力图
              </button>
              <button
                type="button"
                className={`mode-tab ${appMode === 'codex' ? 'active' : ''}`}
                onClick={() => setAppMode('codex')}
              >
                人物卡图鉴
              </button>
            </nav>
          </div>
        </div>

        <div className="top-bar-right">
          {appMode === 'arena' && (
            <div className="top-seed-bar desktop-only-inline">
              <span className="top-seed-label">种子</span>
              <input
                aria-label="随机种子"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                onBlur={() => resetBattle()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
              />
              <button type="button" className="btn-secondary btn-xs" onClick={handleRandomSeed}>
                换种子
              </button>
            </div>
          )}
          <ThemeToggle />
        </div>

        {appMode === 'arena' && (
          <div className="arena-controls-wrap mobile-only-controls">
            <div className="mobile-inline-picker">
              <select
                aria-label="选手 A"
                value={fighterAId}
                onChange={(e) => {
                  setFighterAId(e.target.value);
                  resetBattle(e.target.value, fighterBId, seedInput);
                }}
              >
                {STARTER_FIGHTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <span className="mobile-vs">VS</span>
              <select
                aria-label="选手 B"
                value={fighterBId}
                onChange={(e) => {
                  setFighterBId(e.target.value);
                  resetBattle(fighterAId, e.target.value, seedInput);
                }}
              >
                {STARTER_FIGHTERS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-secondary btn-xs mobile-batch-btn"
                onClick={() => {
                  handleBatch();
                  setMobileArenaTab('battle');
                }}
              >
                {batchRunning ? `停止 ${batchProgress.done}/${batchProgress.total}` : '500场'}
              </button>
            </div>
          </div>
        )}
      </header>

      {appMode === 'arena' && (
        <div className="mobile-arena-nav">
          <div className="mobile-hud-pair">
            {(['A', 'B'] as const).map((side) => {
              const ft = state.fighters[side];
              const hpPct = Math.max(0, Math.min(100, (ft.hp / ft.maxHp) * 100));
              const isWin = state.winner === side;
              const isGrappleCtrl = state.activeGrapple?.controller === side;
              const isGrappleVic = state.activeGrapple?.controller === (side === 'A' ? 'B' : 'A');
              const turnAtk = ft.baseAtk + ft.turnBonusAtk;
              const tags: string[] = [];
              if (ft.stunned) tags.push('眩晕');
              if (ft.bleedTurns > 0) tags.push(`流血${ft.bleedTurns}`);
              if (isGrappleCtrl) tags.push('组技控');
              if (isGrappleVic) tags.push('受控');
              return (
                <button
                  key={side}
                  type="button"
                  className={`mobile-hud-card ${mobileArenaTab === side ? 'active' : ''} ${isWin ? 'winner' : ''}`}
                  onClick={() => setMobileArenaTab(side)}
                >
                  <div className="mobile-hud-head">
                    <span className="mobile-hud-name">
                      <span className="mobile-hud-side">{side}</span>
                      {ft.def.name}
                    </span>
                    <span className="mobile-hud-hp">
                      {ft.hp}/{ft.maxHp}
                    </span>
                  </div>
                  <div className="mobile-hud-bar">
                    <div
                      className={`mobile-hud-bar-fill ${hpPct <= 30 ? 'low' : hpPct <= 60 ? 'mid' : ''}`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                  <div className="mobile-hud-stats">
                    <span>攻 {turnAtk}</span>
                    <span>防 {ft.armor}</span>
                    <span>察 {ft.basePerception}</span>
                    {tags.length > 0 && <span className="mobile-hud-tag">{tags.join('·')}</span>}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mobile-arena-tabs" role="tablist" aria-label="自由对决视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={mobileArenaTab === 'battle'}
              className={`mobile-arena-tab ${mobileArenaTab === 'battle' ? 'active' : ''}`}
              onClick={() => setMobileArenaTab('battle')}
            >
              战报
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileArenaTab === 'A'}
              className={`mobile-arena-tab ${mobileArenaTab === 'A' ? 'active' : ''}`}
              onClick={() => setMobileArenaTab('A')}
            >
              A 资料
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileArenaTab === 'B'}
              className={`mobile-arena-tab ${mobileArenaTab === 'B' ? 'active' : ''}`}
              onClick={() => setMobileArenaTab('B')}
            >
              B 资料
            </button>
          </div>
        </div>
      )}

      <main
        className="arena-grid"
        data-mobile-tab={mobileArenaTab}
        style={{ display: appMode === 'arena' ? undefined : 'none' }}
      >
        <div className="arena-slot-a">
          <FighterPanel
            engine={engine}
            fighter={state.fighters.A}
            opponent={state.fighters.B}
            selectedFighterId={fighterAId}
            onSelectFighter={(nextId) => {
              setFighterAId(nextId);
              resetBattle(nextId, fighterBId, seedInput);
            }}
            isWinner={state.winner === 'A'}
            isInGrappleControl={state.activeGrapple?.controller === 'A'}
            isGrappleVictim={state.activeGrapple?.controller === 'B'}
            onHover={handleFormulaHover}
            onLeave={handleFormulaLeave}
          />
        </div>

        <section className="center-stage arena-slot-center">
          {activeTourneyMatch && (
            <div className={`tourney-link-banner ${activeTourneyMatch.committed ? 'is-synced' : ''}`}>
              <div className="tourney-link-info">
                <span className="tourney-link-badge">
                  {activeTourneyMatch.tournamentLabel} · {activeTourneyMatch.matchId}
                </span>
                <span className="tourney-link-status">
                  {activeTourneyMatch.committed
                    ? '✓ 本场赛果已同步回写至淘汰赛'
                    : '逐步模拟中 · 完赛后自动同步赛果（种子已锁定）'}
                </span>
              </div>
              <button
                type="button"
                className="btn-secondary btn-xs"
                onClick={() => setAppMode(activeTourneyMatch.sourceMode)}
              >
                返回淘汰赛
              </button>
            </div>
          )}

          <div className={`turn-banner is-sticky ${!state.finished && !state.activeGrapple ? 'mobile-hide-idle' : ''}`}>
            <div className="turn-banner-info">
              <span className="turn-pill desktop-only-inline">当前回合：T{state.turn}</span>
              {state.finished ? (
                <span className="winner-pill">
                  {state.winner === 'draw'
                    ? `平局：${state.winReason}`
                    : `胜者：${state.fighters[state.winner!].def.name}（${state.winReason}）`}
                </span>
              ) : (
                <span className="status-hint">
                  {state.activeGrapple
                    ? `组技状态：【${state.activeGrapple.spec.name}】(${state.activeGrapple.turnsElapsed}/${state.activeGrapple.totalDuration}T)`
                    : '等待下一回合判定'}
                </span>
              )}
            </div>

            {/* 模拟执行操作统一收口：单局推演 | 批量采样 */}
            <div className="turn-actions">
              <button type="button" className="btn-secondary btn-xs" onClick={() => resetBattle()}>
                重置
              </button>
              <button
                type="button"
                className="btn-primary btn-xs"
                disabled={state.finished}
                onClick={handleStep}
              >
                推进一回合
              </button>
              <button
                type="button"
                className="btn-accent btn-xs"
                disabled={state.finished}
                onClick={handleAuto}
              >
                一键完赛
              </button>
              <span className="turn-actions-divider" aria-hidden="true" />
              <button type="button" className="btn-secondary btn-xs" onClick={handleBatch}>
                {batchRunning ? `模拟中 ${batchProgress.done}/${batchProgress.total}（点此停止）` : '批量 500 场'}
              </button>
            </div>
          </div>

          {latestSnapshot?.lastClash && (
            <div className="stage-box clash-stage-box">
              <div className="clash-box">
                <div className={`clash-side ${latestSnapshot.lastClash.winner === 'A' ? 'win' : ''}`}>
                  <strong>{state.fighters.A.def.name}</strong>
                  <span>
                    {latestSnapshot.lastClash.sideA.formula ? (
                      <FormulaInline
                        formula={latestSnapshot.lastClash.sideA.formula}
                        onHover={handleFormulaHover}
                        onLeave={handleFormulaLeave}
                      />
                    ) : (
                      <>
                        {latestSnapshot.lastClash.sideA.atk}
                        {latestSnapshot.lastClash.sideA.roll !== undefined
                          ? ` + ${latestSnapshot.lastClash.sideA.roll} = ${latestSnapshot.lastClash.sideA.total}`
                          : ''}
                      </>
                    )}
                    {latestSnapshot.lastClash.sideA.note
                      ? ` (${latestSnapshot.lastClash.sideA.note})`
                      : ''}
                  </span>
                </div>
                <span className="vs-label" title={`T${latestSnapshot.turn} 最近拼点`}>
                  T{latestSnapshot.turn} VS
                </span>
                <div className={`clash-side ${latestSnapshot.lastClash.winner === 'B' ? 'win' : ''}`}>
                  <strong>{state.fighters.B.def.name}</strong>
                  <span>
                    {latestSnapshot.lastClash.sideB.formula ? (
                      <FormulaInline
                        formula={latestSnapshot.lastClash.sideB.formula}
                        onHover={handleFormulaHover}
                        onLeave={handleFormulaLeave}
                      />
                    ) : (
                      <>
                        {latestSnapshot.lastClash.sideB.atk}
                        {latestSnapshot.lastClash.sideB.roll !== undefined
                          ? ` + ${latestSnapshot.lastClash.sideB.roll} = ${latestSnapshot.lastClash.sideB.total}`
                          : ''}
                      </>
                    )}
                    {latestSnapshot.lastClash.sideB.note
                      ? ` (${latestSnapshot.lastClash.sideB.note})`
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          )}

          {batchResult && (
            <div className="stage-box batch-box">
              <div className="batch-box-head">
                <h3>批量模拟统计（共 {batchResult.total} 场 · 平均 {batchResult.avgTurns} 回合）</h3>
                <button
                  type="button"
                  className="btn-ghost btn-xs"
                  onClick={() => setBatchResult(null)}
                  aria-label="关闭批量统计"
                >
                  关闭
                </button>
              </div>
              <div className="batch-bars">
                <div>
                  <strong>{fA.name}</strong>：{batchResult.winsA} 胜（{batchResult.winRateA}%）
                </div>
                <div>
                  <strong>{fB.name}</strong>：{batchResult.winsB} 胜（{batchResult.winRateB}%）
                </div>
                {batchResult.draws > 0 && <div>平局：{batchResult.draws} 场</div>}
              </div>
            </div>
          )}

          {(() => {
            const visibleEvents = state.events;
            const showRecapTab = state.finished && !isMobileViewport;
            const activeTab = showRecapTab ? centerTab : 'log';
            return (
              <div className="stage-box log-box arena-stage-panel">
                <div className="log-header">
                  {showRecapTab ? (
                    <div className="stage-tabs" role="tablist" aria-label="战报与复盘切换">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'log'}
                        className={`stage-tab ${activeTab === 'log' ? 'active' : ''}`}
                        onClick={() => setCenterTab('log')}
                      >
                        战斗战报（T{state.turn} · {visibleEvents.length} 条）
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'recap'}
                        className={`stage-tab ${activeTab === 'recap' ? 'active' : ''}`}
                        onClick={() => setCenterTab('recap')}
                      >
                        战后复盘
                        {activeTab !== 'recap' && <span className="stage-tab-dot" aria-hidden="true" />}
                      </button>
                    </div>
                  ) : (
                    <h3>
                      {isMobileViewport
                        ? `战报 · ${visibleEvents.length} 条`
                        : `战斗战报（T${state.turn} · ${visibleEvents.length} 条）`}
                    </h3>
                  )}

                  {activeTab === 'log' && (
                    <div className="btn-group">
                      {state.turn > 0 && (
                        <button
                          type="button"
                          className="btn-secondary btn-xs"
                          onClick={handleQuickCopyReport}
                        >
                          {quickCopied ? '已复制 ✓' : '复制'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-secondary btn-xs"
                        onClick={() => setExpandAllTables((v) => !v)}
                      >
                        {expandAllTables ? '折叠表格' : '展开表格'}
                      </button>
                    </div>
                  )}
                </div>

                {activeTab === 'log' ? (
                  <BattleLogList
                    events={visibleEvents}
                    expandAllTables={expandAllTables}
                    onHover={handleFormulaHover}
                    onLeave={handleFormulaLeave}
                    scrollRef={logScrollRef}
                  />
                ) : (
                  <div className="stage-recap-scroll">
                    <MatchRecapPanel state={state} seed={seedInput} compact />
                  </div>
                )}
              </div>
            );
          })()}
        </section>

        <div className="arena-slot-b">
          <FighterPanel
            engine={engine}
            fighter={state.fighters.B}
            opponent={state.fighters.A}
            selectedFighterId={fighterBId}
            onSelectFighter={(nextId) => {
              setFighterBId(nextId);
              resetBattle(fighterAId, nextId, seedInput);
            }}
            isWinner={state.winner === 'B'}
            isInGrappleControl={state.activeGrapple?.controller === 'B'}
            isGrappleVictim={state.activeGrapple?.controller === 'A'}
            onHover={handleFormulaHover}
            onLeave={handleFormulaLeave}
          />
        </div>
      </main>

      {appMode === 'arena' && (
        <div className="mobile-action-dock" role="toolbar" aria-label="快捷战斗操作">
          <span className={`mobile-dock-turn ${state.finished ? 'finished' : ''}`}>
            {state.finished ? '终' : `T${state.turn}`}
          </span>
          <button
            type="button"
            className="btn-secondary mobile-dock-reset"
            onClick={() => {
              handleRandomSeed();
              setMobileArenaTab('battle');
            }}
          >
            重开
          </button>
          <button
            type="button"
            className="btn-primary mobile-dock-step"
            disabled={state.finished}
            onClick={() => {
              handleStep();
              setMobileArenaTab('battle');
            }}
          >
            下一回合
          </button>
          <button
            type="button"
            className="btn-accent mobile-dock-auto"
            disabled={state.finished}
            onClick={() => {
              handleAuto();
              setMobileArenaTab('battle');
            }}
          >
            一键完赛
          </button>
        </div>
      )}

      <div style={{ display: appMode === 'kat32' ? undefined : 'none' }}>
        <TournamentView
          mode="kat32"
          onHover={handleFormulaHover}
          onLeave={handleFormulaLeave}
          onReplayInArena={handleReplayInArena}
          onPlayMatchInArena={handlePlayTourneyMatchInArena}
        />
      </div>

      <div style={{ display: appMode === 'custom' ? undefined : 'none' }}>
        <TournamentView
          mode="custom"
          onHover={handleFormulaHover}
          onLeave={handleFormulaLeave}
          onReplayInArena={handleReplayInArena}
          onPlayMatchInArena={handlePlayTourneyMatchInArena}
        />
      </div>

      <div style={{ display: appMode === 'analytics' ? undefined : 'none' }}>
        <AnalyticsView onOpenMatchupInArena={handleOpenMatchupInArena} />
      </div>

      <div style={{ display: appMode === 'codex' ? undefined : 'none' }}>
        <FighterCodexView
          onSelectForArena={(side, id) => {
            const nextA = side === 'A' ? id : fighterAId;
            const nextB = side === 'B' ? id : fighterBId;
            setFighterAId(nextA);
            setFighterBId(nextB);
            resetBattle(nextA, nextB, seedInput);
            setMobileArenaTab('battle');
            setAppMode('arena');
          }}
        />
      </div>

      {tooltip && (
        <div className="floating-tip" style={{ left: tooltip.x, top: tooltip.y }}>
          {tooltip.text}
        </div>
      )}
      <PwaUpdatePrompt />
    </div>
  );
}
