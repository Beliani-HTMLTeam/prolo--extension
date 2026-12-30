import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import ClassicTools from './App';
import App from './page/App';
import {
  isShopCatPage,
  MATCHES,
  readCategoryId,
  readClassic,
  saveClassic,
  setShell,
  toNativeAddress,
  toPageAddress,
} from './page/location';
import { isInShell } from './page/preload';
import './page/native.scss';

const ROOT_ID = 'prolo-shop-cat-root';

/**
 * Titles and links of a category in all languages, in place of the native page, which comes back with "Classic page"
 * (with its old copy buttons). A new category (no `cat_id`) is always the classic page.
 */
export default defineContentScript({
  matches: MATCHES,
  // the layout is there, the native scripts have not finished yet
  runAt: 'document_end',
  main() {
    if (!isShopCatPage() || document.getElementById(ROOT_ID)) return;
    const id = readCategoryId();
    if (id === null || readClassic()) mountClassic(id !== null);
    else mountPage(id);
  },
});

function mountPage(id: number) {
  const host = document.querySelector<HTMLElement>('td.rightSideBlock');
  if (!host || !document.body.dataset.user) {
    // no right to open the light page; the login form stays
    if (isInShell() && !document.querySelector('input[type="password"]')) {
      window.location.replace(toNativeAddress(readAddress()));
    }
    return;
  }
  const container = document.createElement('div');
  container.id = ROOT_ID;
  host.prepend(container);
  createRoot(container).render(
    <AppProviders>
      <App id={id} onClassic={() => void switchPage(true)} />
    </AppProviders>,
  );
}

function mountClassic(canReturn: boolean) {
  const container = document.createElement('div');
  container.id = 'prolo-extension-react-root';
  document.body.appendChild(container);
  createRoot(container).render(<ClassicTools />);

  if (canReturn) document.querySelector('td.rightSideBlock')?.prepend(buildReturnButton());
}

const readAddress = () => window.location.pathname + window.location.search;

async function switchPage(classic: boolean) {
  saveClassic(classic);
  await setShell(!classic);
  window.location.assign(toPageAddress(readAddress()));
}

function buildReturnButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prolo-shop-cat-return';
  button.textContent = 'Back to titles and links';
  button.addEventListener('click', () => void switchPage(false));
  return button;
}
