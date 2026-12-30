import { isCataloguePage, MATCHES, readClassic } from './shop_catalogue.content/location';
import { startPreload } from './shop_catalogue.content/preload';

/**
 * Asks for the data of the shop catalogue while the native page still loads its scripts. Apart from the page
 * (`shop_catalogue.content`), whose libraries need the <head>, which does not exist yet at `document_start`.
 */
export default defineContentScript({
  matches: MATCHES,
  runAt: 'document_start',
  main() {
    if (isCataloguePage() && !readClassic()) startPreload();
  },
});
