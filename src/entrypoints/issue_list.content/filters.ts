/** Filters of `/api/issueLog/list/`. Names and url format are the same as on the native page, so links work in both. */
export type FilterGroup = 'main' | 'more' | 'order';

export type FilterDef = {
  key: string;
  label: string;
  multi?: boolean;
  /** Free value (text, number, date, 1 = on) instead of a list of options. */
  input?: 'text' | 'date' | 'number' | 'flag';
  group: FilterGroup;
};

export const FILTER_DEFS = [
  { key: 'by_comment', label: 'Search', input: 'text', group: 'main' },
  { key: 'status', label: 'Status', multi: true, group: 'main' },
  { key: 'issue_board', label: 'Board', group: 'main' },
  { key: 'issue_board_column', label: 'Column', multi: true, group: 'main' },
  { key: 'solving_resp_username', label: 'Solving user', multi: true, group: 'main' },
  { key: 'issue_type', label: 'Tag', multi: true, group: 'main' },
  { key: 'issue_priority', label: 'Priority', multi: true, group: 'main' },

  { key: 'issue_type_exclude', label: 'Excluded tag', multi: true, group: 'more' },
  { key: 'added_person', label: 'Reporting user', group: 'more' },
  { key: 'resp_username', label: 'Responsible user', multi: true, group: 'more' },
  { key: 'department_id', label: 'Department', multi: true, group: 'more' },
  { key: 'where_did', label: 'Source', group: 'more' },
  { key: 'inactive_added_person', label: 'Inactive reporting user', group: 'more' },
  { key: 'inactive_solving_resp_username', label: 'Inactive solving user', multi: true, group: 'more' },
  { key: 'date_from', label: 'Created from', input: 'date', group: 'more' },
  { key: 'date_to', label: 'Created to', input: 'date', group: 'more' },
  { key: 'older_than_days', label: 'Older than (days)', input: 'number', group: 'more' },
  { key: 'show_only_favorite', label: 'Only favourites', input: 'flag', group: 'more' },
  { key: 'show_with_inactive', label: 'Also opened by mistake', input: 'flag', group: 'more' },

  { key: 'seller', label: 'Seller', multi: true, group: 'order' },
  { key: 'source_seller', label: 'Source seller', multi: true, group: 'order' },
  { key: 'shipping_country', label: 'Shipping country', group: 'order' },
  { key: 'shipping_method', label: 'Shipping method', group: 'order' },
  { key: 'warehouse_shipped_from', label: 'Warehouse shipped from', group: 'order' },
  { key: 'payment_method', label: 'Payment method', multi: true, group: 'order' },
  { key: 'supplier_id', label: 'Supplier', group: 'order' },
] as const satisfies readonly FilterDef[];

export type FilterKey = (typeof FILTER_DEFS)[number]['key'];
export type Filters = Partial<Record<FilterKey, string[]>>;

export const BOARD_SORTS = [
  { value: 'col_time_old_top', label: 'Time in column (old at the top)' },
  { value: 'col_time_new_top', label: 'Time in column (new at the top)' },
  { value: 'last_comment_old_top', label: 'Last comment (old at the top)' },
  { value: 'last_comment_new_top', label: 'Last comment (new at the top)' },
  { value: 'priority_urgent_top', label: 'Priority (urgent at the top)' },
  { value: 'priority_low_top', label: 'Priority (low at the top)' },
  { value: 'custom', label: 'Custom (drag to reorder)' },
] as const;

export type View = 'list' | 'board';
export type Query = { filters: Filters; view: View; sort: string; page: number };

const defs: readonly FilterDef[] = FILTER_DEFS;
const isMulti = (key: string) => !!defs.find(def => def.key === key)?.multi;

export const getValues = (filters: Filters, key: FilterKey): string[] => filters[key] ?? [];

/** Sets a filter; an empty value removes it. Columns belong to a board, so another board drops them. */
export const setFilter = (filters: Filters, key: FilterKey, values: readonly string[]): Filters => {
  const next: Filters = { ...filters };
  const filled = values.filter(value => value !== '');
  if (filled.length > 0) next[key] = filled;
  else delete next[key];
  if (key === 'issue_board' && filled[0] !== filters.issue_board?.[0]) delete next.issue_board_column;
  return next;
};

export const defaultQuery = (username: string): Query => ({
  filters: { status: ['open'], solving_resp_username: [username] },
  view: 'list',
  sort: BOARD_SORTS[0].value,
  page: 1,
});

const toView = (value: unknown): View => (value === 'board' ? 'board' : 'list');
const toSort = (value: unknown): string =>
  BOARD_SORTS.find(sort => sort.value === value)?.value ?? BOARD_SORTS[0].value;

const splitValues = (key: string, values: readonly string[]) =>
  (isMulti(key) ? values.flatMap(value => value.split(',')) : values.slice(0, 1)).filter(Boolean);

/** Reads a page url. null = it holds no filter at all (the bare page address). */
export const parseSearch = (search: string): Query | null => {
  const params = new URLSearchParams(search);
  const filters: Filters = {};
  for (const { key } of FILTER_DEFS) {
    const values = splitValues(key, [...params.getAll(key), ...params.getAll(`${key}[]`)]);
    if (values.length > 0 && !(values[0] === '0' && isFlag(key))) filters[key] = values;
  }
  if (Object.keys(filters).length === 0 && !params.has('view_type')) return null;
  return {
    filters,
    view: toView(params.get('view_type')),
    sort: toSort(params.get('board_sort')),
    page: Math.max(1, Math.floor(Number(params.get('page'))) || 1),
  };
};

const isFlag = (key: string) => defs.find(def => def.key === key)?.input === 'flag';

/** Url of the current state, in the native format (lists joined with commas). */
export const toSearch = ({ filters, view, sort, page }: Query): string => {
  const params = new URLSearchParams();
  for (const { key } of FILTER_DEFS) {
    const values = getValues(filters, key);
    if (values.length > 0) params.set(key, values.join(','));
  }
  params.set('setting_view', '1');
  params.set('view_type', view);
  if (view === 'board') {
    params.set('pagination', '0');
    params.set('board_sort', sort);
  } else if (page > 1) {
    params.set('page', String(page));
  }
  return `?${params}`;
};

/** Request parameters: lists go as `key[]`. `setting_view=1` is needed to get board, priority and comment fields. */
export const toApiParams = ({ filters, view, sort, page }: Query): URLSearchParams => {
  const params = new URLSearchParams({ setting_view: '1', view_type: view });
  for (const { key } of FILTER_DEFS) {
    for (const value of getValues(filters, key)) params.append(isMulti(key) ? `${key}[]` : key, value);
  }
  if (view === 'board') {
    params.set('pagination', '0');
    params.set('board_sort', sort);
  } else {
    params.set('page', String(page));
  }
  return params;
};

/** Filter set saved on the server ("Filters settings" of the native page): values are strings or lists. */
export type SavedFilter = { id: string; title: string; filter_set: Record<string, unknown> };

export const parseSavedFilter = ({ filter_set: set }: SavedFilter): Query => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(set ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === 'string' || typeof item === 'number') params.append(key, String(item));
    }
  }
  return parseSearch(`?${params}`) ?? { filters: {}, view: 'list', sort: BOARD_SORTS[0].value, page: 1 };
};

export const countActive = (filters: Filters, groups: readonly FilterGroup[]) =>
  FILTER_DEFS.filter(({ key, group }) => groups.includes(group) && getValues(filters, key).length > 0).length;

/** `2026-12-30` in local time, `days` ago. */
export const isoDaysAgo = (days: number, now = new Date()): string => {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
