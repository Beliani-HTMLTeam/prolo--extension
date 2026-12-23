import { config } from '@/config/prolo';
import { CONSTRUCTOR_ORIGINS, SA_LIST_PORT_NAME, type SaPageMessage } from '@/constructor-products/protocol';
import { findSaListUrl } from '@/constructor-products/saList';

const ISSUE_ID = /^\d+$/;
const PASSWORD_FIELD = /type\s*=\s*["']?password/i;

async function fetchText(url: string): Promise<string | null> {
  const response = await fetch(url, { credentials: 'include' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  return PASSWORD_FIELD.test(text) && !text.includes('id="row-') ? null : text;
}

async function fetchSaPage(issueId: string): Promise<SaPageMessage> {
  const origin = config.prologisticsProdHost;
  const issue = await fetchText(`${origin}${config.paths.issueLogList}?page_id=${issueId}&show_with_inactive=1`);
  if (issue === null) return { type: 'error', code: 'session-expired' };

  const url = findSaListUrl(JSON.parse(issue), origin);
  if (!url) return { type: 'error', code: 'no-sa-list' };

  const html = await fetchText(url);
  return html === null ? { type: 'error', code: 'session-expired' } : { type: 'sa-page', html };
}

export function registerConstructorSaList(): void {
  browser.runtime.onConnect.addListener(port => {
    if (port.name !== SA_LIST_PORT_NAME) return;
    if (!CONSTRUCTOR_ORIGINS.includes(new URL(port.sender?.url ?? 'about:blank').origin)) return;

    let connected = true;
    port.onDisconnect.addListener(() => {
      connected = false;
    });
    port.onMessage.addListener(async message => {
      const issueId = String(message?.issueId);
      const answer = ISSUE_ID.test(issueId)
        ? await fetchSaPage(issueId).catch((error): SaPageMessage => {
            console.error('SA list was not fetched:', error);
            return { type: 'error', code: 'sa-list-failed' };
          })
        : ({ type: 'error', code: 'sa-list-failed' } as const);
      if (connected) port.postMessage(answer);
    });
  });
}
