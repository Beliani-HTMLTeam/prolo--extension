import type { Option } from '@/entrypoints/issue_list.content/options';
import { fetchPage, fetchSellers } from './api';
import { getSource, parseSearch, type Source } from './filters';
import type { Page } from './model';

/**
 * The first requests, sent by `newsletter_templates_preload.content` while the native page still loads its scripts.
 * The page takes the answers from the global scope, which both scripts share, once; later loads ask the server again.
 */
type Preload = { source: Source; page: Promise<Page> | null; sellers: Promise<Option[]> | null };

const shared = globalThis as typeof globalThis & { proloTemplatesPreload?: Preload };

export function startPreload() {
  const source = getSource(parseSearch(window.location.search));
  const preload: Preload = { source, page: fetchPage(source, 0), sellers: fetchSellers() };
  // a failure is reported by whoever takes the answer
  for (const answer of [preload.page, preload.sellers]) answer?.catch(() => undefined);
  shared.proloTemplatesPreload = preload;
}

export function takeFirstPage({ status, seller }: Source) {
  const preload = shared.proloTemplatesPreload;
  if (preload?.source.status !== status || preload.source.seller !== seller) return null;
  const { page } = preload;
  preload.page = null;
  return page;
}

export function takeSellers() {
  const preload = shared.proloTemplatesPreload;
  if (!preload) return null;
  const { sellers } = preload;
  preload.sellers = null;
  return sellers;
}
