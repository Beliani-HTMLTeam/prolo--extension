import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { fetchEmployees, fetchLists, fetchPeople, type Lists } from './api';
import { getProblem, toListBody, type Query, type View } from './filters';
import type { EmployeeList, Person } from './model';

/** Several filters are often picked in a row. */
const DELAY_MS = 300;
/** The statuses are live. */
const REFRESH_MS = 5 * 60_000;

type State = {
  key: string;
  /** View the list was loaded for: the others lack its data. */
  view: View;
  list: EmployeeList | null;
  updatedAt: Date | null;
  error: string | null;
};

/** Employees of the query, loaded whenever it changes and every 5 minutes while the tab is visible. */
export function useEmployees(query: Query) {
  const key = JSON.stringify(toListBody(query));
  const problem = getProblem(query);
  const [state, setState] = useState<State>({ key: '', view: query.view, list: null, updatedAt: null, error: null });
  const [loading, setLoading] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const loadedAt = useRef(0);
  const latest = useRef(query);
  latest.current = query;

  /** The new list, or null when it could not be loaded or another request took over. */
  const refresh = useCallback(async (): Promise<EmployeeList | null> => {
    requestRef.current?.abort();
    const current = latest.current;
    if (getProblem(current)) return null;
    const request = new AbortController();
    requestRef.current = request;
    setLoading(true);
    try {
      const body = toListBody(current);
      const list = await fetchEmployees(body, request.signal);
      if (request.signal.aborted) return null;
      setState({ key: JSON.stringify(body), view: current.view, list, updatedAt: new Date(), error: null });
      return list;
    } catch (error) {
      if (!request.signal.aborted) setState(previous => ({ ...previous, error: errorText(error) }));
      return null;
    } finally {
      if (requestRef.current === request) {
        loadedAt.current = Date.now();
        setLoading(false);
      }
    }
  }, []);

  const isFirst = useRef(true);
  useEffect(() => {
    requestRef.current?.abort();
    setLoading(false);
    if (problem) return;
    setLoading(true);
    const timer = setTimeout(() => void refresh(), isFirst.current ? 0 : DELAY_MS);
    isFirst.current = false;
    return () => clearTimeout(timer);
  }, [key, problem, refresh]);

  useEffect(() => {
    const refreshIfStale = () => {
      if (!document.hidden && loadedAt.current > 0 && Date.now() - loadedAt.current >= REFRESH_MS) void refresh();
    };
    const timer = setInterval(refreshIfStale, 30_000);
    document.addEventListener('visibilitychange', refreshIfStale);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfStale);
      requestRef.current?.abort();
    };
  }, [refresh]);

  /** `stale`: the list on screen belongs to the previous filters. */
  return { ...state, stale: state.key !== key, loading, refresh };
}

type Loaded<T> = { value: T | null; error: string | null; reload: () => Promise<void> };

function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ value: T | null; error: string | null }>({ value: null, error: null });
  const reload = useCallback(async () => {
    try {
      setState({ value: await load(), error: null });
    } catch (error) {
      setState(previous => ({ ...previous, error: errorText(error) }));
    }
  }, [load]);
  useEffect(() => void reload(), [reload]);
  return { ...state, reload };
}

export const useLists = (): Loaded<Lists> => useLoaded(fetchLists);
export const usePeople = (): Loaded<Map<string, Person>> => useLoaded(fetchPeople);

const STEP = 60;

/**
 * How many rows to render: more when the end of the list comes near. A new `key` (sorting, filters) starts over.
 * `root` is the element that scrolls, if it is not the window.
 */
export function useGrowing(total: number, key: string, root?: RefObject<HTMLElement | null>) {
  const [state, setState] = useState({ key, limit: STEP });
  const limit = state.key === key ? state.limit : STEP;
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const end = endRef.current;
    if (!end || limit >= total) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setState({ key, limit: limit + STEP }),
      { root: root?.current ?? null, rootMargin: '900px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [key, limit, total, root]);
  return { limit, endRef };
}
