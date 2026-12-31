import { fold } from '@/entrypoints/employees.content/model';
import type { Status } from './filters';

export type Newsletter = {
  id: number;
  seller: string;
  subject: string;
  /** `2026-12-30 10:03:11` */
  created: string;
  active: boolean;
  /** Folded text the search looks in. */
  haystack: string;
};

/** The most the server gives at once. */
export const PAGE_SIZE = 500;
export const SUBJECT_MAX_LENGTH = 250;

export type Page = { rows: Newsletter[]; total: number };

/** What is loaded so far, newest first. */
export type List = {
  rows: Newsletter[];
  /** How many the server has. */
  total: number;
  nextPage: number;
};

type Raw = Record<string, unknown>;

const asRecord = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Raw;
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

export function readPage(source: unknown): Page {
  const { rows, total } = asRecord(source);
  return {
    total: Number(total) || 0,
    rows: (Array.isArray(rows) ? rows : []).map(item => {
      const raw = asRecord(item);
      const newsletter = {
        id: Number(raw.id),
        seller: text(raw.seller),
        subject: text(raw.subject),
        created: text(raw.created_on),
        active: Number(raw.old) !== 1,
      };
      return { ...newsletter, haystack: fold(`${newsletter.id} ${newsletter.seller} ${newsletter.subject}`) };
    }),
  };
}

const EMPTY_LIST: List = { rows: [], total: 0, nextPage: 0 };

/** The next pages, in their order. A newsletter added in the meantime pushes known ones onto them. */
export function addPages(list: List | null, pages: readonly Page[]): List {
  const { rows, nextPage } = list ?? EMPTY_LIST;
  const known = new Set(rows.map(({ id }) => id));
  const added = pages.flatMap(page => page.rows).filter(({ id }) => !known.has(id) && known.add(id));
  return {
    rows: [...rows, ...added],
    total: pages.at(-1)?.total ?? list?.total ?? 0,
    nextPage: nextPage + pages.length,
  };
}

export const countPages = (total: number) => Math.ceil(total / PAGE_SIZE);
export const isComplete = ({ total, nextPage }: List) => nextPage >= countPages(total);

// changes

export type MoveResult = {
  /** All active newsletters after the change. */
  activeRows: Newsletter[];
  moved: number[];
  /** Were there before, moved by somebody else. */
  already: number[];
  failed: number[];
};

/** The server flips the state of what it gets, so only newsletters that are on the other side may be sent. */
export function planMove(ids: readonly number[], active: boolean, activeRows: readonly Newsletter[]) {
  const activeIds = new Set(activeRows.map(({ id }) => id));
  return {
    toggled: ids.filter(id => activeIds.has(id) !== active),
    already: ids.filter(id => activeIds.has(id) === active),
  };
}

/** The list after a move, or null when it has to be loaded again. */
export function applyMove(list: List, status: Status, active: boolean, result: MoveResult): List | null {
  const { activeRows, moved, already } = result;
  if (status === 'active') {
    return { rows: activeRows, total: activeRows.length, nextPage: countPages(activeRows.length) };
  }
  const done = new Set([...moved, ...already]);
  if (status === 'all') {
    return { ...list, rows: list.rows.map(row => (done.has(row.id) ? { ...row, active } : row)) };
  }
  if (!active) return null;
  const rows = list.rows.filter(({ id }) => !done.has(id));
  return {
    rows,
    total: Math.max(list.total - (list.rows.length - rows.length), 0),
    // the rest moved up on the server
    nextPage: Math.min(list.nextPage, Math.floor(rows.length / PAGE_SIZE)),
  };
}

// search and sorting

export function filterNewsletters(rows: readonly Newsletter[], seller: string, query: string): Newsletter[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return rows.filter(
    row => (seller === '' || row.seller === seller) && words.every(word => row.haystack.includes(word)),
  );
}

export type SortKey = 'id' | 'seller' | 'created' | 'subject';
export type Sort = { key: SortKey; descending: boolean };

/** Order of the server. */
export const DEFAULT_SORT: Sort = { key: 'id', descending: true };
export const isDefaultSort = ({ key, descending }: Sort) =>
  key === DEFAULT_SORT.key && descending === DEFAULT_SORT.descending;

/** Dates and numbers start with the newest. */
export const nextSort = (sort: Sort, key: SortKey): Sort => ({
  key,
  descending: sort.key === key ? !sort.descending : key === 'id' || key === 'created',
});

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Rows without a value stay at the end in both directions, equal ones start with the newest. */
export function sortNewsletters(rows: readonly Newsletter[], sort: Sort): Newsletter[] {
  const { key, descending } = sort;
  if (isDefaultSort(sort)) return [...rows];
  const direction = descending ? -1 : 1;
  if (key === 'id') return [...rows].sort((a, b) => direction * (a.id - b.id));
  return [...rows].sort((a, b) => {
    if (!a[key] || !b[key]) return Number(!a[key]) - Number(!b[key]) || b.id - a.id;
    return direction * collator.compare(a[key], b[key]) || b.id - a.id;
  });
}

/** IDs from one row to the other in the order on screen; only the clicked one when the other is not there. */
export function getRange(rows: readonly Newsletter[], from: number | null, to: number): number[] {
  const start = rows.findIndex(({ id }) => id === from);
  const end = rows.findIndex(({ id }) => id === to);
  if (start < 0 || end < 0) return [to];
  return rows.slice(Math.min(start, end), Math.max(start, end) + 1).map(({ id }) => id);
}

const countFormat = new Intl.NumberFormat('en-GB');
export const formatCount = (count: number) => countFormat.format(count);
export const plural = (count: number) => `${formatCount(count)} ${count === 1 ? 'newsletter' : 'newsletters'}`;

const MAX_IDS = 10;
export const formatIds = (ids: readonly number[]) =>
  ids.slice(0, MAX_IDS).join(', ') + (ids.length > MAX_IDS ? ` and ${formatCount(ids.length - MAX_IDS)} more` : '');

/** Line under the title. */
export function describeList(list: List, shown: number, isFiltered: boolean): string {
  const { rows, total } = list;
  if (isComplete(list)) return isFiltered ? `${formatCount(shown)} of ${plural(rows.length)}` : plural(rows.length);
  return isFiltered
    ? `${formatCount(shown)} found, ${formatCount(rows.length)} of ${plural(total)} searched…`
    : `${formatCount(rows.length)} of ${plural(total)} loaded`;
}
