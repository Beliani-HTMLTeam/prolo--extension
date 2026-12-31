import {
  DEVICES,
  MAIN_MEDIA,
  mediaName,
  sortLanguages,
  type Link,
  type Media,
  type MediaMap,
  type Values,
} from './model';

/** Reads the native page: the live document, or one that was fetched to compare it. */

export type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const NO_VALUE_TYPES = ['file', 'button', 'submit', 'reset', 'search', 'image'];
const IGNORED_NAMES = ['id', 'shop_id'];

export const findForm = (doc: Document): HTMLFormElement | null =>
  doc.querySelector<HTMLFormElement>('td.rightSideBlock form.banner-form');

const isControl = (element: Element): element is Control => ['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName);

/** Fields with a value. Some names are there twice (an old, hidden mobile table comes first): the last one counts. */
export const getControls = (form: HTMLFormElement): Control[] =>
  Array.from(form.elements).filter(
    (element): element is Control =>
      isControl(element) &&
      !!element.name &&
      !NO_VALUE_TYPES.includes(element.type) &&
      !IGNORED_NAMES.includes(element.name),
  );

export const getFileInput = (form: HTMLFormElement, name: string): HTMLInputElement | undefined =>
  Array.from(form.querySelectorAll<HTMLInputElement>('input[type="file"]'))
    .filter(input => input.name === name)
    .at(-1);

const cleanText = (element: Element | null | undefined) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** "---" and empty texts stand for "nothing picked". */
export const isBlank = (option: HTMLOptionElement) => /^-*$/.test((option.textContent ?? '').trim());

function readSelect(select: HTMLSelectElement, stored: boolean): string {
  const options = Array.from(select.options);
  let picked = options.filter(option => (stored ? option.defaultSelected : option.selected));
  if (stored && !select.multiple) picked = picked.length > 0 ? picked.slice(-1) : options.slice(0, 1);
  return picked
    .filter(option => !isBlank(option))
    .map(option => option.value)
    .join(',');
}

function readControl(control: Control, stored: boolean): string {
  if (control.tagName === 'SELECT') return readSelect(control as HTMLSelectElement, stored);
  const input = control as HTMLInputElement;
  if (input.type === 'checkbox') return (stored ? input.defaultChecked : input.checked) ? '1' : '';
  const value = stored ? input.defaultValue : input.value;
  // the browser turns everything else into black
  if (input.type === 'color') return /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : '#000000';
  return value;
}

/** `stored`: what the server sent, whatever was changed since. */
export function readValues(form: HTMLFormElement, stored = false): Values {
  const values: Values = {};
  for (const control of getControls(form)) {
    if (control.type === 'radio') {
      const radio = control as HTMLInputElement;
      if (stored ? radio.defaultChecked : radio.checked) values[control.name] = control.value;
      else values[control.name] ??= '';
    } else {
      values[control.name] = readControl(control, stored);
    }
  }
  return values;
}

/** `getAttribute`, as a parsed document resolves links against another address. */
function toUrl(value: string | null | undefined): string | null {
  if (!value || /^\s*(javascript:|#)/i.test(value)) return null;
  try {
    return new URL(value, window.location.href).href;
  } catch {
    return null;
  }
}

/** "Was changed by … on 2026-…" with the way to the change log. */
function readStamp(part: Element | null | undefined): Link | null {
  const link = Array.from(part?.querySelectorAll('a') ?? []).find(item => /\bon \d{4}-\d\d-\d\d/.test(cleanText(item)));
  const href = toUrl(link?.getAttribute('href'));
  return link && href ? { text: cleanText(link).replace(/^Was changed by/i, 'Changed by'), href } : null;
}

function readMedia(form: HTMLFormElement, name: string): Media | undefined {
  const row = getFileInput(form, name)?.closest('tr');
  const element = row?.querySelector('video, img');
  const source = element?.getAttribute('src') || element?.querySelector('source')?.getAttribute('src');
  const url = toUrl(source);
  if (!row || !element || !url) return undefined;
  return {
    url,
    kind: element.tagName === 'VIDEO' ? 'video' : 'image',
  };
}

const STAMPED = /^(banner_text|html|mobile_html)\[/;

export type BannerPage = {
  id: string;
  shopId: string;
  status: string;
  active: boolean;
  statusStamp: Link | null;
  listHref: string | null;
  languages: string[];
  media: MediaMap;
  stamps: Record<string, Link | null>;
};

/** `null` when this is not the edit page of one banner. */
export function readPage(doc: Document): BannerPage | null {
  const form = findForm(doc);
  const hidden = (name: string) =>
    form?.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`)?.defaultValue ?? '';
  const id = hidden('id');
  if (!form || !/^\d+$/.test(id)) return null;

  const head = doc.querySelector('#fulltable');
  const status = head?.querySelector('.banner_status');
  const controls = getControls(form);
  const pageLanguages = controls.flatMap(({ name }) => /^banner_text\[([^\]]+)\]$/.exec(name)?.[1] ?? []);
  const languages = sortLanguages(pageLanguages);
  if (languages.length === 0) return null;
  const mediaNames = [MAIN_MEDIA, ...DEVICES.flatMap(device => languages.map(language => mediaName(device, language)))];

  return {
    id,
    shopId: hidden('shop_id') || (new URLSearchParams(window.location.search).get('shop_id') ?? ''),
    status: cleanText(status),
    active: !!status?.classList.contains('banner_status_active'),
    statusStamp: readStamp(head),
    listHref: toUrl(head?.querySelector('.back_to_list a')?.getAttribute('href')),
    languages,
    media: Object.fromEntries(mediaNames.map(name => [name, readMedia(form, name)])),
    stamps: Object.fromEntries(
      controls
        .filter(({ name }) => STAMPED.test(name))
        .map(control => [control.name, readStamp(control.closest('td'))]),
    ),
  };
}
