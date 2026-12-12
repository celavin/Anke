import { FIGHTER_MAP } from '../fighters';
import { createStepableSimTask } from './simTaskExecutor';
import type { StepableSimTask } from './simTaskExecutor';
import type {
  SimProgressInfo,
  SimTaskPayload,
  SimTaskResultMap,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from './simWorkerProtocol';

export type SchedulerStatus = 'idle' | 'running' | 'paused';

export interface SimTaskCallbacks<M extends SimTaskPayload['mode']> {
  onProgress?: (progress: SimProgressInfo) => void;
  onPaused?: (progress: SimProgressInfo) => void;
  onCancelled?: (progress: SimProgressInfo) => void;
  onComplete: (result: SimTaskResultMap[M]) => void;
  onError?: (message: string) => void;
}

export interface SimulationSchedulerOptions {
  /** 是否允许使用 Web Worker（默认 true，环境不支持时自动降级为主线程分批） */
  useWorker?: boolean;
  /** 可注入自定义 Worker 工厂（便于单元测试） */
  workerFactory?: () => Worker;
}

interface FallbackJob {
  taskId: string;
  task: StepableSimTask;
  batchSize: number;
  paused: boolean;
  cancelled: boolean;
  timerId: ReturnType<typeof setTimeout> | null;
}

let globalTaskSeq = 0;

function defaultCreateWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

export class SimulationScheduler {
  private readonly useWorker: boolean;
  private readonly workerFactory: () => Worker | null;
  private worker: Worker | null = null;
  private fallbackJob: FallbackJob | null = null;
  private currentTaskId: string | null = null;
  private status: SchedulerStatus = 'idle';
  private callbacks: SimTaskCallbacks<SimTaskPayload['mode']> | null = null;
  private disposed = false;

  constructor(options: SimulationSchedulerOptions = {}) {
    this.useWorker = options.useWorker ?? true;
    this.workerFactory = options.workerFactory ?? defaultCreateWorker;
  }

  getStatus(): SchedulerStatus {
    return this.status;
  }

  getCurrentTaskId(): string | null {
    return this.currentTaskId;
  }

  isUsingWorker(): boolean {
    return this.worker !== null;
  }

  private ensureWorker(): Worker | null {
    if (!this.useWorker || this.disposed) return null;
    if (this.worker) return this.worker;
    const w = this.workerFactory();
    if (!w) return null;
    w.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      this.handleOutbound(event.data);
    };
    w.onerror = (event: ErrorEvent) => {
      const taskId = this.currentTaskId;
      if (!taskId) return;
      this.handleOutbound({
        type: 'error',
        taskId,
        message: event.message || '后台模拟 Worker 执行异常',
      });
    };
    this.worker = w;
    return w;
  }

  private handleOutbound(msg: WorkerOutboundMessage) {
    if (this.disposed || !msg || msg.taskId !== this.currentTaskId) {
      return;
    }
    const cbs = this.callbacks;
    if (!cbs) return;

    if (msg.type === 'progress') {
      cbs.onProgress?.(msg.progress);
      return;
    }
    if (msg.type === 'paused') {
      this.status = 'paused';
      cbs.onPaused?.(msg.progress);
      return;
    }
    if (msg.type === 'cancelled') {
      this.status = 'idle';
      this.currentTaskId = null;
      this.callbacks = null;
      cbs.onCancelled?.(msg.progress);
      return;
    }
    if (msg.type === 'complete') {
      this.status = 'idle';
      this.currentTaskId = null;
      this.callbacks = null;
      cbs.onComplete(msg.result as never);
      return;
    }
    if (msg.type === 'error') {
      this.status = 'idle';
      this.currentTaskId = null;
      this.callbacks = null;
      cbs.onError?.(msg.message);
    }
  }

  private clearFallbackJob() {
    if (this.fallbackJob) {
      this.fallbackJob.cancelled = true;
      if (this.fallbackJob.timerId !== null) {
        clearTimeout(this.fallbackJob.timerId);
        this.fallbackJob.timerId = null;
      }
      this.fallbackJob = null;
    }
  }

  private scheduleFallbackChunk(job: FallbackJob) {
    if (this.disposed || this.fallbackJob !== job || job.paused || job.cancelled) return;
    job.timerId = setTimeout(() => {
      job.timerId = null;
      if (this.disposed || this.fallbackJob !== job || job.paused || job.cancelled) return;
      try {
        const done = job.task.step(job.batchSize);
        const progress = job.task.getProgress();
        this.handleOutbound({ type: 'progress', taskId: job.taskId, progress });
        if (done) {
          const result = job.task.finalize();
          if (this.fallbackJob === job && !job.cancelled) {
            this.fallbackJob = null;
            this.handleOutbound({
              type: 'complete',
              taskId: job.taskId,
              mode: job.task.mode,
              result,
            });
          }
        } else {
          this.scheduleFallbackChunk(job);
        }
      } catch (err) {
        if (this.fallbackJob === job) {
          this.fallbackJob = null;
        }
        this.handleOutbound({
          type: 'error',
          taskId: job.taskId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }, 0);
  }

  start<P extends SimTaskPayload>(
    payload: P,
    callbacks: SimTaskCallbacks<P['mode']>,
    options?: { batchSize?: number },
  ): string {
    if (this.disposed) {
      throw new Error('SimulationScheduler 已释放，无法启动新任务');
    }
    // Cancel previous task silently so old messages cannot overwrite new run
    this.cancelSilent();

    const taskId = `sim-${++globalTaskSeq}-${Date.now().toString(36)}`;
    this.currentTaskId = taskId;
    this.callbacks = callbacks as SimTaskCallbacks<SimTaskPayload['mode']>;
    this.status = 'running';

    const worker = this.ensureWorker();
    if (worker) {
      const msg: WorkerInboundMessage = {
        type: 'start',
        taskId,
        payload,
        batchSize: options?.batchSize,
      };
      worker.postMessage(msg);
      return taskId;
    }

    // Main-thread chunked fallback
    try {
      const task = createStepableSimTask(payload, FIGHTER_MAP);
      const job: FallbackJob = {
        taskId,
        task,
        batchSize: options?.batchSize ?? task.defaultBatchSize,
        paused: false,
        cancelled: false,
        timerId: null,
      };
      this.fallbackJob = job;
      this.handleOutbound({ type: 'progress', taskId, progress: task.getProgress() });
      this.scheduleFallbackChunk(job);
    } catch (err) {
      this.handleOutbound({
        type: 'error',
        taskId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return taskId;
  }

  pause(): void {
    if (this.status !== 'running' || !this.currentTaskId) return;
    if (this.worker) {
      this.status = 'paused';
      const msg: WorkerInboundMessage = { type: 'pause', taskId: this.currentTaskId };
      this.worker.postMessage(msg);
      return;
    }
    if (this.fallbackJob && !this.fallbackJob.paused) {
      this.fallbackJob.paused = true;
      if (this.fallbackJob.timerId !== null) {
        clearTimeout(this.fallbackJob.timerId);
        this.fallbackJob.timerId = null;
      }
      this.handleOutbound({
        type: 'paused',
        taskId: this.fallbackJob.taskId,
        progress: this.fallbackJob.task.getProgress(),
      });
    }
  }

  resume(): void {
    if (this.status !== 'paused' || !this.currentTaskId) return;
    this.status = 'running';
    if (this.worker) {
      const msg: WorkerInboundMessage = { type: 'resume', taskId: this.currentTaskId };
      this.worker.postMessage(msg);
      return;
    }
    if (this.fallbackJob && this.fallbackJob.paused && !this.fallbackJob.cancelled) {
      this.fallbackJob.paused = false;
      this.scheduleFallbackChunk(this.fallbackJob);
    }
  }

  cancel(): void {
    const taskId = this.currentTaskId;
    if (!taskId) return;
    if (this.worker) {
      const msg: WorkerInboundMessage = { type: 'cancel', taskId };
      this.worker.postMessage(msg);
      this.status = 'idle';
      this.currentTaskId = null;
      this.callbacks = null;
      return;
    }
    if (this.fallbackJob) {
      const progress = this.fallbackJob.task.getProgress();
      this.clearFallbackJob();
      this.handleOutbound({ type: 'cancelled', taskId, progress });
    }
  }

  private cancelSilent(): void {
    const prevTaskId = this.currentTaskId;
    this.currentTaskId = null;
    this.callbacks = null;
    this.status = 'idle';
    if (prevTaskId && this.worker) {
      const msg: WorkerInboundMessage = { type: 'cancel', taskId: prevTaskId };
      this.worker.postMessage(msg);
    }
    this.clearFallbackJob();
  }

  dispose(): void {
    this.disposed = true;
    this.cancelSilent();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
