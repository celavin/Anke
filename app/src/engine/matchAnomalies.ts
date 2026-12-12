/**
 * 典型战报与异常样本索引（任务 A4）
 *
 * 批量模拟期间仅保留有限容量的轻量化回放索引，不保存完整事件日志。
 * 回放时按索引参数重新运行 `BattleEngine`，并核对胜者、回合数与双方终局 HP。
 */

import { BattleEngine } from './combatEngine';
import type { BattleInitOptions } from './combatEngine';
import type { SingleBattleCompleteEvent } from './analytics';
import type { BattleState, FighterDefinition, Side } from './types';

export type AnomalyCategory =
  | 'fastest_win'
  | 'longest_match'
  | 'lowest_hp_win'
  | 'core_skill_unused_loss'
  | 'rare_skill_trigger'
  | 'fatal_self_damage_loss'
  | 'biggest_comeback';

export const ANOMALY_CATEGORY_LABELS: Record<AnomalyCategory, string> = {
  fastest_win: '最快胜利',
  longest_match: '最长对局',
  lowest_hp_win: '最低剩余血量胜利',
  core_skill_unused_loss: '核心技能未发动即败北',
  rare_skill_trigger: '罕见技能触发',
  fatal_self_damage_loss: '自伤致死',
  biggest_comeback: '最大逆转胜',
};

export interface AnomalyExpectedOutcome {
  winner: Side | 'draw';
  turns: number;
  finalHpA: number;
  finalHpB: number;
  winReason?: string;
}

export interface ReplayAnomalyEntry {
  category: AnomalyCategory;
  categoryLabel: string;
  /** 全局递增对局序号（同分时按升序稳定排序） */
  globalIndex: number;
  targetId: string;
  targetSide: Side;
  opponentId: string;
  opponentName: string;
  fighterAId: string;
  fighterBId: string;
  seed: string;
  initOptions?: BattleInitOptions;
  maxTurns: number;
  codeVersion: string;
  metricLabel: string;
  metricValue: number;
  detailNote?: string;
  expected: AnomalyExpectedOutcome;
}

export interface MatchAnomalyIndex {
  maxPerCategory: number;
  categories: Record<AnomalyCategory, ReplayAnomalyEntry[]>;
}

export interface AnomalyCollectorOptions {
  maxPerCategory?: number;
  maxTurns?: number;
  codeVersion?: string;
  coreSkillIds?: readonly string[];
}

export interface ReplayVerificationResult {
  matched: boolean;
  versionChanged: boolean;
  diffs: string[];
  entry: ReplayAnomalyEntry;
  replayedState: BattleState;
}

function insertBounded(
  list: ReplayAnomalyEntry[],
  entry: ReplayAnomalyEntry,
  limit: number,
  compare: (a: ReplayAnomalyEntry, b: ReplayAnomalyEntry) => number,
): void {
  list.push(entry);
  list.sort((a, b) => {
    const c = compare(a, b);
    return c !== 0 ? c : a.globalIndex - b.globalIndex;
  });
  if (list.length > limit) {
    list.length = limit;
  }
}

function computeMaxWinnerHpDeficitPct(state: BattleState, winnerSide: Side): number {
  const winMax = Math.max(1, state.fighters[winnerSide].maxHp);
  const loseSide: Side = winnerSide === 'A' ? 'B' : 'A';
  const loseMax = Math.max(1, state.fighters[loseSide].maxHp);

  let maxDeficit = 0;
  // T0
  const initWinPct = state.fighters[winnerSide].initialHp / winMax;
  const initLosePct = state.fighters[loseSide].initialHp / loseMax;
  maxDeficit = Math.max(maxDeficit, initLosePct - initWinPct);

  for (const snap of state.history) {
    const winHp = winnerSide === 'A' ? snap.hpA : snap.hpB;
    const loseHp = winnerSide === 'A' ? snap.hpB : snap.hpA;
    const deficit = loseHp / loseMax - winHp / winMax;
    if (deficit > maxDeficit) {
      maxDeficit = deficit;
    }
  }
  return Number((maxDeficit * 100).toFixed(1));
}

function inferCoreSkillIds(target: FighterDefinition): string[] {
  const active = target.skills.filter((s) => !s.passiveOnly);
  if (active.length === 0) return [];
  const tagged = active.filter((s) => s.oncePerMatch || (s.ct ?? 1) >= 4);
  if (tagged.length > 0) return tagged.map((s) => s.id);
  const sorted = [...active].sort((a, b) => (b.ct ?? 1) - (a.ct ?? 1) || (b.priority ?? 0) - (a.priority ?? 0));
  return [sorted[0].id];
}

export class MatchAnomalyCollector {
  private readonly maxPerCategory: number;
  private readonly maxTurns: number;
  private readonly codeVersion: string;
  private readonly explicitCoreSkillIds?: readonly string[];

  private readonly buckets: Record<AnomalyCategory, ReplayAnomalyEntry[]> = {
    fastest_win: [],
    longest_match: [],
    lowest_hp_win: [],
    core_skill_unused_loss: [],
    rare_skill_trigger: [],
    fatal_self_damage_loss: [],
    biggest_comeback: [],
  };

  /** 记录每个主动技能触发过的少量代表样本，finalize 时按全样本稀缺度挑出罕见技能触发 */
  private readonly skillTriggerCounts = new Map<string, number>();
  private readonly skillFirstSamples = new Map<string, ReplayAnomalyEntry[]>();
  private totalMatchesObserved = 0;

  constructor(options?: AnomalyCollectorOptions) {
    this.maxPerCategory = Math.max(1, options?.maxPerCategory ?? 5);
    this.maxTurns = options?.maxTurns ?? 60;
    this.codeVersion = options?.codeVersion ?? 'unknown';
    this.explicitCoreSkillIds = options?.coreSkillIds;
  }

  observe(event: SingleBattleCompleteEvent): void {
    this.totalMatchesObserved += 1;
    const { summary, state, target } = event;
    const targetSide = summary.targetSide;
    const fTarget = state.fighters[targetSide];
    const expected: AnomalyExpectedOutcome = {
      winner: state.winner ?? 'draw',
      turns: state.turn,
      finalHpA: state.fighters.A.hp,
      finalHpB: state.fighters.B.hp,
      winReason: state.winReason,
    };

    const makeBase = (
      category: AnomalyCategory,
      metricLabel: string,
      metricValue: number,
      detailNote?: string,
    ): ReplayAnomalyEntry => ({
      category,
      categoryLabel: ANOMALY_CATEGORY_LABELS[category],
      globalIndex: summary.globalIndex,
      targetId: target.id,
      targetSide,
      opponentId: summary.opponentId,
      opponentName: summary.opponentName,
      fighterAId: summary.fighterAId,
      fighterBId: summary.fighterBId,
      seed: summary.seed,
      maxTurns: this.maxTurns,
      codeVersion: this.codeVersion,
      metricLabel,
      metricValue,
      ...(detailNote ? { detailNote } : {}),
      expected,
    });

    // 1. 最长对局（不限胜负）
    insertBounded(
      this.buckets.longest_match,
      makeBase('longest_match', '对局回合', state.turn),
      this.maxPerCategory,
      (a, b) => b.metricValue - a.metricValue,
    );

    if (summary.outcome === 'win') {
      // 2. 最快胜利
      insertBounded(
        this.buckets.fastest_win,
        makeBase('fastest_win', '胜局回合', state.turn),
        this.maxPerCategory,
        (a, b) => a.metricValue - b.metricValue,
      );

      // 3. 最低剩余血量胜利
      insertBounded(
        this.buckets.lowest_hp_win,
        makeBase('lowest_hp_win', '胜者剩余HP', Math.max(0, fTarget.hp)),
        this.maxPerCategory,
        (a, b) => a.metricValue - b.metricValue,
      );

      // 4. 最大逆转胜（曾落后的最大双方 HP 比例差）
      const deficitPct = computeMaxWinnerHpDeficitPct(state, targetSide);
      if (deficitPct > 0) {
        insertBounded(
          this.buckets.biggest_comeback,
          makeBase('biggest_comeback', '最大落后HP比例差(%)', deficitPct),
          this.maxPerCategory,
          (a, b) => b.metricValue - a.metricValue,
        );
      }
    }

    if (summary.outcome === 'loss') {
      // 5. 自伤致死
      if (fTarget.stats.defeatCause === 'fatal_self_damage') {
        insertBounded(
          this.buckets.fatal_self_damage_loss,
          makeBase('fatal_self_damage_loss', '败局回合', state.turn, `累计自伤 ${fTarget.stats.selfDamageTaken}`),
          this.maxPerCategory,
          (a, b) => a.metricValue - b.metricValue,
        );
      }

      // 6. 核心技能未发动即败北
      const coreIds = this.explicitCoreSkillIds ?? inferCoreSkillIds(target);
      const unusedCore = coreIds.filter((id) => {
        const ledger = fTarget.stats.skillLedger[id];
        return !ledger || ledger.executedCount === 0;
      });
      if (coreIds.length > 0 && unusedCore.length === coreIds.length) {
        insertBounded(
          this.buckets.core_skill_unused_loss,
          makeBase(
            'core_skill_unused_loss',
            '未发动核心技败局回合',
            state.turn,
            `未发动: ${unusedCore.join(', ')}`,
          ),
          this.maxPerCategory,
          (a, b) => b.metricValue - a.metricValue,
        );
      }
    }

    // 7. 罕见技能触发候选统计（按每个主动技能仅存前 maxPerCategory 个样本，内存 O(skills * limit)）
    for (const sk of target.skills) {
      if (sk.passiveOnly) continue;
      const executed = fTarget.stats.skillLedger[sk.id]?.executedCount ?? 0;
      if (executed > 0) {
        this.skillTriggerCounts.set(sk.id, (this.skillTriggerCounts.get(sk.id) ?? 0) + 1);
        const list = this.skillFirstSamples.get(sk.id) ?? [];
        if (list.length < this.maxPerCategory) {
          list.push(
            makeBase(
              'rare_skill_trigger',
              '技能触发次数',
              executed,
              `技能: ${sk.name} (${sk.id})`,
            ),
          );
          this.skillFirstSamples.set(sk.id, list);
        }
      }
    }
  }

  finalize(): MatchAnomalyIndex {
    // 选出触发率最低（但 > 0）的主动技能样本填入 rare_skill_trigger
    const rareCandidates: Array<{ skillId: string; ratePct: number; samples: ReplayAnomalyEntry[] }> = [];
    const total = Math.max(1, this.totalMatchesObserved);
    for (const [skillId, count] of this.skillTriggerCounts.entries()) {
      const ratePct = Number(((count / total) * 100).toFixed(2));
      const samples = this.skillFirstSamples.get(skillId) ?? [];
      if (samples.length > 0) {
        rareCandidates.push({ skillId, ratePct, samples });
      }
    }
    rareCandidates.sort((a, b) => a.ratePct - b.ratePct || a.skillId.localeCompare(b.skillId));

    const rareBucket: ReplayAnomalyEntry[] = [];
    for (const cand of rareCandidates) {
      if (rareBucket.length >= this.maxPerCategory) break;
      for (const s of cand.samples) {
        if (rareBucket.length >= this.maxPerCategory) break;
        rareBucket.push({
          ...s,
          metricLabel: '该技能样本触发率(%)',
          metricValue: cand.ratePct,
        });
      }
    }

    return {
      maxPerCategory: this.maxPerCategory,
      categories: {
        fastest_win: [...this.buckets.fastest_win],
        longest_match: [...this.buckets.longest_match],
        lowest_hp_win: [...this.buckets.lowest_hp_win],
        core_skill_unused_loss: [...this.buckets.core_skill_unused_loss],
        rare_skill_trigger: rareBucket,
        fatal_self_damage_loss: [...this.buckets.fatal_self_damage_loss],
        biggest_comeback: [...this.buckets.biggest_comeback],
      },
    };
  }
}

export function replayAndVerifyAnomaly(
  entry: ReplayAnomalyEntry,
  fighterMap: Record<string, FighterDefinition>,
  currentCodeVersion?: string,
): ReplayVerificationResult {
  const fA = fighterMap[entry.fighterAId];
  const fB = fighterMap[entry.fighterBId];
  if (!fA) throw new Error(`回放失败：未知角色 A (${entry.fighterAId})`);
  if (!fB) throw new Error(`回放失败：未知角色 B (${entry.fighterBId})`);

  const replayedState = new BattleEngine(fA, fB, entry.seed, entry.initOptions).runFullBattle(
    entry.maxTurns,
  );
  const diffs: string[] = [];
  const actualWinner = replayedState.winner ?? 'draw';
  if (actualWinner !== entry.expected.winner) {
    diffs.push(`胜者不一致：预期 ${entry.expected.winner}，实际 ${actualWinner}`);
  }
  if (replayedState.turn !== entry.expected.turns) {
    diffs.push(`回合数不一致：预期 ${entry.expected.turns}T，实际 ${replayedState.turn}T`);
  }
  if (replayedState.fighters.A.hp !== entry.expected.finalHpA) {
    diffs.push(`A侧终局HP不一致：预期 ${entry.expected.finalHpA}，实际 ${replayedState.fighters.A.hp}`);
  }
  if (replayedState.fighters.B.hp !== entry.expected.finalHpB) {
    diffs.push(`B侧终局HP不一致：预期 ${entry.expected.finalHpB}，实际 ${replayedState.fighters.B.hp}`);
  }

  const versionChanged = Boolean(
    currentCodeVersion &&
      entry.codeVersion &&
      entry.codeVersion !== 'unknown' &&
      currentCodeVersion !== entry.codeVersion,
  );
  if (versionChanged) {
    diffs.push(`代码版本已变化：原记录 ${entry.codeVersion}，当前 ${currentCodeVersion}`);
  }

  return {
    matched: diffs.filter((d) => !d.startsWith('代码版本已变化')).length === 0,
    versionChanged,
    diffs,
    entry,
    replayedState,
  };
}
