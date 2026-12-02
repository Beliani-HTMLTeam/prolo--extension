import { type SendToSpamParams, type SpamPlanEntry } from '@/entrypoints/issue.content/types/Planning';
import { NEWSLETTER_SLUGS } from '../lib/planningConfig';
import { SpamFormBuilder } from '../utils/planning/classes/SpamFormBuilder';
import { parseSpamPlanHtml } from '../utils/planning/parseSpamPlan';
import { config } from '@/config/prolo';

export const NUMBER_OF_NEWSLETTERS = Object.keys(NEWSLETTER_SLUGS).length;

export async function sendToSpam(params: SendToSpamParams, options?: { signal?: AbortSignal }): Promise<Response> {
  console.log('planning: ', params);
  const { signal } = options || {};

  const formData = new SpamFormBuilder(params).build();

  // Make the POST request
  const response = await fetch(`${window.location.origin}/api/customerSpam/sendToSpam/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formData,
    signal,
  });

  return response;
}

export type SendToSpamCounts = {
  customers: number | null;
  subjectLine: string | null;
};

const toCount = (value: unknown): number | null => {
  const n = typeof value === 'string' ? parseInt(value, 10) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Reads the customer count straight from the sendToSpam response
 * (`debug.customers["5_deduplicated"]`). Returns nulls when the response
 * doesn't carry it, so the caller can fall back to the newsmail_spam page.
 */
export async function readSendToSpamCounts(response: Response): Promise<SendToSpamCounts> {
  try {
    const json = await response.clone().json();
    const customers = json?.debug?.customers;
    const count = toCount(customers?.['5_deduplicated']);
    const spamList = json?.debug?.spam_list;
    const subjectLine = Array.isArray(spamList) && typeof spamList[0] === 'string' ? spamList[0].trim() : null;
    return { customers: count, subjectLine: subjectLine || null };
  } catch (err) {
    console.warn('planning: could not read customer count from sendToSpam response', err);
    return { customers: null, subjectLine: null };
  }
}

export async function fetchCustomerCountsForNewsletters(
  targetNewsletterIds: number[],
  options?: { signal?: AbortSignal },
): Promise<Map<number, SpamPlanEntry>> {
  const { signal } = options || {};

  const response = await fetch(`${window.location.origin}${config.paths.spamPlan}`, { signal });
  const html = await response.text();

  const targetIdsSet = new Set(targetNewsletterIds);
  return parseSpamPlanHtml(html, targetIdsSet);
}
