import { BELIANI_MATCHES } from '@/popup-preview/matches';
import { isPreviewHash } from '@/popup-preview/urls';

// Runs on every Beliani page, so it stays tiny: only a tab opened as https://<shop>/#popup-preview is taken over
// (shop page stopped and cleared), then the background injects the editor bundle (popup-preview.content).
export default defineContentScript({
  matches: BELIANI_MATCHES,
  runAt: 'document_start',
  main() {
    if (window.top !== window || !isPreviewHash(location.hash)) return;
    window.stop();
    document.documentElement.innerHTML =
      '<head><meta charset="utf-8"><title>Popup preview</title></head><body style="margin:0;background:#f5f5f5"></body>';
    void browser.runtime.sendMessage({ action: 'popupPreview:openEditor' });
  },
});
