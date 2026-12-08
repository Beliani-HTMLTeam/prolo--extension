import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { describeFailure } from '../engine/fetchJson';
import {
  startFetchRun,
  type EngineEvent,
  type FetchRun,
  type MasterJob,
  type RequestKind,
} from '../engine/fetchSaList';
import {
  DEFAULT_SETTINGS,
  loadCachedState,
  loadSettings,
  saveCachedState,
  saveSettings,
  type FetchSettings,
} from '../cache';
import { createState, dashboardReducer, masterName, selectRetryJobs, type DashboardState } from '../model';
import type { PageMaster } from '../pageData';

export type LogTone = 'ok' | 'retry' | 'fail' | 'info';
export type LogEntry = { id: number; at: number; tone: LogTone; text: string };
/** names = quick first view (names only); full / retry = details (sellers, prices, status). */
export type RunMode = 'names' | 'full' | 'retry';
export type RunEnd = { outcome: 'done' | 'cancelled' | 'session-expired'; at: number; tookMs: number };

const MAX_LOG = 400;
const FLUSH_MS = 120;

const KIND_LABEL: Record<RequestKind, string> = {
  name: 'name',
  slaves: 'slave list',
  description: 'description',
  slave: 'slave',
};

export function useProductsDashboard(pageMasters: PageMaster[], listKey: string) {
  const masterIds = useMemo(() => pageMasters.map(master => master.id), [pageMasters]);
  const [state, dispatch] = useReducer(dashboardReducer, masterIds, createState);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState<RunMode | null>(null);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [lastRun, setLastRun] = useState<RunEnd | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [settings, setSettingsState] = useState<FetchSettings>(DEFAULT_SETTINGS);

  const runRef = useRef<FetchRun | null>(null);
  const stateRef = useRef<DashboardState>(state);
  stateRef.current = state;
  const saveOnNextStateRef = useRef(false);
  const logIdRef = useRef(0);

  // cache + settings
  useEffect(() => {
    let alive = true;
    void Promise.all([loadCachedState(listKey, masterIds), loadSettings()])
      .then(([cached, storedSettings]) => {
        if (!alive) return;
        if (cached) dispatch({ type: 'hydrate', state: cached });
        setSettingsState(storedSettings);
      })
      .catch(error => console.warn('[products dashboard] cache not loaded', error))
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [listKey, masterIds]);

  // a finished run is saved once its final state is rendered
  useEffect(() => {
    if (!saveOnNextStateRef.current) return;
    saveOnNextStateRef.current = false;
    void saveCachedState(listKey, masterIds, state).catch(error =>
      console.warn('[products dashboard] cache not saved', error),
    );
  }, [state, listKey, masterIds]);

  // stop a run when the page goes away
  useEffect(() => () => runRef.current?.cancel(), []);

  const setSettings = useCallback((next: FetchSettings) => {
    setSettingsState(next);
    void saveSettings(next);
  }, []);

  const start = useCallback(
    async (jobs: MasterJob[], mode: RunMode) => {
      if (runRef.current || jobs.length === 0) return;

      const startedAt = Date.now();
      const names = new Map(stateRef.current.masters.map(master => [master.id, masterName(master)]));
      const nameOf = (id: string) => names.get(id) || `SA ${id}`;
      const counts = new Map<string, { ok: number; failed: number; total: number }>();
      for (const job of jobs) {
        if (job.meta)
          counts.set(job.masterId, { ok: 0, failed: 0, total: job.slaveIds?.length ?? job.meta.slaves.length });
      }

      let pendingEvents: EngineEvent[] = [];
      let pendingLog: LogEntry[] = [];
      let flushTimer: ReturnType<typeof setTimeout> | null = null;

      const flush = () => {
        flushTimer = null;
        if (pendingEvents.length) dispatch({ type: 'engine', events: pendingEvents });
        if (pendingLog.length) {
          const entries = pendingLog.reverse();
          setLog(previous => [...entries, ...previous].slice(0, MAX_LOG));
        }
        pendingEvents = [];
        pendingLog = [];
      };

      const addLog = (tone: LogTone, text: string) => {
        pendingLog.push({ id: logIdRef.current++, at: Date.now(), tone, text });
      };

      const onEvent = (event: EngineEvent) => {
        pendingEvents.push(event);
        switch (event.type) {
          case 'name':
            if (event.result.ok) names.set(event.masterId, event.result.value);
            else addLog('fail', `${nameOf(event.masterId)} — name failed (${describeFailure(event.result.failure)})`);
            break;
          case 'meta':
            names.set(event.masterId, event.meta.name);
            counts.set(event.masterId, { ok: 0, failed: 0, total: event.meta.slaves.length });
            break;
          case 'meta-failed':
            addLog(
              'fail',
              `${nameOf(event.masterId)} — ${KIND_LABEL[event.kind]} failed (${describeFailure(event.failure)})`,
            );
            break;
          case 'retry': {
            const what = event.slave ? event.slave.username || event.slave.id : KIND_LABEL[event.kind];
            const { attempt, maxRetries, failure } = event.info;
            addLog(
              'retry',
              `${nameOf(event.masterId)} ${what} — retry ${attempt}/${maxRetries} (${describeFailure(failure)})`,
            );
            break;
          }
          case 'slave': {
            const count = counts.get(event.masterId);
            if (event.result.ok) {
              if (count) count.ok++;
            } else {
              if (count) count.failed++;
              const seller = event.slave.username || event.slave.id;
              addLog(
                'fail',
                `${nameOf(event.masterId)} ${seller} (${event.slave.id}) failed (${describeFailure(event.result.failure)})`,
              );
            }
            break;
          }
          case 'master-done': {
            const count = counts.get(event.masterId);
            if (!count) break;
            const sellers = `${count.ok}/${count.total} sellers`;
            addLog(
              count.failed ? 'fail' : 'ok',
              `${nameOf(event.masterId)} ${sellers}${count.failed ? `, ${count.failed} failed` : ''}`,
            );
            break;
          }
        }
        if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
      };

      if (mode === 'full') {
        dispatch({ type: 'reset', masterIds });
        setLog([]);
      }
      if (mode !== 'names') dispatch({ type: 'run-start', jobs });
      setRunning(mode);
      setRunStartedAt(startedAt);
      setLastRun(null);
      const startText = {
        names: `Loading names of ${jobs.length} products…`,
        full: `Fetching details of ${jobs.length} products…`,
        retry: `Retrying ${jobs.length} products…`,
      };
      addLog('info', startText[mode]);
      flush();

      const run = startFetchRun(jobs, { ...settings, namesOnly: mode === 'names', onEvent });
      runRef.current = run;

      let outcome: RunEnd['outcome'];
      try {
        outcome = await run.promise;
      } catch (error) {
        console.error('[products dashboard] run crashed', error);
        outcome = 'cancelled';
      }

      if (flushTimer) clearTimeout(flushTimer);
      const tookMs = Date.now() - startedAt;
      const seconds = Math.round(tookMs / 1000);
      if (outcome === 'cancelled') addLog('info', `Cancelled after ${seconds} s — fetched rows are kept`);
      else if (outcome === 'session-expired') addLog('fail', 'Session expired — log in to Prologistics again');
      else addLog('info', `${mode === 'names' ? 'Names loaded' : 'Finished'} in ${seconds} s`);
      flush();

      saveOnNextStateRef.current = true;
      dispatch({ type: 'run-end', at: Date.now(), kind: mode === 'names' ? 'names' : 'details' });
      runRef.current = null;
      setRunning(null);
      setRunStartedAt(null);
      setLastRun({ outcome, at: Date.now(), tookMs });
    },
    [masterIds, settings],
  );

  /** Quick first view: only the names that are not known yet. */
  const fetchNames = useCallback(
    () =>
      start(
        stateRef.current.masters
          .filter(master => !masterName(master))
          .map(master => ({ masterId: master.id, index: master.index })),
        'names',
      ),
    [start],
  );

  /** Details of every product; known names are not requested again. */
  const fetchAll = useCallback(
    () =>
      start(
        stateRef.current.masters.map(master => ({
          masterId: master.id,
          index: master.index,
          name: masterName(master) || undefined,
        })),
        'full',
      ),
    [start],
  );

  const retryFailed = useCallback(
    (onlyMasterId?: string) => start(selectRetryJobs(stateRef.current, onlyMasterId), 'retry'),
    [start],
  );

  const cancel = useCallback(() => runRef.current?.cancel(), []);

  return {
    state,
    ready,
    running,
    runStartedAt,
    lastRun,
    log,
    settings,
    setSettings,
    fetchNames,
    fetchAll,
    retryFailed,
    cancel,
  };
}
