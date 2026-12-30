import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import { readShops } from './native';
import { setupPurge } from './purge';
import './native.scss';

const CLASSIC_KEY = 'proloPurge.classic';

/** Purge page in place of the native one, which stays in the DOM (hidden) and comes back with "Classic page". */
export default defineContentScript({
  matches: ['*://*.prologistics.info/purge.php*'],
  main() {
    const host = document.querySelector<HTMLElement>('td.rightSideBlock');
    // no menu or no form: the login form or an error is shown
    if (!host || readShops().length === 0 || document.getElementById('prolo-purge-root')) return;

    if (readClassic()) {
      host.prepend(buildReturnButton());
      setupPurge();
      return;
    }

    const container = document.createElement('div');
    container.id = 'prolo-purge-root';
    host.prepend(container);
    createRoot(container).render(
      <AppProviders>
        <App onClassic={() => switchPage(true)} />
      </AppProviders>,
    );
  },
});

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
  // not reload(): after a request of the native form that could send it again
  window.location.assign(window.location.pathname);
}

function buildReturnButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prolo-purge-return';
  button.textContent = 'Back to the new purge page';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
