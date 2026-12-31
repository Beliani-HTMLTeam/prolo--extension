/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { addToRanges, EMPTY_RANGE, findOld, getKeptCheck, getMonthAgo } from './oldSelection';
import { getSource, parseSearch, toListBody, toSearch } from './filters';
import {
  addPages,
  applyMove,
  DEFAULT_SORT,
  describeList,
  filterNewsletters,
  formatIds,
  getRange,
  isComplete,
  nextSort,
  PAGE_SIZE,
  planMove,
  readPage,
  sortNewsletters,
  type List,
} from './model';

const raw = (id: number, fields: object = {}) => ({
  id,
  old: 0,
  subject: `Subject ${id}`,
  seller: 'Beliani UK',
  smtp: '1.2.3.4',
  created_on: '2026-12-30 10:03:11',
  ...fields,
});
const rowsOf = (...items: object[]) => readPage({ rows: items, total: items.length }).rows;
const ids = (rows: readonly { id: number }[]) => rows.map(({ id }) => id);
const pageOf = (from: number, count: number, total: number) =>
  readPage({ rows: Array.from({ length: count }, (_, index) => raw(from - index)), total });

describe('address', () => {
  test('all sellers and active by default, also for "None" of the native page', () => {
    const query = { seller: '', status: 'active', text: '' } as const;
    expect(parseSearch('')).toEqual(query);
    expect(parseSearch('?seller=')).toEqual(query);
    expect(parseSearch('?seller=-1&old=7')).toEqual(query);
  });

  test('keeps the native format', () => {
    expect(toSearch(parseSearch(''))).toBe('?seller=');
    const search = '?seller=Beliani+UK&old=1&search=rugs';
    expect(parseSearch(search)).toEqual({ seller: 'Beliani UK', status: 'inactive', text: 'rugs' });
    expect(toSearch(parseSearch(search))).toBe(search);
  });

  test('the seller is sent only when the list is too long to filter here', () => {
    expect(getSource({ seller: 'Beliani', status: 'active', text: '' }).seller).toBe('');
    const source = getSource({ seller: 'Beliani', status: 'all', text: '' });
    expect(toListBody(source, 2, 500)).toEqual({ seller: 'Beliani', old: '2', page: 2, per_page: 500 });
  });
});

describe('list', () => {
  test('reads rows without the mail servers', () => {
    const [row] = rowsOf(raw(5, { old: 1, subject: null, seller: null }));
    expect(row).toEqual({
      id: 5,
      seller: '',
      subject: '',
      created: '2026-12-30 10:03:11',
      active: false,
      haystack: '5  ',
    });
  });

  test('adds pages without repeating a row', () => {
    const first = addPages(null, [pageOf(2000, PAGE_SIZE, 501)]);
    expect(isComplete(first)).toBe(false);
    const list = addPages(first, [readPage({ rows: [raw(1501), raw(1500)], total: 502 })]);
    expect(list.rows).toHaveLength(501);
    expect(isComplete(list)).toBe(true);
    expect(isComplete(addPages(null, [readPage({ rows: [], total: 0 })]))).toBe(true);
  });

  test('describes how much is loaded', () => {
    const part = addPages(null, [pageOf(2000, PAGE_SIZE, 36478)]);
    expect(describeList(part, 500, false)).toBe('500 of 36,478 newsletters loaded');
    expect(describeList(part, 3, true)).toBe('3 found, 500 of 36,478 newsletters searched…');
    const all = addPages(null, [pageOf(2000, 1, 1)]);
    expect(describeList(all, 1, false)).toBe('1 newsletter');
    expect(describeList(all, 0, true)).toBe('0 of 1 newsletter');
  });
});

describe('moving', () => {
  test('sends only what is on the other side: the server flips the state', () => {
    const active = rowsOf(raw(1), raw(2));
    expect(planMove([1, 3], false, active)).toEqual({ toggled: [1], already: [3] });
    expect(planMove([1, 3], true, active)).toEqual({ toggled: [3], already: [1] });
  });

  const result = { activeRows: rowsOf(raw(1)), moved: [2], already: [], failed: [] };

  test('active list becomes what the server has', () => {
    const list: List = { rows: rowsOf(raw(2), raw(1)), total: 2, nextPage: 1 };
    const next = applyMove(list, 'active', false, result);
    expect(ids(next?.rows ?? [])).toEqual([1]);
    expect(next && isComplete(next)).toBe(true);
  });

  test('list of all keeps the row with its new state', () => {
    const list: List = { rows: rowsOf(raw(2), raw(1)), total: 2, nextPage: 1 };
    expect(applyMove(list, 'all', false, result)?.rows.map(({ active }) => active)).toEqual([false, true]);
  });

  test('the next page of the inactive list starts earlier when rows have left it', () => {
    const list = addPages(null, [pageOf(1001, 500, 2000), pageOf(501, 500, 2000)]);
    const next = applyMove(list, 'inactive', true, { ...result, moved: [900] });
    expect(next).toMatchObject({ total: 1999, nextPage: 1 });
    expect(next?.rows).toHaveLength(999);
    // undo: the place of the returned rows is not known
    expect(applyMove(list, 'inactive', false, result)).toBeNull();
  });
});

describe('auto-select', () => {
  const kept = (ranges: { from: string; to: string }[]) => [1, 2, 3, 4, 5].filter(getKeptCheck(ranges));

  test('ranges in either direction, one ID alone, nothing for the rest', () => {
    expect(kept([{ from: '2', to: '4' }])).toEqual([2, 3, 4]);
    expect(kept([{ from: '4', to: ' 2 ' }])).toEqual([2, 3, 4]);
    expect(
      kept([
        { from: '3', to: '' },
        { from: '', to: '5' },
      ]),
    ).toEqual([3, 5]);
    expect(kept([EMPTY_RANGE, { from: 'x', to: '-1' }])).toEqual([]);
  });

  test('a click fills the first free field', () => {
    const first = addToRanges([EMPTY_RANGE], 9);
    expect(first).toEqual([{ from: '9', to: '' }]);
    const second = addToRanges(first, 5);
    expect(second).toEqual([{ from: '9', to: '5' }]);
    expect(addToRanges(second, 3)).toEqual([...second, { from: '3', to: '' }]);
  });

  test('a month ago never skips into the same month', () => {
    expect(getMonthAgo('2026-12-31')).toBe('2026-11-30');
    expect(getMonthAgo('2027-01-15')).toBe('2026-12-15');
    expect(getMonthAgo('2028-03-30')).toBe('2028-02-29');
  });

  test('selects what is older than the day, except for kept and undated ones', () => {
    const rows = rowsOf(
      raw(5, { created_on: '2026-11-30 00:00:00' }),
      raw(4, { created_on: '2026-11-29 23:59:59' }),
      raw(3, { created_on: '2026-10-01 10:00:00' }),
      raw(2, { created_on: null }),
    );
    expect(findOld(rows, '2026-11-30', getKeptCheck([]))).toEqual([4, 3]);
    expect(findOld(rows, '2026-11-30', getKeptCheck([{ from: '3', to: '' }]))).toEqual([4]);
    expect(findOld(rows, '', getKeptCheck([]))).toEqual([]);
  });

  test('long lists of IDs are shortened', () => {
    expect(formatIds([1, 2])).toBe('1, 2');
    expect(formatIds(Array.from({ length: 12 }, (_, index) => index))).toBe('0, 1, 2, 3, 4, 5, 6, 7, 8, 9 and 2 more');
  });
});

describe('search and sorting', () => {
  const rows = rowsOf(
    raw(4, { subject: 'Ciepłe podłogi', seller: 'Beliani PL' }),
    raw(3, { subject: '', seller: 'Beliani SI' }),
    raw(2, { subject: 'Warm floors', seller: 'Beliani UK' }),
    raw(1, { subject: 'Alfombras', seller: 'Beliani SP', created_on: '2026-12-31 08:00:00' }),
  );

  test('every word, without accents, in subject, seller and ID', () => {
    expect(ids(filterNewsletters(rows, '', 'cieple PL'))).toEqual([4]);
    expect(ids(filterNewsletters(rows, 'Beliani UK', ''))).toEqual([2]);
    expect(ids(filterNewsletters(rows, 'Beliani UK', 'alfombras'))).toEqual([]);
    expect(ids(filterNewsletters(rows, '', ' '))).toEqual([4, 3, 2, 1]);
  });

  test('empty subjects stay at the end', () => {
    expect(ids(sortNewsletters(rows, { key: 'subject', descending: false }))).toEqual([1, 4, 2, 3]);
    expect(ids(sortNewsletters(rows, { key: 'subject', descending: true }))).toEqual([2, 4, 1, 3]);
    expect(ids(sortNewsletters(rows, { key: 'created', descending: true }))).toEqual([1, 4, 3, 2]);
    expect(ids(sortNewsletters(rows, { key: 'id', descending: false }))).toEqual([1, 2, 3, 4]);
  });

  test('sort direction', () => {
    expect(nextSort(DEFAULT_SORT, 'id')).toEqual({ key: 'id', descending: false });
    expect(nextSort(DEFAULT_SORT, 'created')).toEqual({ key: 'created', descending: true });
    expect(nextSort(DEFAULT_SORT, 'subject')).toEqual({ key: 'subject', descending: false });
  });

  test('range in both directions, only the row itself without a start', () => {
    expect(getRange(rows, 4, 2)).toEqual([4, 3, 2]);
    expect(getRange(rows, 1, 3)).toEqual([3, 2, 1]);
    expect(getRange(rows, null, 3)).toEqual([3]);
    expect(getRange(rows, 99, 3)).toEqual([3]);
  });
});
