import type { ProloEnv } from './overlay';

/**
 * Shop phrases `[[key]]` in overlay code: Prolo's server replaces them from Settings → Shop Translation
 * (table `translate_shop`) before the shop gets the overlay. The API has no key column; the key is taken to be the
 * master (English) text in snake case — "Subscribe with partners" → `[[subscribe_with_partners]]`.
 */
export type Phrases = Record<string, string>;

const PROLO_ORIGIN: Record<ProloEnv, string> = {
  prod: 'https://www.prologistics.info',
  dev: 'https://prolodev.prologistics.info',
};

export function phraseKey(master: string): string {
  return master
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function phrasesUrl(env: ProloEnv, lang: string): string {
  return `${PROLO_ORIGIN[env]}/api/rest/translation/list?table=translate_shop&languages[]=${encodeURIComponent(lang)}`;
}

interface ListRow {
  cells?: Record<string, { value?: unknown } | undefined>;
}

export function phrasesFromList(list: unknown, lang: string): Phrases {
  const rows = (list as { result?: { rows?: unknown } })?.result?.rows;
  if (!Array.isArray(rows)) return {};
  const phrases: Phrases = {};
  for (const row of rows as ListRow[]) {
    const master = row.cells?.master?.value;
    if (typeof master !== 'string' || !master.trim()) continue;
    const text = row.cells?.[lang]?.value;
    const key = phraseKey(master);
    if (key in phrases) continue; // same key twice (e.g. "Login" rows 16 and 84): keep the first
    phrases[key] = typeof text === 'string' && text.trim() ? text : master;
  }
  return phrases;
}

export function replacePlaceholders(code: string, phrases: Phrases): string {
  return code.replace(/\[\[([^\][]+)\]\]/g, (token, key: string) => phrases[key.trim()] ?? token);
}
