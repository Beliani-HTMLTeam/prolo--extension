/** The rebuilt pages, for the script that makes them dark from the start. No libraries here. */

type Address = Pick<Location, 'pathname' | 'search' | 'hash'>;

type RebuiltPage = {
  path: RegExp;
  /** Only addresses with a number here are rebuilt, the others are native (a list, a new entry). */
  idParam?: string;
  /** Set to '1' while the user has chosen the classic page. */
  classicKey?: string;
  rootId: string;
};

const PAGES: readonly RebuiltPage[] = [
  { path: /^\/start\.php$/, rootId: 'prolo-start-page-root' },
  { path: /^\/react\/logs\/issue_logs\/?$/, classicKey: 'proloIssueList.classic', rootId: 'prolo-issue-list-root' },
  {
    path: /^\/react\/settings_page\/shop_catalogue\/?$/,
    classicKey: 'proloShopCatalogue.classic',
    rootId: 'prolo-catalogue-root',
  },
  {
    path: /^\/react\/settings_page\/newsletter_templates\/?$/,
    classicKey: 'proloNewsletterTemplates.classic',
    rootId: 'prolo-templates-root',
  },
  {
    path: /^\/react\/settings_page\/employees\/?$/,
    classicKey: 'proloEmployees.classic',
    rootId: 'prolo-employees-root',
  },
  { path: /^\/shop_cat\.php$/, idParam: 'cat_id', classicKey: 'proloShopCat.classic', rootId: 'prolo-shop-cat-root' },
  {
    path: /^\/shop_content\.php$/,
    idParam: 'id',
    classicKey: 'proloShopContent.classic',
    rootId: 'prolo-shop-content-root',
  },
  {
    path: /^\/shop_banner\.php$/,
    idParam: 'id',
    classicKey: 'proloShopBanner.classic',
    rootId: 'prolo-shop-banner-root',
  },
  { path: /^\/news_email\.php$/, idParam: 'id', classicKey: 'proloNewsEmail.classic', rootId: 'prolo-news-email-root' },
  { path: /^\/purge\.php$/, classicKey: 'proloPurge.classic', rootId: 'prolo-purge-root' },
  { path: /^\/timestamp_filter\.php$/, classicKey: 'proloTimestamps.classic', rootId: 'prolo-timestamps-root' },
  { path: /^\/emp_vacation_sickness\.php$/, classicKey: 'proloVacation.classic', rootId: 'prolo-vacation-root' },
];

/** The light page a category opens in first, see shop_cat.content/page/location.ts. */
const SHELL = { path: '/react/settings_page/shop_catalogue_settings/', hash: '#shop_cat?' };

/** The rebuilt page an address leads to, null for native pages. */
export function findRebuiltPage({ pathname, search, hash }: Address): RebuiltPage | null {
  if (pathname === SHELL.path && hash.startsWith(SHELL.hash)) {
    return findRebuiltPage({ pathname: '/shop_cat.php', search: `?${hash.slice(SHELL.hash.length)}`, hash: '' });
  }
  const page = PAGES.find(({ path }) => path.test(pathname));
  if (!page) return null;
  if (page.idParam && !/^\d+$/.test(new URLSearchParams(search).get(page.idParam) ?? '')) return null;
  return page;
}
