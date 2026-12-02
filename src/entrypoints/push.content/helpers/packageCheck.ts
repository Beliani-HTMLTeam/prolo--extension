export const EXPECTED_PUSH_DOMAINS = [
  'beliani.ch',
  'beliani.co.uk',
  'beliani.de',
  'beliani.at',
  'beliani.es',
  'beliani.pl',
  'beliani.nl',
  'beliani.it',
  'beliani.pt',
  'beliani.hu',
  'beliani.dk',
  'beliani.cz',
  'beliani.fi',
  'beliani.no',
  'beliani.sk',
  'beliani.se',
  'beliani.fr',
  'beliani.be',
  'beliani.ro',
  'beliani.si',
  'beliani.hr',
] as const;

export type NotificationLogRow = {
  Date: string;
  User: string;
  Shop: string;
  Template: string;
  Status: 'Active' | 'Inactive';
};

export type PackageSummary = {
  total: number;
  missing: string[];
  duplicates: string[];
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

/** Counts per shop, missing and double packages for the given rows. */
export const summarizePackages = (rows: NotificationLogRow[]): PackageSummary => {
  const shopCounts: Record<string, number> = {};
  rows.forEach(row => {
    const shop = row.Shop.toLowerCase();
    shopCounts[shop] = (shopCounts[shop] || 0) + 1;
  });

  const missing: string[] = [];
  const duplicates: string[] = [];
  for (const domain of EXPECTED_PUSH_DOMAINS) {
    const count = shopCounts[domain] || 0;
    if (count === 0) missing.push(domain);
    if (count >= 2) duplicates.push(domain);
  }

  return { total: rows.length, missing, duplicates, shopCounts };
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
