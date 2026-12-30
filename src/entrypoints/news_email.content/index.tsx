import { createRoot } from 'react-dom/client';
import NewsEmailApp from './App.tsx';
import SendTestControls from './components/SendTestTo/SendTestControls.tsx';
import { initNewsletterFamilyTable } from './utils/copyCampaignNumber.ts';
import { config } from '@/config/prolo';
import { mountNewsletterPage } from './page/mount.tsx';

export default defineContentScript({
  matches: [`*://*.prologistics.info/news_email.php*`],
  main() {
    const container = document.createElement('div');

    container.id = 'prolo-extension-react-root';
    document.body.appendChild(container);

    initReactApp(container);
    // the rebuilt page has its own test sending and family table; the rest extends the classic one
    if (mountNewsletterPage()) return;
    initSendTestControls();

    setTimeout(() => {
      initNewsletterFamilyTable();
    }, 1000);
  },
});

export const initReactApp = (container: HTMLElement) => {
  const root = createRoot(container).render(<NewsEmailApp />);
};


function initSendTestControls() {
  const testCustomerInput = document.querySelector('#test_customer');
  const showSendTest =
    window.location.href.includes(`${window.location.origin}${config.paths.newsEmail}?id=`) &&
    !!testCustomerInput;

  if (!showSendTest || !testCustomerInput) return;

  // Mount point right after #test_customer
  const mount = document.createElement('div');
  mount.id = 'send-test-controls-root';
  testCustomerInput.insertAdjacentElement('afterend', mount);

  createRoot(mount).render(<SendTestControls />);
}