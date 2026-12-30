import { shiftPeriod, type Period } from '@/entrypoints/timestamp_filter.content/filters';

/** Filters of the page, in the same address format as the native form, so both pages open each other's links. */

export type Query = Period & {
  company: string;
  activeUsers: string[];
  inactiveUsers: string[];
  departments: string[];
  /** Approval: Yes, Waiting, No… */
  statuses: string[];
  /** Vacation, sickness… */
  types: string[];
};

export const EMPTY_QUERY: Query = {
  from: '',
  to: '',
  company: '',
  activeUsers: [],
  inactiveUsers: [],
  departments: [],
  statuses: [],
  types: [],
};

/** What the native form sends for "All". */
const ALL_USERS = '';
const ALL = '0';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** null when the address holds no filters. */
export function parseSearch(search: string): Query | null {
  const params = new URLSearchParams(search);
  if (!params.has('date_from') && !params.has('date_to')) return null;
  const date = (name: string) => {
    const value = params.get(name)?.trim() ?? '';
    return ISO_DATE.test(value) ? value : '';
  };
  const many = (name: string, all: string) =>
    [...params]
      .filter(([key, value]) => key.replace(/\[\d*\]$/, '') === name && value !== '' && value !== all)
      .map(([, value]) => value);
  return {
    from: date('date_from'),
    to: date('date_to'),
    company: params.get('company_id')?.trim() ?? '',
    activeUsers: many('active_user', ALL_USERS),
    inactiveUsers: many('inactive_user', ALL_USERS),
    departments: many('dep', ''),
    statuses: many('status', ALL),
    types: many('absence', ALL),
  };
}

export function toSearch(query: Query): string {
  const params = new URLSearchParams({ date_from: query.from, date_to: query.to, company_id: query.company });
  const add = (name: string, values: string[], all: string | null) => {
    for (const value of values) params.append(name, value);
    if (values.length === 0 && all !== null) params.append(name, all);
  };
  add('active_user[]', query.activeUsers, ALL_USERS);
  add('inactive_user[]', query.inactiveUsers, ALL_USERS);
  add('dep[]', query.departments, null);
  add('status[]', query.statuses, ALL);
  add('absence[]', query.types, ALL);
  params.append('filter', 'Filter');
  return `?${params}`;
}

/** Days `months` away from the month of `iso`; day 0 is the last one of the month before. */
const monthDay = (iso: string, months: number, day: number) => {
  const [year, month] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, day)).toISOString().slice(0, 10);
};

const yearOf = (year: number): Period => ({ from: `${year}-01-01`, to: `${year}-12-31` });

export function getPresets(today: string): { id: string; label: string; period: Period }[] {
  const month = (offset: number): Period => ({ from: monthDay(today, offset, 1), to: monthDay(today, offset + 1, 0) });
  const year = Number(today.slice(0, 4));
  return [
    { id: 'today', label: 'Today', period: { from: today, to: today } },
    { id: 'previous', label: 'Previous month', period: month(-1) },
    { id: 'month', label: 'This month', period: month(0) },
    { id: 'next', label: 'Next month', period: month(1) },
    { id: 'year', label: 'This year', period: yearOf(year) },
    { id: 'nextYear', label: 'Next year', period: yearOf(year + 1) },
  ];
}

/** The period before or after. Whole years stay whole years, also around a leap year. */
export function movePeriod(period: Period, step: 1 | -1): Period {
  const year = Number(period.from.slice(0, 4));
  const whole = yearOf(year);
  return period.from === whole.from && period.to === whole.to ? yearOf(year + step) : shiftPeriod(period, step);
}
