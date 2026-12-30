import { toOneLine, type TextsByLanguage } from '@/entrypoints/shop_catalogue.content/model';
import { countryConfigs, languages, type Language } from '../utils/settings';

export type Field = 'title' | 'link';
type Text = Record<Field, string>;
export type CategoryTexts = Record<Language, Text>;
export type Row = Text & { shop: string; language: Language };

/** Null when no language has the category or a text of it. */
export function toCategoryTexts(read: (language: Language) => Partial<Text> | undefined): CategoryTexts | null {
  const texts = languages.map(language => {
    const { title = '', link = '' } = read(language) ?? {};
    // one line per shop in the sheet: a line break would move all the following shops
    return [language, { title: toOneLine(title), link: toOneLine(link) }] as const;
  });
  return texts.some(([, { title, link }]) => title || link) ? (Object.fromEntries(texts) as CategoryTexts) : null;
}

export const pickCategory = (texts: TextsByLanguage, id: number): CategoryTexts | null =>
  toCategoryTexts(language => {
    const found = texts[language]?.[id];
    return found && { title: found.name, link: found.alias };
  });

export const readNativeTexts = (doc: Document): CategoryTexts | null => {
  const read = (name: string) => doc.querySelector(`[name="${name}"]`)?.getAttribute('value') ?? '';
  return toCategoryTexts(language => ({ title: read(`name[${language}]`), link: read(`alias[${language}]`) }));
};

/** One row per shop, in the order of the global translations sheet. */
export const toRows = (texts: CategoryTexts): Row[] =>
  countryConfigs.map(({ slug, language }) => ({ shop: slug, language, ...texts[language] }));

/** A missing text stays an empty line, so the others keep their place. */
export const toColumn = (rows: readonly Row[], field: Field) => rows.map(row => row[field]).join('\n');

export const findMissing = (rows: readonly Row[], field: Field) =>
  rows.filter(row => !row[field].trim()).map(({ shop }) => shop);
