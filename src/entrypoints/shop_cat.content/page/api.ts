import { fetchOptions, fetchTexts, saveLanguages } from '@/entrypoints/shop_catalogue.content/api';
import { DEFAULT_LANGUAGES } from '@/entrypoints/shop_catalogue.content/filters';
import { languages } from '../utils/settings';
import { pickCategory, readNativeTexts, type CategoryTexts } from './model';

/** The only shop with all languages. The texts are the same in every shop. */
const SHOP_ID = 1;
const CATALOGUE_TIMEOUT_MS = 12_000;
const NATIVE_TIMEOUT_MS = 60_000;

/** Null when the catalogue of the shop does not have the category. */
export const fetchFromCatalogue = async (id: number): Promise<CategoryTexts | null> =>
  pickCategory(
    await fetchTexts(SHOP_ID, languages, {
      fields: ['name', 'alias'],
      signal: AbortSignal.timeout(CATALOGUE_TIMEOUT_MS),
    }),
    id,
  );

/**
 * Slow (5 to 8 seconds), but has every category. The server keeps the asked languages as the user's choice, which the
 * native page and the shop catalogue open with, so that choice is put back.
 */
export async function fetchFromNativePage(id: number): Promise<CategoryTexts | null> {
  const { savedLanguages } = await fetchOptions(SHOP_ID);
  try {
    return await readNativePage(id);
  } finally {
    await saveLanguages(SHOP_ID, savedLanguages.length > 0 ? savedLanguages : DEFAULT_LANGUAGES).catch(() => undefined);
  }
}

/** Never without an id: that would prepare a new category. */
async function readNativePage(id: number): Promise<CategoryTexts | null> {
  const params = new URLSearchParams({ id: '0', cat_id: String(id), shop_id: String(SHOP_ID) });
  for (const language of languages) params.append('lang[]', language);
  let response: Response;
  try {
    response = await fetch(`${window.location.origin}/shop_cat.php?${params}`, {
      credentials: 'same-origin',
      signal: AbortSignal.timeout(NATIVE_TIMEOUT_MS),
    });
  } catch {
    throw new Error('Prologistics did not answer. Check your connection and try again.');
  }
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  if (!doc.querySelector('[name^="alias["]')) {
    throw new Error('The answer could not be read. Your session may have expired, reload the page.');
  }
  return readNativeTexts(doc);
}
