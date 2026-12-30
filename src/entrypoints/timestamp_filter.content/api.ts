import { getRefusal } from '@/entrypoints/issue_list.content/model';
import { toSearch, type Query } from './filters';
import type { ApprovalType, EventItem, Lists, Sheet, TimeField } from './model';
import { parseLists, parseSheet } from './parse';

/**
 * The page has no API to read from: a filter loads the native page and reads its table. Changes are the same requests
 * the native page sends; the server answers 200 even when it ignores them, so the caller loads the page again.
 */

const PAGE = `${window.location.origin}/timestamp_filter.php`;
const BACKEND = `${window.location.origin}/js_backend.php`;
const APPROVE = `${window.location.origin}/api/userTimestamp/timeChangeApprove/`;

export type Loaded = { sheet: Sheet; lists: Lists };

export async function fetchSheet(query: Query, signal?: AbortSignal): Promise<Loaded> {
  const response = await fetch(PAGE + toSearch(query), { credentials: 'include', cache: 'no-store', signal });
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const sheet = parseSheet(doc);
  if (!sheet) throw new Error('The time stamps could not be read. Your session may have expired, reload the page.');
  return { sheet, lists: parseLists(doc) };
}

async function post(url: string, data: Record<string, string>): Promise<string> {
  const response = await fetch(url, {
    method: 'POST',
    body: new URLSearchParams(data),
    credentials: 'include',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  const body = await response.text();
  const refusal = getRefusal(body);
  if (refusal) throw new Error(refusal);
  return body;
}

const changeStamp = (field: string, stampId: string, value: string, extra: Record<string, string> = {}) =>
  post(BACKEND, { fn: 'change_timestamp', field, timestamp_id: stampId, value, ...extra });

export const saveTime = (field: TimeField, stampId: string, value: string) => changeStamp(field, stampId, value);

export async function saveComment(stampId: string, comment: string) {
  const reason = getReason(await changeStamp('comment', stampId, comment));
  if (reason) throw new Error(reason);
}

/** `res1` tells why a comment was refused (`res` is empty then). */
function getReason(body: string): string | null {
  try {
    const { res, res1 } = JSON.parse(body) as { res?: unknown; res1?: unknown };
    return !res && typeof res1 === 'string' && res1 ? res1 : null;
  } catch {
    // no reason given: the page loaded afterwards tells
    return null;
  }
}

const eventId = (event: EventItem): Record<string, string> =>
  event.eventId ? { timestamp_event_id: event.eventId } : {};

export const saveEvent = (stampId: string, event: EventItem, value: string) =>
  changeStamp(event.field, stampId, value, eventId(event));

/** `time` with its sign, `+00:15:00`. */
export const saveEventTime = (stampId: string, event: EventItem, time: string) =>
  changeStamp('event_time', stampId, time, eventId(event));

export const decide = (stampId: string, type: ApprovalType, approve: boolean) =>
  post(APPROVE, { timestamp_id: stampId, approval_type: type, approval: approve ? 'yes' : 'no' });
