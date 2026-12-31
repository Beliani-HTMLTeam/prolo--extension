import { formatDay } from '@/entrypoints/timestamp_filter.content/model';

/** Answer of `/api/employees/list/`, read the same way as the native page does. */

export type EducationState = { checked: boolean; date: string };
export type StampFile = { name: string; from: string; to: string; signature: string };

export type Employee = {
  id: number;
  firstName: string;
  lastName: string;
  /** Names as shown; the login when there are none. */
  name: string;
  username: string;
  userInactive: boolean;
  inactive: boolean;
  department: string;
  abbreviation: string;
  position: string;
  mainCompany: string;
  monitored: boolean;
  status: string;
  statusId: string;
  color: string;
  online: string;
  place: string;
  lastLogout: string;
  languages: string[];
  aliases: string[];
  email: string;
  userEmail: string;
  teams: string;
  phoneInternal: string;
  phonePrivate: string;
  phoneDe: string;
  phoneCh: string;
  phoneHome: string;
  startDate: string;
  endDate: string;
  indefinite: boolean;
  equipment: number;
  /** Only in the education view, by id of the education. */
  educations: Record<string, EducationState>;
  /** Only in the vacation view: colour by day. The server sends no names. */
  days: Record<string, string>;
  /** Only in the time stamp view. */
  files: StampFile[];
  /** Everything the search looks at. */
  haystack: string;
};

export type Permissions = {
  admin: boolean;
  seeAllEmployees: boolean;
  export: boolean;
  changeEducation: boolean;
  seePrivatePhone: boolean;
  seeAllCompanies: boolean;
};

export type EmployeeList = { employees: Employee[]; days: string[]; permissions: Permissions };

/** The server makes the photo in the width named in its address (`…_x_200_…`); empty when the address names none. */
export const getPhotoOfWidth = (photo: string, width: number) =>
  photo.includes('_x_200_') ? photo.replace('_x_200_', `_x_${width}_`) : '';

/** What the native hover card knows about a person: photo, supervisor, … */
export type Person = {
  photo: string;
  active: boolean;
  department: string;
  place: string;
  status: string;
  color: string;
  online: string;
  supervisor: string;
  position: string;
  vacation: string;
  firstWorkDay: string;
};

export type Education = { id: string; name: string };

type Raw = Record<string, unknown>;

const asRecord = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Raw;
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const flag = (value: unknown) => value === true || value === 1 || value === '1';
const date = (value: unknown) => (text(value) === '0000-00-00' ? '' : text(value));

/** Lower case without accents: "Lacka" finds "Łącka". */
export const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ł/g, 'l').replace(/ß/g, 'ss');

export const readPermissions = (source: unknown): Permissions => {
  const rights = asRecord(source);
  return {
    admin: flag(rights.admin),
    seeAllEmployees: flag(rights.see_all_employee),
    export: flag(rights.export_in_employee_page),
    changeEducation: flag(rights.education_change),
    seePrivatePhone: flag(rights.can_see_mobile_private),
    seeAllCompanies: flag(rights.see_all_companies),
  };
};

export function readEmployee(source: unknown, permissions: Permissions): Employee {
  const raw = asRecord(source);
  const firstName = text(raw.name);
  const lastName = text(raw.name2);
  const username = text(raw.username);
  const employee = {
    id: Number(raw.id) || 0,
    firstName,
    lastName,
    name: [firstName, lastName].filter(Boolean).join(' ') || username || `Employee ${text(raw.id)}`,
    username,
    userInactive: flag(raw.user_inactive),
    inactive: flag(raw.inactive),
    department: text(raw.department),
    abbreviation: text(raw.depabb_name),
    position: text(raw.position_title),
    mainCompany: permissions.seeAllCompanies ? text(raw.main_company) : '',
    monitored: flag(raw.monitor) || Number(raw.monitor) > 0,
    status: text(raw.status),
    statusId: text(raw.status_id),
    color: text(raw.color),
    online: text(raw.is_online),
    place: text(raw.working_place_name),
    lastLogout: text(raw.last_timestamp_to),
    languages: (Array.isArray(raw.langs) ? raw.langs.map(text) : text(raw.langs).split(/<br\s*\/?>/i))
      .map(language => language.trim())
      .filter(Boolean),
    // "a/b" and "c" often repeat the same name
    aliases: [...new Set([text(raw.alias_beliani), text(raw.alias)].join('/').split('/').map(text).filter(Boolean))],
    email: text(raw.email),
    userEmail: text(raw.user_email),
    teams: text(raw.skype_login),
    phoneInternal: text(raw.tel_int),
    // the native page hides these the same way
    phonePrivate: permissions.seePrivatePhone ? text(raw.tel_mob1) : '',
    phoneDe: text(raw.tel_mob2),
    phoneCh: text(raw.tel_home),
    phoneHome: text(raw.tel_home2),
    startDate: permissions.export ? date(raw.start_date) : '',
    endDate: date(raw.end_date),
    indefinite: flag(raw.indefinite_period),
    equipment: Number(raw.equip) || 0,
    educations: Object.fromEntries(
      Object.entries(asRecord(raw.educs)).map(([id, item]) => {
        const { checked, date_on } = asRecord(item);
        return [id, { checked: !!checked && checked !== '0', date: date(date_on) }];
      }),
    ),
    days: Object.fromEntries(
      Object.entries(asRecord(raw.vacs)).map(([day, item]) => [day, text(asRecord(item).color).toLowerCase()]),
    ),
    files: (Array.isArray(raw.timestamps) ? raw.timestamps : []).map(item => {
      const { filename, date_from, date_to, sign } = asRecord(item);
      return { name: text(filename), from: date(date_from), to: date(date_to), signature: text(sign) };
    }),
  };
  const { phonePrivate, phoneDe, phoneCh, phoneHome, phoneInternal } = employee;
  return {
    ...employee,
    haystack: fold(
      [
        employee.id,
        employee.name,
        username,
        employee.department,
        employee.abbreviation,
        employee.position,
        employee.mainCompany,
        employee.status,
        employee.online,
        employee.place,
        ...employee.languages,
        ...employee.aliases,
        employee.email,
        employee.userEmail,
        employee.teams,
        ...[phoneInternal, phonePrivate, phoneDe, phoneCh, phoneHome],
        ...employee.files.map(({ name }) => name),
      ].join(' '),
    ),
  };
}

export function readList(source: unknown): EmployeeList {
  const { rows, days, rights } = asRecord(source);
  const permissions = readPermissions(rights);
  return {
    employees: (Array.isArray(rows) ? rows : []).map(row => readEmployee(row, permissions)),
    days: (Array.isArray(days) ? days : []).map(text),
    permissions,
  };
}

/** `employees` of `/api/filtersOptions/`, by login. */
export const readPeople = (source: unknown): Map<string, Person> =>
  new Map(
    Object.entries(asRecord(source)).map(([login, item]) => {
      const raw = asRecord(item);
      const photo = text(raw.url);
      return [
        login,
        {
          // the placeholder says less than the initials
          photo: photo.includes('/no_image') ? '' : photo,
          active: String(raw.inactive) === '0',
          department: text(raw.department_id) === 'NULL' ? '' : text(raw.department_name),
          place: text(raw.working_place),
          status: text(raw.status),
          color: text(raw.color),
          online: text(raw.is_online),
          supervisor: text(raw.supervisor),
          position: text(raw.position),
          vacation: text(raw.vacation_title),
          firstWorkDay: date(raw.first_work_day),
        },
      ];
    }),
  );

export const readEducations = (source: unknown): Education[] =>
  Object.values(asRecord(source))
    .map(item => ({ id: text(asRecord(item).educ_id), name: text(asRecord(item).name) }))
    .filter(({ id, name }) => id && name);

export const getInitials = ({ firstName, lastName, name }: Pick<Employee, 'firstName' | 'lastName' | 'name'>) =>
  (firstName && lastName ? [firstName, lastName] : name.split(/\s+/))
    .slice(0, 2)
    .map(part => [...part][0]?.toUpperCase() ?? '')
    .join('');

// search, status filter, sorting

/** Employees with every word of the search. */
export function searchEmployees(employees: readonly Employee[], query: string): Employee[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return employees.filter(({ haystack }) => words.every(word => haystack.includes(word)));
}

export type StatusCount = { id: string; label: string; color: string; count: number };

/** Statuses in the list, the most frequent first; employees without one come last. */
export function countStatuses(employees: readonly Employee[]): StatusCount[] {
  const counts = new Map<string, StatusCount>();
  for (const { statusId: id, status, color } of employees) {
    const known = counts.get(id);
    if (known) known.count += 1;
    else counts.set(id, { id, label: status || 'No status', color: status ? color : '', count: 1 });
  }
  return [...counts.values()].sort(
    (a, b) => Number(a.label === 'No status') - Number(b.label === 'No status') || b.count - a.count,
  );
}

export type SortKey =
  | 'id'
  | 'name'
  | 'department'
  | 'position'
  | 'company'
  | 'status'
  | 'lastLogout'
  | 'phone'
  | 'start'
  | 'end'
  | 'monitored';
export type Sort = { key: SortKey; descending: boolean };

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const SORT_VALUES: Record<SortKey, (employee: Employee) => string> = {
  id: ({ id }) => String(id),
  name: ({ name }) => name,
  department: ({ department, abbreviation }) => department || abbreviation,
  position: ({ position }) => position,
  company: ({ mainCompany }) => mainCompany,
  status: ({ status }) => status,
  lastLogout: ({ lastLogout }) => lastLogout,
  phone: ({ phoneInternal }) => phoneInternal,
  start: ({ startDate }) => startDate,
  // no end is later than any day
  end: ({ endDate, indefinite }) => (indefinite ? '9999-12-31' : endDate),
  monitored: ({ monitored }) => (monitored ? '0' : '1'),
};

/** Rows without a value stay at the end in both directions. */
export function sortEmployees(employees: readonly Employee[], { key, descending }: Sort): Employee[] {
  const read = SORT_VALUES[key];
  return employees
    .map(employee => ({ employee, value: read(employee) }))
    .sort((a, b) => {
      if (!a.value || !b.value) return Number(!a.value) - Number(!b.value) || a.employee.id - b.employee.id;
      const order = collator.compare(a.value, b.value);
      return (descending ? -order : order) || a.employee.id - b.employee.id;
    })
    .map(({ employee }) => employee);
}

// what the cells show

/** `2026-12-22 16:00:17` → `22 Dec, 16:00`; the year only when it is another one. */
export function formatDateTime(value: string, today: string): string {
  const [day, time = ''] = value.split(' ');
  return [formatDay(day, day.slice(0, 4) !== today.slice(0, 4)), time.slice(0, 5)].filter(Boolean).join(', ');
}

/** `Vacation till 7 Jan`, worded like the native card. */
export const getAbsence = ({ vacation, firstWorkDay }: Person): string =>
  vacation && firstWorkDay ? `${vacation} till ${formatDay(firstWorkDay)}` : '';

export const formatEnd = ({ endDate, indefinite }: Employee): string =>
  indefinite ? 'Indefinite contract' : formatDay(endDate, true);

/** Why the native page refuses to make this employee inactive, or null. */
export function getInactiveProblem(employee: Employee, today: string): string | null {
  const { name, indefinite, endDate, equipment, userInactive } = employee;
  if (indefinite || endDate > today) {
    const end = indefinite ? 'an indefinite contract' : `${formatDay(endDate, true)} as the end of employment`;
    return `${name} has ${end}. Wait until the employment has ended or change its end date.`;
  }
  if (equipment > 0) return `${name} still has equipment assigned. Remove the equipment first.`;
  if (!userInactive) return `${name} still has an active user. Make the user inactive first.`;
  return null;
}

// vacation calendar

const NO_ABSENCE = '#ffffff';
/** "Default status": nothing is recorded, all future days without an absence have it. */
const DEFAULT_STATUS = '#a95c1e';
export const isDefaultStatus = (color: string) => color === DEFAULT_STATUS;

export const getDayColor = ({ days }: Employee, day: string) => {
  const color = days[day] ?? '';
  return color === NO_ABSENCE ? '' : color;
};

/**
 * Names of the calendar's colours. The server sends only the colours, so the names come from the statuses people have
 * today: a colour nobody has today stays without a name, one that several statuses share gets all of them.
 */
export function getColorNames(people: Iterable<Pick<Person, 'color' | 'status'>>): Map<string, string> {
  const names = new Map<string, Set<string>>();
  for (const { color, status } of people) {
    const key = color.toLowerCase();
    if (!key || !status || key === NO_ABSENCE) continue;
    names.set(key, (names.get(key) ?? new Set()).add(status));
  }
  return new Map([...names].map(([color, statuses]) => [color, [...statuses].sort(collator.compare).join(' / ')]));
}

/** Named colours that appear in the calendar, the most frequent first. */
export function getLegend(
  employees: readonly Employee[],
  days: readonly string[],
  names: ReadonlyMap<string, string>,
): { color: string; name: string }[] {
  const counts = new Map<string, number>();
  for (const employee of employees) {
    for (const day of days) {
      const color = getDayColor(employee, day);
      if (names.has(color)) counts.set(color, (counts.get(color) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([color]) => ({ color, name: names.get(color)! }));
}

export const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay());

// educations

export type EducationChange = { id: string; date: string } | { id: string; deleted: true };

/** Educations as the dialog edits them: the date of each ticked one. */
export type EducationDraft = Record<string, string | undefined>;

export const toDraft = ({ educations }: Employee): EducationDraft =>
  Object.fromEntries(
    Object.entries(educations)
      .filter(([, { checked }]) => checked)
      .map(([id, state]) => [id, state.date]),
  );

export function getEducationChanges(before: EducationDraft, after: EducationDraft): EducationChange[] {
  const ids = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return ids.flatMap((id): EducationChange[] => {
    const next = after[id];
    if (before[id] === next) return [];
    return [next === undefined ? { id, deleted: true } : { id, date: next }];
  });
}
