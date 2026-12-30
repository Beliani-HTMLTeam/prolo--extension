import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import type { Run } from './hooks';
import { countRows, plural, type RowState } from './model';
import styles from './purge.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const STATES: Record<RowState, string> = {
  waiting: 'Waiting',
  running: 'Sending…',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
};

type ResultsProps = {
  run: Run;
  running: boolean;
  stopping: boolean;
  onStop: () => void;
  /** Sends the same job again to the shops that did not get it. */
  onRetry: (domains: string[]) => void;
};

export const Results = ({ run: { job, rows }, running, stopping, onStop, onRetry }: ResultsProps) => {
  const finished = countRows(rows, 'done', 'failed');
  const failed = countRows(rows, 'failed');
  const open = rows.filter(({ state }) => state === 'failed' || state === 'stopped').map(({ domain }) => domain);
  const isPurge = job.kind === 'purge';
  // a pattern has no page to open
  const page = job.paths.length === 1 && /^\/[\w\-./]*$/.test(job.paths[0]!) ? job.paths[0] : null;

  return (
    <section className={styles.results} aria-labelledby="prolo-purge-results">
      <div className={styles.cardHead}>
        <h2 id="prolo-purge-results">
          {isPurge ? 'Purge' : 'Count'} of {job.paths.length === 1 ? job.paths[0] : plural(job.paths.length, 'address')}
        </h2>
        {running ? (
          <button type="button" className={base.button} disabled={stopping} onClick={onStop}>
            {stopping ? 'Stopping…' : 'Stop'}
          </button>
        ) : (
          open.length > 0 && (
            <button type="button" className={base.button} onClick={() => onRetry(open)}>
              <Icon icon="mdi:refresh" width="15" height="15" />
              Try {plural(open.length, 'shop')} again
            </button>
          )
        )}
      </div>

      <div className={base.progress}>
        <div className={base.track}>
          <div
            className={clsx(base.bar, finished === rows.length && failed === 0 && base.barDone)}
            style={{ width: `${(finished / rows.length) * 100}%` }}
          />
        </div>
        <span role="status">
          {finished} of {plural(rows.length, 'shop')}
          {failed > 0 && `, ${failed} failed`}
        </span>
      </div>

      <div className={base.tableWrap}>
        <table className={clsx(base.table, styles.table)}>
          <thead>
            <tr>
              <th scope="col">Shop</th>
              <th scope="col">Status</th>
              <th scope="col">{isPurge ? 'Answer' : 'Count'}</th>
              <th scope="col">Time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ domain, state, note, finishedAt }) => (
              <tr key={domain}>
                <td>
                  {page ? (
                    <a href={`https://www.${domain}${page}`} target="_blank" rel="noreferrer" title="Open the page">
                      {domain}
                    </a>
                  ) : (
                    domain
                  )}
                </td>
                <td>
                  <span className={clsx(styles.status, styles[state])}>{STATES[state]}</span>
                </td>
                <td className={clsx(state === 'failed' && base.errorText)}>{note}</td>
                <td className={base.cellDate}>{finishedAt && timeFormat.format(finishedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!isPurge && !running && (
        <p className={base.muted}>
          The count is what Prologistics would purge. It also counts addresses that do not exist on the shop.
        </p>
      )}
    </section>
  );
};
