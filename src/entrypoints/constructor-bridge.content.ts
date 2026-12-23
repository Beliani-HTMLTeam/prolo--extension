import {
  CONSTRUCTOR_ORIGINS,
  EXTENSION_SOURCE,
  PAGE_SOURCE,
  PORT_NAME,
  type ProductsMessage,
} from '@/constructor-products/protocol';

export default defineContentScript({
  matches: ['http://localhost/*'],
  runAt: 'document_start',
  main() {
    if (!CONSTRUCTOR_ORIGINS.includes(window.location.origin)) return;

    document.documentElement.dataset.proloProducts = 'ready';
    window.addEventListener('message', event => {
      if (event.source !== window || event.data?.source !== PAGE_SOURCE) return;
      if (event.data.type === 'fetch-products') fetchProducts(event.data.requestId, event.data.ids);
    });
  },
});

function fetchProducts(requestId: string, ids: unknown): void {
  const reply = (message: ProductsMessage) =>
    window.postMessage({ ...message, source: EXTENSION_SOURCE, requestId }, window.location.origin);

  try {
    const port = browser.runtime.connect({ name: PORT_NAME });
    port.onMessage.addListener((message: ProductsMessage) => {
      reply(message);
      if (message.type !== 'progress') port.disconnect();
    });
    port.onDisconnect.addListener(() => reply({ type: 'error', code: 'disconnected' }));
    port.postMessage({ ids });
  } catch {
    // the extension was reloaded or updated while this page was open
    reply({ type: 'error', code: 'disconnected' });
  }
}
