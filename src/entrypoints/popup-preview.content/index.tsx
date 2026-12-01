import { createRoot, type Root } from 'react-dom/client';
import { BELIANI_MATCHES } from '@/popup-preview/matches';
import { isPreviewHash } from '@/popup-preview/urls';
import App from './App';

// Popup Preview editor (React + CodeMirror, large): not in the manifest. popup-preview-boot.content takes over a
// tab opened as https://<shop>/#popup-preview[&env=…&id=…&shop=…&lang=…] and asks the background to inject this.
// The editor lives on the shop origin so the preview frames are same-origin (first-party cookies, see the spec).
export default defineContentScript({
  matches: BELIANI_MATCHES,
  registration: 'runtime',
  cssInjectionMode: 'ui',
  async main(ctx) {
    if (window.top !== window || !isPreviewHash(location.hash)) return;
    const ui = await createShadowRootUi<Root>(ctx, {
      name: 'popup-preview-app',
      position: 'inline',
      anchor: 'body',
      onMount(container) {
        const root = createRoot(container);
        root.render(<App />);
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });
    ui.mount();
  },
});
