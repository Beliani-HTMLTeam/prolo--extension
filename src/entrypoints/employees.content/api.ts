import { readMap, type Option } from '@/entrypoints/issue_list.content/options';
import type { toListBody } from './filters';
import {
  readEducations,
  readList,
  readPeople,
  type Education,
  type EducationChange,
  type EmployeeList,
  type Person,
} from './model';

const url = (path: string) => `${window.location.origin}/api/${path}/`;

type Answer = { success?: boolean; error?: string; data?: unknown; options?: Record<string, unknown> };

async function request(address: string, init?: RequestInit): Promise<Answer> {
  const response = await fetch(address, { credentials: 'same-origin', ...init });
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  let answer: Answer | null;
  try {
    answer = (await response.json()) as Answer | null;
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    // a login page instead of JSON
    throw new Error('The answer could not be read. Your session may have expired, reload the page.');
  }
  if (!answer || answer.success === false) throw new Error(answer?.error || 'Prologistics refused the request.');
  return answer;
}

export async function fetchEmployees(body: ReturnType<typeof toListBody>, signal?: AbortSignal): Promise<EmployeeList> {
  const { data } = await request(url('employees/list'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!data) throw new Error('The employees could not be loaded.');
  return readList(data);
}

const fetchOptions = async (types: readonly string[]) => {
  const params = new URLSearchParams(types.map(type => ['type[]', type]));
  return (await request(`${url('filtersOptions')}?${params}`)).options ?? {};
};

export type Lists = {
  departments: Option[];
  companies: Option[];
  abbreviations: Option[];
  statuses: Option[];
  educations: Education[];
};

export async function fetchLists(): Promise<Lists> {
  const options = await fetchOptions([
    'departments',
    'emp_companies',
    'department_abbrevs',
    'emp_educations',
    'timestamp_states',
  ]);
  return {
    departments: readMap(options.departments),
    companies: readMap(options.emp_companies),
    // the filter sends the abbreviation itself, not its key
    abbreviations: readMap(options.department_abbrevs).map(({ label }) => ({ value: label, label })),
    statuses: readMap(options.timestamp_states),
    educations: readEducations(options.emp_educations),
  };
}

/** Photos and the details of the hover card. One answer of 3 MB for everybody, there is no smaller one. */
export const fetchPeople = async (): Promise<Map<string, Person>> =>
  readPeople((await fetchOptions(['employees'])).employees);

const send = async (action: string, fields: Record<string, string>) =>
  (await request(url(`employees/${action}`), { method: 'POST', body: new URLSearchParams(fields) })).data as
    Record<string, unknown> | undefined;

export const saveMonitored = (id: number, monitored: boolean) =>
  send('saveMonitor', { emp_id: String(id), is_monitored: monitored ? '1' : '0' });

export const saveInactive = (id: number, inactive: boolean) =>
  send('setInactive', { emp_id: String(id), is_inactive: inactive ? '1' : '0' });

export const saveEducations = (id: number, changes: readonly EducationChange[]) => {
  const fields: Record<string, string> = { emp_id: String(id) };
  changes.forEach((change, index) => {
    fields[`educations[${index}][educ_id]`] = change.id;
    if ('deleted' in change) fields[`educations[${index}][deleted]`] = '1';
    else fields[`educations[${index}][date_on]`] = change.date;
  });
  return send('saveEducationDates', fields);
};

/** Prints and exports are answers to a form, opened in a new tab so that this page stays. */
export function openForm(action: 'print' | 'exportCsv', fields: readonly [name: string, value: string][]) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url(`employees/${action}`);
  form.target = '_blank';
  for (const [name, value] of fields) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
  form.remove();
}
