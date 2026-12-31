import { config } from '@/config/prolo';
import {
  CATEGORIES,
  compareVersions,
  errorText,
  getChanged,
  getUnsaved,
  isCodeName,
  isOneTime,
  type Values,
} from './model';
import { pressCodeUpdate, takeOver, waitForCategories } from './native';
import { findForm, readPage, readValues, type BannerPage } from './parse';

/**
 * The page has no API. A save sends what the page's own "Update" sends (all fields of the native form, checked to be
 * the same), but in the background: after an error nothing that was typed is lost. The server answers alike in any case, so
 * the page is read again afterwards and compared with what was sent.
 */

const PAGE = `${window.location.origin}${config.paths.shopBanner}`;
export const bannerUrl = (id: string, shopId: string) =>
  `${PAGE}?id=${encodeURIComponent(id)}${shopId ? `&shop_id=${encodeURIComponent(shopId)}` : ''}`;

export type Version = { page: BannerPage; values: Values };

export async function fetchBanner({ id, shopId }: Pick<BannerPage, 'id' | 'shopId'>): Promise<Version> {
  const response = await fetch(bannerUrl(id, shopId), { credentials: 'include', cache: 'no-store' });
  if (!response.ok) throw new Error(`The server answered ${response.status}. Try again.`);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const form = findForm(doc);
  const page = readPage(doc);
  if (!form || page?.id !== id) {
    throw new Error('The banner could not be loaded. You may be logged out: log in in another tab and try again.');
  }
  return { page, values: readValues(form, true) };
}

async function post(form: HTMLFormElement) {
  // files are only on the classic page: one the browser restored after switching pages must not be sent unseen
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="file"]')) input.value = '';
  const data = new FormData(form);
  data.set('update', 'Update');
  // the answer is not needed: a redirect leads to a page of half a megabyte
  const response = await fetch(PAGE, { method: 'POST', body: data, credentials: 'include', redirect: 'manual' });
  if (response.type === 'opaqueredirect') return;
  if (!response.ok) throw new Error(`The server answered ${response.status}.`);
  // PHP can stop working when nobody waits for the end of its answer
  await response.arrayBuffer();
}

export type SaveResult =
  | ({ status: 'saved'; sent: Values; unsaved: string[]; merged: string[] } & Version)
  | ({ status: 'conflict'; names: string[] } & Version);

const CODE_UPDATE_MS = 1500;

/** `opened` is the version the changes were made on. A clash with a colleague is reported before anything is sent. */
export async function saveBanner(
  form: HTMLFormElement,
  page: BannerPage,
  opened: Values,
  overwrite: boolean,
): Promise<SaveResult> {
  await waitForCategories(form);
  const latest = await fetchBanner(page);
  const { clashes, updates } = compareVersions(opened, latest.values, readValues(form));
  // the raw page does not tell its categories: the page's scripts pick them
  const names = clashes.filter(name => name !== CATEGORIES);
  if (names.length > 0 && !overwrite) return { status: 'conflict', names, ...latest };

  // the form sends all fields: without this it would put the old values of a colleague's changes back
  const merged = updates.filter(name => name !== CATEGORIES);
  takeOver(form, Object.fromEntries(merged.map(name => [name, latest.values[name]])));

  const sent = readValues(form);
  let problem: string | null = null;
  try {
    await post(form);
  } catch (error) {
    // it can have arrived all the same, reading it back tells
    problem = errorText(error);
  }

  const readBack = async (): Promise<Version> => {
    try {
      return await fetchBanner(page);
    } catch {
      throw new Error('The banner was sent, but the result could not be loaded. Open the page again and check it.');
    }
  };
  let saved = await readBack();
  const edited = getChanged(latest.values, sent).filter(name => name !== CATEGORIES);
  const editedValues = Object.fromEntries(edited.map(name => [name, sent[name]]));
  const findUnsaved = () => getUnsaved(editedValues, saved.values);

  const codes = problem ? [] : findUnsaved().filter(isCodeName);
  if (codes.length > 0) {
    // the page has a button of its own for every code field
    for (const name of codes) pressCodeUpdate(form, name);
    await new Promise(resolve => setTimeout(resolve, CODE_UPDATE_MS));
    saved = await readBack();
  }

  const unsaved = findUnsaved();
  if (problem && (unsaved.length > 0 || edited.every(isOneTime))) throw new Error(problem);
  return { status: 'saved', sent, unsaved, merged, ...saved };
}
