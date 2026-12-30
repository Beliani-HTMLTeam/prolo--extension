import { config } from '@/config/prolo';
import { isAnswerTo, readAnswer, toDomain, toFields, type Answer, type Job } from './model';

/** There is no API: requests are the ones of the native form, answers are read from the page it leads to. */

const PAGE = `${window.location.origin}${config.paths.purge}`;

const findForm = (doc: Document) => doc.querySelector<HTMLFormElement>('form#purge');

export function readShops(): string[] {
  const options = findForm(document)?.querySelector<HTMLSelectElement>('select[name="domain"]')?.options;
  return Array.from(options ?? [], ({ value }) => toDomain(value)).filter(Boolean);
}

/** The addresses are back in the field after a request of the native page. */
export const readOpenedText = () =>
  findForm(document)?.querySelector<HTMLTextAreaElement>('textarea[name="urls"]')?.value.trim() ?? '';

/**
 * Whether the native page offers "Immediate": its row is hidden without the right for it, and may depend on Priority.
 * The row itself is asked, because the whole form is hidden.
 */
export function offersImmediate(priority: boolean): boolean {
  const form = findForm(document);
  const checkbox = form?.querySelector<HTMLInputElement>('input[name="prio"]');
  const row = form?.querySelector('#immediate-block');
  if (!checkbox || !row) return false;
  if (checkbox.checked !== priority) checkbox.click();
  return getComputedStyle(row).display !== 'none';
}

/**
 * Sends one shop. The server redirects to the page, which shows the answer once from the session: requests must run
 * one after another. Null when the page gave no answer.
 */
export async function send(job: Job, domain: string): Promise<Answer | null> {
  const body = new FormData();
  for (const [name, value] of toFields(job, domain)) body.append(name, value);
  const response = await fetch(PAGE, { method: 'POST', body, credentials: 'include', cache: 'no-store' });
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);

  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const form = findForm(doc);
  if (!form) throw new Error('The answer could not be read. Your session may have expired, reload the page.');
  const refusal = doc.querySelector('#errortext_div')?.textContent?.trim();
  if (refusal) throw new Error(refusal);

  const text = Array.from(form.parentElement?.querySelectorAll('pre') ?? [], ({ textContent }) => textContent ?? '');
  const answer = readAnswer(text.join('\n'));
  if (answer && !isAnswerTo(answer, job.paths)) {
    throw new Error('The answer belongs to another request. Is a purge running in another tab?');
  }
  return answer;
}
