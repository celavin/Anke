import { LIMB_LABELS } from './BattleShared';
import type { FighterState } from '../engine/types';
import { getFighterStatusItems } from '../fighters/statusDisplay';

export interface FighterStatusSectionProps {
  fighter: FighterState;
  opponent: FighterState;
  isInGrappleControl: boolean;
  isGrappleVictim: boolean;
  skillNameMap: Record<string, string>;
}

export function FighterStatusSection({
  fighter,
  opponent,
  isInGrappleControl,
  isGrappleVictim,
  skillNameMap,
}: FighterStatusSectionProps) {
  const bleedPerTick = Math.max(1, fighter.counters.bleedDamagePerTick ?? 1);
  const seenSkillBonus = !fighter.flags.senseFirstDisabled
    ? (fighter.counters.senseFirstSeenBonusAmount ?? (fighter.flags.senseFirstSeenBonus ? 20 : 0))
    : 0;

  const statusItems = getFighterStatusItems(fighter, opponent);
  const customPills = statusItems.filter((item) => item.placement === 'pill');
  const safeguardTrackers = statusItems.filter(
    (item) => item.placement === 'tracker' && item.kind === 'safeguard',
  );
  const otherTrackers = statusItems.filter(
    (item) => item.placement === 'tracker' && item.kind !== 'safeguard',
  );

  const hasTrackers =
    safeguardTrackers.length > 0 ||
    otherTrackers.length > 0 ||
    fighter.seenSkillIds.length > 0 ||
    fighter.scheduledEffects.length > 0;

  return (
    <>
      <div className="status-row">
        {customPills.map((item) => (
          <span key={item.key} className={`status-pill ${item.tone}`}>
            {item.label}
          </span>
        ))}
        {fighter.stunned && <span className="status-pill danger">眩晕</span>}
        {fighter.bleedTurns > 0 && (
          <span className="status-pill danger">
            流血 ({bleedPerTick}伤/T ·{' '}
            {Number.isFinite(fighter.bleedTurns) ? `${fighter.bleedTurns}T` : '永久'})
          </span>
        )}
        {fighter.severeInjuryCount > 0 && (
          <span className="status-pill warn">重伤×{fighter.severeInjuryCount}</span>
        )}
        {fighter.cannotActNextTurn && <span className="status-pill warn">下回合僵直</span>}
        {fighter.flags.skillsSealedNextTurn && <span className="status-pill danger">下回合封技</span>}
        {fighter.allSkillsSealedUntilPerception !== undefined && (
          <span className="status-pill danger">
            技能封锁 (察觉&gt;{fighter.allSkillsSealedUntilPerception})
          </span>
        )}
        {isInGrappleControl && <span className="status-pill grapple">组技压制中</span>}
        {isGrappleVictim && <span className="status-pill grapple-victim">被组技控制</span>}
        {fighter.brokenLimbs.map((part) => (
          <span key={part} className="status-pill warn">
            {LIMB_LABELS[part] ?? part}
          </span>
        ))}
      </div>

      {hasTrackers && (
        <div className="tracker-box">
          {safeguardTrackers.length > 0 && (
            <div className="tracker-row">
              {safeguardTrackers.map((item) => (
                <span key={item.key} className={`tracker-chip ${item.tone}`}>
                  {item.label}
                </span>
              ))}
            </div>
          )}

          {otherTrackers.length > 0 && (
            <div className="tracker-row">
              {otherTrackers.map((item) => (
                <span key={item.key} className={`tracker-chip ${item.tone}`}>
                  {item.label}
                </span>
              ))}
            </div>
          )}

          {fighter.seenSkillIds.length > 0 && (
            <div className="tracker-note">
              已识破技能{seenSkillBonus > 0 ? ` (+${seenSkillBonus}察觉)` : ''}：
              {fighter.seenSkillIds.map((id) => skillNameMap[id] ?? id).join('、')}
            </div>
          )}

          {fighter.scheduledEffects.length > 0 && (
            <div className="tracker-note">
              待触发：
              {fighter.scheduledEffects.map((e) => `T${e.triggerTurn} ${e.label}`).join('；')}
            </div>
          )}
        </div>
      )}
    </>
  );
}
