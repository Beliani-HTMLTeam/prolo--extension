import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { fetchActive, fetchMore, fetchPage, fetchSellers } from './api';
import type { Source } from './filters';
import { addPages, applyMove as applyMoveTo, isComplete, type List, type MoveResult } from './model';
import { takeFirstPage, takeSellers } from './preload';

/** Requests at the same time while the whole list is loaded. */
const PARALLEL_PAGES = 4;
/** Coming back to the tab after this time loads the active newsletters again. */
const STALE_MS = 60_000;

type State = { key: string; list: List | null; updatedAt: Date | null; error: string | null };

/**
 * Newsletters of the source. The first page is shown at once, the others follow when `wantsAll` is set (search and
 * sorting need them) or when the end of the table comes near (`loadMore`).
 */
export function useNewsletters({ status, seller }: Source, wantsAll: boolean) {
  const key = `${status}|${seller}`;
  const source = useMemo<Source>(() => ({ status, seller }), [status, seller]);
  const [state, setState] = useState<State>({ key: '', list: null, updatedAt: null, error: null });
  const [loading, setLoading] = useState(true);
  const requestRef = useRef<AbortController | null>(null);
  const latest = useRef({ key, status, state });
  latest.current = { key, status, state };

  /** `load` gives the new list. Only one request (or set of pages) runs at a time, the last one wins. */
  const run = useCallback(
    async (load: (signal: AbortSignal) => Promise<List>) => {
      requestRef.current?.abort();
      const request = new AbortController();
      requestRef.current = request;
      setLoading(true);
      try {
        const list = await load(request.signal);
        if (!request.signal.aborted) setState({ key, list, updatedAt: new Date(), error: null });
      } catch (error) {
        if (!request.signal.aborted) setState(current => ({ ...current, error: errorText(error) }));
      } finally {
        if (requestRef.current === request) {
          requestRef.current = null;
          setLoading(false);
        }
      }
    },
    [key],
  );

  const refresh = useCallback(
    () =>
      run(async signal => {
        // the list on screen is replaced by a complete one, so that it does not shrink for a moment
        if (source.status === 'active' && latest.current.state.key === key) return fetchActive(signal);
        return addPages(null, [await (takeFirstPage(source) ?? fetchPage(source, 0, signal))]);
      }),
    [run, source, key],
  );

  useEffect(() => {
    void refresh();
    return () => requestRef.current?.abort();
  }, [refresh]);

  const { list } = state;
  const stale = state.key !== key;
  const hasMore = !stale && !!list && !isComplete(list);

  const loadMore = useCallback(
    (count = 1) => {
      if (list && hasMore && !requestRef.current) void run(signal => fetchMore(source, list, count, signal));
    },
    [run, source, list, hasMore],
  );

  useEffect(() => {
    if (wantsAll && hasMore && !loading && !state.error) loadMore(PARALLEL_PAGES);
  }, [wantsAll, hasMore, loading, state.error, loadMore]);

  useEffect(() => {
    const refreshIfOld = () => {
      const { updatedAt } = latest.current.state;
      if (document.hidden || status !== 'active' || requestRef.current || !updatedAt) return;
      if (Date.now() - updatedAt.getTime() >= STALE_MS) void refresh();
    };
    document.addEventListener('visibilitychange', refreshIfOld);
    return () => document.removeEventListener('visibilitychange', refreshIfOld);
  }, [status, refresh]);

  /** Shows a change without another request, whatever list is on screen by now. */
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const applyMove = useCallback((active: boolean, result: MoveResult) => {
    const { key: currentKey, status: currentStatus, state: current } = latest.current;
    const next = current.key === currentKey && current.list && applyMoveTo(current.list, currentStatus, active, result);
    if (!next) return void refreshRef.current();
    // an answer asked for before the change may come without it
    requestRef.current?.abort();
    requestRef.current = null;
    setLoading(false);
    setState({ key: currentKey, list: next, updatedAt: new Date(), error: null });
  }, []);

  /** `stale`: the list on screen belongs to the previous filters. */
  return {
    ...state,
    stale,
    loading,
    hasMore,
    refresh,
    loadMore,
    applyMove,
    /** After an error: goes on where it stopped. */
    retry: hasMore ? () => loadMore() : () => void refresh(),
  };
}

export function useSellers() {
  const [state, setState] = useState<{ value: Option[] | null; error: string | null }>({ value: null, error: null });
  const reload = useCallback(async () => {
    try {
      setState({ value: await (takeSellers() ?? fetchSellers()), error: null });
    } catch (error) {
      setState(current => ({ ...current, error: errorText(error) }));
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  return { ...state, reload };
}
