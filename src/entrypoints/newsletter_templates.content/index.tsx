import { createRoot } from 'react-dom/client';
import AppProviders from '@/components/app/AppProviders';
import App from './App';
import { isTemplatesPage, MATCHES, readClassic, saveClassic } from './location';
import './native.scss';

/**
 * Newsletter templates in place of the native page, which stays in the DOM (hidden) and comes back with "Classic
 * page". The first requests are sent earlier, by `newsletter_templates_preload.content`.
 */
export default defineContentScript({
  matches: MATCHES,
  // the layout is there, the native page has not been drawn yet
  runAt: 'document_end',
  main() {
    if (isTemplatesPage()) mount(readClassic());
  },
});

function mount(isClassic: boolean) {
  const host = document.querySelector<HTMLElement>('td.rightSideBlock');
  // no menu or no user: the login form is shown
  if (!host || !document.body.dataset.user || document.getElementById('prolo-templates-root')) return;

  if (isClassic) {
    host.prepend(buildReturnButton());
    return;
  }

  const container = document.createElement('div');
  container.id = 'prolo-templates-root';
  host.prepend(container);
  createRoot(container).render(
    <AppProviders>
      <App onClassic={() => switchPage(true)} />
    </AppProviders>,
  );
}

/** Both pages read the filters from the address, so they survive the switch. */
function switchPage(classic: boolean) {
  saveClassic(classic);
  window.location.reload();
}

function buildReturnButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'prolo-templates-return';
  button.textContent = 'Back to the new newsletter templates';
  button.addEventListener('click', () => switchPage(false));
  return button;
}
