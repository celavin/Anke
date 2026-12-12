import type {
  MatchupMatrixResult,
  MultiTournamentResult,
  SingleFighterTelemetryResult,
} from './analytics';
import type { BatchSimulationResult } from './combatEngine';
import type { TournamentSize } from './tournament';

export type SimTaskMode = 'single' | 'matrix' | 'tourney' | 'free_batch';
export type SimProgressUnit = 'opponent' | 'pair' | 'tournament' | 'match';

export interface SingleSimTaskPayload {
  mode: 'single';
  targetId: string;
  opponentIds: string[];
  matchesPerOpponent: number;
  baseSeed: string | number;
  maxTurns?: number;
}

export interface MatrixSimTaskPayload {
  mode: 'matrix';
  fighterIds: string[];
  matchesPerPair: number;
  baseSeed: string | number;
}

export interface TourneySimTaskPayload {
  mode: 'tourney';
  poolIds: string[];
  bracketSize: TournamentSize;
  runs: number;
  baseSeed: string | number;
  battleDamage: boolean;
}

export interface FreeBatchSimTaskPayload {
  mode: 'free_batch';
  fighterAId: string;
  fighterBId: string;
  count: number;
  baseSeed: string | number;
}

export type SimTaskPayload =
  | SingleSimTaskPayload
  | MatrixSimTaskPayload
  | TourneySimTaskPayload
  | FreeBatchSimTaskPayload;

export type SimTaskResultMap = {
  single: SingleFighterTelemetryResult;
  matrix: MatchupMatrixResult;
  tourney: MultiTournamentResult;
  free_batch: BatchSimulationResult;
};

export type SimTaskResult = SimTaskResultMap[SimTaskMode];

export interface SimProgressInfo {
  done: number;
  total: number;
  unit: SimProgressUnit;
}

export type WorkerInboundMessage =
  | { type: 'start'; taskId: string; payload: SimTaskPayload; batchSize?: number }
  | { type: 'pause'; taskId: string }
  | { type: 'resume'; taskId: string }
  | { type: 'cancel'; taskId: string };

export type WorkerOutboundMessage =
  | { type: 'progress'; taskId: string; progress: SimProgressInfo }
  | { type: 'paused'; taskId: string; progress: SimProgressInfo }
  | { type: 'cancelled'; taskId: string; progress: SimProgressInfo }
  | { type: 'complete'; taskId: string; mode: SimTaskMode; result: SimTaskResult }
  | { type: 'error'; taskId: string; message: string };
