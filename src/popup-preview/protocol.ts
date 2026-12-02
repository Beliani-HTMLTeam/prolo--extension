import type { PreviewPayload } from './rewrite';

/** Messages between the editor (top page, shop origin) and the shop frames. Both sides check `src` and the origin. */
export type FrameRole = 'desktop' | 'mobile';
export const FRAME_ROLES: FrameRole[] = ['mobile', 'desktop'];

/** The mobile bundle switches to desktop (`off_mobile=1` + reload) unless `navigator.userAgent` is a phone. */
export const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

export type ToFrame =
  | { src: 'pp'; kind: 'payload'; payload: PreviewPayload; customer: boolean }
  | { src: 'pp'; kind: 'update'; html: string }
  | { src: 'pp'; kind: 'fireCorner' };

/** A ToFrame message without `src` (distributes over the union, unlike a plain Omit). */
export type ToFrameBody = ToFrame extends infer T ? (T extends unknown ? Omit<T, 'src'> : never) : never;

export type FromFrame =
  | { src: 'pp'; kind: 'ready'; role: FrameRole }
  | { src: 'pp'; kind: 'shown'; role: FrameRole }
  | { src: 'pp'; kind: 'error'; role: FrameRole; message: string };

export function isFromFrame(data: unknown): data is FromFrame {
  return (
    Boolean(data) && (data as { src?: unknown }).src === 'pp' && typeof (data as { role?: unknown }).role === 'string'
  );
}

export function isToFrame(data: unknown): data is ToFrame {
  return Boolean(data) && (data as { src?: unknown }).src === 'pp' && !('role' in (data as object));
}

export function frameHash(role: FrameRole): string {
  return `#pp-frame=${role}`;
}
