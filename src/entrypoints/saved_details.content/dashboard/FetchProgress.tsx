import { Icon } from '@iconify/react';
import clsx from 'clsx';
import type { Progress } from '../model';
import styles from './dashboard.module.scss';
import { formatDuration, useNow } from './time';
import type { LogEntry, LogTone, RunEnd, RunMode } from './useProductsDashboard';

const TONE_ICON: Record<LogTone, string> = {
  ok: 'mdi:check-circle',
  retry: 'mdi:reload',
  fail: 'mdi:close-circle',
  info: 'mdi:information',
};

const time = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

type FetchProgressProps = {
  progress: Progress;
  running: RunMode | null;
  runStartedAt: number | null;
  lastRun: RunEnd | null;
  /** A details run has finished at least once (else the bar shows the names). */
  hasDetails: boolean;
  log: LogEntry[];
};

const FetchProgress = ({ progress, running, runStartedAt, lastRun, hasDetails, log }: FetchProgressProps) => {
  const { namesDone, mastersDone, mastersTotal, slavesDone, slavesTotal, slavesTotalFinal, retrying, failed, skipped } =
    progress;
  const busy = running !== null;
  const now = useNow(1000, busy);
  const namesView = running === 'names' || (!busy && !hasDetails);

  // until every slave list is known, the master count is the honest measure
  const ratio = namesView
    ? mastersTotal
      ? namesDone / mastersTotal
      : 0
    : slavesTotalFinal && slavesTotal > 0
      ? slavesDone / slavesTotal
      : mastersTotal
        ? mastersDone / mastersTotal
        : 0;
  const finished = !busy && ratio >= 1 && failed === 0;

  const elapsedMs = busy && runStartedAt ? now - runStartedAt : (lastRun?.tookMs ?? null);
  // estimate only once there is something to extrapolate from
  const etaMs = busy && elapsedMs !== null && ratio > 0.05 && ratio < 1 ? (elapsedMs * (1 - ratio)) / ratio : null;

  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <h2>
          <Icon icon={busy ? 'mdi:loading' : 'mdi:pulse'} className={clsx(busy && styles.spin)} />
          Live feed
        </h2>
        <div className={styles.cardHeaderMeta}>
          {elapsedMs !== null && (
            <span className={styles.timer} title={busy ? 'Time since the fetch started' : 'Last run took'}>
              <Icon icon="mdi:timer-outline" width="14" height="14" />
              {formatDuration(elapsedMs)}
              {etaMs !== null && <span className={styles.muted}>· ~{formatDuration(etaMs)} left</span>}
            </span>
          )}
          <span className={styles.percent}>{Math.round(ratio * 100)}%</span>
        </div>
      </div>

      <div className={styles.cardBody}>
        <div className={styles.progressTrack}>
          <div
            className={clsx(styles.progressFill, finished && styles.progressDone)}
            style={{ width: `${Math.min(100, ratio * 100)}%` }}
          />
        </div>
        <div className={styles.progressText}>
          {namesView ? (
            <span>
              names{' '}
              <b>
                {namesDone}/{mastersTotal}
              </b>
              {!busy && <> · details not fetched yet</>}
            </span>
          ) : (
            <>
              <span>
                masters{' '}
                <b>
                  {mastersDone}/{mastersTotal}
                </b>
              </span>
              <span>
                · slaves{' '}
                <b>
                  {slavesDone}/{slavesTotal}
                  {slavesTotalFinal ? '' : '+'}
                </b>
              </span>
              {retrying > 0 && <span>· {retrying} retrying</span>}
              {failed > 0 && <span>· {failed} failed</span>}
              {skipped > 0 && (
                <span title="Other sellers and Beliani markets outside our shops are never fetched">
                  · {skipped} skipped
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {log.length > 0 && (
        <ul className={styles.log}>
          {log.map(entry => (
            <li key={entry.id} className={clsx(styles.logItem, styles[`tone-${entry.tone}`])}>
              <Icon icon={TONE_ICON[entry.tone]} width="12" height="12" />
              <span className={styles.logTime}>{time(entry.at)}</span>
              <span>{entry.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default FetchProgress;
