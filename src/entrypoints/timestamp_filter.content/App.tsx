import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { decide, saveComment, saveEvent, saveEventTime, saveTime } from './api';
import { EditDialog, type Change } from './EditDialog';
import { FilterBar } from './FilterBar';
import {
  addDays,
  EMPTY_QUERY,
  getPeriodProblem,
  getPresets,
  parseSearch,
  todayIso,
  toSearch,
  type Query,
} from './filters';
import { useLists, useSheet } from './hooks';
import {
  countDays,
  errorText,
  formatDay,
  formatDuration,
  getCutOff,
  getOpenDiff,
  getTimeResult,
  groupStamps,
  parseDuration,
  sortStamps,
  type Approval,
  type ApprovalType,
  type Grouping,
  type Sheet,
  type Sort,
  type SortKey,
  type Stamp,
} from './model';
import { findTools, syncNativeForm } from './native';
import { isOwnPage, parseCompany } from './parse';
import { Diff, StampTable, type Edit } from './StampTable';
import styles from './timestamps.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Accounts that see only themselves start with this month; for all others that could be hundreds of people. */
function getInitialQuery(): Query {
  const opened = parseSearch(window.location.search);
  const company = opened?.company || parseCompany(document);
  if (opened) return { ...opened, company };
  const month = getPresets(todayIso()).find(({ id }) => id === 'month')!.period;
  return { ...EMPTY_QUERY, company, ...(isOwnPage(document) && month) };
}

type AppProps = { onClassic: () => void };

const App = ({ onClassic }: AppProps) => {
  const [query, setQuery] = useState<Query>(() => getInitialQuery());
  const [sort, setSort] = useState<Sort | null>(null);
  const [grouping, setGrouping] = useStored<Grouping>('timestamps.grouping', 'week');
  const [allColumns, setAllColumns] = useStored('timestamps.allColumns', false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [tools] = useState(findTools);

  const { lists, update: updateLists } = useLists(query);
  const { sheet, stale, loading, error, updatedAt, refresh } = useSheet(query, loaded => {
    updateLists(loaded.lists);
    // the address follows what is shown: reload, bookmark and the classic page open the same
    window.history.replaceState(window.history.state, '', toSearch(query));
  });

  const today = todayIso();
  const problem = getPeriodProblem(query);
  const stamps = useMemo(() => sheet?.stamps ?? [], [sheet]);
  const groups = useMemo(() => groupStamps(sortStamps(stamps, sort), grouping), [stamps, sort, grouping]);

  const change = (next: Partial<Query>) => setQuery(current => ({ ...current, ...next }));
  const changeSort = (key: SortKey) =>
    setSort(current =>
      current?.key !== key ? { key, descending: false } : current.descending ? null : { key, descending: true },
    );

  /** Loads the page again and gives the row as the server has it now. */
  const reread = async (stamp: Stamp): Promise<Stamp | undefined> => {
    const next = await refresh();
    if (!next) throw new Error('Sent, but the page could not be loaded again. Refresh it before trying once more.');
    return next.stamps.find(({ id }) => id === stamp.id);
  };

  const save = async (target: Edit, { kind, value }: Change) => {
    const { stamp } = target;
    const day = formatDay(stamp.from.date);
    const refused = new Error('The server did not take the change. You may not have the rights for it.');

    if (target.kind === 'time') {
      const { stampId } = target.field === 'time_from' ? stamp.from : stamp.to;
      await saveTime(target.field, stampId, value);
      const result = getTimeResult(stamp, await reread(stamp), target.field, value);
      if (result === 'refused') {
        throw new Error('The server did not take this time. Start and end of all stamps of a day must fit together.');
      }
      if (result === 'saved') toast.success(`${day}: ${value} saved`);
      else if (result === 'requested') toast.success(`${day}: ${value} requested from your supervisor`);
      else toast.warning(`${day}: sent, but the row no longer matches the filters. Check it without them.`);
      return;
    }

    if (target.kind === 'comment') await saveComment(stamp.id, value);
    else if (kind === 'eventTime') await saveEventTime(stamp.id, target.event, value);
    else await saveEvent(stamp.id, target.event, value);

    const after = await reread(stamp);
    if (!after) {
      toast.warning(`${day}: sent, but the row no longer matches the filters. Check it without them.`);
      return;
    }
    const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
    const isSaved =
      target.kind === 'comment'
        ? normalize(after.comment) === normalize(value)
        : kind === 'eventTime'
          ? after.events.some(({ time }) => parseDuration(time) === parseDuration(value))
          : value
            ? after.events.some(event => event.value === value)
            : !after.events.some(event => event.value === target.event.value);
    if (!isSaved) throw refused;
    toast.success(`${day}: ${target.kind} saved`);
  };

  const onDecide = async (stamp: Stamp, type: ApprovalType, approval: Approval, approve: boolean) => {
    const what = `the time change of ${stamp.person} on ${formatDay(stamp.from.date, true)}`;
    if (!window.confirm(`${approve ? 'Approve' : 'Decline'} ${what}?`)) return;
    setBusy(current => new Set([...current, stamp.key]));
    try {
      await decide(approval.stampId, type, approve);
      const after = await reread(stamp);
      const expected = approve ? 'Yes' : 'No';
      if (!after) toast.warning('Sent, but the row no longer matches the filters. Check it without them.');
      else if (after[type].text === expected || after.approval === expected) {
        toast.success(`${approve ? 'Approved' : 'Declined'}: ${stamp.person}, ${formatDay(stamp.from.date)}`);
      } else toast.error('The server did not take the decision. You may not have the rights for it.');
    } catch (reason) {
      toast.error(errorText(reason));
    } finally {
      setBusy(current => new Set([...current].filter(key => key !== stamp.key)));
    }
  };

  const cutOff = sheet && !stale ? getCutOff(sheet, query.from, addDays) : null;
  const people = new Set(stamps.map(({ login }) => login)).size;

  return (
    <div className={clsx(base.page, styles.page)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Time stamps</h1>
          <p aria-live="polite">{getSubtitle({ problem, sheet, stale, loading, error, people })}</p>
        </div>
        <select
          aria-label="Group rows"
          title="Group rows"
          value={grouping}
          onChange={event => setGrouping(event.target.value as Grouping)}
        >
          <option value="none">Not grouped</option>
          <option value="week">Grouped by week</option>
          <option value="person">Grouped by person</option>
        </select>
        {tools.map(({ label, press }) => (
          <button
            key={label}
            type="button"
            className={base.button}
            disabled={!!problem}
            onClick={() => {
              syncNativeForm(query);
              press();
            }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={base.button}
          disabled={loading || !!problem}
          title={updatedAt ? `Updated at ${timeFormat.format(updatedAt)}` : undefined}
          onClick={() => void refresh()}
        >
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(loading && base.spin)} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <ThemeButton className={base.button} />
        <button type="button" className={base.button} onClick={onClassic}>
          Classic page
        </button>
      </header>

      <FilterBar query={query} lists={lists} today={today} onChange={change} />

      {error && !loading && (
        <div className={base.error} role="alert">
          <span>{error}</span>
          <button type="button" className={base.button} disabled={!!problem} onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      )}
      {cutOff && (
        <p className={styles.hint} role="status">
          <Icon icon="mdi:information-outline" width="16" height="16" />
          Prologistics shows this account no stamps before {formatDay(cutOff, true)}, so the period starts later than
          you asked.
        </p>
      )}

      {problem && !sheet && <p className={base.empty}>{problem}</p>}
      {!problem && !sheet && !error && (
        <div className={base.skeletons} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} />
          ))}
        </div>
      )}

      {sheet && (
        <div className={clsx(base.results, stale && base.stale)} aria-busy={stale && loading}>
          <Summary sheet={sheet} />
          {stamps.length > 0 ? (
            <>
              <StampTable
                groups={groups}
                stamps={stamps}
                extraHeads={sheet.extraHeads}
                allColumns={allColumns}
                sort={sort}
                busy={busy}
                onSort={changeSort}
                onEdit={setEdit}
                onDecide={(...decision) => void onDecide(...decision)}
              />
              <label className={clsx(base.checkbox, styles.columnsToggle)}>
                <input type="checkbox" checked={allColumns} onChange={event => setAllColumns(event.target.checked)} />
                Show columns without data
              </label>
            </>
          ) : (
            !stale && <p className={base.empty}>No time stamps match the filters.</p>
          )}
        </div>
      )}

      {edit && sheet && (
        <EditDialog
          edit={edit}
          needsRequest={sheet.needsRequest}
          eventOptions={sheet.eventOptions}
          onSave={save}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  );
};

type SubtitleProps = {
  problem: string | null;
  sheet: Sheet | null;
  stale: boolean;
  loading: boolean;
  error: string | null;
  people: number;
};

function getSubtitle({ problem, sheet, stale, loading, error, people }: SubtitleProps): string {
  if (problem) return problem;
  if (!sheet || stale) return error && !loading ? 'Not loaded' : 'Loading…';
  const [first] = sheet.stamps;
  if (!first) return 'No time stamps';
  return people > 1
    ? `${plural(sheet.stamps.length, 'row')}, ${plural(people, 'person').replace('persons', 'people')}`
    : [first.person, first.department, first.company].filter(Boolean).join(' · ');
}

const Summary = ({ sheet: { stamps, period, balances } }: { sheet: Sheet }) => {
  const openDiff = getOpenDiff(stamps);
  const [opening, closing] = balances;
  /** An open stamp counts as a missing day: tells the value without it. */
  const withoutOpen = (value: string) => {
    const seconds = parseDuration(value);
    if (openDiff === 0 || seconds === null) return null;
    return (
      <>
        <Diff value={formatDuration(seconds - openDiff)} /> without the open stamp
      </>
    );
  };
  if (!period && balances.length === 0) return null;
  return (
    <dl className={styles.summary}>
      {period && (
        <>
          <div>
            <dt>Worked in this period</dt>
            <dd>{period.worked}</dd>
            <dd className={styles.summaryNote}>{plural(countDays(stamps), 'day')}, absences included</dd>
          </div>
          <div>
            <dt>Difference in this period</dt>
            <dd>
              <Diff value={period.diff} />
            </dd>
            <dd className={styles.summaryNote}>{withoutOpen(period.diff)}</dd>
          </div>
        </>
      )}
      {opening && (
        <div>
          <dt>Balance on {formatDay(opening.date, true)}</dt>
          <dd>
            <Diff value={opening.diff} />
          </dd>
          <dd className={styles.summaryNote}>{opening.worked} worked in total</dd>
        </div>
      )}
      {closing && (
        <div>
          <dt>Balance on {formatDay(closing.date, true)}</dt>
          <dd>
            <Diff value={closing.diff} />
          </dd>
          <dd className={styles.summaryNote}>{withoutOpen(closing.diff) ?? `${closing.worked} worked in total`}</dd>
        </div>
      )}
    </dl>
  );
};

export default App;
