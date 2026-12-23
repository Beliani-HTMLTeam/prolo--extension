import {
  CONSTRUCTOR_ORIGINS,
  EXTENSION_SOURCE,
  PAGE_SOURCE,
  PORT_NAME,
  SA_LIST_PORT_NAME,
  type ProductsMessage,
  type SaListMessage,
  type SaPageMessage,
} from '@/constructor-products/protocol';
import { readSaList } from '@/constructor-products/saList';

export default defineContentScript({
  matches: ['http://localhost/*'],
  runAt: 'document_start',
  main() {
    if (!CONSTRUCTOR_ORIGINS.includes(window.location.origin)) return;

    document.documentElement.dataset.proloProducts = 'ready';
    document.documentElement.dataset.proloSaList = 'ready';
    window.addEventListener('message', ({ source, data }) => {
      if (source !== window || data?.source !== PAGE_SOURCE) return;
      if (data.type === 'fetch-products') {
        ask<ProductsMessage>(PORT_NAME, { ids: data.ids }, message => reply(data.requestId, message));
      }
      if (data.type === 'fetch-sa-list') {
        ask<SaPageMessage>(SA_LIST_PORT_NAME, { issueId: data.issueId }, message =>
          reply(data.requestId, toSaListMessage(message)),
        );
      }
    });
  },
});

const reply = (requestId: string, message: ProductsMessage | SaListMessage) =>
  window.postMessage({ ...message, source: EXTENSION_SOURCE, requestId }, window.location.origin);

// the page is parsed here, because the background has no DOMParser
const toSaListMessage = (message: SaPageMessage): SaListMessage =>
  message.type === 'sa-page' ? { type: 'done', items: readSaList(message.html) } : message;

type Disconnected = { type: 'error'; code: 'disconnected' };

function ask<Message extends { type: string }>(
  portName: string,
  request: object,
  onMessage: (message: Message | Disconnected) => void,
): void {
  try {
    const port = browser.runtime.connect({ name: portName });
    port.onMessage.addListener((message: Message) => {
      onMessage(message);
      if (message.type !== 'progress') port.disconnect();
    });
    port.onDisconnect.addListener(() => onMessage({ type: 'error', code: 'disconnected' }));
    port.postMessage(request);
  } catch {
    // the extension was reloaded or updated while this page was open
    onMessage({ type: 'error', code: 'disconnected' });
  }
}
