import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import pLimit from 'p-limit';
import { fetchChecklists } from '@/entrypoints/issue.content/api/checklists';
import { fetchBoard } from './api';
import { summarizeChecklists, type Board, type BoardIssue, type ChecklistSummary } from './model';

const REFRESH_MS = 5 * 60_000;
const STORAGE_PREFIX = 'proloStartPage.';

/** State kept in the page's localStorage; a new `key` reads that key's value. */
export function useStored<T>(key: string, initial: T) {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  };
  const [stored, setStored] = useState(() => ({ key, value: read() }));
  const value = stored.key === key ? stored.value : read();

  const setValue = useCallback(
    (next: T) => {
      setStored({ key, value: next });
      try {
        localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(next));
      } catch {
        // storage blocked or full: the page still works, it only forgets its state
      }
    },
    [key],
  );
  return [value, setValue] as const;
}

type BoardState = {
  boardId: string;
  /** null until the board's first load finishes. */
  issues: BoardIssue[] | null;
  updatedAt: Date | null;
  error: string | null;
};

/** Issues of a board, refreshed every 5 minutes while the tab is visible. */
export function useBoard(boardId: string) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [state, setState] = useState<BoardState>({ boardId, issues: null, updatedAt: null, error: null });
  const [loading, setLoading] = useState(true);
  const requestRef = useRef<AbortController | null>(null);
  const loadedAtRef = useRef(0);

  const refresh = useCallback(async (): Promise<BoardIssue[] | null> => {
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setLoading(true);
    try {
      const data = await fetchBoard(boardId, request.signal);
      if (request.signal.aborted) return null;
      setBoards(data.boards);
      setState({ boardId, issues: data.issues, updatedAt: new Date(), error: null });
      return data.issues;
    } catch (error) {
      if (request.signal.aborted) return null;
      const message = error instanceof Error ? error.message : String(error);
      setState(previous =>
        previous.boardId === boardId
          ? { ...previous, error: message }
          : { boardId, issues: null, updatedAt: null, error: message },
      );
      return null;
    } finally {
      if (requestRef.current === request) {
        loadedAtRef.current = Date.now();
        setLoading(false);
      }
    }
  }, [boardId]);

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

  const current = state.boardId === boardId ? state : { boardId, issues: null, updatedAt: null, error: null };
  return { ...current, boards, loading, refresh };
}

const checklistLimit = pLimit(6);
const checklistCache = new Map<string, ChecklistSummary>();

/**
 * Translation / approval status of one issue, loaded when its card is shown. Loaded again when the issue's
 * checkpoint counts change or `revision` does (manual refresh).
 */
export function useChecklistSummary(issue: BoardIssue, revision: number) {
  const total = Number(issue.checkpoints_total ?? 0);
  const key = `${revision}:${issue.id}:${issue.checkpoints_done}/${total}`;
  const [summary, setSummary] = useState<ChecklistSummary | null>(() => checklistCache.get(key) ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (total === 0) return;
    let active = true;
    const load = async () => {
      let next = checklistCache.get(key);
      if (!next) {
        // the card is gone before its turn in the queue
        if (!active) return;
        const { checklists } = await fetchChecklists(Number(issue.id));
        next = summarizeChecklists(checklists ?? []);
        checklistCache.set(key, next);
      }
      if (!active) return;
      setSummary(next);
      setFailed(false);
    };
    checklistLimit(load).catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [key, issue.id, total]);

  if (total === 0) return { summary: null, loading: false, failed: false };
  return { summary, loading: !summary && !failed, failed };
}

/** How many cards of at least `minWidth` fit next to each other. */
export function useCardsPerRow(ref: RefObject<HTMLElement | null>, minWidth: number, gap: number) {
  const [count, setCount] = useState(4);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setCount(Math.max(1, Math.floor((entry.contentRect.width + gap) / (minWidth + gap))));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, minWidth, gap]);
  return count;
}
