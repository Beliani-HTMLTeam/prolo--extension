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

  const loadOne = (role: FrameRole, url: string) =>
    new Promise<void>(resolve => {
      const frame = frames.current[role];
      if (!frame) return resolve();
      const timer = setTimeout(() => {
        setOne(role, 'error');
        onError(role, 'the shop page did not start within 20 s');
        resolve();
      }, READY_TIMEOUT_MS);
      waiters.current[role] = () => {
        clearTimeout(timer);
        delete waiters.current[role];
        resolve();
      };
      setOne(role, 'loading');
      const src = `${url}${frameHash(role)}`;
      // same URL with only a hash would not reload the document
      if (frame.src === src && frame.contentWindow) frame.contentWindow.location.reload();
      else frame.src = src;
    });

  /** (Re)load both frames with `url` (a shop page on the editor's origin). */
  const fire = useCallback(async (url: string) => {
    for (const role of FRAME_ROLES) {
      document.cookie = `off_mobile=${role === 'mobile' ? '0' : '1'}; path=/`;
      await loadOne(role, url);
    }
  }, []);

  const broadcast = useCallback(
    (msg: ToFrameBody) => FRAME_ROLES.forEach(role => send(role, msg)),
    [send],
  );

  const ref = (role: FrameRole) => (el: HTMLIFrameElement | null) => {
    frames.current[role] = el;
  };

  return { ref, status, fire, broadcast };
}
