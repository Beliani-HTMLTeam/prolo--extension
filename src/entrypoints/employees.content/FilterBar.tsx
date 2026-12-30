import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import type { Lists } from './api';
import { getDefaultQuery, getQuickPeriods, usesPeriod, type Activity, type Query } from './filters';
import type { Permissions } from './model';
import styles from './employees.module.scss';

const ACTIVITIES: readonly { value: Activity; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'all', label: 'All' },
];

type FilterBarProps = {
  query: Query;
  lists: Lists | null;
  permissions: Permissions | undefined;
  /** Picked educations; only the education view has the data for them. */
  educations: string[];
  today: string;
  searchRef: React.RefObject<HTMLInputElement | null>;
  onChange: (change: Partial<Query>) => void;
  onEducations: (ids: string[]) => void;
};

export const FilterBar = ({
  query,
  lists,
  permissions,
  educations,
  today,
  searchRef,
  onChange,
  onEducations,
}: FilterBarProps) => {
  const multi = (label: string, options: Option[] | undefined, value: string[], change: (value: string[]) => void) => (
    <Picker label={label} multi options={options} value={value} onChange={change} />
  );
  const cleared: Query = { ...getDefaultQuery(today), view: query.view, from: query.from, to: query.to };
  const isFiltered = JSON.stringify(cleared) !== JSON.stringify(query) || educations.length > 0;

  return (
    <section className={base.filters} aria-label="Filters">
      <div className={base.filterRow}>
        <input
          ref={searchRef}
          type="search"
          className={base.search}
          placeholder="Search by name, login, department, position, phone, email…"
          aria-label="Search employees"
          value={query.text}
          onChange={event => onChange({ text: event.target.value })}
        />
        <div className={base.segments} role="group" aria-label="Activity">
          {ACTIVITIES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={query.activity === value}
              onClick={() => onChange({ activity: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={base.filterRow}>
        {multi('Department', lists?.departments, query.departmentIds, departmentIds => onChange({ departmentIds }))}
        {multi('Abbreviation', lists?.abbreviations, query.abbreviations, abbreviations => onChange({ abbreviations }))}
        {multi('Status', lists?.statuses, query.statusIds, statusIds => onChange({ statusIds }))}
        <Picker
          label="Company"
          options={lists?.companies}
          value={query.companyId ? [query.companyId] : []}
          onChange={([companyId = '']) =>
            onChange({ companyId, isMainCompany: companyId !== '' && query.isMainCompany })
          }
        />
        {query.companyId && (
          <label className={base.checkbox}>
            <input
              type="checkbox"
              checked={query.isMainCompany}
              onChange={event => onChange({ isMainCompany: event.target.checked })}
            />
            As main company
          </label>
        )}
        {query.view === 'educ' &&
          multi(
            'Has education',
            lists?.educations.map(({ id, name }) => ({ value: id, label: name })),
            educations,
            onEducations,
          )}
        {permissions?.export && (
          <>
            <label className={base.checkbox}>
              <input
                type="checkbox"
                checked={query.workingEmployees}
                onChange={event => onChange({ workingEmployees: event.target.checked })}
              />
              Working in the period
            </label>
            <label className={base.checkbox}>
              <input
                type="checkbox"
                checked={query.hiresTerminations}
                onChange={event => onChange({ hiresTerminations: event.target.checked })}
              />
              Hires and terminations
            </label>
          </>
        )}
        {isFiltered && (
          <button
            type="button"
            className={base.textButton}
            onClick={() => {
              onChange(cleared);
              onEducations([]);
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {usesPeriod(query) && (
        <div className={base.filterRow}>
          <input
            type="date"
            className={styles.date}
            aria-label="From"
            value={query.from}
            max={query.to || undefined}
            onChange={event => onChange({ from: event.target.value })}
          />
          <span className={base.muted}>to</span>
          <input
            type="date"
            className={styles.date}
            aria-label="To"
            value={query.to}
            min={query.from || undefined}
            onChange={event => onChange({ to: event.target.value })}
          />
          <div className={clsx(base.segments, shared.presets)} role="group" aria-label="Period">
            {getQuickPeriods(query.view, today).map(({ id, label, period }) => (
              <button
                key={id}
                type="button"
                aria-pressed={period.from === query.from && period.to === query.to}
                onClick={() => onChange(period)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
