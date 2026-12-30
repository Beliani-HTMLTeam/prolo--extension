/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  addDays,
  EMPTY_QUERY,
  getPeriodProblem,
  getPresets,
  parseSearch,
  shiftPeriod,
  todayIso,
  toSearch,
  type Query,
} from './filters';
import {
  countDays,
  formatDuration,
  getCutOff,
  getOpenDiff,
  getTimeResult,
  getWeek,
  groupStamps,
  parseDuration,
  sortStamps,
  sumDurations,
  type Sheet,
  type Stamp,
  type TimeCell,
} from './model';

const cell = (date: string, time: string, fields: Partial<TimeCell> = {}): TimeCell => ({
  stampId: '1',
  date,
  time,
  requested: null,
  note: '',
  ...fields,
});

const stamp = (id: string, date: string, fields: Partial<Stamp> = {}): Stamp => ({
  key: id,
  id,
  login: 'anna',
  person: 'Anna',
  department: '',
  company: '',
  weekday: '',
  from: cell(date, '08:00:00'),
  to: cell(date, '16:00:00'),
  events: [],
  comment: '',
  canComment: true,
  absence: '',
  color: '',
  worked: '08:00:00',
  diff: '00:00:00',
  breakTime: '',
  breakSum: '',
  breakDiff: '',
  approval: '',
  direct: { text: '', log: '', canDecide: false, stampId: id },
  main: { text: '', log: '', canDecide: false, stampId: id },
  supervisors: { direct: '', main: '' },
  extra: [],
  ...fields,
});

describe('address', () => {
  test('reads a native address, "All" is no filter', () => {
    const native =
      '?date_from=2026-12-01&date_to=2026-12-30&company_id=37&dep%5B%5D=&active_user=&inactive_user=&working_place_id=&status_ids%5B%5D=-1&approval_status%5B%5D=-1&ip_filter=0&os_filter=&total_break_time_achieved=&filter=Filter';
    const query = { ...EMPTY_QUERY, from: '2026-12-01', to: '2026-12-30', company: '37' };
    expect(parseSearch(native)).toEqual(query);
    expect(toSearch(query)).toBe(native);
  });

  test('gives the same filters back', () => {
    const query: Query = {
      from: '2026-12-01',
      to: '2026-12-31',
      company: '37',
      departments: ['126', '7'],
      activeUser: 'anna',
      inactiveUser: 'bob',
      place: '-1',
      statuses: ['4', '13'],
      approvals: ['Waiting'],
      ip: '2',
      device: 'Win & Mac',
      deviceExact: true,
      breakDone: 'no',
    };
    expect(parseSearch(toSearch(query))).toEqual(query);
  });

  test('a bare address has no filters, a broken date is empty', () => {
    expect(parseSearch('')).toBeNull();
    expect(parseSearch('?date_from=1.12.2026&date_to=2026-12-30')?.from).toBe('');
  });
});

describe('periods', () => {
  test('presets', () => {
    const presets = Object.fromEntries(getPresets('2026-12-30').map(({ id, period }) => [id, period]));
    // as filled in by the native buttons on that day
    expect(presets.last7).toEqual({ from: '2026-12-24', to: '2026-12-30' });
    expect(presets.last30).toEqual({ from: '2026-12-01', to: '2026-12-30' });
    expect(presets.previous).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(getPresets('2027-01-15').find(({ id }) => id === 'previous')?.period).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  test('whole months move by a month, the rest by its length', () => {
    expect(shiftPeriod({ from: '2027-01-01', to: '2027-01-31' }, 1)).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(shiftPeriod({ from: '2027-01-01', to: '2027-01-31' }, -1)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(shiftPeriod({ from: '2026-12-30', to: '2026-12-30' }, 1)).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(shiftPeriod({ from: '2026-12-24', to: '2026-12-30' }, -1)).toEqual({ from: '2026-12-17', to: '2026-12-23' });
  });

  test('problems', () => {
    expect(getPeriodProblem({ from: '', to: '2026-12-30' })).toBe('Choose a period.');
    expect(getPeriodProblem({ from: '0202-12-01', to: '2026-12-30' })).toBe('Choose a period.');
    expect(getPeriodProblem({ from: '2026-12-31', to: '2026-12-30' })).toContain('after');
    expect(getPeriodProblem({ from: '2026-12-30', to: '2026-12-30' })).toBeNull();
  });

  test('today is the local day', () => {
    expect(todayIso(new Date(2026, 11, 5, 0, 5))).toBe('2026-12-05');
  });
});

describe('durations', () => {
  test('there and back', () => {
    for (const text of ['-00:10:51', '151:46:07', '1696:15:13', '00:00:00']) {
      expect(formatDuration(parseDuration(text)!)).toBe(text);
    }
    expect(parseDuration('+00:15')).toBe(900);
    expect(formatDuration(80, true)).toBe('+00:01:20');
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('00:75:00')).toBeNull();
  });

  test('sums skip rows without a value', () => {
    expect(formatDuration(sumDurations(['00:01:00', '', '-00:03:30']))).toBe('-00:02:30');
  });

  test('an open stamp counts as a missing day, an absence without end does not', () => {
    const open = stamp('2', '2026-12-30', { to: cell('', ''), worked: '00:00:00', diff: '-08:00:00' });
    const absence = stamp('', '2026-12-29', { to: cell('', ''), diff: '-01:00:00' });
    expect(getOpenDiff([stamp('1', '2026-12-28'), open, absence])).toBe(-8 * 3600);
  });
});

describe('rows', () => {
  const monday = stamp('1', '2026-12-28', { diff: '00:05:00' });
  const tuesday = stamp('2', '2026-12-29', { diff: '-00:02:00' });
  const morning = stamp('3', '2026-12-30', { diff: '' });

  test('sorts by value, empty ones last in both directions', () => {
    const ids = (descending: boolean) =>
      sortStamps([morning, monday, tuesday], { key: 'diff', descending }).map(({ id }) => id);
    expect(ids(false)).toEqual(['2', '1', '3']);
    expect(ids(true)).toEqual(['1', '2', '3']);
  });

  test('weeks belong to the year of their Thursday', () => {
    expect(getWeek('2026-12-30').key).toBe('2026-53');
    expect(getWeek('2027-01-03').key).toBe('2026-53');
    expect(getWeek('2027-01-04').key).toBe('2027-01');
    expect(getWeek('2026-12-07').label).toBe('Week 50, 7 Dec – 13 Dec');
  });

  test('groups keep the order of the rows and are in order themselves', () => {
    const january = stamp('4', '2027-01-05');
    const groups = groupStamps([january, tuesday, monday], 'week');
    expect(groups.map(({ stamps }) => stamps.map(({ id }) => id))).toEqual([['2', '1'], ['4']]);
    expect(groups[0].diff).toBe(180);
    expect(groupStamps([], 'none')).toEqual([]);
  });

  test('two stamps of a day are one day', () => {
    expect(countDays([monday, { ...monday, id: '9' }, tuesday, { ...tuesday, login: 'bob' }])).toBe(3);
  });
});

describe('server answers', () => {
  const sheet = (...dates: string[]): Sheet => ({
    stamps: [],
    extraHeads: [],
    period: null,
    balances: dates.map(date => ({ date, worked: '', diff: '' })),
    eventOptions: [],
    needsRequest: true,
  });

  test('a shortened period is told by the opening balance', () => {
    expect(getCutOff(sheet('2026-10-30', '2026-12-30'), '2026-01-01', addDays)).toBe('2026-10-31');
    expect(getCutOff(sheet('2026-11-30', '2026-12-30'), '2026-12-01', addDays)).toBeNull();
    expect(getCutOff(sheet(), '2026-12-01', addDays)).toBeNull();
  });

  test('result of a changed time', () => {
    const before = stamp('1', '2026-12-28');
    const after = (time: string, requested: string | null, approval = '') =>
      stamp('1', '2026-12-28', { from: cell('2026-12-28', time, { requested }), approval });
    const result = (next: Stamp | undefined) => getTimeResult(before, next, 'time_from', '07:30:00');
    expect(result(after('07:30:00', null))).toBe('saved');
    expect(result(after('08:00:00', '07:30:00', 'Waiting'))).toBe('requested');
    expect(result(after('08:00:00', 'requested'))).toBe('requested');
    expect(result(after('08:00:00', null))).toBe('refused');
    expect(result(undefined)).toBe('gone');
  });
});
