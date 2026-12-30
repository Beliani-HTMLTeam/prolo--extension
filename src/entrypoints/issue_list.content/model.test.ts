/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  defaultQuery,
  isoDaysAgo,
  parseSavedFilter,
  parseSearch,
  setFilter,
  toApiParams,
  toSearch,
  type Query,
} from './filters';
import {
  addDetails,
  getPageButtons,
  getRefusal,
  groupIntoColumns,
  insertIntoOrder,
  isRestricted,
  type ListIssue,
} from './model';
import { readList, readMap, readUsers } from './options';

const query = (fields: Partial<Query>): Query => ({
  filters: {},
  view: 'list',
  sort: 'col_time_old_top',
  page: 1,
  ...fields,
});
const issue = (id: string, column: string): ListIssue => ({ id, issue: `Task ${id}`, issue_board_column: column });

describe('address', () => {
  test('reads a native address with several values', () => {
    const native =
      '?status=open&setting_view=1&view_type=board&issue_board=13&issue_priority=2%2C4&seller=Beliani+AT&pagination=0&board_sort=custom';
    expect(parseSearch(native)).toEqual({
      filters: { status: ['open'], issue_board: ['13'], issue_priority: ['2', '4'], seller: ['Beliani AT'] },
      view: 'board',
      sort: 'custom',
      page: 1,
    });
  });

  test('gives the same state back', () => {
    const state = query({ filters: { by_comment: ['a, b & c'], issue_type: ['1910', '982'] }, page: 3 });
    expect(parseSearch(toSearch(state))).toEqual(state);
  });

  test('a bare address has no state, unknown values fall back', () => {
    expect(parseSearch('')).toBeNull();
    expect(parseSearch('?utm=1')).toBeNull();
    expect(parseSearch('?status=open&view_type=x&board_sort=y&page=-2')).toEqual(
      query({ filters: { status: ['open'] } }),
    );
  });

  test('a switched off flag is no filter', () => {
    expect(parseSearch('?status=open&show_only_favorite=0')?.filters).toEqual({ status: ['open'] });
  });
});

describe('requests', () => {
  test('lists are sent as key[], single values as key', () => {
    const params = toApiParams(query({ filters: { issue_priority: ['2', '4'], issue_board: ['13'] }, page: 2 }));
    expect(params.getAll('issue_priority[]')).toEqual(['2', '4']);
    expect(params.get('issue_board')).toBe('13');
    expect(params.get('page')).toBe('2');
  });

  test('the board loads everything at once', () => {
    const params = toApiParams(query({ view: 'board', sort: 'custom', page: 2 }));
    expect([params.get('pagination'), params.get('board_sort'), params.get('page')]).toEqual(['0', 'custom', null]);
  });
});

describe('filters', () => {
  test('another board drops the columns, the same one keeps them', () => {
    const filters = { issue_board: ['13'], issue_board_column: ['64'] };
    expect(setFilter(filters, 'issue_board', ['2'])).toEqual({ issue_board: ['2'] });
    expect(setFilter(filters, 'issue_board', ['13'])).toEqual(filters);
    expect(setFilter(filters, 'issue_board', [])).toEqual({});
  });

  test('reads saved filter sets with lists and strings', () => {
    const saved = {
      id: '1',
      title: 'Mine',
      filter_set: { status: 'open', issue_type: ['1910'], issue_board: '13', view_type: 'board' },
    };
    expect(parseSavedFilter(saved)).toEqual(
      query({ filters: { status: ['open'], issue_type: ['1910'], issue_board: ['13'] }, view: 'board' }),
    );
  });

  test('starts with my open issues', () => {
    expect(defaultQuery('Me').filters).toEqual({ status: ['open'], solving_resp_username: ['Me'] });
  });

  test('dates go over month and year ends', () => {
    expect(isoDaysAgo(7, new Date(2027, 0, 3))).toBe('2026-12-27');
  });
});

describe('board', () => {
  test('takes the order from the board answer and the solving user from the list answer', () => {
    const board = [issue('2', '10'), issue('1', '10'), issue('3', '11')];
    const list = [
      { ...issue('1', '10'), solving_user_name: 'Anna' },
      { ...issue('2', '10'), solving_user_name: 'Bob' },
    ];
    const merged = addDetails(board, list);
    expect(merged.map(({ id, solving_user_name }) => [id, solving_user_name])).toEqual([
      ['2', 'Bob'],
      ['1', 'Anna'],
      ['3', undefined],
    ]);
  });

  test('keeps empty columns and collects issues of unknown ones at the end', () => {
    const groups = groupIntoColumns(
      [issue('1', '64'), issue('2', '99')],
      [
        { id: '63', name: 'A' },
        { id: '64', name: 'B' },
      ],
    );
    expect(groups.map(({ id, issues, droppable }) => [id, issues.length, droppable])).toEqual([
      ['63', 0, true],
      ['64', 1, true],
      ['99', 1, false],
    ]);
  });

  test('puts a card before another one, at the end or at the top', () => {
    expect(insertIntoOrder(['1', '2', '3'], '3', '2')).toEqual(['1', '3', '2']);
    expect(insertIntoOrder(['1', '2'], '9', null)).toEqual(['1', '2', '9']);
    expect(insertIntoOrder(['1', '2'], '9', undefined)).toEqual(['9', '1', '2']);
    // the card it was dropped before left the column meanwhile
    expect(insertIntoOrder(['1', '2'], '9', '7')).toEqual(['1', '2', '9']);
  });
});

test('recognises issues the account may not see', () => {
  // as sent by the server: no text, status or dates
  const stub = { id: '574503', issue_board_column: null, no_access: 1 } as unknown as ListIssue;
  expect(isRestricted(stub)).toBe(true);
  expect(isRestricted({ id: '1' } as ListIssue)).toBe(true);
  expect(isRestricted(issue('1', '64'))).toBe(false);
  expect(isRestricted({ ...issue('1', '64'), issue: '' })).toBe(false);
});

test('page buttons are cut around the current page', () => {
  expect(getPageButtons(1, 2)).toEqual([1, 2]);
  expect(getPageButtons(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
  expect(getPageButtons(3, 5)).toEqual([1, 2, 3, 4, 5]);
});

test('server refusals are recognised', () => {
  expect(getRefusal('{"success":true}')).toBeNull();
  expect(getRefusal('578100')).toBeNull();
  expect(getRefusal('')).toBeNull();
  expect(getRefusal('{"success":false,"message":"No rights"}')).toBe('No rights');
  expect(getRefusal('{"error":1}')).toBe('Prologistics refused the change.');
});

describe('option lists', () => {
  test('reads every shape of map and leaves out inactive entries', () => {
    expect(
      readMap({
        '13': { name: 'Team', inactive: '0' },
        '7': { name: 'Old', inactive: '1' },
        AT: ['AT: Beliani '],
        x: 'Plain',
      }),
    ).toEqual([
      { value: 'AT', label: 'AT: Beliani' },
      { value: 'x', label: 'Plain' },
      { value: '13', label: 'Team', color: undefined },
    ]);
  });

  test('payment methods are filtered by code', () => {
    expect(readList([{ id: '26', name: 'CIC', code: 'cmcic' }], 'code')[0].value).toBe('cmcic');
  });

  test('users: no "none", no inactive ones, external ones included', () => {
    const users = readUsers(
      {
        none: { value: 'NONE' },
        A: { value: 'Ann', inactive: '0', department_id: '126' },
        B: { value: 'Bo', inactive: '1' },
      },
      [{ id: 1, name: 'Ext', username: 'external-1' }],
    );
    expect(users.map(({ value, departmentId }) => [value, departmentId])).toEqual([
      ['A', '126'],
      ['external-1', ''],
    ]);
  });
});
