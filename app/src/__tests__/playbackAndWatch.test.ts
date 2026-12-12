import { describe, expect, it } from 'vitest';
import {
  BattleEngine,
  CANONICAL_KAT_32_IDS,
  appendRevealSteps,
  buildPreMatchBrief,
  buildRevealSteps,
  createDoubleElim8,
  createDrawRevealState,
  createPlaybackProgress,
  createTournamentBracket,
  createTournamentWatchState,
  deriveVisibleBattleView,
  escapeHtml,
  exportBattleHtmlReport,
  exportBattleReport,
  exportRevealedFragment,
  filterIndexedEventsForVerbosity,
  getDoubleElimUnrevealedPrereqs,
  getSingleElimUnrevealedPrereqs,
  markMatchRevealed,
  maskDoubleElimBracket,
  maskSingleElimBracket,
  revealAllDrawSlots,
  revealAllPlayback,
  revealNextDrawSlot,
  revealNextDrawZone,
  revealPlaybackToTurnEnd,
  simulateDoubleElimAll,
  simulateTournamentAll,
  splitEventToRevealSteps,
  stepPlaybackBackward,
  stepPlaybackForward,
  summarizeBattle,
  syncPlaybackProgress,
} from '../engine';
import type { BattleEvent, BattleState } from '../engine/types';
import { FIGHTER_MAP } from '../fighters';

describe('R0/R1: Step-by-Roll Playback & Anti-Spoiler Visibility', () => {
  it('splits structured clash/table/damage/perception events without leaking answers before reveal', () => {
    const engine = new BattleEngine(FIGHTER_MAP.ohma, FIGHTER_MAP.kuroki, 'e0-strike-counter-1');
    const state = engine.runFullBattle(60);
    const names = { A: state.fighters.A.def.name, B: state.fighters.B.def.name };
    const steps = buildRevealSteps(state.events, names);

    // Must produce more steps than raw events due to setup/reveal splits
    expect(steps.length).toBeGreaterThan(state.events.length);

    // Inspect a clash_setup step: must NOT leak roll, total, or winner
    const clashSetupIdx = steps.findIndex((s) => s.stage === 'clash_setup');
    expect(clashSetupIdx).toBeGreaterThanOrEqual(0);
    const clashProgress = {
      sessionId: 'test-1',
      settledEventCount: state.events.length,
      maxRevealedStepIndex: clashSetupIdx,
      cursorStepIndex: clashSetupIdx,
    };
    const clashView = deriveVisibleBattleView(state, steps, clashProgress);
    expect(clashView.isEndingRevealed).toBe(false);
    expect(clashView.visibleWinner).toBeUndefined();
    expect(clashView.visibleClash?.isPending).toBe(true);
    expect(clashView.visibleClash?.clash.sideA.roll).toBeUndefined();
    expect(clashView.visibleClash?.clash.sideB.roll).toBeUndefined();

    // Inspect a table_setup step: shows actual slots but does NOT leak finalRoll
    const tableSetupIdx = steps.findIndex((s) => s.stage === 'table_setup');
    expect(tableSetupIdx).toBeGreaterThanOrEqual(0);
    const tableStep = steps[tableSetupIdx];
    expect(tableStep.displayEvent.tableDisplay?.rawRoll).toBe(0);
    expect(tableStep.displayEvent.tableDisplay?.finalRoll).toBe(0);
    expect(tableStep.displayEvent.tableDisplay?.slots.length).toBeGreaterThan(0);

    // Inspect a damage_setup step: HP snapshot must NOT drop before damage_reveal
    const dmgSetupIdx = steps.findIndex((s) => s.stage === 'damage_setup');
    expect(dmgSetupIdx).toBeGreaterThan(0);
    const beforeDmgView = deriveVisibleBattleView(state, steps, {
      sessionId: 'test-1',
      settledEventCount: state.events.length,
      maxRevealedStepIndex: dmgSetupIdx,
      cursorStepIndex: dmgSetupIdx,
    });
    const afterDmgView = deriveVisibleBattleView(state, steps, {
      sessionId: 'test-1',
      settledEventCount: state.events.length,
      maxRevealedStepIndex: dmgSetupIdx + 1,
      cursorStepIndex: dmgSetupIdx + 1,
    });
    const origDmgEv = state.events[steps[dmgSetupIdx].eventIndex];
    if (origDmgEv.damageMeta && origDmgEv.damageMeta.finalHpLoss > 0) {
      const defSide = origDmgEv.damageMeta.defenderSide;
      const hpSetup = defSide === 'A' ? beforeDmgView.visibleSnapshot.hpA : beforeDmgView.visibleSnapshot.hpB;
      const hpReveal = defSide === 'A' ? afterDmgView.visibleSnapshot.hpA : afterDmgView.visibleSnapshot.hpB;
      expect(hpSetup).toBe(origDmgEv.damageMeta.hpBefore);
      expect(hpReveal).toBe(origDmgEv.damageMeta.hpAfter);
    }

    // Fragment export mid-battle must not leak final outcome
    const fragment = exportRevealedFragment(state, 'e0-strike-counter-1', clashView);
    expect(fragment).toContain('结果：尚未揭晓');
    expect(fragment).not.toContain(`胜者：${state.fighters[state.winner as 'A' | 'B'].def.name}`);

    // Revealing all steps reproduces the exact original event sequence 1:1
    const fullProgress = revealAllPlayback(
      createPlaybackProgress('test-1', steps.length, state.events.length, false),
      steps.length,
    );
    const fullView = deriveVisibleBattleView(state, steps, fullProgress);
    expect(fullView.isEndingRevealed).toBe(true);
    expect(fullView.visibleWinner).toBe(state.winner);
    expect(fullView.visibleEvents.map((e) => e.event)).toEqual(state.events);
  });

  it('keeps cursor backward/forward invariants and produces identical battle results across roll/turn/auto modes', () => {
    const initOpts = { initialHpA: 15, initialHpB: 18 };
    const seed = 'r1-mode-parity-seed';

    // Mode 1: direct auto
    const autoState = new BattleEngine(FIGHTER_MAP.wakatsuki, FIGHTER_MAP.julius, seed, initOpts).runFullBattle(60);

    // Mode 2: stepTurn
    const turnEngine = new BattleEngine(FIGHTER_MAP.wakatsuki, FIGHTER_MAP.julius, seed, initOpts);
    while (!turnEngine.state.finished && turnEngine.state.turn < 60) {
      turnEngine.stepTurn();
    }

    // Mode 3: incremental step-by-roll queue
    const rollEngine = new BattleEngine(FIGHTER_MAP.wakatsuki, FIGHTER_MAP.julius, seed, initOpts);
    const names = { A: rollEngine.state.fighters.A.def.name, B: rollEngine.state.fighters.B.def.name };
    let steps = buildRevealSteps(rollEngine.state.events, names);
    let converted = rollEngine.state.events.length;
    let prog = createPlaybackProgress('roll-parity', steps.length, converted, false);

    while (true) {
      if (prog.cursorStepIndex < steps.length - 1) {
        prog = stepPlaybackForward(prog, steps.length);
      } else if (!rollEngine.state.finished && rollEngine.state.turn < 60) {
        rollEngine.stepTurn();
        steps = appendRevealSteps(steps, rollEngine.state.events, converted, names);
        converted = rollEngine.state.events.length;
        prog = syncPlaybackProgress(prog, steps.length, converted, false);
        prog = stepPlaybackForward(prog, steps.length);
      } else {
        break;
      }
    }

    // Backward navigation must NOT reduce maxRevealedStepIndex
    const maxBefore = prog.maxRevealedStepIndex;
    const backed = stepPlaybackBackward(stepPlaybackBackward(prog));
    expect(backed.cursorStepIndex).toBe(maxBefore - 2);
    expect(backed.maxRevealedStepIndex).toBe(maxBefore);

    // Turn-end jump works deterministically
    const jumped = revealPlaybackToTurnEnd(backed, steps);
    expect(jumped.cursorStepIndex).toBeGreaterThanOrEqual(backed.cursorStepIndex);

    // All three modes match exactly
    expect(rollEngine.state.winner).toBe(autoState.winner);
    expect(rollEngine.state.turn).toBe(autoState.turn);
    expect(rollEngine.state.events.length).toBe(autoState.events.length);
    expect(rollEngine.state.fighters.A.hp).toBe(autoState.fighters.A.hp);
    expect(rollEngine.state.fighters.B.hp).toBe(autoState.fighters.B.hp);
    expect(turnEngine.state.winner).toBe(autoState.winner);
    expect(turnEngine.state.fighters.A.stats).toEqual(autoState.fighters.A.stats);
  });

  it('does not fabricate dice for legacy text-only events or auto-win clashes', () => {
    const legacyEv: BattleEvent = { turn: 1, kind: 'info', text: '纯文字旧事件' };
    expect(splitEventToRevealSteps(legacyEv, 5)).toHaveLength(1);

    const autoClashEv: BattleEvent = {
      turn: 1,
      kind: 'clash',
      text: '自动胜利',
      clash: {
        winner: 'A',
        autoWinSide: 'A',
        sideA: { atk: 100, roll: 99, total: 199 },
        sideB: { atk: 50, note: '无需掷骰' },
      },
    };
    expect(splitEventToRevealSteps(autoClashEv, 6)).toHaveLength(1);
  });
});

describe('R2: Structured Highlights & Exact Event Indexing', () => {
  it('attaches exact eventIndex, distinguishes duplicate skill names, and supports partial mid-battle extraction', () => {
    const state = new BattleEngine(FIGHTER_MAP.ohma, FIGHTER_MAP.kuroki, 'e0-strike-counter-1').runFullBattle(60);
    const fullRecap = summarizeBattle(state);
    expect(fullRecap.highlights.length).toBeGreaterThan(0);

    for (const h of fullRecap.highlights) {
      expect(h.eventIndex).toBeDefined();
      expect(h.eventIndex!).toBeGreaterThanOrEqual(0);
      expect(h.eventIndex!).toBeLessThan(state.events.length);
      expect(state.events[h.eventIndex!].turn).toBe(h.turn);
    }

    // Mid-battle summary must not contain highlights beyond maxEventIndex or whole-match rankings
    const midIdx = Math.floor(state.events.length / 2);
    const midRecap = summarizeBattle(state, { maxEventIndex: midIdx, endingRevealed: false });
    for (const h of midRecap.highlights) {
      expect(h.eventIndex!).toBeLessThanOrEqual(midIdx);
      expect(h.kind).not.toBe('max_turn_damage');
    }

    // Filtering preserves original eventIndex
    const indexed = state.events.map((event, eventIndex) => ({ eventIndex, event }));
    const filtered = filterIndexedEventsForVerbosity(indexed, 'digest', true);
    for (const item of filtered) {
      expect(state.events[item.eventIndex]).toBe(item.event);
    }
  });

  it('detects comeback_clash, one_hp_survive, dodge_streak, and max_turn_damage from structured metadata', () => {
    const base = new BattleEngine(FIGHTER_MAP.ohma, FIGHTER_MAP.adam, 'r2-synth').state;
    const synthEvents: BattleEvent[] = [
      {
        turn: 1,
        kind: 'clash',
        text: '合成拼点反超',
        clash: {
          winner: 'A',
          sideA: { atk: 60, roll: 50, total: 130 },
          sideB: { atk: 70, roll: 55, total: 125 },
        },
        clashMeta: {
          preModTotalA: 110,
          preModTotalB: 125,
          postModTotalA: 130,
          postModTotalB: 125,
          flippedByMod: true,
          dieLabelA: '1d100',
          dieLabelB: '1d100',
        },
      },
      {
        turn: 1,
        kind: 'dodge',
        text: '回避1',
        dodgeMeta: { attackerSide: 'A', defenderSide: 'B', evadable: true, dodged: true },
      },
      {
        turn: 1,
        kind: 'dodge',
        text: '回避2',
        dodgeMeta: { attackerSide: 'A', defenderSide: 'B', evadable: true, dodged: true },
      },
      {
        turn: 2,
        kind: 'damage',
        text: '重击命中',
        damageMeta: {
          attackerSide: 'A',
          defenderSide: 'B',
          source: 'strike_skill',
          label: '铁碎',
          rawAmount: 8,
          finalHpLoss: 8,
          effectiveHpLoss: 8,
          absorbed: 0,
          hpBefore: 9,
          hpAfter: 1,
        },
      },
    ];
    const synthState: BattleState = { ...base, turn: 2, finished: true, winner: 'A', events: synthEvents };
    const recap = summarizeBattle(synthState);
    const kinds = new Set(recap.highlights.map((h) => h.kind));
    expect(kinds.has('comeback_clash')).toBe(true);
    expect(kinds.has('dodge_streak')).toBe(true);
    expect(kinds.has('one_hp_survive')).toBe(true);
    expect(kinds.has('max_turn_damage')).toBe(true);
  });
});

describe('R3: Offline Standalone HTML Export & Legacy Format Compatibility', () => {
  it('exports self-contained offline HTML with strict XSS escaping and preserves anke/markdown/json formats', () => {
    const state = new BattleEngine(FIGHTER_MAP.ohma, FIGHTER_MAP.kuroki, 'r3-export-seed', {
      initialHpA: 14,
    }).runFullBattle(60);

    // Existing formats remain intact
    const anke = exportBattleReport(state, 'r3-export-seed', 'anke');
    const md = exportBattleReport(state, 'r3-export-seed', 'markdown');
    const jsonStr = exportBattleReport(state, 'r3-export-seed', 'json');
    expect(anke).toContain('【平行世界的拳愿淘汰赛 · 安科战报】');
    expect(md).toContain('# 战报：');
    const parsed = JSON.parse(jsonStr);
    expect(parsed.schemaVersion).toBe('1.0');
    expect(parsed.kind).toBe('kengan_anke_single_battle');

    // Offline HTML with malicious seed/title must escape all special characters
    const maliciousSeed = '<script>alert("xss")</script>&\'test\'';
    const html = exportBattleHtmlReport(state, maliciousSeed, {
      collapseEnding: true,
      title: '测试 <img src=x onerror=alert(1)> "标题"\n换行',
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('name="kengan-report-schema" content="1.0"');
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain(escapeHtml(maliciousSeed));
    expect(html).toContain('<details class="ending-block" id="ending">');
    expect(html).toContain('href="#turn-1"');
    expect(html).toContain('HP 14/');
  });
});

describe('R4: Tournament Draw Suspense, Spoiler-Safe Watch Mode & Prereqs', () => {
  it('reveals draw slots step-by-step without reshuffling and masks unrevealed single-elim results (4 & 32)', () => {
    const ids4 = CANONICAL_KAT_32_IDS.slice(0, 4);
    const raw4 = simulateTournamentAll(
      createTournamentBracket(ids4, 4, 'r4-single-4', { battleDamage: true }),
      FIGHTER_MAP,
    );

    // Draw suspense starts at 0/4 -> next slot -> zone -> all
    let draw = createDrawRevealState(4, false, 'inst-4');
    const watch = createTournamentWatchState('inst-4', true);
    const masked0 = maskSingleElimBracket(raw4, draw, watch);
    expect(masked0.rounds[0][0].fighterAId).toBeNull();
    expect(masked0.rounds[0][0].slotAPlaceholder).toContain('待抽签');
    expect(masked0.championId).toBeNull();

    draw = revealNextDrawSlot(draw);
    expect(draw.revealedSlotCount).toBe(1);
    draw = revealNextDrawZone(draw, 4);
    expect(draw.revealedSlotCount).toBe(2);
    draw = revealAllDrawSlots(draw);
    expect(draw.revealedSlotCount).toBe(4);

    // Watch mode hides all match winners, finals participants, and champion until revealed
    const maskedHidden = maskSingleElimBracket(raw4, draw, watch);
    expect(maskedHidden.rounds[0][0].fighterAId).toBe(raw4.rounds[0][0].fighterAId);
    expect(maskedHidden.rounds[0][0].status).toBe('ready');
    expect(maskedHidden.rounds[0][0].isHiddenFinished).toBe(true);
    expect(maskedHidden.rounds[0][0].winnerId).toBeNull();
    expect(maskedHidden.rounds[1][0].fighterAId).toBeNull();
    expect(maskedHidden.rounds[1][0].fighterBId).toBeNull();
    expect(maskedHidden.championId).toBeNull();

    // Missing prereqs for final match must list both semifinals
    const missingForFinal = getSingleElimUnrevealedPrereqs(raw4, 'R2-M1', new Set(watch.revealedMatchIds));
    expect(missingForFinal).toEqual(['R1-M1', 'R1-M2']);

    // Reveal both semifinals -> final participants become visible, champion still hidden
    let watch2 = markMatchRevealed(markMatchRevealed(watch, 'R1-M1'), 'R1-M2');
    const maskedSemi = maskSingleElimBracket(raw4, draw, watch2);
    expect(maskedSemi.rounds[1][0].fighterAId).toBe(raw4.rounds[1][0].fighterAId);
    expect(maskedSemi.rounds[1][0].fighterBId).toBe(raw4.rounds[1][0].fighterBId);
    expect(maskedSemi.championId).toBeNull();

    // Pre-match brief for final uses only revealed semifinals
    const brief = buildPreMatchBrief(
      maskedSemi.rounds[1][0],
      maskedSemi.rounds[0],
      FIGHTER_MAP,
      true,
    );
    expect(brief).not.toBeNull();
    expect(brief!.pathA.length).toBe(1);
    expect(brief!.pathB.length).toBe(1);

    // Reveal final -> champion becomes visible
    watch2 = markMatchRevealed(watch2, 'R2-M1');
    const maskedFinal = maskSingleElimBracket(raw4, draw, watch2);
    expect(maskedFinal.championId).toBe(raw4.championId);

    // 32-fighter zone reveal advances by 8 slots per zone
    let draw32 = createDrawRevealState(32, false, 'inst-32');
    draw32 = revealNextDrawZone(draw32, 32);
    expect(draw32.revealedSlotCount).toBe(8);
  });

  it('masks 8-fighter double-elim winners/losers drop, GF-R skipped state, and tracks prereqs accurately', () => {
    const ids8 = CANONICAL_KAT_32_IDS.slice(0, 8);
    const rawDe = simulateDoubleElimAll(
      createDoubleElim8(ids8, 'r4-de-8', { battleDamage: true }),
      FIGHTER_MAP,
    );
    const draw = createDrawRevealState(8, true, 'inst-de');
    const watch = createTournamentWatchState('inst-de', true);

    const masked = maskDoubleElimBracket(rawDe, draw, watch);
    expect(masked.championId).toBeNull();
    expect(masked.runnerUpId).toBeNull();
    expect(masked.thirdPlaceId).toBeNull();
    // Losers bracket R1 participants must be hidden before WB-R1 is revealed
    expect(masked.matches['LB-R1-M1'].fighterAId).toBeNull();
    expect(masked.matches['LB-R1-M1'].fighterBId).toBeNull();
    // GF-R must not leak skipped=true before GF-M1 is revealed
    expect(masked.matches['GF-R'].skipped).toBe(false);

    // Prereqs for LB-R2-M1 include both LB-R1-M1 (and its WB-R1 feeds) and WB-R2-M2
    const lbR2Prereqs = getDoubleElimUnrevealedPrereqs('LB-R2-M1', new Set());
    expect(lbR2Prereqs).toContain('LB-R1-M1');
    expect(lbR2Prereqs).toContain('WB-R2-M2');
    expect(lbR2Prereqs).toContain('WB-R1-M1');
    expect(lbR2Prereqs).toContain('WB-R1-M3');
  });
});
