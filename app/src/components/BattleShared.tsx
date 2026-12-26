import { useEffect, useMemo, useState } from 'react';
import type { IndexedBattleEvent } from '../engine/battlePlayback';
import type { BattleEvent, CalcFormulaDisplay, RollTableDisplay } from '../engine/types';

export const STYLE_LABELS: Record<string, string> = {
  strike: '打击系',
  hybrid: '复合系',
  throw: '投系',
  grapple: '组系',
};

export const SKILL_CAT_LABELS: Record<string, string> = {
  strike: '打击',
  throw: '投技',
  grapple: '组技',
  status: '状态',
  special: '特殊',
};

export const LIMB_LABELS: Record<string, string> = {
  left_arm: '左臂破坏',
  right_arm: '右臂破坏',
  left_leg: '左腿破坏',
  right_leg: '右腿破坏',
  face: '面部破坏',
};

export function FormulaInline({
  formula,
  onHover,
  onLeave,
}: {
  formula: CalcFormulaDisplay;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
}) {
  return (
    <span className="calc-formula">
      {formula.tokens.map((tok, i) => {
        const hasSource = Boolean(tok.source);
        return (
          <span
            key={i}
            className={`calc-token tone-${tok.tone ?? 'base'} ${hasSource ? 'has-source' : ''}`}
            onMouseEnter={hasSource ? (e) => onHover(tok.source!, e) : undefined}
            onMouseMove={hasSource ? (e) => onHover(tok.source!, e) : undefined}
            onMouseLeave={hasSource ? onLeave : undefined}
            onClick={
              hasSource
                ? (e) => {
                    e.stopPropagation();
                    onHover(tok.source!, e);
                  }
                : undefined
            }
            title={tok.source}
          >
            {tok.text}
          </span>
        );
      })}
    </span>
  );
}

export function InlineRollTable({
  table,
  expandAll,
  isPending = false,
  highlighted = false,
  eventIndex,
}: {
  table: RollTableDisplay;
  expandAll: boolean;
  isPending?: boolean;
  highlighted?: boolean;
  eventIndex?: number;
}) {
  const pendingTable = isPending || (table.rawRoll === 0 && table.finalRoll === 0);
  const [isOpen, setIsOpen] = useState(expandAll || pendingTable);

  useEffect(() => {
    if (expandAll || pendingTable) {
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  }, [expandAll, pendingTable]);

  const rollText = pendingTable
    ? '待掷骰'
    : table.rawRoll !== table.finalRoll
      ? `${table.rawRoll} → ${table.finalRoll}`
      : `${table.finalRoll}`;

  return (
    <details
      className={`inline-table-details table-${table.tableType} ${pendingTable ? 'is-pending-table' : ''} ${highlighted ? 'log-line-highlighted' : ''}`}
      data-event-index={eventIndex}
      open={isOpen}
      onToggle={(e) => setIsOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span className="inline-table-badge">{table.title}</span>
        <span className="inline-table-roll">
          【{table.diceLabel}：{rollText}】→ <strong>{table.resultLabel}</strong>
        </span>
      </summary>
      <div className="damage-table-grid inline-grid">
        {table.slots.map((slot) => {
          const isHit = !pendingTable && slot.index === table.finalRoll;
          const isModified = Boolean(slot.modifiedBy);
          return (
            <div
              key={slot.index}
              className={`dt-slot kind-${slot.kind ?? 'normal'} ${isHit ? 'dt-hit' : ''} ${isModified ? 'dt-mod' : ''}`}
              title={slot.modifiedBy ? `由【${slot.modifiedBy}】修改` : undefined}
            >
              <span className="dt-num">{slot.index}</span>
              <span className="dt-text">{slot.label}</span>
            </div>
          );
        })}
      </div>
    </details>
  );
}

export function BattleLogList({
  events,
  indexedEvents,
  expandAllTables,
  onHover,
  onLeave,
  scrollRef,
  className = 'log-scroll',
  highlightedEventIndex,
  collapsedTurns,
  onToggleTurn,
  collapsibleTurns = false,
  onScroll,
}: {
  events?: BattleEvent[];
  indexedEvents?: IndexedBattleEvent[];
  expandAllTables: boolean;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
  highlightedEventIndex?: number | null;
  collapsedTurns?: ReadonlySet<number>;
  onToggleTurn?: (turn: number) => void;
  collapsibleTurns?: boolean;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
}) {
  const normalizedEvents: IndexedBattleEvent[] = useMemo(() => {
    if (indexedEvents) return indexedEvents;
    return (events ?? []).map((event, eventIndex) => ({ eventIndex, event }));
  }, [events, indexedEvents]);

  const groupedLogs = useMemo(() => {
    const map = new Map<number, IndexedBattleEvent[]>();
    for (const item of normalizedEvents) {
      const list = map.get(item.event.turn) ?? [];
      list.push(item);
      map.set(item.event.turn, list);
    }
    return Array.from(map.entries());
  }, [normalizedEvents]);

  return (
    <div ref={scrollRef} className={className} onScroll={onScroll}>
      {groupedLogs.map(([turn, items]) => {
        const isCollapsed = Boolean(collapsedTurns?.has(turn));
        return (
          <div key={turn} className={`log-turn-group ${isCollapsed ? 'is-collapsed' : ''}`} data-turn={turn}>
            {collapsibleTurns && (
              <button
                type="button"
                className="log-turn-fold-bar"
                onClick={() => onToggleTurn?.(turn)}
                aria-expanded={!isCollapsed}
              >
                <span>{turn === 0 ? '开战准备 (T0)' : `第 ${turn} 回合 (T${turn})`}</span>
                <span className="log-turn-fold-meta">
                  {items.length} 条 · {isCollapsed ? '展开 ▸' : '收起 ▾'}
                </span>
              </button>
            )}
            {!isCollapsed &&
              items.map((item) => {
                const ev = item.event;
                const isHl = highlightedEventIndex !== undefined && highlightedEventIndex === item.eventIndex;
                const key = `${item.eventIndex}-${item.isPendingPreview ? 'p' : 'r'}`;
                return ev.tableDisplay ? (
                  <div key={key} className="log-entry-wrap" data-event-index={item.eventIndex}>
                    {item.prompt && <div className="reveal-prompt-pill">{item.prompt}</div>}
                    <InlineRollTable
                      table={ev.tableDisplay}
                      expandAll={expandAllTables}
                      isPending={Boolean(item.isPendingPreview)}
                      highlighted={isHl}
                      eventIndex={item.eventIndex}
                    />
                  </div>
                ) : (
                  <div
                    key={key}
                    data-event-index={item.eventIndex}
                    className={`log-line log-${ev.kind} ${item.isPendingPreview ? 'log-line-pending' : ''} ${isHl ? 'log-line-highlighted' : ''}`}
                  >
                    {item.prompt && <span className="reveal-prompt-badge">{item.prompt}</span>}
                    {ev.segments
                      ? ev.segments.map((seg, sIdx) =>
                          seg.type === 'text' ? (
                            <span key={sIdx}>{seg.text}</span>
                          ) : (
                            <FormulaInline
                              key={sIdx}
                              formula={seg.formula}
                              onHover={onHover}
                              onLeave={onLeave}
                            />
                          ),
                        )
                      : ev.text}
                  </div>
                );
              })}
          </div>
        );
      })}
    </div>
  );
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
