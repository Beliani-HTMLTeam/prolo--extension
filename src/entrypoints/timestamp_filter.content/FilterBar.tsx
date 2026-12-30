import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { EMPTY_QUERY, getPeriodProblem, getPresets, shiftPeriod, type Period, type Query } from './filters';
import type { Lists } from './model';
import { readBillingPeriod } from './native';
import styles from './timestamps.module.scss';

type FilterBarProps = {
  query: Query;
  lists: Lists;
  today: string;
  onChange: (change: Partial<Query>) => void;
};

export const FilterBar = ({ query, lists, today, onChange }: FilterBarProps) => {
  const period: Period = { from: query.from, to: query.to };
  const canShift = !getPeriodProblem(period);

  const [device, setDevice] = useState(query.device);
  useEffect(() => setDevice(query.device), [query.device]);
  const applyDevice = () => device.trim() !== query.device && onChange({ device: device.trim() });

  const pickBilling = () => {
    const billing = readBillingPeriod();
    if (billing) onChange(billing);
    else toast.error('The billing period could not be read. Pick the days yourself.');
  };

  const single = (label: string, options: Option[], value: string, change: (value: string) => Partial<Query>) =>
    options.length > 0 && (
      <Picker
        label={label}
        options={options}
        value={value ? [value] : []}
        onChange={([next = '']) => onChange(change(next))}
      />
    );
  const multi = (label: string, options: Option[], value: string[], change: (value: string[]) => Partial<Query>) =>
    options.length > 0 && (
      <Picker label={label} multi options={options} value={value} onChange={next => onChange(change(next))} />
    );

  const isFiltered =
    JSON.stringify({ ...query, ...EMPTY_PERIOD }) !== JSON.stringify({ ...EMPTY_QUERY, company: query.company });

  return (
    <section className={base.filters} aria-label="Filters">
      <div className={base.filterRow}>
        <button
          type="button"
          className={clsx(base.button, styles.arrow)}
          aria-label="Previous period"
          title="Previous period"
          disabled={!canShift}
          onClick={() => onChange(shiftPeriod(period, -1))}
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
          className={clsx(base.button, styles.arrow)}
          aria-label="Next period"
          title="Next period"
          disabled={!canShift}
          onClick={() => onChange(shiftPeriod(period, 1))}
        >
          <Icon icon="mdi:chevron-right" width="16" height="16" />
        </button>
        <div className={clsx(base.segments, styles.presets)} role="group" aria-label="Period">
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
          <button type="button" onClick={pickBilling}>
            Billing period
          </button>
        </div>
      </div>

      <div className={base.filterRow}>
        {/* people and departments belong to a company */}
        {lists.companies.length > 1 && (
          <Picker
            label="Company"
            required
            options={lists.companies}
            value={query.company ? [query.company] : []}
            onChange={([company = '']) => onChange({ company, departments: [], activeUser: '', inactiveUser: '' })}
          />
        )}
        {multi('Department', lists.departments, query.departments, departments => ({ departments }))}
        {single('Active user', lists.activeUsers, query.activeUser, activeUser => ({ activeUser }))}
        {single('Inactive user', lists.inactiveUsers, query.inactiveUser, inactiveUser => ({ inactiveUser }))}
        {single('Working place', lists.places, query.place, place => ({ place }))}
        {multi('Status', lists.statuses, query.statuses, statuses => ({ statuses }))}
        {multi('Approval', lists.approvals, query.approvals, approvals => ({ approvals }))}
        {single('IP address', lists.ips, query.ip, ip => ({ ip }))}
        {single('Break time achieved', lists.breaks, query.breakDone, breakDone => ({ breakDone }))}
        <input
          type="search"
          className={styles.device}
          placeholder="Device log in"
          aria-label="Device log in"
          value={device}
          onChange={event => setDevice(event.target.value)}
          onBlur={applyDevice}
          onKeyDown={event => event.key === 'Enter' && applyDevice()}
        />
        <label className={base.checkbox}>
          <input
            type="checkbox"
            checked={query.deviceExact}
            onChange={event => onChange({ deviceExact: event.target.checked })}
          />
          Exact match
        </label>
        {isFiltered && (
          <button
            type="button"
            className={base.textButton}
            onClick={() => onChange({ ...EMPTY_QUERY, ...period, company: query.company })}
          >
            Clear filters
          </button>
        )}
      </div>
    </section>
  );
};

const EMPTY_PERIOD: Period = { from: '', to: '' };
