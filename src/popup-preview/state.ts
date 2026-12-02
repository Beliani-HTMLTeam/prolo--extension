import type { OverlayRecord, ProloEnv, Showplace, Variant } from './overlay';
import { type Phrases, replacePlaceholders } from './phrases';
import type { PreviewPayload } from './rewrite';
import type { PreviewQuery } from './urls';

export interface PreviewState {
  env: ProloEnv;
  overlayId: string;
  shopId: string;
  lang: string;
  record: OverlayRecord | null;
  code: Record<Variant, string>;
  activeVariant: Variant;
  showplace: Showplace;
  /** preview as an already subscribed customer (`newsletter_user_subscribed=1` → `html_customer`) */
  customer: boolean;
}

export const STORAGE_KEY = 'popupPreview';
const DEFAULT_CORNER_PAUSE = 180;

export function emptyState(q: Partial<PreviewState> = {}): PreviewState {
  return {
    env: 'dev',
    overlayId: '',
    shopId: '1',
    lang: 'german',
    record: null,
    code: { html: '', html_customer: '', html_corner: '', html_corner_customer: '' },
    activeVariant: 'html',
    showplace: 'center',
    customer: false,
    ...q,
  };
}

export function fromRecord(s: PreviewState, r: OverlayRecord, lang: string): PreviewState {
  const useLang = r.html[lang] ? lang : (Object.keys(r.html)[0] ?? lang);
  return {
    ...s,
    overlayId: r.id,
    shopId: r.shopId || s.shopId,
    lang: useLang,
    record: r,
    code: r.html[useLang] ? { ...r.html[useLang] } : s.code,
    showplace: r.showplace,
  };
}

/** Payload for the frames; shop phrases `[[key]]` are replaced like Prolo's server does (unknown keys stay). */
export function toPayload(s: PreviewState, phrases: Phrases = {}): PreviewPayload {
  const fill = (code: string) => replacePlaceholders(code, phrases);
  return {
    type: s.record?.type ?? 'subscription',
    showplace: s.showplace,
    main: fill(s.code.html),
    customer: fill(s.code.html_customer),
    // the bundles know only `…_corner`; Prolo's server picks the customer corner code for subscribed customers
    corner: fill(s.customer ? s.code.html_corner_customer : s.code.html_corner),
    cornerDelaySeconds: s.record?.cornerPauseSeconds ?? DEFAULT_CORNER_PAUSE,
  };
}

export type StartPlan = { kind: 'load' | 'restore'; state: PreviewState };

/**
 * Opened from Prolo (hash names an overlay): always load fresh from Prolo — the overlay may have been saved
 * since the last preview. Bare `#popup-preview`: restore the last local session (merged with the defaults, so an
 * older stored shape cannot break the editor).
 */
export function startPlan(q: PreviewQuery | null, stored: PreviewState | null): StartPlan {
  if (q) return { kind: 'load', state: emptyState({ env: q.env, overlayId: q.id, shopId: q.shopId, lang: q.lang }) };
  if (!stored) return { kind: 'restore', state: emptyState() };
  const base = emptyState();
  return { kind: 'restore', state: { ...base, ...stored, code: { ...base.code, ...(stored.code ?? {}) } } };
}
