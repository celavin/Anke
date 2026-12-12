import { useEffect, useMemo, useRef, useState } from 'react';
import {
  exportBattleHtmlReport,
  exportBattleReport,
  exportRevealedFragment,
  filterIndexedEventsForVerbosity,
  summarizeBattle,
} from '../engine';
import type {
  BattleHighlight,
  IndexedBattleEvent,
  ReportFormat,
  ReportVerbosity,
  VisibleBattleView,
} from '../engine';
import type { BattleState } from '../engine/types';
import { BattleLogList, copyTextToClipboard, downloadTextFile } from './BattleShared';

export function BattleReaderModal({
  state,
  seed,
  visibleView,
  initialHighlightEventIndex,
  onClose,
  onHover,
  onLeave,
}: {
  state: BattleState;
  seed: string | number;
  /** If provided and ending is not yet revealed, reader strictly restricts to visibleView */
  visibleView?: VisibleBattleView;
  initialHighlightEventIndex?: number | null;
  onClose: () => void;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  const isSpoilerSafeMode = Boolean(visibleView && !visibleView.isEndingRevealed);
  const [verbosity, setVerbosity] = useState<ReportVerbosity>('debug');
  const [keyEventsOnly, setKeyEventsOnly] = useState(false);
  const [expandAllTables, setExpandAllTables] = useState(false);
  const [hideEnding, setHideEnding] = useState(true);
  const [endingOpened, setEndingOpened] = useState(false);
  const [collapsedTurns, setCollapsedTurns] = useState<Set<number>>(() => new Set());
  const [highlightedEventIndex, setHighlightedEventIndex] = useState<number | null>(
    initialHighlightEventIndex ?? null,
  );
  const [returnScrollTop, setReturnScrollTop] = useState<number | null>(null);
  const [copyFormat, setCopyFormat] = useState<ReportFormat>('anke');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [htmlCollapseEnding, setHtmlCollapseEnding] = useState(true);

  const bodyRef = useRef<HTMLDivElement>(null);

  const baseEvents: IndexedBattleEvent[] = useMemo(() => {
    if (visibleView && isSpoilerSafeMode) {
      return visibleView.visibleEvents;
    }
    return state.events.map((event, eventIndex) => ({ eventIndex, event }));
  }, [state.events, visibleView, isSpoilerSafeMode]);

  const filteredEvents = useMemo(
    () => filterIndexedEventsForVerbosity(baseEvents, verbosity, keyEventsOnly),
    [baseEvents, verbosity, keyEventsOnly],
  );

  const allTurns = useMemo(() => {
    const s = new Set<number>();
    for (const it of filteredEvents) s.add(it.event.turn);
    return Array.from(s).sort((a, b) => a - b);
  }, [filteredEvents]);

  const recap = useMemo(() => {
    if (isSpoilerSafeMode) {
      const maxIdx =
        visibleView && visibleView.visibleEvents.length > 0
          ? visibleView.visibleEvents[visibleView.visibleEvents.length - 1].eventIndex
          : -1;
      return summarizeBattle(state, { maxEventIndex: maxIdx, endingRevealed: false });
    }
    return summarizeBattle(state);
  }, [state, isSpoilerSafeMode, visibleView]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const scrollToEventIndex = (eventIndex: number, turn?: number) => {
    if (bodyRef.current) {
      setReturnScrollTop(bodyRef.current.scrollTop);
    }
    // Temporarily release filter if target event is currently filtered out
    const inFiltered = filteredEvents.some((it) => it.eventIndex === eventIndex);
    if (!inFiltered) {
      setVerbosity('debug');
      setKeyEventsOnly(false);
    }
    if (turn !== undefined) {
      setCollapsedTurns((prev) => {
        if (!prev.has(turn)) return prev;
        const next = new Set(prev);
        next.delete(turn);
        return next;
      });
    }
    setHighlightedEventIndex(eventIndex);
    window.requestAnimationFrame(() => {
      const target = bodyRef.current?.querySelector<HTMLElement>(`[data-event-index="${eventIndex}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  useEffect(() => {
    if (initialHighlightEventIndex !== undefined && initialHighlightEventIndex !== null) {
      scrollToEventIndex(initialHighlightEventIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHighlightEventIndex]);

  const jumpToTurn = (turn: number) => {
    setCollapsedTurns((prev) => {
      if (!prev.has(turn)) return prev;
      const next = new Set(prev);
      next.delete(turn);
      return next;
    });
    window.requestAnimationFrame(() => {
      const target = bodyRef.current?.querySelector<HTMLElement>(`[data-turn="${turn}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const toggleTurn = (turn: number) => {
    setCollapsedTurns((prev) => {
      const next = new Set(prev);
      if (next.has(turn)) next.delete(turn);
      else next.add(turn);
      return next;
    });
  };

  const handleCopy = async () => {
    let text: string;
    if (isSpoilerSafeMode && visibleView) {
      text = exportRevealedFragment(state, seed, visibleView);
    } else {
      text = exportBattleReport(state, seed, copyFormat, verbosity);
    }
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedMsg(isSpoilerSafeMode ? '已复制已揭晓片段 ✓' : '已复制战报 ✓');
      window.setTimeout(() => setCopiedMsg(null), 1800);
    }
  };

  const handleDownloadFull = () => {
    if (isSpoilerSafeMode) return;
    const content = exportBattleReport(state, seed, copyFormat, verbosity);
    const ext = copyFormat === 'markdown' ? 'md' : copyFormat === 'json' ? 'json' : 'txt';
    downloadTextFile(`${state.fighters.A.def.name}_VS_${state.fighters.B.def.name}_${seed}.${ext}`, content);
  };

  const handleDownloadHtml = () => {
    if (isSpoilerSafeMode) return;
    const html = exportBattleHtmlReport(state, seed, {
      verbosity,
      collapseEnding: htmlCollapseEnding,
    });
    downloadTextFile(`${state.fighters.A.def.name}_VS_${state.fighters.B.def.name}_${seed}.html`, html);
  };

  const fA = state.fighters.A;
  const fB = state.fighters.B;
  const isFiltered = verbosity !== 'debug' || keyEventsOnly;

  const handleHighlightClick = (h: BattleHighlight) => {
    if (h.eventIndex !== undefined) {
      scrollToEventIndex(h.eventIndex, h.turn);
    } else {
      jumpToTurn(h.turn);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog reader-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="战报阅读模式"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h3>
              战报阅读：{fA.def.name} VS {fB.def.name}
            </h3>
            <span className="modal-subtitle">
              种子：{String(seed)} ·{' '}
              {isSpoilerSafeMode
                ? `已揭晓至 T${visibleView?.visibleTurn ?? 0}（${baseEvents.length} 条）`
                : `共 ${state.turn} 回合（${state.events.length} 条）`}
            </span>
          </div>
          <div className="modal-actions">
            {returnScrollTop !== null && (
              <button
                type="button"
                className="btn-secondary btn-xs"
                onClick={() => {
                  if (bodyRef.current) {
                    bodyRef.current.scrollTo({ top: returnScrollTop, behavior: 'smooth' });
                  }
                  setReturnScrollTop(null);
                  setHighlightedEventIndex(null);
                }}
              >
                返回跳转前位置
              </button>
            )}
            <button type="button" className="btn-secondary btn-xs" onClick={onClose}>
              关闭阅读 (Esc)
            </button>
          </div>
        </div>

        <div className="reader-toolbar">
          <div className="reader-tool-group">
            <span className="reader-tool-label">详略</span>
            {(['digest', 'standard', 'debug'] as const).map((v) => (
              <button
                key={v}
                type="button"
                className={`btn-xs ${verbosity === v ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setVerbosity(v)}
              >
                {v === 'digest' ? '精简' : v === 'standard' ? '标准' : '完整'}
              </button>
            ))}
            <button
              type="button"
              className={`btn-xs ${keyEventsOnly ? 'btn-accent' : 'btn-secondary'}`}
              onClick={() => setKeyEventsOnly((x) => !x)}
            >
              仅看关键事件
            </button>
            {isFiltered && (
              <button
                type="button"
                className="btn-ghost btn-xs"
                onClick={() => {
                  setVerbosity('debug');
                  setKeyEventsOnly(false);
                }}
              >
                恢复全文
              </button>
            )}
          </div>

          <div className="reader-tool-group">
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() => setExpandAllTables((v) => !v)}
            >
              {expandAllTables ? '折叠判定表' : '展开判定表'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-xs"
              onClick={() =>
                setCollapsedTurns((prev) =>
                  prev.size >= allTurns.length ? new Set() : new Set(allTurns),
                )
              }
            >
              {collapsedTurns.size >= allTurns.length && allTurns.length > 0 ? '展开全部回合' : '收起全部回合'}
            </button>
            {!isSpoilerSafeMode && state.finished && (
              <label className="reader-check-label">
                <input
                  type="checkbox"
                  checked={hideEnding}
                  onChange={(e) => {
                    setHideEnding(e.target.checked);
                    setEndingOpened(false);
                  }}
                />
                隐藏结局
              </label>
            )}
          </div>
        </div>

        <div className="reader-export-bar">
          {isSpoilerSafeMode ? (
            <>
              <span className="reader-export-note">观看中模式：仅开放复制已揭晓片段，不含后续事件与结局</span>
              <button type="button" className="btn-primary btn-xs" onClick={handleCopy}>
                {copiedMsg ?? '复制已揭晓片段'}
              </button>
            </>
          ) : (
            <>
              <div className="reader-tool-group">
                <select
                  aria-label="导出格式"
                  className="reader-format-select"
                  value={copyFormat}
                  onChange={(e) => setCopyFormat(e.target.value as ReportFormat)}
                >
                  <option value="anke">安科纯文本（贴吧推荐）</option>
                  <option value="markdown">Markdown</option>
                  <option value="json">JSON 结构化</option>
                </select>
                <button type="button" className="btn-secondary btn-xs" onClick={handleCopy}>
                  {copiedMsg ?? '复制完整战报'}
                </button>
                <button type="button" className="btn-secondary btn-xs" onClick={handleDownloadFull}>
                  下载文件
                </button>
              </div>
              <div className="reader-tool-group">
                <label className="reader-check-label" title="离线 HTML 包含完整对局数据，勾选后默认折叠结局区">
                  <input
                    type="checkbox"
                    checked={htmlCollapseEnding}
                    onChange={(e) => setHtmlCollapseEnding(e.target.checked)}
                  />
                  HTML默认折叠结局
                </label>
                <button type="button" className="btn-accent btn-xs" onClick={handleDownloadHtml}>
                  导出独立离线 HTML
                </button>
              </div>
            </>
          )}
        </div>

        <div className="reader-toc-bar" aria-label="回合目录">
          <span className="reader-tool-label">回合目录</span>
          {allTurns.map((t) => (
            <button
              key={t}
              type="button"
              className="reader-toc-btn"
              onClick={() => jumpToTurn(t)}
            >
              {t === 0 ? 'T0' : `T${t}`}
            </button>
          ))}
        </div>

        {isFiltered && (
          <div className="reader-filter-banner">
            当前筛选：{verbosity === 'digest' ? '精简' : verbosity === 'standard' ? '标准' : '完整'}
            {keyEventsOnly ? ' · 仅看关键事件' : ''}（显示 {filteredEvents.length} / {baseEvents.length} 条）
          </div>
        )}

        <div ref={bodyRef} className="modal-body reader-body">
          {recap.highlights.length > 0 && (!hideEnding || isSpoilerSafeMode || endingOpened) && (
            <div className="reader-highlights-box">
              <div className="reader-subhead">
                {isSpoilerSafeMode ? '已揭晓名场面（点击定位）' : '名场面集锦（点击回到现场）'}
              </div>
              <div className="reader-hl-list">
                {recap.highlights.map((h, i) => (
                  <button
                    key={`${h.turn}-${h.eventIndex ?? i}`}
                    type="button"
                    className="reader-hl-item"
                    onClick={() => handleHighlightClick(h)}
                  >
                    <span className="hl-turn">T{h.turn}</span>
                    <span>{h.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <BattleLogList
            indexedEvents={filteredEvents}
            expandAllTables={expandAllTables}
            onHover={onHover}
            onLeave={onLeave}
            highlightedEventIndex={highlightedEventIndex}
            collapsedTurns={collapsedTurns}
            onToggleTurn={toggleTurn}
            collapsibleTurns
            className="reader-log-list"
          />

          {!isSpoilerSafeMode && state.finished && (
            <div className="reader-ending-card">
              {hideEnding && !endingOpened ? (
                <button
                  type="button"
                  className="btn-accent"
                  onClick={() => setEndingOpened(true)}
                >
                  展开本场结局与最终状态
                </button>
              ) : (
                <div>
                  <div className="reader-ending-title">
                    {state.winner === 'draw'
                      ? `平局：${state.winReason ?? ''}`
                      : `胜者：${state.fighters[state.winner!].def.name}（${state.winReason ?? ''}）`}
                  </div>
                  <div className="reader-ending-stats">
                    <span>
                      {fA.def.name}：HP {fA.hp}/{fA.maxHp} · 总输出 {recap.sideA.stats.totalDamageDealt}
                    </span>
                    <span>
                      {fB.def.name}：HP {fB.hp}/{fB.maxHp} · 总输出 {recap.sideB.stats.totalDamageDealt}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
