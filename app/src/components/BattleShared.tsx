import { useEffect, useMemo, useState } from 'react';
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
}: {
  table: RollTableDisplay;
  expandAll: boolean;
}) {
  const [isOpen, setIsOpen] = useState(expandAll);

  useEffect(() => {
    setIsOpen(expandAll);
  }, [expandAll]);

  const rollText =
    table.rawRoll !== table.finalRoll ? `${table.rawRoll} → ${table.finalRoll}` : `${table.finalRoll}`;

  return (
    <details
      className={`inline-table-details table-${table.tableType}`}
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
          const isHit = slot.index === table.finalRoll;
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
  expandAllTables,
  onHover,
  onLeave,
  scrollRef,
  className = 'log-scroll',
}: {
  events: BattleEvent[];
  expandAllTables: boolean;
  onHover: (source: string, e: React.MouseEvent<HTMLElement>) => void;
  onLeave: () => void;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  className?: string;
}) {
  const groupedLogs = useMemo(() => {
    const map = new Map<number, BattleEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.turn) ?? [];
      list.push(ev);
      map.set(ev.turn, list);
    }
    return Array.from(map.entries());
  }, [events, events.length]);

  return (
    <div ref={scrollRef} className={className}>
      {groupedLogs.map(([turn, items]) => (
        <div key={turn} className="log-turn-group">
          {items.map((ev, idx) =>
            ev.tableDisplay ? (
              <InlineRollTable key={`${turn}-${idx}`} table={ev.tableDisplay} expandAll={expandAllTables} />
            ) : (
              <div key={`${turn}-${idx}`} className={`log-line log-${ev.kind}`}>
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
            ),
          )}
        </div>
      ))}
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
