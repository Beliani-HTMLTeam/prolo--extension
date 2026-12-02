import { LINK_PREVIEW_DOMAINS } from '@/config/linkPreview';

/** Every Beliani shop (prod `www.beliani.<tld>`, dev `www.dev.beliani.net`) — already required host permissions. */
export const BELIANI_MATCHES = LINK_PREVIEW_DOMAINS.filter(d => d.startsWith('beliani.')).map(d => `*://*.${d}/*`);
