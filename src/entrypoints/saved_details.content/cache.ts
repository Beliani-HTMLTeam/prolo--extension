import type { DashboardState } from './model';

/** Last fetch result per SA list in browser.storage.local, plus the fetch settings. */

const CACHE_PREFIX = 'productsDashboard:list:';
// v3: defaults measured on prod (HTTP/2): ~160 req/s without errors at 128 in flight; older saved settings are not carried over
const SETTINGS_KEY = 'productsDashboard:settings:v3';
const MAX_CACHED_LISTS = 15;

type CacheEntry = {
  savedAt: number;
  masterIds: string[];
  state: DashboardState;
};

export type FetchSettings = {
  concurrency: number;
  ratePerSecond: number;
};

export const DEFAULT_SETTINGS: FetchSettings = { concurrency: 128, ratePerSecond: 200 };

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Only a cache of the same list with the same masters in the same order counts. */
export async function loadCachedState(listKey: string, masterIds: string[]): Promise<DashboardState | null> {
  const key = CACHE_PREFIX + listKey;
  const stored = await browser.storage.local.get(key);
  const entry = stored[key] as CacheEntry | undefined;
  if (!entry || !sameIds(entry.masterIds, masterIds)) return null;
  return entry.state;
}

export async function saveCachedState(listKey: string, masterIds: string[], state: DashboardState): Promise<void> {
  const entry: CacheEntry = { savedAt: Date.now(), masterIds, state };
  await browser.storage.local.set({ [CACHE_PREFIX + listKey]: entry });
  await pruneCache();
}

async function pruneCache(): Promise<void> {
  const all = await browser.storage.local.get(null);
  const entries = Object.entries(all)
    .filter(([key]) => key.startsWith(CACHE_PREFIX))
    .map(([key, value]) => ({ key, savedAt: (value as CacheEntry)?.savedAt ?? 0 }))
    .sort((a, b) => b.savedAt - a.savedAt);
  const stale = entries.slice(MAX_CACHED_LISTS).map(entry => entry.key);
  if (stale.length) await browser.storage.local.remove(stale);
}

export async function loadSettings(): Promise<FetchSettings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(stored[SETTINGS_KEY] as Partial<FetchSettings> | undefined) };
}

export async function saveSettings(settings: FetchSettings): Promise<void> {
  await browser.storage.local.set({ [SETTINGS_KEY]: settings });
}
