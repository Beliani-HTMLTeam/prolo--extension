import { config } from '@/config/prolo';
import { CONSTRUCTOR_ORIGINS, parseProductIds, PORT_NAME, type ProductsMessage } from '@/constructor-products/protocol';
import { toProductsResult } from '@/constructor-products/result';
import { startFetchRun, type EngineEvent } from '@/entrypoints/saved_details.content/engine/fetchSaList';

type Port = ReturnType<typeof browser.runtime.connect>;

async function fetchForConstructor(port: Port, ids: string[]): Promise<void> {
  const events: EngineEvent[] = [];
  let connected = true;
  let done = 0;
  const post = (message: ProductsMessage) => {
    if (connected) port.postMessage(message);
  };

  const run = startFetchRun(
    ids.map((masterId, index) => ({ masterId, index })),
    {
      origin: config.prologisticsProdHost,
      onEvent: event => {
        events.push(event);
        if (event.type === 'master-done' || event.type === 'meta-failed') {
          post({ type: 'progress', done: ++done, total: ids.length });
        }
      },
    },
  );
  port.onDisconnect.addListener(() => {
    connected = false;
    run.cancel();
  });

  const outcome = await run.promise;
  if (outcome === 'session-expired') post({ type: 'error', code: 'session-expired' });
  if (outcome === 'done') post({ type: 'done', ...toProductsResult(ids, events) });
}

export function registerConstructorProducts(): void {
  browser.runtime.onConnect.addListener(port => {
    if (port.name !== PORT_NAME) return;
    if (!CONSTRUCTOR_ORIGINS.includes(new URL(port.sender?.url ?? 'about:blank').origin)) return;
    port.onMessage.addListener(message => void fetchForConstructor(port, parseProductIds(message?.ids)));
  });
}
