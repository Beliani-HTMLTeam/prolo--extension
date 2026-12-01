import { type FrameRole, type FromFrame, isToFrame, MOBILE_UA } from './protocol';
import { isOverlayRequest, type PreviewPayload, rewriteCollectBlocks } from './rewrite';

const NAME_PREFIX = 'pp-frame-';
/** created when missing (the bundle asks for the overlay only if one exists) */
const CONTAINER_IDS = ['front_overlay_subscription', 'front_overlay_general'];
/** where the popup can end up: the mobile bundle renders into #front_overlay */
const SHOWN_IDS = ['front_overlay', ...CONTAINER_IDS];

type SendToJsBackend = (url: string, data: unknown, cb?: (res: unknown) => void) => unknown;

/** Role of a preview frame: the hash on the first load, `window.name` after navigations inside the frame. */
export function frameRole(hash: string, windowName: string, isFramed: boolean): FrameRole | null {
  if (!isFramed) return null;
  const role =
    hash.match(/^#pp-frame=([a-z]+)/)?.[1] ??
    (windowName.startsWith(NAME_PREFIX) ? windowName.slice(NAME_PREFIX.length) : undefined);
  return role === 'desktop' || role === 'mobile' ? role : null;
}

/** Holds the latest value; `wait()` resolves once a value exists. */
export function createPayloadGate<T>(): { set(v: T): void; wait(): Promise<T> } {
  let value: { v: T } | undefined;
  let waiters: ((v: T) => void)[] = [];
  return {
    set(v) {
      value = { v };
      const pending = waiters;
      waiters = [];
      pending.forEach(resolve => resolve(v));
    },
    wait() {
      return value ? Promise.resolve(value.v) : new Promise(resolve => waiters.push(resolve));
    },
  };
}

/** Runs at document_start in the MAIN world of a preview frame (verified in the spike, see the spec). */
export function installShim(win: Window, role: FrameRole): void {
  const doc = win.document;
  const gate = createPayloadGate<PreviewPayload>();
  const post = (msg: Omit<FromFrame, 'src' | 'role'> & { message?: string }) =>
    win.parent.postMessage({ src: 'pp', role, ...msg }, win.location.origin);
  const setCookie = (name: string, value: string | null) => {
    doc.cookie =
      value === null ? `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/` : `${name}=${value}; path=/`;
  };

  win.name = NAME_PREFIX + role;
  if (role === 'mobile') {
    const nav = (win as Window & typeof globalThis).Navigator.prototype;
    const fake: Record<string, unknown> = {
      userAgent: MOBILE_UA,
      platform: 'iPhone',
      maxTouchPoints: 5,
      userAgentData: undefined,
    };
    for (const [key, value] of Object.entries(fake)) {
      Object.defineProperty(nav, key, { get: () => value, configurable: true });
    }
  }
  // off_mobile is shared by both frames: re-assert this frame's value before the next request leaves. pagehide is
  // too late (the request is already sent); the Navigation API `navigate` event and beforeunload come first.
  const ownDevice = () => setCookie('off_mobile', role === 'mobile' ? '0' : '1');
  const nav = (win as Window & { navigation?: EventTarget }).navigation;
  nav?.addEventListener('navigate', ownDevice);
  win.addEventListener('beforeunload', ownDevice);
  doc.addEventListener('click', ownDevice, true);

  let real: SendToJsBackend | undefined;
  const wrapped: SendToJsBackend = (url, data, cb) => {
    if (!isOverlayRequest(url, data)) return real!(url, data, cb);
    return real!(url, data, res => {
      void gate.wait().then(payload => {
        try {
          cb?.(rewriteCollectBlocks(res, payload));
        } catch (err) {
          post({ kind: 'error', message: `shop overlay code failed: ${String(err)}` });
        }
      });
    });
  };
  Object.defineProperty(win, 'SendToJsBackend', {
    configurable: true,
    get: () => (real ? wrapped : undefined),
    set: (fn: SendToJsBackend) => {
      real = fn;
    },
  });

  doc.addEventListener('readystatechange', () => {
    if (doc.readyState !== 'interactive') return;
    for (const id of CONTAINER_IDS) {
      if (doc.getElementById(id)) continue;
      const div = doc.createElement('div');
      div.id = id;
      for (const attr of ['data-delay', 'data-position', 'data-cdelay']) div.setAttribute(attr, '');
      doc.body.appendChild(div);
    }
    const observer = new MutationObserver(() => {
      if (SHOWN_IDS.some(id => doc.getElementById(id)?.childElementCount)) post({ kind: 'shown' });
    });
    for (const id of SHOWN_IDS) {
      const el = doc.getElementById(id);
      if (el) observer.observe(el, { childList: true });
    }
  });

  win.addEventListener('message', event => {
    if (event.source !== win.parent || event.origin !== win.location.origin || !isToFrame(event.data)) return;
    const msg = event.data;
    const $ = (win as unknown as { jQuery?: (el: unknown) => { html(v: string): void; trigger(e: string): void } })
      .jQuery;
    if (msg.kind === 'payload') {
      setCookie('shop_show_overlay', null);
      setCookie('newsletter_user_subscribed', msg.customer ? '1' : null);
      gate.set(msg.payload);
    } else if (msg.kind === 'update') {
      const el = SHOWN_IDS.map(id => doc.getElementById(id)).find(e => e?.childElementCount);
      if (el && $) $(el).html(msg.html);
    } else if (msg.kind === 'fireCorner') {
      $?.(doc).trigger('show_corner_subscription_popup');
    }
  });

  post({ kind: 'ready' });
}
