import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import { parseServerDate } from './model';
import './native.scss';

/**
 * Start page: the team's issue board. Successor of `content/start.php/issue.js` from the old "Prolo power tool"
 * extension.
 */
export default defineContentScript({
  matches: ['*://*.prologistics.info/start.php*'],
  main() {
    const host = document.querySelector<HTMLElement>('td.rightSideBlock');
    const username = document.body.dataset.user;
    // no menu or no user: the login form is shown
    if (!host || !username || document.getElementById('prolo-start-page-root')) return;

    const { fullName, lastLogin } = readNativePage(host);
    if (!document.title) document.title = 'Start page | Prologistics';

    const container = document.createElement('div');
    container.id = 'prolo-start-page-root';
    host.append(container);
    createRoot(container).render(
      <AppProviders>
        <App username={username} fullName={fullName} lastLogin={lastLogin} />
      </AppProviders>,
    );
  },
});

/** Reads the greeting and hides it. It stays in the DOM because logging in is said to depend on this text. */
function readNativePage(host: HTMLElement) {
  const greeting = Array.from(host.childNodes).filter(node => node instanceof Text || node instanceof HTMLBRElement);
  const lastLogin = greeting
    .map(node => node.textContent?.match(/last time you login was (\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/)?.[1])
    .find(Boolean);
  const hidden = document.createElement('div');
  hidden.hidden = true;
  hidden.append(...greeting);
  host.prepend(hidden);

  // the side menu script may have moved the name out of the logout link already
  const menuName = document.querySelector('.leftSideMenu .psm-name')?.textContent;
  const logoutName = document.querySelector('.leftSideMenu a[href*="logout.php"]')?.textContent;
  const fullName = (menuName ?? logoutName ?? '')
    .replace(/^\s*logout\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { fullName, lastLogin: parseServerDate(lastLogin) };
}
