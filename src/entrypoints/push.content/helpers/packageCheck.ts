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

export type PackageCheckResult = {
  date: string;
  total: number;
  missing: string[];
  duplicates: string[];
  shopCounts: Record<string, number>;
};

/** YYYY-MM-DD in local time (toISOString would give yesterday's date shortly after midnight). */
export const todayLocal = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Counts today's push packages per shop in the notification log table on push_notifications.php. */
export const checkTodayPackages = (root: ParentNode = document, date: string = todayLocal()): PackageCheckResult => {
  const rows = root.querySelectorAll<HTMLTableRowElement>('.tablesorter.notification-log tr');
  const shopCounts: Record<string, number> = {};
  let total = 0;

  rows.forEach(tr => {
    if (!(tr.textContent ?? '').includes(date)) return;
    const shopCell = tr.querySelector<HTMLElement>('td.notification-log-shop');
    if (!shopCell) return;
    const shop = (shopCell.textContent ?? '').trim().toLowerCase();
    shopCounts[shop] = (shopCounts[shop] || 0) + 1;
    total++;
  });

  const missing: string[] = [];
  const duplicates: string[] = [];
  for (const domain of EXPECTED_PUSH_DOMAINS) {
    const count = shopCounts[domain] || 0;
    if (count === 0) missing.push(domain);
    if (count >= 2) duplicates.push(domain);
  }

  return { date, total, missing, duplicates, shopCounts };
};
