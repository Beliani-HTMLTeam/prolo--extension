import { isTemplatesPage, MATCHES, readClassic } from './newsletter_templates.content/location';
import { startPreload } from './newsletter_templates.content/preload';

/**
 * Asks for the newsletters while the native page still loads its scripts. Apart from the page
 * (`newsletter_templates.content`), whose libraries need the <head>, which does not exist yet at `document_start`.
 */
export default defineContentScript({
  matches: MATCHES,
  runAt: 'document_start',
  main() {
    if (isTemplatesPage() && !readClassic()) startPreload();
  },
});
