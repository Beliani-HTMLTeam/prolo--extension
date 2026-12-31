import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import { bannerUrl } from './api';
import App from './App';
import { LOADING_CLASS, readClassic, ROOT_ID, setClassic } from './location';
import { findForm, readPage } from './parse';
import './native.scss';

/**
 * Shows the new page of one banner; the native page stays in the DOM (hidden) and comes back with "Classic page".
 * Returns false when the native page is shown: chosen by the user, a new banner, or the list.
 */
export function mountBannerPage(): boolean {
  try {
    return mount();
  } finally {
    document.documentElement.classList.remove(LOADING_CLASS);
  }
}

function mount(): boolean {
  if (!/\/shop_banner\.php$/.test(window.location.pathname)) return false;
  const host = document.querySelector<HTMLElement>('td.rightSideBlock');
  const form = findForm(document);
  const page = readPage(document);
  if (!host || !form || !page || document.getElementById(ROOT_ID)) return false;

  if (readClassic()) {
    host.prepend(buildReturnButton());
    return false;
  }

  // the page after a native save has no id in its address: a reload must open the same banner
  if (!window.location.search) window.history.replaceState(null, '', bannerUrl(page.id, page.shopId));

  const container = document.createElement('div');
  container.id = ROOT_ID;
  host.prepend(container);
  createRoot(container).render(
    <AppProviders>
      <App page={page} form={form} onClassic={() => switchPage(true)} />
    </AppProviders>,
  );
  return true;
}

function switchPage(classic: boolean) {
  setClassic(classic);
  window.location.reload();
}

function buildReturnButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prolo-shop-banner-return';
  button.textContent = 'Back to the new banner page';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
