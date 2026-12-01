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

/** Secondary languages live under a path (CH: /de/ /fr/ /it/ /en/); a shop's main language has none. */
const LANG_PATHS: Record<string, string> = { german: 'de/', french: 'fr/', italian: 'it/', english: 'en/' };

export function langPath(lang: string): string {
  return LANG_PATHS[lang] ?? '';
}

export function shopBaseUrl(env: ProloEnv, shopId: string): string {
  if (env === 'dev') return DEV_SHOP_URL;
  const code = SHOP_ID_TO_CODE[shopId];
  if (!code) return DEV_SHOP_URL;
  return `https://www.beliani.${code === 'UK' ? 'co.uk' : code.toLowerCase()}/`;
}

export function previewUrl(base: string, q: PreviewQuery): string {
  const params = new URLSearchParams({ env: q.env, id: q.id, shop: q.shopId, lang: q.lang });
  return `${base}${langPath(q.lang)}${PREVIEW_HASH}&${params}`;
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
