import {
  isShopCatPage,
  MATCHES,
  readCategoryId,
  readClassic,
  readShellAddress,
  setShell,
  toNativeAddress,
} from './shop_cat.content/page/location';
import { startPreload } from './shop_cat.content/page/preload';

/**
 * Asks for the texts of the category while the document still loads. Apart from the page (`shop_cat.content`), whose
 * libraries need the <head>, which does not exist yet at `document_start`.
 */
export default defineContentScript({
  matches: MATCHES,
  runAt: 'document_start',
  async main() {
    const address = readShellAddress();
    if (address && readClassic()) {
      // the rule is on again after an update of the extension
      await setShell(false);
      window.location.replace(toNativeAddress(address));
      return;
    }
    // before the native scripts start: they show the page of the address, and have none for this one
    if (address) window.history.replaceState(null, '', address);
    if (isShopCatPage() && !readClassic()) startPreload(readCategoryId(), address !== null);
  },
});
