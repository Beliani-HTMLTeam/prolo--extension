import { createRoot } from 'react-dom/client';
import { App } from './App';
import { mountShopContentPage } from './page/mount';

export default defineContentScript({
  matches: ['*://*.prologistics.info/shop_content.php*'],
  main() {
    // the new page has these tools in its header
    if (mountShopContentPage()) return;

    const container = document.createElement('div');
    container.id = 'prolo-extension-react-root';
    document.body.appendChild(container);

    createRoot(container).render(<App />);
  },
});
