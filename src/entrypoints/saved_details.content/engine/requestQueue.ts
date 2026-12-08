/**
 * One request queue for a whole fetch run:
 * - concurrency limit (AIMD: halves on overload, +1 after a streak of successes, never above the setting),
 * - token bucket rate limit (max N starts per second),
 * - global pause when the server says it is overloaded (429 / 5xx),
 * - priority: lower number first (= SA list order), FIFO within the same priority,
 * - cancel: queued tasks reject with CancelledError, in-flight tasks get their signal aborted.
 */

export class CancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'CancelledError';
  }
}

export type QueueOptions = {
  concurrency: number;
  ratePerSecond: number;
  /** Successes in a row before concurrency grows back by one. */
  recoverAfter?: number;
  basePauseMs?: number;
  maxPauseMs?: number;
  now?: () => number;
};

type Task = {
  priority: number;
  seq: number;
  run: (signal: AbortSignal) => Promise<unknown>;
  resolve: (value: any) => void;
  reject: (error: unknown) => void;
};

export type QueueStats = {
  queued: number;
  active: number;
  concurrency: number;
  paused: boolean;
};

export class RequestQueue {
  private readonly maxConcurrency: number;
  private readonly rate: number;
  private readonly recoverAfter: number;
  private readonly basePauseMs: number;
  private readonly maxPauseMs: number;
  private readonly now: () => number;

  private concurrency: number;
  private tokens: number;
  private lastRefill: number;
  private pausedUntil = 0;
  private pauseMs: number;
  private successStreak = 0;
  private seq = 0;
  private active = 0;
  private readonly tasks: Task[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly controller = new AbortController();

  constructor(options: QueueOptions) {
    this.maxConcurrency = Math.max(1, Math.floor(options.concurrency));
    this.rate = Math.max(0.1, options.ratePerSecond);
    this.recoverAfter = options.recoverAfter ?? 10;
    this.basePauseMs = options.basePauseMs ?? 1000;
    this.maxPauseMs = options.maxPauseMs ?? 8000;
    this.now = options.now ?? (() => Date.now());
    this.concurrency = this.maxConcurrency;
    this.tokens = Math.max(1, this.rate);
    this.lastRefill = this.now();
    this.pauseMs = this.basePauseMs;
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get cancelled(): boolean {
    return this.controller.signal.aborted;
  }

  get stats(): QueueStats {
    return {
      queued: this.tasks.length,
      active: this.active,
      concurrency: this.concurrency,
      paused: this.now() < this.pausedUntil,
    };
  }

  run<T>(priority: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.cancelled) return Promise.reject(new CancelledError());

    return new Promise<T>((resolve, reject) => {
      const task: Task = { priority, seq: this.seq++, run, resolve, reject };
      // sorted insert: lower priority first, FIFO for equal priority (tasks are at most a few thousand)
      let at = this.tasks.length;
      while (at > 0 && this.tasks[at - 1].priority > priority) at--;
      this.tasks.splice(at, 0, task);
      this.pump();
    });
  }

  /** The server answered 429 / 5xx: pause everything, then go on with lower concurrency. */
  reportOverload(): void {
    this.successStreak = 0;
    const now = this.now();
    // in-flight requests of the same burst report too: count one overload per pause window
    if (now < this.pausedUntil) return;

    const pause = this.pauseMs;
    this.concurrency = Math.max(1, Math.floor(this.concurrency / 2));
    this.pausedUntil = now + pause;
    this.pauseMs = Math.min(this.maxPauseMs, pause * 2);
    this.schedule(pause);
  }

  reportSuccess(): void {
    this.successStreak++;
    if (this.successStreak < this.recoverAfter) return;
    this.successStreak = 0;
    this.pauseMs = this.basePauseMs;
    if (this.concurrency < this.maxConcurrency) {
      this.concurrency++;
      this.pump();
    }
  }

  cancel(): void {
    if (this.cancelled) return;
    this.controller.abort();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const pending = this.tasks.splice(0);
    for (const task of pending) task.reject(new CancelledError());
  }

  private refill(): void {
    const now = this.now();
    const capacity = Math.max(1, this.rate);
    this.tokens = Math.min(capacity, this.tokens + ((now - this.lastRefill) / 1000) * this.rate);
    this.lastRefill = now;
  }

  private schedule(delayMs: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.pump();
      },
      Math.max(0, Math.ceil(delayMs)),
    );
  }

  private pump(): void {
    if (this.cancelled) return;

    while (this.tasks.length > 0 && this.active < this.concurrency) {
      const now = this.now();
      if (now < this.pausedUntil) {
        this.schedule(this.pausedUntil - now);
        return;
      }

      this.refill();
      if (this.tokens < 1) {
        this.schedule(((1 - this.tokens) / this.rate) * 1000);
        return;
      }

      this.tokens -= 1;
      const task = this.tasks.shift()!;
      this.active++;

      task
        .run(this.controller.signal)
        .then(task.resolve, task.reject)
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }
}
