import type { FilterKey } from './filters';

export type Option = { value: string; label: string; color?: string };

/** Logged-in users and what a new issue needs about them. */
export type User = Option & { departmentId: string };

const entries = (source: unknown): [string, unknown][] => Object.entries((source ?? {}) as Record<string, unknown>);
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');

/** Some names come with html entities ("3 Day&#39;s"). The parsed document is inert: nothing in it runs. */
export const decode = (value: string) =>
  value.includes('&') && typeof DOMParser !== 'undefined'
    ? (new DOMParser().parseFromString(value, 'text/html').body.textContent ?? value)
    : value;

const byLabel = (a: Option, b: Option) => a.label.localeCompare(b.label);
const clean = (options: Option[]) =>
  options
    .map(option => ({ ...option, label: decode(option.label).replace(/\s+/g, ' ').trim() }))
    .filter(({ value, label }) => value !== '' && label !== '');

/** `{ id: "name" }`, `{ id: ["name"] }` and `{ id: { name, color, inactive } }` maps. */
export const readMap = (source: unknown): Option[] =>
  clean(
    entries(source).flatMap(([value, item]) => {
      if (Array.isArray(item)) return [{ value, label: text(item[0]) }];
      if (item && typeof item === 'object') {
        const { name, color, inactive } = item as Record<string, unknown>;
        return String(inactive) === '1' ? [] : [{ value, label: text(name), color: text(color) || undefined }];
      }
      return [{ value, label: text(item) }];
    }),
  ).sort(byLabel);

/** `[{ id, name, color }]` lists, kept in the server's order; `valueKey` is what the filter sends. */
export const readList = (source: unknown, valueKey = 'id'): Option[] =>
  clean(
    entries(source).map(([, item]) => {
      const record = (item ?? {}) as Record<string, unknown>;
      return { value: text(record[valueKey]), label: text(record.name), color: text(record.color) || undefined };
    }),
  );

export const readUsers = (users: unknown, external: unknown): User[] => {
  const internal = entries(users).flatMap(([login, item]) => {
    const { value, inactive, department_id } = (item ?? {}) as Record<string, unknown>;
    if (login === 'none' || String(inactive) === '1') return [];
    return [{ value: login, label: text(value) || login, departmentId: text(department_id) }];
  });
  const outside = readList(external, 'username').map(user => ({ ...user, departmentId: '' }));
  return (clean([...internal, ...outside]) as User[]).sort(byLabel);
};

/** Option lists loaded when their filter is opened (or already set): they are long and rarely used. */
export const LAZY_SOURCES: Partial<Record<FilterKey, { type: string; read: (source: unknown) => Option[] }>> = {
  department_id: { type: 'departments', read: readMap },
  where_did: { type: 'issue_created_where', read: readMap },
  inactive_added_person: { type: 'inactive_users', read: readMap },
  inactive_solving_resp_username: { type: 'inactive_users', read: readMap },
  seller: { type: 'active_sellers', read: readMap },
  source_seller: { type: 'source_sellers', read: readMap },
  shipping_country: { type: 'countries', read: readMap },
  shipping_method: { type: 'shipping_methods', read: readMap },
  warehouse_shipped_from: { type: 'warehouses', read: readMap },
  payment_method: { type: 'payment_methods_with_codes', read: source => readList(source, 'code') },
  supplier_id: { type: 'suppliers', read: readMap },
};
