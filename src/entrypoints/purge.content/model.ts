/** One line of the address field. */
export type Entry = {
  /** What is sent: the path on the shop. */
  path: string;
  /** Domain of a full address (`beliani.de`), null for a path. */
  domain: string | null;
};

export type Kind = 'purge' | 'count';

export type Options = {
  priority: boolean;
  /** Also pages the shop has not generated yet. */
  force: boolean;
  /** Only some accounts have it. */
  immediate: boolean;
};

export type Job = { kind: Kind; paths: string[]; options: Options };

export type RowState = 'waiting' | 'running' | 'done' | 'failed' | 'stopped';
export type Row = { domain: string; state: RowState; note: string; finishedAt: Date | null };

/** The page shows the answer to the last request once: the addresses it took, then `Response: 2`. */
export type Answer = { paths: string[]; response: string | null };

const FULL_ADDRESS = /^https?:\/\//i;
const SHOP_WITHOUT_PROTOCOL = /^(www\.)?beliani\.[a-z.]+(\/|$)/i;

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : word.endsWith('s') ? 'es' : 's'}`;

export const toDomain = (host: string) => host.toLowerCase().replace(/^www\./, '');

export function parseLine(line: string): Entry | null {
  const text = line.trim();
  if (!text) return null;
  const address = SHOP_WITHOUT_PROTOCOL.test(text) ? `https://${text}` : text;
  if (FULL_ADDRESS.test(address)) {
    try {
      const { hostname, pathname, search } = new URL(address);
      return { path: pathname + search, domain: toDomain(hostname) };
    } catch {
      return { path: text, domain: null };
    }
  }
  // anything else may be a pattern and stays as typed
  return { path: /^[a-z0-9]/i.test(text) ? `/${text}` : text, domain: null };
}

/** Lines of the address field, every path once. */
export function parseEntries(text: string): Entry[] {
  const entries = new Map<string, Entry>();
  for (const line of text.split(/\r?\n/)) {
    const entry = parseLine(line);
    if (entry && !entries.has(entry.path)) entries.set(entry.path, entry);
  }
  return [...entries.values()];
}

/** Domains of all full addresses, also of those that share their path with another line. */
export function findDomains(text: string): string[] {
  const domains = text.split(/\r?\n/).map(line => parseLine(line)?.domain ?? null);
  return [...new Set(domains.filter(domain => domain !== null))];
}

export function getProblem(paths: readonly string[], shops: readonly string[]): string | null {
  // an empty field must never reach the server: nobody knows what it would purge
  if (paths.length === 0) return 'Enter at least one address.';
  const broken = paths.find(path => /\s/.test(path));
  if (broken) return `One address per line, without spaces: “${broken}”`;
  if (shops.length === 0) return 'Pick at least one shop.';
  return null;
}

/** Adds the path, or takes its line out when it is there already. */
export function togglePath(text: string, path: string): string {
  const lines = text.split(/\r?\n/).filter(line => line.trim());
  const rest = lines.filter(line => parseLine(line)?.path !== path);
  return (rest.length < lines.length ? rest : [...lines, path]).join('\n');
}

export function addPaths(text: string, paths: readonly string[]): string {
  const present = new Set(parseEntries(text).map(({ path }) => path));
  const lines = text.split(/\r?\n/).filter(line => line.trim());
  return [...lines, ...paths.filter(path => !present.has(path))].join('\n');
}

/** Fields of the native form. A checkbox that is not ticked is not sent. */
export function toFields({ kind, paths, options }: Job, domain: string): [string, string][] {
  return [
    ['domain', domain],
    ...(options.priority ? [['prio', '1'] as [string, string]] : []),
    ...(options.immediate ? [['immediate', '1'] as [string, string]] : []),
    ...(options.force ? [['force', '1'] as [string, string]] : []),
    ['urls', paths.join('\n')],
    kind === 'purge' ? ['purge', 'Purge'] : ['count', 'Get count'],
  ];
}

export function readAnswer(text: string): Answer | null {
  if (!text.trim()) return null;
  const paths = [...text.matchAll(/^\s*Current url:[ \t]*(.*?)\s*$/gim)].map(([, path]) => path ?? '');
  const response = text.match(/^\s*Response:\s*([\s\S]*?)\s*$/im)?.[1] || null;
  // another wording than the known one is still shown
  return { paths, response: response ?? (paths.length === 0 ? text.trim() : null) };
}

/** The answer waits in the session, so a second purge tab can take it or leave its own here. */
export const isAnswerTo = (answer: Answer, paths: readonly string[]) =>
  answer.paths.length === 0 || [...answer.paths].sort().join('\n') === [...paths].sort().join('\n');

export function describeAnswer(kind: Kind, answer: Answer | null): string {
  if (kind === 'count') return answer?.response ?? 'No count given';
  return answer?.response ? `Answer: ${answer.response}` : 'Accepted without an answer';
}

export const countRows = (rows: readonly Row[], ...states: RowState[]) =>
  rows.filter(({ state }) => states.includes(state)).length;

/** The saved list is shared with the classic page (`purgeSavedUrls`). */
export function readSaved(raw: string | null): string[] {
  try {
    const saved: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(saved) ? saved.filter(item => typeof item === 'string' && item.trim() !== '') : [];
  } catch {
    return [];
  }
}
