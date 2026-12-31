/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  getProblem,
  getQuickPeriods,
  parseSearch,
  toExportFields,
  toListBody,
  toPrintFields,
  toSearch,
} from './filters';
import {
  countStatuses,
  formatDateTime,
  getColorNames,
  getDayColor,
  getEducationChanges,
  getInactiveProblem,
  getInitials,
  getPhotoOfWidth,
  getLegend,
  readEmployee,
  readList,
  readPeople,
  readPermissions,
  searchEmployees,
  sortEmployees,
  toDraft,
  type Employee,
} from './model';

const TODAY = '2026-12-30';
const NO_RIGHTS = readPermissions({});
const ALL_RIGHTS = readPermissions({
  admin: 1,
  see_all_employee: 1,
  export_in_employee_page: 1,
  education_change: 1,
  can_see_mobile_private: 1,
  see_all_companies: 1,
});

const RAW = {
  id: '12',
  name: 'Ewa',
  name2: 'Łącka',
  username: 'Eve Test',
  department: 'Marketing',
  depabb_name: 'DM-BS',
  position_title: 'Manager',
  main_company: 'Company A',
  monitor: null,
  status: 'Vacation',
  status_id: '13',
  color: '#FFFF33',
  langs: 'polish<br>english',
  alias_beliani: 'Eve S/Eve S',
  alias: 'Mag',
  tel_mob1: '+48 600',
  start_date: '2020-01-01',
  end_date: '0000-00-00',
  equip: '0',
  user_inactive: '0',
  inactive: '0',
};
const employee = (fields: Record<string, unknown> = {}, rights = NO_RIGHTS): Employee =>
  readEmployee({ ...RAW, ...fields }, rights);

describe('address', () => {
  test('a bare address opens the native defaults and stays bare', () => {
    const query = parseSearch('', TODAY);
    expect(query).toMatchObject({ activity: 'active', view: 'default', from: '2026-12-01', to: TODAY });
    expect(toSearch(query)).toBe('');
  });

  test('reads a native address and gives it back', () => {
    const native =
      '?inactive=all&company_id=37&is_main_company=1&department_id%5B%5D=2&department_id%5B%5D=6&depabb_name%5B%5D=D&status_id%5B%5D=13&vac=1&vac_from=2026-11-01&vac_to=2026-11-30';
    const query = parseSearch(native, TODAY);
    expect(query).toMatchObject({
      activity: 'all',
      companyId: '37',
      isMainCompany: true,
      departmentIds: ['2', '6'],
      abbreviations: ['D'],
      statusIds: ['13'],
      view: 'vac',
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(toSearch(query)).toBe(native);
  });

  test('the main company needs a company', () => {
    expect(toSearch(parseSearch('?is_main_company=1', TODAY))).toBe('');
    expect(toListBody(parseSearch('?is_main_company=1', TODAY)).is_main_company).toBe(0);
  });

  test('broken dates fall back', () => {
    expect(parseSearch('?vac=1&vac_from=&vac_to=x', TODAY)).toMatchObject({ from: '2026-12-01', to: TODAY });
  });
});

describe('requests', () => {
  test('the list gets the period only where it counts, never status or search', () => {
    const body = toListBody(parseSearch('?status_id[]=13&search=anna', TODAY));
    expect(body).toEqual({
      view_mode: '',
      inactive: '0',
      company_id: 0,
      is_main_company: 0,
      gate_access_plan: 0,
      department_id: [],
      depabb_name: [],
      working_employees: 0,
      hires_terminations: 0,
    });
    expect(toListBody(parseSearch('?vac=1', TODAY))).toMatchObject({ view_mode: 'vac', date_from: '2026-12-01' });
  });

  test('a period counts only where it is used', () => {
    const query = { ...parseSearch('', TODAY), from: '' };
    expect(getProblem(query)).toBeNull();
    expect(getProblem({ ...query, view: 'vac' })).toBe('Choose a period.');
  });

  test('the calendar offers whole months, also across the year', () => {
    const periods = Object.fromEntries(getQuickPeriods('vac', TODAY).map(({ id, period }) => [id, period]));
    expect(periods).toEqual({
      previous: { from: '2026-11-01', to: '2026-11-30' },
      month: { from: '2026-12-01', to: '2026-12-31' },
      next: { from: '2027-01-01', to: '2027-01-31' },
      next30: { from: '2026-12-30', to: '2027-01-28' },
    });
    expect(getQuickPeriods('timestamp', TODAY).some(({ period }) => period.to > TODAY)).toBe(false);
  });

  test('print and export fields', () => {
    const query = parseSearch('?company_id=37&department_id[]=2&depabb_name[]=D&educ=1', TODAY);
    expect(toPrintFields('short', query)).toEqual([
      ['print_type', 'short'],
      ['inactive', '0'],
      ['company_id', '37'],
      ['department_id[0]', '2'],
    ]);
    expect(toExportFields(query)).toEqual([
      ['view_mode', 'educ'],
      ['inactive', '0'],
      ['company_id', '37'],
      ['department_id[0]', '2'],
      ['depabb_name[0]', 'D'],
    ]);
  });
});

describe('employees', () => {
  test('reads a row', () => {
    expect(employee()).toMatchObject({
      id: 12,
      name: 'Ewa Łącka',
      languages: ['polish', 'english'],
      aliases: ['Eve S', 'Mag'],
      monitored: false,
      endDate: '',
    });
    expect(getInitials(employee())).toBe('EŁ');
    expect(employee({ name: '', name2: '', username: '' }).name).toBe('Employee 12');
  });

  test('fields without the rights for them are not read', () => {
    expect(employee()).toMatchObject({ phonePrivate: '', startDate: '', mainCompany: '' });
    expect(employee({}, ALL_RIGHTS)).toMatchObject({
      phonePrivate: '+48 600',
      startDate: '2020-01-01',
      mainCompany: 'Company A',
    });
    expect(searchEmployees([employee()], '600')).toEqual([]);
  });

  test('an unexpected answer is an empty list', () => {
    expect(readList(null)).toMatchObject({ employees: [], days: [] });
  });

  test('search ignores accents, case and the order of words', () => {
    const list = [employee()];
    expect(searchEmployees(list, 'lacka EWA')).toHaveLength(1);
    expect(searchEmployees(list, 'ewa sales')).toHaveLength(0);
    expect(searchEmployees(list, '  ')).toHaveLength(1);
  });

  test('a photo is asked for in another width only when its address names one', () => {
    expect(getPhotoOfWidth('https://x/a_x_200_b.jpg', 80)).toBe('https://x/a_x_80_b.jpg');
    expect(getPhotoOfWidth('https://x/1.jpg', 80)).toBe('');
  });

  test('people get their photo, the placeholder counts as none', () => {
    const people = readPeople({
      a: { url: 'https://x/1.jpg', inactive: '0', department_id: 'NULL', department_name: 'x' },
      b: { url: 'https://x/images/no_image.jpg', inactive: '1' },
    });
    expect(people.get('a')).toMatchObject({ photo: 'https://x/1.jpg', active: true, department: '' });
    expect(people.get('b')).toMatchObject({ photo: '', active: false });
  });
});

describe('sorting and statuses', () => {
  const ids = (list: Employee[]) => list.map(({ id }) => id);

  test('empty values stay last in both directions', () => {
    const list = [
      employee({ id: '1', last_timestamp_to: '' }),
      employee({ id: '2', last_timestamp_to: '2026-12-01 10:00:00' }),
      employee({ id: '3', last_timestamp_to: '2026-12-02 10:00:00' }),
    ];
    expect(ids(sortEmployees(list, { key: 'lastLogout', descending: false }))).toEqual([2, 3, 1]);
    expect(ids(sortEmployees(list, { key: 'lastLogout', descending: true }))).toEqual([3, 2, 1]);
  });

  test('ids are numbers, an indefinite contract ends last', () => {
    const list = [
      employee({ id: '10', indefinite_period: '1' }),
      employee({ id: '9', end_date: '2027-01-01', indefinite_period: '0' }),
    ];
    expect(ids(sortEmployees(list, { key: 'id', descending: false }))).toEqual([9, 10]);
    expect(ids(sortEmployees(list, { key: 'end', descending: true }))).toEqual([10, 9]);
  });

  test('statuses are counted, none comes last', () => {
    const none = { status: '', status_id: '0', color: '' };
    const counts = countStatuses([employee(none), employee(none), employee()]);
    expect(counts.map(({ id, label, count }) => [id, label, count])).toEqual([
      ['13', 'Vacation', 1],
      ['0', 'No status', 2],
    ]);
  });
});

describe('making inactive', () => {
  test('is refused for the native reasons, in the native order', () => {
    const free = { indefinite_period: '0', end_date: '2026-11-30', user_inactive: '1' };
    expect(getInactiveProblem(employee(free), TODAY)).toBeNull();
    expect(getInactiveProblem(employee({ ...free, indefinite_period: '1' }), TODAY)).toContain('indefinite contract');
    expect(getInactiveProblem(employee({ ...free, end_date: '2027-01-31' }), TODAY)).toContain('31 Jan 2027');
    expect(getInactiveProblem(employee({ ...free, equip: '3' }), TODAY)).toContain('equipment');
    expect(getInactiveProblem(employee({ ...free, user_inactive: '0' }), TODAY)).toContain('active user');
  });
});

describe('vacation calendar', () => {
  const days = ['2026-12-01', '2026-12-02'];
  const list = [
    employee({ vacs: { [days[0]]: { color: '#FFFF33' }, [days[1]]: { color: '#ffffff' } } }),
    employee({ status: 'Vacation HR', vacs: { [days[0]]: { color: '#123456' } } }),
  ];

  test('white is no absence', () => {
    expect(getDayColor(list[0], days[0])).toBe('#ffff33');
    expect(getDayColor(list[0], days[1])).toBe('');
  });

  test('colours get the names of the statuses that share them, unknown ones no legend', () => {
    const names = getColorNames(list);
    expect(names.get('#ffff33')).toBe('Vacation / Vacation HR');
    expect(getLegend(list, days, names)).toEqual([{ color: '#ffff33', name: 'Vacation / Vacation HR' }]);
  });
});

describe('educations', () => {
  test('only what changed is sent', () => {
    const before = toDraft(
      employee({
        educs: {
          1: { checked: '1', date_on: '2024-01-01' },
          2: { checked: '2', date_on: '2024-02-02' },
          3: { checked: null, date_on: null },
        },
      }),
    );
    expect(before).toEqual({ 1: '2024-01-01', 2: '2024-02-02' });
    expect(getEducationChanges(before, { ...before, 2: undefined, 3: '2026-12-30' })).toEqual([
      { id: '2', deleted: true },
      { id: '3', date: '2026-12-30' },
    ]);
    expect(getEducationChanges(before, { ...before })).toEqual([]);
  });
});

test('date and time', () => {
  expect(formatDateTime('2026-12-22 16:00:17', TODAY)).toBe('22 Dec, 16:00');
  expect(formatDateTime('2025-12-22 16:00:17', TODAY)).toBe('22 Dec 2025, 16:00');
  expect(formatDateTime('', TODAY)).toBe('');
});
