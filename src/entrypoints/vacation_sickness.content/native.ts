import { fetchSheet, PAGE } from './api';
import { EMPTY_QUERY, toSearch, type Query } from './filters';
import {
  isSaved,
  readField,
  widenQuery,
  type Application,
  type ApprovalType,
  type Change,
  type Entry,
  type Sheet,
} from './model';
import { clean, findControl, findSheetForm, findTable, parseSheet, type ColumnKey, type NativeTable } from './parse';

/**
 * Changes go through the native page, opened in a hidden frame with the same filters: its own scripts check the rights,
 * ask their questions and send the requests. What the server took is read from a page loaded afterwards.
 */

const LOAD_TIMEOUT_MS = 30_000;
/** Pauses before each look at the result. */
const CHECKS_MS = [700, 1000, 1500, 2500, 4000];

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

type NativePage = { frame: HTMLIFrameElement; doc: () => Document };

async function openPage(query: Query): Promise<NativePage> {
  const frame = document.createElement('iframe');
  frame.className = 'prolo-vacation-frame';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  const loaded = new Promise<void>((resolve, reject) => {
    frame.addEventListener('load', () => resolve(), { once: true });
    setTimeout(() => reject(new Error('Prologistics took too long to answer. Nothing was sent.')), LOAD_TIMEOUT_MS);
  });
  frame.src = PAGE + toSearch(query);
  document.body.append(frame);
  // read again each time: applying loads another document into the frame
  const doc = () => frame.contentDocument ?? document.implementation.createHTMLDocument();
  try {
    await loaded;
    if (!parseSheet(doc())) throw new Error('Your session may have expired. Nothing was sent, reload the page.');
  } catch (error) {
    frame.remove();
    throw error;
  }
  return { frame, doc };
}

async function withPage<T>(query: Query, work: (page: NativePage) => Promise<T>): Promise<T> {
  const page = await openPage(query);
  try {
    return await work(page);
  } finally {
    page.frame.remove();
  }
}

/** Questions the native scripts ask inside the hidden page (bootbox) are asked here. */
function answerDialogs(doc: Document) {
  for (const box of Array.from(doc.querySelectorAll<HTMLElement>('.bootbox'))) {
    if (box.dataset.proloAnswered) continue;
    box.dataset.proloAnswered = '1';
    const button = (...names: string[]) =>
      names
        .map(name => box.querySelector<HTMLElement>(`[data-bb-handler="${name}"], .bootbox-${name}`))
        .find(item => !!item);
    const text = clean((box.querySelector('.modal-body, .bootbox-body') ?? box).textContent);
    const input = box.querySelector<HTMLInputElement>('.bootbox-input');
    const cancel = button('cancel');
    if (input) {
      const answer = window.prompt(text, input.value);
      if (answer !== null) input.value = answer;
      (answer === null ? cancel : button('confirm', 'accept'))?.click();
    } else if (cancel) {
      (window.confirm(text) ? button('confirm', 'accept') : cancel)?.click();
    } else {
      window.alert(text);
      (button('ok', 'accept', 'confirm') ?? box.querySelector<HTMLElement>('button'))?.click();
    }
  }
}

/** Loads the page until it shows the change. False when it never did. */
async function waitFor(page: NativePage, query: Query, isDone: (sheet: Sheet) => boolean): Promise<boolean> {
  for (const pause of CHECKS_MS) {
    await sleep(pause);
    answerDialogs(page.doc());
    if (isDone(await fetchSheet(query))) return true;
  }
  return false;
}

function press(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  control.value = value;
  if (control.value !== value) throw new Error('The native page does not offer this value. Nothing was sent.');
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

function findRow(doc: Document, id: string): { table: NativeTable; row: HTMLTableRowElement } {
  const table = findTable(doc);
  const row = table?.rows.find(item => item.id === id)?.row;
  if (!table || !row) throw new Error('This entry is no longer on the page. Refresh the list.');
  return { table, row };
}

/** A read-only comment is unlocked by a click on its box, when the account has the right. */
async function unlock(control: HTMLTextAreaElement | HTMLInputElement) {
  if (!control.readOnly) return;
  control.closest<HTMLElement>('[onclick]')?.click();
  for (let wait = 0; control.readOnly && wait < 2000; wait += 100) await sleep(100);
  if (control.readOnly) throw new Error('Your account may not change this comment. Nothing was sent.');
}

const NOT_TAKEN =
  'The page does not show the change, so the server probably did not take it. You may not have the rights for it.';

/** Saves one field after the other; throws at the first one the server does not take. */
export async function saveChanges(query: Query, entry: Entry, changes: readonly Change[]) {
  const wide = widenQuery(query, [
    entry.from,
    entry.to,
    ...changes.map(({ field, value }) => (isDay(field) ? value : '')),
  ]);
  await withPage(wide, async page => {
    const current = parseSheet(page.doc())?.entries.find(({ id }) => id === entry.id);
    if (current && changes.some(({ field }) => readField(current, field) !== readField(entry, field))) {
      throw new Error('Someone changed this entry in the meantime. Nothing was sent, refresh the list.');
    }
    for (const [index, change] of changes.entries()) {
      const { table, row } = findRow(page.doc(), entry.id);
      const control = findControl(table.cell(row, change.field));
      const saved = index > 0 ? ' The fields before it are saved.' : '';
      if (!control || control.disabled) throw new Error(`This field cannot be changed by your account.${saved}`);
      if (change.field === 'comment') await unlock(control as HTMLTextAreaElement);
      press(control, change.value);
      const isDone = await waitFor(page, wide, ({ entries }) => {
        const after = entries.find(({ id }) => id === entry.id);
        return !!after && isSaved(after, change);
      });
      if (!isDone) throw new Error(`${FIELD_NAMES[change.field]}: ${NOT_TAKEN}${saved}`);
    }
  });
}

const isDay = (field: Change['field']) => field === 'from' || field === 'to';
const FIELD_NAMES: Record<Change['field'], string> = {
  from: 'First day',
  to: 'Last day',
  type: 'Type',
  comment: 'Comment',
};

export async function decide(query: Query, entry: Entry, type: ApprovalType, value: string) {
  const wide = widenQuery(query, [entry.from, entry.to]);
  await withPage(wide, async page => {
    const { table, row } = findRow(page.doc(), entry.id);
    const control = findControl(table.cell(row, type));
    if (!control || control.disabled) throw new Error('Your account may not decide this.');
    if (control.value !== entry[type].value) {
      throw new Error('This was decided in the meantime. Nothing was sent, refresh the list.');
    }
    press(control, value);
    const label = entry[type].options.find(option => option.value === value)?.label ?? value;
    const isDone = await waitFor(page, wide, ({ entries }) => {
      const after = entries.find(({ id }) => id === entry.id);
      return !!after && (after[type].value === value || after[type].text === label);
    });
    if (!isDone) throw new Error(NOT_TAKEN);
  });
}

/** Entries a supervisor has not answered yet and this account may. */
export const getOpenDecisions = (entries: readonly Entry[], type: ApprovalType) =>
  entries.filter(entry => entry[type].options.length > 0 && entry[type].text === '');

/** The native "Set all empty to YES". `open` is what the user saw and agreed to. */
export async function approveAll(query: Query, type: ApprovalType, open: readonly Entry[]) {
  await withPage(query, async page => {
    const table = findTable(page.doc());
    const button = table
      ?.cell(table.head, type as ColumnKey)
      ?.querySelector<HTMLElement>('input[type="button"], button');
    const found = getOpenDecisions(parseSheet(page.doc())?.entries ?? [], type);
    if (!button) throw new Error('The native page has no button for this.');
    const known = new Set(open.map(({ id }) => id));
    if (found.length !== known.size || found.some(({ id }) => !known.has(id))) {
      throw new Error('The open requests changed in the meantime. Nothing was sent, refresh the list.');
    }
    button.click();
    if (!(await waitFor(page, query, ({ entries }) => getOpenDecisions(entries, type).length === 0))) {
      throw new Error('Not all of them are approved. Refresh the list to see which ones are left.');
    }
  });
}

/** Text the native page answers a refused application with, if it has any. */
const readMessage = (doc: Document) =>
  Array.from(doc.querySelectorAll('.rightSideBlock :is(.error, .alert, font[color="red"], [style*="color: red"])'))
    .map(item => clean(item.textContent))
    .find(Boolean);

export async function apply({ user, company, type, from, to }: Application, isSelf: boolean) {
  const query: Query = { ...EMPTY_QUERY, from, to, activeUsers: isSelf ? [] : [user] };
  await withPage(query, async page => {
    const before = new Set(parseSheet(page.doc())?.entries.map(({ id }) => id));
    const form = findSheetForm(page.doc());
    const field = (name: string) => form?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    const button = field('apply');
    const [person, employer, kind, start, end] = [
      'app_username',
      'new_company_id_app',
      'app_type',
      'app_date_from',
      'app_date_to',
    ].map(field);
    if (!button || !person || !kind || !start || !end) {
      throw new Error('The native form could not be read. Nothing was sent, use the classic page.');
    }
    if (person.value !== user) press(person, user);
    if (employer && company) {
      // the companies of another person are loaded by a script
      for (let wait = 0; wait < 5000 && !hasOption(employer, company); wait += 200) await sleep(200);
      press(employer, company);
    }
    press(kind, type);
    press(start, from);
    press(end, to);
    button.click();
    const isDone = await waitFor(page, query, ({ entries }) => entries.some(({ id }) => !before.has(id)));
    if (!isDone) {
      throw new Error(
        readMessage(page.doc()) ??
          'The new entry does not show up. Check the list before you apply again, so that it is not there twice.',
      );
    }
  });
}

const hasOption = (control: HTMLInputElement | HTMLSelectElement, value: string) =>
  control.tagName !== 'SELECT' ||
  Array.from((control as HTMLSelectElement).options).some(option => option.value === value);

/** Ticks the rows in the native page and presses its "Export". The file comes from there, so the frame stays a while. */
export async function exportRows(query: Query, ids: ReadonlySet<string>, mapping: string) {
  const { frame, doc } = await openPage(query);
  try {
    const rows = findTable(doc())?.rows.filter(({ id }) => ids.has(id)) ?? [];
    if (rows.length !== ids.size) throw new Error('Some of the rows are no longer on the page. Refresh the list.');
    for (const { row } of rows) row.querySelector<HTMLElement>('[name="employee-checkbox"]')?.click();
    const select = doc().querySelector<HTMLSelectElement>('#mapping_settings_vacation_export');
    const button = doc().querySelector<HTMLInputElement>('#mapping_settings_vacation_export_button');
    if (!select || !button) throw new Error('The native page has no export.');
    press(select, mapping);
    for (let wait = 0; button.disabled && wait < 3000; wait += 100) await sleep(100);
    if (button.disabled) throw new Error('The native page does not allow this export.');
    button.click();
  } catch (error) {
    frame.remove();
    throw error;
  }
  for (let wait = 0; wait < 5000; wait += 500) {
    await sleep(500);
    answerDialogs(doc());
  }
  setTimeout(() => frame.remove(), 60_000);
}
