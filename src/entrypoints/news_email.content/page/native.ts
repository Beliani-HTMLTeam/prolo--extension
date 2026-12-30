import { useCallback, useEffect, useState } from 'react';
import { fetchNewsletter } from './api';
import { FORM_NAMES, isSame, type Fields, type Newsletter } from './model';
import { findForm } from './parse';

/**
 * Parts whose requests are built by the page's own scripts (details, reminder, issue logs): the hidden native controls
 * are filled and pressed. Their scripts listen to real DOM events, so this works from the content script's world.
 */

/** The page's own body editor; it is only placed between the new cards, never moved or changed. */
const EDITOR = '.prolo-editor-area';

/** Whether text was typed in the editor (source view) and not saved with its "Update body" button, which reloads. */
export function useEditorTouched(): boolean {
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const area = document.querySelector(EDITOR);
    if (!area) return;
    let start: string | null = null;
    const onFocus = ({ target }: Event) => {
      if (target instanceof HTMLTextAreaElement) start ??= target.value;
    };
    const onInput = ({ target }: Event) => {
      if (target instanceof HTMLTextAreaElement) setTouched(target.value !== start);
    };
    area.addEventListener('focusin', onFocus);
    area.addEventListener('input', onInput);
    return () => {
      area.removeEventListener('focusin', onFocus);
      area.removeEventListener('input', onInput);
    };
  }, []);
  return touched;
}

export const isInEditor = (target: EventTarget | null) => target instanceof Element && !!target.closest(EDITOR);

/**
 * "Update body" submits the whole native form, hidden fields included. They get the saved values, so that it never
 * sends back what this tab loaded earlier.
 */
export function syncNativeForm(fields: Fields) {
  const form = findForm(document);
  if (!form) return;
  for (const [key, name] of Object.entries(FORM_NAMES) as [keyof Fields, string][]) {
    const values = ([] as string[]).concat(fields[key]);
    for (const control of Array.from(form.elements)) {
      if (control instanceof HTMLSelectElement && control.name === name && !control.disabled) {
        for (const option of Array.from(control.options)) option.selected = values.includes(option.value);
      } else if (
        (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
        control.name === name
      ) {
        control.value = values[0] ?? '';
      }
    }
  }
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Sets a details field; the native handler saves it. Resolves once the server has the value. */
export async function saveDetail(id: string, name: string, value: readonly string[]): Promise<Newsletter> {
  const select = Array.from(findForm(document)?.querySelectorAll('select') ?? []).find(item => item.name === name);
  if (!select) throw new Error('This field is not on the page any more. Reload it.');
  for (const option of Array.from(select.options)) option.selected = value.includes(option.value);
  select.dispatchEvent(new Event('change', { bubbles: true }));

  for (const delay of [700, 2500]) {
    await wait(delay);
    const newsletter = await fetchNewsletter(id);
    const field = newsletter.details.find(item => item.name === name);
    if (field && isSame(field.value, value)) return newsletter;
  }
  throw new Error('The server did not take the change. Refresh to see what is saved.');
}

/** Copies the details to the whole family; the page shows the server's answer itself. */
export function copyDetailsToFamily(): boolean {
  const button = document.querySelector<HTMLInputElement>('td.rightSideBlock input.copy_content');
  button?.click();
  return !!button;
}

const reminderStatus = () =>
  (document.querySelector('#div_alarm_status-0')?.textContent ?? '').replace(/\s+/g, ' ').trim();

export const getReminder = () => ({
  available: !!document.querySelector('#btn_alarm_set-0'),
  status: reminderStatus(),
  date: document.querySelector<HTMLInputElement>('#date_alarm-0')?.value ?? '',
  comment: document.querySelector<HTMLTextAreaElement>('#comment_alarm-0')?.value ?? '',
});

/** Sets the reminder, or removes it with `null`, and returns the status the page shows afterwards. */
export async function changeReminder(next: { date: string; comment: string } | null): Promise<string> {
  const date = document.querySelector<HTMLInputElement>('#date_alarm-0');
  const comment = document.querySelector<HTMLTextAreaElement>('#comment_alarm-0');
  const button = document.querySelector<HTMLInputElement>(next ? '#btn_alarm_set-0' : '#btn_alarm_del-0');
  if (!date || !comment || !button) throw new Error('The reminder is not on this page.');
  if (next) {
    date.value = next.date;
    comment.value = next.comment;
  }
  const before = reminderStatus();
  button.click();
  for (let i = 0; i < 20; i++) {
    await wait(200);
    if (reminderStatus() !== before) break;
  }
  return reminderStatus();
}

export type MirrorCell = { text: string; href: string | null; press: { label: string; run: () => void }[] };
export type Mirror = { head: string[]; rows: MirrorCell[][] };

const EMPTY_MIRROR: Mirror = { head: [], rows: [] };
const cellText = (cell: Element) => (cell.textContent ?? '').replace(/\s+/g, ' ').trim();

function readMirror(anchorId: string): Mirror {
  const table = document.getElementById(anchorId)?.closest('table');
  // the first row is the title of the table
  const [, head, ...rows] = Array.from(table?.rows ?? []);
  if (!head) return EMPTY_MIRROR;
  return {
    head: Array.from(head.cells, cellText),
    rows: rows.map(row =>
      Array.from(row.cells, cell => ({
        text: cellText(cell),
        href: cell.querySelector<HTMLAnchorElement>('a[href*=".php"], a[href^="/"]')?.href ?? null,
        press: Array.from(
          cell.querySelectorAll<HTMLElement>('input[type="button"], button, a[onclick], img[onclick]'),
          control => ({
            label: (control as HTMLInputElement).value || cellText(control) || 'Delete',
            run: () => control.click(),
          }),
        ),
      })),
    ),
  };
}

/** Rows of a native table the page keeps up to date itself (issue logs, reminders). */
export function useNativeTable(anchorId: string): Mirror {
  const [mirror, setMirror] = useState<Mirror>(EMPTY_MIRROR);
  const read = useCallback(() => setMirror(readMirror(anchorId)), [anchorId]);
  useEffect(() => {
    read();
    const table = document.getElementById(anchorId)?.closest('table');
    if (!table) return;
    const observer = new MutationObserver(read);
    observer.observe(table, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [anchorId, read]);
  return mirror;
}

/** Opens the page's own "Create new issue" dialog, which links the issue to this newsletter. */
export const openIssueDialog = () => document.querySelector<HTMLElement>('td.rightSideBlock .issueLog')?.click();
