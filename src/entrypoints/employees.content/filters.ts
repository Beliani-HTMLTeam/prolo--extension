import {
  addDays,
  getPeriodProblem,
  getPresets,
  todayIso,
  type Period,
} from '@/entrypoints/timestamp_filter.content/filters';

/** Filters of the page, in the same address format as the native one, so both pages open each other's links. */

export type Activity = 'active' | 'inactive' | 'all';
export type View = 'default' | 'educ' | 'vac' | 'timestamp';

export type Query = Period & {
  activity: Activity;
  companyId: string;
  isMainCompany: boolean;
  /** Only from links of other pages: there is no control for it, on the native page neither. */
  gateAccessPlanId: string;
  departmentIds: string[];
  abbreviations: string[];
  statusIds: string[];
  view: View;
  workingEmployees: boolean;
  hiresTerminations: boolean;
  /** Search in the table. Not a native parameter, the native page ignores it. */
  text: string;
};

export const VIEWS: readonly { value: View; label: string }[] = [
  { value: 'default', label: 'Directory' },
  { value: 'vac', label: 'Vacation calendar' },
  { value: 'educ', label: 'Education' },
  { value: 'timestamp', label: 'Time stamps' },
];

const ACTIVITY_VALUES: Record<Activity, string> = { active: '0', inactive: '1', all: 'all' };
const TEXT_PARAM = 'search';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What the native page opens with: active employees, the month so far. */
export const getDefaultQuery = (today = todayIso()): Query => ({
  activity: 'active',
  companyId: '',
  isMainCompany: false,
  gateAccessPlanId: '',
  departmentIds: [],
  abbreviations: [],
  statusIds: [],
  view: 'default',
  workingEmployees: false,
  hiresTerminations: false,
  text: '',
  from: `${today.slice(0, 8)}01`,
  to: today,
});

/** The server uses the period only for these. */
export const usesPeriod = ({ view, workingEmployees, hiresTerminations }: Query) =>
  view === 'vac' || view === 'timestamp' || workingEmployees || hiresTerminations;

/** Why the list cannot be loaded, or null. */
export const getProblem = (query: Query) => (usesPeriod(query) ? getPeriodProblem(query) : null);

/** Whole month, counted from the month of `iso`. */
const getMonth = (iso: string, offset: number): Period => {
  const [year, month] = iso.split('-').map(Number);
  const day = (months: number, date: number) => new Date(Date.UTC(year, month - 1 + months, date)).toISOString();
  return { from: day(offset, 1).slice(0, 10), to: day(offset + 1, 0).slice(0, 10) };
};

/** Quick periods: the calendar also looks ahead, everything else has only a past. */
export const getQuickPeriods = (view: View, today: string): { id: string; label: string; period: Period }[] =>
  view === 'vac'
    ? [
        { id: 'previous', label: 'Previous month', period: getMonth(today, -1) },
        { id: 'month', label: 'This month', period: getMonth(today, 0) },
        { id: 'next', label: 'Next month', period: getMonth(today, 1) },
        { id: 'next30', label: 'Next 30 days', period: { from: today, to: addDays(today, 29) } },
      ]
    : getPresets(today);

export function parseSearch(search: string, today = todayIso()): Query {
  const params = new URLSearchParams(search);
  const defaults = getDefaultQuery(today);
  const many = (name: string) => params.getAll(`${name}[]`).filter(Boolean);
  const date = (name: string, fallback: string) => {
    const value = params.get(name) ?? '';
    return ISO_DATE.test(value) ? value : fallback;
  };
  const inactive = params.get('inactive');
  return {
    activity: inactive === ACTIVITY_VALUES.all ? 'all' : inactive === ACTIVITY_VALUES.inactive ? 'inactive' : 'active',
    companyId: params.get('company_id') ?? '',
    isMainCompany: params.get('is_main_company') === '1',
    gateAccessPlanId: params.get('gate_access_plan') ?? '',
    departmentIds: many('department_id'),
    abbreviations: many('depabb_name'),
    statusIds: many('status_id'),
    view: (['vac', 'educ', 'timestamp'] as const).find(view => params.get(view)) ?? 'default',
    workingEmployees: params.get('working_employees') === '1',
    hiresTerminations: params.get('hires_terminations') === '1',
    text: params.get(TEXT_PARAM) ?? '',
    from: date('vac_from', defaults.from),
    to: date('vac_to', defaults.to),
  };
}

/** Empty for the defaults, like the native address. */
export function toSearch(query: Query): string {
  const params = new URLSearchParams();
  if (query.activity !== 'active') params.set('inactive', ACTIVITY_VALUES[query.activity]);
  if (query.companyId) {
    params.set('company_id', query.companyId);
    if (query.isMainCompany) params.set('is_main_company', '1');
  }
  if (query.gateAccessPlanId) params.set('gate_access_plan', query.gateAccessPlanId);
  for (const id of query.departmentIds) params.append('department_id[]', id);
  for (const name of query.abbreviations) params.append('depabb_name[]', name);
  for (const id of query.statusIds) params.append('status_id[]', id);
  if (query.view !== 'default') params.set(query.view, '1');
  if (query.workingEmployees) params.set('working_employees', '1');
  if (query.hiresTerminations) params.set('hires_terminations', '1');
  if (usesPeriod(query)) {
    params.set('vac_from', query.from);
    params.set('vac_to', query.to);
  }
  if (query.text) params.set(TEXT_PARAM, query.text);
  const search = params.toString();
  return search && `?${search}`;
}

/** Body of `/api/employees/list/`. The server knows neither the status filter nor the search. */
export const toListBody = (query: Query) => ({
  view_mode: query.view === 'default' ? '' : query.view,
  inactive: ACTIVITY_VALUES[query.activity],
  company_id: Number(query.companyId) || 0,
  is_main_company: query.companyId && query.isMainCompany ? 1 : 0,
  gate_access_plan: Number(query.gateAccessPlanId) || 0,
  department_id: query.departmentIds,
  depabb_name: query.abbreviations,
  working_employees: query.workingEmployees ? 1 : 0,
  hires_terminations: query.hiresTerminations ? 1 : 0,
  ...(usesPeriod(query) && { date_from: query.from, date_to: query.to }),
});

type FormFields = [name: string, value: string][];

export type PrintType = 'list' | 'department' | 'full' | 'short';

/** Fields the native print buttons send: they know only activity, company and departments. */
export const toPrintFields = (type: PrintType, query: Query): FormFields => [
  ['print_type', type],
  ['inactive', ACTIVITY_VALUES[query.activity]],
  ...(query.companyId ? ([['company_id', query.companyId]] as FormFields) : []),
  ...query.departmentIds.map((id, index): FormFields[number] => [`department_id[${index}]`, id]),
];

/** Fields the native "Export to excel" sends. */
export function toExportFields(query: Query): FormFields {
  const fields: FormFields = [
    ['view_mode', query.view === 'educ' ? 'educ' : ''],
    ['inactive', ACTIVITY_VALUES[query.activity]],
  ];
  if (query.companyId) {
    fields.push(['company_id', query.companyId]);
    if (query.isMainCompany) fields.push(['is_main_company', '1']);
  }
  query.departmentIds.forEach((id, index) => fields.push([`department_id[${index}]`, id]));
  query.abbreviations.forEach((name, index) => fields.push([`depabb_name[${index}]`, name]));
  if (query.workingEmployees) fields.push(['working_employees', '1']);
  if (query.hiresTerminations) fields.push(['hires_terminations', '1']);
  if (usesPeriod(query)) fields.push(['date_from', query.from], ['date_to', query.to]);
  return fields;
}
