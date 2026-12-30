import type { Option } from '@/entrypoints/issue_list.content/options';
import type { ApplyForm, Approval, Entry, Lists, Log, Sheet } from './model';

/**
 * Reads the native page: the one in this tab, a fetched copy, or the one in a hidden frame. Elements of a frame belong to
 * another window, so `instanceof` does not work here.
 */

export const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const textOf = (node: Element | null | undefined) => clean(node?.textContent);

export const findFilterForm = (doc: Document) => doc.querySelector<HTMLInputElement>('#dateFrom')?.form ?? null;
export const findSheetForm = (doc: Document) => doc.querySelector<HTMLFormElement>('form.emp_vacation_sickness');

/** `13. Vacation` → `Vacation`. */
const withoutNumber = (label: string) => label.replace(/^\d+\.?\s+(?=\S)/, '');

const readOptions = (select: HTMLSelectElement | null | undefined, all: string[] = ['']): Option[] =>
  Array.from(select?.options ?? [])
    .filter(option => !all.includes(option.value) && !option.disabled)
    .map(option => ({ value: option.value, label: textOf(option) || option.value }));

const LIST_FIELDS: Record<keyof Lists, { name: string; all: string[] }> = {
  companies: { name: 'company_id', all: [''] },
  activeUsers: { name: 'active_user[]', all: [''] },
  inactiveUsers: { name: 'inactive_user[]', all: [''] },
  departments: { name: 'dep[]', all: [''] },
  statuses: { name: 'status[]', all: ['', '0'] },
  types: { name: 'absence[]', all: ['', '0'] },
};

export function parseLists(doc: Document): Lists {
  const selects = Array.from(findFilterForm(doc)?.querySelectorAll('select') ?? []);
  return Object.fromEntries(
    Object.entries(LIST_FIELDS).map(([key, { name, all }]) => [
      key,
      readOptions(
        selects.find(select => select.name === name),
        all,
      ),
    ]),
  ) as Lists;
}

/** null when this account cannot apply here. */
export function parseApplyForm(doc: Document): ApplyForm | null {
  const form = findSheetForm(doc);
  const user = form?.querySelector<HTMLInputElement | HTMLSelectElement>('[name="app_username"]');
  const types = readOptions(form?.querySelector<HTMLSelectElement>('select[name="app_type"]'));
  if (!form?.querySelector('[name="apply"]') || !user || types.length === 0) return null;
  const company = form.querySelector<HTMLSelectElement>('[name="new_company_id_app"]');
  return {
    users: user.tagName === 'SELECT' ? readOptions(user as HTMLSelectElement) : [],
    user: user.value,
    person: user.tagName === 'SELECT' ? '' : textOf(user.closest('td')),
    companies: company?.tagName === 'SELECT' ? readOptions(company) : [],
    company: company?.value ?? '',
    types: types.map(({ value, label }) => ({ value, label: withoutNumber(label) })),
  };
}

export const parseExports = (doc: Document) =>
  readOptions(doc.querySelector<HTMLSelectElement>('#mapping_settings_vacation_export'));

const LOG = /On \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} by .*$/;

function parseLog(cell: Element | undefined): Log {
  const link = cell?.querySelector<HTMLAnchorElement>('a[href*="change_log.php"]');
  // the attribute: `href` of a fetched document is not resolved against this page
  return { text: textOf(link), url: link?.getAttribute('href') ?? '' };
}

/** The control a person would use in a cell. */
export const findControl = (cell: Element | undefined) =>
  cell?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'select, textarea, input:not([type="hidden"], [type="button"], [type="submit"])',
  ) ?? null;

function parseApproval(cell: HTMLElement | undefined): Approval {
  const control = findControl(cell);
  const select = control?.tagName === 'SELECT' ? (control as HTMLSelectElement) : null;
  const copy = cell?.cloneNode(true) as HTMLElement | undefined;
  for (const part of Array.from(copy?.querySelectorAll('select, .select2') ?? [])) part.remove();
  const text = textOf(copy);
  const log = LOG.exec(text)?.[0] ?? '';
  const plain = clean(text.replace(log, ''));
  const picked = select?.value ? textOf(select.selectedOptions[0]) : '';
  return {
    text: /^[—–-]*$/.test(picked || plain) ? '' : picked || plain,
    log,
    calendarUrl: cell?.querySelector('a[href*="calendarEvent"]')?.getAttribute('href') ?? '',
    options: select && !select.disabled ? readOptions(select) : [],
    value: select?.value ?? '',
  };
}

const HEADS = {
  person: 'employee',
  created: 'application date',
  from: 'date from',
  to: 'date to',
  days: 'vac days',
  daysLeft: 'vac days left',
  absenceDays: 'absence days',
  absenceYear: 'absence days, last 365 days',
  company: 'company',
  type: 'status',
  approval: 'approval status',
  direct: 'direct supervisor approval',
  main: 'main supervisor approval',
  comment: 'comment',
  filed: 'entered to personnel files',
};
export type ColumnKey = keyof typeof HEADS;

export type NativeTable = {
  head: HTMLTableRowElement;
  heads: string[];
  rows: { id: string; row: HTMLTableRowElement }[];
  cell: (row: HTMLTableRowElement, key: ColumnKey) => HTMLElement | undefined;
};

export function findTable(doc: Document): NativeTable | null {
  const rows = Array.from(findSheetForm(doc)?.querySelector('table')?.rows ?? []);
  const head = rows.find(row => {
    const names = Array.from(row.cells, cell => textOf(cell).toLowerCase());
    return names.includes(HEADS.person) && names.includes(HEADS.from);
  });
  if (!head) return null;
  const heads = Array.from(head.cells, textOf);
  const names = heads.map(name => name.toLowerCase());
  return {
    head,
    heads,
    rows: rows.flatMap(row => {
      const id =
        row.querySelector<HTMLElement>('[name="employee-checkbox"]')?.dataset.employeeId ??
        /\[(\d+)\]/.exec(row.querySelector('[name^="date_from_change["]')?.getAttribute('name') ?? '')?.[1];
      return id ? [{ id, row }] : [];
    }),
    cell: (row, key) => row.cells[names.indexOf(HEADS[key])],
  };
}

const toNumber = (text: string) => (/^-?\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : null);

/** null when the document is not the vacation page (logged out). */
export function parseSheet(doc: Document): Sheet | null {
  const table = findTable(doc);
  if (!table || !findFilterForm(doc)) return null;
  const known: string[] = Object.values(HEADS);
  const extras = table.heads.flatMap((name, index) =>
    name === '' || known.includes(name.toLowerCase()) ? [] : [{ name, index }],
  );

  let typeOptions: Option[] = [];
  const entries = table.rows.map(({ id, row }): Entry => {
    const cell = (key: ColumnKey) => table.cell(row, key);
    const text = (key: ColumnKey) => textOf(cell(key));
    // the page keeps the plain values of a row in a hidden input before it, for its export
    const before = row.previousElementSibling as HTMLElement | null;
    const data: DOMStringMap = before?.matches('input[data-username_name]') ? before.dataset : {};

    const from = findControl(cell('from'));
    const to = findControl(cell('to'));
    const type = findControl(cell('type'));
    const comment = findControl(cell('comment'));
    const select = type?.tagName === 'SELECT' ? (type as HTMLSelectElement) : null;
    if (select && !select.disabled && typeOptions.length === 0) {
      typeOptions = readOptions(select).map(({ value, label }) => ({ value, label: withoutNumber(label) }));
    }
    const typeId = select?.value || select?.dataset.value || '';
    const typeLabel = Array.from(select?.options ?? []).find(option => option.value === typeId);
    const profile = cell('person')?.querySelector('[onclick]')?.getAttribute('onclick') ?? '';

    return {
      id,
      login: decodeURIComponent(/original_username=([^'"&]+)/.exec(profile)?.[1] ?? ''),
      person: text('person') || clean(data.username_name),
      created: text('created'),
      from: from?.value || data.date_from || '',
      to: to?.value || data.date_to || '',
      days: toNumber(text('days')),
      daysLeft: toNumber(text('daysLeft')),
      absenceDays: toNumber(text('absenceDays')),
      absenceYear: toNumber(text('absenceYear')),
      company: text('company'),
      type: withoutNumber(textOf(typeLabel) || clean(data.disp_status)),
      typeId,
      color: row.style.backgroundColor || row.getAttribute('bgcolor') || '',
      approval: text('approval').replace(/^[—–-]+$/, ''),
      direct: parseApproval(cell('direct')),
      main: parseApproval(cell('main')),
      comment: (comment ? comment.value : text('comment')).trim(),
      filed: text('filed'),
      logs: { from: parseLog(cell('from')), to: parseLog(cell('to')), type: parseLog(cell('type')) },
      editable: {
        from: !!from && !from.disabled,
        to: !!to && !to.disabled,
        type: !!select && !select.disabled,
        // read-only at first: a click on its box asks whether this account may write
        comment: !!comment && !comment.disabled,
      },
      extra: extras.map(({ index }) => textOf(row.cells[index])),
    };
  });
  return { entries, extraHeads: extras.map(({ name }) => name), typeOptions };
}
