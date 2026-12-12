import { describe, expect, it } from 'vitest';
import {
  CANONICAL_KAT_32_IDS,
  batchSimulate,
  computeMatchupMatrix,
  computeSingleFighterTelemetry,
  simulateManyTournaments,
} from '../engine';
import { SimulationScheduler } from '../engine/simScheduler';
import type { WorkerInboundMessage, WorkerOutboundMessage } from '../engine/simWorkerProtocol';
import { FIGHTER_MAP } from '../fighters';

function runWithScheduler(
  scheduler: SimulationScheduler,
  payload: Parameters<SimulationScheduler['start']>[0],
  options?: { batchSize?: number; pauseAfterFirstProgress?: boolean },
) {
  return new Promise<{
    result: unknown;
    progressEvents: Array<{ done: number; total: number; unit: string }>;
    pausedCount: number;
  }>((resolve, reject) => {
    const progressEvents: Array<{ done: number; total: number; unit: string }> = [];
    let pausedCount = 0;
    let didPause = false;

    scheduler.start(
      payload,
      {
        onProgress: (p) => {
          progressEvents.push(p);
          if (options?.pauseAfterFirstProgress && !didPause && p.done > 0 && p.done < p.total) {
            didPause = true;
            scheduler.pause();
          }
        },
        onPaused: () => {
          pausedCount++;
          setTimeout(() => scheduler.resume(), 5);
        },
        onComplete: (res) => resolve({ result: res, progressEvents, pausedCount }),
        onError: (msg) => reject(new Error(msg)),
      },
      { batchSize: options?.batchSize },
    );
  });
}

describe('E4 Background Simulation Scheduler & Protocol', () => {
  it('matches synchronous results identically across all 4 modes (single, matrix, tourney, free_batch)', async () => {
    const subsetIds = ['ohma', 'kanoh', 'kuroki', 'cosmo'];
    const subsetDefs = subsetIds.map((id) => FIGHTER_MAP[id]);
    const scheduler = new SimulationScheduler({ useWorker: false });

    try {
      // 1. Single
      const expectedSingle = computeSingleFighterTelemetry(
        FIGHTER_MAP.ohma,
        subsetDefs,
        4,
        'e4-single',
      );
      const singleRun = await runWithScheduler(
        scheduler,
        {
          mode: 'single',
          targetId: 'ohma',
          opponentIds: subsetIds,
          matchesPerOpponent: 4,
          baseSeed: 'e4-single',
        },
        { batchSize: 1 },
      );
      expect(singleRun.result).toEqual(expectedSingle);
      expect(singleRun.progressEvents.at(-1)).toEqual({ done: 3, total: 3, unit: 'opponent' });

      // 2. Matrix
      const expectedMatrix = computeMatchupMatrix(subsetDefs, 4, 'e4-matrix');
      const matrixRun = await runWithScheduler(
        scheduler,
        {
          mode: 'matrix',
          fighterIds: subsetIds,
          matchesPerPair: 4,
          baseSeed: 'e4-matrix',
        },
        { batchSize: 2 },
      );
      expect(matrixRun.result).toEqual(expectedMatrix);
      expect(matrixRun.progressEvents.at(-1)).toEqual({ done: 6, total: 6, unit: 'pair' });

      // 3. Multi-tournament
      const first8 = CANONICAL_KAT_32_IDS.slice(0, 8);
      const expectedTourney = simulateManyTournaments({
        poolIds: first8,
        fighterMap: FIGHTER_MAP,
        bracketSize: 8,
        runs: 6,
        baseSeed: 'e4-tourney',
        battleDamage: true,
      });
      const tourneyRun = await runWithScheduler(
        scheduler,
        {
          mode: 'tourney',
          poolIds: [...first8],
          bracketSize: 8,
          runs: 6,
          baseSeed: 'e4-tourney',
          battleDamage: true,
        },
        { batchSize: 2 },
      );
      expect(tourneyRun.result).toEqual(expectedTourney);
      expect(tourneyRun.progressEvents.at(-1)).toEqual({ done: 6, total: 6, unit: 'tournament' });

      // 4. Free-duel batch
      const expectedFree = batchSimulate(FIGHTER_MAP.ohma, FIGHTER_MAP.kuroki, 20, 1000);
      const freeRun = await runWithScheduler(
        scheduler,
        {
          mode: 'free_batch',
          fighterAId: 'ohma',
          fighterBId: 'kuroki',
          count: 20,
          baseSeed: 1000,
        },
        { batchSize: 5 },
      );
      expect(freeRun.result).toEqual(expectedFree);
      expect(freeRun.progressEvents.at(-1)).toEqual({ done: 20, total: 20, unit: 'match' });
    } finally {
      scheduler.dispose();
    }
  });

  it('produces identical results when paused and resumed mid-run', async () => {
    const scheduler = new SimulationScheduler({ useWorker: false });
    const subsetIds = ['ohma', 'kanoh', 'kuroki', 'cosmo', 'wakatsuki'];
    const expected = computeSingleFighterTelemetry(
      FIGHTER_MAP.ohma,
      subsetIds.map((id) => FIGHTER_MAP[id]),
      4,
      'e4-pause-seed',
    );

    try {
      const run = await runWithScheduler(
        scheduler,
        {
          mode: 'single',
          targetId: 'ohma',
          opponentIds: subsetIds,
          matchesPerOpponent: 4,
          baseSeed: 'e4-pause-seed',
        },
        { batchSize: 1, pauseAfterFirstProgress: true },
      );
      expect(run.pausedCount).toBe(1);
      expect(run.result).toEqual(expected);
    } finally {
      scheduler.dispose();
    }
  });

  it('ignores stale messages from superseded or cancelled tasks and recovers cleanly from errors', async () => {
    const receivedMessages: WorkerInboundMessage[] = [];
    const holder: { onmessage: ((ev: MessageEvent<WorkerOutboundMessage>) => void) | null } = {
      onmessage: null,
    };
    let terminated = false;

    const mockWorker = {
      postMessage: (msg: WorkerInboundMessage) => {
        receivedMessages.push(msg);
      },
      terminate: () => {
        terminated = true;
      },
      set onmessage(fn: ((ev: MessageEvent<WorkerOutboundMessage>) => void) | null) {
        holder.onmessage = fn;
      },
      get onmessage() {
        return holder.onmessage;
      },
      onerror: null,
    } as unknown as Worker;

    const scheduler = new SimulationScheduler({
      useWorker: true,
      workerFactory: () => mockWorker,
    });

    let result1: unknown = null;
    let result2: unknown = null;

    const taskId1 = scheduler.start(
      {
        mode: 'free_batch',
        fighterAId: 'ohma',
        fighterBId: 'kuroki',
        count: 10,
        baseSeed: 1,
      },
      {
        onComplete: (res) => {
          result1 = res;
        },
      },
    );

    const taskId2 = scheduler.start(
      {
        mode: 'free_batch',
        fighterAId: 'ohma',
        fighterBId: 'kanoh',
        count: 10,
        baseSeed: 2,
      },
      {
        onComplete: (res) => {
          result2 = res;
        },
      },
    );

    expect(receivedMessages.some((m) => m.type === 'cancel' && m.taskId === taskId1)).toBe(true);

    // Late message for taskId1 must be ignored
    const fakeResult = { total: 10, winsA: 10, winsB: 0, draws: 0, avgTurns: 5, winRateA: 100, winRateB: 0 };
    holder.onmessage?.({
      data: { type: 'complete', taskId: taskId1, mode: 'free_batch', result: fakeResult },
    } as MessageEvent<WorkerOutboundMessage>);
    expect(result1).toBeNull();
    expect(result2).toBeNull();

    // Valid message for taskId2 is delivered
    holder.onmessage?.({
      data: { type: 'complete', taskId: taskId2, mode: 'free_batch', result: fakeResult },
    } as MessageEvent<WorkerOutboundMessage>);
    expect(result2).toEqual(fakeResult);
    expect(scheduler.getStatus()).toBe('idle');

    // Error handling in fallback scheduler recovers to idle
    scheduler.dispose();
    expect(terminated).toBe(true);

    const errScheduler = new SimulationScheduler({ useWorker: false });
    let capturedErr = '';
    errScheduler.start(
      {
        mode: 'single',
        targetId: 'non_existent_fighter',
        opponentIds: ['ohma'],
        matchesPerOpponent: 2,
        baseSeed: 'err-seed',
      },
      {
        onComplete: () => {},
        onError: (msg) => {
          capturedErr = msg;
        },
      },
    );
    expect(capturedErr).toContain('non_existent_fighter');
    expect(errScheduler.getStatus()).toBe('idle');
    errScheduler.dispose();
  });
});
