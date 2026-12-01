/**
 * The preview runs on the real shop origin and changes first-party cookies the shop also uses (off_mobile,
 * shop_show_overlay, newsletter_user_subscribed). The editor snapshots them at start and restores them when it
 * closes, so normal browsing of that shop afterwards is unchanged.
 */
export const PREVIEW_COOKIES = ['off_mobile', 'shop_show_overlay', 'newsletter_user_subscribed'];

export type CookieSnapshot = Record<string, string | null>;

export function readCookies(cookieString: string, names: string[]): CookieSnapshot {
  const all = new Map(
    cookieString
      .split(';')
      .map(part => part.trim())
      .filter(Boolean)
      .map(part => {
        const eq = part.indexOf('=');
        return [eq < 0 ? part : part.slice(0, eq), eq < 0 ? '' : part.slice(eq + 1)] as const;
      }),
  );
  return Object.fromEntries(names.map(name => [name, all.get(name) ?? null]));
}

/** `document.cookie` assignments that bring the snapshot back (values are kept raw, as the shop wrote them). */
export function restoreCookieStrings(snapshot: CookieSnapshot): string[] {
  return Object.entries(snapshot).map(([name, value]) =>
    value === null ? `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/` : `${name}=${value}; path=/`,
  );
}
