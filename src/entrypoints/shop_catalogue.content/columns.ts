import { capitalize, FIELD_LABELS, MAIN, type Options, type Preset, type TextField } from './model';

/** Columns of the table. The native page has one column per language and text, here the languages share it. */

export type Column = { key: string; label: string; title: string; width: number } & (
  | { kind: 'icons' | 'status' | 'offers' | 'changed' }
  | { kind: 'ordering'; ordering: string }
  | { kind: 'text'; field: TextField }
  | { kind: 'url' }
);

const TEXT_COLUMNS: readonly { field: TextField | 'categoryUrl'; label: string; width: number; prefix: string }[] = [
  { field: 'name', label: 'Navigation name', width: 170, prefix: 'left_navigation_name' },
  { field: 'title', label: 'Title tag', width: 220, prefix: 'title_tag' },
  { field: 'alias', label: 'Alias', width: 150, prefix: 'alias_for_url' },
  { field: 'description', label: 'Description', width: 300, prefix: 'description' },
  { field: 'keywords', label: 'Keywords', width: 230, prefix: 'keywords' },
  { field: 'allProductsText', label: 'All products name', width: 170, prefix: 'all_products_name' },
  { field: 'alt', label: 'Alt tag', width: 220, prefix: 'alt_tag' },
  { field: 'categoryUrl', label: 'Category URL', width: 230, prefix: 'category_url' },
];
/** Order of the texts in the native table, which the export follows. */
const NATIVE_TEXTS = [
  'name',
  'allProductsText',
  'title',
  'alias',
  'description',
  'keywords',
  'alt',
  'categoryUrl',
] as const;

/** The native page calls the mobile menu so. */
const getMenuName = ({ code, name }: { code: string; name: string }) => (code === 'mainpagemobile' ? 'Top Menu' : name);
export const getMenuLabel = (menu: { code: string; name: string }) => `Ordering ${getMenuName(menu)}`;
const shorten = (name: string) => capitalize(name.replace(/^main page (?:menu )?/i, ''));

export const getColumns = (menus: Options['menus']): Column[] => [
  { key: 'icons', label: 'Icons', title: 'Icons on white and on colour', width: 132, kind: 'icons' },
  { key: 'status', label: 'Status', title: 'Status', width: 96, kind: 'status' },
  { key: 'ordering', label: 'Order', title: 'Main Ordering', width: 66, kind: 'ordering', ordering: MAIN },
  ...menus.map((menu): Column => ({
    key: `menu:${menu.code}`,
    label: shorten(getMenuName(menu)),
    title: getMenuLabel(menu),
    width: 88,
    kind: 'ordering',
    ordering: menu.code,
  })),
  ...TEXT_COLUMNS.map(({ field, label, width }): Column => {
    const column = { key: field, label, title: FIELD_LABELS[field], width };
    return field === 'categoryUrl' ? { ...column, kind: 'url' } : { ...column, kind: 'text', field };
  }),
  { key: 'offers', label: 'SA', title: 'Saved auctions in the category', width: 84, kind: 'offers' },
  { key: 'changed', label: 'Status changed', title: 'Last change of the status', width: 150, kind: 'changed' },
];

/** Columns of ours that show something of the preset (Shop Catalogue Settings has the native columns). */
export function getPresetColumns({ keys }: Preset, columns: readonly Column[]): string[] {
  const has = (test: (key: string) => boolean) => keys.some(test);
  return columns
    .filter(column => {
      switch (column.kind) {
        case 'icons':
          return has(key => key.includes('icon'));
        case 'status':
          return true;
        case 'ordering':
          return has(key => key === (column.ordering === MAIN ? 'main_ordering' : `spec_order_${column.ordering}`));
        case 'offers':
        case 'changed':
          return has(key => key === 'action');
        default: {
          const prefix = TEXT_COLUMNS.find(({ field }) => field === column.key)?.prefix;
          return has(key => key.startsWith(`${prefix}_`));
        }
      }
    })
    .map(({ key }) => key);
}

/** Languages of the shop the preset has texts of. */
export const getPresetLanguages = ({ keys }: Preset, languages: Options['languages']): string[] =>
  languages
    .map(({ code }) => code)
    .filter(code =>
      keys.some(key => TEXT_COLUMNS.some(({ prefix }) => key.toLowerCase() === `${prefix}_${code.toLowerCase()}`)),
    );

/** Names of the native columns, which the export settings know. */
export function getExportColumns(
  visible: readonly Column[],
  options: Pick<Options, 'menus' | 'iconLanguage'>,
  languages: readonly string[],
  onlyMainIcon: boolean,
): string[] {
  const shown = new Set(visible.map(({ key }) => key));
  return [
    'Status & Export',
    ...(shown.has('ordering') ? ['Main Ordering'] : []),
    ...options.menus.filter(({ code }) => shown.has(`menu:${code}`)).map(getMenuLabel),
    'ID',
    ...(shown.has('offers') ? ['Action'] : []),
    ...(shown.has('icons') ? ['Icon inactive'] : []),
    ...(shown.has('icons') && onlyMainIcon
      ? ['white', 'colour'].map(kind => `Main Icon ${kind} BG ${options.iconLanguage}`)
      : []),
    ...languages.flatMap(language =>
      NATIVE_TEXTS.filter(field => shown.has(field)).map(field => `${FIELD_LABELS[field]} ${capitalize(language)}`),
    ),
  ];
}
