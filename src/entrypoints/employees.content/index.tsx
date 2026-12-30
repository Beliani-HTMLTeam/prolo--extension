import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import './native.scss';

const CLASSIC_KEY = 'proloEmployees.classic';

/** Employees in place of the native page, which stays in the DOM (hidden) and comes back with "Classic page". */
export default defineContentScript({
  matches: ['*://*.prologistics.info/react/settings_page/employees*'],
  main() {
    if (!/^\/react\/settings_page\/employees\/?$/.test(window.location.pathname)) return;
    const host = document.querySelector<HTMLElement>('td.rightSideBlock');
    // no menu or no user: the login form is shown
    if (!host || !document.body.dataset.user || document.getElementById('prolo-employees-root')) return;

    if (readClassic()) {
      host.prepend(buildReturnButton());
      return;
    }

    const container = document.createElement('div');
    container.id = 'prolo-employees-root';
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

/** Both pages read the filters from the address, so they survive the switch. */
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
  button.className = 'prolo-employees-return';
  button.textContent = 'Back to the new employees page';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
