import type {
  BattleEvent,
  BattleEventStateSnapshot,
  BattleState,
  ClashDisplay,
  RollTableDisplay,
  Side,
} from './types';

export type RevealStage =
  | 'single'
  | 'clash_setup'
  | 'clash_reveal'
  | 'perception_setup'
  | 'perception_reveal'
  | 'table_setup'
  | 'table_reveal'
  | 'damage_setup'
  | 'damage_reveal';

export interface IndexedBattleEvent {
  eventIndex: number;
  event: BattleEvent;
  /** Whether this entry is a pre-reveal suspense preview rather than the final settled event */
  isPendingPreview?: boolean;
  stage?: RevealStage;
  prompt?: string;
}

export interface RevealStep {
  stepId: string;
  eventIndex: number;
  turn: number;
  phaseIndex: number;
  phaseCount: number;
  stage: RevealStage;
  /** Event payload safe to display at this step (sanitized on setup steps) */
  displayEvent: BattleEvent;
  /** Short UI hint describing what is about to be rolled or revealed */
  prompt?: string;
  /** True when this step is a pre-reveal suspense step (before dice/outcome are shown) */
  isSetup: boolean;
}

export interface PlaybackProgress {
  sessionId: string;
  settledEventCount: number;
  maxRevealedStepIndex: number;
  cursorStepIndex: number;
}

export interface VisibleClashDisplay {
  turn: number;
  isPending: boolean;
  clash: ClashDisplay;
  dieLabelA?: string;
  dieLabelB?: string;
}

export interface VisibleBattleView {
  visibleEvents: IndexedBattleEvent[];
  visibleTurn: number;
  isEndingRevealed: boolean;
  visibleWinner?: Side | 'draw';
  visibleWinReason?: string;
  visibleClash: VisibleClashDisplay | null;
  visibleSnapshot: BattleEventStateSnapshot;
  snapshotSource: 'initial' | 'event' | 'turn_snapshot';
  currentStep: RevealStep | null;
  isAtLatestRevealed: boolean;
  hasMoreSteps: boolean;
}

let sessionSeq = 0;

export function createBattleSessionId(prefix = 'battle'): string {
  sessionSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${sessionSeq.toString(36)}`;
}

function buildPendingTableDisplay(table: RollTableDisplay): RollTableDisplay {
  return {
    tableType: table.tableType,
    title: table.title,
    diceLabel: table.diceLabel,
    rawRoll: 0,
    finalRoll: 0,
    resultLabel: '待掷骰揭晓',
    slots: table.slots.map((s) => ({ ...s })),
  };
}

function buildPendingClashDisplay(clash: ClashDisplay, dieLabelA?: string, dieLabelB?: string): ClashDisplay {
  return {
    winner: 'draw',
    sideA: {
      atk: clash.sideA.atk,
      note: dieLabelA ? `ATK ${clash.sideA.atk} + ${dieLabelA} 待掷` : `ATK ${clash.sideA.atk} 待掷`,
    },
    sideB: {
      atk: clash.sideB.atk,
      note: dieLabelB ? `ATK ${clash.sideB.atk} + ${dieLabelB} 待掷` : `ATK ${clash.sideB.atk} 待掷`,
    },
  };
}

export function splitEventToRevealSteps(
  ev: BattleEvent,
  eventIndex: number,
  fighterNames?: { A: string; B: string },
): RevealStep[] {
  const nameA = fighterNames?.A ?? '选手A';
  const nameB = fighterNames?.B ?? '选手B';

  // 1. Structured clash with real dice on both sides (exclude auto-fail / auto-win)
  if (
    ev.clash &&
    !ev.clash.autoFailSide &&
    !ev.clash.autoWinSide &&
    ev.clash.sideA.roll !== undefined &&
    ev.clash.sideB.roll !== undefined
  ) {
    const dieA = ev.clashMeta?.dieLabelA ?? '1d100';
    const dieB = ev.clashMeta?.dieLabelB ?? '1d100';
    const pendingClash = buildPendingClashDisplay(ev.clash, dieA, dieB);
    const setupText = `即将进行 ATK 拼点：${nameA}（ATK ${ev.clash.sideA.atk} + ${dieA}） VS ${nameB}（ATK ${ev.clash.sideB.atk} + ${dieB}）…`;
    return [
      {
        stepId: `${eventIndex}:0`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 0,
        phaseCount: 2,
        stage: 'clash_setup',
        isSetup: true,
        prompt: '拼点前：点击下一步揭晓双方骰点与胜负',
        displayEvent: {
          turn: ev.turn,
          kind: 'clash',
          text: setupText,
          clash: pendingClash,
        },
      },
      {
        stepId: `${eventIndex}:1`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 1,
        phaseCount: 2,
        stage: 'clash_reveal',
        isSetup: false,
        displayEvent: ev,
      },
    ];
  }

  // 2. Structured perception check with actual die roll
  if (ev.perceptionMeta && ev.perceptionMeta.dieSides > 0) {
    const pm = ev.perceptionMeta;
    const defName = pm.defenderSide === 'A' ? nameA : nameB;
    const setupText = `${defName} 即将进行察觉判定以应对【${pm.skillName}】（有效察觉 ${pm.effectiveBase} + 1d${pm.dieSides}，需 ${pm.failIf} ${pm.threshold}）…`;
    return [
      {
        stepId: `${eventIndex}:0`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 0,
        phaseCount: 2,
        stage: 'perception_setup',
        isSetup: true,
        prompt: '察觉判定前：点击下一步揭晓投骰与识破结果',
        displayEvent: {
          turn: ev.turn,
          kind: 'skill',
          text: setupText,
        },
      },
      {
        stepId: `${eventIndex}:1`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 1,
        phaseCount: 2,
        stage: 'perception_reveal',
        isSetup: false,
        displayEvent: ev,
      },
    ];
  }

  // 3. Roll table (damage table, fumble table, limb break table, grapple pool)
  if (ev.tableDisplay) {
    const td = ev.tableDisplay;
    const pendingTable = buildPendingTableDisplay(td);
    return [
      {
        stepId: `${eventIndex}:0`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 0,
        phaseCount: 2,
        stage: 'table_setup',
        isSetup: true,
        prompt: `即将投掷 ${td.title}（${td.diceLabel}）`,
        displayEvent: {
          turn: ev.turn,
          kind: ev.kind,
          text: `即将投掷【${td.title}】（${td.diceLabel}）…`,
          tableDisplay: pendingTable,
        },
      },
      {
        stepId: `${eventIndex}:1`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 1,
        phaseCount: 2,
        stage: 'table_reveal',
        isSetup: false,
        displayEvent: ev,
      },
    ];
  }

  // 4. Structured damage event with formula segments
  if (ev.damageMeta && ev.segments && ev.segments.length > 0) {
    const dm = ev.damageMeta;
    const atkName = dm.attackerSide === 'A' ? nameA : nameB;
    const defName = dm.defenderSide === 'A' ? nameA : nameB;
    const trueTag = dm.isTrueDamage ? '[真伤]' : '';
    const setupText = `${atkName} 的 ${dm.label}${trueTag} 命中 ${defName}，正在结算伤害与护甲…`;
    return [
      {
        stepId: `${eventIndex}:0`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 0,
        phaseCount: 2,
        stage: 'damage_setup',
        isSetup: true,
        prompt: '伤害结算前：点击下一步揭晓实际伤害与剩余 HP',
        displayEvent: {
          turn: ev.turn,
          kind: 'damage',
          text: setupText,
        },
      },
      {
        stepId: `${eventIndex}:1`,
        eventIndex,
        turn: ev.turn,
        phaseIndex: 1,
        phaseCount: 2,
        stage: 'damage_reveal',
        isSetup: false,
        displayEvent: ev,
      },
    ];
  }

  // 5. Fallback: single step (auto-win/fail, skill cast, status, KO, legacy text-only events)
  return [
    {
      stepId: `${eventIndex}:0`,
      eventIndex,
      turn: ev.turn,
      phaseIndex: 0,
      phaseCount: 1,
      stage: 'single',
      isSetup: false,
      displayEvent: ev,
    },
  ];
}

export function buildRevealSteps(
  events: readonly BattleEvent[],
  fighterNames?: { A: string; B: string },
  startIndex = 0,
): RevealStep[] {
  const steps: RevealStep[] = [];
  for (let i = 0; i < events.length; i++) {
    const sub = splitEventToRevealSteps(events[i], startIndex + i, fighterNames);
    for (const s of sub) steps.push(s);
  }
  return steps;
}

export function appendRevealSteps(
  existingSteps: readonly RevealStep[],
  allEvents: readonly BattleEvent[],
  alreadyConvertedCount: number,
  fighterNames?: { A: string; B: string },
): RevealStep[] {
  if (alreadyConvertedCount >= allEvents.length) {
    return existingSteps as RevealStep[];
  }
  const delta = allEvents.slice(alreadyConvertedCount);
  const newSteps = buildRevealSteps(delta, fighterNames, alreadyConvertedCount);
  return [...existingSteps, ...newSteps];
}

export function createPlaybackProgress(
  sessionId: string,
  totalSteps: number,
  settledEventCount: number,
  revealAll = false,
): PlaybackProgress {
  const lastIdx = totalSteps > 0 ? totalSteps - 1 : -1;
  return {
    sessionId,
    settledEventCount,
    maxRevealedStepIndex: revealAll ? lastIdx : Math.min(0, lastIdx),
    cursorStepIndex: revealAll ? lastIdx : Math.min(0, lastIdx),
  };
}

export function syncPlaybackProgress(
  progress: PlaybackProgress,
  totalSteps: number,
  settledEventCount: number,
  autoAdvanceToEnd = false,
): PlaybackProgress {
  const lastIdx = totalSteps - 1;
  if (autoAdvanceToEnd) {
    return {
      ...progress,
      settledEventCount,
      maxRevealedStepIndex: lastIdx,
      cursorStepIndex: lastIdx,
    };
  }
  const clampedMax = Math.min(progress.maxRevealedStepIndex, lastIdx);
  const clampedCursor = Math.min(progress.cursorStepIndex, clampedMax);
  return {
    ...progress,
    settledEventCount,
    maxRevealedStepIndex: clampedMax,
    cursorStepIndex: clampedCursor,
  };
}

export function stepPlaybackForward(
  progress: PlaybackProgress,
  totalSteps: number,
): PlaybackProgress {
  const lastIdx = totalSteps - 1;
  if (progress.cursorStepIndex >= lastIdx) {
    return progress;
  }
  const nextCursor = progress.cursorStepIndex + 1;
  const nextMax = Math.max(progress.maxRevealedStepIndex, nextCursor);
  return {
    ...progress,
    cursorStepIndex: nextCursor,
    maxRevealedStepIndex: nextMax,
  };
}

export function stepPlaybackBackward(progress: PlaybackProgress): PlaybackProgress {
  if (progress.cursorStepIndex <= 0) {
    return progress;
  }
  return {
    ...progress,
    cursorStepIndex: progress.cursorStepIndex - 1,
  };
}

export function revealPlaybackToTurnEnd(
  progress: PlaybackProgress,
  steps: readonly RevealStep[],
  targetTurn?: number,
): PlaybackProgress {
  if (steps.length === 0) return progress;
  const curIdx = Math.max(0, Math.min(progress.cursorStepIndex, steps.length - 1));
  const turnToFinish = targetTurn ?? steps[curIdx].turn;
  let lastOfTurn = curIdx;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].turn === turnToFinish) {
      lastOfTurn = i;
    } else if (steps[i].turn > turnToFinish) {
      break;
    }
  }
  // If already at the end of current turn and next step exists, finish the next turn instead
  if (lastOfTurn <= curIdx && curIdx + 1 < steps.length && targetTurn === undefined) {
    const nextTurn = steps[curIdx + 1].turn;
    for (let i = curIdx + 1; i < steps.length; i++) {
      if (steps[i].turn === nextTurn) {
        lastOfTurn = i;
      } else if (steps[i].turn > nextTurn) {
        break;
      }
    }
  }
  return {
    ...progress,
    cursorStepIndex: lastOfTurn,
    maxRevealedStepIndex: Math.max(progress.maxRevealedStepIndex, lastOfTurn),
  };
}

export function revealAllPlayback(
  progress: PlaybackProgress,
  totalSteps: number,
): PlaybackProgress {
  const lastIdx = totalSteps - 1;
  return {
    ...progress,
    cursorStepIndex: lastIdx,
    maxRevealedStepIndex: Math.max(progress.maxRevealedStepIndex, lastIdx),
  };
}

export function jumpPlaybackToStep(
  progress: PlaybackProgress,
  targetStepIndex: number,
  totalSteps: number,
  allowRevealAhead = false,
): PlaybackProgress {
  if (totalSteps <= 0) return progress;
  const upperBound = allowRevealAhead ? totalSteps - 1 : Math.min(progress.maxRevealedStepIndex, totalSteps - 1);
  const clamped = Math.max(0, Math.min(targetStepIndex, upperBound));
  return {
    ...progress,
    cursorStepIndex: clamped,
    maxRevealedStepIndex: allowRevealAhead
      ? Math.max(progress.maxRevealedStepIndex, clamped)
      : progress.maxRevealedStepIndex,
  };
}

export function findStepIndexForEvent(
  steps: readonly RevealStep[],
  eventIndex: number,
  preferRevealPhase = true,
): number {
  let found = -1;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].eventIndex === eventIndex) {
      found = i;
      if (!preferRevealPhase) return i;
    }
  }
  return found;
}

export function buildInitialStateSnapshot(state: BattleState): BattleEventStateSnapshot {
  const fA = state.fighters.A;
  const fB = state.fighters.B;
  return {
    turn: 0,
    hpA: fA.initialHp,
    hpB: fB.initialHp,
    maxHpA: fA.maxHp,
    maxHpB: fB.maxHp,
    armorA: fA.def.startingArmor ?? 0,
    armorB: fB.def.startingArmor ?? 0,
    atkA: fA.def.baseAtk,
    atkB: fB.def.baseAtk,
  };
}

export function deriveVisibleBattleView(
  state: BattleState,
  steps: readonly RevealStep[],
  progress: PlaybackProgress,
): VisibleBattleView {
  const initialSnap = buildInitialStateSnapshot(state);
  const cursor = Math.min(progress.cursorStepIndex, steps.length - 1);

  if (cursor < 0 || steps.length === 0) {
    return {
      visibleEvents: [],
      visibleTurn: 0,
      isEndingRevealed: false,
      visibleWinner: undefined,
      visibleWinReason: undefined,
      visibleClash: null,
      visibleSnapshot: initialSnap,
      snapshotSource: 'initial',
      currentStep: null,
      isAtLatestRevealed: true,
      hasMoreSteps: steps.length > 0,
    };
  }

  // Collect visible events up to cursor.
  // For any eventIndex where we already reached its final phase, emit the original event once.
  // If the cursor itself sits on a setup phase (phaseIndex < phaseCount - 1), emit its sanitized displayEvent.
  const visibleEvents: IndexedBattleEvent[] = [];
  let visibleTurn = 0;
  let visibleClash: VisibleClashDisplay | null = null;
  let latestEventSnapshot: BattleEventStateSnapshot | null = null;

  for (let i = 0; i <= cursor; i++) {
    const step = steps[i];
    if (step.turn > visibleTurn) visibleTurn = step.turn;

    const isLastPhase = step.phaseIndex === step.phaseCount - 1;
    const isCursor = i === cursor;

    if (isLastPhase) {
      visibleEvents.push({
        eventIndex: step.eventIndex,
        event: step.displayEvent,
        isPendingPreview: false,
        stage: step.stage,
      });
      if (step.displayEvent.clash) {
        visibleClash = {
          turn: step.turn,
          isPending: false,
          clash: step.displayEvent.clash,
          dieLabelA: step.displayEvent.clashMeta?.dieLabelA,
          dieLabelB: step.displayEvent.clashMeta?.dieLabelB,
        };
      }
      if (step.displayEvent.stateAfter) {
        latestEventSnapshot = step.displayEvent.stateAfter;
      }
    } else if (isCursor) {
      // Cursor is paused on a pre-reveal suspense step:
      // emit the sanitized preview event, and DO NOT update stateAfter so HP/armor don't leak early.
      visibleEvents.push({
        eventIndex: step.eventIndex,
        event: step.displayEvent,
        isPendingPreview: true,
        stage: step.stage,
        prompt: step.prompt,
      });
      if (step.stage === 'clash_setup' && step.displayEvent.clash) {
        const origEvent = state.events[step.eventIndex];
        visibleClash = {
          turn: step.turn,
          isPending: true,
          clash: step.displayEvent.clash,
          dieLabelA: origEvent?.clashMeta?.dieLabelA,
          dieLabelB: origEvent?.clashMeta?.dieLabelB,
        };
      }
    }
  }

  // Determine snapshot: prefer per-event stateAfter; otherwise fall back to last completed TurnSnapshot <= visibleTurn
  let visibleSnapshot: BattleEventStateSnapshot = initialSnap;
  let snapshotSource: VisibleBattleView['snapshotSource'] = 'initial';

  if (latestEventSnapshot) {
    visibleSnapshot = latestEventSnapshot;
    snapshotSource = 'event';
  } else if (state.history.length > 0) {
    // Only use turn snapshots from turns strictly before visibleTurn, or visibleTurn if all steps of visibleTurn are revealed
    const nextStep = steps[cursor + 1];
    const currentTurnFullyRevealed = !nextStep || nextStep.turn > visibleTurn;
    const maxSafeSnapTurn = currentTurnFullyRevealed ? visibleTurn : visibleTurn - 1;
    for (let h = state.history.length - 1; h >= 0; h--) {
      const snap = state.history[h];
      if (snap.turn <= maxSafeSnapTurn) {
        visibleSnapshot = {
          turn: snap.turn,
          hpA: snap.hpA,
          hpB: snap.hpB,
          maxHpA: state.fighters.A.maxHp,
          maxHpB: state.fighters.B.maxHp,
          armorA: snap.armorA ?? 0,
          armorB: snap.armorB ?? 0,
          atkA: state.fighters.A.def.baseAtk,
          atkB: state.fighters.B.def.baseAtk,
        };
        snapshotSource = 'turn_snapshot';
        break;
      }
    }
  }

  const isEndingRevealed =
    state.finished &&
    steps.length > 0 &&
    cursor >= steps.length - 1 &&
    progress.settledEventCount >= state.events.length;

  return {
    visibleEvents,
    visibleTurn,
    isEndingRevealed,
    visibleWinner: isEndingRevealed ? state.winner : undefined,
    visibleWinReason: isEndingRevealed ? state.winReason : undefined,
    visibleClash,
    visibleSnapshot,
    snapshotSource,
    currentStep: steps[cursor] ?? null,
    isAtLatestRevealed: cursor >= progress.maxRevealedStepIndex,
    hasMoreSteps: cursor < steps.length - 1,
  };
}

/**
 * Format only the currently revealed events as an Anke text fragment without leaking
 * future turns, total event count, or final battle outcome.
 */
export function exportRevealedFragment(
  state: BattleState,
  seed: string | number,
  view: VisibleBattleView,
): string {
  const fA = state.fighters.A;
  const fB = state.fighters.B;
  const lines: string[] = [];
  lines.push('【平行世界的拳愿淘汰赛 · 已揭晓战报片段】');
  lines.push(`对阵：${fA.def.name} VS ${fB.def.name}`);
  lines.push(
    `种子：${seed} | 当前已揭晓至：T${view.visibleTurn}（共 ${view.visibleEvents.length} 条）`,
  );
  lines.push(
    `当前状态：${fA.def.name} HP ${view.visibleSnapshot.hpA}/${view.visibleSnapshot.maxHpA}${view.visibleSnapshot.armorA > 0 ? `（甲 ${view.visibleSnapshot.armorA}）` : ''} ｜ ${fB.def.name} HP ${view.visibleSnapshot.hpB}/${view.visibleSnapshot.maxHpB}${view.visibleSnapshot.armorB > 0 ? `（甲 ${view.visibleSnapshot.armorB}）` : ''}`,
  );
  if (view.isEndingRevealed && view.visibleWinner) {
    const res =
      view.visibleWinner === 'draw'
        ? `平局（${view.visibleWinReason ?? ''}）`
        : `胜者：${state.fighters[view.visibleWinner].def.name}（${view.visibleWinReason ?? ''}）`;
    lines.push(`结果：${res}`);
  } else {
    lines.push('结果：尚未揭晓');
  }
  lines.push('');

  let lastTurn = -1;
  for (const item of view.visibleEvents) {
    const ev = item.event;
    if (ev.turn !== lastTurn) {
      lastTurn = ev.turn;
      lines.push(ev.turn === 0 ? '========== 开战准备 ==========' : `========== 第 ${ev.turn} 回合 ==========`);
    }
    if (ev.turn > 0 && ev.text.startsWith('─── T')) continue;
    if (ev.tableDisplay) {
      const td = ev.tableDisplay;
      if (item.isPendingPreview) {
        lines.push(`  · [判定表] ${td.title}【${td.diceLabel}：待掷骰】`);
      } else {
        const rollText = td.rawRoll !== td.finalRoll ? `${td.rawRoll} → ${td.finalRoll}` : `${td.finalRoll}`;
        lines.push(`  · [判定表] ${td.title}【${td.diceLabel}：${rollText}】→ ${td.resultLabel}`);
      }
    } else {
      lines.push(`  · ${ev.text}`);
    }
  }
  return lines.join('\n').trimEnd() + '\n';
}
