import { decodeEntities } from '@/background/linkPreview';

export type Variant = 'html' | 'html_customer' | 'html_corner' | 'html_corner_customer';
export type Showplace = 'center' | 'bottomright' | 'centralcorner';
export type ProloEnv = 'prod' | 'dev';

export const VARIANTS: Variant[] = ['html', 'html_customer', 'html_corner', 'html_corner_customer'];

export interface OverlayRecord {
  id: string;
  shopId: string;
  name: string;
  type: 'subscription' | 'general';
  /** `delay` × `delay_unit` (s / min / hour) */
  delaySeconds: number;
  showplace: Showplace;
  /** `pause_centralcorner` */
  cornerPauseSeconds: number;
  /** options of `lang[]` without `__all__` / `__none__` */
  languages: string[];
  /** code per loaded language — Prolo only renders the textareas of the languages asked for with `lang[]` */
  html: Record<string, Record<Variant, string>>;
}

export class OverlayParseError extends Error {}

const PROLO_ORIGIN: Record<ProloEnv, string> = {
  prod: 'https://www.prologistics.info',
  dev: 'https://prolodev.prologistics.info',
};
const UNIT_SECONDS: Record<string, number> = { s: 1, min: 60, hour: 3600 };
const SHOWPLACES: Showplace[] = ['center', 'bottomright', 'centralcorner'];

export function overlayUrl(env: ProloEnv, id: string, shopId: string, lang?: string): string {
  const base = `${PROLO_ORIGIN[env]}/shop_front_overlay.php?id=${encodeURIComponent(id)}&shop_id=${encodeURIComponent(shopId)}`;
  return lang ? `${base}&lang[]=${encodeURIComponent(lang)}&edit=Get` : base;
}

export function parseOverlayPage(page: string): OverlayRecord {
  const id = page.match(/<title>\s*Edit overlay #(\d+)/i)?.[1];
  if (!id) throw new OverlayParseError('not logged in to Prolo, or the overlay does not exist');

  const languages = selectOptions(page, 'lang[]')
    .map(o => o.value)
    .filter(v => v !== '__all__' && v !== '__none__');
  const html: OverlayRecord['html'] = {};
  for (const lang of languages) {
    const variants = Object.fromEntries(VARIANTS.map(v => [v, textarea(page, `${v}[${lang}]`)])) as Record<
      Variant,
      string | undefined
    >;
    if (VARIANTS.every(v => variants[v] === undefined)) continue;
    html[lang] = Object.fromEntries(VARIANTS.map(v => [v, variants[v] ?? ''])) as Record<Variant, string>;
  }

  const type = selectedValue(page, 'overlay_type') === 'general' ? 'general' : 'subscription';
  const unit = UNIT_SECONDS[selectedValue(page, 'delay_unit') ?? 's'] ?? 1;
  const showplace = checkedValue(page, 'overlay_position') as Showplace | undefined;

  return {
    id,
    shopId: inputValue(page, 'shop_id') ?? '',
    name: inputValue(page, 'name') ?? '',
    type,
    delaySeconds: toNumber(inputValue(page, 'delay')) * unit,
    showplace: showplace && SHOWPLACES.includes(showplace) ? showplace : 'center',
    cornerPauseSeconds: toNumber(inputValue(page, 'pause_centralcorner')),
    languages,
    html,
  };
}

export function findPlaceholders(code: string): string[] {
  return [...new Set(code.match(/\[\[[^\][]+\]\]/g) ?? [])];
}

function toNumber(value: string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readAttr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i'))?.[2];
}

function tagsNamed(page: string, tag: string, name: string): string[] {
  const pattern = new RegExp(`<${tag}\\b[^>]*\\sname\\s*=\\s*["']${escapeRegExp(name)}["'][^>]*>`, 'gi');
  return [...page.matchAll(pattern)].map(m => m[0]);
}

function inputValue(page: string, name: string): string | undefined {
  for (const tag of tagsNamed(page, 'input', name)) {
    const value = readAttr(tag, 'value');
    if (value !== undefined) return decodeEntities(value).trim();
  }
  return undefined;
}

function checkedValue(page: string, name: string): string | undefined {
  const tag = tagsNamed(page, 'input', name).find(t => /\schecked\b/i.test(t));
  return tag ? readAttr(tag, 'value') : undefined;
}

function selectOptions(page: string, name: string): { value: string; selected: boolean }[] {
  const select = page.match(
    new RegExp(`<select\\b[^>]*\\sname\\s*=\\s*["']${escapeRegExp(name)}["'][^>]*>([\\s\\S]*?)</select>`, 'i'),
  )?.[1];
  if (!select) return [];
  return [...select.matchAll(/<option\b([^>]*)>/gi)].map(([, attrs]) => ({
    value: decodeEntities(readAttr(` ${attrs}`, 'value') ?? ''),
    selected: /\sselected\b/i.test(` ${attrs}`),
  }));
}

function selectedValue(page: string, name: string): string | undefined {
  return selectOptions(page, name).find(o => o.selected)?.value;
}

function textarea(page: string, name: string): string | undefined {
  const match = page.match(
    new RegExp(`<textarea\\b[^>]*\\sname\\s*=\\s*["']${escapeRegExp(name)}["'][^>]*>([\\s\\S]*?)</textarea>`, 'i'),
  );
  return match ? decodeEntities(match[1]).replace(/\r\n/g, '\n') : undefined;
}
