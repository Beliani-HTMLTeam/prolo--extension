import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import { parseSheet } from './parse';
import './native.scss';

const CLASSIC_KEY = 'proloVacation.classic';

/** Vacations and sickness in place of the native page, which stays in the DOM (hidden) and comes back with "Classic page". */
export default defineContentScript({
  matches: ['*://*.prologistics.info/emp_vacation_sickness.php*'],
  main() {
    const host = document.querySelector<HTMLElement>('td.rightSideBlock');
    // no menu or no table: the login form or an error is shown
    if (!host || !parseSheet(document) || document.getElementById('prolo-vacation-root')) return;

    if (readClassic()) {
      host.prepend(buildReturnButton());
      return;
    }

    const container = document.createElement('div');
    container.id = 'prolo-vacation-root';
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
  button.className = 'prolo-vacation-return';
  button.textContent = 'Back to the new vacation page';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
