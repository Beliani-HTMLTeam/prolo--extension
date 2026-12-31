/** Shared with the script at `document_start`: no libraries here. */

export const MATCHES = [
  'https://prolodev.prologistics.info/shop_banner.php*',
  'https://www.prologistics.info/shop_banner.php*',
];

const CLASSIC_KEY = 'proloShopBanner.classic';
export const ROOT_ID = 'prolo-shop-banner-root';
/** Hides the native page until the new one is there. */
export const LOADING_CLASS = 'prolo-shop-banner-loading';

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    if (on) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    // storage blocked: the choice is lost with the next page
  }
}

export const readClassic = () => readFlag(CLASSIC_KEY);
export const setClassic = (classic: boolean) => writeFlag(CLASSIC_KEY, classic);
