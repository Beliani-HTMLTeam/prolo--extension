import { createRoot } from 'react-dom/client';
import App from './App';
import { findForm, parseNewsletter } from './parse';
import './native.scss';

const CLASSIC_KEY = 'proloNewsEmail.classic';

/**
 * Puts the new page around the native body editor. The rest of the native page stays in the DOM (hidden) and comes back
 * with "Classic page".
 * Returns false when the native page is shown: chosen by the user, or not the edit page of one newsletter.
 */
export function mountNewsletterPage(): boolean {
  const host = document.querySelector<HTMLElement>('td.rightSideBlock');
  const newsletter = parseNewsletter(document);
  // the native buttons post to the address without the id; the page they answer with gets its own address back
  if (newsletter && !window.location.search) {
    window.history.replaceState(null, '', `?id=${encodeURIComponent(newsletter.id)}`);
  }
  // the address decides which newsletter is saved: both must agree
  if (!host || !newsletter || newsletter.id !== new URLSearchParams(window.location.search).get('id')) return false;

  if (readClassic()) {
    host.prepend(buildReturnButton());
    return false;
  }

  if (!markEditor(host)) return false;

  const container = document.createElement('div');
  container.id = 'prolo-news-email-root';
  host.prepend(container);
  // no `AppProviders`: the toaster of the Sunday dashboard is always on this page and a second one doubles each toast
  createRoot(container).render(<App initial={newsletter} onClassic={() => switchPage(true)} />);
  return true;
}

/** Marks the rows of the body editor and its buttons for native.scss; nothing is moved. */
function markEditor(host: HTMLElement): boolean {
  const form = findForm(document);
  const area = Array.from(host.children).find(child => child.contains(form));
  const body = form?.querySelector('textarea[name="body"]')?.closest('tr');
  const button = form?.querySelector('input[name="update_body"]')?.closest('tr');
  if (!form || !area || !body || !button || !form.contains(body)) return false;
  // "By … <date>", the change log of the body
  const stamp = Array.from(form.querySelectorAll('a[href*="change_log.php"]')).find(link =>
    /^\s*by\b/i.test(link.textContent ?? ''),
  );
  area.classList.add('prolo-editor-area');
  form.classList.add('prolo-editor-form');
  for (const row of [body, button, stamp?.closest('tr')]) row?.classList.add('prolo-editor-row');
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
