import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { getPeriodProblem, type Period } from '@/entrypoints/timestamp_filter.content/filters';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import { EMPTY_QUERY, getPresets, movePeriod, type Query } from './filters';
import type { Lists } from './model';

type FilterBarProps = {
  query: Query;
  lists: Lists;
  today: string;
  onChange: (change: Partial<Query>) => void;
};

export const FilterBar = ({ query, lists, today, onChange }: FilterBarProps) => {
  const period: Period = { from: query.from, to: query.to };
  const canShift = !getPeriodProblem(period);

  const multi = (label: string, options: Option[], value: string[], change: (value: string[]) => Partial<Query>) => (
    <Picker label={label} multi options={options} value={value} onChange={next => onChange(change(next))} />
  );
  // accounts that see only themselves have nobody to choose
  const hasPeople = lists.activeUsers.length > 1 || lists.inactiveUsers.length > 0;
  const isFiltered = JSON.stringify({ ...query, ...period }) !== JSON.stringify({ ...EMPTY_QUERY, ...period });

  return (
    <section className={base.filters} aria-label="Filters">
      <div className={base.filterRow}>
        <button
          type="button"
          className={clsx(base.button, shared.arrow)}
          aria-label="Previous period"
          title="Previous period"
          disabled={!canShift}
          onClick={() => onChange(movePeriod(period, -1))}
        >
          <Icon icon="mdi:chevron-left" width="16" height="16" />
        </button>
        <input
          type="date"
          aria-label="From"
          value={query.from}
          max={query.to || undefined}
          onChange={event => onChange({ from: event.target.value })}
        />
        <span className={base.muted}>to</span>
        <input
          type="date"
          aria-label="To"
          value={query.to}
          min={query.from || undefined}
          onChange={event => onChange({ to: event.target.value })}
        />
        <button
          type="button"
          className={clsx(base.button, shared.arrow)}
          aria-label="Next period"
          title="Next period"
          disabled={!canShift}
          onClick={() => onChange(movePeriod(period, 1))}
        >
          <Icon icon="mdi:chevron-right" width="16" height="16" />
        </button>
        <div className={clsx(base.segments, shared.presets)} role="group" aria-label="Period">
          {getPresets(today).map(({ id, label, period: preset }) => (
            <button
              key={id}
              type="button"
              aria-pressed={preset.from === query.from && preset.to === query.to}
              onClick={() => onChange(preset)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={base.filterRow}>
        {multi('Absence', lists.types, query.types, types => ({ types }))}
        {multi('Approval', lists.statuses, query.statuses, statuses => ({ statuses }))}
        {(hasPeople || query.activeUsers.length > 0) &&
          multi('Active users', lists.activeUsers, query.activeUsers, activeUsers => ({ activeUsers }))}
        {(hasPeople || query.inactiveUsers.length > 0) &&
          multi('Inactive users', lists.inactiveUsers, query.inactiveUsers, inactiveUsers => ({ inactiveUsers }))}
        {(hasPeople || query.departments.length > 0) &&
          multi('Department', lists.departments, query.departments, departments => ({ departments }))}
        {(hasPeople || query.company !== '') && (
          <Picker
            label="Company"
            options={lists.companies}
            value={query.company ? [query.company] : []}
            // people belong to a company
            onChange={([company = '']) => onChange({ company, activeUsers: [], inactiveUsers: [] })}
          />
        )}
        {isFiltered && (
          <button type="button" className={base.textButton} onClick={() => onChange({ ...EMPTY_QUERY, ...period })}>
            Clear filters
          </button>
        )}
      </div>
    </section>
  );
};
