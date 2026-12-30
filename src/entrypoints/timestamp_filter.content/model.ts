import type { Option } from '@/entrypoints/issue_list.content/options';

export type TimeField = 'time_from' | 'time_to';

export type TimeCell = {
  /** Stamp the time belongs to; '' when it cannot be changed (absences). */
  stampId: string;
  date: string;
  /** '' while the stamp is open. */
  time: string;
  /** Time waiting for the supervisor. */
  requested: string | null;
  /** Anything else the native cell shows (address, device…). */
  note: string;
};

export type EventItem = {
  eventId: string;
  field: string;
  value: string;
  label: string;
  /** `+00:15:00`, '' without an event. */
  time: string;
  canEdit: boolean;
  canEditTime: boolean;
  log: string;
};

export type ApprovalType = 'direct' | 'main';
export type Approval = { text: string; log: string; canDecide: boolean; stampId: string };

export type Stamp = {
  key: string;
  /** '' for absences, which have no stamp. */
  id: string;
  login: string;
  person: string;
  department: string;
  company: string;
  weekday: string;
  from: TimeCell;
  to: TimeCell;
  events: EventItem[];
  comment: string;
  canComment: boolean;
  absence: string;
  /** Background the native page gives the row. */
  color: string;
  worked: string;
  diff: string;
  breakTime: string;
  breakSum: string;
  breakDiff: string;
  approval: string;
  direct: Approval;
  main: Approval;
  supervisors: Record<ApprovalType, string>;
  /** Cells of columns this page does not know, in the order of `Sheet.extraHeads`. */
  extra: string[];
};

export type Total = { worked: string; diff: string };
export type Sheet = {
  stamps: Stamp[];
  extraHeads: string[];
  period: Total | null;
  /** Running totals up to a day: before the period and at its end. */
  balances: (Total & { date: string })[];
  eventOptions: Option[];
  /** Changing a time asks the supervisor instead of saving it. */
  needsRequest: boolean;
};

/** Lists of the filters. */
export type Lists = Record<
  | 'companies'
  | 'departments'
  | 'activeUsers'
  | 'inactiveUsers'
  | 'places'
  | 'statuses'
  | 'approvals'
  | 'ips'
  | 'breaks',
  Option[]
>;

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `-00:10:51`, `1696:15:13` → seconds. */
export function parseDuration(text: string): number | null {
  const match = /^([+-])?(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(text.trim());
  if (!match) return null;
  const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0);
  return match[1] === '-' && seconds > 0 ? -seconds : seconds;
}

export function formatDuration(seconds: number, signed = false): string {
  const total = Math.abs(seconds);
  const parts = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  const sign = seconds < 0 ? '-' : signed && seconds > 0 ? '+' : '';
  return sign + parts.map(part => String(part).padStart(2, '0')).join(':');
}

export const sumDurations = (texts: readonly string[]) =>
  texts.reduce((sum, text) => sum + (parseDuration(text) ?? 0), 0);

export const isOpen = (stamp: Stamp) => stamp.id !== '' && stamp.to.time === '';

/** An open stamp counts as a whole missing day until it is closed. */
export const getOpenDiff = (stamps: readonly Stamp[]) => sumDurations(stamps.filter(isOpen).map(({ diff }) => diff));

/**
 * First day the server is willing to show, when that is later than asked. Accounts that see only themselves get about
 * two months; the native page cuts the period without a word, only the date of the opening balance tells it.
 */
export function getCutOff(sheet: Sheet, from: string, addDays: (iso: string, days: number) => string): string | null {
  const opening = sheet.balances[0]?.date;
  if (!opening || sheet.balances.length < 2) return null;
  const first = addDays(opening, 1);
  return first > from ? first : null;
}

export const countDays = (stamps: readonly Stamp[]) =>
  new Set(stamps.map(({ login, from }) => `${login} ${from.date}`)).size;

export type SortKey =
  | 'day'
  | 'person'
  | 'department'
  | 'company'
  | 'from'
  | 'to'
  | 'event'
  | 'comment'
  | 'absence'
  | 'worked'
  | 'diff'
  | 'approval';
export type Sort = { key: SortKey; descending: boolean };

const SORT_VALUES: Record<SortKey, (stamp: Stamp) => string | number> = {
  day: ({ from }) => `${from.date} ${from.time}`,
  person: ({ person }) => person.toLowerCase(),
  department: ({ department }) => department.toLowerCase(),
  company: ({ company }) => company.toLowerCase(),
  from: ({ from }) => from.time,
  to: ({ to }) => to.time,
  event: ({ events }) => events.map(({ label }) => label.toLowerCase()).join(' '),
  comment: ({ comment }) => comment.toLowerCase(),
  absence: ({ absence }) => absence.toLowerCase(),
  worked: ({ worked }) => parseDuration(worked) ?? '',
  diff: ({ diff }) => parseDuration(diff) ?? '',
  approval: ({ approval }) => approval.toLowerCase(),
};

/** `null` keeps the order of the server. Rows without a value stay at the end in both directions. */
export function sortStamps(stamps: readonly Stamp[], sort: Sort | null): Stamp[] {
  if (!sort) return [...stamps];
  const read = SORT_VALUES[sort.key];
  const direction = sort.descending ? -1 : 1;
  return [...stamps].sort((a, b) => {
    const [x, y] = [read(a), read(b)];
    if (x === y) return 0;
    if (x === '') return 1;
    if (y === '') return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * direction;
    return String(x).localeCompare(String(y)) * direction;
  });
}

export type Grouping = 'none' | 'week' | 'person';
export type Group = { key: string; label: string; stamps: Stamp[]; worked: number; diff: number };

const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const isDay = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso);
export const formatDay = (iso: string, withYear = false) =>
  isDay(iso) ? (withYear ? longDay : shortDay).format(new Date(`${iso}T00:00:00Z`)) : iso;

/** ISO week: it belongs to the year of its Thursday. */
export function getWeek(iso: string): { key: string; label: string } {
  if (!isDay(iso)) return { key: '', label: 'No date' };
  const date = new Date(`${iso}T00:00:00Z`);
  const day = (date.getUTCDay() + 6) % 7;
  const at = (offset: number) => new Date(date.getTime() + (offset - day) * 86_400_000);
  const thursday = at(3);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * 86_400_000)) + 1;
  return {
    key: `${year}-${String(week).padStart(2, '0')}`,
    label: `Week ${week}, ${shortDay.format(at(0))} – ${shortDay.format(at(6))}`,
  };
}

/** Sorted stamps in groups; the order inside a group stays. */
export function groupStamps(stamps: readonly Stamp[], grouping: Grouping): Group[] {
  const groups = new Map<string, Omit<Group, 'worked' | 'diff'>>();
  for (const stamp of stamps) {
    const { key, label } =
      grouping === 'week'
        ? getWeek(stamp.from.date)
        : grouping === 'person'
          ? { key: `${stamp.person.toLowerCase()} ${stamp.login}`, label: stamp.person }
          : { key: '', label: '' };
    const group = groups.get(key) ?? { key, label, stamps: [] };
    group.stamps.push(stamp);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map(group => ({
      ...group,
      worked: sumDurations(group.stamps.map(({ worked }) => worked)),
      diff: sumDurations(group.stamps.map(({ diff }) => diff)),
    }));
}

export type TimeResult = 'saved' | 'requested' | 'refused' | 'gone';

/** What became of a changed time, read from the page loaded after it: the server answers 200 in any case. */
export function getTimeResult(before: Stamp, after: Stamp | undefined, field: TimeField, value: string): TimeResult {
  if (!after) return 'gone';
  const cell = (stamp: Stamp) => (field === 'time_from' ? stamp.from : stamp.to);
  if (cell(after).time === value) return 'saved';
  const { requested } = cell(after);
  if (requested && (requested === value || requested !== cell(before).requested)) return 'requested';
  return after.approval === 'Waiting' && before.approval !== 'Waiting' ? 'requested' : 'refused';
}
