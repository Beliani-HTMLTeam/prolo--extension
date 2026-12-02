import type { Showplace } from './overlay';

/** What the preview puts into the shop's `collect_blocks` answer instead of the server's overlay. */
export interface PreviewPayload {
  type: 'subscription' | 'general';
  showplace: Showplace;
  /** variant `html` (shown first) */
  main: string;
  /** `html_customer` */
  customer: string;
  /** `html_corner` */
  corner: string;
  cornerDelaySeconds: number;
}

const OVERLAY_TYPES = ['subscription', 'general'] as const;

/** The shop bundle asks for the overlay with `SendToJsBackend('/js_backend_shop.php', {fn: 'collect_blocks', functions: [..., 'show_front_overlay']})`. */
export function isOverlayRequest(url: string, data: unknown): boolean {
  if (!/\/js_backend_shop\.php(?:$|[?#])/.test(url) || !data || typeof data !== 'object') return false;
  const { fn, functions } = data as { fn?: unknown; functions?: unknown };
  return fn === 'collect_blocks' && Array.isArray(functions) && functions.includes('show_front_overlay');
}

/** Copy of the response with the server's overlay fields replaced by the payload, shown at once (delay 0). */
export function rewriteCollectBlocks<T>(response: T, p: PreviewPayload): T {
  if (!response || typeof response !== 'object') return response;
  const source = (response as { res?: Record<string, unknown> }).res ?? {};
  const res: Record<string, unknown> = Object.fromEntries(
    Object.entries(source).filter(
      ([key]) =>
        key !== 'show_front_overlay_html_customer' &&
        !OVERLAY_TYPES.some(t => key === `show_front_overlay_${t}` || key.startsWith(`show_front_overlay_${t}_`)),
    ),
  );
  const prefix = `show_front_overlay_${p.type}`;
  res[prefix] = p.main;
  res[`${prefix}_delay`] = 0;
  res[`${prefix}_showplace`] = p.showplace;
  if (p.corner) {
    res[`${prefix}_corner`] = p.corner;
    res[`${prefix}_corner_delay`] = p.cornerDelaySeconds;
  }
  if (p.customer) res.show_front_overlay_html_customer = p.customer;
  return { ...response, res } as T;
}
