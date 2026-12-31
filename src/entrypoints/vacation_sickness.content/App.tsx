import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { getPeriodProblem, todayIso } from '@/entrypoints/timestamp_filter.content/filters';
import { errorText, formatDay } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { ApplyDialog, EditDialog } from './dialogs';
import { EntryTable, plural } from './EntryTable';
import { FilterBar } from './FilterBar';
import { EMPTY_QUERY, getPresets, parseSearch, type Query } from './filters';
import { useApplyForm, useLists, useSheet } from './hooks';
import {
  countPeople,
  getLatest,
  getTypeTotals,
  groupEntries,
  isAway,
  isWaiting,
  sortEntries,
  type Application,
  type ApprovalType,
  type Change,
  type Entry,
  type Grouping,
  type Sheet,
  type Sort,
  type SortKey,
} from './model';
import { apply, approveAll, decide, exportRows, getOpenDecisions, saveChanges } from './native';
import { parseExports } from './parse';
import { Timeline } from './Timeline';
import styles from './vacation.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const NAMES: Record<ApprovalType, string> = { direct: 'direct supervisor', main: 'main supervisor' };

type View = 'list' | 'timeline';
type AppProps = { onClassic: () => void };

const App = ({ onClassic }: AppProps) => {
  const today = todayIso();
  const { form: applyForm, pickUser } = useApplyForm();
  // accounts that may apply only for themselves see only themselves; for all others a year could be hundreds of people
  const [query, setQuery] = useState<Query>(() => {
    const year = getPresets(today).find(({ id }) => id === 'year')!.period;
    return parseSearch(window.location.search) ?? { ...EMPTY_QUERY, ...(applyForm?.users.length === 0 && year) };
  });
  const [sort, setSort] = useState<Sort>({ key: 'from', descending: false });
  const [grouping, setGrouping] = useStored<Grouping>('vacation.grouping', 'none');
  const [view, setView] = useStored<View>('vacation.view', 'list');
  const [allColumns, setAllColumns] = useStored('vacation.allColumns', false);
  const [edited, setEdited] = useState<Entry | null>(null);
  const [applying, setApplying] = useState(false);
  const [marked, setMarked] = useState<string | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [exports] = useState(() => parseExports(document));
  const [mapping, setMapping] = useState('');
  const [exporting, setExporting] = useState(false);

  const lists = useLists(query.company);
  const { sheet, stale, loading, error, updatedAt, refresh } = useSheet(query);

  const problem = getPeriodProblem(query);
  const entries = useMemo(() => sheet?.entries ?? [], [sheet]);
  const groups = useMemo(() => groupEntries(sortEntries(entries, sort), grouping), [entries, sort, grouping]);
  // rows that are no longer shown are not exported
  const picked = useMemo(
    () => new Set(entries.map(({ id }) => id).filter(id => selection.has(id))),
    [entries, selection],
  );

  const change = (next: Partial<Query>) => setQuery(current => ({ ...current, ...next }));
  const changeSort = (key: SortKey) =>
    setSort(current => ({ key, descending: current.key === key && !current.descending }));

  const save = async (entry: Entry, changes: Change[]) => {
    try {
      await saveChanges(query, entry, changes);
      toast.success(`${entry.person}, ${formatDay(entry.from)}: saved`);
    } finally {
      // also after an error: the fields before it may be saved
      void refresh();
    }
  };

  const send = async (application: Application) => {
    try {
      await apply(application, applyForm?.users.length === 0);
      const { from, to } = application;
      const isListed = from <= query.to && to >= query.from;
      toast.success(`Applied, ${formatDay(from)} – ${formatDay(to)}${isListed ? '' : '. It is outside this period.'}`);
    } finally {
      void refresh();
    }
  };

  const run = async (ids: readonly string[], work: () => Promise<void>, done: string) => {
    setBusy(current => new Set([...current, ...ids]));
    try {
      await work();
      toast.success(done);
    } catch (reason) {
      toast.error(errorText(reason));
    } finally {
      await refresh();
      setBusy(current => new Set([...current].filter(id => !ids.includes(id))));
    }
  };

  const onDecide = (entry: Entry, type: ApprovalType, value: string) => {
    const label = entry[type].options.find(option => option.value === value)?.label ?? value;
    const what = `${entry.type} of ${entry.person}, ${formatDay(entry.from, true)} – ${formatDay(entry.to, true)}`;
    if (!window.confirm(`Answer "${label}" as ${NAMES[type]}?\n${what}`)) return;
    void run([entry.id], () => decide(query, entry, type, value), `${entry.person}: "${label}" saved`);
  };

  const onApproveAll = (type: ApprovalType, open: Entry[]) => {
    const names = open.slice(0, 10).map(({ person, type: kind, from }) => `${person}, ${kind}, ${formatDay(from)}`);
    if (open.length > names.length) names.push(`and ${open.length - names.length} more`);
    if (!window.confirm(`Approve ${plural(open.length, 'request')} as ${NAMES[type]}?\n\n${names.join('\n')}`)) return;
    const ids = open.map(({ id }) => id);
    void run(ids, () => approveAll(query, type, open), `${plural(open.length, 'request')} approved`);
  };

  const onExport = async () => {
    setExporting(true);
    try {
      await exportRows(query, picked, mapping);
      toast.success('Export started. The file comes as a download.');
    } catch (reason) {
      toast.error(errorText(reason));
    } finally {
      setExporting(false);
    }
  };

  const isCurrent = !!sheet && !stale;

  return (
    <div className={clsx(base.page, shared.page, styles.page)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Vacations and sickness</h1>
          <p aria-live="polite">{getSubtitle({ problem, sheet, stale, loading, error })}</p>
        </div>
        <div className={base.segments} role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            List
          </button>
          <button type="button" aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}>
            Timeline
          </button>
        </div>
        {view === 'list' && (
          <select
            aria-label="Group rows"
            title="Group rows"
            value={grouping}
            onChange={event => setGrouping(event.target.value as Grouping)}
          >
            <option value="none">Not grouped</option>
            <option value="person">Grouped by employee</option>
            <option value="type">Grouped by absence</option>
          </select>
        )}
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
        {applyForm && (
          <button type="button" className={base.primaryButton} onClick={() => setApplying(true)}>
            <Icon icon="mdi:plus" width="15" height="15" />
            Apply
          </button>
        )}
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

      {problem && !sheet && <p className={base.empty}>{problem}</p>}
      {!problem && !sheet && !error && (
        <div className={base.skeletons} aria-busy="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} />
          ))}
        </div>
      )}

      {sheet && (
        <div className={clsx(base.results, stale && base.stale)} aria-busy={stale && loading}>
          {entries.length > 0 && <Summary entries={entries} today={today} />}
          {isCurrent &&
            (['direct', 'main'] as const).map(type => {
              const open = getOpenDecisions(entries, type);
              return (
                open.length > 0 && (
                  <p key={type} className={shared.hint}>
                    <Icon icon="mdi:account-clock-outline" width="16" height="16" />
                    {plural(open.length, 'request')} without an answer from the {NAMES[type]}
                    <button
                      type="button"
                      className={base.textButton}
                      disabled={busy.size > 0}
                      onClick={() => onApproveAll(type, open)}
                    >
                      Approve all
                    </button>
                  </p>
                )
              );
            })}

          {entries.length === 0 && !stale && <p className={base.empty}>No absences match the filters.</p>}
          {entries.length > 0 && view === 'timeline' && !problem && (
            <Timeline
              entries={entries}
              period={query}
              today={today}
              onOpen={({ id }) => {
                setMarked(id);
                setView('list');
              }}
            />
          )}
          {entries.length > 0 && view === 'list' && (
            <>
              <EntryTable
                groups={groups}
                entries={entries}
                extraHeads={sheet.extraHeads}
                allColumns={allColumns}
                sort={sort}
                today={today}
                busy={busy}
                marked={marked}
                picked={exports.length > 0 ? picked : null}
                onPick={setSelection}
                onSort={changeSort}
                onEdit={setEdited}
                onDecide={onDecide}
              />
              <div className={styles.below}>
                <label className={clsx(base.checkbox, base.muted)}>
                  <input type="checkbox" checked={allColumns} onChange={event => setAllColumns(event.target.checked)} />
                  Show columns without data
                </label>
                {exports.length > 0 && (
                  <div className={styles.export}>
                    <select
                      aria-label="Export format"
                      value={mapping}
                      onChange={event => setMapping(event.target.value)}
                    >
                      <option value="">Export format…</option>
                      {exports.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={base.button}
                      disabled={!mapping || picked.size === 0 || exporting || !isCurrent}
                      title={picked.size === 0 ? 'Select the rows first' : undefined}
                      onClick={() => void onExport()}
                    >
                      {exporting ? 'Exporting…' : picked.size > 0 ? `Export ${plural(picked.size, 'row')}` : 'Export'}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {applying && applyForm && (
        <ApplyDialog form={applyForm} onPickUser={pickUser} onApply={send} onClose={() => setApplying(false)} />
      )}
      {edited && (
        <EditDialog
          entry={edited}
          typeOptions={sheet?.typeOptions ?? []}
          onSave={save}
          onClose={() => setEdited(null)}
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
};

function getSubtitle({ problem, sheet, stale, loading, error }: SubtitleProps): string {
  if (problem) return problem;
  if (!sheet || stale) return error && !loading ? 'Not loaded' : 'Loading…';
  const [first] = sheet.entries;
  if (!first) return 'No absences';
  const count = sheet.entries.length;
  const rows = `${count} ${count === 1 ? 'entry' : 'entries'}`;
  const people = countPeople(sheet.entries);
  return people > 1 ? `${rows}, ${people} people` : [first.person, first.company, rows].filter(Boolean).join(' · ');
}

const Summary = ({ entries, today }: { entries: Entry[]; today: string }) => {
  const isOnePerson = countPeople(entries) === 1;
  const latest = isOnePerson ? getLatest(entries) : undefined;
  const waiting = entries.filter(isWaiting);
  const away = [...new Set(entries.filter(entry => isAway(entry, today)).map(({ person }) => person))];
  const next = sortEntries(
    entries.filter(entry => entry.from > today && entry.approval !== 'No'),
    { key: 'from', descending: false },
  )[0];

  return (
    <dl className={shared.summary}>
      {latest && (
        <div>
          <dt>Vacation days left</dt>
          <dd>{latest.daysLeft}</dd>
          <dd className={shared.summaryNote}>after the entry of {formatDay(latest.from, true)}</dd>
        </div>
      )}
      <div>
        <dt>Days by absence</dt>
        <dd>
          <ul className={styles.totals}>
            {getTypeTotals(entries)
              .slice(0, 6)
              .map(({ type, color, days }) => (
                <li key={type}>
                  <span className={base.swatch} style={{ background: color }} />
                  {type} <strong>{days}</strong>
                </li>
              ))}
          </ul>
        </dd>
      </div>
      <div>
        <dt>Waiting for approval</dt>
        <dd>{waiting.length}</dd>
      </div>
      {isOnePerson ? (
        <div>
          <dt>Next absence</dt>
          <dd>{next ? formatDay(next.from) : 'None'}</dd>
          <dd className={shared.summaryNote}>{next ? next.type : 'in this period'}</dd>
        </div>
      ) : (
        <div>
          <dt>Away today</dt>
          <dd>{away.length}</dd>
          <dd className={shared.summaryNote} title={away.join(', ')}>
            {away.slice(0, 3).join(', ')}
            {away.length > 3 && ` +${away.length - 3}`}
          </dd>
        </div>
      )}
    </dl>
  );
};

export default App;
