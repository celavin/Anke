import {
  createMatchupMatrixRunner,
  createMultiTournamentRunner,
  createSingleFighterTelemetryRunner,
} from './analytics';
import { BattleEngine } from './combatEngine';
import type { BatchSimulationResult } from './combatEngine';
import type {
  SimProgressInfo,
  SimTaskPayload,
  SimTaskResult,
} from './simWorkerProtocol';
import type { FighterDefinition } from './types';

export interface StepableSimTask {
  readonly mode: SimTaskPayload['mode'];
  readonly defaultBatchSize: number;
  getProgress: () => SimProgressInfo;
  step: (batchSize?: number) => boolean;
  finalize: () => SimTaskResult;
}

function createFreeBatchTask(
  fighterA: FighterDefinition,
  fighterB: FighterDefinition,
  count: number,
  baseSeed: string | number,
): StepableSimTask {
  const total = Math.max(0, Math.floor(count));
  let done = 0;
  let winsA = 0;
  let winsB = 0;
  let draws = 0;
  let totalTurns = 0;

  return {
    mode: 'free_batch',
    defaultBatchSize: 20,
    getProgress: () => ({ done, total, unit: 'match' }),
    step: (batchSize = 20) => {
      const limit = Math.min(total, done + Math.max(1, batchSize));
      while (done < limit) {
        const seed = typeof baseSeed === 'number' ? baseSeed + done : `${baseSeed}-${done}`;
        const result = new BattleEngine(fighterA, fighterB, seed).runFullBattle(60);
        totalTurns += result.turn;
        if (result.winner === 'A') winsA++;
        else if (result.winner === 'B') winsB++;
        else draws++;
        done++;
      }
      return done >= total;
    },
    finalize: (): BatchSimulationResult => ({
      total,
      winsA,
      winsB,
      draws,
      avgTurns: Number((totalTurns / Math.max(1, total)).toFixed(2)),
      winRateA: Number(((winsA / Math.max(1, total)) * 100).toFixed(1)),
      winRateB: Number(((winsB / Math.max(1, total)) * 100).toFixed(1)),
    }),
  };
}

export function createStepableSimTask(
  payload: SimTaskPayload,
  fighterMap: Record<string, FighterDefinition>,
): StepableSimTask {
  if (payload.mode === 'single') {
    const target = fighterMap[payload.targetId];
    if (!target) {
      throw new Error(`未知目标角色 ID: ${payload.targetId}`);
    }
    const opponents = payload.opponentIds
      .map((id) => fighterMap[id])
      .filter((f): f is FighterDefinition => Boolean(f));
    const runner = createSingleFighterTelemetryRunner(
      target,
      opponents,
      payload.matchesPerOpponent,
      payload.baseSeed,
      payload.maxTurns !== undefined ? { maxTurns: payload.maxTurns } : undefined,
    );
    const defaultBatch = payload.matchesPerOpponent >= 100 ? 1 : 2;
    return {
      mode: 'single',
      defaultBatchSize: defaultBatch,
      getProgress: () => ({
        done: runner.getCompletedOpponents(),
        total: runner.totalOpponents,
        unit: 'opponent',
      }),
      step: (batchSize = defaultBatch) => runner.step(batchSize),
      finalize: () => runner.finalize(),
    };
  }

  if (payload.mode === 'matrix') {
    const fighters = payload.fighterIds
      .map((id) => fighterMap[id])
      .filter((f): f is FighterDefinition => Boolean(f));
    if (fighters.length < 2) {
      throw new Error('胜率矩阵至少需要 2 名有效角色');
    }
    const runner = createMatchupMatrixRunner(fighters, payload.matchesPerPair, payload.baseSeed);
    const defaultBatch = payload.matchesPerPair >= 20 ? 3 : 6;
    return {
      mode: 'matrix',
      defaultBatchSize: defaultBatch,
      getProgress: () => ({
        done: runner.getCompletedPairs(),
        total: runner.totalPairs,
        unit: 'pair',
      }),
      step: (batchSize = defaultBatch) => runner.step(batchSize),
      finalize: () => runner.finalize(),
    };
  }

  if (payload.mode === 'tourney') {
    const runner = createMultiTournamentRunner({
      poolIds: payload.poolIds,
      bracketSize: payload.bracketSize,
      runs: payload.runs,
      baseSeed: payload.baseSeed,
      fighterMap,
      battleDamage: payload.battleDamage,
    });
    return {
      mode: 'tourney',
      defaultBatchSize: 5,
      getProgress: () => ({
        done: runner.getCompletedRuns(),
        total: runner.totalRuns,
        unit: 'tournament',
      }),
      step: (batchSize = 5) => runner.step(batchSize),
      finalize: () => runner.finalize(),
    };
  }

  const fighterA = fighterMap[payload.fighterAId];
  const fighterB = fighterMap[payload.fighterBId];
  if (!fighterA || !fighterB) {
    throw new Error(`自由对决批量模拟角色无效: ${payload.fighterAId} vs ${payload.fighterBId}`);
  }
  return createFreeBatchTask(fighterA, fighterB, payload.count, payload.baseSeed);
}
