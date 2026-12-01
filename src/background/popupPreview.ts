import {
  OverlayParseError,
  overlayUrl,
  parseOverlayPage,
  type OverlayRecord,
  type ProloEnv,
} from '@/popup-preview/overlay';

export type LoadOverlayResult = { ok: true; record: OverlayRecord } | { ok: false; error: string };

export interface LoadOverlayMessage {
  env: ProloEnv;
  id: string;
  shopId: string;
  lang?: string;
}

const TIMEOUT_MS = 20000;
const EDITOR_SCRIPT = '/content-scripts/popup-preview.js';

/** popup-preview-boot.content took over the tab (top frame of a Beliani shop): inject the editor bundle there. */
export async function handleOpenEditor(sender: {
  tab?: { id?: number; url?: string };
  frameId?: number;
}): Promise<{ ok: boolean; error?: string }> {
  const tabId = sender?.tab?.id;
  if (tabId === undefined || sender.frameId !== 0) return { ok: false, error: 'not a top-level tab' };
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: [EDITOR_SCRIPT],
      // the boot script stopped the page (window.stop), so document_idle — the default wait — never comes
      injectImmediately: true,
    });
    // the editor's main() returns { ok, error? }; a missing result means the script did not run to the end
    const result = injection?.result as { ok?: boolean; error?: string } | undefined;
    if (result?.ok) return { ok: true };
    return { ok: false, error: result?.error ?? 'the editor script returned nothing (crashed while loading?)' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Reads an overlay from Prolo with the user's session (the editor runs on the shop origin and cannot). Read-only. */
export async function handleLoadOverlay(msg: LoadOverlayMessage): Promise<LoadOverlayResult> {
  if ((msg?.env !== 'dev' && msg?.env !== 'prod') || !/^\d+$/.test(msg.id ?? '') || !/^\d+$/.test(msg.shopId ?? '')) {
    return { ok: false, error: 'overlay id and shop id must be numbers' };
  }
  try {
    let lang = msg.lang;
    if (!lang) {
      const first = parseOverlayPage(await fetchPage(overlayUrl(msg.env, msg.id, msg.shopId)));
      lang = first.languages[0];
      if (!lang) return { ok: true, record: first };
    }
    const record = parseOverlayPage(await fetchPage(overlayUrl(msg.env, msg.id, msg.shopId, lang)));
    if (!record.html[lang] && record.languages[0] && record.languages[0] !== lang) {
      // language not available for this shop — load the first one instead
      return handleLoadOverlay({ ...msg, lang: record.languages[0] });
    }
    return { ok: true, record };
  } catch (err) {
    if (err instanceof OverlayParseError) {
      return { ok: false, error: `Not logged in to Prolo ${msg.env} (or overlay #${msg.id} does not exist)` };
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function fetchPage(url: string): Promise<string> {
  const resp = await fetch(url, {
    credentials: 'include',
    headers: { Accept: 'text/html' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!resp.ok) throw new Error(`Prolo answered HTTP ${resp.status}`);
  return resp.text();
}
