import type { Option } from '@/entrypoints/issue_list.content/options';
import type { Approval, ApprovalType, EventItem, Lists, Sheet, Stamp, TimeCell, TimeField } from './model';

/**
 * Reads the native page: the one in this tab (its scripts have changed the controls already) or a fetched copy (as the
 * server sent it).
 */

const FORM = '#timestampFilterForm';
const TABLE = 'table.timestamp_filter_table';
const TIME = /\d{1,3}:\d{2}:\d{2}/;

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const textOf = (node: Element | null | undefined) => clean(node?.textContent);

export const findForm = (doc: Document) => doc.querySelector<HTMLFormElement>(FORM);

/** Text of a cell without the parts that are read on their own. */
function restOf(cell: Element, parts: string): string {
  const copy = cell.cloneNode(true) as Element;
  for (const part of Array.from(copy.querySelectorAll(parts))) part.remove();
  return textOf(copy);
}

const LIST_FIELDS: Record<keyof Lists, { name: string; all: string }> = {
  companies: { name: 'company_id', all: '' },
  departments: { name: 'dep[]', all: '' },
  activeUsers: { name: 'active_user', all: '' },
  inactiveUsers: { name: 'inactive_user', all: '' },
  places: { name: 'working_place_id', all: '' },
  statuses: { name: 'status_ids[]', all: '-1' },
  approvals: { name: 'approval_status[]', all: '-1' },
  ips: { name: 'ip_filter', all: '0' },
  breaks: { name: 'total_break_time_achieved', all: '' },
};

export const findSelect = (doc: Document, name: string) =>
  Array.from(findForm(doc)?.querySelectorAll('select') ?? []).find(select => select.name === name);

export function parseLists(doc: Document): Lists {
  const read = ({ name, all }: { name: string; all: string }): Option[] =>
    Array.from(findSelect(doc, name)?.options ?? [])
      .filter(({ value }) => value !== '' && value !== all)
      .map(option => ({ value: option.value, label: textOf(option) || option.value }));
  return Object.fromEntries(Object.entries(LIST_FIELDS).map(([key, field]) => [key, read(field)])) as Lists;
}

/** Lists that belong to these native fields. */
export const findListKeys = (names: ReadonlySet<string>) =>
  (Object.keys(LIST_FIELDS) as (keyof Lists)[]).filter(key => names.has(LIST_FIELDS[key].name));

/** The account sees only itself. Read from the markup, because the lists of people are filled later by a script. */
export const isOwnPage = (doc: Document) =>
  !!doc.querySelector(`${TABLE}--restricted`) && parseLists(doc).departments.length <= 1;

export const parseCompany = (doc: Document) => findSelect(doc, 'company_id')?.value ?? '';

function parseTime(cell: HTMLElement | undefined, field: TimeField, requestedValue: string | undefined): TimeCell {
  const empty = { stampId: '', date: '', time: '', requested: null, note: '' };
  if (!cell) return empty;
  const text = textOf(cell);
  const date = /\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? '';
  const link = cell.querySelector<HTMLElement>(`[id^="${field}_a["]`);
  if (!link) return { ...empty, date, time: TIME.exec(text)?.[0] ?? '' };

  const shown = textOf(link);
  const time = TIME.exec(link.dataset.currentTime ?? shown)?.[0] ?? '';
  // the server marks a request with its time or just with a flag; the link can then show the asked time
  const isRequested = !!requestedValue && requestedValue !== '0';
  const asked = TIME.exec(requestedValue ?? '')?.[0] ?? TIME.exec(shown.replace(time, ''))?.[0];
  return {
    stampId: /\[(\d+)\]/.exec(link.id)?.[1] ?? '',
    date,
    time,
    requested: isRequested ? (asked ?? 'requested') : null,
    note: clean(restOf(cell, `[id^="${field}_a["]`).replace(date, '')),
  };
}

function parseEvents(cell: HTMLElement | undefined): EventItem[] {
  return Array.from(cell?.querySelectorAll('.predefined-event__item') ?? []).flatMap(item => {
    const select = item.querySelector<HTMLSelectElement>('select[name="predefinedEvent"]');
    if (!select) return [];
    // an input as sent by the server; the page's script puts its own control in its place
    const raw = item.querySelector<HTMLInputElement>('input.predefined-event__time');
    const control = item.querySelector('.container_predefined-event__time');
    const input = raw ?? control?.querySelector<HTMLInputElement>('input:not([type="hidden"])');
    const stored = (raw ?? control?.querySelector<HTMLInputElement>('input[type="hidden"]'))?.value ?? '';
    const eventId = select.dataset.timestampEventId || select.getAttribute('data-timestamp_event_id') || '';
    const log = item.querySelector('.log-event__time') ?? cell?.querySelector('.log-event__time');
    return [
      {
        eventId,
        field: select.dataset.field || 'event_id_logout',
        value: select.value,
        label: select.value ? textOf(select.selectedOptions[0]) : '',
        time: select.value ? (/[+-]?\d{1,3}:\d{2}:\d{2}/.exec(stored)?.[0] ?? '') : '',
        canEdit: !select.disabled,
        canEditTime: !!input && !input.disabled && !!select.value && eventId !== '',
        log: textOf(log),
      },
    ];
  });
}

function parseApproval(cell: HTMLElement | undefined, stampId: string): Approval {
  if (!cell) return { text: '', log: '', canDecide: false, stampId };
  const select = cell.querySelector('select');
  const [rest, ...logged] = restOf(cell, '.timestamp-sv-approval-log, select, .select2').split(/\s*(?=Changed by )/);
  const text = select?.value ? textOf(select.selectedOptions[0]) : rest;
  return {
    text: /^[—–-]*$/.test(text) ? '' : text,
    log: textOf(cell.querySelector('.timestamp-sv-approval-log')) || logged.join(' '),
    canDecide: !!select && !select.disabled,
    stampId: /\((\d+)/.exec(select?.getAttribute('onchange') ?? '')?.[1] ?? stampId,
  };
}

/** Columns this page shows itself; all others are passed on as text. */
const HEADS = [
  '#',
  'user',
  'department',
  'company',
  'weekday',
  'from',
  'to',
  'predefined event',
  'comment',
  'absence',
  'working time',
  'timediff',
  'break time',
  'break time sum',
  'break diff',
  'approval status',
  'direct supervisor approval',
  'main supervisor approval',
];

/** null when the document is not the time stamp page (logged out). */
export function parseSheet(doc: Document): Sheet | null {
  const table = doc.querySelector<HTMLTableElement>(TABLE);
  const [head, ...rows] = Array.from(table?.rows ?? []);
  if (!head || !findForm(doc)) return null;

  const heads = Array.from(head.cells, textOf);
  const names = heads.map(name => name.toLowerCase());
  const extras = heads.flatMap((name, index) => (HEADS.includes(names[index]) ? [] : [{ name, index }]));

  const stamps: Stamp[] = [];
  const balances: Sheet['balances'] = [];
  let period: Sheet['period'] = null;

  for (const [index, row] of rows.entries()) {
    const cells = Array.from(row.cells);
    if (row.dataset.timestampId === undefined) {
      const [label = '', worked = '', diff = ''] = cells.map(textOf);
      const date = /^total per (\d{4}-\d{2}-\d{2})/i.exec(label)?.[1];
      if (date) balances.push({ date, worked, diff });
      else if (/^total for/i.test(label) && worked) period = { worked, diff };
      continue;
    }
    const cell = (name: string): HTMLElement | undefined => cells[names.indexOf(name)];
    const text = (name: string) => textOf(cell(name));
    const { timestampId: id = '', direct = '', main = '', requestedFrom, requestedTo } = row.dataset;
    const preview = cell('user')?.querySelector<HTMLElement>('[data-username]');
    const comment = cell('comment')?.querySelector('textarea');
    const from = parseTime(cell('from'), 'time_from', requestedFrom);
    stamps.push({
      key: id || `row-${index}`,
      id,
      login: preview?.dataset.username ?? text('user'),
      person: text('user'),
      department: text('department'),
      company: text('company'),
      weekday: text('weekday'),
      from,
      to: parseTime(cell('to'), 'time_to', requestedTo),
      events: parseEvents(cell('predefined event')),
      comment: (comment ? comment.value : text('comment')).trim(),
      // read-only at first, but a click unlocks it unless the wrapper holds a value
      canComment:
        id !== '' && !!comment && !comment.disabled && (!comment.readOnly || !comment.parentElement?.dataset.value),
      absence: text('absence'),
      color: row.style.backgroundColor,
      worked: text('working time'),
      diff: text('timediff'),
      breakTime: text('break time'),
      breakSum: text('break time sum'),
      breakDiff: text('break diff'),
      approval: text('approval status').replace(/^[—–-]+$/, ''),
      direct: parseApproval(cell('direct supervisor approval'), id),
      main: parseApproval(cell('main supervisor approval'), id),
      supervisors: { direct, main } satisfies Record<ApprovalType, string>,
      extra: extras.map(extra => textOf(cells[extra.index])),
    });
  }

  const scripts = Array.from(doc.scripts, script => script.textContent ?? '');
  const canChange = scripts.map(code => /loggedUserCanChangeTimestamp\s*=\s*["']?(\w+)/.exec(code)?.[1]).find(Boolean);
  const events = table?.querySelector<HTMLSelectElement>('select[name="predefinedEvent"]');
  return {
    stamps,
    extraHeads: extras.map(({ name }) => name),
    period,
    balances,
    eventOptions: Array.from(events?.options ?? [])
      .filter(option => option.value && !option.disabled && textOf(option))
      .map(option => ({ value: option.value, label: textOf(option) })),
    needsRequest: canChange !== '1' && canChange !== 'true',
  };
}
