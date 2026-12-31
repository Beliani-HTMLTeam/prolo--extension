import { readMap, type Option } from '@/entrypoints/issue_list.content/options';
import { toListBody, type Source } from './filters';
import {
  addPages,
  countPages,
  isComplete,
  PAGE_SIZE,
  planMove,
  readPage,
  type List,
  type MoveResult,
  type Newsletter,
  type Page,
} from './model';

const READ_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 600;
const ACTIVE: Source = { status: 'active', seller: '' };

type Answer = { success?: boolean; error?: unknown; data?: unknown; options?: Record<string, unknown> };

/** The server did not answer or was overloaded: worth another try, unlike an answer it gave on purpose. */
class UnavailableError extends Error {}

async function request(path: string, init?: RequestInit): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(`${window.location.origin}/api/${path}`, { credentials: 'same-origin', ...init });
  } catch (error) {
    if (init?.signal?.aborted && (init.signal.reason as Error | undefined)?.name !== 'TimeoutError') throw error;
    throw new UnavailableError('Prologistics did not answer. Check your connection and try again.');
  }
  if (response.status >= 500) {
    throw new UnavailableError(`Prologistics answered with an error (HTTP ${response.status}).`);
  }
  let answer: Answer | null;
  try {
    answer = (await response.json()) as Answer | null;
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    // a login page instead of JSON
    throw new Error('The answer could not be read. Your session may have expired, reload the page.');
  }
  if (!response.ok || !answer || answer.success === false) {
    throw new Error(
      answer?.error ? String(answer.error) : `Prologistics refused the request (HTTP ${response.status}).`,
    );
  }
  return answer;
}

/** Reads are safe to repeat, so a hiccup is not shown. Changes are sent only once. */
async function read(path: string, init?: RequestInit): Promise<Answer> {
  const attempt = () => {
    const timeout = AbortSignal.timeout(READ_TIMEOUT_MS);
    return request(path, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof UnavailableError) || init?.signal?.aborted) throw error;
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    return attempt();
  }
}

const asJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const fetchSellers = async (): Promise<Option[]> =>
  readMap((await read('filtersOptions/?type[]=active_sellers')).options?.active_sellers);

export async function fetchPage(source: Source, page: number, signal?: AbortSignal): Promise<Page> {
  const { data } = await read('newsletterTemplates/list/', { ...asJson(toListBody(source, page, PAGE_SIZE)), signal });
  if (!data) throw new Error('The newsletters could not be loaded.');
  return readPage(data);
}

/** The next pages at the same time, `count` of them at most. */
export async function fetchMore(source: Source, list: List, count: number, signal?: AbortSignal): Promise<List> {
  const end = Math.min(list.nextPage + count, countPages(list.total));
  const pages = Array.from({ length: end - list.nextPage }, (_, index) => list.nextPage + index);
  return addPages(list, await Promise.all(pages.map(page => fetchPage(source, page, signal))));
}

/** All active newsletters: about a thousand, in three requests. */
export async function fetchActive(signal?: AbortSignal): Promise<List> {
  const load = async () => {
    const list = addPages(null, [await fetchPage(ACTIVE, 0, signal)]);
    return isComplete(list) ? list : fetchMore(ACTIVE, list, Infinity, signal);
  };
  const list = await load();
  // somebody changed the list between two of its pages
  return list.rows.length === list.total ? list : load();
}

type Update = { ids: readonly number[]; new_subject: string };

const update = async (body: Update) =>
  ((await request('newsletterTemplates/update/', asJson(body))).data ?? {}) as Record<string, unknown>;

/**
 * The server only knows "flip the state of these", so what is active is read right before, else a newsletter a
 * colleague has moved would come back. It is read again afterwards to see what the server took.
 */
export async function moveNewsletters(ids: readonly number[], active: boolean): Promise<MoveResult> {
  const before = await fetchActive();
  const { toggled, already } = planMove(ids, active, before.rows);
  if (toggled.length === 0) return { activeRows: before.rows, moved: [], already, failed: [] };
  await update({ ids: toggled, new_subject: '' });
  let activeRows: Newsletter[];
  try {
    activeRows = (await fetchActive()).rows;
  } catch {
    throw new Error('The change was sent, but the list could not be loaded again to check it.');
  }
  const { toggled: failed, already: moved } = planMove(toggled, active, activeRows);
  return { activeRows, moved, already, failed };
}

/** ID of the new newsletter. It has a subject and nothing else, not even a seller. */
export async function createNewsletter(subject: string): Promise<number> {
  const id = Number((await update({ ids: [], new_subject: subject })).created_id);
  if (!id) throw new Error('Prologistics did not create the newsletter.');
  return id;
}
