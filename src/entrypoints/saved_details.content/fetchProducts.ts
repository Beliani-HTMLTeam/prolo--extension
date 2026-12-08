import { startFetchRun } from './engine/fetchSaList';
import type { ProductRaw, SaId } from './types';

/**
 * Simple wrapper over the fetch engine for callers that only need the rows (news_email timer).
 * Rows come in SA list / slave list order. Only rows that really came back are returned, never
 * placeholders; it throws when nothing came back at all, so callers can retry instead of caching
 * an empty result.
 */
export async function fetchProducts(ids: SaId[]): Promise<ProductRaw[]> {
  const order = new Map<string, string[]>();
  const rows = new Map<string, ProductRaw>();
  const failed: string[] = [];

  const run = startFetchRun(
    ids.map((id, index) => ({ masterId: id.main_id, index })),
    {
      onEvent: event => {
        if (event.type === 'meta')
          order.set(
            event.masterId,
            event.meta.slaves.map(slave => slave.id),
          );
        if (event.type === 'meta-failed') failed.push(`${event.masterId} (${event.kind})`);
        if (event.type === 'slave' && event.result.ok)
          rows.set(`${event.masterId}:${event.slave.id}`, event.result.value);
      },
    },
  );

  const outcome = await run.promise;
  if (outcome === 'session-expired') throw new Error('Prologistics session expired: log in again.');
  if (ids.length > 0 && failed.length === ids.length) {
    throw new Error(`Could not load products: ${failed.join(', ')}`);
  }

  return ids.flatMap(({ main_id }) =>
    (order.get(main_id) ?? []).flatMap(slaveId => rows.get(`${main_id}:${slaveId}`) ?? []),
  );
}
