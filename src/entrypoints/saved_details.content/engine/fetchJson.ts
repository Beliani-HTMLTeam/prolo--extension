import { CancelledError, type RequestQueue } from './requestQueue';

/**
 * One JSON request through the queue: timeout, retry with exponential backoff + jitter, typed result.
 * Never throws for request problems (they become `{ ok: false }`), except SessionExpiredError, which must
 * stop the whole run, and CancelledError.
 */

export type FailureReason = 'network' | 'timeout' | 'http' | 'invalid-json' | 'bad-shape';

export type Failure = {
  reason: FailureReason;
  status?: number;
  message: string;
  attempts: number;
};

export type Result<T> = { ok: true; value: T; attempts: number } | { ok: false; failure: Failure };

export class SessionExpiredError extends Error {
  constructor() {
    super('Prologistics session expired: log in to Prologistics again.');
    this.name = 'SessionExpiredError';
  }
}

/** Thrown by a `pick` function when the JSON is not what we expect. */
export class ShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShapeError';
  }
}

export type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

export type RetryInfo = { attempt: number; maxRetries: number; failure: Failure; delayMs: number };

export type FetchJsonOptions<T> = {
  queue: RequestQueue;
  priority: number;
  pick: (json: any) => T;
  fetchImpl?: FetchImpl;
  timeoutMs?: number;
  /** Retries after the first try. */
  maxRetries?: number;
  /** Backoff before retry n (1-based) = baseDelayMs * 2^(n-1), ± jitter. */
  baseDelayMs?: number;
  onRetry?: (info: RetryInfo) => void;
  random?: () => number;
};

type Attempt<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'fail'; failure: Omit<Failure, 'attempts'>; retryable: boolean; overload: boolean }
  | { kind: 'session' };

const looksLikeLoginPage = (text: string, url: string): boolean =>
  /type\s*=\s*["']?password/i.test(text) || /login/i.test(url);

export const describeFailure = (failure: Pick<Failure, 'reason' | 'status' | 'message'>): string => {
  switch (failure.reason) {
    case 'http':
      return `HTTP ${failure.status ?? '?'}`;
    case 'timeout':
      return 'timeout';
    case 'network':
      return 'network error';
    case 'invalid-json':
      return 'invalid JSON';
    case 'bad-shape':
      return failure.message;
  }
};

async function attemptOnce<T>(
  url: string,
  queueSignal: AbortSignal,
  fetchImpl: FetchImpl,
  timeoutMs: number,
  pick: (json: any) => T,
): Promise<Attempt<T>> {
  const controller = new AbortController();
  let timedOut = false;
  const onQueueAbort = () => controller.abort();
  queueSignal.addEventListener('abort', onQueueAbort);
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(url, { signal: controller.signal, credentials: 'include' });
      text = response.ok ? await response.text() : '';
    } catch (error) {
      if (queueSignal.aborted) throw new CancelledError();
      if (timedOut) {
        return { kind: 'fail', failure: { reason: 'timeout', message: 'timeout' }, retryable: true, overload: true };
      }
      const message = error instanceof Error ? error.message : String(error);
      return { kind: 'fail', failure: { reason: 'network', message }, retryable: true, overload: false };
    }

    if (!response.ok) {
      const status = response.status;
      if (status === 401) return { kind: 'session' };
      const overload = status === 429 || status >= 500;
      return {
        kind: 'fail',
        failure: { reason: 'http', status, message: `HTTP ${status}` },
        retryable: overload,
        overload,
      };
    }

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      if (looksLikeLoginPage(text, response.url)) return { kind: 'session' };
      return {
        kind: 'fail',
        failure: { reason: 'invalid-json', status: response.status, message: 'invalid JSON' },
        retryable: true,
        overload: false,
      };
    }

    try {
      return { kind: 'ok', value: pick(json) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { kind: 'fail', failure: { reason: 'bad-shape', message }, retryable: false, overload: false };
    }
  } finally {
    clearTimeout(timer);
    queueSignal.removeEventListener('abort', onQueueAbort);
  }
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new CancelledError());
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new CancelledError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

export async function fetchJson<T>(url: string, options: FetchJsonOptions<T>): Promise<Result<T>> {
  const {
    queue,
    priority,
    pick,
    fetchImpl = (input, init) => fetch(input, init),
    timeoutMs = 15_000,
    maxRetries = 3,
    baseDelayMs = 500,
    onRetry,
    random = Math.random,
  } = options;

  for (let attempt = 1; ; attempt++) {
    const outcome = await queue.run(priority, signal => attemptOnce(url, signal, fetchImpl, timeoutMs, pick));

    if (outcome.kind === 'ok') {
      queue.reportSuccess();
      return { ok: true, value: outcome.value, attempts: attempt };
    }
    if (outcome.kind === 'session') throw new SessionExpiredError();

    const failure: Failure = { ...outcome.failure, attempts: attempt };
    if (outcome.overload) queue.reportOverload();
    if (!outcome.retryable || attempt > maxRetries) return { ok: false, failure };

    // 0.5 s, 1 s, 2 s, each ±25 %
    const base = baseDelayMs * 2 ** (attempt - 1);
    const delayMs = Math.round(base * (0.75 + random() * 0.5));
    onRetry?.({ attempt, maxRetries, failure, delayMs });
    await sleep(delayMs, queue.signal);
  }
}
