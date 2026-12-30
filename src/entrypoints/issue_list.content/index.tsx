import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import './native.scss';

const CLASSIC_KEY = 'proloIssueList.classic';

/**
 * Issue log list, in place of the native one. The native page stays in the DOM (hidden) and comes back with
 * "Classic page". `matches` covers single issues too, those belong to `issue.content`.
 */
export default defineContentScript({
  matches: ['*://*.prologistics.info/react/logs/issue_logs*'],
  main() {
    if (!/^\/react\/logs\/issue_logs\/?$/.test(window.location.pathname)) return;
    const host = document.querySelector<HTMLElement>('td.rightSideBlock');
    const username = document.body.dataset.user;
    // no menu or no user: the login form is shown
    if (!host || !username || document.getElementById('prolo-issue-list-root')) return;

    if (readClassic()) {
      host.prepend(buildReturnButton());
      return;
    }

    const container = document.createElement('div');
    container.id = 'prolo-issue-list-root';
    host.prepend(container);
    createRoot(container).render(
      <AppProviders>
        <App username={username} initialSearch={getOpenedSearch()} onClassic={() => switchPage(true)} />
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
  button.className = 'prolo-issue-list-return';
  button.textContent = 'Back to the new issue log';
  button.addEventListener('click', () => switchPage(false));
  return button;
}

/** Query string the page was opened with; the native script replaces an empty one with its last filters. */
function getOpenedSearch(): string {
  const [entry] = performance.getEntriesByType('navigation');
  try {
    return new URL(entry.name).search;
  } catch {
    return window.location.search;
  }
}
