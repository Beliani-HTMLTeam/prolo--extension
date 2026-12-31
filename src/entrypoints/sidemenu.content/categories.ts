export interface MenuGroup {
  title?: string;
  links: string[];
}

export interface MenuCategory {
  id: string;
  title: string;
  groups: MenuGroup[];
}

export const FALLBACK_CATEGORY_ID = 'other';
export const EXTRA_LINKS = [{ label: 'Start page', href: '/start.php' }];
/** The old page leaves the menu and the new one takes its name, for users who may open the new one. */
export const REPLACED_LINKS = [
  { label: 'Newsletter templates', oldPath: '/news_emails.php', newPath: '/react/settings_page/newsletter_templates' },
];

export const MENU_CATEGORIES: MenuCategory[] = [
  {
    id: 'employee-tools',
    title: 'Employee tools',
    groups: [
      {
        links: ['Intranet', 'Time stamp filter', 'Vacation and Sickness', 'Employees'],
      },
    ],
  },
  {
    id: 'issues',
    title: 'Issue logs',
    groups: [
      {
        links: ['Start page', 'Issue log list', 'Issue Log Settings', 'Issue log view settings', 'Issue flow'],
      },
    ],
  },
  {
    id: 'newsletters',
    title: 'Email & newsletters',
    groups: [
      {
        links: [
          'Purge',
          'PUSH Notifications',
          'Newsletter Planning',
          'Newsletter templates',
          'Send newsletter',
          'Timer Generator',
          'Newsletter Partners',
          'Newsletter Settings',
          'Bounce Settings',
          'Email templates',
          'Email template layout',
        ],
      },
    ],
  },
  {
    id: 'shops',
    title: 'Shops & content',
    groups: [
      {
        title: 'Content',
        links: [
          'Shop content',
          'Shop banners',
          'Shop frontpage overlays',
          'Shop article discount banner',
          'Shop news',
          'Shop services',
          'Shop logos',
          'Shop logo blocks',
          'Shop icons',
          'Shop titles',
          'Shop meta tags',
          'Shop Translation',
          'Shop partner sites',
          'Shop URL redirect',
        ],
      },
      {
        title: 'Catalogue',
        links: [
          'Shop Catalogue',
          'Shop Catalogue NEW',
          'Shop Catalogue Settings',
          'Shop catalogue groups',
          'Shop catalogue mapping',
          'Shop looks',
          'Shop looks settings',
          'Shop assembly',
          'Shop sorting',
          'Shop Search Ranking',
        ],
      },
      {
        title: 'Vouchers & bonuses',
        links: [
          'Shop vouchers',
          'Unpaid vouchers',
          'Shop voucher conditions',
          'Shop voucher templates',
          'Shop contests',
          'Shop bonus records',
          'Shop Bonus Groups and Supergroups',
          'Shop bonus statistic',
        ],
      },
      {
        title: 'Shops & ratings',
        links: [
          'Shops',
          'Shop ratings',
          'Shop ratings statistic',
          'Shop ratings settings',
          'Shop manual rating',
          'Shop questions',
          'Shop questions KPI',
          'Shop conversions',
          'Shop articles statistics',
          'Shop Ambassadors',
        ],
      },
      {
        title: 'Saved auctions (SA)',
        links: [
          'SA Details',
          'SA List',
          'New saved auction',
          'Create new consolidate SA',
          'SA Banners',
          'SA Template',
          'SA Image Settings',
          'SA Types',
          'Fields',
          'Contents',
          'Contents settings',
          'SA Custom parameters',
          'CSV configuration tool',
          'Colors',
          'Materials',
        ],
      },
    ],
  },
  {
    id: 'articles',
    title: 'Articles & inventory',
    groups: [
      {
        links: [
          'Articles',
          'New article',
          'New article search',
          'Article settings',
          'Consolidate articles',
          'New consolidate',
          'Article EOL',
          'Articles to complete',
          'Article translation',
          'Article average stock log',
          'Articles without dimentions',
          'Article replacement list',
          'Inventory SA',
          'Inventory Stock Log',
          'My Inventory',
          'Produce labels',
        ],
      },
    ],
  },
  {
    id: 'offers',
    title: 'Offers & pricing',
    groups: [
      {
        links: [
          'Offers',
          'New offer',
          'Old offers',
          'Hidden offers',
          'Offer details',
          'Base Groups',
          'SA Price Calculation',
        ],
      },
    ],
  },
  {
    id: 'orders',
    title: 'Orders & suppliers',
    groups: [
      {
        links: [
          'Order search',
          'New order',
          'Order planing tool',
          'Inactive Order planing tool',
          'Voyage Planning',
          'Order process sheet',
          'Suppliers',
          'Assign articles to supplier',
          'Penalties for Suppliers',
          'Assign articles to category',
          'QC numbers',
          'Packing instructions',
          'Shipping companies',
          'Shipping Marks Icons',
          'Order settings',
          'Order settings (React)',
          'Order automatization settings',
          'Order mixing settings',
        ],
      },
    ],
  },
  {
    id: 'warehouse',
    title: 'Warehouse & shipping',
    groups: [
      {
        title: 'Warehouse',
        links: [
          'Warehouse dashboard',
          'Warehouse Location',
          'Free Warehouse Location',
          'WWO list',
          'Inactive WWO list',
          'New WWO',
          'ATS list',
          'New ATS',
          'Warehouse Mobile',
          'Mobile statistics',
          'Total cycle time',
        ],
      },
      {
        title: 'Shipping',
        links: ['My Shipping orders', 'Shipping order settings', 'External speditions'],
      },
      {
        title: 'Parcels & barcodes',
        links: [
          'Parcel search',
          'Parcel type barcode creator',
          'Barcodes search',
          'Barcode creator',
          'Barcode inventory',
          'Barcode statistics',
        ],
      },
      {
        title: 'Routes & cars',
        links: [
          'Routes',
          'Inactive Routes',
          'Routes statistics',
          'Driver tasks',
          'New task',
          'Truck route planning',
          'Truck route settings',
          'Cars',
          'Cars calendar',
        ],
      },
      {
        title: 'Auftrag',
        links: ['Auftrag search', 'Auftrag search warehouses', 'Auftrag search express', 'Auftrag and Ticket Settings'],
      },
    ],
  },
  {
    id: 'customers',
    title: 'Customers & billing',
    groups: [
      {
        title: 'Customers',
        links: [
          'Customer/Journalist search',
          'Customer tracking',
          'Customer Statistics - New, Active, Repeated',
          'Journalist topics',
          'Import mail adresses',
          'Unfinished orders tool',
        ],
      },
      {
        title: 'Tickets & insurance',
        links: ['My Insurance cases', 'Insurance settings'],
      },
      {
        title: 'Invoices & payments',
        links: ['New invoice', 'Mass invoice', 'Payment methods', 'Payment methods statistics'],
      },
    ],
  },
  {
    id: 'admin',
    title: 'People & administration',
    groups: [
      {
        title: 'Sellers',
        links: [
          'Sellers accounts',
          'New seller',
          'Source seller',
          'eBay system API settings',
          'Proxies',
          'Proxy settings',
        ],
      },
      {
        title: 'Employees',
        links: ['Benefit plans', 'Approval process settings', 'Prolochat settings'],
      },
    ],
  },
  {
    id: 'other',
    title: 'Other tools',
    groups: [
      {
        title: 'Translations',
        links: ['Translation', 'WMS translations'],
      },
      {
        title: 'System',
        links: ['Countries'],
      },
    ],
  },
];
