import { LOADING_CLASS, MATCHES, readClassic } from './cgb-banners.content/page/location';

/** The native page is shown again after this long, whatever happened to the new one. */
const SHOW_AFTER_MS = 8000;

/**
 * The native page of a banner plays a video per language and device, 58 for some banners. They stay hidden, so they
 * are stopped from loading while the document comes in. Apart from the page (`cgb-banners.content`), whose libraries
 * need the <head>, which does not exist yet at `document_start`.
 */
export default defineContentScript({
  matches: MATCHES,
  runAt: 'document_start',
  main() {
    if (readClassic() || !/^\d+$/.test(new URLSearchParams(window.location.search).get('id') ?? '')) return;

    const root = document.documentElement;
    root.classList.add(LOADING_CLASS);
    const style = document.createElement('style');
    style.textContent = `.${LOADING_CLASS} td.rightSideBlock > * { visibility: hidden !important; }`;
    root.append(style);
    setTimeout(() => root.classList.remove(LOADING_CLASS), SHOW_AFTER_MS);

    const observer = new MutationObserver(records => {
      for (const { addedNodes } of records) {
        for (const node of addedNodes) {
          if (!(node instanceof HTMLVideoElement)) continue;
          node.autoplay = false;
          node.preload = 'none';
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => observer.disconnect(), { once: true });
  },
});
