/**
 * Newsletter family lookup: `news_email.php?id=N` has a "Newsletter family #F" table listing every member
 * newsletter with its seller and language. One page fetch therefore resolves the whole family. Pages are big
 * (~2 MB, the table is at the end), so results are cached per host in localStorage — membership doesn't change.
 */

export type FamilyMember = { id: number; seller: string; language: string };
/** `familyId` is null when the page has no family table (the newsletter is its own group). */
export type FamilyInfo = { familyId: string | null; members: FamilyMember[] };

/** What is known about one newsletter: its family (`''` = none) and shop code (`''` = unknown). */
export type NewsletterInfo = { family: string; shop: string };

// v2: the value is an object (v1 stored the family id only and had no shop).
const cacheKey = () => `prolo-np-families-v2:${window.location.host}`;

function readCache(): Record<string, NewsletterInfo> {
  try {
    return JSON.parse(localStorage.getItem(cacheKey()) || '{}') as Record<string, NewsletterInfo>;
  } catch {
    return {};
  }
}

function writeCache(cache: Record<string, NewsletterInfo>) {
  try {
    localStorage.setItem(cacheKey(), JSON.stringify(cache));
  } catch {
    /* storage blocked/full — the lookup just runs again next time */
  }
}

const cellText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\(x\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Shop code from the family table's seller + language, as used in the issue checklists
 * ("Beliani" + german → CHDE, "Beliani BE" + french → BEFR, "Beliani UK" → UK). `''` when unknown.
 */
export function shopCode(seller: string, language: string): string {
  const s = seller.trim();
  const lang = language.trim().toLowerCase();
  if (s === 'Beliani') return { german: 'CHDE', french: 'CHFR', italian: 'CHIT' }[lang] ?? '';
  const suffix = s.match(/^Beliani\s+([A-Z]{2})$/)?.[1] ?? '';
  if (suffix === 'BE') return { dutch: 'BENL', french: 'BEFR' }[lang] ?? '';
  return suffix;
}

/** Parses the family part of a news_email.php page. Exported for tests. */
export function parseFamily(html: string): FamilyInfo {
  const start = html.search(/<h3[^>]*>\s*Newsletter family/i);
  if (start < 0) return { familyId: null, members: [] };
  const tableEnd = html.indexOf('</table>', start);
  const part = html.slice(start, tableEnd < 0 ? undefined : tableEnd);
  const familyId = part.match(/Newsletter family\s*#\s*(\d+)/i)?.[1] ?? null;
  const members: FamilyMember[] = [];
  for (const tr of part.split(/<tr[\s>]/i).slice(1)) {
    const id = Number(tr.match(/news_email\.php\?id=(\d+)/)?.[1]);
    if (!id || members.some(m => m.id === id)) continue;
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => cellText(m[1]));
    members.push({ id, seller: cells[1] ?? '', language: cells[2] ?? '' });
  }
  return { familyId, members };
}

const toMap = (cache: Record<string, NewsletterInfo>) => new Map(Object.entries(cache).map(([k, v]) => [Number(k), v]));

/** Cached info per newsletter id; `undefined` = not looked up yet. */
export function cachedFamilies(): Map<number, NewsletterInfo> {
  return toMap(readCache());
}

/** Fetches the family of one newsletter and caches it for all its members. Returns the updated cache. */
export async function lookupFamily(newsletterId: number): Promise<Map<number, NewsletterInfo>> {
  const response = await fetch(`${window.location.origin}/news_email.php?id=${newsletterId}`, {
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error(`news_email.php?id=${newsletterId}: HTTP ${response.status}`);
  const { familyId, members } = parseFamily(await response.text());
  const cache = readCache();
  if (familyId) {
    for (const m of members) cache[m.id] = { family: familyId, shop: shopCode(m.seller, m.language) };
    // The page's own newsletter is always in its table; guard anyway so the lookup can't loop.
    if (!cache[newsletterId]) cache[newsletterId] = { family: familyId, shop: '' };
  } else {
    cache[newsletterId] = { family: '', shop: '' };
  }
  writeCache(cache);
  return toMap(cache);
}
