/** Filters of the page, in the same address format as the native form, so both pages open each other's links. */

export type Query = {
  from: string;
  to: string;
  company: string;
  departments: string[];
  activeUser: string;
  inactiveUser: string;
  place: string;
  statuses: string[];
  approvals: string[];
  ip: string;
  device: string;
  deviceExact: boolean;
  breakDone: string;
};

export const EMPTY_QUERY: Query = {
  from: '',
  to: '',
  company: '',
  departments: [],
  activeUser: '',
  inactiveUser: '',
  place: '',
  statuses: [],
  approvals: [],
  ip: '',
  device: '',
  deviceExact: false,
  breakDone: '',
};

/** What the native form sends for "All". */
const ALL_IDS = '-1';
const ALL_IPS = '0';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** null when the address holds no filters. */
export function parseSearch(search: string): Query | null {
  const params = new URLSearchParams(search);
  if (!params.has('date_from') && !params.has('date_to')) return null;
  const one = (name: string) => params.get(name)?.trim() ?? '';
  const many = (name: string, all: string) =>
    [...params]
      .filter(([key, value]) => key.replace(/\[\d*\]$/, '') === name && value && value !== all)
      .map(([, v]) => v);
  const date = (name: string) => (ISO_DATE.test(one(name)) ? one(name) : '');
  return {
    from: date('date_from'),
    to: date('date_to'),
    company: one('company_id'),
    departments: many('dep', ''),
    activeUser: one('active_user'),
    inactiveUser: one('inactive_user'),
    place: one('working_place_id'),
    statuses: many('status_ids', ALL_IDS),
    approvals: many('approval_status', ALL_IDS),
    ip: one('ip_filter') === ALL_IPS ? '' : one('ip_filter'),
    device: one('os_filter'),
    deviceExact: params.has('os_filter_strict'),
    breakDone: one('total_break_time_achieved'),
  };
}

/** Fields as the native form names and fills them. */
export function toFormValues(query: Query): [name: string, values: string[]][] {
  const orAll = (values: string[], all: string) => (values.length > 0 ? values : [all]);
  return [
    ['date_from', [query.from]],
    ['date_to', [query.to]],
    ['company_id', [query.company]],
    ['dep[]', orAll(query.departments, '')],
    ['active_user', [query.activeUser]],
    ['inactive_user', [query.inactiveUser]],
    ['working_place_id', [query.place]],
    ['status_ids[]', orAll(query.statuses, ALL_IDS)],
    ['approval_status[]', orAll(query.approvals, ALL_IDS)],
    ['ip_filter', [query.ip || ALL_IPS]],
    ['os_filter', [query.device]],
    ['os_filter_strict', query.deviceExact ? ['1'] : []],
    ['total_break_time_achieved', [query.breakDone]],
  ];
}

export function toSearch(query: Query): string {
  const params = new URLSearchParams();
  for (const [name, values] of toFormValues(query)) for (const value of values) params.append(name, value);
  params.append('filter', 'Filter');
  return `?${params}`;
}

/** Why the period cannot be loaded, or null. */
export const getPeriodProblem = ({ from, to }: Pick<Query, 'from' | 'to'>): string | null => {
  // a year that is still being typed is a valid date for the browser: 0002, 0020, 0202
  if (from < '2000' || to < '2000') return 'Choose a period.';
  return from > to ? 'The first day is after the last one.' : null;
};

// dates: ISO strings, counted in UTC so that no clock change can move a day

const DAY_MS = 86_400_000;
const toUtc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => toIso(toUtc(iso) + days * DAY_MS);
/** First (`day` 1) or last (`day` 0 of the next month) days, months counted from the month of `iso`. */
const monthDay = (iso: string, months: number, day: number) => {
  const date = new Date(toUtc(iso));
  return toIso(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, day));
};

export const todayIso = (now = new Date()) =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-');

export type Period = { from: string; to: string };

export const getPresets = (today: string): { id: string; label: string; period: Period }[] => [
  { id: 'today', label: 'Today', period: { from: today, to: today } },
  { id: 'yesterday', label: 'Yesterday', period: { from: addDays(today, -1), to: addDays(today, -1) } },
  { id: 'last7', label: 'Last 7 days', period: { from: addDays(today, -6), to: today } },
  { id: 'last30', label: 'Last 30 days', period: { from: addDays(today, -29), to: today } },
  { id: 'month', label: 'This month', period: { from: monthDay(today, 0, 1), to: today } },
  { id: 'previous', label: 'Previous month', period: { from: monthDay(today, -1, 1), to: monthDay(today, 0, 0) } },
];

/** The period before or after: whole months move by a month, anything else by its own length. */
export function shiftPeriod({ from, to }: Period, step: 1 | -1): Period {
  if (from === monthDay(from, 0, 1) && to === monthDay(from, 1, 0)) {
    return { from: monthDay(from, step, 1), to: monthDay(from, step + 1, 0) };
  }
  const days = (toUtc(to) - toUtc(from)) / DAY_MS + 1;
  return { from: addDays(from, step * days), to: addDays(to, step * days) };
}
