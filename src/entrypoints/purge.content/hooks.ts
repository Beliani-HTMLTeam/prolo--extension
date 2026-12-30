import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { describeAnswer, errorText, readSaved, type Job, type Row } from './model';
import { send } from './native';

const SAVED_KEY = 'purgeSavedUrls';

function loadSaved(): string[] {
  try {
    return readSaved(localStorage.getItem(SAVED_KEY));
  } catch {
    return [];
  }
}

/** Saved addresses, the same list as on the classic page. */
export function useSaved() {
  const [saved, setSaved] = useState(loadSaved);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => event.key === SAVED_KEY && setSaved(loadSaved());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /** Starts from the stored list, which another tab may have changed. */
  const update = useCallback((change: (current: string[]) => string[]) => {
    const next = change(loadSaved());
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
      setSaved(next);
    } catch {
      toast.error('The browser could not store the address list.');
    }
  }, []);

  return { saved, update };
}

export type Run = { job: Job; rows: Row[] };

/** Sends a job shop by shop. "Stop" lets the current shop finish, because its request may already be at work. */
export function useRun() {
  const [run, setRun] = useState<Run | null>(null);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const active = useRef(false);
  const stopped = useRef(false);

  /** `earlier` are the results of a first try: only the rows of `domains` are sent again. Resolves to those rows. */
  const start = useCallback(async (job: Job, domains: readonly string[], earlier?: Row[]): Promise<Row[] | null> => {
    if (active.current) return null;
    active.current = true;
    stopped.current = false;
    setRunning(true);

    const fresh = (domain: string): Row => ({ domain, state: 'waiting', note: '', finishedAt: null });
    let rows = earlier?.map(row => (domains.includes(row.domain) ? fresh(row.domain) : row)) ?? domains.map(fresh);
    const show = (domain: string, change: Partial<Row>) => {
      rows = rows.map(row => (row.domain === domain ? { ...row, ...change } : row));
      setRun({ job, rows });
    };

    for (const domain of domains) {
      if (stopped.current) {
        show(domain, { state: 'stopped', note: 'Not sent' });
        continue;
      }
      show(domain, { state: 'running' });
      try {
        const answer = await send(job, domain);
        show(domain, { state: 'done', note: describeAnswer(job.kind, answer), finishedAt: new Date() });
      } catch (error) {
        show(domain, { state: 'failed', note: errorText(error), finishedAt: new Date() });
      }
    }

    active.current = false;
    setRunning(false);
    setStopping(false);
    return rows.filter(({ domain }) => domains.includes(domain));
  }, []);

  const stop = useCallback(() => {
    stopped.current = true;
    setStopping(true);
  }, []);

  // leaving the page would drop the shops that are still waiting
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  return { run, running, stopping, start, stop };
}
