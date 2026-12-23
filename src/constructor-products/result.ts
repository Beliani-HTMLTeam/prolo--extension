import type { EngineEvent } from '@/entrypoints/saved_details.content/engine/fetchSaList';
import {
  createState,
  dashboardReducer,
  selectFailures,
  selectOutputRows,
} from '@/entrypoints/saved_details.content/model';
import type { FailedProduct, FetchedProduct } from './protocol';

export function toProductsResult(
  ids: string[],
  events: EngineEvent[],
): { products: FetchedProduct[]; failed: FailedProduct[] } {
  const state = dashboardReducer(createState(ids), { type: 'engine', events });

  const products = state.masters.map(master => ({
    id: master.id,
    rows: selectOutputRows({ masters: [{ ...master, slaves: master.slaves.filter(slave => slave.ownMaster) }] }),
  }));

  const failed = new Map(
    selectFailures(state, id => id).map(({ masterId, seller, message }) => [
      masterId,
      { id: masterId, message: seller ? `${seller}: ${message}` : message },
    ]),
  );

  return { products, failed: [...failed.values()] };
}
