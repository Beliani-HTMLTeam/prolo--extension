/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { EMPTY_QUERY, getPresets, movePeriod, parseSearch, toSearch, type Query } from './filters';
import {
  getChanges,
  getLatest,
  getSpan,
  getTicks,
  getTypeTotals,
  groupEntries,
  isAway,
  isSaved,
  sortEntries,
  widenQuery,
  type Approval,
  type Entry,
} from './model';

const approval: Approval = { text: '', log: '', calendarUrl: '', options: [], value: '' };
const log = { text: '', url: '' };
const entry = (id: string, from: string, to: string, fields: Partial<Entry> = {}): Entry => ({
  id,
  login: 'anna',
  person: 'Anna',
  created: '2026-01-01 08:00:00',
  from,
  to,
  days: 1,
  daysLeft: null,
  absenceDays: null,
  absenceYear: null,
  company: '',
  type: 'Vacation',
  typeId: '13',
  color: '',
  approval: 'Yes',
  direct: approval,
  main: approval,
  comment: '',
  filed: '',
  logs: { from: log, to: log, type: log },
  editable: { from: true, to: true, type: true, comment: true },
  extra: [],
  ...fields,
});

describe('address', () => {
  const query: Query = {
    ...EMPTY_QUERY,
    from: '2026-01-01',
    to: '2026-12-31',
    company: '37',
    activeUsers: ['anna', 'jan'],
    departments: ['126'],
    statuses: ['Old and not approved'],
    types: ['13', '4'],
  };

  test('survives a round trip', () => expect(parseSearch(toSearch(query))).toEqual(query));

  test('without filters it is what the native form sends', () => {
    const search = toSearch({ ...EMPTY_QUERY, from: '2026-01-01', to: '2026-12-31' });
    expect(decodeURIComponent(search)).toBe(
      '?date_from=2026-01-01&date_to=2026-12-31&company_id=&active_user[]=&inactive_user[]=&status[]=0&absence[]=0&filter=Filter',
    );
    expect(parseSearch(search)).toEqual({ ...EMPTY_QUERY, from: '2026-01-01', to: '2026-12-31' });
  });

  test('is null without a period', () => expect(parseSearch('?x=1')).toBeNull());
});

describe('periods', () => {
  const find = (id: string, today: string) => getPresets(today).find(preset => preset.id === id)?.period;

  test('months around the turn of the year', () => {
    expect(find('next', '2026-12-30')).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(find('previous', '2027-01-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  test('whole years stay whole around a leap year', () => {
    expect(movePeriod({ from: '2027-01-01', to: '2027-12-31' }, 1)).toEqual({ from: '2028-01-01', to: '2028-12-31' });
    expect(movePeriod({ from: '2028-01-01', to: '2028-12-31' }, 1)).toEqual({ from: '2029-01-01', to: '2029-12-31' });
  });
});

describe('entries', () => {
  const list = [
    entry('1', '2026-09-14', '2026-09-18', { days: 5, daysLeft: 10 }),
    entry('2', '2026-12-15', '2026-12-15', { daysLeft: 9 }),
    entry('3', '2026-09-07', '2026-09-11', { days: 5, daysLeft: 15 }),
    entry('4', '2026-12-20', '2026-12-20', { daysLeft: 8, approval: 'No' }),
    entry('5', '2026-12-08', '2026-12-08', { type: 'Day off' }),
  ];

  test('empty values stay last in both directions', () => {
    const ids = (descending: boolean) => sortEntries(list, { key: 'daysLeft', descending }).map(({ id }) => id);
    expect(ids(false)).toEqual(['4', '2', '1', '3', '5']);
    expect(ids(true)).toEqual(['3', '1', '2', '4', '5']);
  });

  test('days left come from the last entry that was not declined', () => expect(getLatest(list)?.id).toBe('2'));

  test('totals leave declined entries out', () => {
    expect(getTypeTotals(list).map(({ type, days }) => [type, days])).toEqual([
      ['Vacation', 11],
      ['Day off', 1],
    ]);
  });

  test('two people of the same name are two groups', () => {
    const groups = groupEntries([list[0], entry('6', '2026-01-01', '2026-01-01', { login: 'anna2' })], 'person');
    expect(groups.map(({ label }) => label)).toEqual(['Anna', 'Anna']);
  });

  test('away includes the first and the last day, not a declined absence', () => {
    expect(isAway(list[0], '2026-09-14')).toBe(true);
    expect(isAway(list[0], '2026-09-18')).toBe(true);
    expect(isAway(list[0], '2026-09-19')).toBe(false);
    expect(isAway(list[3], '2026-12-20')).toBe(false);
  });
});

describe('timeline', () => {
  const period = { from: '2026-01-01', to: '2026-01-10' };

  test('cuts bars at the period', () => {
    expect(getSpan({ from: '2025-12-30', to: '2026-01-02' }, period)).toEqual({ left: 0, width: 20 });
    expect(getSpan({ from: '2026-01-10', to: '2026-02-01' }, period)).toEqual({ left: 90, width: 10 });
  });

  test('has no bar outside the period or without a date', () => {
    expect(getSpan({ from: '2026-02-01', to: '2026-02-02' }, period)).toBeNull();
    expect(getSpan({ from: '', to: '' }, period)).toBeNull();
  });

  test('marks the months of a year', () => {
    const ticks = getTicks({ from: '2026-01-01', to: '2026-12-31' });
    expect(ticks).toHaveLength(12);
    expect(ticks[11]).toBe('2026-12-01');
  });
});

describe('changes', () => {
  const before = entry('1', '2026-05-04', '2026-05-05', { comment: 'old' });
  const next = (fields: object) => ({ from: before.from, to: before.to, type: '13', comment: 'old', ...fields });

  test('nothing changed', () => expect(getChanges(before, next({ comment: ' old ' }))).toEqual([]));

  test('the end goes first when the range moves to later days', () => {
    const fields = (from: string, to: string) => getChanges(before, next({ from, to })).map(({ field }) => field);
    expect(fields('2026-06-01', '2026-06-02')).toEqual(['to', 'from']);
    expect(fields('2026-04-01', '2026-04-02')).toEqual(['from', 'to']);
  });

  test('fields the account may not change are never sent', () => {
    const locked = { ...before, editable: { from: false, to: false, type: false, comment: true } };
    expect(getChanges(locked, next({ from: '2026-01-01', comment: 'new' }))).toEqual([
      { field: 'comment', value: 'new' },
    ]);
  });

  test('is saved when the page shows the value', () => {
    expect(isSaved({ ...before, comment: 'a\n b' }, { field: 'comment', value: 'a b' })).toBe(true);
    expect(isSaved(before, { field: 'type', value: '4' })).toBe(false);
  });

  test('the row is looked up without filters it may have left', () => {
    const query = {
      ...EMPTY_QUERY,
      from: '2026-05-01',
      to: '2026-05-31',
      company: '37',
      statuses: ['No'],
      types: ['4'],
    };
    expect(widenQuery(query, ['2026-06-02', ''])).toEqual({
      ...query,
      to: '2026-06-02',
      statuses: [],
      types: [],
    });
  });
});
