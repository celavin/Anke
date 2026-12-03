import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  BattleEngine,
  CANONICAL_KAT_32_IDS,
  createDoubleElim8,
  createTournamentBracket,
  exportTournamentReport,
  getCurrentActiveRoundIndex,
  getMatchInitOptions,
  getReadyDoubleElimMatchIds,
  resolveTournamentMatchSeed,
  shuffleWithSeed,
  simulateDoubleElimAll,
  simulateDoubleElimMatch,
  simulateDoubleElimWave,
  simulateTournamentAll,
  simulateTournamentMatch,
  simulateTournamentRound,
} from '../engine';
import type {
  BattleInitOptions,
  DoubleElimMatch,
  DoubleElimState,
  ReportFormat,
  TournamentMatch,
  TournamentSize,
  TournamentState,
} from '../engine';
import { FIGHTER_MAP, STARTER_FIGHTERS } from '../fighters';
import { BattleLogList, STYLE_LABELS, copyTextToClipboard, downloadTextFile } from './BattleShared';
import { MatchRecapPanel } from './MatchRecapPanel';

type PoolSortKey = 'default' | 'atk' | 'hp' | 'perception' | 'grapple';
type CustomModeOption = 'single-4' | 'single-8' | 'single-16' | 'double-8';

export interface ActiveTournamentMatch {
  sourceMode: 'kat32' | 'custom';
  tournamentLabel: string;
  matchId: string;
  fighterAId: string;
  fighterBId: string;
  seed: string;
  initOptions?: BattleInitOptions;
  committed: boolean;
  commitResult: () => void;
}

function sortFighterIds(ids: string[], sortBy: PoolSortKey): string[] {
  if (sortBy === 'default') return ids;
  return [...ids].sort((idA, idB) => {
    const a = FIGHTER_MAP[idA];
    const b = FIGHTER_MAP[idB];
    if (!a || !b) return 0;
    if (sortBy === 'atk') return b.baseAtk - a.baseAtk;
    if (sortBy === 'hp') return b.maxHp - a.maxHp;
    if (sortBy === 'perception') return b.basePerception - a.basePerception;
    return b.baseGrapple - a.baseGrapple;
  });
}

function MatchDetailModal({
  match,
  battleDamage,
  onClose,
  onHover,
  onLeave,
  onReplayInArena,
}: {
  match: TournamentMatch;
  battleDamage: boolean;
  onClose: () => void;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
  onReplayInArena: (
    fighterAId: string,
    fighterBId: string,
    seed: string,
    initOptions?: BattleInitOptions,
  ) => void;
}) {
  const [expandAllTables, setExpandAllTables] = useState(false);

  const fA = match.fighterAId ? FIGHTER_MAP[match.fighterAId] : undefined;
  const fB = match.fighterBId ? FIGHTER_MAP[match.fighterBId] : undefined;
  const initOptions = useMemo(
    () => (battleDamage ? getMatchInitOptions(match) : undefined),
    [battleDamage, match],
  );

  const battleState = useMemo(() => {
    if (!fA || !fB) return null;
    return new BattleEngine(fA, fB, match.seed, initOptions).runFullBattle(60);
  }, [fA, fB, match.seed, initOptions]);

  if (!fA || !fB || !battleState) return null;

  const stateA = battleState.fighters.A;
  const stateB = battleState.fighters.B;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>
              {match.id} 对决战报：{fA.name} VS {fB.name}
            </h3>
            <span className="modal-subtitle">
              种子：{match.seed} · 共 {battleState.turn} 回合
            </span>
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => setExpandAllTables((v) => !v)}
            >
              {expandAllTables ? '折叠所有判定表' : '展开所有判定表'}
            </button>
            <button
              type="button"
              className="btn-primary btn-xs"
              onClick={() => {
                onReplayInArena(fA.id, fB.id, match.seed, initOptions);
                onClose();
              }}
            >
              在自由对决中逐步回放
            </button>
            <button type="button" className="btn-secondary btn-xs" onClick={onClose}>
              关闭
            </button>
          </div>
        </div>

        <div className="modal-summary-bar">
          <div className={`modal-fighter-pill ${match.winnerId === fA.id ? 'win' : ''}`}>
            <strong>{fA.name}</strong>
            <span>
              HP {stateA.hp}/{stateA.maxHp}
              {stateA.armor > 0 ? ` · 甲${stateA.armor}` : ''}
            </span>
          </div>
          <span className="winner-pill">
            {match.winnerId ? `晋级：${FIGHTER_MAP[match.winnerId]?.name ?? ''}` : '已完赛'}
            {match.winReason ? `（${match.winReason}）` : ''}
          </span>
          <div className={`modal-fighter-pill ${match.winnerId === fB.id ? 'win' : ''}`}>
            <strong>{fB.name}</strong>
            <span>
              HP {stateB.hp}/{stateB.maxHp}
              {stateB.armor > 0 ? ` · 甲${stateB.armor}` : ''}
            </span>
          </div>
        </div>

        <MatchRecapPanel state={battleState} seed={match.seed} compact />

        <BattleLogList
          events={battleState.events}
          expandAllTables={expandAllTables}
          onHover={onHover}
          onLeave={onLeave}
          className="log-scroll modal-log-scroll"
        />
      </div>
    </div>
  );
}

function renderSlotHpBadge({
  fighterMaxHp,
  isFinished,
  finalHp,
  startHp,
  startMaxHp,
  startInjuries,
  recoverySummary,
  battleDamage,
  onHover,
  onLeave,
}: {
  fighterMaxHp: number | null;
  isFinished: boolean;
  finalHp: number | undefined;
  startHp: number | undefined;
  startMaxHp: number | undefined;
  startInjuries: number | undefined;
  recoverySummary: string | undefined;
  battleDamage: boolean;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  if (isFinished) {
    if (finalHp === undefined) return null;
    const tip = battleDamage && recoverySummary ? `赛后治疗：${recoverySummary}` : undefined;
    return (
      <span
        className={`slot-hp ${tip ? 'has-tip' : ''}`}
        title={tip}
        onMouseEnter={tip ? (e) => onHover(tip, e) : undefined}
        onMouseMove={tip ? (e) => onHover(tip, e) : undefined}
        onMouseLeave={tip ? onLeave : undefined}
      >
        {finalHp}
      </span>
    );
  }
  if (!battleDamage || fighterMaxHp === null) return null;
  const curHp = startHp ?? fighterMaxHp;
  const curMax = startMaxHp ?? fighterMaxHp;
  const isCapped = curMax < fighterMaxHp;
  const isDamaged = curHp < curMax;
  const label = isCapped ? `${curHp}/${curMax}↓` : isDamaged ? `${curHp}/${curMax}` : `${curHp}`;
  const cls = isCapped ? 'slot-hp is-capped' : isDamaged ? 'slot-hp is-damaged' : 'slot-hp';
  const inj = startInjuries ?? 0;
  const tip =
    isCapped || isDamaged || inj > 0
      ? `入场 HP ${curHp}/${curMax}${isCapped ? `（原上限 ${fighterMaxHp}）` : ''}${inj > 0 ? ` · 累计受伤 ${inj} 次` : ''}`
      : `入场满血 ${curHp}/${fighterMaxHp}`;
  return (
    <span
      className={`${cls} has-tip`}
      title={tip}
      onMouseEnter={(e) => onHover(tip, e)}
      onMouseMove={(e) => onHover(tip, e)}
      onMouseLeave={onLeave}
    >
      {label}
    </span>
  );
}

function BracketMatchCard({
  match,
  battleDamage,
  onPlayInArena,
  onSimMatch,
  onShowDetail,
  onHover,
  onLeave,
}: {
  match: TournamentMatch;
  battleDamage: boolean;
  onPlayInArena: (roundIndex: number, matchIndex: number) => void;
  onSimMatch: (roundIndex: number, matchIndex: number) => void;
  onShowDetail: (matchId: string) => void;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  const fA = match.fighterAId ? FIGHTER_MAP[match.fighterAId] : null;
  const fB = match.fighterBId ? FIGHTER_MAP[match.fighterBId] : null;
  const isWinA = match.status === 'finished' && match.winnerId === match.fighterAId;
  const isWinB = match.status === 'finished' && match.winnerId === match.fighterBId;

  return (
    <div className={`bracket-match status-${match.status}`}>
      <div className="match-head">
        <span className="match-id">{match.id}</span>
        <span className={`match-status status-${match.status}`}>
          {match.status === 'finished'
            ? `T${match.turns}`
            : match.status === 'ready'
              ? '待战'
              : '待晋级'}
        </span>
      </div>

      <div className={`bracket-slot ${isWinA ? 'win' : match.status === 'finished' ? 'lose' : ''}`}>
        <div className="slot-main">
          {fA ? (
            <>
              <span className="slot-name" title={fA.name}>
                {fA.name}
              </span>
              <span className={`style-dot style-${fA.style}`}>{STYLE_LABELS[fA.style][0]}</span>
            </>
          ) : (
            <span className="slot-tbd">待上轮决出</span>
          )}
        </div>
        {renderSlotHpBadge({
          fighterMaxHp: fA ? fA.maxHp : null,
          isFinished: match.status === 'finished',
          finalHp: match.finalHpA,
          startHp: match.startHpA,
          startMaxHp: match.startMaxHpA,
          startInjuries: match.startInjuriesA,
          recoverySummary: isWinA ? match.winnerRecovery?.summary : undefined,
          battleDamage,
          onHover,
          onLeave,
        })}
      </div>

      <div className={`bracket-slot ${isWinB ? 'win' : match.status === 'finished' ? 'lose' : ''}`}>
        <div className="slot-main">
          {fB ? (
            <>
              <span className="slot-name" title={fB.name}>
                {fB.name}
              </span>
              <span className={`style-dot style-${fB.style}`}>{STYLE_LABELS[fB.style][0]}</span>
            </>
          ) : (
            <span className="slot-tbd">待上轮决出</span>
          )}
        </div>
        {renderSlotHpBadge({
          fighterMaxHp: fB ? fB.maxHp : null,
          isFinished: match.status === 'finished',
          finalHp: match.finalHpB,
          startHp: match.startHpB,
          startMaxHp: match.startMaxHpB,
          startInjuries: match.startInjuriesB,
          recoverySummary: isWinB ? match.winnerRecovery?.summary : undefined,
          battleDamage,
          onHover,
          onLeave,
        })}
      </div>

      {(match.status === 'ready' || match.status === 'finished') && (
        <div className="match-footer">
          {match.status === 'ready' ? (
            <>
              <button
                type="button"
                className="btn-primary btn-xs match-btn"
                onClick={() => onPlayInArena(match.roundIndex, match.matchIndex)}
                title="前往自由对决界面逐步模拟本场（提前不剧透结果）"
              >
                模拟本场
              </button>
              <button
                type="button"
                className="btn-secondary btn-xs match-btn match-btn-result"
                onClick={() => onSimMatch(match.roundIndex, match.matchIndex)}
                title="立即模拟本场并显示结果"
              >
                模拟结果
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-secondary btn-xs match-btn"
              onClick={() => onShowDetail(match.id)}
              title={match.winReason}
            >
              查看详情
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DoubleElimMatchCard({
  match,
  battleDamage,
  onPlayInArena,
  onSimMatch,
  onShowDetail,
  onHover,
  onLeave,
}: {
  match: DoubleElimMatch;
  battleDamage: boolean;
  onPlayInArena: (matchId: string) => void;
  onSimMatch: (matchId: string) => void;
  onShowDetail: (matchId: string) => void;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  const fA = match.fighterAId ? FIGHTER_MAP[match.fighterAId] : null;
  const fB = match.fighterBId ? FIGHTER_MAP[match.fighterBId] : null;
  const isWinA = match.status === 'finished' && match.winnerId === match.fighterAId;
  const isWinB = match.status === 'finished' && match.winnerId === match.fighterBId;

  return (
    <div className={`bracket-match status-${match.skipped ? 'skipped' : match.status}`}>
      <div className="match-head">
        <span className="match-id">{match.id}</span>
        <span className={`match-status status-${match.status}`}>
          {match.skipped
            ? '未触发'
            : match.status === 'finished'
              ? `T${match.turns}`
              : match.status === 'ready'
                ? '待战'
                : '待晋级'}
        </span>
      </div>

      <div className={`bracket-slot ${isWinA ? 'win' : match.status === 'finished' ? 'lose' : ''}`}>
        <div className="slot-main">
          {fA ? (
            <>
              <span className="slot-name" title={fA.name}>{fA.name}</span>
              <span className={`style-dot style-${fA.style}`}>{STYLE_LABELS[fA.style][0]}</span>
            </>
          ) : (
            <span className="slot-tbd">{match.slotAHint ?? '待定'}</span>
          )}
        </div>
        {renderSlotHpBadge({
          fighterMaxHp: fA ? fA.maxHp : null,
          isFinished: match.status === 'finished',
          finalHp: match.finalHpA,
          startHp: match.startHpA,
          startMaxHp: match.startMaxHpA,
          startInjuries: match.startInjuriesA,
          recoverySummary: isWinA
            ? match.winnerRecovery?.summary
            : match.loserRecovery?.summary,
          battleDamage,
          onHover,
          onLeave,
        })}
      </div>

      <div className={`bracket-slot ${isWinB ? 'win' : match.status === 'finished' ? 'lose' : ''}`}>
        <div className="slot-main">
          {fB ? (
            <>
              <span className="slot-name" title={fB.name}>{fB.name}</span>
              <span className={`style-dot style-${fB.style}`}>{STYLE_LABELS[fB.style][0]}</span>
            </>
          ) : (
            <span className="slot-tbd">{match.slotBHint ?? '待定'}</span>
          )}
        </div>
        {renderSlotHpBadge({
          fighterMaxHp: fB ? fB.maxHp : null,
          isFinished: match.status === 'finished',
          finalHp: match.finalHpB,
          startHp: match.startHpB,
          startMaxHp: match.startMaxHpB,
          startInjuries: match.startInjuriesB,
          recoverySummary: isWinB
            ? match.winnerRecovery?.summary
            : match.loserRecovery?.summary,
          battleDamage,
          onHover,
          onLeave,
        })}
      </div>

      {!match.skipped && (match.status === 'ready' || match.status === 'finished') && (
        <div className="match-footer">
          {match.status === 'ready' ? (
            <>
              <button
                type="button"
                className="btn-primary btn-xs match-btn"
                onClick={() => onPlayInArena(match.id)}
                title="前往自由对决界面逐步模拟本场（提前不剧透结果）"
              >
                模拟本场
              </button>
              <button
                type="button"
                className="btn-secondary btn-xs match-btn match-btn-result"
                onClick={() => onSimMatch(match.id)}
                title="立即模拟本场并显示结果"
              >
                模拟结果
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-secondary btn-xs match-btn"
              onClick={() => onShowDetail(match.id)}
              title={match.winReason}
            >
              查看详情
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function TournamentView({
  mode,
  onHover,
  onLeave,
  onReplayInArena,
  onPlayMatchInArena,
}: {
  mode: 'kat32' | 'custom';
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
  onReplayInArena: (
    fighterAId: string,
    fighterBId: string,
    seed: string,
    initOptions?: BattleInitOptions,
  ) => void;
  onPlayMatchInArena: (match: ActiveTournamentMatch) => void;
}) {
  const [customOption, setCustomOption] = useState<CustomModeOption>('double-8');
  const isDoubleElim = mode === 'custom' && customOption === 'double-8';
  const targetSize: TournamentSize =
    mode === 'kat32'
      ? 32
      : customOption === 'single-4'
        ? 4
        : customOption === 'single-16'
          ? 16
          : 8;

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    mode === 'kat32' ? [...CANONICAL_KAT_32_IDS] : [],
  );
  const [seedInput, setSeedInput] = useState<string>(mode === 'kat32' ? 'kat2026' : 'custom2026');
  const [battleDamage, setBattleDamage] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [styleFilter, setStyleFilter] = useState<'all' | 'strike' | 'hybrid' | 'throw' | 'grapple'>('all');
  const [selectedSort, setSelectedSort] = useState<PoolSortKey>('default');
  const [unselectedSort, setUnselectedSort] = useState<PoolSortKey>('default');
  const [bracket, setBracket] = useState<TournamentState | null>(null);
  const [doubleElim, setDoubleElim] = useState<DoubleElimState | null>(null);
  const [detailMatchId, setDetailMatchId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ReportFormat>('anke');
  const [includeFinalFullLog, setIncludeFinalFullLog] = useState(true);
  const [exportCopied, setExportCopied] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const displayedSelectedIds = useMemo(
    () => sortFighterIds(selectedIds, selectedSort),
    [selectedIds, selectedSort],
  );

  const unselectedFighters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = STARTER_FIGHTERS.filter((f) => {
      if (selectedSet.has(f.id)) return false;
      if (styleFilter !== 'all' && f.style !== styleFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !(f.title ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    if (unselectedSort === 'default') return list;
    return [...list].sort((a, b) => {
      if (unselectedSort === 'atk') return b.baseAtk - a.baseAtk;
      if (unselectedSort === 'hp') return b.maxHp - a.maxHp;
      if (unselectedSort === 'perception') return b.basePerception - a.basePerception;
      return b.baseGrapple - a.baseGrapple;
    });
  }, [selectedSet, searchQuery, styleFilter, unselectedSort]);

  const totalUnselectedCount = STARTER_FIGHTERS.length - selectedIds.length;

  const handleCustomOptionChange = (next: CustomModeOption) => {
    setCustomOption(next);
    const nextSize = next === 'single-4' ? 4 : next === 'single-16' ? 16 : 8;
    if (selectedIds.length > nextSize) {
      setSelectedIds((prev) => prev.slice(0, nextSize));
    }
  };

  const handleAddFighter = (id: string) => {
    if (selectedIds.length >= targetSize || selectedSet.has(id)) return;
    setSelectedIds((prev) => [...prev, id]);
  };

  const handleRemoveFighter = (id: string) => {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
  };

  const handleRandomFill = () => {
    const needed = targetSize - selectedIds.length;
    if (needed <= 0) return;
    const remainingIds = STARTER_FIGHTERS.filter((f) => !selectedSet.has(f.id)).map((f) => f.id);
    const shuffled = shuffleWithSeed(remainingIds, `${seedInput}-fill-${Date.now()}`);
    setSelectedIds((prev) => [...prev, ...shuffled.slice(0, needed)]);
  };

  const handleClearPool = () => {
    setSelectedIds([]);
  };

  const handleRestoreCanonical = () => {
    setSelectedIds([...CANONICAL_KAT_32_IDS]);
  };

  const handleRandomSeed = () => {
    setSeedInput(String(Math.floor(Math.random() * 1_000_000)));
  };

  const handleStartBracket = (shuffle: boolean) => {
    if (selectedIds.length !== targetSize) return;
    const effectiveSeed = seedInput || 'tourney';
    if (isDoubleElim) {
      setDoubleElim(createDoubleElim8(selectedIds, effectiveSeed, { shuffle, battleDamage }));
      setBracket(null);
    } else {
      setBracket(
        createTournamentBracket(selectedIds, targetSize, effectiveSeed, { shuffle, battleDamage }),
      );
      setDoubleElim(null);
    }
    setDetailMatchId(null);
  };

  const handleRedrawBracket = () => {
    if (selectedIds.length !== targetSize) return;
    const newSeed = String(Math.floor(Math.random() * 1_000_000));
    setSeedInput(newSeed);
    if (isDoubleElim) {
      setDoubleElim(createDoubleElim8(selectedIds, newSeed, { shuffle: true, battleDamage }));
      setBracket(null);
    } else {
      setBracket(
        createTournamentBracket(selectedIds, targetSize, newSeed, { shuffle: true, battleDamage }),
      );
      setDoubleElim(null);
    }
    setDetailMatchId(null);
  };

  const handleSimMatch = (roundIndex: number, matchIndex: number) => {
    setBracket((prev) => (prev ? simulateTournamentMatch(prev, roundIndex, matchIndex, FIGHTER_MAP) : prev));
  };

  const handlePlayMatchInArena = (roundIndex: number, matchIndex: number) => {
    if (!bracket) return;
    const match = bracket.rounds[roundIndex]?.[matchIndex];
    if (!match || match.status !== 'ready' || !match.fighterAId || !match.fighterBId) return;
    const fA = FIGHTER_MAP[match.fighterAId];
    const fB = FIGHTER_MAP[match.fighterBId];
    if (!fA || !fB) return;

    const initOptions = bracket.battleDamage ? getMatchInitOptions(match) : undefined;
    const effectiveSeed = resolveTournamentMatchSeed(fA, fB, match.seed, initOptions);
    const expectedBracketSeed = bracket.seed;
    const expectedMatchSeed = match.seed;
    const expectedA = match.fighterAId;
    const expectedB = match.fighterBId;
    const tournamentLabel =
      mode === 'kat32' ? '32人淘汰赛' : `自定义 ${bracket.size} 人淘汰赛`;

    onPlayMatchInArena({
      sourceMode: mode,
      tournamentLabel,
      matchId: match.id,
      fighterAId: expectedA,
      fighterBId: expectedB,
      seed: effectiveSeed,
      initOptions,
      committed: false,
      commitResult: () => {
        setBracket((prev) => {
          if (!prev || prev.seed !== expectedBracketSeed) return prev;
          const target = prev.rounds[roundIndex]?.[matchIndex];
          if (
            !target ||
            target.status !== 'ready' ||
            target.seed !== expectedMatchSeed ||
            target.fighterAId !== expectedA ||
            target.fighterBId !== expectedB
          ) {
            return prev;
          }
          return simulateTournamentMatch(prev, roundIndex, matchIndex, FIGHTER_MAP);
        });
      },
    });
  };

  const handleSimDeMatch = (matchId: string) => {
    setDoubleElim((prev) => (prev ? simulateDoubleElimMatch(prev, matchId, FIGHTER_MAP) : prev));
  };

  const handlePlayDeMatchInArena = (matchId: string) => {
    if (!doubleElim) return;
    const match = doubleElim.matches[matchId];
    if (!match || match.status !== 'ready' || !match.fighterAId || !match.fighterBId) return;
    const fA = FIGHTER_MAP[match.fighterAId];
    const fB = FIGHTER_MAP[match.fighterBId];
    if (!fA || !fB) return;

    const initOptions = doubleElim.battleDamage ? getMatchInitOptions(match) : undefined;
    const effectiveSeed = resolveTournamentMatchSeed(fA, fB, match.seed, initOptions);
    const expectedBracketSeed = doubleElim.seed;
    const expectedMatchSeed = match.seed;
    const expectedA = match.fighterAId;
    const expectedB = match.fighterBId;

    onPlayMatchInArena({
      sourceMode: mode,
      tournamentLabel: '8 人双败淘汰赛',
      matchId: match.id,
      fighterAId: expectedA,
      fighterBId: expectedB,
      seed: effectiveSeed,
      initOptions,
      committed: false,
      commitResult: () => {
        setDoubleElim((prev) => {
          if (!prev || prev.seed !== expectedBracketSeed) return prev;
          const target = prev.matches[matchId];
          if (
            !target ||
            target.status !== 'ready' ||
            target.seed !== expectedMatchSeed ||
            target.fighterAId !== expectedA ||
            target.fighterBId !== expectedB
          ) {
            return prev;
          }
          return simulateDoubleElimMatch(prev, matchId, FIGHTER_MAP);
        });
      },
    });
  };

  const handleSimDeWave = () => {
    setDoubleElim((prev) => (prev ? simulateDoubleElimWave(prev, FIGHTER_MAP) : prev));
  };

  const handleSimDeAll = () => {
    setDoubleElim((prev) => (prev ? simulateDoubleElimAll(prev, FIGHTER_MAP) : prev));
  };

  const activeRoundIndex = bracket ? getCurrentActiveRoundIndex(bracket) : -1;
  const readyDeIds = doubleElim ? getReadyDoubleElimMatchIds(doubleElim) : [];

  const handleSimNextRound = () => {
    if (!bracket || activeRoundIndex < 0) return;
    setBracket((prev) => (prev ? simulateTournamentRound(prev, activeRoundIndex, FIGHTER_MAP) : prev));
  };

  const handleSimAll = () => {
    setBracket((prev) => (prev ? simulateTournamentAll(prev, FIGHTER_MAP) : prev));
  };

  const detailMatch = useMemo<TournamentMatch | null>(() => {
    if (!detailMatchId) return null;
    if (doubleElim) {
      return doubleElim.matches[detailMatchId] ?? null;
    }
    if (!bracket) return null;
    for (const r of bracket.rounds) {
      const hit = r.find((m) => m.id === detailMatchId);
      if (hit) return hit;
    }
    return null;
  }, [bracket, doubleElim, detailMatchId]);

  const champion = bracket?.championId ? FIGHTER_MAP[bracket.championId] : null;

  const championDefeatedNames = useMemo(() => {
    if (!bracket?.championId) return [];
    const champId = bracket.championId;
    const names: string[] = [];
    for (const round of bracket.rounds) {
      const match = round.find((m) => m.status === 'finished' && m.winnerId === champId);
      if (!match) continue;
      const oppId = match.fighterAId === champId ? match.fighterBId : match.fighterAId;
      if (oppId) {
        names.push(FIGHTER_MAP[oppId]?.name ?? oppId);
      }
    }
    return names;
  }, [bracket]);

  const symData = useMemo(() => {
    if (!bracket) return null;
    const totalRounds = bracket.rounds.length;
    const halfRoundIndices = Array.from({ length: totalRounds - 1 }, (_, i) => i);
    const leftCols = halfRoundIndices.map((rIdx) => {
      const all = bracket.rounds[rIdx];
      return {
        rIdx,
        name: bracket.roundNames[rIdx],
        matches: all.slice(0, all.length / 2),
      };
    });
    const rightCols = [...halfRoundIndices].reverse().map((rIdx) => {
      const all = bracket.rounds[rIdx];
      return {
        rIdx,
        name: bracket.roundNames[rIdx],
        matches: all.slice(all.length / 2),
      };
    });
    const finalMatch = bracket.rounds[totalRounds - 1][0];
    const halfR1Count = bracket.size / 4;
    const bodyHeight = Math.max(200, halfR1Count * 116);
    return { leftCols, rightCols, finalMatch, finalName: bracket.roundNames[totalRounds - 1], bodyHeight };
  }, [bracket]);

  return (
    <div className="tournament-shell">
      {!bracket && !doubleElim ? (
        <>
          <div className="tourney-toolbar">
            <div className="tourney-toolbar-left">
              <h2>
                {mode === 'kat32'
                  ? '32人拳愿淘汰赛 · 抽签备战'
                  : isDoubleElim
                    ? '自定义 8 人双败淘汰赛 · 自由选人'
                    : `自定义 ${targetSize} 人单败淘汰赛 · 自由选人`}
              </h2>
              <span className="subtitle">
                {mode === 'kat32'
                  ? '默认已按原著阵容选入 32 强，可自由替换后抽签'
                  : isDoubleElim
                    ? '胜者组 + 败者组双败赛制，败者组冠军在总决赛胜出将触发重置决胜局'
                    : '从右侧落选池点击选人或「随机补满」凑齐人数'}
              </span>
            </div>

            <div className="tourney-toolbar-right">
              {mode === 'custom' && (
                <label className="tourney-seed-label">
                  赛制选择
                  <select
                    value={customOption}
                    onChange={(e) => handleCustomOptionChange(e.target.value as CustomModeOption)}
                  >
                    <option value="double-8">8人双败淘汰赛</option>
                    <option value="single-4">4人单败淘汰赛</option>
                    <option value="single-8">8人单败淘汰赛</option>
                    <option value="single-16">16人单败淘汰赛</option>
                  </select>
                </label>
              )}

              <label className="tourney-seed-label">
                抽签种子
                <div className="seed-group">
                  <input value={seedInput} onChange={(e) => setSeedInput(e.target.value)} />
                  <button type="button" className="btn-secondary" onClick={handleRandomSeed}>
                    换种子
                  </button>
                </div>
              </label>

              <label
                className="check-label tourney-damage-toggle"
                title="开启后：赛后按累计受伤次数掷 1d10 医务室恢复表，第 3 次受伤起锁定 HP 上限"
              >
                <input
                  type="checkbox"
                  checked={battleDamage}
                  onChange={(e) => setBattleDamage(e.target.checked)}
                />
                开启战损
              </label>

              <div className="btn-group">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={selectedIds.length !== targetSize}
                  onClick={() => handleStartBracket(true)}
                >
                  随机抽签开赛 ({selectedIds.length}/{targetSize})
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={selectedIds.length !== targetSize}
                  onClick={() => handleStartBracket(false)}
                  title="按入选池当前顺序两两配对开赛"
                >
                  按当前顺位开赛
                </button>
              </div>
            </div>
          </div>

          <div className="pool-grid">
            <section className="pool-panel">
              <div className="pool-header">
                <div>
                  <h3>
                    入选池（{selectedIds.length} / {targetSize}）
                  </h3>
                  <span className="pool-hint">点击已选角色可移出至落选池</span>
                </div>
                <div className="btn-group">
                  <select
                    className="compact-select"
                    value={selectedSort}
                    onChange={(e) => setSelectedSort(e.target.value as PoolSortKey)}
                    aria-label="入选池排序"
                  >
                    <option value="default">默认顺位</option>
                    <option value="atk">按 ATK</option>
                    <option value="hp">按 HP</option>
                    <option value="perception">按察觉</option>
                    <option value="grapple">按组技</option>
                  </select>
                  {mode === 'kat32' && (
                    <button type="button" className="btn-secondary btn-xs" onClick={handleRestoreCanonical}>
                      恢复原著32人
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={selectedIds.length >= targetSize}
                    onClick={handleRandomFill}
                  >
                    随机补满
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={selectedIds.length === 0}
                    onClick={handleClearPool}
                  >
                    清空入选池
                  </button>
                </div>
              </div>

              {selectedIds.length === 0 ? (
                <div className="pool-empty">
                  当前入选池为空，请从右侧「落选池」选择 {targetSize} 名斗技者，或点击「随机补满」。
                </div>
              ) : (
                <div className="pool-chip-grid">
                  {displayedSelectedIds.map((id, idx) => {
                    const f = FIGHTER_MAP[id];
                    if (!f) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        className="pool-chip selected"
                        onClick={() => handleRemoveFighter(id)}
                        title="点击移回落选池"
                      >
                        <div className="pool-chip-top">
                          <span className="pool-idx">#{idx + 1}</span>
                          <span className="pool-name">{f.name}</span>
                          <span className={`style-tag style-${f.style}`}>{STYLE_LABELS[f.style]}</span>
                        </div>
                        <div className="pool-chip-meta">
                          ATK {f.baseAtk} · HP {f.maxHp}
                          {f.title ? ` · 「${f.title}」` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="pool-panel">
              <div className="pool-header">
                <div>
                  <h3>落选池（剩余 {totalUnselectedCount} 人）</h3>
                  <span className="pool-hint">
                    {selectedIds.length >= targetSize
                      ? '入选池已满，请先从左侧移出空位'
                      : `还需选入 ${targetSize - selectedIds.length} 人（点击加入入选池）`}
                  </span>
                </div>
                <div className="pool-filters">
                  <input
                    type="text"
                    className="pool-search"
                    placeholder="搜索姓名或称号..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <select
                    className="compact-select"
                    value={styleFilter}
                    onChange={(e) => setStyleFilter(e.target.value as 'all' | 'strike' | 'hybrid' | 'throw' | 'grapple')}
                    aria-label="落选池流派筛选"
                  >
                    <option value="all">全部流派</option>
                    <option value="strike">打击系</option>
                    <option value="hybrid">复合系</option>
                    <option value="throw">投系</option>
                    <option value="grapple">组系</option>
                  </select>
                  <select
                    className="compact-select"
                    value={unselectedSort}
                    onChange={(e) => setUnselectedSort(e.target.value as PoolSortKey)}
                    aria-label="落选池排序"
                  >
                    <option value="default">默认排序</option>
                    <option value="atk">按 ATK</option>
                    <option value="hp">按 HP</option>
                    <option value="perception">按察觉</option>
                    <option value="grapple">按组技</option>
                  </select>
                </div>
              </div>

              {unselectedFighters.length === 0 ? (
                <div className="pool-empty">没有符合筛选条件的落选斗技者。</div>
              ) : (
                <div className="pool-chip-grid">
                  {unselectedFighters.map((f) => {
                    const isFull = selectedIds.length >= targetSize;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className={`pool-chip unselected ${isFull ? 'full' : ''}`}
                        disabled={isFull}
                        onClick={() => handleAddFighter(f.id)}
                        title={isFull ? '入选池已满' : '点击加入入选池'}
                      >
                        <div className="pool-chip-top">
                          <span className="pool-name">{f.name}</span>
                          <span className={`style-tag style-${f.style}`}>{STYLE_LABELS[f.style]}</span>
                        </div>
                        <div className="pool-chip-meta">
                          ATK {f.baseAtk} · HP {f.maxHp}
                          {f.title ? ` · 「${f.title}」` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      ) : doubleElim ? (
        <>
          <div className="tourney-toolbar">
            <div className="tourney-toolbar-left">
              <h2>8 人双败淘汰赛 · 胜者组 / 败者组对阵图</h2>
              <span className="subtitle">
                赛事种子：{doubleElim.seed}
                {doubleElim.battleDamage ? ' · 战损模式（悬浮血量查看赛后治疗）' : ''} · 胜者组落败跌入败者组，累计两败淘汰；败者组冠军在总决赛胜出将触发重置决胜局
              </span>
            </div>

            <div className="btn-group">
              <button
                type="button"
                className="btn-primary"
                disabled={readyDeIds.length === 0}
                onClick={handleSimDeWave}
              >
                {readyDeIds.length > 0 ? `推进当前待战（${readyDeIds.length} 场）` : '全部赛程已完赛'}
              </button>
              <button
                type="button"
                className="btn-accent"
                disabled={Boolean(doubleElim.championId)}
                onClick={handleSimDeAll}
              >
                一键快速完赛
              </button>
              <button type="button" className="btn-secondary" onClick={handleRedrawBracket}>
                重新抽签
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setDoubleElim(null);
                  setDetailMatchId(null);
                }}
              >
                返回调整池子
              </button>
            </div>
          </div>

          {doubleElim.championId && (
            <div className="champion-banner de-podium">
              <span>
                🏆 冠军：<strong>{FIGHTER_MAP[doubleElim.championId]?.name}</strong>
              </span>
              {doubleElim.runnerUpId && (
                <span>
                  🥈 亚军：<strong>{FIGHTER_MAP[doubleElim.runnerUpId]?.name}</strong>
                </span>
              )}
              {doubleElim.thirdPlaceId && (
                <span>
                  🥉 季军：<strong>{FIGHTER_MAP[doubleElim.thirdPlaceId]?.name}</strong>
                </span>
              )}
              <span className="champion-seed">赛事种子：{doubleElim.seed}</span>
            </div>
          )}

          <div className="de-bracket-wrap">
            <div className="de-main-tracks">
              <section className="stage-box de-section de-wb">
                <h3 className="de-section-title">胜者组（Winners Bracket）</h3>
                <div className="de-cols de-cols-3">
                  {(['胜者组首轮 (4)', '胜者组半决赛 (2)', '胜者组决赛 (1)'] as const).map((colTitle, colIdx) => (
                    <div key={colTitle} className="de-col">
                      <div className="de-col-head">{colTitle}</div>
                      <div className="de-col-body">
                        {doubleElim.wbOrder[colIdx].map((id) => (
                          <DoubleElimMatchCard
                            key={id}
                            match={doubleElim.matches[id]}
                            battleDamage={Boolean(doubleElim.battleDamage)}
                            onPlayInArena={handlePlayDeMatchInArena}
                            onSimMatch={handleSimDeMatch}
                            onShowDetail={setDetailMatchId}
                            onHover={onHover}
                            onLeave={onLeave}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="stage-box de-section de-lb">
                <h3 className="de-section-title">败者组（Losers Bracket）</h3>
                <div className="de-cols de-cols-4">
                  {(['败者组 R1 (2)', '败者组 R2 (2)', '败者组半决赛 (1)', '败者组决赛 (1)'] as const).map(
                    (colTitle, colIdx) => (
                      <div key={colTitle} className="de-col">
                        <div className="de-col-head">{colTitle}</div>
                        <div className="de-col-body">
                          {doubleElim.lbOrder[colIdx].map((id) => (
                            <DoubleElimMatchCard
                              key={id}
                              match={doubleElim.matches[id]}
                              battleDamage={Boolean(doubleElim.battleDamage)}
                              onPlayInArena={handlePlayDeMatchInArena}
                              onSimMatch={handleSimDeMatch}
                              onShowDetail={setDetailMatchId}
                              onHover={onHover}
                              onLeave={onLeave}
                            />
                          ))}
                        </div>
                      </div>
                    ),
                  )}
                </div>
              </section>
            </div>

            <section className="stage-box de-section de-gf">
              <h3 className="de-section-title">总决赛（Grand Finals）</h3>
              <div className="de-gf-stack">
                {doubleElim.gfOrder.map((id) => (
                  <div key={id} className="de-gf-item">
                    <div className="de-col-head">{doubleElim.matches[id].stageLabel}</div>
                    <DoubleElimMatchCard
                      match={doubleElim.matches[id]}
                      battleDamage={Boolean(doubleElim.battleDamage)}
                      onPlayInArena={handlePlayDeMatchInArena}
                      onSimMatch={handleSimDeMatch}
                      onShowDetail={setDetailMatchId}
                      onHover={onHover}
                      onLeave={onLeave}
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      ) : bracket && symData ? (
        <>
          <div className="tourney-toolbar">
            <div className="tourney-toolbar-left">
              <h2>
                {mode === 'kat32' ? '32人拳愿淘汰赛' : `自定义 ${bracket.size} 人淘汰赛`} · 对称对阵图
              </h2>
              <span className="subtitle">
                赛事种子：{bracket.seed}
                {bracket.battleDamage ? ' · 战损模式（悬浮血量查看赛后治疗）' : ''} · 左右半区向中央决赛汇聚，点击「查看详情」可检视完整战报
              </span>
            </div>

            <div className="btn-group">
              <button
                type="button"
                className="btn-primary"
                disabled={activeRoundIndex < 0}
                onClick={handleSimNextRound}
              >
                {activeRoundIndex >= 0 ? `模拟下一轮（${bracket.roundNames[activeRoundIndex]}）` : '全部轮次已完赛'}
              </button>
              <button
                type="button"
                className="btn-accent"
                disabled={Boolean(bracket.championId)}
                onClick={handleSimAll}
              >
                一键快速完赛
              </button>
              <button type="button" className="btn-secondary" onClick={handleRedrawBracket}>
                重新抽签
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={bracket.rounds.flat().every((m) => m.status !== 'finished')}
                onClick={() => setExportOpen((v) => !v)}
              >
                导出赛事战报
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setBracket(null);
                  setDetailMatchId(null);
                  setExportOpen(false);
                }}
              >
                返回调整池子
              </button>
            </div>
          </div>

          {exportOpen && bracket.rounds.flat().some((m) => m.status === 'finished') && (
            <div className="tourney-export-drawer">
              <div className="tourney-export-left">
                <span className="tool-label">导出格式</span>
                <select
                  className="compact-select"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as ReportFormat)}
                  aria-label="导出格式"
                >
                  <option value="anke">安科贴吧风</option>
                  <option value="markdown">Markdown</option>
                  <option value="json">JSON</option>
                </select>
                <label className="check-label">
                  <input
                    type="checkbox"
                    disabled={!champion}
                    checked={Boolean(champion) && includeFinalFullLog}
                    onChange={(e) => setIncludeFinalFullLog(e.target.checked)}
                  />
                  附带决赛完整战报
                </label>
              </div>
              <div className="tourney-export-right">
                <button
                  type="button"
                  className="btn-primary btn-xs"
                  onClick={async () => {
                    const text = exportTournamentReport(bracket, FIGHTER_MAP, exportFormat, {
                      includeFinalFullLog: Boolean(champion) && includeFinalFullLog,
                    });
                    const ok = await copyTextToClipboard(text);
                    if (ok) {
                      setExportCopied(true);
                      window.setTimeout(() => setExportCopied(false), 1800);
                    }
                  }}
                >
                  {exportCopied ? '已复制 ✓' : '复制赛事战报'}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-xs"
                  onClick={() => {
                    const text = exportTournamentReport(bracket, FIGHTER_MAP, exportFormat, {
                      includeFinalFullLog: Boolean(champion) && includeFinalFullLog,
                    });
                    const ext =
                      exportFormat === 'markdown' ? 'md' : exportFormat === 'json' ? 'json' : 'txt';
                    downloadTextFile(`${bracket.size}人淘汰赛战报_${bracket.seed}.${ext}`, text);
                  }}
                >
                  下载战报文件
                </button>
              </div>
            </div>
          )}

          {champion && (
            <div className="champion-banner">
              <span className="champion-crown">冠军诞生</span>
              <strong>{champion.name}</strong>
              {champion.title && <span className="fighter-title">「{champion.title}」</span>}
              <span className={`style-tag style-${champion.style}`}>{STYLE_LABELS[champion.style]}</span>
              <span className="champion-stats">
                基础 ATK {champion.baseAtk} · 体力 {champion.maxHp} ·{' '}
                {championDefeatedNames.length > 0
                  ? `连克 ${championDefeatedNames.join(' → ')} 夺冠`
                  : `连克 ${bracket.rounds.length} 轮夺冠`}
              </span>
              <span className="champion-seed">赛事种子：{bracket.seed}</span>
            </div>
          )}

          <div className="bracket-sym-scroll">
            <div
              className="bracket-sym"
              style={{ '--bracket-body-height': `${symData.bodyHeight}px` } as CSSProperties}
            >
              {/* Left Half */}
              {symData.leftCols.map((col) => {
                const done = col.matches.filter((m) => m.status === 'finished').length;
                const count = col.matches.length;
                return (
                  <div key={`L-${col.rIdx}`} className="bracket-col is-left">
                    <div className="bracket-col-header">
                      <span>{col.name}</span>
                      <span className="bracket-progress">
                        {done}/{count}
                      </span>
                    </div>
                    <div className="bracket-col-body">
                      {col.matches.map((match, idx) => {
                        const cls = [
                          'bracket-cell',
                          col.rIdx > 0 ? 'has-in' : '',
                          count > 1 ? (idx % 2 === 0 ? 'pair-top' : 'pair-bottom') : 'has-out-single',
                        ]
                          .filter(Boolean)
                          .join(' ');
                        return (
                          <div key={match.id} className={cls}>
                            <BracketMatchCard
                              match={match}
                              battleDamage={Boolean(bracket.battleDamage)}
                              onPlayInArena={handlePlayMatchInArena}
                              onSimMatch={handleSimMatch}
                              onShowDetail={setDetailMatchId}
                              onHover={onHover}
                              onLeave={onLeave}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Center Final */}
              <div className="bracket-col is-center">
                <div className="bracket-col-header is-final">
                  <span>{symData.finalName}</span>
                  <span className="bracket-progress">
                    {symData.finalMatch.status === 'finished' ? '1/1' : '0/1'}
                  </span>
                </div>
                <div className="bracket-col-body">
                  <div className="bracket-cell has-in has-out-single">
                    <div className="final-cell-wrap">
                      {champion && (
                        <div className="final-trophy-tag">
                          总冠军：<strong>{champion.name}</strong>
                        </div>
                      )}
                      <BracketMatchCard
                        match={symData.finalMatch}
                        battleDamage={Boolean(bracket.battleDamage)}
                        onPlayInArena={handlePlayMatchInArena}
                        onSimMatch={handleSimMatch}
                        onShowDetail={setDetailMatchId}
                        onHover={onHover}
                        onLeave={onLeave}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Half */}
              {symData.rightCols.map((col) => {
                const done = col.matches.filter((m) => m.status === 'finished').length;
                const count = col.matches.length;
                return (
                  <div key={`R-${col.rIdx}`} className="bracket-col is-right">
                    <div className="bracket-col-header">
                      <span>{col.name}</span>
                      <span className="bracket-progress">
                        {done}/{count}
                      </span>
                    </div>
                    <div className="bracket-col-body">
                      {col.matches.map((match, idx) => {
                        const cls = [
                          'bracket-cell',
                          col.rIdx > 0 ? 'has-in' : '',
                          count > 1 ? (idx % 2 === 0 ? 'pair-top' : 'pair-bottom') : 'has-out-single',
                        ]
                          .filter(Boolean)
                          .join(' ');
                        return (
                          <div key={match.id} className={cls}>
                            <BracketMatchCard
                              match={match}
                              battleDamage={Boolean(bracket.battleDamage)}
                              onPlayInArena={handlePlayMatchInArena}
                              onSimMatch={handleSimMatch}
                              onShowDetail={setDetailMatchId}
                              onHover={onHover}
                              onLeave={onLeave}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}

      {detailMatch && (
        <MatchDetailModal
          match={detailMatch}
          battleDamage={Boolean(doubleElim ? doubleElim.battleDamage : bracket?.battleDamage)}
          onClose={() => setDetailMatchId(null)}
          onHover={onHover}
          onLeave={onLeave}
          onReplayInArena={onReplayInArena}
        />
      )}
    </div>
  );
}
