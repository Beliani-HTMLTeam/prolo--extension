import { useCallback, useEffect, useRef, useState } from 'react';
import { getPeriodProblem } from '@/entrypoints/timestamp_filter.content/filters';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { fetchSheet } from './api';
import { parseSearch, toSearch, type Query } from './filters';
import type { ApplyForm, Lists, Sheet } from './model';
import { findFilterForm, findSheetForm, parseApplyForm, parseLists, parseSheet } from './parse';

/** Several filters are often picked in a row. */
const DELAY_MS = 350;

type State = { search: string; sheet: Sheet | null; updatedAt: Date | null; error: string | null };

/** What the server already sent with the page itself. */
function readOpened(search: string): State {
  const opened = parseSearch(window.location.search);
  const sheet = opened && toSearch(opened) === search ? parseSheet(document) : null;
  return { search, sheet, updatedAt: sheet && new Date(), error: null };
}

/** Absences of the query, loaded whenever it changes. */
export function useSheet(query: Query) {
  const search = toSearch(query);
  const [state, setState] = useState<State>(() => readOpened(search));
  const [loading, setLoading] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const latest = useRef(query);
  latest.current = query;

  const refresh = useCallback(async () => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    const current = latest.current;
    setLoading(true);
    try {
      const sheet = await fetchSheet(current, request.signal);
      if (request.signal.aborted) return;
      setState({ search: toSearch(current), sheet, updatedAt: new Date(), error: null });
      // the address follows what is shown: reload, bookmark and the classic page open the same
      window.history.replaceState(window.history.state, '', toSearch(current));
    } catch (error) {
      if (!request.signal.aborted) setState(previous => ({ ...previous, error: errorText(error) }));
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
    if (getPeriodProblem(latest.current)) return;
    const timer = setTimeout(() => {
      loadedSearch.current = search;
      void refresh();
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, refresh]);
  useEffect(() => () => requestRef.current?.abort(), []);

  return { ...state, stale: state.search !== search, loading, refresh };
}

/** Follows the native selects under `root`: scripts fill the lists of people and companies after the page has loaded. */
function useNative<T>(root: HTMLElement | null, read: () => T): T {
  const [value, setValue] = useState(read);
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (!root) return;
    const observer = new MutationObserver(() => {
      const next = latest.current();
      setValue(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    });
    // select2 changes the page all the time: only the selects count
    for (const select of Array.from(root.querySelectorAll('select'))) observer.observe(select, { childList: true });
    return () => observer.disconnect();
  }, [root]);
  return value;
}

function pressNative(control: HTMLSelectElement | null | undefined, value: string) {
  if (!control || control.value === value) return;
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Lists of the filters; picking a company makes the native scripts load its people. */
export function useLists(company: string): Lists {
  const [form] = useState(() => findFilterForm(document));
  useEffect(() => pressNative(form?.querySelector<HTMLSelectElement>('#company_id'), company), [form, company]);
  return useNative(form, () => parseLists(document));
}

/** The native row to apply; picking a person makes the native scripts load their companies. */
export function useApplyForm(): { form: ApplyForm | null; pickUser: (user: string) => void } {
  const [root] = useState(() => findSheetForm(document));
  const form = useNative(root, () => parseApplyForm(document));
  const pickUser = useCallback(
    (user: string) => pressNative(root?.querySelector<HTMLSelectElement>('select[name="app_username"]'), user),
    [root],
  );
  return { form, pickUser };
}
