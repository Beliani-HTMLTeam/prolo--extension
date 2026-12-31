import type { Device, Media } from './model';

/** Sizes to check a banner at. `device` is the version (code and image) the size starts with. */
export type Size = { id: string; label: string; width: number; device: Device };

export const SIZES: readonly Size[] = [
  { id: 'phone-s', label: 'Small phone', width: 360, device: 'mobile' },
  { id: 'phone', label: 'Phone', width: 390, device: 'mobile' },
  { id: 'phone-l', label: 'Large phone', width: 430, device: 'mobile' },
  { id: 'tablet', label: 'Tablet', width: 768, device: 'desktop' },
  { id: 'tablet-l', label: 'Tablet landscape', width: 1024, device: 'desktop' },
  { id: 'laptop', label: 'Laptop', width: 1366, device: 'desktop' },
  { id: 'desktop', label: 'Desktop', width: 1536, device: 'desktop' },
  { id: 'wide', label: 'Wide screen', width: 1920, device: 'desktop' },
];

export const MIN_WIDTH = 280;
export const MAX_WIDTH = 3840;
export const clampWidth = (width: number) =>
  Number.isFinite(width) ? Math.min(Math.max(Math.round(width), MIN_WIDTH), MAX_WIDTH) : MIN_WIDTH;

export type PreviewInput = {
  code: string;
  text: string;
  textColor: string;
  backgroundDesktop: string;
  backgroundMobile: string;
  media: Media | null;
  /** Videos play only where one banner is shown. */
  play: boolean;
};

const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The server's own placeholder for the image of the banner. */
const IMAGE_TAG = /\{imageurl\b[^}]*\}/g;

/** `null` when there is nothing to show. */
export function buildPreview({ code, text, media, play, ...colors }: PreviewInput): string | null {
  if (!code.trim() && !media) return null;
  const url = media ? escapeAttribute(media.url) : '';
  let body: string;
  if (code.trim()) {
    // functions as replacement: a `$&` in a text must stay as it is
    body = code
      .replace(IMAGE_TAG, () => url)
      .replace(/\[\[banner_text\]\]/g, () => text)
      .replace(/\[\[banner_text_color\]\]/g, () => escapeAttribute(colors.textColor))
      .replace(/\[\[banner_background_desktop\]\]/g, () => escapeAttribute(colors.backgroundDesktop))
      .replace(/\[\[banner_background_mobile\]\]/g, () => escapeAttribute(colors.backgroundMobile))
      .replace(/\[\[banner_category_url\]\]/g, () => '#');
  } else if (media?.kind === 'video') {
    body = `<video src="${url}" autoplay muted loop playsinline style="display:block;width:100%"></video>`;
  } else {
    body = `<img src="${url}" alt="" style="display:block;width:100%">`;
  }
  if (!play) body = body.replace(/(<video\b[^>]*?)\s+autoplay(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '$1');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap" referrerpolicy="no-referrer">
<style>body{display:flow-root}*,*::before,*::after{box-sizing:border-box}html,body{margin:0;overflow:hidden;background:#fff;color:#000;font-family:Poppins,sans-serif}a{color:inherit}img,video{max-width:100%}</style>
</head><body>${body}</body></html>`;
}
