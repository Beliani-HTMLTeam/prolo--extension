import { BASE_SLUG_CONFIG, SLUG_ORDER } from './slugMapper';

/**
 * Expected packages per shop domain: one per push slug. Bilingual shops get two
 * (beliani.ch = CHDE + CHFR, beliani.be = BENL + BEFR), so two packages there are not a double.
 */
export const EXPECTED_PACKAGES: Readonly<Record<string, number>> = SLUG_ORDER.reduce<Record<string, number>>(
  (acc, slug) => {
    const domain = `beliani.${BASE_SLUG_CONFIG[slug].domain}`;
    acc[domain] = (acc[domain] || 0) + 1;
    return acc;
  },
  {},
);

export const EXPECTED_PACKAGE_TOTAL = Object.values(EXPECTED_PACKAGES).reduce((sum, n) => sum + n, 0);

export type NotificationLogRow = {
  Date: string;
  User: string;
  Shop: string;
  Template: string;
  Status: 'Active' | 'Inactive';
};

export type PackageSummary = {
  total: number;
  /** Display labels, e.g. "beliani.de" or "beliani.ch (1/2)" for a bilingual shop with one package. */
  missing: string[];
  /** Display labels, e.g. "beliani.de (2)" or "beliani.ch (template 123 ×2)". */
  duplicates: string[];
  /** Plain domains with a double package (for highlighting). */
  doubleDomains: string[];
  shopCounts: Record<string, number>;
};

export type PackageCheckResult = PackageSummary & {
  date: string;
  /** All rows currently loaded in the notification log (any date) */
  loaded: number;
  /** Today's rows (all users) */
  rows: NotificationLogRow[];
  /** Users who sent packages today, sorted */
  users: string[];
};

/**
 * Counts per shop, missing and double packages for the given rows.
 * Missing = fewer packages than expected, double = more than expected, or the same template
 * sent twice to one shop (e.g. CHDE twice instead of CHDE + CHFR - the count alone looks fine).
 */
export const summarizePackages = (rows: NotificationLogRow[]): PackageSummary => {
  const shopCounts: Record<string, number> = {};
  const templateCounts: Record<string, Record<string, number>> = {};
  rows.forEach(row => {
    const shop = row.Shop.toLowerCase();
    shopCounts[shop] = (shopCounts[shop] || 0) + 1;
    const template = row.Template.trim();
    if (template) {
      const perShop = (templateCounts[shop] ??= {});
      perShop[template] = (perShop[template] || 0) + 1;
    }
  });

  const missing: string[] = [];
  const duplicates: string[] = [];
  const doubleDomains: string[] = [];
  for (const [domain, expected] of Object.entries(EXPECTED_PACKAGES)) {
    const count = shopCounts[domain] || 0;
    const ratio = expected > 1 ? ` (${count}/${expected})` : '';

    if (count < expected) missing.push(count > 0 ? `${domain}${ratio}` : domain);

    if (count > expected) {
      duplicates.push(expected > 1 ? `${domain}${ratio}` : `${domain} (${count})`);
      doubleDomains.push(domain);
      continue;
    }

    const repeated = Object.entries(templateCounts[domain] ?? {}).filter(([, n]) => n > 1);
    if (repeated.length) {
      duplicates.push(`${domain} (${repeated.map(([template, n]) => `template ${template} ×${n}`).join(', ')})`);
      doubleDomains.push(domain);
    }
  }

  return { total: rows.length, missing, duplicates, doubleDomains, shopCounts };
};

/** YYYY-MM-DD for today in Warsaw time (the push log dates are Polish time, whatever the browser's time zone). */
export const todayWarsaw = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

const NOTIFICATION_LOG_ROWS = '#notification-log table tbody tr, .tablesorter.notification-log tbody tr';

const readCell = (row: Element, field: string): string =>
  row.querySelector(`.notification-log-${field}`)?.textContent?.trim() || '';

// The User cell has no class: find its column from the header row ("#, Date, User, Status, Shop, ...")
const DEFAULT_USER_COLUMN = 2;
const findUserColumn = (rows: HTMLTableRowElement[]): number => {
  for (const row of rows) {
    const cells = Array.from(row.children);
    const index = cells.findIndex(cell => cell.textContent?.trim().toLowerCase() === 'user');
    if (index !== -1) return index;
  }
  return DEFAULT_USER_COLUMN;
};

/** Counts today's push packages per shop in the notification log table on push_notifications.php. */
export const checkTodayPackages = (root: ParentNode = document, date: string = todayWarsaw()): PackageCheckResult => {
  // both selectors can match the same table - dedupe the rows
  const allRows = Array.from(new Set(root.querySelectorAll<HTMLTableRowElement>(NOTIFICATION_LOG_ROWS)));
  const headerRows = Array.from(root.querySelectorAll<HTMLTableRowElement>('.notification-log thead tr'));
  const userColumn = findUserColumn([...headerRows, ...allRows.slice(0, 5)]);

  const rows: NotificationLogRow[] = allRows
    .map(row => ({
      Date: readCell(row, 'date'),
      User: row.children[userColumn]?.textContent?.trim() || '',
      Shop: readCell(row, 'shop'),
      Template: readCell(row, 'template'),
      Status: row.classList.contains('inactive') ? ('Inactive' as const) : ('Active' as const),
    }))
    .filter(row => row.Date.slice(0, 10) === date && row.Shop);

  const users = Array.from(new Set(rows.map(row => row.User).filter(Boolean))).sort((a, b) => a.localeCompare(b));

  return { date, loaded: allRows.length, rows, users, ...summarizePackages(rows) };
};
