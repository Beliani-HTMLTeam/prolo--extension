import { fetchFromCatalogue } from './api';
import type { CategoryTexts } from './model';

/**
 * The request sent by `shop_cat_preload.content` while the document still loads. The page takes the answer from the
 * global scope, which both scripts share, once; a retry asks the server again.
 */
type Preload = { inShell: boolean; id: number | null; answer: Promise<CategoryTexts | null> | null };

const shared = globalThis as typeof globalThis & { proloShopCatPreload?: Preload };

export function startPreload(id: number | null, inShell: boolean) {
  const answer = id === null ? null : fetchFromCatalogue(id);
  // a failure is handled by whoever takes the answer
  answer?.catch(() => undefined);
  shared.proloShopCatPreload = { inShell, id, answer };
}

export const isInShell = () => shared.proloShopCatPreload?.inShell ?? false;

export function takeCategory(id: number) {
  const preload = shared.proloShopCatPreload;
  if (preload?.id !== id) return null;
  const { answer } = preload;
  preload.answer = null;
  return answer;
}
