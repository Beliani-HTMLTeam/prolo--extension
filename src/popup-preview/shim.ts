import { type FrameRole, type FromFrame, isToFrame, MOBILE_UA } from './protocol';
import { isOverlayRequest, type PreviewPayload, rewriteCollectBlocks } from './rewrite';

const NAME_PREFIX = 'pp-frame-';
/** created when missing (the bundle asks for the overlay only if one exists) */
const CONTAINER_IDS = ['front_overlay_subscription', 'front_overlay_general'];
/** where the popup can end up: the mobile bundle renders into #front_overlay */
const SHOWN_IDS = ['front_overlay', ...CONTAINER_IDS];

/** Requests of the shop's own trackers that the consent switch below does not cover (RUM beacon). */
const TRACKING_PATHS = [/\/rum_collect\.php(?:$|[?#])/];

export function isTrackingRequest(url: string): boolean {
  let path = url;
  try {
    path = new URL(url, 'https://x.invalid').pathname;
  } catch {
    /* keep the raw string */
  }
  return TRACKING_PATHS.some(re => re.test(path));
}

/**
 * Tracker scripts kept out of the preview frames. The shop's consent gate (_attStatus) stops GTM etc. from its
 * templates, but a Google tag gateway loader (first-party `/sumj/…`) and the Meta proxy (`/<8 chars>/sdk.js`) are
 * added at runtime, and through them GTM, GA4, Reddit, OpenAI pixels (seen on beliani.pl, 2026-12-01).
 */
const TRACKER_SRC = [
  /googletagmanager\.com/,
  /google-analytics\.com/,
  /googleadservices\.com/,
  /doubleclick\.net/,
  /connect\.facebook\.net/,
  /redditstatic\.com/,
  /openai\.com\/sdk/,
  /clarity\.ms/,
  /analytics\.tiktok\.com/,
  /pinimg\.com\/ct/,
  /ct\.pinterest\.com/,
  /bat\.bing\.com/,
  /pagesense\.io/,
  /ads-twitter\.com/,
  /^https?:\/\/[^/]+\/sumj\//,
  /^https?:\/\/[^/]+\/[a-z0-9]{8}\/sdk\.js/,
];
const TRACKER_INLINE = [/googletagmanager|gtm\.js/, /developer_id\./, /['"]\/sumj\//, /fbevents\.js/];

export function isTrackerScript(src: string, text: string): boolean {
  if (src) return TRACKER_SRC.some(re => re.test(src));
  return TRACKER_INLINE.some(re => re.test(text));
}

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
  // Preview views must not count as shop traffic. The shop gates GTM (GA, Clarity, Meta, TikTok, …), PageSense and
  // lgtrk behind window._attStatus (template[data-att-gated-code] + attApplyGatedCode; set by the iOS app for ATT):
  // 'denied' keeps them out, and the bundle's own pixel events check the same flag. The RUM beacon is not gated.
  Object.defineProperty(win, '_attStatus', { get: () => 'denied', set: () => {}, configurable: true });
  // ...and tracker scripts added at runtime outside that gate are never put into the DOM (they never load/run)
  const w = win as Window & typeof globalThis;
  const isBlocked = (node: unknown): boolean =>
    node instanceof w.HTMLScriptElement && isTrackerScript(node.src, node.src ? '' : node.text);
  type Insert = (this: Node, ...args: Node[]) => Node;
  const nodeProto = w.Node.prototype as unknown as Record<'appendChild' | 'insertBefore' | 'replaceChild', Insert>;
  const appendChild = nodeProto.appendChild;
  const insertBefore = nodeProto.insertBefore;
  const replaceChild = nodeProto.replaceChild;
  nodeProto.appendChild = function (node) {
    return isBlocked(node) ? node : appendChild.call(this, node);
  };
  nodeProto.insertBefore = function (node, child) {
    return isBlocked(node) ? node : insertBefore.call(this, node, child);
  };
  nodeProto.replaceChild = function (node, child) {
    return isBlocked(node) ? child : replaceChild.call(this, node, child);
  };
  const elementProto = w.Element.prototype as unknown as Record<string, (...nodes: unknown[]) => void>;
  for (const name of ['append', 'prepend', 'before', 'after']) {
    const original = elementProto[name];
    elementProto[name] = function (this: Element, ...nodes: unknown[]) {
      return original.apply(
        this,
        nodes.filter(n => !isBlocked(n)),
      );
    };
  }
  const beacon = win.navigator.sendBeacon?.bind(win.navigator);
  if (beacon) {
    win.navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) =>
      isTrackingRequest(String(url)) ? true : beacon(url, data);
  }
  const realFetch = win.fetch.bind(win);
  win.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
    isTrackingRequest(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
      ? Promise.resolve(new Response(null, { status: 204 }))
      : realFetch(input, init);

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
