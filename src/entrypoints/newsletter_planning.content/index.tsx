import { createRoot } from 'react-dom/client';
import App from './App';

/**
 * Planning tool for the React "Newsletter Planning" page — TypeScript successor of the old
 * spam_plan.php helpers (planning-ui.js / planningDate.js / spam_plan.js). Talks to the page's
 * own JSON API instead of clicking table buttons.
 */
export default defineContentScript({
  matches: [
    'https://www.prologistics.info/react/reports_page/newsletter_planning*',
    'https://prolodev.prologistics.info/react/reports_page/newsletter_planning*',
  ],
  cssInjectionMode: 'manifest',
  main() {
    if (document.getElementById('prolo-newsletter-planning-root')) return;
    const container = document.createElement('div');
    container.id = 'prolo-newsletter-planning-root';
    document.body.appendChild(container);
    createRoot(container).render(<App />);
  },
});
