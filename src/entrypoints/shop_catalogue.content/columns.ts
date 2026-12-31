import { capitalize, FIELD_LABELS, type Options, type Preset, type TextField } from './model';

/** Columns of the table. The native page has one column per language and text, here the languages share it. */

export type Column = { key: string; label: string; title: string; width: number } & (
  { kind: 'status' | 'offers' } | { kind: 'text'; field: TextField } | { kind: 'url' }
);

const TEXT_COLUMNS: readonly { field: TextField | 'categoryUrl'; label: string; width: number; prefix: string }[] = [
  { field: 'name', label: 'Navigation name', width: 170, prefix: 'left_navigation_name' },
  { field: 'title', label: 'Title tag', width: 220, prefix: 'title_tag' },
  { field: 'alias', label: 'Alias', width: 150, prefix: 'alias_for_url' },
  { field: 'categoryUrl', label: 'Category URL', width: 230, prefix: 'category_url' },
];

/**
 * Descriptions, keywords, alt tags, all products names, icons, orderings and the last change of the status are left out
 * on purpose (classic page only).
 */
export const COLUMNS: readonly Column[] = [
  { key: 'status', label: 'Status', title: 'Status', width: 96, kind: 'status' },
  ...TEXT_COLUMNS.map(({ field, label, width }): Column => {
    const column = { key: field, label, title: FIELD_LABELS[field], width };
    return field === 'categoryUrl' ? { ...column, kind: 'url' } : { ...column, kind: 'text', field };
  }),
  { key: 'offers', label: 'SA', title: 'Saved auctions in the category', width: 84, kind: 'offers' },
];

/** Columns of ours that show something of the preset (Shop Catalogue Settings has the native columns). */
export const getPresetColumns = ({ keys }: Preset): string[] =>
  COLUMNS.filter(column => {
    if (column.kind === 'status') return true;
    if (column.kind === 'offers') return keys.includes('action');
    const prefix = TEXT_COLUMNS.find(({ field }) => field === column.key)?.prefix;
    return keys.some(key => key.startsWith(`${prefix}_`));
  }).map(({ key }) => key);

/** Languages of the shop the preset has texts of. */
export const getPresetLanguages = ({ keys }: Preset, languages: Options['languages']): string[] =>
  languages
    .map(({ code }) => code)
    .filter(code =>
      keys.some(key => TEXT_COLUMNS.some(({ prefix }) => key.toLowerCase() === `${prefix}_${code.toLowerCase()}`)),
    );

/** Names of the native columns, which the export settings know. */
export function getExportColumns(visible: readonly Column[], languages: readonly string[]): string[] {
  const shown = new Set(visible.map(({ key }) => key));
  return [
    'Status & Export',
    'ID',
    ...(shown.has('offers') ? ['Action'] : []),
    ...languages.flatMap(language =>
      TEXT_COLUMNS.filter(({ field }) => shown.has(field)).map(
        ({ field }) => `${FIELD_LABELS[field]} ${capitalize(language)}`,
      ),
    ),
  ];
}
