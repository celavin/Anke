import { BattleEngine } from './combatEngine';
import {
  buildSideOutcomeStats,
  computeTurnDistribution,
  computeWilsonInterval,
  computeWinRateDeltaPp,
} from './balanceStats';
import type {
  SideOutcomeStats,
  TurnDistributionStats,
  WilsonInterval,
} from './balanceStats';
import { MatchAnomalyCollector } from './matchAnomalies';
import type { MatchAnomalyIndex } from './matchAnomalies';
import {
  canonicalizeFighterIdsForShuffle,
  createTournamentBracket,
  shuffleWithSeed,
  simulateTournamentAll,
} from './tournament';
import type { TournamentSize } from './tournament';
import type {
  BattleHighlightKind,
  BattleState,
  FighterBattleStats,
  FighterDefinition,
  FighterStyle,
  LimbPart,
  Side,
  SkillCategory,
} from './types';

export interface BattleHighlight {
  turn: number;
  kind: BattleHighlightKind;
  text: string;
  /** Original index in BattleState.events for exact jump-to-event navigation */
  eventIndex?: number;
  side?: Side;
  /** Optional probability annotation when exact dice/threshold rules are known */
  probability?: {
    pct: number;
    basis: string;
  };
  importance?: number;
}

export interface SideRecap {
  side: Side;
  fighterId: string;
  name: string;
  title?: string;
  style: FighterStyle;
  initialHp: number;
  finalHp: number;
  maxHp: number;
  finalArmor: number;
  finalAtk: number;
  baseAtk: number;
  stats: FighterBattleStats;
  clashWinRate: number;
  damageBreakdown: Array<{
    key: 'normal' | 'skill' | 'grapple' | 'other';
    label: string;
    amount: number;
    pct: number;
  }>;
  mvpMove: { label: string; damage: number } | null;
  moveBreakdown: Array<{ label: string; damage: number; pct: number }>;
  topSkills: Array<{ id: string; name: string; uses: number; damage: number }>;
  brokenLimbs: LimbPart[];
  severeInjuryCount: number;
}

export interface MatchRecap {
  turn: number;
  finished: boolean;
  winner?: Side | 'draw';
  winReason?: string;
  sideA: SideRecap;
  sideB: SideRecap;
  battleTags: string[];
  hpTimeline: Array<{ turn: number; hpA: number; hpB: number }>;
  highlights: BattleHighlight[];
}

const CLUTCH_RE =
  /复活|锁1血|锁 1 血|锁 \d+ HP|锁定 \d+ HP|维持在 \d+ 点|HP 归零前|HP 归零后不倒|免疫致死|免死|完全恢复|续命|挣脱组技瞬间反刺|致命危机|领域展开|杀戮模式|解放【|鬼鏖|世界斩击|无量空处|伏魔御厨子|凭神|神魔|降魔|柔打结合|千年一息|杀意解放|因陀罗/;

const LOW_DMG_DOT_RE = /反噬|流血|中毒|剧毒|持续伤害/;

function extractBracketTag(text: string): string | null {
  const m = text.match(/【([^】]+)】/);
  return m ? m[1] : null;
}

function buildSideRecap(state: BattleState, side: Side): SideRecap {
  const f = state.fighters[side];
  const stats = f.stats;
  const totalDmg = stats.totalDamageDealt;
  const pct = (val: number) =>
    totalDmg > 0 ? Number(((val / totalDmg) * 100).toFixed(1)) : 0;

  const damageBreakdown: SideRecap['damageBreakdown'] = [
    { key: 'normal', label: '普通打击', amount: stats.damageBySource.normal, pct: pct(stats.damageBySource.normal) },
    { key: 'skill', label: '主动技能', amount: stats.damageBySource.skill, pct: pct(stats.damageBySource.skill) },
    { key: 'grapple', label: '组技伤害', amount: stats.damageBySource.grapple, pct: pct(stats.damageBySource.grapple) },
    { key: 'other', label: '流血/其他', amount: stats.damageBySource.other, pct: pct(stats.damageBySource.other) },
  ];

  let mvpMove: { label: string; damage: number } | null = null;
  let fallbackMvp: { label: string; damage: number } | null = null;
  for (const [label, dmg] of Object.entries(stats.damageByLabel)) {
    if (dmg <= 0) continue;
    if (!fallbackMvp || dmg > fallbackMvp.damage) {
      fallbackMvp = { label, damage: dmg };
    }
    if (!label.startsWith('大失败') && (!mvpMove || dmg > mvpMove.damage)) {
      mvpMove = { label, damage: dmg };
    }
  }
  if (!mvpMove) {
    mvpMove = fallbackMvp;
  }

  const moveBreakdown = Object.entries(stats.damageByLabel)
    .filter(([, dmg]) => dmg > 0)
    .map(([label, damage]) => ({ label, damage, pct: pct(damage) }))
    .sort((a, b) => b.damage - a.damage);

  const skillNameMap = new Map(f.def.skills.map((s) => [s.id, s.name]));
  const topSkills = Object.entries(f.skillUseCounts)
    .filter(([, uses]) => uses > 0)
    .map(([id, uses]) => {
      const name = skillNameMap.get(id) ?? id;
      const exactDmg = stats.damageBySkillId[id] ?? 0;
      const fallbackDmg = exactDmg > 0 ? exactDmg : (stats.damageByLabel[name] ?? 0);
      return { id, name, uses, damage: fallbackDmg };
    })
    .sort((a, b) => b.uses - a.uses || b.damage - a.damage);

  const clashWinRate =
    stats.clashTotal > 0 ? Number(((stats.clashWins / stats.clashTotal) * 100).toFixed(1)) : 0;

  return {
    side,
    fighterId: f.def.id,
    name: f.def.name,
    title: f.def.title,
    style: f.def.style,
    initialHp: f.initialHp,
    finalHp: f.hp,
    maxHp: f.maxHp,
    finalArmor: f.armor,
    finalAtk: f.baseAtk,
    baseAtk: f.def.baseAtk,
    stats,
    clashWinRate,
    damageBreakdown,
    mvpMove,
    moveBreakdown,
    topSkills,
    brokenLimbs: [...f.brokenLimbs],
    severeInjuryCount: f.severeInjuryCount,
  };
}

function buildHpTimeline(state: BattleState): Array<{ turn: number; hpA: number; hpB: number }> {
  const timeline: Array<{ turn: number; hpA: number; hpB: number }> = [
    {
      turn: 0,
      hpA: state.fighters.A.initialHp,
      hpB: state.fighters.B.initialHp,
    },
  ];
  for (const snap of state.history) {
    timeline.push({ turn: snap.turn, hpA: snap.hpA, hpB: snap.hpB });
  }
  return timeline;
}

function buildBattleTags(
  state: BattleState,
  sideA: SideRecap,
  sideB: SideRecap,
  hpTimeline: Array<{ turn: number; hpA: number; hpB: number }>,
): string[] {
  if (!state.finished) return [];
  const tags: string[] = [];
  if (state.winner === 'draw') {
    tags.push('势均力敌');
    return tags;
  }
  const winSide = state.winner === 'A' ? sideA : sideB;
  const loseSide = state.winner === 'A' ? sideB : sideA;
  const reason = state.winReason ?? '';

  if (winSide.stats.totalDamageTaken === 0) {
    tags.push('无伤完胜');
  } else if (winSide.finalHp <= Math.max(2, Math.ceil(winSide.maxHp * 0.12))) {
    tags.push('险胜毫厘');
  }

  // Detect comeback: winner was ever significantly behind in HP% during the fight
  let maxDeficitPct = 0;
  for (const pt of hpTimeline) {
    const winHp = state.winner === 'A' ? pt.hpA : pt.hpB;
    const loseHp = state.winner === 'A' ? pt.hpB : pt.hpA;
    const winPct = winSide.maxHp > 0 ? winHp / winSide.maxHp : 0;
    const losePct = loseSide.maxHp > 0 ? loseHp / loseSide.maxHp : 0;
    const deficit = losePct - winPct;
    if (deficit > maxDeficitPct) maxDeficitPct = deficit;
  }
  if (maxDeficitPct >= 0.3 || (winSide.stats.lethalSaves > 0 && winSide.finalHp > 0)) {
    tags.push('绝地翻盘');
  }

  if (reason.includes('组技')) {
    tags.push('窒息绞杀');
  } else if (state.turn <= 4) {
    tags.push('速战速决');
  } else if (state.turn >= 14) {
    tags.push('惨烈鏖战');
  }

  if (winSide.stats.lethalSaves + loseSide.stats.lethalSaves >= 2) {
    tags.push('续命死斗');
  }
  if (loseSide.baseAtk - winSide.baseAtk >= 15) {
    tags.push('以下克上');
  }
  if (
    winSide.stats.clashTotal >= 4 &&
    winSide.clashWinRate < 40 &&
    winSide.stats.totalDamageDealt > 0
  ) {
    tags.push('以弱胜强');
  }

  return tags.slice(0, 3);
}

const FIRST_TRANSFORM_RE =
  /开启【|解禁|觉醒|凭神|神魔|降魔|杀意解放|解放【|领域展开|杀戮模式|柔打结合|千年一息|无形×武/;

function computePerceptionProbPct(pm: NonNullable<import('./types').BattleEvent['perceptionMeta']>): number | null {
  if (pm.dieSides <= 0) return null;
  const minNeeded = pm.failIf === '>=' ? pm.threshold - pm.effectiveBase : pm.threshold - pm.effectiveBase + 1;
  const clampedMin = Math.max(1, Math.min(pm.dieSides + 1, minNeeded));
  const singleSuccess = Math.max(0, Math.min(1, (pm.dieSides - clampedMin + 1) / pm.dieSides));
  const successProb = pm.rerolled ? 1 - (1 - singleSuccess) * (1 - singleSuccess) : singleSuccess;
  const actualProb = pm.perceived ? successProb : 1 - successProb;
  return Number((actualProb * 100).toFixed(1));
}

export interface SummarizeBattleOptions {
  /** When viewing mid-battle, restrict highlight extraction to events <= maxEventIndex */
  maxEventIndex?: number;
  /** Whether the battle ending has been revealed (defaults to state.finished) */
  endingRevealed?: boolean;
}

export function summarizeBattle(
  state: BattleState,
  options?: SummarizeBattleOptions,
): MatchRecap {
  const maxEventIndex = options?.maxEventIndex ?? state.events.length - 1;
  const endingRevealed = options?.endingRevealed ?? state.finished;
  const eventsEnd = Math.min(state.events.length - 1, maxEventIndex);

  const rawHighlights: BattleHighlight[] = [];
  const seenKeys = new Set<string>();
  const seenClutchTagsByTurn = new Map<string, number>();
  const lethalSavedEvents = new Set<number>();

  // Trackers for structured R2 highlights
  const dodgeStreakBySide: Record<Side, { count: number; triggered: boolean }> = {
    A: { count: 0, triggered: false },
    B: { count: 0, triggered: false },
  };
  const firstTransformBySide: Record<Side, boolean> = { A: false, B: false };
  // (side:turn) -> { totalEffective, bestEventIndex, bestAmount, turn, side }
  const turnDamageAgg = new Map<
    string,
    { side: Side; turn: number; totalEffective: number; bestEventIndex: number; bestAmount: number }
  >();

  const pushHighlight = (hl: BattleHighlight) => {
    const dedupeKey = `${hl.turn}:${hl.kind}:${hl.eventIndex ?? -1}:${hl.text}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    rawHighlights.push(hl);
  };

  for (let idx = 0; idx <= eventsEnd; idx++) {
    const ev = state.events[idx];

    // 1. Structured comeback clash
    if (ev.clashMeta?.flippedByMod && ev.clash) {
      const cm = ev.clashMeta;
      const winSide = ev.clash.winner;
      if (winSide === 'A' || winSide === 'B') {
        const winName = state.fighters[winSide].def.name;
        const preDiff = Math.abs(cm.preModTotalA - cm.preModTotalB);
        const postDiff = Math.abs(cm.postModTotalA - cm.postModTotalB);
        pushHighlight({
          turn: ev.turn,
          kind: 'comeback_clash',
          eventIndex: idx,
          side: winSide,
          importance: 85,
          text: `${winName} 拼点极限反超（修正前落后 ${preDiff} → 修正后反超 ${postDiff}）`,
        });
      }
    }

    // 2. Structured 1 HP survival & active lethal save
    if (ev.lethalSaveMeta) {
      lethalSavedEvents.add(idx);
      const savedName = state.fighters[ev.lethalSaveMeta.side].def.name;
      pushHighlight({
        turn: ev.turn,
        kind: 'one_hp_survive',
        eventIndex: idx,
        side: ev.lethalSaveMeta.side,
        importance: 92,
        text: `【主动保命】${savedName} 触发濒死续命（残余 HP ${ev.lethalSaveMeta.hpAfter}）：${ev.text}`,
      });
    } else if (
      ev.damageMeta &&
      ev.damageMeta.hpBefore > 1 &&
      ev.damageMeta.hpAfter === 1 &&
      !lethalSavedEvents.has(idx)
    ) {
      const defName = state.fighters[ev.damageMeta.defenderSide].def.name;
      pushHighlight({
        turn: ev.turn,
        kind: 'one_hp_survive',
        eventIndex: idx,
        side: ev.damageMeta.defenderSide,
        importance: 88,
        text: `${defName} 顶住 ${ev.damageMeta.label}（-${ev.damageMeta.finalHpLoss}），1 HP 极限生还！`,
      });
    }

    // 3. Structured consecutive dodge streak (evadable attacks only)
    if (ev.dodgeMeta && ev.dodgeMeta.evadable) {
      const dm = ev.dodgeMeta;
      const tracker = dodgeStreakBySide[dm.defenderSide];
      if (dm.dodged) {
        tracker.count += 1;
        if (tracker.count >= 2 && !tracker.triggered) {
          tracker.triggered = true;
          const defName = state.fighters[dm.defenderSide].def.name;
          pushHighlight({
            turn: ev.turn,
            kind: 'dodge_streak',
            eventIndex: idx,
            side: dm.defenderSide,
            importance: 75,
            text: `${defName} 达成连续 ${tracker.count} 次回避！`,
          });
        }
      } else {
        tracker.count = 0;
        tracker.triggered = false;
      }
    }

    // 4. Structured per-turn effective damage aggregation (for max_turn_damage at match end)
    if (
      ev.damageMeta &&
      ev.damageMeta.attackerSide !== ev.damageMeta.defenderSide &&
      ev.damageMeta.source !== 'self' &&
      ev.damageMeta.effectiveHpLoss > 0
    ) {
      const dm = ev.damageMeta;
      const aggKey = `${dm.attackerSide}:${ev.turn}`;
      const prev = turnDamageAgg.get(aggKey);
      if (!prev) {
        turnDamageAgg.set(aggKey, {
          side: dm.attackerSide,
          turn: ev.turn,
          totalEffective: dm.effectiveHpLoss,
          bestEventIndex: idx,
          bestAmount: dm.effectiveHpLoss,
        });
      } else {
        prev.totalEffective += dm.effectiveHpLoss;
        if (dm.effectiveHpLoss > prev.bestAmount) {
          prev.bestAmount = dm.effectiveHpLoss;
          prev.bestEventIndex = idx;
        }
      }
    }

    // 5. First transform / form activation per side
    if ((ev.kind === 'status' || ev.kind === 'skill') && FIRST_TRANSFORM_RE.test(ev.text)) {
      const matchedSide: Side | null = ev.text.startsWith(state.fighters.A.def.name)
        ? 'A'
        : ev.text.startsWith(state.fighters.B.def.name)
          ? 'B'
          : null;
      if (matchedSide && !firstTransformBySide[matchedSide]) {
        firstTransformBySide[matchedSide] = true;
        pushHighlight({
          turn: ev.turn,
          kind: 'first_transform',
          eventIndex: idx,
          side: matchedSide,
          importance: 80,
          text: ev.text,
        });
      }
    }

    // 6. Low-probability perception check (exact dice + threshold + reroll)
    if (ev.perceptionMeta && ev.perceptionMeta.dieSides > 0) {
      const pm = ev.perceptionMeta;
      const probPct = computePerceptionProbPct(pm);
      if (probPct !== null && probPct > 0 && probPct <= 15) {
        const defName = state.fighters[pm.defenderSide].def.name;
        const outcomeStr = pm.perceived ? `识破【${pm.skillName}】` : `未能识破【${pm.skillName}】`;
        const rerollStr = pm.rerolled ? '双掷取高 ' : '';
        pushHighlight({
          turn: ev.turn,
          kind: 'low_prob',
          eventIndex: idx,
          side: pm.defenderSide,
          importance: 78,
          probability: {
            pct: probPct,
            basis: `${rerollStr}1d${pm.dieSides} + ${pm.effectiveBase} ${pm.failIf} ${pm.threshold}`,
          },
          text: `低概率事件（${probPct}%）：${defName} ${outcomeStr}`,
        });
      }
    }

    // 7. Existing highlight extraction (with eventIndex & legacy fallback)
    let kind: BattleHighlight['kind'] | null = ev.highlight ?? null;
    if (ev.lethalSaveMeta && kind === 'clutch') {
      // Already captured as one_hp_survive with active lethal save tag; avoid duplicate on same event
      kind = null;
    }
    if (!kind && !ev.lethalSaveMeta) {
      if (ev.kind === 'crit') kind = 'crit';
      else if (ev.kind === 'fumble' && ev.tableDisplay) kind = 'fumble';
      else if (ev.kind === 'limb_break' && ev.tableDisplay) kind = 'limb_break';
      else if (ev.kind === 'ko') kind = 'ko';
      else if (CLUTCH_RE.test(ev.text)) {
        if (ev.kind === 'damage') {
          const dmgVal =
            ev.damageMeta?.finalHpLoss ??
            (() => {
              const dmgMatch = ev.text.match(/造成[^点]*?(\d+)\s*点伤害/);
              return dmgMatch ? Number(dmgMatch[1]) : 0;
            })();
          if (LOW_DMG_DOT_RE.test(ev.text) && dmgVal < 4) continue;
          const alreadyLogged = Array.from(seenClutchTagsByTurn.keys()).some(
            (k) => k.startsWith(`${ev.turn}:`) && ev.text.includes(k.slice(`${ev.turn}:`.length)),
          );
          if (alreadyLogged) continue;
        }
        kind = 'clutch';
      } else if (ev.kind === 'damage') {
        const dmgVal =
          ev.damageMeta?.finalHpLoss ??
          (() => {
            const dmgMatch = ev.text.match(/造成[^点]*?(\d+)\s*点伤害/);
            return dmgMatch ? Number(dmgMatch[1]) : 0;
          })();
        if (dmgVal >= 7) {
          kind = 'clutch';
        }
      }
    }

    if (!kind) continue;

    if (kind === 'ko' && ev.koMeta) {
      const km = ev.koMeta;
      const finSource =
        km.defeatCause === 'fatal_self_damage'
          ? '（自伤致死）'
          : km.defeatCause === 'deadline_expired'
            ? '（期限判负）'
            : km.sourceLabel
              ? ` · 决胜技【${km.sourceLabel}】`
              : '';
      pushHighlight({
        turn: ev.turn,
        kind: 'ko',
        eventIndex: idx,
        side: km.winner === 'A' || km.winner === 'B' ? km.winner : undefined,
        importance: 100,
        text: `${ev.text}${finSource}`,
      });
      continue;
    }

    if (kind === 'clutch') {
      const tag = extractBracketTag(ev.text);
      if (tag) {
        const tagKey = `${ev.turn}:${tag}`;
        const prevIdx = seenClutchTagsByTurn.get(tagKey);
        if (prevIdx !== undefined && ev.kind !== 'damage') {
          if (
            rawHighlights[prevIdx] &&
            rawHighlights[prevIdx].text.includes('发动技能【') &&
            !ev.text.includes('发动技能【')
          ) {
            rawHighlights[prevIdx] = {
              turn: ev.turn,
              kind,
              eventIndex: idx,
              importance: 70,
              text: ev.text,
            };
          }
          continue;
        }
        seenClutchTagsByTurn.set(tagKey, rawHighlights.length);
      }
    }

    const baseImportance =
      kind === 'ko'
        ? 100
        : kind === 'limb_break'
          ? 90
          : kind === 'crit'
            ? 84
            : kind === 'fumble'
              ? 82
              : 70;
    pushHighlight({
      turn: ev.turn,
      kind,
      eventIndex: idx,
      importance: baseImportance,
      text: ev.text,
    });
  }

  // Whole-match ranking highlights are only emitted once ending is revealed
  if (endingRevealed && turnDamageAgg.size > 0) {
    let bestTurnDmg: {
      side: Side;
      turn: number;
      totalEffective: number;
      bestEventIndex: number;
      bestAmount: number;
    } | null = null;
    for (const entry of turnDamageAgg.values()) {
      if (
        !bestTurnDmg ||
        entry.totalEffective > bestTurnDmg.totalEffective ||
        (entry.totalEffective === bestTurnDmg.totalEffective && entry.turn < bestTurnDmg.turn)
      ) {
        bestTurnDmg = entry;
      }
    }
    if (bestTurnDmg && bestTurnDmg.totalEffective >= 6) {
      const atkName = state.fighters[bestTurnDmg.side].def.name;
      pushHighlight({
        turn: bestTurnDmg.turn,
        kind: 'max_turn_damage',
        eventIndex: bestTurnDmg.bestEventIndex,
        side: bestTurnDmg.side,
        importance: 86,
        text: `最大单回合输出：${atkName} 在 T${bestTurnDmg.turn} 造成 ${bestTurnDmg.totalEffective} 点有效伤害`,
      });
    }
  }

  // Curate top 16 highlights by importance while preserving chronological (turn, eventIndex) order
  let highlights: BattleHighlight[];
  if (rawHighlights.length <= 16) {
    highlights = rawHighlights;
  } else {
    const scored = rawHighlights.map((h, order) => ({
      h,
      order,
      score: h.importance ?? 70,
    }));
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    const selected = scored.slice(0, 16);
    selected.sort((a, b) => a.order - b.order);
    highlights = selected.map((x) => x.h);
  }
  highlights.sort((a, b) => a.turn - b.turn || (a.eventIndex ?? 0) - (b.eventIndex ?? 0));

  const sideA = buildSideRecap(state, 'A');
  const sideB = buildSideRecap(state, 'B');
  const hpTimeline = buildHpTimeline(state);
  const battleTags = buildBattleTags(state, sideA, sideB, hpTimeline);

  return {
    turn: state.turn,
    finished: state.finished,
    winner: state.winner,
    winReason: state.winReason,
    sideA,
    sideB,
    battleTags,
    hpTimeline,
    highlights,
  };
}

export type TierRank = 'T0' | 'T1' | 'T2' | 'T3' | 'T4';

export interface PairwiseCell {
  fighterAId: string;
  fighterBId: string;
  winsA: number;
  winsB: number;
  draws: number;
  total: number;
  winRateA: number;
  avgTurns: number;
}

export interface FighterTierEntry {
  fighterId: string;
  name: string;
  title?: string;
  style: FighterStyle;
  baseAtk: number;
  maxHp: number;
  tier: TierRank;
  avgWinRate: number;
  favorableCount: number;
  unfavorableCount: number;
  evenCount: number;
  avgTurns: number;
  bestMatchup: { opponentId: string; name: string; winRate: number } | null;
  worstMatchup: { opponentId: string; name: string; winRate: number } | null;
}

export type WinReasonCategory =
  | 'hp_zero'
  | 'grapple_finish'
  | 'severe_injury'
  | 'limb_break'
  | 'atk_burn'
  | 'draw'
  | 'other';

export interface SkillTelemetryEntry {
  skillId: string;
  name: string;
  category: SkillCategory;
  ct?: number;
  oncePerMatch?: boolean;
  /** 保留既有语义：含被 onBeforeSkillCast 封锁的施放总次数 */
  totalCasts: number;
  avgCastsPerMatch: number;
  castsPerTurn: number;
  totalDamage: number;
  avgDamagePerCast: number;
  /** A3 扩展：归属有效伤害（不含溢出） */
  effectiveDamage: number;
  /** A3 扩展：该技能归属伤害占角色总对敌伤害百分比（含溢出，零分母为 null） */
  damageShareOfTotalPct: number | null;
  /** A3 扩展：至少一次通过实际可用检查的局数 */
  matchesReady: number;
  /** A3 扩展：活到技能可用的局数占比（matchesReady / matches，零分母为 null） */
  readyMatchRatePct: number | null;
  /** A3 扩展：首次可用回合分布 */
  firstReadyTurnStats: TurnDistributionStats;
  /** A3 扩展：被 onBeforeSkillCast 封锁次数（与常规察觉分列） */
  blockedCount: number;
  /** A3 扩展：真正进入 execute 的次数 */
  executedCount: number;
  /** A3 扩展：至少一次进入 execute 的局数 */
  matchesExecuted: number;
  /** A3 扩展：可用后能出手的比例（matchesExecuted / matchesReady，零分母为 null） */
  executeGivenReadyRatePct: number | null;
  /** A3 扩展：首次进入 execute 的回合分布 */
  firstExecutedTurnStats: TurnDistributionStats;
  /** A3 扩展：整局从未执行该技能的败局数 */
  lossesNeverExecuted: number;
  /** A3 扩展：实际触发察觉判定的次数 */
  perceptionChecks: number;
  /** A3 扩展：常规察觉判定被识破次数 */
  perceivedCount: number;
  /** A3 扩展：常规察觉被识破率（perceivedCount / perceptionChecks，零分母为 null） */
  perceivedRatePct: number | null;
  /** A3 扩展：免察觉次数（对手眩晕/无法行动或 neverPerceiveDirectSkills） */
  perceptionBypassedCount: number;
  /** A3 扩展：执行期间被取消伤害/直接回避次数 */
  damageCancelledCount: number;
  /** A3 扩展：造成正数对敌伤害的执行次数（多段去重） */
  positiveDamageExecutions: number;
  /** A3 扩展：伤害技能有效命中率（positiveDamageExecutions / executedCount，零分母或纯状态技为 null） */
  positiveDamageRatePct: number | null;
  /** A3 扩展：效果成功执行次数（辅助/组技未被识破，或伤害技造成正数伤害） */
  effectSuccessExecutions: number;
  /** A3 扩展：效果成功率（effectSuccessExecutions / executedCount，零分母为 null） */
  effectSuccessRatePct: number | null;
}

export interface FormTelemetryEntry {
  formKey: string;
  label: string;
  matchesActivated: number;
  activationRatePct: number | null;
  firstActiveTurnStats: TurnDistributionStats;
  activeSnapshots: number;
  totalSnapshots: number;
  /** 回合末固定时点激活快照覆盖率（activeSnapshots / totalSnapshots）；中途开启且回合末仍在激活态计 1 次 */
  coverageRatePct: number | null;
  snapshotPolicy: 'turn_end_snapshot';
}

export interface DefeatCauseSummary {
  opponentKo: number;
  fatalSelfDamage: number;
  deadlineExpired: number;
  draws: number;
  /** 败局中存在普通自伤（selfDamageTaken > 0）但死因并非致命自伤的局数 */
  lossesWithOrdinarySelfDamage: number;
  /** 致命自伤败局 / 总败局（百分比，零败局为 null） */
  fatalSelfDamageLossRatePct: number | null;
  /** 期限判负 / 总败局（百分比，零败局为 null） */
  deadlineLossRatePct: number | null;
}

export interface UntrackedSkillNotice {
  skillId: string;
  name: string;
  category: SkillCategory;
  reason: 'passive_only';
}

export interface FighterTelemetryProfile {
  fighterId: string;
  name: string;
  title?: string;
  style: FighterStyle;
  tier: TierRank;
  baseAtk: number;
  maxHp: number;
  startingArmor: number;
  combatDieSides: number;
  basePerception: number;
  baseGrapple: number;

  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  avgTurns: number;
  avgWinTurns: number;
  avgLossTurns: number;
  avgRemainingHpOnWin: number;

  avgDamageDealtPerMatch: number;
  avgEffectiveDamageDealtPerMatch: number;
  avgOverkillDamagePerMatch: number;
  avgDamageDealtPerTurn: number;
  avgDamageBySource: {
    normal: number;
    skill: number;
    grapple: number;
    other: number;
  };
  avgBleedDamagePerMatch: number;
  damageSharePct: {
    normal: number;
    skill: number;
    grapple: number;
    other: number;
  };
  avgMaxSingleHit: number;
  peakSingleHit: { amount: number; label: string } | null;

  avgDamageTakenPerMatch: number;
  avgDamageTakenPerTurn: number;
  avgSelfDamagePerMatch: number;
  avgHpHealedPerMatch: number;
  avgOverhealPerMatch: number;
  avgArmorAbsorbedPerMatch: number;
  avgPassiveMitigatedPerMatch: number;
  avgDamageCancelledPerMatch: number;
  avgLethalSavesPerMatch: number;
  avgDodgesPerMatch: number;
  avgDodgesPerTurn: number;

  clashWinRate: number;
  avgClashesPerMatch: number;
  avgClashWinsPerMatch: number;
  avgClashDiff: number;
  avgClashAutoFailsPerMatch: number;
  avgClashPredictsPerMatch: number;
  avgClashRerollsPerMatch: number;
  avgNormalAttacksPerMatch: number;
  avgNormalAttacksPerTurn: number;
  normalHitRate: number;
  avgCounterAttacksPerMatch: number;
  avgExtraAttacksPerMatch: number;
  avgCritsPerMatch: number;
  avgFumblesPerMatch: number;

  avgSkillsCastPerMatch: number;
  skillsCastPerTurn: number;
  avgSkillsBlockedPerMatch: number;
  skillPerceivedByOpponentRate: number;
  avgSkillsPerceivedAsDefenderPerMatch: number;
  avgGrapplesInitiatedPerMatch: number;
  avgGrappleTurnsControlledPerMatch: number;
  grappleEscapeRate: number;
  grappleEscapeAttemptsTotal: number;
  avgGrappleAtkDrainedPerMatch: number;
  avgGrapplesBlockedPerMatch: number;
  avgStunsInflictedPerMatch: number;
  avgStunsTakenPerMatch: number;
  avgTurnsLostToStunPerMatch: number;
  avgLimbBreaksInflictedPerMatch: number;
  avgLimbBreaksTakenPerMatch: number;
  avgSevereInjuriesTakenPerMatch: number;

  winReasons: Record<WinReasonCategory, number>;
  lossReasons: Record<WinReasonCategory, number>;
  perSkillStats: SkillTelemetryEntry[];
  /** 无法归属到具体技能 ID 的技能桶伤害总计与场均 */
  unattributedSkillDamageTotal: number;
  avgUnattributedSkillDamagePerMatch: number;
  /** 明确标记未纳入主动技能台账的被动/派生技 */
  untrackedSkills: UntrackedSkillNotice[];
  /** A3 形态开启率与回合末快照覆盖率 */
  formStats: FormTelemetryEntry[];
  /** A3 败局原因细分（致命自伤 / 期限判负 / 对手击倒 / 普通自伤） */
  defeatCauses: DefeatCauseSummary;
  bestMatchups: Array<{ opponentId: string; name: string; winRate: number }>;
  worstMatchups: Array<{ opponentId: string; name: string; winRate: number }>;
}

export interface MatchupMatrixResult {
  fighterIds: string[];
  matchesPerPair: number;
  baseSeed: string | number;
  totalBattles: number;
  tierList: FighterTierEntry[];
  cells: Record<string, Record<string, PairwiseCell>>;
  telemetry: Record<string, FighterTelemetryProfile>;
}

export interface MatchupMatrixRunner {
  totalPairs: number;
  getCompletedPairs: () => number;
  step: (pairBatchSize?: number) => boolean;
  finalize: () => MatchupMatrixResult;
}

function classifyTier(avgWinRate: number): TierRank {
  if (avgWinRate >= 72) return 'T0';
  if (avgWinRate >= 58) return 'T1';
  if (avgWinRate >= 45) return 'T2';
  if (avgWinRate >= 32) return 'T3';
  return 'T4';
}

function classifyWinReason(state: BattleState): WinReasonCategory {
  if (!state.winner || state.winner === 'draw') return 'draw';
  const reason = state.winReason ?? '';
  if (reason.includes('HP 归零')) return 'hp_zero';
  if (reason.includes('组技')) return 'grapple_finish';
  if (reason.includes('重伤')) return 'severe_injury';
  if (reason.includes('肢体破坏')) return 'limb_break';
  if (reason.includes('ATK')) return 'atk_burn';
  return 'other';
}

function createEmptyReasons(): Record<WinReasonCategory, number> {
  return {
    hp_zero: 0,
    grapple_finish: 0,
    severe_injury: 0,
    limb_break: 0,
    atk_burn: 0,
    draw: 0,
    other: 0,
  };
}

interface TelemetryAccumulator {
  def: FighterDefinition;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  totalTurns: number;
  winTurns: number;
  lossTurns: number;
  remainingHpOnWin: number;
  damageDealt: number;
  effectiveDamageDealt: number;
  overkillDamage: number;
  damageTaken: number;
  selfDamageTaken: number;
  hpHealed: number;
  overheal: number;
  damageBySource: { normal: number; skill: number; grapple: number; other: number };
  bleedDamageDealt: number;
  damageByLabel: Record<string, number>;
  damageBySkillId: Record<string, number>;
  sumMaxSingleHit: number;
  peakSingleHit: { amount: number; label: string } | null;
  armorAbsorbed: number;
  passiveMitigated: number;
  damageCancelled: number;
  lethalSaves: number;
  clashWins: number;
  clashTotal: number;
  clashDiffSum: number;
  clashDiffCount: number;
  clashAutoFails: number;
  clashPredicts: number;
  clashRerolls: number;
  normalAttacks: number;
  normalHits: number;
  counterAttacks: number;
  extraAttacks: number;
  dodges: number;
  crits: number;
  fumbles: number;
  skillsCast: number;
  skillsBlocked: number;
  skillPerceptionChecksAgainst: number;
  skillsPerceivedByOpponent: number;
  skillsPerceivedAsDefender: number;
  grapplesInitiated: number;
  grappleTurnsControlled: number;
  grappleEscapeAttempts: number;
  grappleEscapes: number;
  grappleAtkDrained: number;
  grapplesBlockedOrCountered: number;
  stunsInflicted: number;
  stunsTaken: number;
  turnsLostToStun: number;
  limbBreaksInflicted: number;
  limbBreaksTaken: number;
  severeInjuriesTaken: number;
  skillCasts: Record<string, number>;
  unattributedSkillDamage: number;
  skillLedgerAcc: Record<
    string,
    {
      matchesReady: number;
      firstReadyTurns: number[];
      blockedCount: number;
      executedCount: number;
      matchesExecuted: number;
      firstExecutedTurns: number[];
      lossesNeverExecuted: number;
      perceptionChecks: number;
      perceivedCount: number;
      perceptionBypassedCount: number;
      damageCancelledCount: number;
      positiveDamageExecutions: number;
      effectSuccessExecutions: number;
      damageDealt: number;
      effectiveDamageDealt: number;
    }
  >;
  formSnapshotsTotal: number;
  formLedgerAcc: Record<
    string,
    {
      formKey: string;
      label: string;
      matchesActivated: number;
      firstActiveTurns: number[];
      activeSnapshots: number;
    }
  >;
  defeatCauses: {
    opponentKo: number;
    fatalSelfDamage: number;
    deadlineExpired: number;
    draws: number;
    lossesWithOrdinarySelfDamage: number;
  };
  winReasons: Record<WinReasonCategory, number>;
  lossReasons: Record<WinReasonCategory, number>;
}

function createAccumulator(def: FighterDefinition): TelemetryAccumulator {
  return {
    def,
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    totalTurns: 0,
    winTurns: 0,
    lossTurns: 0,
    remainingHpOnWin: 0,
    damageDealt: 0,
    effectiveDamageDealt: 0,
    overkillDamage: 0,
    damageTaken: 0,
    selfDamageTaken: 0,
    hpHealed: 0,
    overheal: 0,
    damageBySource: { normal: 0, skill: 0, grapple: 0, other: 0 },
    bleedDamageDealt: 0,
    damageByLabel: {},
    damageBySkillId: {},
    sumMaxSingleHit: 0,
    peakSingleHit: null,
    armorAbsorbed: 0,
    passiveMitigated: 0,
    damageCancelled: 0,
    lethalSaves: 0,
    clashWins: 0,
    clashTotal: 0,
    clashDiffSum: 0,
    clashDiffCount: 0,
    clashAutoFails: 0,
    clashPredicts: 0,
    clashRerolls: 0,
    normalAttacks: 0,
    normalHits: 0,
    counterAttacks: 0,
    extraAttacks: 0,
    dodges: 0,
    crits: 0,
    fumbles: 0,
    skillsCast: 0,
    skillsBlocked: 0,
    skillPerceptionChecksAgainst: 0,
    skillsPerceivedByOpponent: 0,
    skillsPerceivedAsDefender: 0,
    grapplesInitiated: 0,
    grappleTurnsControlled: 0,
    grappleEscapeAttempts: 0,
    grappleEscapes: 0,
    grappleAtkDrained: 0,
    grapplesBlockedOrCountered: 0,
    stunsInflicted: 0,
    stunsTaken: 0,
    turnsLostToStun: 0,
    limbBreaksInflicted: 0,
    limbBreaksTaken: 0,
    severeInjuriesTaken: 0,
    skillCasts: {},
    unattributedSkillDamage: 0,
    skillLedgerAcc: {},
    formSnapshotsTotal: 0,
    formLedgerAcc: {},
    defeatCauses: {
      opponentKo: 0,
      fatalSelfDamage: 0,
      deadlineExpired: 0,
      draws: 0,
      lossesWithOrdinarySelfDamage: 0,
    },
    winReasons: createEmptyReasons(),
    lossReasons: createEmptyReasons(),
  };
}

function recordBattleForSide(acc: TelemetryAccumulator, state: BattleState, side: Side): void {
  const f = state.fighters[side];
  const s = f.stats;
  acc.matches += 1;
  acc.totalTurns += state.turn;

  const reasonCat = classifyWinReason(state);
  if (state.winner === 'draw' || !state.winner) {
    acc.draws += 1;
  } else if (state.winner === side) {
    acc.wins += 1;
    acc.winTurns += state.turn;
    acc.remainingHpOnWin += Math.max(0, f.hp);
    acc.winReasons[reasonCat] += 1;
  } else {
    acc.losses += 1;
    acc.lossTurns += state.turn;
    acc.lossReasons[reasonCat] += 1;
  }

  acc.damageDealt += s.totalDamageDealt;
  acc.effectiveDamageDealt += s.effectiveDamageDealt;
  acc.overkillDamage += s.overkillDamage;
  acc.damageTaken += s.totalDamageTaken;
  acc.selfDamageTaken += s.selfDamageTaken;
  acc.hpHealed += s.hpHealed;
  acc.overheal += s.overheal;
  acc.damageBySource.normal += s.damageBySource.normal;
  acc.damageBySource.skill += s.damageBySource.skill;
  acc.damageBySource.grapple += s.damageBySource.grapple;
  acc.damageBySource.other += s.damageBySource.other;
  acc.bleedDamageDealt += s.bleedDamageDealt;

  for (const [label, amt] of Object.entries(s.damageByLabel)) {
    acc.damageByLabel[label] = (acc.damageByLabel[label] ?? 0) + amt;
  }
  for (const [skId, amt] of Object.entries(s.damageBySkillId)) {
    acc.damageBySkillId[skId] = (acc.damageBySkillId[skId] ?? 0) + amt;
  }
  if (s.maxSingleHit) {
    acc.sumMaxSingleHit += s.maxSingleHit.amount;
    if (!acc.peakSingleHit || s.maxSingleHit.amount > acc.peakSingleHit.amount) {
      acc.peakSingleHit = { amount: s.maxSingleHit.amount, label: s.maxSingleHit.label };
    }
  }

  acc.armorAbsorbed += s.armorAbsorbed;
  acc.passiveMitigated += s.passiveMitigated;
  acc.damageCancelled += s.damageCancelled;
  acc.lethalSaves += s.lethalSaves;
  acc.clashWins += s.clashWins;
  acc.clashTotal += s.clashTotal;
  acc.clashDiffSum += s.clashDiffSum;
  acc.clashDiffCount += s.clashDiffCount;
  acc.clashAutoFails += s.clashAutoFails;
  acc.clashPredicts += s.clashPredicts;
  acc.clashRerolls += s.clashRerolls;
  acc.normalAttacks += s.normalAttacks;
  acc.normalHits += s.normalHits;
  acc.counterAttacks += s.counterAttacks;
  acc.extraAttacks += s.extraAttacks;
  acc.dodges += s.dodges;
  acc.crits += s.crits;
  acc.fumbles += s.fumbles;
  acc.skillsCast += s.skillsCast;
  acc.skillsBlocked += s.skillsBlocked;
  acc.skillPerceptionChecksAgainst += s.skillPerceptionChecksAgainst;
  acc.skillsPerceivedByOpponent += s.skillsPerceivedByOpponent;
  acc.skillsPerceivedAsDefender += s.skillsPerceivedAsDefender;
  acc.grapplesInitiated += s.grapplesInitiated;
  acc.grappleTurnsControlled += s.grappleTurnsControlled;
  acc.grappleEscapeAttempts += s.grappleEscapeAttempts;
  acc.grappleEscapes += s.grappleEscapes;
  acc.grappleAtkDrained += s.grappleAtkDrained;
  acc.grapplesBlockedOrCountered += s.grapplesBlockedOrCountered;
  acc.stunsInflicted += s.stunsInflicted;
  acc.stunsTaken += s.stunsTaken;
  acc.turnsLostToStun += s.turnsLostToStun;
  acc.limbBreaksInflicted += s.limbBreaksInflicted;
  acc.limbBreaksTaken += s.limbBreaksTaken;
  acc.severeInjuriesTaken += f.severeInjuryCount;

  for (const [skillId, cnt] of Object.entries(f.skillUseCounts)) {
    if (cnt > 0) {
      acc.skillCasts[skillId] = (acc.skillCasts[skillId] ?? 0) + cnt;
    }
  }

  // A3 扩展采集聚合
  acc.unattributedSkillDamage += s.unattributedSkillDamage ?? 0;
  const isLoss = Boolean(state.winner && state.winner !== 'draw' && state.winner !== side);
  if (state.winner === 'draw' || !state.winner) {
    acc.defeatCauses.draws += 1;
  } else if (isLoss) {
    if (s.defeatCause === 'fatal_self_damage') {
      acc.defeatCauses.fatalSelfDamage += 1;
    } else if (s.defeatCause === 'deadline_expired') {
      acc.defeatCauses.deadlineExpired += 1;
    } else {
      acc.defeatCauses.opponentKo += 1;
      if (s.selfDamageTaken > 0) {
        acc.defeatCauses.lossesWithOrdinarySelfDamage += 1;
      }
    }
  }

  const activeSkillIds = new Set(acc.def.skills.filter((sk) => !sk.passiveOnly).map((sk) => sk.id));
  for (const skId of Object.keys(s.skillLedger ?? {})) {
    activeSkillIds.add(skId);
  }
  for (const skId of activeSkillIds) {
    let skAcc = acc.skillLedgerAcc[skId];
    if (!skAcc) {
      skAcc = {
        matchesReady: 0,
        firstReadyTurns: [],
        blockedCount: 0,
        executedCount: 0,
        matchesExecuted: 0,
        firstExecutedTurns: [],
        lossesNeverExecuted: 0,
        perceptionChecks: 0,
        perceivedCount: 0,
        perceptionBypassedCount: 0,
        damageCancelledCount: 0,
        positiveDamageExecutions: 0,
        effectSuccessExecutions: 0,
        damageDealt: 0,
        effectiveDamageDealt: 0,
      };
      acc.skillLedgerAcc[skId] = skAcc;
    }
    const ledger = s.skillLedger?.[skId];
    if (ledger) {
      if (ledger.readyChecksPassed > 0) {
        skAcc.matchesReady += 1;
        if (ledger.firstReadyTurn !== null) {
          skAcc.firstReadyTurns.push(ledger.firstReadyTurn);
        }
      }
      skAcc.blockedCount += ledger.blockedCount;
      skAcc.executedCount += ledger.executedCount;
      if (ledger.executedCount > 0) {
        skAcc.matchesExecuted += 1;
        if (ledger.firstExecutedTurn !== null) {
          skAcc.firstExecutedTurns.push(ledger.firstExecutedTurn);
        }
      } else if (isLoss) {
        skAcc.lossesNeverExecuted += 1;
      }
      skAcc.perceptionChecks += ledger.perceptionChecks;
      skAcc.perceivedCount += ledger.perceivedCount;
      skAcc.perceptionBypassedCount += ledger.perceptionBypassedCount;
      skAcc.damageCancelledCount += ledger.damageCancelledCount;
      skAcc.positiveDamageExecutions += ledger.positiveDamageExecutions;
      skAcc.effectSuccessExecutions += ledger.effectSuccessExecutions;
      skAcc.damageDealt += ledger.damageDealt;
      skAcc.effectiveDamageDealt += ledger.effectiveDamageDealt;
    } else if (isLoss) {
      skAcc.lossesNeverExecuted += 1;
    }
  }

  acc.formSnapshotsTotal += s.formSnapshotsTotal ?? 0;
  for (const [formKey, fl] of Object.entries(s.formLedger ?? {})) {
    let fAcc = acc.formLedgerAcc[formKey];
    if (!fAcc) {
      fAcc = {
        formKey: fl.formKey,
        label: fl.label,
        matchesActivated: 0,
        firstActiveTurns: [],
        activeSnapshots: 0,
      };
      acc.formLedgerAcc[formKey] = fAcc;
    }
    if (fl.activeSnapshots > 0) {
      fAcc.matchesActivated += 1;
      if (fl.firstActiveTurn !== null) {
        fAcc.firstActiveTurns.push(fl.firstActiveTurn);
      }
      fAcc.activeSnapshots += fl.activeSnapshots;
    }
  }
}

const r2 = (n: number) => Number(n.toFixed(2));
const r1 = (n: number) => Number(n.toFixed(1));

function finalizeAccumulator(
  acc: TelemetryAccumulator,
  tier: TierRank,
  oppCells: PairwiseCell[],
  nameMap: Map<string, string>,
): FighterTelemetryProfile {
  const m = Math.max(1, acc.matches);
  const t = Math.max(1, acc.totalTurns);
  const dmgTotal = Math.max(1, acc.damageDealt);

  const safeRatePct = (num: number, den: number): number | null =>
    den > 0 ? r1((num / den) * 100) : null;

  const perSkillStats: SkillTelemetryEntry[] = acc.def.skills
    .filter((sk) => !sk.passiveOnly)
    .map((sk) => {
      const totalCasts = acc.skillCasts[sk.id] ?? 0;
      const skAcc = acc.skillLedgerAcc[sk.id];
      const exactSkillDmg = skAcc && skAcc.damageDealt > 0 ? skAcc.damageDealt : (acc.damageBySkillId[sk.id] ?? 0);
      const totalDamage = exactSkillDmg > 0 ? exactSkillDmg : (acc.damageByLabel[sk.name] ?? 0);
      const effectiveDamage = skAcc?.effectiveDamageDealt ?? 0;
      const executedCount = skAcc?.executedCount ?? 0;
      const matchesReady = skAcc?.matchesReady ?? 0;
      const matchesExecuted = skAcc?.matchesExecuted ?? 0;
      const perceptionChecks = skAcc?.perceptionChecks ?? 0;
      const perceivedCount = skAcc?.perceivedCount ?? 0;
      const positiveDamageExecutions = skAcc?.positiveDamageExecutions ?? 0;
      const effectSuccessExecutions = skAcc?.effectSuccessExecutions ?? 0;
      const isDamageSkill = sk.category === 'strike' || sk.category === 'throw';
      return {
        skillId: sk.id,
        name: sk.name,
        category: sk.category,
        ct: sk.ct,
        oncePerMatch: sk.oncePerMatch,
        totalCasts,
        avgCastsPerMatch: r2(totalCasts / m),
        castsPerTurn: r2(totalCasts / t),
        totalDamage,
        avgDamagePerCast: totalCasts > 0 ? r2(totalDamage / totalCasts) : 0,
        effectiveDamage,
        damageShareOfTotalPct: safeRatePct(totalDamage, acc.damageDealt),
        matchesReady,
        readyMatchRatePct: safeRatePct(matchesReady, acc.matches),
        firstReadyTurnStats: computeTurnDistribution(skAcc?.firstReadyTurns ?? []),
        blockedCount: skAcc?.blockedCount ?? 0,
        executedCount,
        matchesExecuted,
        executeGivenReadyRatePct: safeRatePct(matchesExecuted, matchesReady),
        firstExecutedTurnStats: computeTurnDistribution(skAcc?.firstExecutedTurns ?? []),
        lossesNeverExecuted: skAcc?.lossesNeverExecuted ?? 0,
        perceptionChecks,
        perceivedCount,
        perceivedRatePct: safeRatePct(perceivedCount, perceptionChecks),
        perceptionBypassedCount: skAcc?.perceptionBypassedCount ?? 0,
        damageCancelledCount: skAcc?.damageCancelledCount ?? 0,
        positiveDamageExecutions,
        positiveDamageRatePct: isDamageSkill
          ? safeRatePct(positiveDamageExecutions, executedCount)
          : null,
        effectSuccessExecutions,
        effectSuccessRatePct: safeRatePct(effectSuccessExecutions, executedCount),
      };
    });

  const untrackedSkills: UntrackedSkillNotice[] = acc.def.skills
    .filter((sk) => Boolean(sk.passiveOnly))
    .map((sk) => ({
      skillId: sk.id,
      name: sk.name,
      category: sk.category,
      reason: 'passive_only' as const,
    }));

  const formStats: FormTelemetryEntry[] = Object.values(acc.formLedgerAcc)
    .map((fAcc) => ({
      formKey: fAcc.formKey,
      label: fAcc.label,
      matchesActivated: fAcc.matchesActivated,
      activationRatePct: safeRatePct(fAcc.matchesActivated, acc.matches),
      firstActiveTurnStats: computeTurnDistribution(fAcc.firstActiveTurns),
      activeSnapshots: fAcc.activeSnapshots,
      totalSnapshots: acc.formSnapshotsTotal,
      coverageRatePct: safeRatePct(fAcc.activeSnapshots, acc.formSnapshotsTotal),
      snapshotPolicy: 'turn_end_snapshot' as const,
    }))
    .sort((a, b) => b.activeSnapshots - a.activeSnapshots);

  const defeatCauses: DefeatCauseSummary = {
    opponentKo: acc.defeatCauses.opponentKo,
    fatalSelfDamage: acc.defeatCauses.fatalSelfDamage,
    deadlineExpired: acc.defeatCauses.deadlineExpired,
    draws: acc.defeatCauses.draws,
    lossesWithOrdinarySelfDamage: acc.defeatCauses.lossesWithOrdinarySelfDamage,
    fatalSelfDamageLossRatePct: safeRatePct(acc.defeatCauses.fatalSelfDamage, acc.losses),
    deadlineLossRatePct: safeRatePct(acc.defeatCauses.deadlineExpired, acc.losses),
  };

  const sortedOpps = [...oppCells]
    .map((c) => ({
      opponentId: c.fighterBId,
      name: nameMap.get(c.fighterBId) ?? c.fighterBId,
      winRate: c.winRateA,
    }))
    .sort((a, b) => b.winRate - a.winRate);

  return {
    fighterId: acc.def.id,
    name: acc.def.name,
    title: acc.def.title,
    style: acc.def.style,
    tier,
    baseAtk: acc.def.baseAtk,
    maxHp: acc.def.maxHp,
    startingArmor: acc.def.startingArmor ?? 0,
    combatDieSides: acc.def.combatDieSides ?? 100,
    basePerception: acc.def.basePerception,
    baseGrapple: acc.def.baseGrapple,

    matches: acc.matches,
    wins: acc.wins,
    losses: acc.losses,
    draws: acc.draws,
    winRate: acc.matches > 0 ? r1((acc.wins / m) * 100) : 0,
    avgTurns: r2(acc.totalTurns / m),
    avgWinTurns: acc.wins > 0 ? r2(acc.winTurns / acc.wins) : 0,
    avgLossTurns: acc.losses > 0 ? r2(acc.lossTurns / acc.losses) : 0,
    avgRemainingHpOnWin: acc.wins > 0 ? r2(acc.remainingHpOnWin / acc.wins) : 0,

    avgDamageDealtPerMatch: r2(acc.damageDealt / m),
    avgEffectiveDamageDealtPerMatch: r2(acc.effectiveDamageDealt / m),
    avgOverkillDamagePerMatch: r2(acc.overkillDamage / m),
    avgDamageDealtPerTurn: r2(acc.damageDealt / t),
    avgDamageBySource: {
      normal: r2(acc.damageBySource.normal / m),
      skill: r2(acc.damageBySource.skill / m),
      grapple: r2(acc.damageBySource.grapple / m),
      other: r2(acc.damageBySource.other / m),
    },
    avgBleedDamagePerMatch: r2(acc.bleedDamageDealt / m),
    damageSharePct: {
      normal: acc.damageDealt > 0 ? r1((acc.damageBySource.normal / dmgTotal) * 100) : 0,
      skill: acc.damageDealt > 0 ? r1((acc.damageBySource.skill / dmgTotal) * 100) : 0,
      grapple: acc.damageDealt > 0 ? r1((acc.damageBySource.grapple / dmgTotal) * 100) : 0,
      other: acc.damageDealt > 0 ? r1((acc.damageBySource.other / dmgTotal) * 100) : 0,
    },
    avgMaxSingleHit: r2(acc.sumMaxSingleHit / m),
    peakSingleHit: acc.peakSingleHit,

    avgDamageTakenPerMatch: r2(acc.damageTaken / m),
    avgDamageTakenPerTurn: r2(acc.damageTaken / t),
    avgSelfDamagePerMatch: r2(acc.selfDamageTaken / m),
    avgHpHealedPerMatch: r2(acc.hpHealed / m),
    avgOverhealPerMatch: r2(acc.overheal / m),
    avgArmorAbsorbedPerMatch: r2(acc.armorAbsorbed / m),
    avgPassiveMitigatedPerMatch: r2(acc.passiveMitigated / m),
    avgDamageCancelledPerMatch: r2(acc.damageCancelled / m),
    avgLethalSavesPerMatch: r2(acc.lethalSaves / m),
    avgDodgesPerMatch: r2(acc.dodges / m),
    avgDodgesPerTurn: r2(acc.dodges / t),

    clashWinRate: acc.clashTotal > 0 ? r1((acc.clashWins / acc.clashTotal) * 100) : 0,
    avgClashesPerMatch: r2(acc.clashTotal / m),
    avgClashWinsPerMatch: r2(acc.clashWins / m),
    avgClashDiff: acc.clashDiffCount > 0 ? r1(acc.clashDiffSum / acc.clashDiffCount) : 0,
    avgClashAutoFailsPerMatch: r2(acc.clashAutoFails / m),
    avgClashPredictsPerMatch: r2(acc.clashPredicts / m),
    avgClashRerollsPerMatch: r2(acc.clashRerolls / m),
    avgNormalAttacksPerMatch: r2(acc.normalAttacks / m),
    avgNormalAttacksPerTurn: r2(acc.normalAttacks / t),
    normalHitRate: acc.normalAttacks > 0 ? r1((acc.normalHits / acc.normalAttacks) * 100) : 0,
    avgCounterAttacksPerMatch: r2(acc.counterAttacks / m),
    avgExtraAttacksPerMatch: r2(acc.extraAttacks / m),
    avgCritsPerMatch: r2(acc.crits / m),
    avgFumblesPerMatch: r2(acc.fumbles / m),

    avgSkillsCastPerMatch: r2(acc.skillsCast / m),
    skillsCastPerTurn: r2(acc.skillsCast / t),
    avgSkillsBlockedPerMatch: r2(acc.skillsBlocked / m),
    skillPerceivedByOpponentRate:
      acc.skillPerceptionChecksAgainst > 0
        ? r1((acc.skillsPerceivedByOpponent / acc.skillPerceptionChecksAgainst) * 100)
        : 0,
    avgSkillsPerceivedAsDefenderPerMatch: r2(acc.skillsPerceivedAsDefender / m),
    avgGrapplesInitiatedPerMatch: r2(acc.grapplesInitiated / m),
    avgGrappleTurnsControlledPerMatch: r2(acc.grappleTurnsControlled / m),
    grappleEscapeRate:
      acc.grappleEscapeAttempts > 0
        ? r1((acc.grappleEscapes / acc.grappleEscapeAttempts) * 100)
        : 0,
    grappleEscapeAttemptsTotal: acc.grappleEscapeAttempts,
    avgGrappleAtkDrainedPerMatch: r2(acc.grappleAtkDrained / m),
    avgGrapplesBlockedPerMatch: r2(acc.grapplesBlockedOrCountered / m),
    avgStunsInflictedPerMatch: r2(acc.stunsInflicted / m),
    avgStunsTakenPerMatch: r2(acc.stunsTaken / m),
    avgTurnsLostToStunPerMatch: r2(acc.turnsLostToStun / m),
    avgLimbBreaksInflictedPerMatch: r2(acc.limbBreaksInflicted / m),
    avgLimbBreaksTakenPerMatch: r2(acc.limbBreaksTaken / m),
    avgSevereInjuriesTakenPerMatch: r2(acc.severeInjuriesTaken / m),

    winReasons: { ...acc.winReasons },
    lossReasons: { ...acc.lossReasons },
    perSkillStats,
    unattributedSkillDamageTotal: acc.unattributedSkillDamage,
    avgUnattributedSkillDamagePerMatch: r2(acc.unattributedSkillDamage / m),
    untrackedSkills,
    formStats,
    defeatCauses,
    bestMatchups: sortedOpps.slice(0, 5),
    worstMatchups: [...sortedOpps].reverse().slice(0, 5),
  };
}

export function createMatchupMatrixRunner(
  fighters: readonly FighterDefinition[],
  matchesPerPair: number,
  baseSeed: string | number = 2026,
): MatchupMatrixRunner {
  const safeMatches = Math.max(1, Math.floor(matchesPerPair));
  const pairs: Array<[FighterDefinition, FighterDefinition]> = [];
  for (let i = 0; i < fighters.length; i++) {
    for (let j = i + 1; j < fighters.length; j++) {
      pairs.push([fighters[i], fighters[j]]);
    }
  }

  const cells: Record<string, Record<string, PairwiseCell>> = {};
  const accMap: Record<string, TelemetryAccumulator> = {};
  for (const f of fighters) {
    cells[f.id] = {};
    accMap[f.id] = createAccumulator(f);
  }

  let pairIdx = 0;

  const step = (pairBatchSize = 15): boolean => {
    const end = Math.min(pairs.length, pairIdx + Math.max(1, pairBatchSize));
    for (; pairIdx < end; pairIdx++) {
      const [fA, fB] = pairs[pairIdx];
      let winsA = 0;
      let winsB = 0;
      let draws = 0;
      let totalTurns = 0;

      for (let k = 0; k < safeMatches; k++) {
        const seed = `${baseSeed}-${fA.id}-${fB.id}-${k}`;
        const swap = k % 2 === 1;
        const result = swap
          ? new BattleEngine(fB, fA, seed).runFullBattle(60)
          : new BattleEngine(fA, fB, seed).runFullBattle(60);

        recordBattleForSide(accMap[fA.id], result, swap ? 'B' : 'A');
        recordBattleForSide(accMap[fB.id], result, swap ? 'A' : 'B');

        totalTurns += result.turn;
        if (result.winner === 'draw') {
          draws += 1;
        } else if (swap) {
          if (result.winner === 'A') winsB += 1;
          else winsA += 1;
        } else {
          if (result.winner === 'A') winsA += 1;
          else winsB += 1;
        }
      }

      const avgTurns = Number((totalTurns / safeMatches).toFixed(1));
      const winRateA = Number(((winsA / safeMatches) * 100).toFixed(1));
      const winRateB = Number(((winsB / safeMatches) * 100).toFixed(1));

      cells[fA.id][fB.id] = {
        fighterAId: fA.id,
        fighterBId: fB.id,
        winsA,
        winsB,
        draws,
        total: safeMatches,
        winRateA,
        avgTurns,
      };
      cells[fB.id][fA.id] = {
        fighterAId: fB.id,
        fighterBId: fA.id,
        winsA: winsB,
        winsB: winsA,
        draws,
        total: safeMatches,
        winRateA: winRateB,
        avgTurns,
      };
    }
    return pairIdx >= pairs.length;
  };

  const finalize = (): MatchupMatrixResult => {
    const nameMap = new Map(fighters.map((f) => [f.id, f.name]));
    const tierList: FighterTierEntry[] = fighters.map((f) => {
      const oppCells = Object.values(cells[f.id]);
      let sumRate = 0;
      let sumTurns = 0;
      let favorableCount = 0;
      let unfavorableCount = 0;
      let evenCount = 0;
      let bestMatchup: FighterTierEntry['bestMatchup'] = null;
      let worstMatchup: FighterTierEntry['worstMatchup'] = null;

      for (const c of oppCells) {
        sumRate += c.winRateA;
        sumTurns += c.avgTurns;
        if (c.winRateA >= 55) favorableCount += 1;
        else if (c.winRateA <= 45) unfavorableCount += 1;
        else evenCount += 1;

        const oppName = nameMap.get(c.fighterBId) ?? c.fighterBId;
        if (!bestMatchup || c.winRateA > bestMatchup.winRate) {
          bestMatchup = { opponentId: c.fighterBId, name: oppName, winRate: c.winRateA };
        }
        if (!worstMatchup || c.winRateA < worstMatchup.winRate) {
          worstMatchup = { opponentId: c.fighterBId, name: oppName, winRate: c.winRateA };
        }
      }

      const oppCount = Math.max(1, oppCells.length);
      const avgWinRate = oppCells.length > 0 ? Number((sumRate / oppCount).toFixed(1)) : 0;
      const avgTurns = oppCells.length > 0 ? Number((sumTurns / oppCount).toFixed(1)) : 0;

      return {
        fighterId: f.id,
        name: f.name,
        title: f.title,
        style: f.style,
        baseAtk: f.baseAtk,
        maxHp: f.maxHp,
        tier: classifyTier(avgWinRate),
        avgWinRate,
        favorableCount,
        unfavorableCount,
        evenCount,
        avgTurns,
        bestMatchup,
        worstMatchup,
      };
    });

    tierList.sort((a, b) => {
      if (b.avgWinRate !== a.avgWinRate) return b.avgWinRate - a.avgWinRate;
      if (b.favorableCount !== a.favorableCount) return b.favorableCount - a.favorableCount;
      return b.baseAtk - a.baseAtk;
    });

    const telemetry: Record<string, FighterTelemetryProfile> = {};
    for (const entry of tierList) {
      telemetry[entry.fighterId] = finalizeAccumulator(
        accMap[entry.fighterId],
        entry.tier,
        Object.values(cells[entry.fighterId]),
        nameMap,
      );
    }

    return {
      fighterIds: tierList.map((t) => t.fighterId),
      matchesPerPair: safeMatches,
      baseSeed,
      totalBattles: pairs.length * safeMatches,
      tierList,
      cells,
      telemetry,
    };
  };

  return {
    totalPairs: pairs.length,
    getCompletedPairs: () => pairIdx,
    step,
    finalize,
  };
}

export function computeMatchupMatrix(
  fighters: readonly FighterDefinition[],
  matchesPerPair: number,
  baseSeed: string | number = 2026,
): MatchupMatrixResult {
  const runner = createMatchupMatrixRunner(fighters, matchesPerPair, baseSeed);
  runner.step(runner.totalPairs + 1);
  return runner.finalize();
}

export interface SingleBattleSummary {
  /** 全局递增对局序号（从 0 开始，用于同分稳定排序） */
  globalIndex: number;
  opponentId: string;
  opponentName: string;
  /** 该对手下的局序 k（从 0 开始） */
  matchIndex: number;
  /** 目标角色所在侧（偶数局 A，奇数局 B） */
  targetSide: Side;
  fighterAId: string;
  fighterBId: string;
  seed: string;
  outcome: 'win' | 'loss' | 'draw';
  turns: number;
  targetFinalHp: number;
  opponentFinalHp: number;
  winReason?: string;
}

export interface SingleBattleCompleteEvent {
  summary: SingleBattleSummary;
  state: BattleState;
  target: FighterDefinition;
  opponent: FighterDefinition;
}

export interface SingleFighterTelemetryOptions {
  maxTurns?: number;
  recordMatchSummaries?: boolean;
  collectAnomalies?: boolean;
  maxAnomaliesPerCategory?: number;
  codeVersion?: string;
  onBattleComplete?: (event: SingleBattleCompleteEvent) => void;
}

export interface SingleFighterTelemetryResult {
  fighterId: string;
  matchesPerOpponent: number;
  totalBattles: number;
  maxTurns?: number;
  baseSeed: string | number;
  seedAlgorithm?: 'single_fighter_v1';
  swapPolicy?: 'even_A_odd_B';
  profile: FighterTelemetryProfile;
  wilson95?: WilsonInterval | null;
  sideA?: SideOutcomeStats;
  sideB?: SideOutcomeStats;
  sideDiffPp?: number | null;
  turnStats?: TurnDistributionStats;
  opponentBreakdown: Array<{
    opponentId: string;
    name: string;
    style: FighterStyle;
    wins: number;
    losses: number;
    draws: number;
    total: number;
    winRate: number;
    wilson95?: WilsonInterval | null;
    sideA?: SideOutcomeStats;
    sideB?: SideOutcomeStats;
    avgTurns: number;
    medianTurns?: number | null;
  }>;
  matchSummaries?: SingleBattleSummary[];
  anomalies?: MatchAnomalyIndex;
}

export interface SingleFighterTelemetryRunner {
  totalOpponents: number;
  getCompletedOpponents: () => number;
  step: (batchSize?: number) => boolean;
  finalize: () => SingleFighterTelemetryResult;
}

export function createSingleFighterTelemetryRunner(
  target: FighterDefinition,
  opponents: readonly FighterDefinition[],
  matchesPerOpponent: number,
  baseSeed: string | number = 2026,
  options?: SingleFighterTelemetryOptions,
): SingleFighterTelemetryRunner {
  const safeMatches = Math.max(1, Math.floor(matchesPerOpponent));
  const maxTurns = Math.max(1, Math.floor(options?.maxTurns ?? 60));
  const recordMatchSummaries = Boolean(options?.recordMatchSummaries);
  const collectAnomalies = options?.collectAnomalies ?? true;
  const anomalyCollector = collectAnomalies
    ? new MatchAnomalyCollector({
        maxPerCategory: options?.maxAnomaliesPerCategory ?? 5,
        maxTurns,
        codeVersion: options?.codeVersion ?? 'unknown',
      })
    : null;
  const onBattleComplete = options?.onBattleComplete;
  const oppList = opponents.filter((o) => o.id !== target.id);
  const acc = createAccumulator(target);
  const oppCells: PairwiseCell[] = [];
  const breakdown: SingleFighterTelemetryResult['opponentBreakdown'] = [];
  const nameMap = new Map<string, string>(oppList.map((o) => [o.id, o.name]));
  const allTurns: number[] = [];
  const matchSummaries: SingleBattleSummary[] | undefined = recordMatchSummaries ? [] : undefined;

  const totalSideA = { wins: 0, losses: 0, draws: 0, total: 0 };
  const totalSideB = { wins: 0, losses: 0, draws: 0, total: 0 };

  let oppIdx = 0;
  let globalIndex = 0;

  const step = (batchSize = 4): boolean => {
    const end = Math.min(oppList.length, oppIdx + Math.max(1, batchSize));
    for (; oppIdx < end; oppIdx++) {
      const opp = oppList[oppIdx];
      let wins = 0;
      let losses = 0;
      let draws = 0;
      let turns = 0;
      const oppTurns: number[] = [];
      const oppSideA = { wins: 0, losses: 0, draws: 0, total: 0 };
      const oppSideB = { wins: 0, losses: 0, draws: 0, total: 0 };

      for (let k = 0; k < safeMatches; k++) {
        const seed = `${baseSeed}-single-${target.id}-${opp.id}-${k}`;
        const swap = k % 2 === 1;
        const result = swap
          ? new BattleEngine(opp, target, seed).runFullBattle(maxTurns)
          : new BattleEngine(target, opp, seed).runFullBattle(maxTurns);

        const targetSide: Side = swap ? 'B' : 'A';
        const oppSide: Side = swap ? 'A' : 'B';
        recordBattleForSide(acc, result, targetSide);

        turns += result.turn;
        oppTurns.push(result.turn);
        allTurns.push(result.turn);

        const sideAcc = targetSide === 'A' ? oppSideA : oppSideB;
        const totalSideAcc = targetSide === 'A' ? totalSideA : totalSideB;
        sideAcc.total += 1;
        totalSideAcc.total += 1;

        let outcome: 'win' | 'loss' | 'draw';
        if (result.winner === 'draw' || !result.winner) {
          draws += 1;
          sideAcc.draws += 1;
          totalSideAcc.draws += 1;
          outcome = 'draw';
        } else if (result.winner === targetSide) {
          wins += 1;
          sideAcc.wins += 1;
          totalSideAcc.wins += 1;
          outcome = 'win';
        } else {
          losses += 1;
          sideAcc.losses += 1;
          totalSideAcc.losses += 1;
          outcome = 'loss';
        }

        if (matchSummaries || onBattleComplete || anomalyCollector) {
          const summary: SingleBattleSummary = {
            globalIndex,
            opponentId: opp.id,
            opponentName: opp.name,
            matchIndex: k,
            targetSide,
            fighterAId: swap ? opp.id : target.id,
            fighterBId: swap ? target.id : opp.id,
            seed,
            outcome,
            turns: result.turn,
            targetFinalHp: result.fighters[targetSide].hp,
            opponentFinalHp: result.fighters[oppSide].hp,
            winReason: result.winReason,
          };
          if (matchSummaries) {
            matchSummaries.push(summary);
          }
          if (anomalyCollector || onBattleComplete) {
            const ev: SingleBattleCompleteEvent = {
              summary,
              state: result,
              target,
              opponent: opp,
            };
            anomalyCollector?.observe(ev);
            onBattleComplete?.(ev);
          }
        }
        globalIndex += 1;
      }

      const winRate = r1((wins / safeMatches) * 100);
      const avgTurns = r1(turns / safeMatches);
      const oppTurnDist = computeTurnDistribution(oppTurns);
      oppCells.push({
        fighterAId: target.id,
        fighterBId: opp.id,
        winsA: wins,
        winsB: losses,
        draws,
        total: safeMatches,
        winRateA: winRate,
        avgTurns,
      });
      breakdown.push({
        opponentId: opp.id,
        name: opp.name,
        style: opp.style,
        wins,
        losses,
        draws,
        total: safeMatches,
        winRate,
        wilson95: computeWilsonInterval(wins, safeMatches),
        sideA: buildSideOutcomeStats(oppSideA),
        sideB: buildSideOutcomeStats(oppSideB),
        avgTurns,
        medianTurns: oppTurnDist.median,
      });
    }
    return oppIdx >= oppList.length;
  };

  const finalize = (): SingleFighterTelemetryResult => {
    const avgRate =
      oppCells.length > 0
        ? oppCells.reduce((s, c) => s + c.winRateA, 0) / oppCells.length
        : 0;
    const profile = finalizeAccumulator(acc, classifyTier(avgRate), oppCells, nameMap);
    const sortedBreakdown = [...breakdown].sort((a, b) => b.winRate - a.winRate);
    const sideAStats = buildSideOutcomeStats(totalSideA);
    const sideBStats = buildSideOutcomeStats(totalSideB);
    return {
      fighterId: target.id,
      matchesPerOpponent: safeMatches,
      totalBattles: oppList.length * safeMatches,
      maxTurns,
      baseSeed,
      seedAlgorithm: 'single_fighter_v1',
      swapPolicy: 'even_A_odd_B',
      profile,
      wilson95: computeWilsonInterval(acc.wins, acc.matches),
      sideA: sideAStats,
      sideB: sideBStats,
      sideDiffPp: computeWinRateDeltaPp(
        totalSideB.wins,
        totalSideB.total,
        totalSideA.wins,
        totalSideA.total,
        2,
      ),
      turnStats: computeTurnDistribution(allTurns),
      opponentBreakdown: sortedBreakdown,
      ...(matchSummaries ? { matchSummaries } : {}),
      ...(anomalyCollector ? { anomalies: anomalyCollector.finalize() } : {}),
    };
  };

  return {
    totalOpponents: oppList.length,
    getCompletedOpponents: () => oppIdx,
    step,
    finalize,
  };
}

export function computeSingleFighterTelemetry(
  target: FighterDefinition,
  opponents: readonly FighterDefinition[],
  matchesPerOpponent: number,
  baseSeed: string | number = 2026,
  options?: SingleFighterTelemetryOptions,
): SingleFighterTelemetryResult {
  const runner = createSingleFighterTelemetryRunner(
    target,
    opponents,
    matchesPerOpponent,
    baseSeed,
    options,
  );
  runner.step(runner.totalOpponents + 1);
  return runner.finalize();
}

export interface MultiTournamentOptions {
  poolIds: readonly string[];
  bracketSize: TournamentSize;
  runs: number;
  baseSeed: string | number;
  fighterMap: Record<string, FighterDefinition>;
  battleDamage?: boolean;
}

export interface FighterTournamentStats {
  fighterId: string;
  name: string;
  title?: string;
  style: FighterStyle;
  appearances: number;
  championships: number;
  finalsCount: number;
  semifinalsCount: number;
  round1ExitCount: number;
  totalWins: number;
  totalMatches: number;
  championRate: number;
  finalsRate: number;
  semifinalsRate: number;
  round1ExitRate: number;
  matchWinRate: number;
  avgWinsPerEntry: number;
}

export interface MultiTournamentResult {
  bracketSize: TournamentSize;
  runs: number;
  totalMatches: number;
  poolSize: number;
  baseSeed: string | number;
  battleDamage: boolean;
  entries: FighterTournamentStats[];
}

export interface MultiTournamentRunner {
  totalRuns: number;
  getCompletedRuns: () => number;
  step: (batchSize?: number) => boolean;
  finalize: () => MultiTournamentResult;
}

export function createMultiTournamentRunner(
  options: MultiTournamentOptions,
): MultiTournamentRunner {
  const { poolIds, bracketSize, runs, baseSeed, fighterMap, battleDamage = false } = options;
  if (poolIds.length < bracketSize) {
    throw new Error(`选手池人数（${poolIds.length}）不足 ${bracketSize} 人淘汰赛要求`);
  }

  const safeRuns = Math.max(1, Math.floor(runs));
  const accMap = new Map<
    string,
    {
      appearances: number;
      championships: number;
      finalsCount: number;
      semifinalsCount: number;
      round1ExitCount: number;
      totalWins: number;
      totalMatches: number;
    }
  >();

  for (const id of poolIds) {
    accMap.set(id, {
      appearances: 0,
      championships: 0,
      finalsCount: 0,
      semifinalsCount: 0,
      round1ExitCount: 0,
      totalWins: 0,
      totalMatches: 0,
    });
  }

  const canonicalPoolIds = canonicalizeFighterIdsForShuffle(poolIds);
  let runIdx = 0;
  let totalMatches = 0;

  const step = (batchSize = 5): boolean => {
    const end = Math.min(safeRuns, runIdx + Math.max(1, batchSize));
    for (; runIdx < end; runIdx++) {
      const entrants =
        canonicalPoolIds.length > bracketSize
          ? shuffleWithSeed(canonicalPoolIds, `${baseSeed}-pool-${runIdx}`).slice(0, bracketSize)
          : [...canonicalPoolIds];

      for (const id of entrants) {
        const acc = accMap.get(id);
        if (acc) acc.appearances += 1;
      }

      const initial = createTournamentBracket(entrants, bracketSize, `${baseSeed}-run-${runIdx}`, {
        shuffle: true,
        battleDamage,
      });
      const done = simulateTournamentAll(initial, fighterMap);
      const totalRounds = done.rounds.length;

      for (let rIdx = 0; rIdx < totalRounds; rIdx++) {
        for (const m of done.rounds[rIdx]) {
          if (!m.fighterAId || !m.fighterBId || !m.winnerId || !m.loserId) continue;
          totalMatches += 1;

          const accA = accMap.get(m.fighterAId);
          const accB = accMap.get(m.fighterBId);
          if (accA) accA.totalMatches += 1;
          if (accB) accB.totalMatches += 1;

          const accWin = accMap.get(m.winnerId);
          const accLose = accMap.get(m.loserId);
          if (accWin) accWin.totalWins += 1;

          if (rIdx === 0 && accLose) {
            accLose.round1ExitCount += 1;
          }
          if (totalRounds >= 2 && rIdx === totalRounds - 2) {
            if (accA) accA.semifinalsCount += 1;
            if (accB) accB.semifinalsCount += 1;
          }
          if (rIdx === totalRounds - 1) {
            if (accA) accA.finalsCount += 1;
            if (accB) accB.finalsCount += 1;
            if (accWin) accWin.championships += 1;
          }
        }
      }
    }
    return runIdx >= safeRuns;
  };

  const finalize = (): MultiTournamentResult => {
    const entries: FighterTournamentStats[] = [];
    for (const id of poolIds) {
      const def = fighterMap[id];
      const acc = accMap.get(id)!;
      if (!def) continue;
      const appDenom = Math.max(1, acc.appearances);
      const matchDenom = Math.max(1, acc.totalMatches);
      entries.push({
        fighterId: id,
        name: def.name,
        title: def.title,
        style: def.style,
        appearances: acc.appearances,
        championships: acc.championships,
        finalsCount: acc.finalsCount,
        semifinalsCount: acc.semifinalsCount,
        round1ExitCount: acc.round1ExitCount,
        totalWins: acc.totalWins,
        totalMatches: acc.totalMatches,
        championRate: acc.appearances > 0 ? Number(((acc.championships / appDenom) * 100).toFixed(1)) : 0,
        finalsRate: acc.appearances > 0 ? Number(((acc.finalsCount / appDenom) * 100).toFixed(1)) : 0,
        semifinalsRate: acc.appearances > 0 ? Number(((acc.semifinalsCount / appDenom) * 100).toFixed(1)) : 0,
        round1ExitRate: acc.appearances > 0 ? Number(((acc.round1ExitCount / appDenom) * 100).toFixed(1)) : 0,
        matchWinRate: acc.totalMatches > 0 ? Number(((acc.totalWins / matchDenom) * 100).toFixed(1)) : 0,
        avgWinsPerEntry: acc.appearances > 0 ? Number((acc.totalWins / appDenom).toFixed(2)) : 0,
      });
    }

    entries.sort((a, b) => {
      if (b.championRate !== a.championRate) return b.championRate - a.championRate;
      if (b.finalsRate !== a.finalsRate) return b.finalsRate - a.finalsRate;
      if (b.semifinalsRate !== a.semifinalsRate) return b.semifinalsRate - a.semifinalsRate;
      return b.matchWinRate - a.matchWinRate;
    });

    return {
      bracketSize,
      runs: safeRuns,
      totalMatches,
      poolSize: poolIds.length,
      baseSeed,
      battleDamage: Boolean(battleDamage),
      entries,
    };
  };

  return {
    totalRuns: safeRuns,
    getCompletedRuns: () => runIdx,
    step,
    finalize,
  };
}

export function simulateManyTournaments(
  options: MultiTournamentOptions,
): MultiTournamentResult {
  const runner = createMultiTournamentRunner(options);
  runner.step(runner.totalRuns + 1);
  return runner.finalize();
}
