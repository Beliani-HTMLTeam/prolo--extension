import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchSheet, type Loaded } from './api';
import { getPeriodProblem, parseSearch, toSearch, type Query } from './filters';
import { errorText, type Lists, type Sheet } from './model';
import { announceChange, syncNativeForm } from './native';
import { findForm, findListKeys, parseLists, parseSheet } from './parse';

/** Several filters are often picked in a row. */
const DELAY_MS = 350;

type State = { search: string; sheet: Sheet | null; updatedAt: Date | null; error: string | null };

/** What the server already sent with the page itself. */
function readOpened(search: string): State {
  const opened = parseSearch(window.location.search);
  const sheet = opened && toSearch(opened) === search ? parseSheet(document) : null;
  return { search, sheet, updatedAt: sheet && new Date(), error: null };
}

/** Time stamps of the query, loaded whenever it changes. `refresh` resolves to the new sheet, null when it failed. */
export function useSheet(query: Query, onLoaded: (loaded: Loaded) => void) {
  const search = toSearch(query);
  const [state, setState] = useState<State>(() => readOpened(search));
  const [loading, setLoading] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const latest = useRef({ query, onLoaded });
  latest.current = { query, onLoaded };

  const refresh = useCallback(async (): Promise<Sheet | null> => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    const current = latest.current.query;
    setLoading(true);
    try {
      const loaded = await fetchSheet(current, request.signal);
      if (request.signal.aborted) return null;
      latest.current.onLoaded(loaded);
      setState({ search: toSearch(current), sheet: loaded.sheet, updatedAt: new Date(), error: null });
      return loaded.sheet;
    } catch (error) {
      if (!request.signal.aborted) setState(previous => ({ ...previous, error: errorText(error) }));
      return null;
    } finally {
      if (requestRef.current === request) setLoading(false);
    }
  }, []);

  const loadedSearch = useRef(state.sheet ? state.search : '');
  useEffect(() => {
    if (search === loadedSearch.current) return;
    requestRef.current?.abort();
    // the request may have been cancelled: going back to its filters has to load them again
    loadedSearch.current = '';
    setLoading(false);
    if (getPeriodProblem(latest.current.query)) return;
    const timer = setTimeout(() => {
      loadedSearch.current = search;
      void refresh();
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, refresh]);
  useEffect(() => () => requestRef.current?.abort(), []);

  return { ...state, stale: state.search !== search, loading, refresh };
}

/**
 * Lists of the filters. They come with every loaded page, except the people: the native scripts fill those after the
 * page has loaded, and again after another company or department was picked.
 */
export function useLists(query: Query) {
  const [lists, setLists] = useState<Lists>(() => parseLists(document));

  const merge = useCallback((next: Partial<Lists>) => {
    setLists(current => {
      const merged = { ...current, ...next };
      return JSON.stringify(merged) === JSON.stringify(current) ? current : merged;
    });
  }, []);
  // people are filled in by the scripts: a loaded page has none, or only the selected one
  const update = useCallback(
    ({ activeUsers: _active, inactiveUsers: _inactive, ...loaded }: Lists) =>
      merge(Object.fromEntries(Object.entries(loaded).filter(([, options]) => options.length > 0)) as Partial<Lists>),
    [merge],
  );

  useEffect(() => {
    const form = findForm(document);
    if (!form) return;
    // only the lists that changed: the others may be older here than in the last loaded page
    const observer = new MutationObserver(records => {
      const names = new Set(records.map(({ target }) => (target as HTMLSelectElement).name));
      const live = parseLists(document);
      merge(Object.fromEntries(findListKeys(names).map(key => [key, live[key]])));
    });
    for (const select of Array.from(form.querySelectorAll('select'))) observer.observe(select, { childList: true });
    return () => observer.disconnect();
  }, [merge]);

  const { company } = query;
  const departments = query.departments.join();
  const announced = useRef({ company, departments });
  useEffect(() => {
    const before = announced.current;
    announced.current = { company, departments };
    if (before.company === company && before.departments === departments) return;
    syncNativeForm(query);
    announceChange(before.company !== company ? 'company_id' : 'dep[]');
    // only these two lead to other lists
  }, [company, departments]);

  return { lists, update };
}
