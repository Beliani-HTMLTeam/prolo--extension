import type { Language, Options } from './model';

/** Filters of the page, in the same address format as the native one, so both pages open each other's links. */

export type Status = 'active' | 'inactive' | 'all';

export type Query = {
  shopId: number;
  status: Status;
  /** null: the address names none, the saved ones of the shop are used. */
  languages: string[] | null;
  /** Only the main icons, or the icons of every language. */
  onlyMainIcon: boolean;
  /** Search in the table. Not a native parameter, the native page ignores it. */
  text: string;
};

export const STATUSES: readonly { value: Status; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'all', label: 'All' },
];

export const DEFAULT_SHOP_ID = 1;
/** What the team works with; only the Swiss and the Polish shop have Polish. */
export const DEFAULT_LANGUAGES: readonly string[] = ['english', 'polish'];
/** The native page shows that many main languages when nothing is saved. */
const MAX_DEFAULT_LANGUAGES = 3;

const LANGUAGE_PARAM = 'lang[]';
const ICON_PARAM = 'only_lang4pics';
const TEXT_PARAM = 'search';

export function parseSearch(search: string): Query {
  const params = new URLSearchParams(search);
  const shopId = Number(params.get('shop_id'));
  const status = params.get('status');
  const languages = [...params.getAll(LANGUAGE_PARAM), ...params.getAll('lang')].filter(Boolean);
  return {
    shopId: Number.isInteger(shopId) && shopId > 0 ? shopId : DEFAULT_SHOP_ID,
    status: status === 'inactive' || status === 'all' ? status : 'active',
    languages: languages.length > 0 ? [...new Set(languages)] : null,
    onlyMainIcon: params.getAll(ICON_PARAM).at(-1) !== '0',
    text: params.get(TEXT_PARAM) ?? '',
  };
}

export function toSearch(query: Query): string {
  const params = new URLSearchParams({ shop_id: String(query.shopId), status: query.status });
  for (const language of query.languages ?? []) params.append(LANGUAGE_PARAM, language);
  params.set(ICON_PARAM, query.onlyMainIcon ? '1' : '0');
  if (query.text) params.set(TEXT_PARAM, query.text);
  return `?${params}`;
}

/** Known languages in the order of the shop. */
const orderLanguages = (codes: readonly string[], languages: readonly Language[]) =>
  languages.map(({ code }) => code).filter(code => codes.includes(code));

/** Languages to show: those of the address, else the saved ones, else English and Polish. */
export function resolveLanguages(
  wanted: readonly string[] | null,
  { languages, savedLanguages }: Pick<Options, 'languages' | 'savedLanguages'>,
): string[] {
  for (const codes of [wanted ?? [], savedLanguages]) {
    const known = orderLanguages(codes, languages);
    if (known.length > 0) return known;
  }
  if (DEFAULT_LANGUAGES.every(code => languages.some(language => language.code === code))) {
    return orderLanguages(DEFAULT_LANGUAGES, languages);
  }
  return languages
    .filter(({ additional }) => !additional)
    .slice(0, MAX_DEFAULT_LANGUAGES)
    .map(({ code }) => code);
}

/** The native page cannot be opened without a main language of the shop, so such a choice is not saved. */
export const hasMainLanguage = (codes: readonly string[], languages: readonly Language[]) =>
  languages.some(({ code, additional }) => !additional && codes.includes(code));

/** Languages to load before the options of the shop are known; a wrong guess only costs a second request. */
export const guessLanguages = ({ languages, shopId }: Query): string[] | null =>
  languages ?? (shopId === DEFAULT_SHOP_ID ? [...DEFAULT_LANGUAGES] : null);
