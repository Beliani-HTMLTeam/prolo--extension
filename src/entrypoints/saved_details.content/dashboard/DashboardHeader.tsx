import { useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import ActionButton from '@/components/Button';
import type { FetchSettings } from '../cache';
import type { Progress } from '../model';
import styles from './dashboard.module.scss';
import { formatDuration, relativeTime, useNow } from './time';
import type { RunEnd, RunMode } from './useProductsDashboard';

const CONCURRENCY_OPTIONS = [8, 16, 32, 64, 96, 128];
const RATE_OPTIONS = [20, 40, 80, 120, 200, 300];

const RUNNING_LABEL: Record<RunMode, string> = {
  names: 'loading names…',
  full: 'fetching details…',
  retry: 'retrying…',
};

const SettingsPopover = ({
  settings,
  onChange,
  disabled,
}: {
  settings: FetchSettings;
  onChange: (settings: FetchSettings) => void;
  disabled: boolean;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.popoverRoot}>
      <ActionButton label="" icon="mdi:tune-variant" onClick={() => setOpen(value => !value)} />
      {open && (
        <div className={styles.popoverPanel}>
          <label>
            Parallel requests
            <select
              value={settings.concurrency}
              disabled={disabled}
              onChange={event => onChange({ ...settings, concurrency: Number(event.target.value) })}
            >
              {CONCURRENCY_OPTIONS.map(value => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Max requests / second
            <select
              value={settings.ratePerSecond}
              disabled={disabled}
              onChange={event => onChange({ ...settings, ratePerSecond: Number(event.target.value) })}
            >
              {RATE_OPTIONS.map(value => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <p>
            On 429 / 5xx the whole queue pauses and continues with fewer parallel requests. Lower these if many requests
            fail.
          </p>
        </div>
      )}
    </div>
  );
};

type DashboardHeaderProps = {
  productCount: number;
  rowCount: number;
  fetchedAt?: number;
  running: RunMode | null;
  lastRun: RunEnd | null;
  progress: Progress;
  failedCount: number;
  inactiveCount: number;
  settings: FetchSettings;
  onSettings: (settings: FetchSettings) => void;
  onFetch: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onDownload: () => void;
  onCopy: () => void;
};

const DashboardHeader = ({
  productCount,
  rowCount,
  fetchedAt,
  running,
  lastRun,
  progress,
  failedCount,
  inactiveCount,
  settings,
  onSettings,
  onFetch,
  onRetry,
  onCancel,
  onDownload,
  onCopy,
}: DashboardHeaderProps) => {
  const now = useNow(30_000);
  const busy = running !== null;
  const hasRows = rowCount > 0;
  const hasFailures = failedCount > 0;
  const hasDetails = Boolean(fetchedAt);
  // output only at the end of a details run
  const showOutput = hasDetails && !busy && hasRows;
  const showStats = hasDetails || (busy && running !== 'names');

  return (
    <div className={styles.header}>
      <div className={styles.headerTop}>
        <div className={styles.titleBlock}>
          <h1>Products</h1>
          <div className={styles.subtitle}>
            <span>{productCount} products in this SA list</span>
            {busy ? (
              <span>{RUNNING_LABEL[running]}</span>
            ) : fetchedAt ? (
              <span title={new Date(fetchedAt).toLocaleString()}>details fetched {relativeTime(fetchedAt, now)}</span>
            ) : (
              <span>details not fetched yet</span>
            )}
            {lastRun && !busy && <span>took {formatDuration(lastRun.tookMs)}</span>}
          </div>
        </div>

        <div className={styles.headerActions}>
          {busy ? (
            <ActionButton label="Cancel" icon="mdi:stop" variant="ghost" onClick={onCancel} />
          ) : (
            <>
              <ActionButton
                label={hasDetails ? 'Refetch details' : 'Fetch details'}
                icon={hasDetails ? 'mdi:refresh' : 'mdi:cloud-download-outline'}
                variant={hasDetails ? undefined : 'primary'}
                onClick={onFetch}
              />
              {hasFailures && hasDetails && (
                <ActionButton
                  label={`Retry failed (${failedCount})`}
                  icon="mdi:reload"
                  variant="ghost"
                  onClick={onRetry}
                />
              )}
            </>
          )}
          <SettingsPopover settings={settings} onChange={onSettings} disabled={busy} />
          {showOutput && (
            <>
              <ActionButton label="Copy JSON" icon="mdi:content-copy" onClick={onCopy} />
              {hasFailures ? (
                <>
                  <span className={styles.warning}>
                    <Icon icon="mdi:alert-outline" width="14" height="14" />
                    {failedCount} missing
                  </span>
                  <ActionButton label="Download anyway" icon="mdi:download" variant="ghost" onClick={onDownload} />
                </>
              ) : (
                <ActionButton
                  label="Download products.json"
                  icon="mdi:download"
                  variant="primary"
                  onClick={onDownload}
                />
              )}
            </>
          )}
        </div>
      </div>

      {lastRun?.outcome === 'session-expired' && !busy && (
        <div className={styles.banner}>
          <Icon icon="mdi:login" width="16" height="16" />
          Prologistics session expired. Log in again in another tab, then use Retry failed.
        </div>
      )}

      {showStats && (
        <div className={styles.statStrip}>
          <div className={styles.stat}>
            <strong>
              {progress.mastersDone}/{progress.mastersTotal}
            </strong>
            <span>products</span>
          </div>
          <div className={clsx(styles.stat, styles.statOk)}>
            <strong>{rowCount}</strong>
            <span>rows ok</span>
          </div>
          <div className={clsx(styles.stat, hasFailures && styles.statFail)}>
            <strong>{failedCount}</strong>
            <span>failed / missing</span>
          </div>
          <div className={clsx(styles.stat, inactiveCount > 0 && styles.statWarn)}>
            <strong>{inactiveCount}</strong>
            <span>with inactive</span>
          </div>
          <div className={styles.stat}>
            <strong>{progress.skipped}</strong>
            <span title="Other sellers and Beliani markets outside our shops: never fetched">skipped sellers</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardHeader;
