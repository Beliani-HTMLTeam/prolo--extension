import { createRoot } from 'react-dom/client';
import App from './App';
import { parseNewsletter } from './parse';
import './native.scss';

const CLASSIC_KEY = 'proloNewsEmail.classic';

/**
 * Puts the new page in place of the native one, which stays in the DOM (hidden) and comes back with "Classic page".
 * Returns false when the native page is shown: chosen by the user, or not the page of one newsletter.
 */
export function mountNewsletterPage(): boolean {
  const host = document.querySelector<HTMLElement>('td.rightSideBlock');
  const newsletter = parseNewsletter(document);
  // the address decides which newsletter is saved: both must agree
  if (!host || !newsletter || newsletter.id !== new URLSearchParams(window.location.search).get('id')) return false;

  if (readClassic()) {
    host.prepend(buildReturnButton());
    return false;
  }

  const container = document.createElement('div');
  container.id = 'prolo-news-email-root';
  host.prepend(container);
  // no `AppProviders`: the toaster of the Sunday dashboard is always on this page and a second one doubles each toast
  createRoot(container).render(<App initial={newsletter} onClassic={() => switchPage(true)} />);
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
  button.className = 'prolo-news-email-return';
  button.textContent = 'Back to the new newsletter page';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
