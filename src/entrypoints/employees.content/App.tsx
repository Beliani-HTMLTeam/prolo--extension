import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { todayIso } from '@/entrypoints/timestamp_filter.content/filters';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { openForm, saveEducations, saveInactive, saveMonitored } from './api';
import { EducationDialog } from './dialogs';
import { EmployeeTable, type RowActions } from './EmployeeTable';
import { FilterBar } from './FilterBar';
import {
  getProblem,
  parseSearch,
  toExportFields,
  toListBody,
  toPrintFields,
  toSearch,
  VIEWS,
  type PrintType,
  type Query,
} from './filters';
import { useEmployees, useLists, usePeople } from './hooks';
import {
  countStatuses,
  getInactiveProblem,
  searchEmployees,
  sortEmployees,
  type EducationChange,
  type Employee,
  type EmployeeList,
  type Sort,
  type SortKey,
} from './model';
import { HoverCard } from './PersonCell';
import { VacationCalendar } from './VacationCalendar';
import styles from './employees.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const countFormat = new Intl.NumberFormat('en-GB');
/** Statuses offered as buttons; the filter has them all. */
const MAX_CHIPS = 9;

const App = ({ onClassic }: { onClassic: () => void }) => {
  const today = todayIso();
  const [query, setQuery] = useState<Query>(() => parseSearch(window.location.search));
  const [sort, setSort] = useStored<Sort>('employees.sort', { key: 'id', descending: false });
  const [educationIds, setEducationIds] = useState<string[]>([]);
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [edited, setEdited] = useState<Employee | null>(null);
  const [copied, setCopied] = useState<readonly string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  const lists = useLists();
  const people = usePeople();
  const { list, view, stale, loading, error, updatedAt, refresh } = useEmployees(query);
  const problem = getProblem(query);
  const permissions = list?.permissions;

  const change = (next: Partial<Query>) => setQuery(current => ({ ...current, ...next }));

  // the address follows the filters: reload, bookmark and the classic page open the same
  const search = toSearch(query);
  useEffect(() => {
    if (window.location.search === search) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + search);
  }, [search]);

  // like the native page: the browser's own search would miss the rows that are not rendered yet
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const input = searchRef.current;
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyF' || !input) return;
      // a second press opens the browser's search
      if (document.activeElement === input || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // typing stays quick while thousands of rows are searched
  const text = useDeferredValue(query.text);
  const employees = useMemo(() => list?.employees ?? [], [list]);
  const byId = useMemo(() => new Map(employees.map(employee => [employee.id, employee])), [employees]);
  const found = useMemo(() => {
    const matches = searchEmployees(employees, text);
    if (view !== 'educ' || educationIds.length === 0) return matches;
    return matches.filter(({ educations }) => educationIds.every(id => educations[id]?.checked));
  }, [employees, text, view, educationIds]);
  const statuses = useMemo(() => countStatuses(found), [found]);
  const { statusIds } = query;
  const shown = useMemo(
    () =>
      sortEmployees(statusIds.length > 0 ? found.filter(({ statusId }) => statusIds.includes(statusId)) : found, sort),
    [found, statusIds, sort],
  );
  const listKey = [JSON.stringify(toListBody(query)), text, statusIds.join(), educationIds.join()].join('|');

  const changeSort = (key: SortKey) => setSort({ key, descending: sort.key === key && !sort.descending });

  /** Runs a change of one employee, loads the list again and checks there that the server took it. */
  const run = useCallback(
    async (
      employee: Employee,
      save: () => Promise<unknown>,
      isSaved: (employee: Employee | undefined) => boolean,
      done: string,
    ) => {
      setBusy(current => new Set(current).add(employee.id));
      try {
        await save();
        const next: EmployeeList | null = await refresh();
        if (!next) toast.warning(`${done}, but the list could not be loaded again to check it.`);
        else if (isSaved(next.employees.find(({ id }) => id === employee.id))) toast.success(done);
        else {
          toast.warning(
            `${employee.name}: Prologistics accepted the change, but its list does not show it. You may not have the rights for it.`,
          );
        }
      } finally {
        setBusy(current => new Set([...current].filter(id => id !== employee.id)));
      }
    },
    [refresh],
  );

  const actions = useMemo<RowActions>(() => {
    const report = (work: Promise<void>) => void work.catch(reason => toast.error(errorText(reason)));
    return {
      onMonitored: (employee, monitored) =>
        report(
          run(
            employee,
            () => saveMonitored(employee.id, monitored),
            next => next?.monitored === monitored,
            `${employee.name}: monitoring ${monitored ? 'on' : 'off'}`,
          ),
        ),
      onInactive: (employee, inactive) => {
        const reason = inactive ? getInactiveProblem(employee, todayIso()) : null;
        if (reason) return void toast.error(reason);
        if (!window.confirm(`Make ${employee.name} (${employee.id}) ${inactive ? 'inactive' : 'active'}?`)) return;
        report(
          run(
            employee,
            () => saveInactive(employee.id, inactive),
            // the employee leaves the list when it shows only the other ones
            next => !next || next.inactive === inactive,
            `${employee.name} is ${inactive ? 'inactive' : 'active'} now`,
          ),
        );
      },
      onEducations: setEdited,
      onCopyEmail: email => setCopied(current => (current.includes(email) ? current : [...current, email])),
    };
  }, [run]);

  const saveEducation = (employee: Employee, changes: EducationChange[]) =>
    run(
      employee,
      () => saveEducations(employee.id, changes),
      next =>
        changes.every(item => {
          const state = next?.educations[item.id];
          return 'deleted' in item ? !state?.checked : !!state?.checked && state.date === item.date;
        }),
      `${employee.name}: educations saved`,
    );

  const copy = useCallback(async (emails: readonly string[]) => {
    try {
      await navigator.clipboard.writeText(emails.join(';'));
    } catch {
      toast.error('The browser did not allow copying.');
    }
  }, []);
  useEffect(() => {
    if (copied.length > 0) void copy(copied);
  }, [copied, copy]);

  const viewProps = { employees: shown, people: people.value, sort, listKey, today, onSort: changeSort };

  return (
    <div className={clsx(base.page, shared.page, styles.page)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Employees</h1>
          <p aria-live="polite">
            {problem ??
              (!list || stale
                ? error && !loading
                  ? 'Not loaded'
                  : 'Loading…'
                : shown.length === employees.length
                  ? `${countFormat.format(shown.length)} ${shown.length === 1 ? 'employee' : 'employees'}`
                  : `${countFormat.format(shown.length)} of ${countFormat.format(employees.length)} employees`)}
          </p>
        </div>
        <div className={base.segments} role="group" aria-label="View">
          {VIEWS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={query.view === value}
              onClick={() => change({ view: value })}
            >
              {label}
            </button>
          ))}
        </div>
        {permissions?.export && (
          <>
            <select
              className={styles.print}
              aria-label="Print"
              disabled={!!problem}
              value=""
              onChange={event => openForm('print', toPrintFields(event.target.value as PrintType, query))}
            >
              <option value="" disabled>
                Print…
              </option>
              <option value="list">Employee list</option>
              <option value="department">Department list</option>
              {permissions.seeAllEmployees && <option value="full">Employee full list</option>}
              <option value="short">Short list</option>
            </select>
            <button
              type="button"
              className={base.button}
              disabled={!!problem}
              onClick={() => openForm('exportCsv', toExportFields(query))}
            >
              Export to Excel
            </button>
          </>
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
      </header>

      <FilterBar
        query={query}
        lists={lists.value}
        permissions={permissions}
        educations={educationIds}
        today={today}
        searchRef={searchRef}
        onChange={change}
        onEducations={setEducationIds}
      />

      {lists.error && (
        <LoadError text={`The filter lists could not be loaded. ${lists.error}`} onRetry={() => void lists.reload()} />
      )}
      {people.error && (
        <LoadError text={`The photos could not be loaded. ${people.error}`} onRetry={() => void people.reload()} />
      )}
      {error && !loading && !problem && <LoadError text={error} onRetry={() => void refresh()} />}

      {!list && !error && !problem && (
        <div className={base.skeletons} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} />
          ))}
        </div>
      )}

      {list && (
        <div className={clsx(base.results, stale && base.stale)} aria-busy={stale && loading}>
          {statuses.length > 1 && (
            <div className={styles.chips} role="group" aria-label="Status">
              {statuses
                .filter(({ id }, index) => index < MAX_CHIPS || statusIds.includes(id))
                .map(({ id, label, color, count }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={statusIds.includes(id)}
                    onClick={() =>
                      change({
                        statusIds: statusIds.includes(id) ? statusIds.filter(item => item !== id) : [...statusIds, id],
                      })
                    }
                  >
                    {color && <span className={base.dot} style={{ background: color }} />}
                    {label} <strong>{count}</strong>
                  </button>
                ))}
            </div>
          )}

          {shown.length === 0 && !stale && <p className={base.empty}>No employees match the filters.</p>}
          {shown.length > 0 &&
            (view === 'vac' ? (
              <VacationCalendar {...viewProps} all={employees} days={list.days} />
            ) : (
              <EmployeeTable
                {...viewProps}
                view={view}
                permissions={list.permissions}
                educations={lists.value?.educations ?? []}
                busy={busy}
                actions={actions}
              />
            ))}
        </div>
      )}

      {copied.length > 0 && (
        <div className={base.bulkBar} role="status">
          <strong>
            {copied.length} {copied.length === 1 ? 'email' : 'emails'} copied
          </strong>
          <button type="button" className={base.button} onClick={() => void copy(copied)}>
            Copy again
          </button>
          <button
            type="button"
            className={base.textButton}
            onClick={() => {
              setCopied([]);
              void copy([]);
            }}
          >
            Clear clipboard
          </button>
        </div>
      )}

      <HoverCard employees={byId} people={people.value} />
      {edited && lists.value && (
        <EducationDialog
          employee={edited}
          educations={lists.value.educations}
          today={today}
          onSave={saveEducation}
          onClose={() => setEdited(null)}
        />
      )}
    </div>
  );
};

const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div className={base.error} role="alert">
    <span>{text}</span>
    <button type="button" className={base.button} onClick={onRetry}>
      Try again
    </button>
  </div>
);

export default App;
