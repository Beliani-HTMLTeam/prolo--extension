import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import { findForm, pageUrl, readPage } from './native';
import './native.scss';

const CLASSIC_KEY = 'proloShopContent.classic';

/**
 * Puts the new page above the native code editors. The rest of the native page stays in the DOM (hidden)
 * and comes back with "Classic page".
 * Returns false when the native page is shown: chosen by the user, or not the edit page of one content.
 */
export function mountShopContentPage(): boolean {
  const host = document.querySelector<HTMLElement>('td.rightSideBlock');
  const page = readPage(document);
  const form = findForm(document);
  if (!host || !page || !form || document.getElementById('prolo-shop-content-root')) return false;

  if (readClassic()) {
    host.prepend(buildReturnButton());
    return false;
  }

  // the native buttons can lead to the address without the id: a reload must open the same page
  if (!window.location.search && page.shopId) {
    window.history.replaceState(null, '', pageUrl(page.id, page.shopId));
  }

  if (!markNativeParts(host, form)) return false;

  const container = document.createElement('div');
  container.id = 'prolo-shop-content-root';
  host.prepend(container);
  createRoot(container).render(
    <AppProviders>
      <App page={page} form={form} onClassic={() => switchPage(true)} />
    </AppProviders>,
  );
  return true;
}

/** Marks the rows that stay visible, and what is around them, for native.scss; nothing is moved. */
function markNativeParts(host: HTMLElement, form: HTMLFormElement): boolean {
  const table = form.querySelector<HTMLInputElement>('input#name')?.closest('table');
  if (!table) return false;
  const rows = Array.from(table.rows);
  const editors = rows.filter(row => row.querySelector('textarea[name^="html["]'));
  if (editors.length === 0) return false;

  for (const row of editors) row.classList.add('prolo-shop-row');

  table.classList.add('prolo-shop-table');
  for (let part: HTMLElement | null = table; part && part !== host; part = part.parentElement) {
    part.classList.add('prolo-shop-path');
  }
  return true;
}

function readClassic(): boolean {
  try {
    return localStorage.getItem(CLASSIC_KEY) === '1';
  } catch {
    return false;
  }
}

function switchPage(classic: boolean) {
  try {
    if (classic) localStorage.setItem(CLASSIC_KEY, '1');
    else localStorage.removeItem(CLASSIC_KEY);
  } catch {
    // storage blocked: the page cannot be switched
  }
  window.location.reload();
}

function buildReturnButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prolo-shop-content-return';
  button.textContent = 'Back to the new shop content page';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
