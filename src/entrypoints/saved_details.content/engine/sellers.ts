/**
 * Seller rules for the SA list. The country comes from the username itself (`Beliani UK` → `UK`);
 * only our shops are fetched and counted: the sellers the constructor keeps (`allowedSellers` in its
 * `normalizeProducts.js`) plus the master (`Beliani`, sold on beliani.ch). Beliani IE / USA / LU / CA, …
 * are skipped like other sellers.
 */

/** Label used for the plain `Beliani` seller (the master SA). */
export const MASTER_COUNTRY = 'Master';

const BELIANI_SELLER = /^Beliani(?: ([A-Z]{2,4}))?$/;

/** Seller suffixes of our shops (21 shops with `Master` = CH; BE and CH have two languages each). */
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

/** `' Beliani  UK '` / `'Beliani.UK'` → `'Beliani UK'`. */
export const normalizeSeller = (username: unknown): string =>
  String(username ?? '')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** `Beliani` or `Beliani <CODE>`; Avandeo, Ricardo, FR_Design, Design_UK, … are not ours. */
export const isBelianiSeller = (username: unknown): boolean => BELIANI_SELLER.test(normalizeSeller(username));

/** `Beliani` or `Beliani <one of OUR_MARKETS>`. */
export const isOurSeller = (username: unknown): boolean => {
  const match = BELIANI_SELLER.exec(normalizeSeller(username));
  return !!match && (!match[1] || OUR_MARKET_SET.has(match[1]));
};

/** A country label (from `sellerCountry`) of one of our shops. */
export const isOurCountry = (country: string): boolean => country === MASTER_COUNTRY || OUR_MARKET_SET.has(country);

/** `Beliani UK` → `UK`, `Beliani` → `Master`, anything else → the username as it is. */
export const sellerCountry = (username: unknown): string => {
  const seller = normalizeSeller(username);
  const match = BELIANI_SELLER.exec(seller);
  if (!match) return seller || '?';
  return match[1] ?? MASTER_COUNTRY;
};
