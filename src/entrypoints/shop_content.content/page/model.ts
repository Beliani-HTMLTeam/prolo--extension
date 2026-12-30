/**
 * Fields of the native form, by the `name` it uses. The cards show only some of them, but a save sends all: the others
 * are here so that a colleague's change of them is noticed too.
 */
export const LANGUAGE_FIELDS = {
  title_menu: 'Title for menu',
  alias: 'Alias for URL',
  title: 'Title tag',
  description: 'Description',
  keywords: 'Keywords',
  ask4email_popuptext: 'Pop-up info',
} as const;

export const SIMPLE_FIELDS = {
  name: 'Name',
  ordering: 'Ordering',
  newsletter_template_id: 'Newsletter template',
  category_id: 'Master category',
  activate_from_date: 'Active from (date)',
  activate_from_time: 'Active from (time)',
  deactivate_from_date: 'Active until (date)',
  deactivate_from_time: 'Active until (time)',
  'shops[]': 'Shops',
  ask4email: 'Show field to enter email',
  ask4comment: 'Show field to enter comment',
  exclude_from_sitemap: 'Exclude from sitemap',
  source_code: 'Source code',
  tpl: 'TPL filename',
} as const;

export type LanguageField = keyof typeof LANGUAGE_FIELDS;
export type SimpleField = keyof typeof SIMPLE_FIELDS;

/** Value per form name. A checkbox is '1' or '', several picked options are joined with a comma. */
export type Values = Record<string, string>;

export const fieldName = (field: LanguageField, language: string) => `${field}[${language}]`;

/** "alias[romanian]" → { field: 'alias', language: 'romanian' } */
export function parseFieldName(name: string): { field: LanguageField; language: string } | null {
  const [, field, language] = /^(\w+)\[([^\]]+)\]$/.exec(name) ?? [];
  return field && field in LANGUAGE_FIELDS ? { field: field as LanguageField, language } : null;
}

export const isTracked = (name: string) => name in SIMPLE_FIELDS || parseFieldName(name) !== null;

export function labelOf(name: string): string {
  const parsed = parseFieldName(name);
  if (parsed) return `${LANGUAGE_FIELDS[parsed.field]} (${parsed.language})`;
  return SIMPLE_FIELDS[name as SimpleField] ?? name;
}

/** Languages in the order of the page. */
export const getLanguages = (names: readonly string[]): string[] => [
  ...new Set(names.flatMap(name => parseFieldName(name)?.language ?? [])),
];

export const isSameValues = (a: Values, b: Values) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
};

/** Names whose value differs. A name only one side has is no difference: the page shows the picked languages only. */
export const getChanged = (from: Values, to: Values): string[] =>
  Object.keys(from).filter(name => name in to && normalizeText(from[name]) !== normalizeText(to[name]));

export const normalizeText = (text: string) => text.replace(/\r\n?/g, '\n');

/** Value for `<input type="date">`, which shows nothing for anything else. */
export const toDateInput = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') ? value : '';

/** The browser leaves out the seconds when they are zero; the form wants them. */
export const withSeconds = (time: string) => (/^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time);

export function getProblems(values: Values): string[] {
  const problems: string[] = [];
  if ('name' in values && !values.name.trim()) problems.push('The name is empty');
  const from = toDateInput(values.activate_from_date ?? '');
  const until = toDateInput(values.deactivate_from_date ?? '');
  if (from && until) {
    const start = `${from} ${values.activate_from_time || '00:00:00'}`;
    const end = `${until} ${values.deactivate_from_time || '00:00:00'}`;
    if (end <= start) problems.push('"Active until" is not after "Active from"');
  }
  return problems;
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
