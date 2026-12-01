import { BELIANI_MATCHES } from '@/popup-preview/matches';
import { isPreviewHash } from '@/popup-preview/urls';

// Runs on every Beliani page, so it stays tiny: only a tab opened as https://<shop>/#popup-preview is taken over
// (shop page stopped and cleared), then the background injects the editor bundle (popup-preview.content).
export default defineContentScript({
  matches: BELIANI_MATCHES,
  runAt: 'document_start',
  async main() {
    if (window.top !== window || !isPreviewHash(location.hash)) return;
    let status: HTMLElement | null = null;
    try {
      window.stop();
      const html = document.documentElement;
      html.replaceChildren();
      const head = document.createElement('head');
      const title = document.createElement('title');
      title.textContent = 'Popup preview';
      head.append(title);
      const body = document.createElement('body');
      body.style.cssText = 'margin:0;background:#f5f5f5';
      status = document.createElement('p');
      status.id = 'popup-preview-status';
      status.style.cssText = 'font:14px system-ui,sans-serif;color:#6b6b6b;margin:24px';
      status.textContent = 'Opening Popup preview…';
      body.append(status);
      html.append(head, body);

      const result: { ok: boolean; error?: string } | undefined = await browser.runtime.sendMessage({
        action: 'popupPreview:openEditor',
      });
      if (!result?.ok) showError(status, result?.error ?? 'no answer from the extension background');
    } catch (err) {
      if (status) showError(status, err instanceof Error ? err.message : String(err));
    }
  },
});

function showError(status: HTMLElement, message: string) {
  status.style.color = '#c41e3a';
  status.textContent = `Popup preview could not start: ${message}. Reload the tab; if it persists, reload the extension.`;
}
