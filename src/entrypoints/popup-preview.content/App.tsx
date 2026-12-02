import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LoadOverlayResult } from '@/background/popupPreview';
import { findPlaceholders, VARIANTS, type Variant } from '@/popup-preview/overlay';
import type { FrameRole } from '@/popup-preview/protocol';
import type { LoadPhrasesResult } from '@/background/popupPreview';
import { type Phrases, replacePlaceholders } from '@/popup-preview/phrases';
import { PREVIEW_COOKIES, readCookies, restoreCookieStrings } from '@/popup-preview/cookies';
import { emptyState, fromRecord, type PreviewState, STORAGE_KEY, startPlan, toPayload } from '@/popup-preview/state';
import { framePath, parsePreviewHash, PREVIEW_HASH, previewUrl, shopBaseUrl } from '@/popup-preview/urls';
import { Editor } from './components/Editor';
import { Placeholders } from './components/Placeholders';
import { Settings } from './components/Settings';
import { FRAME_SIZE, ShopFrame } from './components/ShopFrame';
import { useShopFrames } from './useShopFrames';
import styles from './App.module.scss';

const DEBOUNCE_MS = 300;
const GAP = 16;

export default function App() {
  const [state, setState] = useState<PreviewState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const stateRef = useRef<PreviewState | null>(null);
  stateRef.current = state;

  // shop phrases [[key]] of the overlay language, replaced like Prolo's server does
  const [phrases, setPhrases] = useState<Phrases>({});
  const [phrasesNote, setPhrasesNote] = useState('');
  const phrasesRef = useRef<Phrases>({});
  phrasesRef.current = phrases;

  const getPayload = useCallback(() => toPayload(stateRef.current ?? emptyState(), phrasesRef.current), []);
  const getCustomer = useCallback(() => Boolean(stateRef.current?.customer), []);
  const onFrameError = useCallback((role: FrameRole, message: string) => setError(`${role}: ${message}`), []);
  const frames = useShopFrames({ getPayload, getCustomer, onError: onFrameError });
  const { fire, broadcast } = frames;

  // Fire after React has rendered the frames (their refs are null before the first render with a state)
  const [fireRequest, setFireRequest] = useState(0);
  const requestFire = useCallback(() => setFireRequest(n => n + 1), []);
  useEffect(() => {
    if (fireRequest && stateRef.current) void fire(frameUrl(stateRef.current));
  }, [fireRequest, fire]);

  const load = useCallback(
    async (s: PreviewState) => {
      const target = new URL(shopBaseUrl(s.env, s.shopId));
      if (target.origin !== location.origin) {
        // the frames must be same-origin with the editor: reopen the editor on that shop
        location.assign(previewUrl(target.href, { env: s.env, id: s.overlayId, shopId: s.shopId, lang: s.lang }));
        return;
      }
      setLoading(true);
      setError('');
      try {
        const result: LoadOverlayResult = await browser.runtime.sendMessage({
          action: 'popupPreview:loadOverlay',
          env: s.env,
          id: s.overlayId,
          shopId: s.shopId,
          lang: s.lang,
        });
        if (!result?.ok) {
          setError(result?.error ?? 'no answer from the extension');
          return;
        }
        const next = fromRecord(s, result.record, s.lang);
        setState(next);
        stateRef.current = next;
        await saveState(next);
        requestFire();
      } finally {
        setLoading(false);
      }
    },
    [requestFire],
  );

  // the preview changes shop cookies on the real shop origin: put the user's values back when the editor closes
  useEffect(() => {
    const snapshot = readCookies(document.cookie, PREVIEW_COOKIES);
    const restore = () => restoreCookieStrings(snapshot).forEach(c => (document.cookie = c));
    window.addEventListener('pagehide', restore);
    return () => {
      window.removeEventListener('pagehide', restore);
      restore();
    };
  }, []);

  // a new preview link pasted into this tab changes only the hash (no page load): start over with it
  useEffect(() => {
    const onHash = () => {
      if (parsePreviewHash(location.hash)) location.reload();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // start: Prolo button (hash names an overlay) → always fresh from Prolo; bare #popup-preview → last session
  useEffect(() => {
    void (async () => {
      const plan = startPlan(parsePreviewHash(location.hash), await readState());
      setState(plan.state);
      stateRef.current = plan.state;
      if (plan.kind === 'load') {
        // a later F5 must keep the user's edits: drop the overlay from the address, so it restores the session
        history.replaceState(null, '', `${location.pathname}${PREVIEW_HASH}`);
        await load(plan.state);
      } else if (Object.values(plan.state.code).some(Boolean)) requestFire();
    })();
  }, []);

  // live update of the shown popup + autosave
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastEdited = useRef<Variant | null>(null);
  useEffect(() => {
    if (!state) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void saveState(state);
      const shown: Variant = state.customer ? 'html_customer' : 'html';
      // keep the frames' payload current, so a popup the bundle renders later still gets the latest code
      broadcast({ kind: 'payload', payload: toPayload(state, phrases), customer: state.customer });
      if (lastEdited.current === shown) {
        broadcast({ kind: 'update', html: replacePlaceholders(state.code[shown], phrases) });
      }
      lastEdited.current = null;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [state, phrases, broadcast]);

  // phrases follow Prolo env + language; a popup already on screen gets them at once
  const env = state?.env;
  const lang = state?.lang;
  useEffect(() => {
    if (!env || !lang) return;
    let cancelled = false;
    void (async () => {
      const result: LoadPhrasesResult | undefined = await browser.runtime.sendMessage({
        action: 'popupPreview:loadPhrases',
        env,
        lang,
      });
      if (cancelled) return;
      if (!result?.ok) {
        setPhrasesNote(result?.error ?? 'shop phrases could not be loaded');
        return;
      }
      setPhrasesNote('');
      setPhrases(result.phrases);
      phrasesRef.current = result.phrases;
      const s = stateRef.current;
      if (s) {
        const shown: Variant = s.customer ? 'html_customer' : 'html';
        broadcast({ kind: 'payload', payload: toPayload(s, result.phrases), customer: s.customer });
        broadcast({ kind: 'update', html: replacePlaceholders(s.code[shown], result.phrases) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [env, lang, broadcast]);

  const patch = (p: Partial<PreviewState>) => setState(s => (s ? { ...s, ...p } : s));
  const onCode = (v: Variant, value: string) => {
    lastEdited.current = v;
    setState(s => (s ? { ...s, code: { ...s.code, [v]: value } } : s));
  };

  // frame scale: mobile fits the height, desktop the rest of the width
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 1000, height: 700 });
  useEffect(() => {
    if (!area.current) return;
    const ro = new ResizeObserver(([entry]) =>
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height - 28 }),
    );
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [state === null]);
  const mobileScale = Math.min(1, box.height / FRAME_SIZE.mobile.height);
  const desktopScale = Math.max(
    0.2,
    Math.min(
      1,
      (box.width - FRAME_SIZE.mobile.width * mobileScale - GAP) / FRAME_SIZE.desktop.width,
      box.height / FRAME_SIZE.desktop.height,
    ),
  );

  const placeholders = useMemo(
    () => (state ? findPlaceholders(VARIANTS.map(v => state.code[v]).join('\n')) : []),
    [state?.code],
  );

  if (!state) return <div className={styles.app}>Loading…</div>;

  const shownVariant: Variant = state.customer ? 'html_customer' : 'html';
  const needsFire = state.activeVariant !== shownVariant;

  return (
    <div className={styles.app}>
      <Settings
        state={state}
        loading={loading}
        onChange={p => {
          // another language needs its code from Prolo (only the loaded language is in the record)
          if (p.lang && p.lang !== state.lang && state.record && state.overlayId) void load({ ...state, ...p });
          else patch(p);
        }}
        onLoad={() => void load(state)}
        onFire={requestFire}
        onFireCorner={() => broadcast({ kind: 'fireCorner' })}
      />
      {error && (
        <div className={styles.error} role="alert">
          {error}
          <button type="button" onClick={() => setError('')} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      <div className={styles.main}>
        <div className={styles.left}>
          <Editor
            code={state.code}
            active={state.activeVariant}
            onSelect={v => patch({ activeVariant: v })}
            onChange={onCode}
          />
          {needsFire && (
            <div className={styles.hint}>
              The frames show the {state.customer ? 'Customers' : 'Not registered'} code. Changes here appear after
              Fire.
            </div>
          )}
          <Placeholders tokens={placeholders} phrases={phrases} note={phrasesNote} />
        </div>
        <div className={styles.frames} ref={area}>
          <ShopFrame
            role="mobile"
            scale={mobileScale}
            status={frames.status.mobile}
            frameRef={frames.ref('mobile')}
            note={
              state.record?.type === 'general'
                ? 'not shown — the mobile shop shows only subscription overlays'
                : undefined
            }
          />
          <ShopFrame
            role="desktop"
            scale={desktopScale}
            status={frames.status.desktop}
            frameRef={frames.ref('desktop')}
          />
        </div>
      </div>
    </div>
  );
}

/** Frames load the shop page of the overlay language on the editor's own origin. */
function frameUrl(s: PreviewState): string {
  return `${location.origin}/${framePath(s.env, s.lang)}`;
}

async function readState(): Promise<PreviewState | null> {
  try {
    const stored = await browser.storage.local.get(STORAGE_KEY);
    return (stored?.[STORAGE_KEY] as PreviewState | undefined) ?? null;
  } catch {
    return null;
  }
}

async function saveState(s: PreviewState): Promise<void> {
  try {
    await browser.storage.local.set({ [STORAGE_KEY]: s });
  } catch {
    /* storage full or unavailable: the editor still works */
  }
}
