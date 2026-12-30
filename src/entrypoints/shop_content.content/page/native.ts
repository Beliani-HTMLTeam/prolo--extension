import { useCallback, useEffect, useRef, useState } from 'react';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { config } from '@/config/prolo';
import { clickMainUpdateButton, LANGUAGE_UPDATE_DELAY_MS, sleep } from '../actions';
import { getChanged, isSameValues, isTracked, type Values } from './model';

/**
 * The native form stays the only source of the page: the new cards show its fields and write into them, and saving
 * presses its own buttons. The textareas are only read here, never written, moved or styled.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const EDITOR = 'textarea[name^="html["]';
const CATEGORY = 'category_id';

export const findForm = (doc: Document): HTMLFormElement | null =>
  doc.querySelector<HTMLInputElement>('td.rightSideBlock input[name="name"]#name')?.form ?? null;

const isControl = (element: Element): element is Control =>
  element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;

const getControls = (form: HTMLFormElement): Control[] =>
  Array.from(form.elements).filter(
    (element): element is Control => isControl(element) && element.type !== 'hidden' && isTracked(element.name),
  );

export const getControl = (form: HTMLFormElement, name: string): Control | undefined =>
  Array.from(form.elements).find(
    (element): element is Control => isControl(element) && element.type !== 'hidden' && element.name === name,
  );

/** "---" and empty texts stand for "nothing picked". */
const isBlank = (option: HTMLOptionElement) => /^-*$/.test(option.text.trim());

function readControl(control: Control): string {
  if (control instanceof HTMLSelectElement) {
    return Array.from(control.selectedOptions)
      .filter(option => !isBlank(option))
      .map(option => option.value)
      .join(',');
  }
  if (control.type === 'checkbox') return (control as HTMLInputElement).checked ? '1' : '';
  return control.value;
}

/** What the server sent, whatever was typed since. */
function readStored(control: Control): string {
  if (control instanceof HTMLSelectElement) {
    const stored = Array.from(control.options).filter(option => option.defaultSelected && !isBlank(option));
    return (control.multiple ? stored : stored.slice(-1)).map(option => option.value).join(',');
  }
  if (control.type === 'checkbox') return (control as HTMLInputElement).defaultChecked ? '1' : '';
  return control.defaultValue;
}

const readForm = (form: HTMLFormElement): Values =>
  Object.fromEntries(getControls(form).map(control => [control.name, readControl(control)]));

const getEditors = (form: HTMLFormElement) => Array.from(form.querySelectorAll<HTMLTextAreaElement>(EDITOR));
const readEditors = (form: HTMLFormElement): Values =>
  Object.fromEntries(getEditors(form).map(editor => [editor.name, editor.value]));

const readStoredForm = (form: HTMLFormElement): Values =>
  Object.fromEntries([
    // the page's scripts rebuild the options of the category, so its first value cannot be compared
    ...getControls(form)
      .filter(control => control.name !== CATEGORY)
      .map(control => [control.name, readStored(control)]),
    ...getEditors(form).map(editor => [editor.name, editor.defaultValue]),
  ]);

/** Fields and code as they were when the page was opened. */
function readBaseline(form: HTMLFormElement): { fields: Values; editors: Values } {
  // scripts of the page pick options while it loads; the texts can be restored by the browser after a reload
  const fields = getControls(form).map(control => [
    control.name,
    control instanceof HTMLSelectElement ? readControl(control) : readStored(control),
  ]);
  return {
    fields: Object.fromEntries(fields),
    editors: Object.fromEntries(getEditors(form).map(editor => [editor.name, editor.defaultValue])),
  };
}

const languageUpdateButton = (editor: HTMLTextAreaElement) =>
  editor.closest('td')?.querySelector<HTMLInputElement>('input[type="button"][onclick*="updateHtml("]');

function writeControl(control: Control, value: string) {
  if (control instanceof HTMLSelectElement) {
    const picked = value ? value.split(',') : [];
    const options = Array.from(control.options);
    for (const option of options) option.selected = picked.includes(option.value);
    if (picked.length === 0 && !control.multiple) control.selectedIndex = options.findIndex(isBlank);
  } else {
    control.value = value;
  }
  control.dispatchEvent(new Event('input', { bubbles: true }));
  // a text field reports the change when it is left, see `commit`
  if (control instanceof HTMLSelectElement) control.dispatchEvent(new Event('change', { bubbles: true }));
}

export function useNativeForm(form: HTMLFormElement) {
  const baseline = useRef<ReturnType<typeof readBaseline>>(undefined);
  baseline.current ??= readBaseline(form);
  const [values, setValues] = useState(() => readForm(form));
  const [touchedEditors, setTouchedEditors] = useState<string[]>([]);

  const sync = useCallback(() => {
    const next = readForm(form);
    setValues(current => (isSameValues(current, next) ? current : next));
    const touched = getChanged(baseline.current!.editors, readEditors(form));
    setTouchedEditors(current => (current.join() === touched.join() ? current : touched));
  }, [form]);

  useEffect(() => {
    const onClick = ({ target }: Event) => {
      const editor = getEditors(form).find(item => languageUpdateButton(item) === target);
      // the page saves this code in the background, without a reload
      if (editor) baseline.current!.editors[editor.name] = editor.value;
      sync();
    };
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
    form.addEventListener('click', onClick);
    // the page's own scripts (paste, translations, "Copy name") set values without an event
    const timer = setInterval(sync, 1000);
    sync();
    return () => {
      form.removeEventListener('input', sync);
      form.removeEventListener('change', sync);
      form.removeEventListener('click', onClick);
      clearInterval(timer);
    };
  }, [form, sync]);

  const change = useCallback(
    (name: string, value: string) => {
      const control = getControl(form, name);
      if (!control || control.disabled) return;
      writeControl(control, value);
      sync();
    },
    [form, sync],
  );

  /** A text field was left after an edit. */
  const commit = useCallback(
    (name: string) => getControl(form, name)?.dispatchEvent(new Event('change', { bubbles: true })),
    [form],
  );

  return { values, changed: getChanged(baseline.current.fields, values), touchedEditors, change, commit, sync };
}

export type NativeForm = ReturnType<typeof useNativeForm>;

const readOptions = (form: HTMLFormElement, name: string): Option[] => {
  const control = getControl(form, name);
  if (!(control instanceof HTMLSelectElement)) return [];
  return Array.from(control.options)
    .filter(option => !isBlank(option))
    .map(option => ({ value: option.value, label: option.text.replace(/\s+/g, ' ').trim() }));
};

/** Options of a native select, also after a script of the page replaced them. */
export function useNativeOptions(form: HTMLFormElement, name: string): Option[] {
  const [options, setOptions] = useState(() => readOptions(form, name));
  useEffect(() => {
    const control = getControl(form, name);
    if (!control) return;
    const observer = new MutationObserver(() => setOptions(readOptions(form, name)));
    observer.observe(control, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [form, name]);
  return options;
}

export type Link = { text: string; href: string };

/** "Was changed by … on …" next to a native field. */
export function readStamp(form: HTMLFormElement, name: string): Link | null {
  const link = getControl(form, name)?.closest('td')?.querySelector<HTMLAnchorElement>('a[href*="change_log.php"]');
  const text = link?.textContent?.replace(/\s+/g, ' ').trim();
  return link && text ? { text, href: link.href } : null;
}

export const pageUrl = (id: string, shopId: string) =>
  `${window.location.origin}${config.paths.shopContent}?id=${encodeURIComponent(id)}&shop_id=${encodeURIComponent(shopId)}`;

/**
 * Names of what somebody else saved since this tab was opened. The form sends all its fields, so saving would put the
 * old values back.
 */
export function useServerCheck(form: HTMLFormElement, id: string, shopId: string) {
  const stored = useRef<Values>(undefined);
  stored.current ??= readStoredForm(form);

  // code saved with the button next to it is the server's version now
  useEffect(() => {
    const onClick = ({ target }: Event) => {
      const editor = getEditors(form).find(item => languageUpdateButton(item) === target);
      if (editor) stored.current![editor.name] = editor.value;
    };
    form.addEventListener('click', onClick);
    return () => form.removeEventListener('click', onClick);
  }, [form]);

  return useCallback(async (): Promise<string[]> => {
    const response = await fetch(pageUrl(id, shopId), { credentials: 'include', cache: 'no-store' });
    if (!response.ok) throw new Error(`The server answered ${response.status}. Try again.`);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const latest = findForm(doc);
    if (!latest || readPage(doc)?.id !== id) {
      throw new Error('The page could not be loaded. You may be logged out: log in in another tab and try again.');
    }
    return getChanged(stored.current!, readStoredForm(latest));
  }, [form, id, shopId]);
}

/** Saves like "Real update": first the edited code with the buttons next to it, then the whole form. */
export async function saveForm(form: HTMLFormElement, editorNames: readonly string[]) {
  const editors = getEditors(form).filter(editor => editorNames.includes(editor.name));
  for (const editor of editors) {
    const button = languageUpdateButton(editor);
    if (!button) throw new Error(`The Update button of ${editor.name} is not on the page.`);
    button.click();
  }
  if (editors.length > 0) await sleep(LANGUAGE_UPDATE_DELAY_MS);
  if (!clickMainUpdateButton()) throw new Error('The Update button is not on the page. Use the classic page.');
}

export const copyName = () => document.querySelector<HTMLInputElement>('#copyName')?.click();

export type PageLanguage = { value: string; label: string; picked: boolean };

/** Languages of the native "Select Languages" form; "All" and "---" are shortcuts of the native list. */
export const readPageLanguages = (): PageLanguage[] =>
  Array.from(document.querySelector<HTMLSelectElement>('select[name="lang[]"]')?.options ?? [])
    .filter(option => !/^__\w+__$/.test(option.value))
    .map(option => ({ value: option.value, label: option.text.trim(), picked: option.selected }));

/** Loads the page again with these languages. */
export function loadLanguages(values: readonly string[]) {
  const select = document.querySelector<HTMLSelectElement>('select[name="lang[]"]');
  if (!select) return;
  for (const option of Array.from(select.options)) option.selected = values.includes(option.value);
  select.form?.querySelector<HTMLInputElement>('input[type="submit"][name="edit"]')?.click();
}

export type PageInfo = {
  id: string;
  shopId: string;
  status: string;
  active: boolean;
  statusStamp: Link | null;
  listHref: string | null;
  shopLinks: Link[];
  /** "Deactivate and update" or "Activate and update". */
  toggleLabel: string | null;
};

/** `null` when this is not the edit page of one content. */
export function readPage(doc: Document): PageInfo | null {
  const head = doc.querySelector('#fulltable');
  const form = findForm(doc);
  const id = /Edit content #(\d+)/.exec(head?.textContent ?? '')?.[1];
  if (!head || !form || !id) return null;
  const hidden = (name: string) =>
    form.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`)?.value ?? '';
  const status = head.querySelector('.banner_status');
  const stamp = head.querySelector<HTMLAnchorElement>('a[href*="change_log.php"]');
  return {
    id,
    shopId: new URLSearchParams(window.location.search).get('shop_id') ?? hidden('shop_id'),
    status: status?.textContent?.trim() ?? '',
    active: !!status?.classList.contains('banner_status_active'),
    statusStamp: stamp ? { text: stamp.textContent?.replace(/\s+/g, ' ').trim() ?? '', href: stamp.href } : null,
    listHref: head.querySelector<HTMLAnchorElement>('a[href*="shop_contents.php"]')?.href ?? null,
    shopLinks: Array.from(doc.querySelectorAll<HTMLAnchorElement>('#aliasForURL a:not([href*="change_log.php"])'))
      .filter(link => /^https?:/.test(link.href) && !link.href.includes('prologistics'))
      .map(link => ({ text: link.textContent?.trim() || new URL(link.href).hostname, href: link.href })),
    toggleLabel: form.querySelector<HTMLInputElement>('input#activate-button[type="submit"]')?.value ?? null,
  };
}
