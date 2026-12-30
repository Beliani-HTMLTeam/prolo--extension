/** State of one newsletter and the rules around it. No DOM and no requests here. */

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type Option = { value: string; label: string };

/** What the page's form saves with "Update". */
export type Fields = {
  seller: string;
  subject: string;
  body: string;
  shopContentId: string;
  activateDate: string;
  activateTime: string;
  deactivateDate: string;
  deactivateTime: string;
  lang: string;
  delay: string;
  smtpIds: string[];
  smsBody: string;
  smsGate: string;
};
export type FieldKey = keyof Fields;

export const FIELD_LABELS: Record<FieldKey, string> = {
  seller: 'Seller',
  subject: 'Subject',
  body: 'Body',
  shopContentId: 'Shop content page',
  activateDate: 'Activation date',
  activateTime: 'Activation time',
  deactivateDate: 'Deactivation date',
  deactivateTime: 'Deactivation time',
  lang: 'Language',
  delay: 'Delay',
  smtpIds: 'SMTP servers',
  smsBody: 'SMS text',
  smsGate: 'SMS gateway',
};
export const FIELD_KEYS = Object.keys(FIELD_LABELS) as FieldKey[];

export type ActivationDates = Pick<Fields, 'activateDate' | 'activateTime' | 'deactivateDate' | 'deactivateTime'>;
export type ShopContentOption = Option & ActivationDates;

export type Link = { text: string; href: string };
export type Cell = { text: string; href: string | null; span: number };

/** Extra field of the newsletter ("Newsletter Type"); the native page saves it as soon as it changes. */
export type DetailField = { name: string; label: string; href: string | null; value: string[]; options: Option[] };

export type FamilyMember = {
  id: string;
  seller: string;
  lang: string;
  shopContent: Link | null;
};

export type Newsletter = {
  id: string;
  fields: Fields;
  sellerLocked: boolean;
  canCreateFamily: boolean;
  copiedFrom: string | null;
  /** Message the server put on top of the page. */
  serverMessage: string;
  shopId: string;
  activateBy: Link | null;
  deactivateBy: Link | null;
  bodyBy: Link | null;
  details: DetailField[];
  documents: Link[];
  addDocumentHref: string | null;
  options: {
    sellers: Option[];
    shopContent: ShopContentOption[];
    langs: Option[];
    smtp: Option[];
    smsGates: Option[];
    testShops: Option[];
  };
  emailLog: { date: string; from: string; to: string; server: string }[];
  sends: { head: string[]; rows: Cell[][] };
  familyId: string | null;
  family: FamilyMember[];
};

/** Forms send CRLF and the parser of a textarea drops a leading line break: neither is a change. */
export const normalizeText = (value: string) => value.replace(/\r\n?/g, '\n').trim();

export function isSame(a: string | readonly string[], b: string | readonly string[]): boolean {
  if (typeof a === 'string' || typeof b === 'string') {
    return typeof a === 'string' && typeof b === 'string' && normalizeText(a) === normalizeText(b);
  }
  return a.length === b.length && a.every(item => b.includes(item));
}

export type Draft = Partial<Fields>;

export const getChangedKeys = (saved: Fields, draft: Draft): FieldKey[] =>
  FIELD_KEYS.filter(key => {
    const value = draft[key];
    return value !== undefined && !isSame(value, saved[key]);
  });

/** Only what differs from the saved newsletter. */
export const cleanDraft = (saved: Fields, draft: Draft): Draft =>
  Object.fromEntries(getChangedKeys(saved, draft).map(key => [key, draft[key]]));

/** Fields changed here and, since the page was loaded, by somebody else to another value. */
export const getConflicts = (base: Fields, latest: Fields, draft: Draft): FieldKey[] =>
  getChangedKeys(base, draft).filter(key => !isSame(latest[key], base[key]) && !isSame(latest[key], draft[key]!));

/** "Beliani UK" -> "uk", "Beliani" -> "ch", "Beliani SP" -> "es": the last part of the shop's domain. */
export function getShopDomain(seller: string): string {
  const code = (seller.trim().split(/\s+/)[1] ?? 'ch').toLowerCase();
  return code === 'sp' ? 'es' : code;
}

const lastPart = (host: string) => host.split('.').pop() ?? '';

/** Beliani shops the links lead to, other than the newsletter's own one. */
export function getForeignShops(hrefs: readonly string[], domain: string): string[] {
  const hosts = hrefs.flatMap(href => {
    try {
      return [new URL(href).hostname.toLowerCase()];
    } catch {
      return []; // placeholder such as [[newsunassignurl]]
    }
  });
  return [...new Set(hosts)].filter(host => /(^|\.)beliani\./.test(host) && lastPart(host) !== domain);
}

/** Why the clipboard content cannot become the body, or null. `shopHref`: link that tells the market. */
export function getPasteProblem(content: string, shopHref: string | null, seller: string): string | null {
  if (!/<!doctype/i.test(content)) return 'The clipboard has no newsletter HTML (<!DOCTYPE> is missing).';
  let domain = '';
  try {
    domain = lastPart(new URL(shopHref ?? '').hostname);
  } catch {
    return 'The pasted HTML has no shop link, so its market cannot be checked.';
  }
  const expected = getShopDomain(seller);
  return domain === expected ? null : `Pasted HTML is for “.${domain}”, this newsletter is for “.${expected}”.`;
}

/** Native dates are `YYYY-MM-DD`; anything else would silently disappear in a date input. */
export const isDate = (value: string) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value);
export const isTime = (value: string) => value === '' || /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
/** Time inputs drop zero seconds, the server keeps them. */
export const withSeconds = (value: string) => (/^\d{2}:\d{2}$/.test(value) ? `${value}:00` : value);

export function getFieldProblems(fields: Fields): string[] {
  const problems: string[] = [];
  if (!fields.subject.trim()) problems.push('The subject is empty');
  if (!isDate(fields.activateDate) || !isDate(fields.deactivateDate)) problems.push('A date is not YYYY-MM-DD');
  if (!isTime(fields.activateTime) || !isTime(fields.deactivateTime)) problems.push('A time is not HH:MM:SS');
  const from = `${fields.activateDate} ${fields.activateTime}`;
  const to = `${fields.deactivateDate} ${fields.deactivateTime}`;
  if (fields.activateDate && fields.deactivateDate && from >= to) {
    problems.push('The page is deactivated before it is activated');
  }
  if (!/^\d*$/.test(fields.delay.trim())) problems.push('The delay is not a number');
  return problems;
}
