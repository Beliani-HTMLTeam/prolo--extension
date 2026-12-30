import { fetchCategories, fetchOptions, fetchTexts } from './api';
import { guessLanguages, parseSearch, type Status } from './filters';
import type { Category, Options, TextsByLanguage } from './model';

/**
 * The first requests, sent by `shop_catalogue_preload.content` before the native page has even started: its own
 * scripts take about a second to load. The page takes the answers from the global scope, which both scripts share.
 * Each answer is taken once; every later load asks the server again.
 */
type Preload = {
  shopId: number;
  status: Status;
  languages: string[] | null;
  icons: boolean;
  options: Promise<Options> | null;
  categories: Promise<Category[]> | null;
  texts: Promise<TextsByLanguage> | null;
};

const shared = globalThis as typeof globalThis & { proloCataloguePreload?: Preload };

export function startPreload() {
  const query = parseSearch(window.location.search);
  const { shopId, status } = query;
  const languages = guessLanguages(query);
  const icons = !query.onlyMainIcon;
  const preload: Preload = {
    shopId,
    status,
    languages,
    icons,
    options: fetchOptions(shopId),
    categories: fetchCategories(shopId, status),
    texts: languages && fetchTexts(shopId, languages, { icons }),
  };
  // a failure is reported by whoever takes the answer
  for (const answer of [preload.options, preload.categories, preload.texts]) answer?.catch(() => undefined);
  shared.proloCataloguePreload = preload;
}

export function takeOptions(shopId: number) {
  const preload = shared.proloCataloguePreload;
  if (preload?.shopId !== shopId) return null;
  const { options } = preload;
  preload.options = null;
  return options;
}

export function takeCategories(shopId: number, status: Status) {
  const preload = shared.proloCataloguePreload;
  if (preload?.shopId !== shopId || preload.status !== status) return null;
  const { categories } = preload;
  preload.categories = null;
  return categories;
}

/** Only when it has everything that is asked for. */
export function takeTexts(shopId: number, languages: readonly string[], icons: boolean) {
  const preload = shared.proloCataloguePreload;
  if (preload?.shopId !== shopId || (icons && !preload.icons)) return null;
  if (!languages.every(language => preload.languages?.includes(language))) return null;
  const { texts } = preload;
  preload.texts = null;
  return texts;
}
