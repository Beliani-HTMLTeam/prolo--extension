import { BELIANI_MATCHES } from '@/popup-preview/matches';
import { EDITOR_PATH, isPreviewHash } from '@/popup-preview/urls';

// Runs on every Beliani page, so it stays tiny: only https://<shop>/robots.txt#popup-preview… is taken over (the
// shop's plain-text robots.txt is replaced by an empty page), then the background injects the editor bundle.
export default defineContentScript({
  matches: BELIANI_MATCHES,
  runAt: 'document_start',
  async main() {
    if (window.top !== window || !isPreviewHash(location.hash)) return;
    if (location.pathname !== EDITOR_PATH) {
      // old link onto a shop page: move to the light editor page of the same shop
      location.replace(`${location.origin}${EDITOR_PATH}${location.hash}`);
      return;
    }
    if (document.readyState === 'loading') {
      await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    }
    const head = document.createElement('head');
    const title = document.createElement('title');
    title.textContent = 'Popup preview';
    head.append(title);
    const body = document.createElement('body');
    body.style.cssText = 'margin:0;background:#f5f5f5;color-scheme:light';
    const status = document.createElement('p');
    status.id = 'popup-preview-status';
    status.style.cssText = 'font:14px system-ui,sans-serif;color:#6b6b6b;margin:24px';
    status.textContent = 'Opening Popup preview…';
    body.append(status);
    document.documentElement.replaceChildren(head, body);

    try {
      const result: { ok: boolean; error?: string } | undefined = await browser.runtime.sendMessage({
        action: 'popupPreview:openEditor',
      });
      if (!result?.ok) showError(status, result?.error ?? 'no answer from the extension background');
    } catch (err) {
      showError(status, err instanceof Error ? err.message : String(err));
    }
  },
});

function showError(status: HTMLElement, message: string) {
  status.style.color = '#c41e3a';
  status.textContent = `Popup preview could not start: ${message}. Reload the tab; if it persists, reload the extension.`;
}
