import { SHOP_ID_TO_CODE } from '@/config/shopMaps';
import type { ProloEnv } from './overlay';

export interface PreviewQuery {
  env: ProloEnv;
  id: string;
  shopId: string;
  lang: string;
}

export const DEV_SHOP_URL = 'https://www.dev.beliani.net/';
export const PREVIEW_HASH = '#popup-preview';
/**
 * The editor page: the shop's own robots.txt — same origin as the preview frames (first-party cookies), but no
 * shop scripts. Stopping a shop page instead left Chrome without a finished parse, so the tab was never painted.
 */
export const EDITOR_PATH = '/robots.txt';

/**
 * Language path of a shop page, by Prolo language name. Every language of every prod shop has one, also the main
 * language (from the shops' language menus, 2026-12-01). German is `/de/` on CH and `/dede/` (germanDE) elsewhere.
 */
const LANG_PATHS: Record<string, string> = {
  german: 'de/',
  germanDE: 'dede/',
  french: 'fr/',
  italian: 'it/',
  english: 'en/',
  dutch: 'nl/',
  spanish: 'es/',
  polish: 'pl/',
  portugal: 'pt/',
  swedish: 'sv/',
  Hungarian: 'hu/',
  danish: 'da/',
  czech: 'cs/',
  slovak: 'sk/',
  finnish: 'fi/',
  norsk: 'no/',
  romanian: 'ro/',
  croatian: 'hr/',
  slovene: 'si/',
};

/** The dev shop www.dev.beliani.net is CH (shop 1) only; any other path shows CH in German. */
const DEV_LANG_PATHS: Record<string, string> = {
  german: 'de/',
  germanDE: 'de/',
  french: 'fr/',
  italian: 'it/',
  english: 'en/',
};

export function langPath(lang: string): string {
  return LANG_PATHS[lang] ?? '';
}

/** Path of the shop page the preview frames load for this overlay language. */
export function framePath(env: ProloEnv, lang: string): string {
  return env === 'dev' ? (DEV_LANG_PATHS[lang] ?? '') : langPath(lang);
}

export function shopBaseUrl(env: ProloEnv, shopId: string): string {
  if (env === 'dev') return DEV_SHOP_URL;
  const code = SHOP_ID_TO_CODE[shopId];
  if (!code) return DEV_SHOP_URL;
  return `https://www.beliani.${code === 'UK' ? 'co.uk' : code.toLowerCase()}/`;
}

export function previewUrl(base: string, q: PreviewQuery): string {
  const params = new URLSearchParams({ env: q.env, id: q.id, shop: q.shopId, lang: q.lang });
  return `${new URL(base).origin}${EDITOR_PATH}${PREVIEW_HASH}&${params}`;
}

export function isPreviewHash(hash: string): boolean {
  return hash === PREVIEW_HASH || hash.startsWith(`${PREVIEW_HASH}&`);
}

export function parsePreviewHash(hash: string): PreviewQuery | null {
  if (!hash.startsWith(`${PREVIEW_HASH}&`)) return null;
  const params = new URLSearchParams(hash.slice(PREVIEW_HASH.length + 1));
  const env = params.get('env');
  const id = params.get('id');
  const shopId = params.get('shop');
  if ((env !== 'dev' && env !== 'prod') || !id || !shopId) return null;
  return { env, id, shopId, lang: params.get('lang') ?? '' };
}
