import { findRebuiltPage } from '@/page-theme/pages';
import { applyDark, readDark } from '@/page-theme/theme';
import '@/page-theme/dark.scss';

/** The new pages are there at the latest when the document has loaded; then a page without one is a native one. */
const CHECK_AFTER_MS = 1000;

/**
 * Makes the rebuilt pages dark from the start, or they would flash white. The pages themselves turn it on as well
 * (`ThemeButton`); this script has the colours for all of them.
 */
export default defineContentScript({
  matches: [
    '*://*.prologistics.info/start.php*',
    '*://*.prologistics.info/react/logs/issue_logs*',
    '*://*.prologistics.info/react/settings_page/shop_catalogue*',
    '*://*.prologistics.info/react/settings_page/newsletter_templates*',
    '*://*.prologistics.info/react/settings_page/employees*',
    '*://*.prologistics.info/shop_cat.php*',
    '*://*.prologistics.info/shop_content.php*',
    '*://*.prologistics.info/shop_banner.php*',
    '*://*.prologistics.info/news_email.php*',
    '*://*.prologistics.info/purge.php*',
    '*://*.prologistics.info/timestamp_filter.php*',
    '*://*.prologistics.info/emp_vacation_sickness.php*',
  ],
  runAt: 'document_start',
  main() {
    const page = findRebuiltPage(window.location);
    if (!page || !readDark() || (page.classicKey && isSet(page.classicKey))) return;

    applyDark(true);
    const removeWithout = (selector: string) => {
      if (!document.querySelector(selector)) applyDark(false);
    };
    // no menu: the login form
    document.addEventListener('DOMContentLoaded', () => removeWithout('td.rightSideBlock'), { once: true });
    window.addEventListener('load', () => setTimeout(removeWithout, CHECK_AFTER_MS, `#${page.rootId}`), { once: true });
  },
});

function isSet(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
