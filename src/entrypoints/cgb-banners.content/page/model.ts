/** Rules of one banner. No DOM and no requests here. */

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type Link = { text: string; href: string };

export type Device = 'desktop' | 'mobile';
export const DEVICES: readonly Device[] = ['desktop', 'mobile'];

/** Names the page uses for its languages, with the code the team uses, in the order of our shops. */
export const LANGUAGE_CODES: Record<string, string> = {
  english: 'UK',
  polish: 'PL',
  german: 'CHDE',
  germanDE: 'DEAT',
  dutch: 'NL',
  french: 'FR',
  spanish: 'ES',
  portugal: 'PT',
  italian: 'IT',
  danish: 'DK',
  norsk: 'NO',
  finnish: 'FI',
  swedish: 'SE',
  czech: 'CZ',
  slovak: 'SK',
  Hungarian: 'HU',
  romanian: 'RO',
  croatian: 'HR',
  slovene: 'SI',
};
const LANGUAGE_ORDER = Object.keys(LANGUAGE_CODES);

export const codeOf = (language: string) => LANGUAGE_CODES[language] ?? language;

/** Known languages in the order above, others behind them as the page has them. */
export const sortLanguages = (languages: readonly string[]) => [
  ...LANGUAGE_ORDER.filter(language => languages.includes(language)),
  ...languages.filter(language => !LANGUAGE_ORDER.includes(language)),
];

/** Fields with a value per language: `banner_text[polish]`. */
export const LANGUAGE_FIELDS = {
  banner_text: 'Banner text',
  html: 'HTML code desktop',
  mobile_html: 'HTML code mobile',
  translatable_url: 'URL',
  alt: 'Image alt',
  title: 'Image title',
  offer_text: 'Offer text',
  pic_type_resize: 'SVG scale desktop',
  mobile_pic_type_resize: 'SVG scale mobile',
  mobile_pic_delete: 'Delete mobile image',
} as const;
export type LanguageField = keyof typeof LANGUAGE_FIELDS;

export const SIMPLE_FIELDS: Record<string, string> = {
  block: 'Block',
  'categories[]': 'Categories',
  subcategories: 'Same banner for all subcategories',
  font_title: 'Font title',
  size: 'Font size',
  color: 'Text colour',
  shop_content_id: 'Shop content page',
  sizetype: 'Banner size',
  width_type: 'Banner width',
  desktop_banner_border_radius_top: 'Desktop radius top',
  desktop_banner_border_radius_bottom: 'Desktop radius bottom',
  mobile_banner_border_radius_top: 'Mobile radius top',
  mobile_banner_border_radius_bottom: 'Mobile radius bottom',
  button_title: 'Button title',
  access_restricted: 'Only for newsletter subscribers',
  url: 'URL',
  category_url: 'Category',
  activeCats: 'Show all categories',
  show_carousel: 'Product carousel',
  min_carousel: 'Carousel: least products',
  max_carousel: 'Carousel: most products',
  desktop_carousel_background: 'Background desktop',
  mobile_carousel_background: 'Background mobile',
  ordering: 'Ordering',
  ordering_mobile: 'Ordering mobile',
  ordering_in_offer: 'Position in offers',
  activate_from_date: 'Active from (date)',
  activate_from_time: 'Active from (time)',
  deactivate_from_date: 'Active until (date)',
  deactivate_from_time: 'Active until (time)',
  countdown: 'Countdown',
  enable_countdown_mobile: 'Countdown on mobile',
  countdown_till_date: 'Countdown until (date)',
  countdown_till_time: 'Countdown until (time)',
  'shops[]': 'Shops',
  hide_on_mobile: 'Do not show on mobile',
  pic_use_for_all: 'One desktop image for all languages',
  mobile_pic_use_for_all: 'One mobile image for all languages',
};

/** Countdown fields; the mobile ones have the same names with `mobile_` in front. */
export const COUNTDOWN_NUMBERS: Record<string, string> = {
  countdown_position_top: 'Position top',
  countdown_position_left: 'Position left',
  countdown_text_font_size: 'Text size',
  countdown_number_font_size: 'Number size',
  countdown_font_size: 'Countdown size',
};
export const COUNTDOWN_COLORS: Record<string, string> = {
  color_countdown_text: 'Text',
  color_countdown_circle_first: 'Empty circle',
  color_countdown_circle_second: 'Full circle',
  color_countdown_overlay: 'Overlay',
};

export const CATEGORIES = 'categories[]';

/** Value per form name. A checkbox is '1' or '', several picked options are joined with a comma. */
export type Values = Record<string, string>;

export const fieldName = (field: LanguageField, language: string) => `${field}[${language}]`;
export const codeField = (device: Device) => (device === 'mobile' ? 'mobile_html' : 'html');
export const isCodeName = (name: string) => /^(mobile_)?html\[/.test(name);

/** Name of the file field: `pic[polish]`, `mobile_pic[polish]`. */
export const mediaName = (device: Device, language: string) =>
  `${device === 'mobile' ? 'mobile_pic' : 'pic'}[${language}]`;
export const MAIN_MEDIA = 'main_pic';
export function labelOf(name: string): string {
  if (name === MAIN_MEDIA) return 'Main image';
  const [, media, mediaLanguage] = /^(mobile_)?pic\[([^\]]+)\]$/.exec(name) ?? [];
  if (mediaLanguage) return `Image ${media ? 'mobile' : 'desktop'} (${codeOf(mediaLanguage)})`;
  const [, scale, , scaleLanguage] = /^(mobile_)?pic_size\[(%|px)\]\[([^\]]+)\]$/.exec(name) ?? [];
  if (scaleLanguage) return `SVG size ${scale ? 'mobile' : 'desktop'} (${codeOf(scaleLanguage)})`;
  const [, field, language] = /^(\w+)\[([^\]]+)\]$/.exec(name) ?? [];
  if (field && field in LANGUAGE_FIELDS) return `${LANGUAGE_FIELDS[field as LanguageField]} (${codeOf(language)})`;
  const plain = name.replace(/^mobile_/, '');
  const countdown = COUNTDOWN_NUMBERS[plain] ?? COUNTDOWN_COLORS[plain];
  if (countdown) return `Countdown ${plain === name ? '' : 'mobile '}${countdown.toLowerCase()}`;
  return SIMPLE_FIELDS[name] ?? name;
}

/** "Banner text (UK, PL), Shops": languages of the same field together. */
export function describeNames(names: readonly string[]): string {
  const groups = new Map<string, string[]>();
  for (const label of names.map(labelOf)) {
    const [, title, code] = /^(.*) \(([^()]+)\)$/.exec(label) ?? [];
    const key = title ?? label;
    groups.set(key, [...(groups.get(key) ?? []), ...(code ? [code] : [])]);
  }
  return [...groups]
    .map(([title, codes]) => {
      if (codes.length === 0) return title;
      return `${title} (${codes.length > 6 ? `${codes.length} languages` : codes.join(', ')})`;
    })
    .join(', ');
}

/** Forms send CRLF and the parser drops the first line break of a textarea: neither is a change. */
export const normalizeText = (text: string) => text.replace(/\r\n?/g, '\n').replace(/^\n/, '');

/** Names both sides have with another value. */
export const getChanged = (from: Values, to: Values): string[] =>
  Object.keys(from).filter(name => name in to && normalizeText(from[name]) !== normalizeText(to[name]));

/** Orders for one save (delete, scale, use for all): the server does not keep them. */
export const isOneTime = (name: string) => /^(mobile_)?pic_(size|type_resize|delete|use_for_all)\b/.test(name);

/** The server cuts spaces around a text and writes "nothing" as `0`, `0000-00-00` or `00:00:00`. */
const toStored = (value: string) => {
  const text = normalizeText(value).trim();
  return /^[0:-]*$/.test(text) ? '' : text;
};

/** What the server stored differently from what was sent. */
export const getUnsaved = (sent: Values, stored: Values): string[] =>
  Object.keys(sent).filter(
    name => name in stored && !isOneTime(name) && toStored(sent[name]) !== toStored(stored[name]),
  );

export const isSameValues = (a: Values, b: Values) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
};

/**
 * What somebody else saved since this tab was opened. `clashes` were changed here too, to something else; the rest can
 * be taken over without asking.
 */
export function compareVersions(opened: Values, latest: Values, mine: Values) {
  const edited = getChanged(opened, mine);
  const theirs = getChanged(opened, latest).filter(
    name => name in mine && getChanged({ [name]: latest[name] }, mine).length > 0,
  );
  return {
    clashes: theirs.filter(name => edited.includes(name)),
    updates: theirs.filter(name => !edited.includes(name)),
  };
}

// checks

export type Media = {
  url: string;
  kind: 'image' | 'video';
};
export type MediaMap = Record<string, Media | undefined>;

/** Whether every language has the same value, or none has one. */
export function isShared(field: LanguageField, languages: readonly string[], values: Values): boolean {
  const texts = languages.map(language => normalizeText(values[fieldName(field, language)] ?? '').trim());
  return texts.every(text => text === texts[0]);
}

/** What a language lacks although another one has it. */
export function getMissing(
  language: string,
  languages: readonly string[],
  values: Values,
  hasMedia: (name: string) => boolean,
): string[] {
  const missing: string[] = [];
  for (const field of ['banner_text', 'html', 'mobile_html'] as const) {
    const isEmpty = (item: string) => !values[fieldName(field, item)]?.trim();
    if (isEmpty(language) && languages.some(item => !isEmpty(item))) missing.push(LANGUAGE_FIELDS[field]);
  }
  for (const device of DEVICES) {
    if (hasMedia(mediaName(device, language))) continue;
    if (languages.some(item => hasMedia(mediaName(device, item)))) missing.push(`Image ${device}`);
  }
  return missing;
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
