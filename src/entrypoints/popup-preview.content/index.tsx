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
    if (window.top !== window || !isPreviewHash(location.hash)) return { ok: false, error: 'not a preview tab' };
    try {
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
      document.getElementById('popup-preview-status')?.remove();
      // extension updated / reloaded (also every rebuild under `bun run dev`): the UI is gone, say so
      ctx.onInvalidated(() => {
        const note = document.createElement('p');
        note.style.cssText = 'font:14px system-ui,sans-serif;color:#c41e3a;margin:24px';
        note.textContent = 'The extension was reloaded. Reload this tab (F5) to continue - your code is saved.';
        document.body.replaceChildren(note);
      });
      return { ok: true };
    } catch (err) {
      // returned to the background (executeScript result), which hands it to the boot script's status line
      return { ok: false, error: `editor failed to start: ${err instanceof Error ? err.message : String(err)}` };
    }
  },
});
