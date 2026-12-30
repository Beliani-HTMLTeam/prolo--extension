import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBoardColumns, fetchIssues, fetchOptions, readSavedFilters, type IssuePage } from './api';
import type { FilterKey, Filters, Query, SavedFilter } from './filters';
import type { BoardColumn, ListIssue } from './model';
import { LAZY_SOURCES, readList, readMap, readUsers, type Option, type User } from './options';

const REFRESH_MS = 5 * 60_000;

type ListState = { key: string; page: IssuePage | null; updatedAt: Date | null; error: string | null };

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Issues of the query, refreshed every 5 minutes while the tab is visible. The old list stays until the new one is in. */
export function useIssues(query: Query, enabled: boolean) {
  const key = JSON.stringify(query);
  const [state, setState] = useState<ListState>({ key: '', page: null, updatedAt: null, error: null });
  const [loading, setLoading] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const loadedAtRef = useRef(0);

  const refresh = useCallback(async () => {
    requestRef.current?.abort();
    if (!enabled) {
      setLoading(false);
      return;
    }
    const request = new AbortController();
    requestRef.current = request;
    setLoading(true);
    try {
      const page = await fetchIssues(JSON.parse(key) as Query, request.signal);
      if (!request.signal.aborted) setState({ key, page, updatedAt: new Date(), error: null });
    } catch (error) {
      if (!request.signal.aborted) setState(previous => ({ ...previous, error: errorText(error) }));
    } finally {
      if (requestRef.current === request) {
        loadedAtRef.current = Date.now();
        setLoading(false);
      }
    }
  }, [key, enabled]);

  useEffect(() => {
    void refresh();
    const refreshIfStale = () => {
      if (!document.hidden && Date.now() - loadedAtRef.current >= REFRESH_MS) void refresh();
    };
    const timer = setInterval(refreshIfStale, 30_000);
    document.addEventListener('visibilitychange', refreshIfStale);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfStale);
      requestRef.current?.abort();
    };
  }, [refresh]);

  /** Shows a change at once, before the server confirms it. */
  const patch = useCallback((id: string, change: Partial<ListIssue>) => {
    setState(previous =>
      previous.page
        ? {
            ...previous,
            page: {
              ...previous.page,
              issues: previous.page.issues.map(issue => (issue.id === id ? { ...issue, ...change } : issue)),
            },
          }
        : previous,
    );
  }, []);

  /** `stale`: the list on screen belongs to the previous filters. */
  return { ...state, stale: state.key !== key, loading, refresh, patch };
}

export type CoreOptions = {
  boards: Option[];
  tags: Option[];
  priorities: Option[];
  users: User[];
  savedFilters: SavedFilter[];
};

const EMPTY_CORE: CoreOptions = { boards: [], tags: [], priorities: [], users: [], savedFilters: [] };

export function useCoreOptions() {
  const [options, setOptions] = useState<CoreOptions>(EMPTY_CORE);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await fetchOptions([
        'issue_boards',
        'issue_types',
        'issue_priority',
        'issue_filter_settings',
        'users_ext',
        'external_users',
      ]);
      setOptions({
        boards: readMap(data.issue_boards),
        tags: readMap(data.issue_types),
        priorities: readList(data.issue_priority),
        users: readUsers(data.users_ext, data.external_users),
        savedFilters: readSavedFilters(data.issue_filter_settings),
      });
      setError(null);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, []);

  useEffect(() => void load(), [load]);
  return { options, error, reload: load };
}

const columnCache = new Map<string, Promise<BoardColumn[]>>();

const loadColumns = (boardId: string) => {
  let columns = columnCache.get(boardId);
  if (!columns) {
    columns = fetchBoardColumns(boardId);
    columnCache.set(boardId, columns);
    columns.catch(() => columnCache.delete(boardId));
  }
  return columns;
};

/** Columns of a board; null while they load or when loading failed. */
export function useBoardColumns(boardId: string | undefined): BoardColumn[] | null {
  const [state, setState] = useState<{ boardId: string; columns: BoardColumn[] } | null>(null);
  useEffect(() => {
    if (!boardId) return;
    let active = true;
    loadColumns(boardId).then(
      columns => active && setState({ boardId, columns }),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [boardId]);
  return boardId && state?.boardId === boardId ? state.columns : null;
}

/** Options of the rarely used filters: `load(key)` when one is opened, at once for those already set. */
export function useLazyOptions(filters: Filters) {
  const [options, setOptions] = useState<Partial<Record<FilterKey, Option[]>>>({});
  const requested = useRef(new Set<FilterKey>());

  const load = useCallback((key: FilterKey) => {
    const source = LAZY_SOURCES[key];
    if (!source || requested.current.has(key)) return;
    requested.current.add(key);
    fetchOptions([source.type]).then(
      data => setOptions(current => ({ ...current, [key]: source.read(data[source.type]) })),
      () => requested.current.delete(key),
    );
  }, []);

  const used = Object.keys(filters).join();
  useEffect(() => {
    for (const key of used.split(',')) load(key as FilterKey);
  }, [used, load]);
  return { options, load };
}
