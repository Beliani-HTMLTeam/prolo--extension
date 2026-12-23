import type { ChecklistTableRow } from '@/entrypoints/issue.content/lib/types';
import { hasNoNewsletter } from '../updater/newsletterAvailability';

// Shops planned only when the checklist has a newsletter ID for them (no ID is ever generated for these)
// and the newsletter date is not before their start date (NEWSLETTER_START_DATES).
const SHOPS_PLANNED_ONLY_WITH_ID = new Set(['HR']);

/** Issue date from the title (`YYYY.MM.DD`) → local midnight; null when missing. */
export const parseIssueDate = (issueDate?: string): Date | null => {
  const match = issueDate?.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
};

/** @param issueDate newsletter date `YYYY.MM.DD` from the issue title; unknown → today */
export const hasPlannableNewsletter = (
  row: Pick<ChecklistTableRow, 'shop' | 'nsltId' | 'nsltAId' | 'nsltBId'>,
  issueDate?: string,
): boolean => {
  if (!SHOPS_PLANNED_ONLY_WITH_ID.has(row.shop.toUpperCase())) return true;
  return Boolean(row.nsltId || row.nsltAId || row.nsltBId) && !hasNoNewsletter(row.shop, parseIssueDate(issueDate));
};
