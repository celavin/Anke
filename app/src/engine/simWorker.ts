/// <reference lib="webworker" />

import { FIGHTER_MAP } from '../fighters';
import { createStepableSimTask } from './simTaskExecutor';
import type { StepableSimTask } from './simTaskExecutor';
import type { WorkerInboundMessage, WorkerOutboundMessage } from './simWorkerProtocol';

interface ActiveWorkerJob {
  taskId: string;
  task: StepableSimTask;
  batchSize: number;
  paused: boolean;
  cancelled: boolean;
  timerId: ReturnType<typeof setTimeout> | null;
}

let activeJob: ActiveWorkerJob | null = null;

function post(msg: WorkerOutboundMessage) {
  self.postMessage(msg);
}

function clearTimer(job: ActiveWorkerJob | null) {
  if (job && job.timerId !== null) {
    clearTimeout(job.timerId);
    job.timerId = null;
  }
}

function scheduleNextChunk(job: ActiveWorkerJob) {
  if (activeJob !== job || job.paused || job.cancelled) return;
  job.timerId = setTimeout(() => {
    job.timerId = null;
    if (activeJob !== job || job.paused || job.cancelled) return;

    try {
      const done = job.task.step(job.batchSize);
      const progress = job.task.getProgress();
      post({ type: 'progress', taskId: job.taskId, progress });

      if (done) {
        const result = job.task.finalize();
        if (activeJob === job && !job.cancelled) {
          activeJob = null;
          post({
            type: 'complete',
            taskId: job.taskId,
            mode: job.task.mode,
            result,
          });
        }
      } else {
        scheduleNextChunk(job);
      }
    } catch (err) {
      if (activeJob === job) {
        activeJob = null;
      }
      post({
        type: 'error',
        taskId: job.taskId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, 0);
}

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'start') {
    if (activeJob) {
      activeJob.cancelled = true;
      clearTimer(activeJob);
      activeJob = null;
    }
    try {
      const task = createStepableSimTask(msg.payload, FIGHTER_MAP);
      const job: ActiveWorkerJob = {
        taskId: msg.taskId,
        task,
        batchSize: msg.batchSize ?? task.defaultBatchSize,
        paused: false,
        cancelled: false,
        timerId: null,
      };
      activeJob = job;
      post({ type: 'progress', taskId: job.taskId, progress: task.getProgress() });
      scheduleNextChunk(job);
    } catch (err) {
      post({
        type: 'error',
        taskId: msg.taskId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (!activeJob || activeJob.taskId !== msg.taskId) {
    return;
  }

  if (msg.type === 'pause') {
    if (!activeJob.paused) {
      activeJob.paused = true;
      clearTimer(activeJob);
      post({
        type: 'paused',
        taskId: activeJob.taskId,
        progress: activeJob.task.getProgress(),
      });
    }
    return;
  }

  if (msg.type === 'resume') {
    if (activeJob.paused && !activeJob.cancelled) {
      activeJob.paused = false;
      scheduleNextChunk(activeJob);
    }
    return;
  }

  if (msg.type === 'cancel') {
    const job = activeJob;
    job.cancelled = true;
    clearTimer(job);
    activeJob = null;
    post({
      type: 'cancelled',
      taskId: job.taskId,
      progress: job.task.getProgress(),
    });
  }
};
