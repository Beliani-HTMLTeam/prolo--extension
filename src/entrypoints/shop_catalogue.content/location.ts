/** Which page is open, for the early requests and the page itself. */

export const MATCHES = [
  '*://*.prologistics.info/react/settings_page/shop_catalogue/*',
  '*://*.prologistics.info/react/settings_page/shop_catalogue',
];

export const isCataloguePage = () => /^\/react\/settings_page\/shop_catalogue\/?$/.test(window.location.pathname);

const CLASSIC_KEY = 'proloShopCatalogue.classic';

export function readClassic(): boolean {
  try {
    return localStorage.getItem(CLASSIC_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveClassic(classic: boolean) {
  try {
    if (classic) localStorage.setItem(CLASSIC_KEY, '1');
    else localStorage.removeItem(CLASSIC_KEY);
  } catch {
    // storage blocked: the page cannot be switched
  }
}
