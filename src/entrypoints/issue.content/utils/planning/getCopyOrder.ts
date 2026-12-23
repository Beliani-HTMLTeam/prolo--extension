import { NEWSLETTER_SHOP_ORDER } from '@/entrypoints/issue.content/lib/shopConfig';
import { hasNoNewsletter } from '../updater/newsletterAvailability';
import { parseIssueDate } from './hasPlannableNewsletter';

// Until this newsletter date the sheet has HR as the last row, from it on HR sits after FR.
const HR_AFTER_FR_FROM = new Date(2027, 0, 1); // 01.01.2027

/**
 * Rows of the subscriber counts sheet for a newsletter date. Fixed list, independent of the checklist,
 * so a shop that is missing or not planned keeps an empty row and the others do not shift.
 *
 * @param issueDate newsletter date `YYYY.MM.DD` from the issue title; unknown → today
 */
export const getCopyOrder = (issueDate?: string): string[] => {
  const date = parseIssueDate(issueDate) ?? new Date();
  const slugs = NEWSLETTER_SHOP_ORDER.filter(slug => !hasNoNewsletter(slug, date)) as string[];

  if (date.getTime() >= HR_AFTER_FR_FROM.getTime() || !slugs.includes('HR')) return slugs;
  return [...slugs.filter(slug => slug !== 'HR'), 'HR'];
};
