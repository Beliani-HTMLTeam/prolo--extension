import type { Option } from '@/entrypoints/issue_list.content/options';
import type { Period } from '@/entrypoints/timestamp_filter.content/filters';
import type { Query } from './filters';

/** Who changed a value and when, as the native page writes it, with the link to all changes. */
export type Log = { text: string; url: string };

export type Approval = {
  /** Yes, No, Waiting…; '' while it is open. */
  text: string;
  log: string;
  /** Calendar file of the approved absence. */
  calendarUrl: string;
  /** What this account may answer; empty when it may not decide. */
  options: Option[];
  value: string;
};

export type ApprovalType = 'direct' | 'main';
export type Field = 'from' | 'to' | 'type' | 'comment';

export type Entry = {
  id: string;
  login: string;
  person: string;
  /** When it was applied for. */
  created: string;
  from: string;
  to: string;
  days: number | null;
  daysLeft: number | null;
  absenceDays: number | null;
  absenceYear: number | null;
  company: string;
  type: string;
  typeId: string;
  /** Background the native page gives the row: one colour per type. */
  color: string;
  approval: string;
  direct: Approval;
  main: Approval;
  comment: string;
  /** Entered to personnel files. */
  filed: string;
  logs: Record<'from' | 'to' | 'type', Log>;
  editable: Record<Field, boolean>;
  /** Cells of columns this page does not know, in the order of `Sheet.extraHeads`. */
  extra: string[];
};

export type Sheet = { entries: Entry[]; extraHeads: string[]; typeOptions: Option[] };

/** Lists of the filters. */
export type Lists = Record<
  'companies' | 'activeUsers' | 'inactiveUsers' | 'departments' | 'statuses' | 'types',
  Option[]
>;

/** The native row to apply for an absence. */
export type ApplyForm = {
  /** People this account may apply for; empty when only for itself. */
  users: Option[];
  user: string;
  person: string;
  companies: Option[];
  company: string;
  types: Option[];
};

export type Application = Period & { user: string; company: string; type: string };

export type SortKey =
  | 'person'
  | 'type'
  | 'from'
  | 'to'
  | 'days'
  | 'daysLeft'
  | 'absenceDays'
  | 'absenceYear'
  | 'company'
  | 'approval'
  | 'comment'
  | 'filed'
  | 'created';
export type Sort = { key: SortKey; descending: boolean };

/** Entries without a value stay at the end in both directions; equal ones follow their first day. */
export function sortEntries(entries: readonly Entry[], { key, descending }: Sort): Entry[] {
  const direction = descending ? -1 : 1;
  const isEmpty = (value: string | number | null) => value === null || value === '';
  return [...entries].sort((a, b) => {
    const [x, y] = [a[key], b[key]];
    if (x === y) return a.from.localeCompare(b.from) || a.id.localeCompare(b.id);
    if (isEmpty(x)) return 1;
    if (isEmpty(y)) return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * direction;
    return String(x).localeCompare(String(y)) * direction;
  });
}

const round = (value: number) => Math.round(value * 100) / 100;
export const sumDays = (entries: readonly Entry[]) => round(entries.reduce((sum, { days }) => sum + (days ?? 0), 0));

export type Grouping = 'none' | 'person' | 'type';
export type Group = { key: string; label: string; entries: Entry[]; days: number };

/** Sorted entries in groups; the order inside a group stays. */
export function groupEntries(entries: readonly Entry[], grouping: Grouping): Group[] {
  if (grouping === 'none') return [{ key: '', label: '', entries: [...entries], days: sumDays(entries) }];
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    // two people can have the same name
    const key = grouping === 'person' ? `${entry.person}\n${entry.login}` : entry.type;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => ({
      key,
      label: (grouping === 'person' ? items[0].person : items[0].type) || 'Not set',
      entries: items,
      days: sumDays(items),
    }));
}

export const countPeople = (entries: readonly Entry[]) =>
  new Set(entries.map(({ login, person }) => login || person)).size;

export const isDeclined = ({ approval }: Entry) => approval === 'No';
export const isWaiting = ({ approval }: Entry) => approval === 'Waiting';

/** Days per type, declined ones left out. */
export function getTypeTotals(entries: readonly Entry[]): { type: string; color: string; days: number }[] {
  return groupEntries(
    entries.filter(entry => !isDeclined(entry)),
    'type',
  )
    .map(({ label, days, entries: [first] }) => ({ type: label, color: first.color, days }))
    .sort((a, b) => b.days - a.days);
}

/** The counters of a row are the state after it, so the row with the last first day has the newest ones. */
export const getLatest = (entries: readonly Entry[]): Entry | undefined =>
  sortEntries(
    entries.filter(entry => entry.daysLeft !== null && !isDeclined(entry)),
    { key: 'from', descending: false },
  ).at(-1);

export const isAway = (entry: Entry, day: string) => !isDeclined(entry) && entry.from <= day && entry.to >= day;

const DAY_MS = 86_400_000;
const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

/** Where a range lies inside the period, in percent; null when it is outside. */
export function getSpan(range: Period, period: Period): { left: number; width: number } | null {
  const start = toDay(period.from);
  const length = toDay(period.to) - start + 1;
  const from = Math.max(toDay(range.from) - start, 0);
  const to = Math.min(toDay(range.to) - start + 1, length);
  // NaN (no date) is not greater either
  return to > from ? { left: (from / length) * 100, width: ((to - from) / length) * 100 } : null;
}

/** First days of the months of a long period, of the weeks of a short one, the first day of the period included. */
export function getTicks({ from, to }: Period): string[] {
  const length = toDay(to) - toDay(from) + 1;
  const ticks: string[] = [];
  for (let day = toDay(from); day <= toDay(to); day++) {
    const date = new Date(day * DAY_MS);
    const isTick = length > 62 ? date.getUTCDate() === 1 : length > 14 ? date.getUTCDay() === 1 : true;
    if (isTick || ticks.length === 0) ticks.push(date.toISOString().slice(0, 10));
  }
  return ticks;
}

export type Change = { field: Field; value: string };

/**
 * Changed fields in an order the server can take one by one: a range that moves to later days gets its end first, so
 * the start is never after the end in between.
 */
export function getChanges(entry: Entry, next: Record<Field, string>): Change[] {
  const current: Record<Field, string> = {
    from: entry.from,
    to: entry.to,
    type: entry.typeId,
    comment: entry.comment.trim(),
  };
  const order: Field[] = next.from > entry.to ? ['to', 'from', 'type', 'comment'] : ['from', 'to', 'type', 'comment'];
  return order
    .filter(field => entry.editable[field] && next[field].trim() !== current[field])
    .map(field => ({ field, value: next[field].trim() }));
}

export const readField = (entry: Entry, field: Field) => (field === 'type' ? entry.typeId : entry[field]);

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
export const isSaved = (entry: Entry, { field, value }: Change) =>
  normalize(readField(entry, field)) === normalize(value);

/** Filters under which a changed entry is still listed, whatever was changed. */
export function widenQuery(query: Query, days: readonly string[]): Query {
  const all = [query.from, query.to, ...days].filter(Boolean).sort();
  return { ...query, from: all[0], to: all[all.length - 1], statuses: [], types: [] };
}
