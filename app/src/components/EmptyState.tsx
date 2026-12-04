import type { ReactNode } from 'react';
import { BarChart3, Dna, Swords, Trophy, type LucideIcon } from 'lucide-react';

type EmptyStateProps = {
  icon?: LucideIcon;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
};

export function EmptyState({ icon: Icon, title, hint, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {Icon && (
        <span className="empty-state-icon" aria-hidden="true">
          <Icon size={26} strokeWidth={1.7} />
        </span>
      )}
      <p className="empty-state-title">{title}</p>
      {hint && <p className="empty-state-hint">{hint}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export const EmptyIcons = {
  matrix: BarChart3,
  telemetry: Dna,
  single: Swords,
  tourney: Trophy,
} as const;
