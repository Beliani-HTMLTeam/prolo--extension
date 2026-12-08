import type { ProductRaw } from '../types';
import {
  fetchJson,
  SessionExpiredError,
  ShapeError,
  type FetchImpl,
  type Failure,
  type Result,
  type RetryInfo,
} from './fetchJson';
import { CancelledError, RequestQueue } from './requestQueue';
import { isOurSeller } from './sellers';

/**
 * Fetch engine for an SA list. Per master: name + slave list + description first, then one
 * `getSlave?block=buttons` per slave of our shops. `namesOnly` runs fetch just the names (one request
 * per master) for the quick first view. All requests go through one RequestQueue, prioritised
 * by the master's position, so masters finish roughly in SA list order. Results are typed and
 * streamed as events: a failed request is reported as a failure, never turned into a product.
 */

export type SlaveRef = { id: string; username: string };

export type MasterMeta = {
  name: string;
  /** `block=ShopDesription` answer (`sa`), only `automatic_titles` is used downstream. */
  description: any;
  /** Slaves to fetch: our shops only, in list order. */
  slaves: SlaveRef[];
  /** Slaves of other sellers (Avandeo, FR_Design, Beliani IE / USA, …): never fetched. */
  skipped: SlaveRef[];
};

export type RequestKind = 'name' | 'slaves' | 'description' | 'slave';

export type MasterJob = {
  masterId: string;
  /** Position in the SA list, also the queue priority. */
  index: number;
  /** Already known (names run): skips the name request. */
  name?: string;
  /** Already known (retry of single slaves): skips the three master requests. */
  meta?: MasterMeta;
  /** Only these slaves (default: all of `meta.slaves`). */
  slaveIds?: string[];
};

export type EngineEvent =
  | { type: 'name'; masterId: string; result: Result<string> }
  | { type: 'meta'; masterId: string; meta: MasterMeta }
  | { type: 'meta-failed'; masterId: string; kind: RequestKind; failure: Failure }
  | { type: 'slave-start'; masterId: string; slaveIds: string[] }
  | { type: 'slave'; masterId: string; slave: SlaveRef; result: Result<ProductRaw> }
  | { type: 'retry'; masterId: string; kind: RequestKind; slave?: SlaveRef; info: RetryInfo }
  | { type: 'master-done'; masterId: string };

export type RunOutcome = 'done' | 'cancelled' | 'session-expired';

export type FetchRunOptions = {
  onEvent?: (event: EngineEvent) => void;
  /** Only the name of every master (no slave list, description or slaves). */
  namesOnly?: boolean;
  concurrency?: number;
  ratePerSecond?: number;
  origin?: string;
  fetchImpl?: FetchImpl;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  /** First global pause after a 429 / 5xx (doubles up to 8 s). */
  basePauseMs?: number;
};

export type FetchRun = {
  promise: Promise<RunOutcome>;
  cancel: () => void;
  queue: RequestQueue;
};

export const apiRoutes = {
  name: (origin: string, masterId: string) => `${origin}/api/condensedSA/get/?id=${masterId}&block=article_name`,
  description: (origin: string, masterId: string) =>
    `${origin}/api/condensedSA/get/?id=${masterId}&block=ShopDesription`,
  slaves: (origin: string, masterId: string) => `${origin}/api/condensedList/getList?saved_id=${masterId}`,
  slave: (origin: string, slaveId: string) => `${origin}/api/condensedSA/getSlave/?id=${slaveId}&block=buttons`,
};

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null;

export const pickName = (json: any): string => {
  if (!isObject(json?.sa)) throw new ShapeError('no "sa" in article_name answer');
  return String(json.sa.article_name ?? '').trim();
};

export const pickSlaveList = (json: any): SlaveRef[] => {
  const list = json?.saCollection?.list;
  if (!Array.isArray(list)) throw new ShapeError('no "saCollection.list" in slave list answer');
  return list
    .filter(item => isObject(item) && item.id !== undefined && item.id !== null && item.id !== '')
    .map(item => ({ id: String(item.id), username: String(item.username ?? '').trim() }));
};

export const pickDescription = (json: any): any => {
  if (!isObject(json?.sa)) throw new ShapeError('no "sa" in description answer');
  return json.sa;
};

export const pickSlave = (json: any): ProductRaw => {
  const sa = json?.sa;
  if (!isObject(sa)) throw new ShapeError('no "sa" in slave answer');
  if (!sa.data?.id) throw new ShapeError('slave without data.id');
  if (!sa.saved_params?.username) throw new ShapeError('slave without saved_params.username');
  return sa as ProductRaw;
};

/** Our shops are fetched; a slave without a username is fetched too (we can't tell). */
export const splitSlaves = (slaves: SlaveRef[]): Pick<MasterMeta, 'slaves' | 'skipped'> => {
  const keep: SlaveRef[] = [];
  const skipped: SlaveRef[] = [];
  for (const slave of slaves) {
    if (!slave.username || isOurSeller(slave.username)) keep.push(slave);
    else skipped.push(slave);
  }
  return { slaves: keep, skipped };
};

export const toProductRow = (sa: ProductRaw, meta: MasterMeta): ProductRaw => ({
  ...sa,
  article_name: meta.name,
  shop_description: meta.description,
});

export function startFetchRun(jobs: MasterJob[], options: FetchRunOptions = {}): FetchRun {
  const {
    onEvent = () => {},
    namesOnly = false,
    concurrency = 128,
    ratePerSecond = 200,
    origin = window.location.origin,
    fetchImpl,
    timeoutMs,
    maxRetries,
    baseDelayMs,
    basePauseMs,
  } = options;

  const queue = new RequestQueue({ concurrency, ratePerSecond, basePauseMs });
  let sessionExpired = false;

  const request = <T>(
    url: string,
    job: MasterJob,
    kind: RequestKind,
    pick: (json: any) => T,
    slave?: SlaveRef,
  ): Promise<Result<T>> =>
    fetchJson(url, {
      queue,
      priority: job.index,
      pick,
      fetchImpl,
      timeoutMs,
      maxRetries,
      baseDelayMs,
      onRetry: info => onEvent({ type: 'retry', masterId: job.masterId, kind, slave, info }),
    });

  const loadMeta = async (job: MasterJob): Promise<MasterMeta | null> => {
    const id = job.masterId;
    const knownName: Result<string> | null = job.name ? { ok: true, value: job.name, attempts: 0 } : null;
    const [name, slaves, description] = await Promise.all([
      knownName ?? request(apiRoutes.name(origin, id), job, 'name', pickName),
      request(apiRoutes.slaves(origin, id), job, 'slaves', pickSlaveList),
      request(apiRoutes.description(origin, id), job, 'description', pickDescription),
    ]);

    const failed = (
      [
        ['name', name],
        ['slaves', slaves],
        ['description', description],
      ] as const
    ).find(([, result]) => !result.ok);
    if (failed) {
      const [kind, result] = failed;
      if (!result.ok) onEvent({ type: 'meta-failed', masterId: id, kind, failure: result.failure });
      return null;
    }
    if (!name.ok || !slaves.ok || !description.ok) return null;

    const meta: MasterMeta = { name: name.value, description: description.value, ...splitSlaves(slaves.value) };
    onEvent({ type: 'meta', masterId: id, meta });
    return meta;
  };

  const runJob = async (job: MasterJob): Promise<void> => {
    try {
      if (namesOnly) {
        const result = await request(apiRoutes.name(origin, job.masterId), job, 'name', pickName);
        onEvent({ type: 'name', masterId: job.masterId, result });
        return;
      }

      const meta = job.meta ?? (await loadMeta(job));
      if (!meta) return;

      const wanted = job.slaveIds ? new Set(job.slaveIds) : null;
      const slaves = wanted ? meta.slaves.filter(slave => wanted.has(slave.id)) : meta.slaves;
      onEvent({ type: 'slave-start', masterId: job.masterId, slaveIds: slaves.map(slave => slave.id) });

      await Promise.all(
        slaves.map(async slave => {
          const result = await request(apiRoutes.slave(origin, slave.id), job, 'slave', pickSlave, slave);
          onEvent({
            type: 'slave',
            masterId: job.masterId,
            slave,
            result: result.ok ? { ...result, value: toProductRow(result.value, meta) } : result,
          });
        }),
      );

      onEvent({ type: 'master-done', masterId: job.masterId });
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        sessionExpired = true;
        queue.cancel();
        return;
      }
      if (error instanceof CancelledError) return;
      throw error;
    }
  };

  const promise = Promise.all(jobs.map(runJob)).then((): RunOutcome => {
    if (sessionExpired) return 'session-expired';
    if (queue.cancelled) return 'cancelled';
    return 'done';
  });

  return { promise, cancel: () => queue.cancel(), queue };
}
