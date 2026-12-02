import { useCallback, useEffect, useRef, useState } from 'react';
import { FRAME_ROLES, frameHash, type FrameRole, isFromFrame, type ToFrameBody } from '@/popup-preview/protocol';
import type { PreviewPayload } from '@/popup-preview/rewrite';

export type FrameStatus = 'idle' | 'loading' | 'ready' | 'shown' | 'error';

interface Options {
  getPayload: () => PreviewPayload;
  getCustomer: () => boolean;
  onError: (role: FrameRole, message: string) => void;
}

const READY_TIMEOUT_MS = 20000;

/**
 * Loads the mobile frame, then the desktop frame: the server picks mobile / desktop from the `off_mobile`
 * cookie, which both frames share, so it must be 0 while the mobile document loads and 1 for the desktop one.
 */
export function useShopFrames({ getPayload, getCustomer, onError }: Options) {
  const frames = useRef<Record<FrameRole, HTMLIFrameElement | null>>({ mobile: null, desktop: null });
  const waiters = useRef<Partial<Record<FrameRole, () => void>>>({});
  const [status, setStatus] = useState<Record<FrameRole, FrameStatus>>({ mobile: 'idle', desktop: 'idle' });
  const setOne = (role: FrameRole, s: FrameStatus) => setStatus(prev => ({ ...prev, [role]: s }));

  const send = useCallback((role: FrameRole, msg: ToFrameBody) => {
    frames.current[role]?.contentWindow?.postMessage({ src: 'pp', ...msg }, location.origin);
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin || !isFromFrame(event.data)) return;
      const { role } = event.data;
      if (event.source !== frames.current[role]?.contentWindow) return;
      if (event.data.kind === 'ready') {
        setOne(role, 'ready');
        send(role, { kind: 'payload', payload: getPayload(), customer: getCustomer() });
        waiters.current[role]?.();
      } else if (event.data.kind === 'shown') {
        setOne(role, 'shown');
      } else if (event.data.kind === 'error') {
        setOne(role, 'error');
        onError(role, event.data.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [getPayload, getCustomer, onError, send]);

  /** Bumped by every fire(); an older fire() still waiting for a frame stops without touching anything. */
  const generation = useRef(0);
  const pending = useRef<Partial<Record<FrameRole, ReturnType<typeof setTimeout>>>>({});

  /** Loads one frame; resolves on its `ready`, on timeout, or when a newer fire() takes over. */
  const loadOne = (role: FrameRole, url: string, gen: number) =>
    new Promise<boolean>(resolve => {
      const frame = frames.current[role];
      if (!frame) return resolve(false);
      clearTimeout(pending.current[role]);
      waiters.current[role]?.();
      pending.current[role] = setTimeout(() => {
        if (gen !== generation.current) return resolve(false);
        delete waiters.current[role];
        setOne(role, 'error');
        onError(role, 'the shop page did not start within 20 s');
        resolve(false);
      }, READY_TIMEOUT_MS);
      waiters.current[role] = () => {
        clearTimeout(pending.current[role]);
        delete waiters.current[role];
        resolve(gen === generation.current);
      };
      setOne(role, 'loading');
      const src = `${url}${frameHash(role)}`;
      // replace() always loads the shop page, also after the user navigated inside the frame; a hash-only
      // change of the same URL would not reload the document, hence the explicit reload in that case
      const win = frame.contentWindow;
      if (win && frame.getAttribute('src')) {
        if (win.location.href === new URL(src, location.href).href) win.location.reload();
        else win.location.replace(src);
      } else {
        frame.src = src;
      }
    });

  /** (Re)load both frames with `url` (a shop page on the editor's origin), mobile first (off_mobile=0 then 1). */
  const fire = useCallback(async (url: string) => {
    const gen = ++generation.current;
    for (const role of FRAME_ROLES) {
      if (gen !== generation.current) return;
      document.cookie = `off_mobile=${role === 'mobile' ? '0' : '1'}; path=/`;
      await loadOne(role, url, gen);
    }
  }, []);

  const broadcast = useCallback((msg: ToFrameBody) => FRAME_ROLES.forEach(role => send(role, msg)), [send]);

  const ref = (role: FrameRole) => (el: HTMLIFrameElement | null) => {
    frames.current[role] = el;
  };

  return { ref, status, fire, broadcast };
}
