import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import AppProviders from '@/components/app/AppProviders';
import Overlay from '@/components/overlay/Overlay';
import OverlayToggleButton from '@/components/overlay/OverlayToggleButton';
import TopBar from '@/components/overlay/TopBar';
import useOverlayVisibility from '@/hooks/useOverlayVisibility';
import { selectFailures, selectInactive, selectOutputRows, selectProgress } from '../model';
import { readListKey, readPageMasters } from '../pageData';
import { downloadJSON } from '../productUtils';
import DashboardHeader from './DashboardHeader';
import FetchProgress from './FetchProgress';
import ProductTable from './ProductTable';
import { FailedPanel, InactivePanel } from './SidePanels';
import { useProductsDashboard } from './useProductsDashboard';
import styles from './dashboard.module.scss';

const fallbackName = (id: string) => `SA ${id}`;

const ProductsDashboard = () => {
  const pageMasters = useMemo(() => readPageMasters(), []);
  const listKey = useMemo(() => readListKey(), []);
  const pageById = useMemo(() => new Map(pageMasters.map(master => [master.id, master])), [pageMasters]);

  const cookieKey = useMemo(() => `productsDashboard_${listKey.replace(/[^a-z0-9]/gi, '_').slice(0, 64)}`, [listKey]);
  const { visible, showOverlay, hideOverlay } = useOverlayVisibility(cookieKey, false);

  const {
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
  } = useProductsDashboard(pageMasters, listKey);
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null);

  const progress = useMemo(() => selectProgress(state), [state]);
  const failures = useMemo(() => selectFailures(state, fallbackName), [state]);
  const inactive = useMemo(() => selectInactive(state, fallbackName), [state]);
  const outputRows = useMemo(() => selectOutputRows(state), [state]);

  // only the names load on their own (one request per product); details wait for "Fetch details"
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!visible || !ready || autoStarted.current) return;
    autoStarted.current = true;
    if (!running && progress.namesDone < progress.mastersTotal) void fetchNames();
  }, [visible, ready, running, progress.namesDone, progress.mastersTotal, fetchNames]);

  const download = useCallback(() => {
    downloadJSON({ data: outputRows, name: 'products.json' });
    if (failures.length) toast.warning(`products.json saved without ${failures.length} missing rows`);
    else toast.success(`products.json saved — ${outputRows.length} rows`);
  }, [outputRows, failures.length]);

  const copy = useCallback(() => {
    navigator.clipboard.writeText(JSON.stringify(outputRows)).then(
      () =>
        failures.length
          ? toast.warning(`JSON copied without ${failures.length} missing rows`)
          : toast.success(`JSON copied — ${outputRows.length} rows`),
      () => toast.error('Could not copy to the clipboard'),
    );
  }, [outputRows, failures.length]);

  const select = useCallback((id: string) => setFocus({ id, nonce: Date.now() }), []);

  if (pageMasters.length === 0) return null;

  return (
    <>
      {!visible && <OverlayToggleButton onClick={showOverlay}>Products dashboard</OverlayToggleButton>}

      <Overlay visible={visible}>
        <TopBar onHide={hideOverlay} />

        <div className={styles.root}>
          <DashboardHeader
            productCount={pageMasters.length}
            rowCount={outputRows.length}
            fetchedAt={state.fetchedAt}
            running={running}
            lastRun={lastRun}
            progress={progress}
            failedCount={failures.length}
            inactiveCount={inactive.length}
            settings={settings}
            onSettings={setSettings}
            onFetch={() => void fetchAll()}
            onRetry={() => void retryFailed()}
            onCancel={cancel}
            onDownload={download}
            onCopy={copy}
          />

          <div className={styles.body}>
            <div className={styles.main}>
              <ProductTable
                masters={state.masters}
                pageById={pageById}
                running={running !== null}
                onRetry={id => void retryFailed(id)}
                focus={focus}
              />
            </div>

            <aside className={styles.side}>
              <FetchProgress
                progress={progress}
                running={running}
                runStartedAt={runStartedAt}
                lastRun={lastRun}
                hasDetails={Boolean(state.fetchedAt)}
                log={log}
              />
              <FailedPanel
                items={failures}
                running={running !== null}
                onRetry={id => void retryFailed(id)}
                onSelect={select}
              />
              <InactivePanel items={inactive} onSelect={select} />
            </aside>
          </div>
        </div>
      </Overlay>
    </>
  );
};

const App = () => (
  <AppProviders>
    <ProductsDashboard />
  </AppProviders>
);

export default App;
