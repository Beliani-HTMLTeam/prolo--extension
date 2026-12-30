/**
 * Which category is open, and in which document. The native page takes the server 5 to 8 seconds, so
 * `public/rules/shop_cat.json` opens the address of a category in a light native page instead (menu and login, but no
 * content); `shop_cat_preload.content` then puts the address back.
 */

import { DEFAULT_SHOP_ID, parseSearch, toSearch } from '@/entrypoints/shop_catalogue.content/filters';

export const SHELL_PATH = '/react/settings_page/shop_catalogue_settings/';
export const SHELL_HASH = '#shop_cat?';

export const MATCHES = ['*://*.prologistics.info/shop_cat.php*', `*://*.prologistics.info${SHELL_PATH}*`];

const PAGE_PATH = '/shop_cat.php';
const CLASSIC_KEY = 'proloShopCat.classic';

type Address = Pick<Location, 'pathname' | 'search' | 'hash'>;

export const isShopCatPage = ({ pathname }: Address = window.location) => pathname === PAGE_PATH;

/** Address of the category the light page was opened for, null on any other page. */
export const readShellAddress = ({ pathname, hash }: Address = window.location): string | null =>
  pathname === SHELL_PATH && hash.startsWith(SHELL_HASH) ? `${PAGE_PATH}?${hash.slice(SHELL_HASH.length)}` : null;

/** Null without a category: the native page then prepares a new one. */
export function readCategoryId(address: Address = window.location): number | null {
  if (!isShopCatPage(address)) return null;
  const id = Number(new URLSearchParams(address.search).get('cat_id'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * The shop catalogue the category belongs to: active categories in English in the Swiss shop, the other shops open with
 * their own languages (English is not a main one everywhere).
 */
export function getCatalogueAddress({ search }: Pick<Location, 'search'> = window.location): string {
  const { shopId } = parseSearch(search);
  const languages = shopId === DEFAULT_SHOP_ID ? ['english'] : null;
  const query = toSearch({ shopId, status: 'active', languages, onlyMainIcon: true, text: '' });
  return `/react/settings_page/shop_catalogue/${query}`;
}

/** The rule leaves addresses with an unknown parameter alone, so this one always leads to the native page. */
export const toNativeAddress = (address: string) => `${address}&prolo_native=1`;

export const toPageAddress = (address: string) => address.replace(/&prolo_native=1\b/g, '');

export function readClassic(): boolean {
  try {
    return localStorage.getItem(CLASSIC_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveClassic(classic: boolean) {
  try {
    if (classic) localStorage.setItem(CLASSIC_KEY, '1');
    else localStorage.removeItem(CLASSIC_KEY);
  } catch {
    // storage blocked: the page cannot be switched
  }
}

/** Off for the classic page: the native buttons must lead back to it with the messages of the server. */
export async function setShell(enabled: boolean) {
  try {
    await browser.runtime.sendMessage({ action: 'shopCat:setShell', enabled });
  } catch {
    // only slower or one more redirect
  }
}
