import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { fetchCategories, fetchOptions, fetchTexts } from './api';
import type { Status } from './filters';
import { mergeCategories, type Category, type Options, type TextsByLanguage } from './model';
import { takeCategories, takeOptions, takeTexts } from './preload';

/** Shops, languages and limits, for the shop. */
export function useOptions(shopId: number) {
  const [state, setState] = useState<{ shopId: number; value: Options | null; error: string | null }>({
    shopId,
    value: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const load = async () => {
      try {
        const value = await (takeOptions(shopId) ?? fetchOptions(shopId, request.signal));
        if (!request.signal.aborted) setState({ shopId, value, error: null });
      } catch (error) {
        if (!request.signal.aborted) setState(current => ({ ...current, shopId, error: errorText(error) }));
      }
    };
    void load();
    return () => request.abort();
  }, [shopId, attempt]);

  return {
    /** Of the shop itself, null while they load. */
    value: state.shopId === shopId && !state.error ? state.value : null,
    /** Maybe of the previous shop: enough for the list of shops. */
    latest: state.value,
    error: state.shopId === shopId ? state.error : null,
    reload: useCallback(() => setAttempt(current => current + 1), []),
  };
}

type ListState = { key: string; categories: Category[] | null; updatedAt: Date | null; error: string | null };

export function useCategories(shopId: number, status: Status) {
  const key = `${shopId}|${status}`;
  const [state, setState] = useState<ListState>({ key: '', categories: null, updatedAt: null, error: null });
  const [loading, setLoading] = useState(true);
  const requestRef = useRef<AbortController | null>(null);

  /** The new list, or null when it could not be loaded or another request took over. */
  const refresh = useCallback(async (): Promise<Category[] | null> => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setLoading(true);
    try {
      const categories = await (takeCategories(shopId, status) ?? fetchCategories(shopId, status, request.signal));
      if (request.signal.aborted) return null;
      setState({ key, categories, updatedAt: new Date(), error: null });
      return categories;
    } catch (error) {
      if (!request.signal.aborted) setState(current => ({ ...current, error: errorText(error) }));
      return null;
    } finally {
      if (requestRef.current === request) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }, [key, shopId, status]);

  useEffect(() => {
    void refresh();
    return () => requestRef.current?.abort();
  }, [refresh]);

  const current = useRef(key);
  current.current = key;

  /** Categories as a change left them on the server. */
  const apply = useCallback(
    (changed: readonly Category[]) => {
      if (current.current !== key) return;
      setState(previous =>
        previous.key === key && previous.categories
          ? { ...previous, categories: mergeCategories(previous.categories, changed) }
          : previous,
      );
      // a list asked for before the change may come without it
      if (requestRef.current) void refresh();
    },
    [key, refresh],
  );

  /** `stale`: the list on screen belongs to the previous shop or status. */
  return { ...state, stale: state.key !== key, loading, refresh, apply };
}

type TextsState = { shopId: number; texts: TextsByLanguage; error: string | null };

/** Texts of the languages: a language is loaded once, when it is shown first. */
export function useTexts(shopId: number, languages: readonly string[] | null, icons: boolean) {
  const [state, setState] = useState<TextsState>({ shopId, texts: {}, error: null });
  const [pending, setPending] = useState(0);
  const loaded = useRef(new Set<string>());
  const changes = useRef(0);
  const shopRequest = useRef<AbortController | null>(null);

  // first, so that the effects below belong to the new shop
  useEffect(() => {
    const request = new AbortController();
    shopRequest.current = request;
    loaded.current = new Set();
    setState({ shopId, texts: {}, error: null });
    return () => request.abort();
  }, [shopId]);

  const load = useCallback(
    async (codes: readonly string[]) => {
      const signal = shopRequest.current?.signal;
      if (codes.length === 0 || !signal) return;
      const keys = codes.map(code => getKey(code, icons));
      keys.forEach(key => loaded.current.add(key));
      setPending(count => count + 1);
      try {
        let version: number;
        let texts: TextsByLanguage;
        do {
          // texts asked for before a change may come without it
          version = changes.current;
          texts = await (takeTexts(shopId, codes, icons) ?? fetchTexts(shopId, codes, { icons, signal }));
        } while (version !== changes.current && !signal.aborted);
        if (signal.aborted) return;
        setState(current => ({ ...current, texts: { ...current.texts, ...texts }, error: null }));
      } catch (error) {
        if (signal.aborted) return;
        keys.forEach(key => loaded.current.delete(key));
        setState(current => ({ ...current, error: errorText(error) }));
      } finally {
        setPending(count => count - 1);
      }
    },
    [shopId, icons],
  );

  const wanted = languages?.join() ?? '';
  useEffect(() => {
    const codes = wanted.split(',').filter(Boolean);
    void load(codes.filter(code => ![true, icons].some(kind => loaded.current.has(getKey(code, kind)))));
  }, [wanted, icons, load]);

  const reload = useCallback(() => load(wanted.split(',').filter(Boolean)), [load, wanted]);

  const update = useCallback(
    (change: (texts: TextsByLanguage) => TextsByLanguage) => {
      changes.current += 1;
      setState(current => (current.shopId === shopId ? { ...current, texts: change(current.texts) } : current));
    },
    [shopId],
  );

  return {
    texts: state.shopId === shopId ? state.texts : NO_TEXTS,
    error: state.error,
    loading: pending > 0,
    reload,
    update,
  };
}

const NO_TEXTS: TextsByLanguage = {};
const getKey = (language: string, icons: boolean) => `${language}|${icons}`;

/** Asks before the page is left with unsaved changes. */
export function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [active]);
}
