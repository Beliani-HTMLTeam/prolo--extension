/** Filters of the page, in the same address format as the native one, so both pages open each other's links. */

export type Status = 'active' | 'inactive' | 'all';

export type Query = {
  /** Name of the seller, empty for all of them. */
  seller: string;
  status: Status;
  /** Not a native parameter, the native page ignores it. */
  text: string;
};

export const STATUSES: readonly { value: Status; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'all', label: 'All' },
];

const STATUS_CODES: Record<Status, string> = { active: '0', inactive: '1', all: '2' };
/** "None", what the native page opens with when the address names no seller. */
const NATIVE_NONE = '-1';

export function parseSearch(search: string): Query {
  const params = new URLSearchParams(search);
  const seller = params.get('seller') ?? '';
  const code = params.get('old');
  return {
    seller: seller === NATIVE_NONE ? '' : seller,
    status: STATUSES.find(({ value }) => STATUS_CODES[value] === code)?.value ?? 'active',
    text: params.get('search') ?? '',
  };
}

/** The seller is always named, also when it is empty: without it the native page would show nothing. */
export function toSearch({ seller, status, text }: Query): string {
  const params = new URLSearchParams({ seller });
  if (status !== 'active') params.set('old', STATUS_CODES[status]);
  if (text) params.set('search', text);
  return `?${params}`;
}

/** What the server is asked for. */
export type Source = { status: Status; seller: string };

/** All active newsletters fit into a few requests, so their sellers are filtered here, without waiting. */
export const getSource = ({ status, seller }: Query): Source => ({ status, seller: status === 'active' ? '' : seller });

export const toListBody = ({ status, seller }: Source, page: number, pageSize: number) => ({
  seller,
  old: STATUS_CODES[status],
  page,
  per_page: pageSize,
});
