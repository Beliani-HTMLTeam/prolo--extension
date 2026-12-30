/** Categories of a shop, their texts and unsaved orderings. Rules follow the native page. */

export type TextField = 'name' | 'allProductsText' | 'title' | 'alias' | 'description' | 'keywords' | 'alt';
export type Texts = Record<TextField | 'categoryUrl', string> & { iconWhite?: string; iconColour?: string };
/** Texts of one language by category. */
export type LanguageTexts = Record<number, Texts>;
/** Texts by language; a language that is not loaded is missing. */
export type TextsByLanguage = Partial<Record<string, LanguageTexts>>;

/** The API's names of the texts. */
export const API_FIELDS: Record<TextField | 'categoryUrl', string> = {
  name: 'name',
  allProductsText: 'all_products_text',
  title: 'title',
  alias: 'alias',
  description: 'description',
  keywords: 'keywords',
  alt: 'alt',
  categoryUrl: 'category_url',
};
export const TEXT_FIELDS = Object.keys(API_FIELDS).filter(field => field !== 'categoryUrl') as TextField[];
export const FIELD_LABELS: Record<TextField | 'categoryUrl', string> = {
  name: 'Left Navigation Name',
  allProductsText: 'All Products Name',
  title: 'Title Tag',
  alias: 'Alias for URL',
  description: 'Description',
  keywords: 'Keywords',
  alt: 'Alt Tag',
  categoryUrl: 'CategoryURL',
};

/** A category that takes its content from another one shows these texts of it. */
const TAKEN_FIELDS: readonly TextField[] = ['allProductsText', 'title', 'description', 'keywords', 'alt'];
/** Fields a category should have; the others are often empty on purpose. */
const EXPECTED_FIELDS: readonly TextField[] = ['name', 'title', 'alias', 'description', 'keywords'];

export type Category = {
  id: number;
  /** Category that owns the texts; another one than `id` when they are shared. */
  textOwnerId: number;
  parentId: number;
  level: number;
  isGroup: boolean;
  isActive: boolean;
  /** Key of the change log. */
  shopRowId: number;
  ordering: number;
  /** null: the category is not in that menu. */
  menuOrdering: Record<string, number | null>;
  contentFromId: number | null;
  takenBy: { id: number; name: string }[];
  offers: number;
  hasOffers: boolean;
  iconInactive: boolean;
  isCounting: boolean;
  changedBy: { username: string; name: string; date: string } | null;
  icons: { white: string; colour: string };
};

export type Language = { code: string; additional: boolean };
export type Limits = { title: number; description: number };
export type Options = {
  shops: { id: number; name: string }[];
  languages: Language[];
  savedLanguages: string[];
  menus: { code: string; name: string }[];
  limits: Limits;
  iconLanguage: string;
};

// answers of the server

type Raw = Record<string, unknown>;

const record = (value: unknown): Raw =>
  (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Raw;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(record) : []);
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const numberOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const number = (value: unknown, fallback = 0) => numberOrNull(value) ?? fallback;
const flag = (value: unknown) => !['', '0', 'false', 'null'].includes(text(value).trim().toLowerCase());

export function readCategory(raw: Raw): Category {
  const id = number(raw.id);
  const isGroup = flag(raw.is_group);
  const offersNew = number(raw.offercount_new);
  const offersOld = number(raw.offercount_old);
  const changed = record(raw.changed_by);
  const icons = record(raw.main_icons);
  return {
    id,
    textOwnerId: number(raw.text_owner_id) || id,
    parentId: number(raw.parent_id),
    level: Math.max(0, number(raw.level)),
    isGroup,
    isActive: number(raw.hidden) === 0,
    shopRowId: number(raw.shop_catalogue_shop_id),
    ordering: number(raw.ordering),
    menuOrdering: Object.fromEntries(
      Object.entries(record(raw.spec_ordering)).map(([code, value]) => [code, numberOrNull(value)]),
    ),
    contentFromId: numberOrNull(raw.content_from_cat_id) || null,
    takenBy: list(raw.taken_by).map(item => ({ id: number(item.id), name: text(item.name) })),
    // the native page counts the same way
    offers: isGroup ? offersNew + offersOld : flag(raw.automatic_assignation) ? offersNew : offersOld,
    hasOffers: offersNew > 0 || offersOld > 0,
    iconInactive: flag(raw.icon_inactive),
    isCounting: flag(raw.recache_in_progress),
    changedBy: text(changed.username)
      ? {
          username: text(changed.username),
          name: text(changed.name) || text(changed.username),
          date: text(changed.date),
        }
      : null,
    icons: { white: text(icons.white), colour: text(icons.colour) },
  };
}

export const readCategories = (rows: unknown): Category[] =>
  list(rows)
    .map(readCategory)
    .filter(({ id }) => id > 0);

export function readOptions(data: unknown): Options {
  const raw = record(data);
  const limits = record(raw.limits);
  return {
    shops: list(raw.shops)
      .map(shop => ({ id: number(shop.id), name: text(shop.name) }))
      .filter(({ id }) => id > 0),
    languages: list(raw.languages)
      .map(({ code, additional }) => ({ code: text(code), additional: flag(additional) }))
      .filter(({ code }) => code !== ''),
    savedLanguages: Array.isArray(raw.saved_languages) ? raw.saved_languages.map(text) : [],
    menus: list(raw.spec_order_groups)
      .map(({ code, name }) => ({ code: text(code), name: text(name) || text(code) }))
      .filter(({ code }) => code !== ''),
    limits: { title: number(limits.title), description: number(limits.description) },
    iconLanguage: text(raw.lang4pics),
  };
}

/** `{ polish: { 2410: { all_products_text: … } } }` → texts of the asked languages. */
export function readTexts(data: unknown, languages: readonly string[]): TextsByLanguage {
  const byCode = new Map(Object.entries(record(data)).map(([code, value]) => [code.toLowerCase(), value]));
  return Object.fromEntries(
    languages.map(language => [
      language,
      Object.fromEntries(
        Object.entries(record(byCode.get(language.toLowerCase()))).map(([id, value]) => {
          const raw = record(value);
          const texts = Object.fromEntries(Object.entries(API_FIELDS).map(([field, name]) => [field, text(raw[name])]));
          if ('icon_white' in raw) texts.iconWhite = text(raw.icon_white);
          if ('icon_colour' in raw) texts.iconColour = text(raw.icon_colour);
          return [Number(id), texts as Texts];
        }),
      ),
    ]),
  );
}

/** Messages by category: `{ 2410: "…" }` or `{ 2410: ["…"] }`. */
export type RowErrors = Record<number, string[]>;

export const readErrors = (value: unknown): RowErrors =>
  Object.fromEntries(
    Object.entries(record(value))
      .map(([id, item]) => [Number(id), (Array.isArray(item) ? item : [item]).map(text).filter(Boolean)] as const)
      .filter(([id, messages]) => Number.isFinite(id) && messages.length > 0),
  );

// tree

export type Row = {
  category: Category;
  /** Ancestors in the list, from the root down. */
  path: Category[];
  children: number;
};

/** Categories under their parents, siblings by ordering. A parent that is not in the list makes its child a root. */
export function buildTree(categories: readonly Category[]): Row[] {
  const known = new Set(categories.map(({ id }) => id));
  const byParent = new Map<number, Category[]>();
  for (const category of categories) {
    const parentId = known.has(category.parentId) && category.parentId !== category.id ? category.parentId : 0;
    const siblings = byParent.get(parentId);
    if (siblings) siblings.push(category);
    else byParent.set(parentId, [category]);
  }
  const rows: Row[] = [];
  const add = (parentId: number, path: Category[]) => {
    for (const category of sortSiblings(byParent.get(parentId) ?? [])) {
      const children = byParent.get(category.id)?.length ?? 0;
      rows.push({ category, path, children });
      if (children > 0) add(category.id, [...path, category]);
    }
  };
  add(0, []);
  return rows;
}

/** Groups and categories have separate orders: each keeps its places among the siblings. */
function sortSiblings(siblings: readonly Category[]): Category[] {
  const pick = (isGroup: boolean) =>
    siblings
      .filter(category => category.isGroup === isGroup)
      .sort((a, b) => a.ordering - b.ordering || a.id - b.id)
      .values();
  const groups = pick(true);
  const others = pick(false);
  return siblings.map(({ isGroup }) => (isGroup ? groups : others).next().value!);
}

export const hideCollapsed = (rows: readonly Row[], collapsed: ReadonlySet<number>): Row[] =>
  collapsed.size === 0 ? [...rows] : rows.filter(({ path }) => !path.some(({ id }) => collapsed.has(id)));

// texts

export const limitOf = (field: TextField, limits: Limits): number | null =>
  (field === 'title' ? limits.title : field === 'description' ? limits.description : 0) || null;

/** The server keeps these texts on one line. */
export const toOneLine = (value: string) => value.replace(/[ \t]*(?:[\r\n][ \t]*)+/g, ' ');

/** Why a text cannot be changed here, with the category to change instead. */
export function getTextSource(category: Category, field: TextField): number | null {
  if (category.textOwnerId !== category.id) return category.textOwnerId;
  return category.contentFromId !== null && TAKEN_FIELDS.includes(field) ? category.contentFromId : null;
}

type SavedText = {
  id: number;
  language: string;
  field: TextField;
  value: string;
  /** Addresses that changed with it. */
  urls: Record<number, string>;
};

/** Puts a saved text into the loaded ones, also where other categories show it. */
export function applyText(
  texts: TextsByLanguage,
  categories: readonly Category[],
  { id, language, field, value, urls }: SavedText,
): TextsByLanguage {
  const current = texts[language];
  if (!current) return texts;
  const next = { ...current };
  const change = (key: number, part: Partial<Texts>) => {
    if (next[key]) next[key] = { ...next[key], ...part };
  };
  change(id, { [field]: value });
  for (const category of categories) if (getTextSource(category, field) === id) change(category.id, { [field]: value });
  for (const [key, categoryUrl] of Object.entries(urls)) change(Number(key), { categoryUrl });
  return { ...texts, [language]: next };
}

// checks: what to look at first

export type Check = 'missing' | 'title' | 'description' | 'noOffers' | 'taken';

export const CHECK_LABELS: Record<Check, string> = {
  missing: 'Missing texts',
  title: 'Title too long',
  description: 'Description too long',
  noOffers: 'Active without SA',
  taken: 'Takes content',
};

export function getChecks(
  category: Category,
  texts: TextsByLanguage,
  languages: readonly string[],
  limits: Limits,
): Check[] {
  const checks = new Set<Check>();
  for (const language of languages) {
    const loaded = texts[language];
    if (!loaded) continue;
    const own = loaded[category.id];
    if (EXPECTED_FIELDS.some(field => !own?.[field])) checks.add('missing');
    for (const field of ['title', 'description'] as const) {
      const limit = limitOf(field, limits);
      if (limit !== null && (own?.[field].length ?? 0) > limit) checks.add(field);
    }
  }
  if (category.isActive && !category.hasOffers) checks.add('noOffers');
  if (category.contentFromId !== null) checks.add('taken');
  return [...checks];
}

// search and sorting

export function searchRows(
  rows: readonly Row[],
  query: string,
  texts: TextsByLanguage,
  languages: readonly string[],
): Row[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter(({ category: { id } }) => {
    const haystack = [
      String(id),
      ...languages.flatMap(language => TEXT_FIELDS.map(field => texts[language]?.[id]?.[field] ?? '')),
    ]
      .join('\n')
      .toLowerCase();
    return words.every(word => haystack.includes(word));
  });
}

export type Sort = { key: string; descending: boolean };
export type SortValue = string | number | null;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Empty values stay last in both directions. */
export function sortRows(rows: readonly Row[], sort: Sort | null, valueOf: (row: Row) => SortValue): Row[] {
  if (!sort) return [...rows];
  const isEmpty = (value: SortValue) => value === null || value === '';
  return rows
    .map(row => ({ row, value: valueOf(row) }))
    .sort((a, b) => {
      if (isEmpty(a.value) || isEmpty(b.value)) return Number(isEmpty(a.value)) - Number(isEmpty(b.value));
      const order =
        typeof a.value === 'number' && typeof b.value === 'number'
          ? a.value - b.value
          : collator.compare(String(a.value), String(b.value));
      return sort.descending ? -order : order;
    })
    .map(({ row }) => row);
}

/** Up, down, back to the tree. */
export const nextSort = (sort: Sort | null, key: string): Sort | null =>
  sort?.key !== key ? { key, descending: false } : sort.descending ? null : { key, descending: true };

// orderings

/** Typed, unsaved orderings of a category; `main` or the code of a menu. */
export type Edit = Record<string, string>;
export type Edits = Record<number, Edit>;

export const MAIN = 'main';

export const getOrdering = (category: Category, key: string): string => {
  const value = key === MAIN ? category.ordering : category.menuOrdering[key];
  return value === null || value === undefined ? '' : String(value);
};

const isSameOrdering = (category: Category, key: string, value: string) => {
  const typed = value.trim();
  // an empty main ordering is saved as 0; it stays an edit until then, so that the field can be cleared to type
  return typed === '' ? getOrdering(category, key) === '' : String(Number(typed)) === getOrdering(category, key);
};

/** Edits without those that say the same as the category. */
export function setOrdering(edits: Edits, category: Category, key: string, value: string): Edits {
  const edit = { ...edits[category.id], [key]: value };
  if (isSameOrdering(category, key, value)) delete edit[key];
  const next = { ...edits, [category.id]: edit };
  if (Object.keys(edit).length === 0) delete next[category.id];
  return next;
}

/** Drops the edits the server has by now: saved ones and those a colleague made too. */
export function dropSavedEdits(edits: Edits, categories: readonly Category[]): Edits {
  let next = edits;
  for (const category of categories) {
    for (const [key, value] of Object.entries(edits[category.id] ?? {})) {
      if (isSameOrdering(category, key, value)) next = setOrdering(next, category, key, value);
    }
  }
  return next;
}

/** A cleared main ordering is 0 on the server. */
export const fillCleared = (edits: Edits): Edits =>
  Object.fromEntries(
    Object.entries(edits).map(([id, edit]) => [id, edit[MAIN]?.trim() === '' ? { ...edit, [MAIN]: '0' } : edit]),
  );

export type OrderingChange = { id: number; ordering?: number; spec_ordering?: Record<string, number> };

/** Rows of the save request. A menu knows only whole numbers above 0, everything else is an error. */
export function getOrderingChanges(
  edits: Edits,
  menuLabels: Record<string, string>,
): { rows: OrderingChange[]; errors: RowErrors } {
  const rows: OrderingChange[] = [];
  const errors: RowErrors = {};
  for (const [id, edit] of Object.entries(edits)) {
    const row: OrderingChange = { id: Number(id) };
    const problems: string[] = [];
    for (const [key, value] of Object.entries(edit)) {
      const order = Number(value.trim());
      if (key === MAIN) row.ordering = order;
      else if (order > 0) row.spec_ordering = { ...row.spec_ordering, [key]: order };
      else problems.push(`${menuLabels[key] ?? key} must be a whole number greater than 0`);
    }
    if (problems.length > 0) errors[row.id] = problems;
    else rows.push(row);
  }
  return { rows, errors };
}

// status

export type StatusPlan = { rows: Category[]; refused: RowErrors; skipped: number[] };

export const readStatusPlan = (data: unknown): StatusPlan => {
  const raw = record(data);
  return {
    rows: readCategories(raw.rows),
    refused: readErrors(raw.refused),
    skipped: (Array.isArray(raw.skipped) ? raw.skipped : []).map(id => number(id)).filter(id => id > 0),
  };
};

/** Asked categories the server did not switch. */
export function getUnchanged(ids: readonly number[], active: boolean, { rows, refused, skipped }: StatusPlan) {
  const byId = new Map(rows.map(row => [row.id, row]));
  return ids.filter(id => {
    const row = byId.get(id);
    return row ? row.isActive !== active : id in refused || skipped.includes(id);
  });
}

/** Newer versions of the categories in the list. */
export function mergeCategories(categories: readonly Category[], changed: readonly Category[]): Category[] {
  const byId = new Map(changed.map(category => [category.id, category]));
  return categories.map(category => {
    const next = byId.get(category.id);
    // the place in the tree is left alone: answers to a change need not have it
    return next ? { ...next, parentId: category.parentId, level: category.level } : category;
  });
}

// import

export type ImportChange = { id: number; field: string; before: string; after: string };

export const readImportPreview = (value: unknown): ImportChange[] =>
  list(value).flatMap(row =>
    Object.entries(record(row.changes)).map(([field, change]) => ({
      id: number(row.category_id),
      field,
      before: text(record(change).old),
      after: text(record(change).new),
    })),
  );

export const readFailedImports = (rows: unknown): number[] =>
  list(rows)
    .filter(({ success }) => !flag(success))
    .map(row => number(row.category_id));

export type Setting = { id: number; title: string };

export const readSettings = (data: unknown, idKey: string): Setting[] =>
  list(data)
    .filter(({ inactive }) => !flag(inactive))
    .map(row => ({ id: number(row[idKey]), title: text(row.title) }))
    .filter(({ id }) => id > 0);

export type Preset = { id: number; name: string; keys: string[] };

export const readPresets = (items: unknown): Preset[] =>
  list(items)
    .filter(({ inactive }) => !flag(inactive))
    .map(({ id, name, column_value }) => ({
      id: number(id),
      name: text(name),
      keys: list(column_value)
        .map(({ value }) => text(value))
        .filter(Boolean),
    }));

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;

export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
