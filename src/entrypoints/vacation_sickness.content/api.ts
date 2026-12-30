import { toSearch, type Query } from './filters';
import type { Sheet } from './model';
import { parseSheet } from './parse';

/** The page has no API to read from: a filter loads the native page and reads its table. */

export const PAGE = `${window.location.origin}/emp_vacation_sickness.php`;

export async function fetchSheet(query: Query, signal?: AbortSignal): Promise<Sheet> {
  const response = await fetch(PAGE + toSearch(query), { credentials: 'include', cache: 'no-store', signal });
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  const sheet = parseSheet(new DOMParser().parseFromString(await response.text(), 'text/html'));
  if (!sheet) throw new Error('The absences could not be read. Your session may have expired, reload the page.');
  return sheet;
}
