import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BattleLogList,
  FormulaInline,
  SKILL_CAT_LABELS,
  STYLE_LABELS,
  copyTextToClipboard,
} from './components/BattleShared';
import { AnalyticsView } from './components/AnalyticsView';
import { BattleReaderModal } from './components/BattleReaderModal';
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
  appendRevealSteps,
  buildEffectiveDamageTable,
  buildRevealSteps,
  createBattleSessionId,
  createPlaybackProgress,
  deriveVisibleBattleView,
  exportBattleReport,
  exportRevealedFragment,
  findStepIndexForEvent,
  jumpPlaybackToStep,
  revealAllPlayback,
  revealPlaybackToTurnEnd,
  stepPlaybackBackward,
  stepPlaybackForward,
  syncPlaybackProgress,
} from './engine';
import type {
  BatchSimulationResult,
  BattleHighlight,
  BattleInitOptions,
  PlaybackProgress,
  RevealStep,
} from './engine';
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
  displayOverride,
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
  displayOverride?: {
    hp: number;
    maxHp: number;
    armor: number;
    atk: number;
    hideLiveDetails?: boolean;
  };
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  const [detailsExpanded, setDetailsExpanded] = useState(true);
  const ctx = engine.getContext();
  const shownHp = displayOverride ? displayOverride.hp : fighter.hp;
  const shownMaxHp = displayOverride ? displayOverride.maxHp : fighter.maxHp;
  const shownArmor = displayOverride ? displayOverride.armor : fighter.armor;
  const shownAtk = displayOverride ? displayOverride.atk : fighter.baseAtk;
  const hideLive = Boolean(displayOverride?.hideLiveDetails);
  const hpPct = Math.max(0, Math.min(100, (shownHp / Math.max(1, shownMaxHp)) * 100));
  const atkDelta = shownAtk - fighter.def.baseAtk;
  const percDelta = hideLive ? 0 : fighter.basePerception - fighter.def.basePerception;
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
            HP: <strong>{shownHp}</strong> / {shownMaxHp}
            {!hideLive && fighter.turnDamageDealt > 0 && (
              <span className="turn-dmg-note">（本T输出 {fighter.turnDamageDealt}）</span>
            )}
          </span>
          {shownArmor > 0 && (
            <span className="armor-badge">
              护甲 {shownArmor}
              {!hideLive && fighter.flags.noArmorOverflow ? '·无溢出' : ''}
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
            {shownAtk}
            {atkDelta !== 0 && (
              <span className={`stat-delta ${atkDelta > 0 ? 'pos' : 'neg'}`}>
                {' '}
                ({atkDelta > 0 ? `+${atkDelta}` : atkDelta})
              </span>
            )}
          </span>
          <div className="stat-sub">
            {!hideLive && fighter.turnBonusAtk !== 0 && (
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
            {!hideLive && fighter.nextTurnAtkMod !== 0 && (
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

      {!hideLive && (
        <FighterStatusSection
          fighter={fighter}
          opponent={opponent}
          isInGrappleControl={isInGrappleControl}
          isGrappleVictim={isGrappleVictim}
          skillNameMap={SKILL_NAME_MAP}
        />
      )}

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

  // R0/R1: Step-by-roll playback state
  const [playbackMode, setPlaybackMode] = useState<'turn' | 'roll'>('turn');
  const [revealSteps, setRevealSteps] = useState<RevealStep[]>(() =>
    buildRevealSteps(engine.state.events, {
      A: engine.state.fighters.A.def.name,
      B: engine.state.fighters.B.def.name,
    }),
  );
  const [convertedEventCount, setConvertedEventCount] = useState<number>(() => engine.state.events.length);
  const [playbackProgress, setPlaybackProgress] = useState<PlaybackProgress>(() => {
    const initSteps = buildRevealSteps(engine.state.events, {
      A: engine.state.fighters.A.def.name,
      B: engine.state.fighters.B.def.name,
    });
    return createPlaybackProgress(createBattleSessionId('arena'), initSteps.length, engine.state.events.length, true);
  });
  const [autoPlay, setAutoPlay] = useState(false);
  const [autoPlaySpeed, setAutoPlaySpeed] = useState<1 | 2 | 3>(1);
  const [userScrolledUp, setUserScrolledUp] = useState(false);

  // R2/R3: Highlight jump & reader modal
  const [highlightedEventIndex, setHighlightedEventIndex] = useState<number | null>(null);
  const [jumpedFromRecap, setJumpedFromRecap] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);

  const resetPlaybackForEngine = useCallback(
    (nextEngine: BattleEngine, revealAllInitial: boolean) => {
      setAutoPlay(false);
      setUserScrolledUp(false);
      setHighlightedEventIndex(null);
      setJumpedFromRecap(false);
      setReaderOpen(false);
      const steps = buildRevealSteps(nextEngine.state.events, {
        A: nextEngine.state.fighters.A.def.name,
        B: nextEngine.state.fighters.B.def.name,
      });
      setRevealSteps(steps);
      setConvertedEventCount(nextEngine.state.events.length);
      setPlaybackProgress(
        createPlaybackProgress(
          createBattleSessionId('arena'),
          steps.length,
          nextEngine.state.events.length,
          revealAllInitial,
        ),
      );
    },
    [],
  );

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
    const nextEngine = new BattleEngine(FIGHTER_MAP[nextA], FIGHTER_MAP[nextB], nextSeed, nextInit);
    setEngine(nextEngine);
    resetPlaybackForEngine(nextEngine, playbackMode === 'turn');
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
    const nextEngine = new BattleEngine(FIGHTER_MAP[nextA], FIGHTER_MAP[nextB], nextSeed, initOptions);
    setEngine(nextEngine);
    resetPlaybackForEngine(nextEngine, playbackMode === 'turn');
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
    const nextEngine = new BattleEngine(
      FIGHTER_MAP[req.fighterAId],
      FIGHTER_MAP[req.fighterBId],
      req.seed,
      req.initOptions,
    );
    setEngine(nextEngine);
    resetPlaybackForEngine(nextEngine, playbackMode === 'turn');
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
    const nextEngine = new BattleEngine(FIGHTER_MAP[nextA], FIGHTER_MAP[nextB], seedInput);
    setEngine(nextEngine);
    resetPlaybackForEngine(nextEngine, playbackMode === 'turn');
    setBatchResult(null);
    setCenterTab('log');
    setTick((t) => t + 1);
    setMobileArenaTab('battle');
    setAppMode('arena');
  };

  const state = engine.state;
  const fighterNames = useMemo(
    () => ({ A: state.fighters.A.def.name, B: state.fighters.B.def.name }),
    [state.fighters.A.def.name, state.fighters.B.def.name],
  );

  const visibleView = useMemo(
    () => deriveVisibleBattleView(state, revealSteps, playbackProgress),
    [state, revealSteps, playbackProgress, state.events.length, state.finished],
  );

  const isRollMode = playbackMode === 'roll';
  const effectiveFinished = isRollMode ? visibleView.isEndingRevealed : state.finished;
  const effectiveTurn = isRollMode ? visibleView.visibleTurn : state.turn;
  const effectiveWinner = isRollMode ? visibleView.visibleWinner : state.winner;
  const effectiveWinReason = isRollMode ? visibleView.visibleWinReason : state.winReason;

  const ensureStepsSynced = useCallback(
    (autoAdvanceToEnd = false): RevealStep[] => {
      const nextSteps = appendRevealSteps(revealSteps, engine.state.events, convertedEventCount, fighterNames);
      if (nextSteps !== revealSteps) {
        setRevealSteps(nextSteps);
        setConvertedEventCount(engine.state.events.length);
      }
      setPlaybackProgress((prev) =>
        syncPlaybackProgress(prev, nextSteps.length, engine.state.events.length, autoAdvanceToEnd),
      );
      return nextSteps;
    },
    [revealSteps, engine, convertedEventCount, fighterNames],
  );

  const handleQuickCopyReport = async () => {
    const content =
      isRollMode && !effectiveFinished
        ? exportRevealedFragment(state, seedInput, visibleView)
        : exportBattleReport(state, seedInput, 'anke', 'debug');
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setQuickCopied(true);
      window.setTimeout(() => setQuickCopied(false), 1800);
    }
  };

  const handleStep = () => {
    engine.stepTurn();
    const nextSteps = appendRevealSteps(revealSteps, engine.state.events, convertedEventCount, fighterNames);
    setRevealSteps(nextSteps);
    setConvertedEventCount(engine.state.events.length);
    setPlaybackProgress((prev) =>
      syncPlaybackProgress(prev, nextSteps.length, engine.state.events.length, true),
    );
    setTick((t) => t + 1);
  };

  const handleAuto = () => {
    setAutoPlay(false);
    engine.runFullBattle(60);
    const nextSteps = appendRevealSteps(revealSteps, engine.state.events, convertedEventCount, fighterNames);
    setRevealSteps(nextSteps);
    setConvertedEventCount(engine.state.events.length);
    setPlaybackProgress((prev) =>
      syncPlaybackProgress(prev, nextSteps.length, engine.state.events.length, true),
    );
    setTick((t) => t + 1);
  };

  // R1 unified step-by-roll advance entry
  const handleRollNext = useCallback(() => {
    if (playbackProgress.cursorStepIndex < revealSteps.length - 1) {
      setPlaybackProgress((prev) => stepPlaybackForward(prev, revealSteps.length));
      return;
    }
    if (engine.state.finished) {
      setAutoPlay(false);
      return;
    }
    const prevStepsLen = revealSteps.length;
    engine.stepTurn();
    const nextSteps = appendRevealSteps(revealSteps, engine.state.events, convertedEventCount, fighterNames);
    setRevealSteps(nextSteps);
    setConvertedEventCount(engine.state.events.length);
    setPlaybackProgress((prev) => {
      const synced = syncPlaybackProgress(prev, nextSteps.length, engine.state.events.length, false);
      if (nextSteps.length > prevStepsLen) {
        return stepPlaybackForward(synced, nextSteps.length);
      }
      return synced;
    });
    setTick((t) => t + 1);
  }, [playbackProgress.cursorStepIndex, revealSteps, engine, convertedEventCount, fighterNames]);

  const handleRollPrev = useCallback(() => {
    setAutoPlay(false);
    setPlaybackProgress((prev) => stepPlaybackBackward(prev));
  }, []);

  const handleRollFinishTurn = useCallback(() => {
    setAutoPlay(false);
    if (playbackProgress.cursorStepIndex < revealSteps.length - 1) {
      setPlaybackProgress((prev) => revealPlaybackToTurnEnd(prev, revealSteps));
      return;
    }
    if (engine.state.finished) return;
    engine.stepTurn();
    const nextSteps = appendRevealSteps(revealSteps, engine.state.events, convertedEventCount, fighterNames);
    setRevealSteps(nextSteps);
    setConvertedEventCount(engine.state.events.length);
    setPlaybackProgress((prev) => {
      const synced = syncPlaybackProgress(prev, nextSteps.length, engine.state.events.length, false);
      return revealPlaybackToTurnEnd(synced, nextSteps, engine.state.turn);
    });
    setTick((t) => t + 1);
  }, [playbackProgress.cursorStepIndex, revealSteps, engine, convertedEventCount, fighterNames]);

  const handleRollRevealAll = useCallback(() => {
    setAutoPlay(false);
    if (!engine.state.finished) {
      engine.runFullBattle(60);
    }
    const nextSteps = appendRevealSteps(revealSteps, engine.state.events, convertedEventCount, fighterNames);
    setRevealSteps(nextSteps);
    setConvertedEventCount(engine.state.events.length);
    setPlaybackProgress((prev) => {
      const synced = syncPlaybackProgress(prev, nextSteps.length, engine.state.events.length, false);
      return revealAllPlayback(synced, nextSteps.length);
    });
    setTick((t) => t + 1);
  }, [engine, revealSteps, convertedEventCount, fighterNames]);

  const handleTogglePlaybackMode = (nextMode: 'turn' | 'roll') => {
    if (nextMode === playbackMode) return;
    setAutoPlay(false);
    setPlaybackMode(nextMode);
    if (nextMode === 'turn') {
      ensureStepsSynced(true);
    } else {
      const nextSteps = ensureStepsSynced(false);
      // If battle already finished and user switches to roll mode to watch from start, keep current cursor unless they want to step back
      if (nextSteps.length > 0 && playbackProgress.cursorStepIndex < 0) {
        setPlaybackProgress((prev) => jumpPlaybackToStep(prev, 0, nextSteps.length, true));
      }
    }
  };

  // Auto-play timer for roll mode
  useEffect(() => {
    if (!autoPlay || !isRollMode || appMode !== 'arena' || readerOpen) return;
    if (effectiveFinished) {
      setAutoPlay(false);
      return;
    }
    const delayMs = autoPlaySpeed === 3 ? 280 : autoPlaySpeed === 2 ? 550 : 950;
    const timer = window.setTimeout(() => {
      handleRollNext();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [autoPlay, isRollMode, appMode, readerOpen, effectiveFinished, autoPlaySpeed, handleRollNext]);

  // Desktop keyboard shortcuts for roll mode (skip inputs/selects/textareas)
  useEffect(() => {
    if (!isRollMode || appMode !== 'arena' || readerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleRollNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleRollPrev();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleRollFinishTurn();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setAutoPlay((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRollMode, appMode, readerOpen, handleRollNext, handleRollPrev, handleRollFinishTurn]);

  const handleJumpToHighlight = useCallback(
    (highlight: BattleHighlight) => {
      setCenterTab('log');
      setJumpedFromRecap(true);
      if (highlight.eventIndex !== undefined) {
        if (isRollMode) {
          const stepIdx = findStepIndexForEvent(revealSteps, highlight.eventIndex, true);
          if (stepIdx >= 0) {
            setPlaybackProgress((prev) => jumpPlaybackToStep(prev, stepIdx, revealSteps.length, true));
          }
        }
        setHighlightedEventIndex(highlight.eventIndex);
        window.requestAnimationFrame(() => {
          const target = logScrollRef.current?.querySelector<HTMLElement>(
            `[data-event-index="${highlight.eventIndex}"]`,
          );
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        });
      } else {
        window.requestAnimationFrame(() => {
          const target = logScrollRef.current?.querySelector<HTMLElement>(`[data-turn="${highlight.turn}"]`);
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      }
    },
    [isRollMode, revealSteps],
  );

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

  const latestSnapshot = state.history[state.history.length - 1];

  useEffect(() => {
    if (userScrolledUp || highlightedEventIndex !== null) return;
    const el = logScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [
    state.events.length,
    state.turn,
    state.finished,
    centerTab,
    playbackProgress.cursorStepIndex,
    userScrolledUp,
    highlightedEventIndex,
  ]);

  const handleLogScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setUserScrolledUp(distFromBottom > 48);
  };

  // R1 Tournament commit boundary: only commit once effectiveFinished is true
  useEffect(() => {
    if (!effectiveFinished || !activeTourneyMatch || activeTourneyMatch.committed) return;
    activeTourneyMatch.commitResult();
    setActiveTourneyMatch((prev) => (prev ? { ...prev, committed: true } : null));
  }, [effectiveFinished, activeTourneyMatch]);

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
              const snap = visibleView.visibleSnapshot;
              const curHp = isRollMode ? (side === 'A' ? snap.hpA : snap.hpB) : ft.hp;
              const curMaxHp = isRollMode ? (side === 'A' ? snap.maxHpA : snap.maxHpB) : ft.maxHp;
              const curArmor = isRollMode ? (side === 'A' ? snap.armorA : snap.armorB) : ft.armor;
              const hpPct = Math.max(0, Math.min(100, (curHp / Math.max(1, curMaxHp)) * 100));
              const isWin = effectiveWinner === side;
              const isGrappleCtrl = isRollMode
                ? snap.grappleController === side
                : state.activeGrapple?.controller === side;
              const isGrappleVic = isRollMode
                ? snap.grappleController === (side === 'A' ? 'B' : 'A')
                : state.activeGrapple?.controller === (side === 'A' ? 'B' : 'A');
              const turnAtk = isRollMode ? (side === 'A' ? snap.atkA : snap.atkB) : ft.baseAtk + ft.turnBonusAtk;
              const tags: string[] = [];
              const isStun = isRollMode ? Boolean(side === 'A' ? snap.stunA : snap.stunB) : ft.stunned;
              const curBleed = isRollMode ? (side === 'A' ? snap.bleedA ?? 0 : snap.bleedB ?? 0) : ft.bleedTurns;
              if (isStun) tags.push('眩晕');
              if (curBleed > 0) tags.push(`流血${curBleed}`);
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
                      {curHp}/{curMaxHp}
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
                    <span>防 {curArmor}</span>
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
            isWinner={effectiveWinner === 'A'}
            isInGrappleControl={
              isRollMode
                ? visibleView.visibleSnapshot.grappleController === 'A'
                : state.activeGrapple?.controller === 'A'
            }
            isGrappleVictim={
              isRollMode
                ? visibleView.visibleSnapshot.grappleController === 'B'
                : state.activeGrapple?.controller === 'B'
            }
            displayOverride={
              isRollMode
                ? {
                    hp: visibleView.visibleSnapshot.hpA,
                    maxHp: visibleView.visibleSnapshot.maxHpA,
                    armor: visibleView.visibleSnapshot.armorA,
                    atk: visibleView.visibleSnapshot.atkA,
                    hideLiveDetails: !effectiveFinished,
                  }
                : undefined
            }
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
                    : isRollMode
                      ? '逐骰观看中 · 揭晓终局后自动同步赛果（返回淘汰赛将保留进度）'
                      : '逐步模拟中 · 完赛后自动同步赛果（种子已锁定）'}
                </span>
              </div>
              <button
                type="button"
                className="btn-secondary btn-xs"
                onClick={() => {
                  setAutoPlay(false);
                  setAppMode(activeTourneyMatch.sourceMode);
                }}
              >
                返回淘汰赛
              </button>
            </div>
          )}

          <div
            className={`turn-banner is-sticky ${!effectiveFinished && !state.activeGrapple && !isRollMode ? 'mobile-hide-idle' : ''}`}
          >
            <div className="turn-banner-info">
              <span className="turn-pill desktop-only-inline">当前回合：T{effectiveTurn}</span>
              <div className="playback-mode-switch" role="group" aria-label="播放模式切换">
                <button
                  type="button"
                  className={`pm-btn ${playbackMode === 'turn' ? 'active' : ''}`}
                  onClick={() => handleTogglePlaybackMode('turn')}
                >
                  逐回合
                </button>
                <button
                  type="button"
                  className={`pm-btn ${playbackMode === 'roll' ? 'active' : ''}`}
                  onClick={() => handleTogglePlaybackMode('roll')}
                >
                  逐骰模式
                </button>
              </div>
              {effectiveFinished ? (
                <span className="winner-pill">
                  {effectiveWinner === 'draw'
                    ? `平局：${effectiveWinReason}`
                    : `胜者：${state.fighters[effectiveWinner!].def.name}（${effectiveWinReason}）`}
                </span>
              ) : (
                <span className="status-hint">
                  {isRollMode && visibleView.currentStep?.prompt
                    ? visibleView.currentStep.prompt
                    : !isRollMode && state.activeGrapple
                      ? `组技状态：【${state.activeGrapple.spec.name}】(${state.activeGrapple.turnsElapsed}/${state.activeGrapple.totalDuration}T)`
                      : isRollMode && visibleView.visibleSnapshot.grappleLabel
                        ? `组技状态：【${visibleView.visibleSnapshot.grappleLabel}】`
                        : isRollMode
                          ? '逐骰演进中（空格/→ 下一步 · ← 上一步 · Enter 看完本T）'
                          : '等待下一回合判定'}
                </span>
              )}
            </div>

            {/* 模拟执行操作统一收口：逐回合 / 逐骰 | 批量采样 */}
            <div className="turn-actions">
              <button type="button" className="btn-secondary btn-xs" onClick={() => resetBattle()}>
                重置
              </button>
              {isRollMode ? (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={playbackProgress.cursorStepIndex <= 0}
                    onClick={handleRollPrev}
                    title="回看上一步（快捷键 ←）"
                  >
                    上一步
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-xs"
                    disabled={effectiveFinished}
                    onClick={handleRollNext}
                    title="揭晓下一步（快捷键 Space / →）"
                  >
                    下一步
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={effectiveFinished}
                    onClick={handleRollFinishTurn}
                    title="看完当前回合（快捷键 Enter）"
                  >
                    看完本回合
                  </button>
                  <button
                    type="button"
                    className="btn-accent btn-xs"
                    disabled={effectiveFinished}
                    onClick={handleRollRevealAll}
                  >
                    直接看完
                  </button>
                  <button
                    type="button"
                    className={`btn-xs ${autoPlay ? 'btn-accent' : 'btn-secondary'}`}
                    disabled={effectiveFinished}
                    onClick={() => setAutoPlay((v) => !v)}
                    title="自动逐骰播放/暂停（快捷键 P）"
                  >
                    {autoPlay ? '暂停' : '自动'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-xs"
                    onClick={() => setAutoPlaySpeed((s) => (s === 1 ? 2 : s === 2 ? 3 : 1))}
                    title="切换自动播放倍速"
                  >
                    {autoPlaySpeed}x
                  </button>
                </>
              ) : (
                <>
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
                </>
              )}
              <span className="turn-actions-divider" aria-hidden="true" />
              <button type="button" className="btn-secondary btn-xs" onClick={handleBatch}>
                {batchRunning ? `模拟中 ${batchProgress.done}/${batchProgress.total}（点此停止）` : '批量 500 场'}
              </button>
            </div>
          </div>

          {(() => {
            const clashToShow = isRollMode
              ? visibleView.visibleClash
              : latestSnapshot?.lastClash
                ? { turn: latestSnapshot.turn, isPending: false, clash: latestSnapshot.lastClash }
                : null;
            if (!clashToShow) return null;
            const c = clashToShow.clash;
            return (
              <div className={`stage-box clash-stage-box ${clashToShow.isPending ? 'is-pending-clash' : ''}`}>
                <div className="clash-box">
                  <div className={`clash-side ${!clashToShow.isPending && c.winner === 'A' ? 'win' : ''}`}>
                    <strong>{state.fighters.A.def.name}</strong>
                    <span>
                      {!clashToShow.isPending && c.sideA.formula ? (
                        <FormulaInline
                          formula={c.sideA.formula}
                          onHover={handleFormulaHover}
                          onLeave={handleFormulaLeave}
                        />
                      ) : (
                        <>
                          {c.sideA.atk}
                          {!clashToShow.isPending && c.sideA.roll !== undefined
                            ? ` + ${c.sideA.roll} = ${c.sideA.total}`
                            : ''}
                        </>
                      )}
                      {c.sideA.note ? ` (${c.sideA.note})` : ''}
                    </span>
                  </div>
                  <span className="vs-label" title={`T${clashToShow.turn} 最近拼点`}>
                    {clashToShow.isPending ? `T${clashToShow.turn} 待掷` : `T${clashToShow.turn} VS`}
                  </span>
                  <div className={`clash-side ${!clashToShow.isPending && c.winner === 'B' ? 'win' : ''}`}>
                    <strong>{state.fighters.B.def.name}</strong>
                    <span>
                      {!clashToShow.isPending && c.sideB.formula ? (
                        <FormulaInline
                          formula={c.sideB.formula}
                          onHover={handleFormulaHover}
                          onLeave={handleFormulaLeave}
                        />
                      ) : (
                        <>
                          {c.sideB.atk}
                          {!clashToShow.isPending && c.sideB.roll !== undefined
                            ? ` + ${c.sideB.roll} = ${c.sideB.total}`
                            : ''}
                        </>
                      )}
                      {c.sideB.note ? ` (${c.sideB.note})` : ''}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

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
            const shownIndexedEvents = isRollMode
              ? visibleView.visibleEvents
              : state.events.map((event, eventIndex) => ({ eventIndex, event }));
            const showRecapTab = effectiveFinished && !isMobileViewport;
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
                        战斗战报（T{effectiveTurn} · {shownIndexedEvents.length} 条）
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'recap'}
                        className={`stage-tab ${activeTab === 'recap' ? 'active' : ''}`}
                        onClick={() => {
                          setJumpedFromRecap(false);
                          setHighlightedEventIndex(null);
                          setCenterTab('recap');
                        }}
                      >
                        战后复盘
                        {activeTab !== 'recap' && <span className="stage-tab-dot" aria-hidden="true" />}
                      </button>
                    </div>
                  ) : (
                    <h3>
                      {isMobileViewport
                        ? `战报 · ${shownIndexedEvents.length} 条`
                        : `战斗战报（T${effectiveTurn} · ${shownIndexedEvents.length} 条）`}
                    </h3>
                  )}

                  {activeTab === 'log' && (
                    <div className="btn-group">
                      {jumpedFromRecap && showRecapTab && (
                        <button
                          type="button"
                          className="btn-accent btn-xs"
                          onClick={() => {
                            setJumpedFromRecap(false);
                            setHighlightedEventIndex(null);
                            setCenterTab('recap');
                          }}
                        >
                          返回复盘
                        </button>
                      )}
                      {shownIndexedEvents.length > 0 && (
                        <button
                          type="button"
                          className="btn-secondary btn-xs"
                          onClick={() => setReaderOpen(true)}
                        >
                          阅读模式
                        </button>
                      )}
                      {effectiveTurn > 0 && (
                        <button
                          type="button"
                          className="btn-secondary btn-xs"
                          onClick={handleQuickCopyReport}
                        >
                          {quickCopied ? '已复制 ✓' : isRollMode && !effectiveFinished ? '复制已揭晓' : '复制'}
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
                  <div className="log-scroll-wrap">
                    <BattleLogList
                      indexedEvents={shownIndexedEvents}
                      expandAllTables={expandAllTables}
                      onHover={handleFormulaHover}
                      onLeave={handleFormulaLeave}
                      scrollRef={logScrollRef}
                      highlightedEventIndex={highlightedEventIndex}
                      onScroll={handleLogScroll}
                    />
                    {userScrolledUp && (
                      <button
                        type="button"
                        className="btn-primary btn-xs scroll-to-latest-btn"
                        onClick={() => {
                          setUserScrolledUp(false);
                          setHighlightedEventIndex(null);
                          if (logScrollRef.current) {
                            logScrollRef.current.scrollTo({
                              top: logScrollRef.current.scrollHeight,
                              behavior: 'smooth',
                            });
                          }
                        }}
                      >
                        回到最新事件 ↓
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="stage-recap-scroll">
                    <MatchRecapPanel
                      state={state}
                      seed={seedInput}
                      compact
                      onJumpToHighlight={handleJumpToHighlight}
                      onOpenReader={() => setReaderOpen(true)}
                    />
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
            isWinner={effectiveWinner === 'B'}
            isInGrappleControl={
              isRollMode
                ? visibleView.visibleSnapshot.grappleController === 'B'
                : state.activeGrapple?.controller === 'B'
            }
            isGrappleVictim={
              isRollMode
                ? visibleView.visibleSnapshot.grappleController === 'A'
                : state.activeGrapple?.controller === 'A'
            }
            displayOverride={
              isRollMode
                ? {
                    hp: visibleView.visibleSnapshot.hpB,
                    maxHp: visibleView.visibleSnapshot.maxHpB,
                    armor: visibleView.visibleSnapshot.armorB,
                    atk: visibleView.visibleSnapshot.atkB,
                    hideLiveDetails: !effectiveFinished,
                  }
                : undefined
            }
            onHover={handleFormulaHover}
            onLeave={handleFormulaLeave}
          />
        </div>
      </main>

      {appMode === 'arena' && (
        <div className="mobile-action-dock" role="toolbar" aria-label="快捷战斗操作">
          <span className={`mobile-dock-turn ${effectiveFinished ? 'finished' : ''}`}>
            {effectiveFinished ? '终' : `T${effectiveTurn}`}
          </span>
          <button
            type="button"
            className="btn-secondary mobile-dock-reset"
            onClick={() => {
              handleTogglePlaybackMode(isRollMode ? 'turn' : 'roll');
              setMobileArenaTab('battle');
            }}
          >
            {isRollMode ? '逐回合' : '逐骰'}
          </button>
          <button
            type="button"
            className="btn-primary mobile-dock-step"
            disabled={effectiveFinished}
            onClick={() => {
              if (isRollMode) handleRollNext();
              else handleStep();
              setMobileArenaTab('battle');
            }}
          >
            {isRollMode ? '下一步' : '下一回合'}
          </button>
          <button
            type="button"
            className="btn-accent mobile-dock-auto"
            disabled={effectiveFinished}
            onClick={() => {
              if (isRollMode) handleRollRevealAll();
              else handleAuto();
              setMobileArenaTab('battle');
            }}
          >
            {isRollMode ? '直接看完' : '一键完赛'}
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

      {readerOpen && (
        <BattleReaderModal
          state={state}
          seed={seedInput}
          visibleView={isRollMode ? visibleView : undefined}
          initialHighlightEventIndex={highlightedEventIndex}
          onClose={() => setReaderOpen(false)}
          onHover={handleFormulaHover}
          onLeave={handleFormulaLeave}
        />
      )}

      {tooltip && (
        <div className="floating-tip" style={{ left: tooltip.x, top: tooltip.y }}>
          {tooltip.text}
        </div>
      )}
      <PwaUpdatePrompt />
    </div>
  );
}
