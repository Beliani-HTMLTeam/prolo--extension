import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LoadOverlayResult } from '@/background/popupPreview';
import { findPlaceholders, VARIANTS, type Variant } from '@/popup-preview/overlay';
import type { FrameRole } from '@/popup-preview/protocol';
import { emptyState, fromRecord, type PreviewState, STORAGE_KEY, toPayload } from '@/popup-preview/state';
import { langPath, parsePreviewHash, previewUrl, shopBaseUrl } from '@/popup-preview/urls';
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

  const getPayload = useCallback(() => toPayload(stateRef.current ?? emptyState()), []);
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

  // start: overlay from the URL hash (Prolo button) or the last session
  useEffect(() => {
    void (async () => {
      const q = parsePreviewHash(location.hash);
      const stored = await readState();
      if (q) {
        const same =
          stored?.record &&
          stored.env === q.env &&
          stored.overlayId === q.id &&
          stored.shopId === q.shopId &&
          stored.lang === q.lang;
        if (same) {
          setState(stored);
          stateRef.current = stored;
          requestFire();
        } else {
          const fresh = emptyState({ env: q.env, overlayId: q.id, shopId: q.shopId, lang: q.lang });
          setState(fresh);
          await load(fresh);
        }
      } else {
        const s = stored ?? emptyState();
        setState(s);
        stateRef.current = s;
        if (Object.values(s.code).some(Boolean)) requestFire();
      }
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
      if (lastEdited.current === shown) broadcast({ kind: 'update', html: state.code[shown] });
      lastEdited.current = null;
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer.current);
  }, [state, broadcast]);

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
        onChange={patch}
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
          <Placeholders tokens={placeholders} />
        </div>
        <div className={styles.frames} ref={area}>
          <ShopFrame role="mobile" scale={mobileScale} status={frames.status.mobile} frameRef={frames.ref('mobile')} />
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
  return `${location.origin}/${langPath(s.lang)}`;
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
