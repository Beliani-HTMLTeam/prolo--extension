import type { FilteredProduct } from '@/entrypoints/saved_details.content/types';

export const PORT_NAME = 'constructor-products';
export const SA_LIST_PORT_NAME = 'constructor-sa-list';
export const PAGE_SOURCE = 'constructor';
export const EXTENSION_SOURCE = 'prolo-extension';
export const CONSTRUCTOR_ORIGINS: readonly string[] = ['http://localhost:5500', 'http://localhost:5000'];

export type FetchedProduct = { id: string; rows: FilteredProduct[] };
export type FailedProduct = { id: string; message: string };

export type ProductsMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; products: FetchedProduct[]; failed: FailedProduct[] }
  | { type: 'error'; code: 'session-expired' | 'disconnected' };

export type SaListItem = { id: string; name: string; picture?: string };

type SaListError = { type: 'error'; code: 'session-expired' | 'no-sa-list' | 'sa-list-failed' | 'disconnected' };

export type SaPageMessage = { type: 'sa-page'; html: string } | SaListError;
export type SaListMessage = { type: 'done'; items: SaListItem[] } | SaListError;

export const parseProductIds = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.map(String).filter(id => /^\d+$/.test(id)))] : [];
