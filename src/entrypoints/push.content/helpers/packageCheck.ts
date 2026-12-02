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
  Shop: string;
  Template: string;
  Status: 'Active' | 'Inactive';
};

export type PackageCheckResult = {
  date: string;
  total: number;
  /** All rows currently loaded in the notification log (any date) */
  loaded: number;
  /** Today's rows with template and active/inactive status */
  rows: NotificationLogRow[];
  missing: string[];
  duplicates: string[];
  shopCounts: Record<string, number>;
};

/** YYYY-MM-DD for today in Warsaw time (the push log dates are Polish time, whatever the browser's time zone). */
export const todayWarsaw = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

const NOTIFICATION_LOG_ROWS = '#notification-log table tbody tr, .tablesorter.notification-log tbody tr';

const readCell = (row: Element, field: string): string =>
  row.querySelector(`.notification-log-${field}`)?.textContent?.trim() || '';

/** Counts today's push packages per shop in the notification log table on push_notifications.php. */
export const checkTodayPackages = (root: ParentNode = document, date: string = todayWarsaw()): PackageCheckResult => {
  // both selectors can match the same table - dedupe the rows
  const allRows = Array.from(new Set(root.querySelectorAll<HTMLTableRowElement>(NOTIFICATION_LOG_ROWS)));
  const shopCounts: Record<string, number> = {};

  const rows: NotificationLogRow[] = allRows
    .map(row => ({
      Date: readCell(row, 'date'),
      Shop: readCell(row, 'shop'),
      Template: readCell(row, 'template'),
      Status: row.classList.contains('inactive') ? ('Inactive' as const) : ('Active' as const),
    }))
    .filter(row => row.Date.slice(0, 10) === date && row.Shop);

  rows.forEach(row => {
    const shop = row.Shop.toLowerCase();
    shopCounts[shop] = (shopCounts[shop] || 0) + 1;
  });
  const total = rows.length;

  const missing: string[] = [];
  const duplicates: string[] = [];
  for (const domain of EXPECTED_PUSH_DOMAINS) {
    const count = shopCounts[domain] || 0;
    if (count === 0) missing.push(domain);
    if (count >= 2) duplicates.push(domain);
  }

  return { date, total, loaded: allRows.length, rows, missing, duplicates, shopCounts };
};
