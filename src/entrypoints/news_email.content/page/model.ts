/** State of one newsletter and the rules around it. No DOM and no requests here. */

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type Option = { value: string; label: string };

/** What the page's form saves with "Update", except the body: only the page's own editor changes that. */
export type Fields = {
  seller: string;
  subject: string;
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

/** Names of the fields in the page's form. */
export const FORM_NAMES: Record<FieldKey, string> = {
  seller: 'seller',
  subject: 'subject',
  shopContentId: 'shop_content_id',
  activateDate: 'activate_from_date',
  activateTime: 'activate_from_time',
  deactivateDate: 'deactivate_from_date',
  deactivateTime: 'deactivate_from_time',
  lang: 'lang',
  delay: 'delay',
  smtpIds: 'smtp_id[]',
  smsBody: 'sms_body',
  smsGate: 'sms_gate',
};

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

/** Seller of the CHDE newsletter, the one a family is created from. The server sets the languages. */
export const CHDE_SELLER = 'Beliani';

/** What to tell about a new family; null when it has all that was asked for. */
export const getFamilyWarning = (family: readonly FamilyMember[], withShopContent: boolean): string | null =>
  withShopContent && family.every(({ shopContent }) => !shopContent)
    ? 'The family was created, but without shop content pages.'
    : null;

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

/**
 * The stored body, letter for letter. The server prints it into the textarea without escaping, so a parsed page has
 * `&emsp;` or `&amp;` already turned into characters and sending those back would change the newsletter.
 */
export const readStoredBody = (html: string): string | null =>
  html.match(/<textarea\b[^>]*\bname\s*=\s*["']?body["']?[^>]*>([\s\S]*?)<\/textarea\s*>/i)?.[1] ?? null;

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
