export const MASTER_COUNTRY = 'Master';

const BELIANI_SELLER = /^Beliani(?: ([A-Z]{2,4}))?$/;

export const OUR_MARKETS: readonly string[] = [
  'UK',
  'DE',
  'FR',
  'AT',
  'SP',
  'PL',
  'NL',
  'PT',
  'IT',
  'SE',
  'HU',
  'DK',
  'CZ',
  'FI',
  'NO',
  'SK',
  'BE',
  'RO',
  'HR',
  'SI',
];

const OUR_MARKET_SET = new Set(OUR_MARKETS);

export const normalizeSeller = (username: unknown): string =>
  String(username ?? '')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const isBelianiSeller = (username: unknown): boolean => BELIANI_SELLER.test(normalizeSeller(username));

export const isOurSeller = (username: unknown): boolean => {
  const match = BELIANI_SELLER.exec(normalizeSeller(username));
  return !!match && (!match[1] || OUR_MARKET_SET.has(match[1]));
};

export const isOurCountry = (country: string): boolean => country === MASTER_COUNTRY || OUR_MARKET_SET.has(country);

export const sellerCountry = (username: unknown): string => {
  const seller = normalizeSeller(username);
  const match = BELIANI_SELLER.exec(seller);
  if (!match) return seller || '?';
  return match[1] ?? MASTER_COUNTRY;
};
