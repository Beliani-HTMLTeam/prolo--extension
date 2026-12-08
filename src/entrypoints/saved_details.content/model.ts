import { describeFailure, type Failure } from './engine/fetchJson';
import type { EngineEvent, MasterJob, MasterMeta, RequestKind } from './engine/fetchSaList';
import { isOurCountry, sellerCountry } from './engine/sellers';
import { belongsToMaster, productMasterSa } from './masterRows';
import { ProductListFilter } from './productUtils';
import type { FilteredProduct, ProductRaw } from './types';

/** Dashboard state: pure reducer over engine events + selectors. Serialisable (cached in storage). */

export type SlaveStatus = 'pending' | 'loading' | 'ok' | 'failed';

export type RetryState = { attempt: number; maxRetries: number; message: string };

export type SlaveState = {
  id: string;
  seller: string;
  country: string;
  status: SlaveStatus;
  /** The row exactly as it goes into products.json. */
  product?: FilteredProduct;
  inactive?: boolean;
  price?: string;
  oldPrice?: string;
  /** false = an old slave of another master that getList also returns. */
  ownMaster?: boolean;
  aliasCount?: number;
  failure?: Failure;
  retry?: RetryState;
};

export type MasterState = {
  id: string;
  index: number;
  /** From the quick names run (or the details run); kept across refetches. */
  name?: string;
  meta?: MasterMeta;
  metaFailure?: Failure & { kind: RequestKind };
  metaRetry?: RetryState & { kind: RequestKind };
  slaves: SlaveState[];
  loading: boolean;
};

export type DashboardState = {
  masters: MasterState[];
  /** Last finished details run (sellers, prices, status). */
  fetchedAt?: number;
  /** Last finished names run. */
  namesFetchedAt?: number;
};

export type RunKind = 'names' | 'details';

export type DashboardAction =
  | { type: 'reset'; masterIds: string[] }
  | { type: 'hydrate'; state: DashboardState }
  | { type: 'run-start'; jobs: MasterJob[] }
  | { type: 'run-end'; at: number; kind: RunKind }
  | { type: 'engine'; events: EngineEvent[] };

export const createState = (masterIds: string[]): DashboardState => ({
  masters: masterIds.map((id, index) => ({ id, index, slaves: [], loading: false })),
});

export const masterName = (master: MasterState): string => master.meta?.name || master.name || '';

const toPrice = (value: unknown): string | undefined =>
  value === null || value === undefined || value === '' ? undefined : String(value);

/** Only the part of the description the output uses (keeps the cache small). */
const trimMeta = (meta: MasterMeta): MasterMeta => ({
  ...meta,
  description: { automatic_titles: meta.description?.automatic_titles ?? {} },
});

export const slaveFromRow = (base: SlaveState, row: ProductRaw, masterId: string): SlaveState => {
  const product = new ProductListFilter([row]).processAllProducts()[0];
  return {
    ...base,
    seller: row.saved_params?.username ?? base.seller,
    country: sellerCountry(row.saved_params?.username ?? base.seller),
    status: 'ok',
    product,
    inactive: row.data?.inactive === '1',
    price: toPrice(row.saved_params?.ShopPrice),
    oldPrice: toPrice(row.saved_params?.ShopHPrice),
    ownMaster: belongsToMaster(productMasterSa(row), masterId),
    aliasCount: product.ShopSAAlias ? Object.keys(product.ShopSAAlias).length : undefined,
    failure: undefined,
    retry: undefined,
  };
};

const updateMaster = (state: DashboardState, id: string, update: (master: MasterState) => MasterState) => ({
  ...state,
  masters: state.masters.map(master => (master.id === id ? update(master) : master)),
});

const updateSlave = (master: MasterState, slaveId: string, update: (slave: SlaveState) => SlaveState) => ({
  ...master,
  slaves: master.slaves.map(slave => (slave.id === slaveId ? update(slave) : slave)),
});

const retryState = (event: Extract<EngineEvent, { type: 'retry' }>): RetryState => ({
  attempt: event.info.attempt,
  maxRetries: event.info.maxRetries,
  message: describeFailure(event.info.failure),
});

const applyEvent = (state: DashboardState, event: EngineEvent): DashboardState => {
  switch (event.type) {
    case 'name': {
      if (!event.result.ok) return state;
      const name = event.result.value;
      return updateMaster(state, event.masterId, master => ({ ...master, name }));
    }

    case 'meta':
      return updateMaster(state, event.masterId, master => ({
        ...master,
        name: event.meta.name || master.name,
        meta: trimMeta(event.meta),
        metaFailure: undefined,
        metaRetry: undefined,
        slaves: event.meta.slaves.map(slave => ({
          id: slave.id,
          seller: slave.username,
          country: sellerCountry(slave.username),
          status: 'pending',
        })),
      }));

    case 'meta-failed':
      return updateMaster(state, event.masterId, master => ({
        ...master,
        metaFailure: { ...event.failure, kind: event.kind },
        metaRetry: undefined,
        loading: false,
      }));

    case 'slave-start': {
      const ids = new Set(event.slaveIds);
      return updateMaster(state, event.masterId, master => ({
        ...master,
        slaves: master.slaves.map(slave =>
          ids.has(slave.id) ? { ...slave, status: 'loading', failure: undefined, retry: undefined } : slave,
        ),
      }));
    }

    case 'slave':
      return updateMaster(state, event.masterId, master =>
        updateSlave(master, event.slave.id, slave =>
          event.result.ok
            ? slaveFromRow(slave, event.result.value, event.masterId)
            : { ...slave, status: 'failed', failure: event.result.failure, retry: undefined },
        ),
      );

    case 'retry':
      return updateMaster(state, event.masterId, master =>
        event.slave
          ? updateSlave(master, event.slave.id, slave => ({ ...slave, retry: retryState(event) }))
          : { ...master, metaRetry: { ...retryState(event), kind: event.kind } },
      );

    case 'master-done':
      return updateMaster(state, event.masterId, master => ({ ...master, loading: false }));
  }
};

export const dashboardReducer = (state: DashboardState, action: DashboardAction): DashboardState => {
  switch (action.type) {
    case 'reset': {
      // a full refetch drops all details, but the names stay on screen
      const names = new Map(state.masters.map(master => [master.id, master.name]));
      const fresh = createState(action.masterIds);
      return {
        namesFetchedAt: state.namesFetchedAt,
        masters: fresh.masters.map(master => ({ ...master, name: names.get(master.id) })),
      };
    }

    case 'hydrate':
      return action.state;

    case 'run-start': {
      const jobs = new Map(action.jobs.map(job => [job.masterId, job]));
      return {
        ...state,
        masters: state.masters.map(master => {
          const job = jobs.get(master.id);
          if (!job) return master;
          return job.meta ? { ...master, loading: true } : { ...master, loading: true, metaFailure: undefined };
        }),
      };
    }

    case 'run-end':
      return {
        ...state,
        ...(action.kind === 'names' ? { namesFetchedAt: action.at } : { fetchedAt: action.at }),
        masters: state.masters.map(master => ({
          ...master,
          loading: false,
          metaRetry: undefined,
          slaves: master.slaves.map(slave =>
            slave.status === 'loading' ? { ...slave, status: 'pending', retry: undefined } : slave,
          ),
        })),
      };

    case 'engine':
      return action.events.reduce(applyEvent, state);
  }
};

// ---------- selectors ----------

export type MasterStatus = 'idle' | 'loading' | 'ok' | 'failed' | 'incomplete';

export const masterStatus = (master: MasterState): MasterStatus => {
  if (master.loading) return 'loading';
  if (master.metaFailure) return 'failed';
  if (!master.meta) return 'idle';
  if (master.slaves.some(slave => slave.status === 'failed')) return 'failed';
  if (master.slaves.some(slave => slave.status !== 'ok')) return 'incomplete';
  return 'ok';
};

export type Progress = {
  /** Masters whose name is known (names run). */
  namesDone: number;
  mastersDone: number;
  mastersTotal: number;
  slavesDone: number;
  slavesTotal: number;
  /** false while some slave lists are still unknown (slavesTotal will grow). */
  slavesTotalFinal: boolean;
  retrying: number;
  failed: number;
  skipped: number;
};

export const selectProgress = (state: DashboardState): Progress => {
  const progress: Progress = {
    namesDone: 0,
    mastersDone: 0,
    mastersTotal: state.masters.length,
    slavesDone: 0,
    slavesTotal: 0,
    slavesTotalFinal: true,
    retrying: 0,
    failed: 0,
    skipped: 0,
  };

  for (const master of state.masters) {
    if (masterName(master)) progress.namesDone++;
    if (master.metaRetry) progress.retrying++;
    if (master.metaFailure) progress.failed++;
    if (!master.meta) {
      if (master.metaFailure) progress.mastersDone++;
      else progress.slavesTotalFinal = false;
      continue;
    }
    progress.skipped += master.meta.skipped.length;
    let settled = 0;
    for (const slave of master.slaves) {
      progress.slavesTotal++;
      if (slave.status === 'ok' || slave.status === 'failed') {
        progress.slavesDone++;
        settled++;
      }
      if (slave.status === 'failed') progress.failed++;
      if (slave.status === 'loading' && slave.retry) progress.retrying++;
    }
    if (settled === master.slaves.length) progress.mastersDone++;
  }

  return progress;
};

export type FailureItem = {
  masterId: string;
  masterIndex: number;
  name: string;
  kind: RequestKind | 'not-fetched';
  slaveId?: string;
  seller?: string;
  message: string;
  attempts?: number;
};

/** Failed requests, plus what was never fetched (cancelled run, session expired). */
export const selectFailures = (state: DashboardState, fallbackName: (id: string) => string): FailureItem[] => {
  const items: FailureItem[] = [];
  for (const master of state.masters) {
    if (master.loading) continue;
    const name = masterName(master) || fallbackName(master.id);
    if (master.metaFailure) {
      items.push({
        masterId: master.id,
        masterIndex: master.index,
        name,
        kind: master.metaFailure.kind,
        message: describeFailure(master.metaFailure),
        attempts: master.metaFailure.attempts,
      });
      continue;
    }
    if (!master.meta) {
      if (state.fetchedAt)
        items.push({
          masterId: master.id,
          masterIndex: master.index,
          name,
          kind: 'not-fetched',
          message: 'not fetched',
        });
      continue;
    }
    for (const slave of master.slaves) {
      if (slave.status === 'ok') continue;
      items.push({
        masterId: master.id,
        masterIndex: master.index,
        name,
        kind: slave.status === 'failed' ? 'slave' : 'not-fetched',
        slaveId: slave.id,
        seller: slave.seller,
        message: slave.failure ? describeFailure(slave.failure) : 'not fetched',
        attempts: slave.failure?.attempts,
      });
    }
  }
  return items;
};

/** Jobs that refetch only what is missing: whole masters without meta, single slaves otherwise. */
export const selectRetryJobs = (state: DashboardState, onlyMasterId?: string): MasterJob[] => {
  const jobs: MasterJob[] = [];
  for (const master of state.masters) {
    if (master.loading || (onlyMasterId && master.id !== onlyMasterId)) continue;
    if (!master.meta || master.metaFailure) {
      jobs.push({ masterId: master.id, index: master.index, name: master.name || undefined });
      continue;
    }
    const slaveIds = master.slaves.filter(slave => slave.status !== 'ok').map(slave => slave.id);
    if (slaveIds.length) jobs.push({ masterId: master.id, index: master.index, meta: master.meta, slaveIds });
  }
  return jobs;
};

/** products.json: every fetched row, SA list order, slave list order. */
export const selectOutputRows = (state: DashboardState): FilteredProduct[] =>
  state.masters.flatMap(master =>
    master.slaves.flatMap(slave => (slave.status === 'ok' && slave.product ? [slave.product] : [])),
  );

export type InactiveItem = {
  masterId: string;
  name: string;
  everywhere: boolean;
  /** Countries where every own row of that seller is inactive. */
  countries: string[];
  /** Countries other products of this list have but this one does not. */
  notListed: string[];
};

/**
 * Countries of the master's own rows, our shops only (old slaves of other masters and markets like
 * IE / USA from an older cache don't count), active wins.
 */
export const countryActivity = (master: MasterState): Map<string, boolean> => {
  const activity = new Map<string, boolean>();
  for (const slave of master.slaves) {
    if (slave.status !== 'ok' || slave.ownMaster === false || !isOurCountry(slave.country)) continue;
    activity.set(slave.country, (activity.get(slave.country) ?? false) || !slave.inactive);
  }
  return activity;
};

export const selectInactive = (state: DashboardState, fallbackName: (id: string) => string): InactiveItem[] => {
  const perMaster = state.masters.map(master => ({ master, activity: countryActivity(master) }));
  const allCountries = new Set(perMaster.flatMap(({ activity }) => [...activity.keys()]));

  return perMaster.flatMap(({ master, activity }) => {
    const countries = [...activity].filter(([, active]) => !active).map(([country]) => country);
    if (!countries.length) return [];
    return [
      {
        masterId: master.id,
        name: masterName(master) || fallbackName(master.id),
        everywhere: countries.length === activity.size,
        countries,
        notListed: [...allCountries].filter(country => !activity.has(country)).sort(),
      },
    ];
  });
};
