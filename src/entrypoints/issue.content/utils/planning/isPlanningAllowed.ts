import type { ChecklistMode, ChecklistTableRow } from '@/entrypoints/issue.content/lib/types';
import { hasPlannableNewsletter } from './hasPlannableNewsletter';

const SUNDAY_SHOPS_WITHOUT_NEWSLETTER = ['SI'];

export const isPlanningAllowed = (
  mode: ChecklistMode | undefined,
  rows: ChecklistTableRow[],
  issueDate?: string,
): boolean => {
  if (mode === 'cgb') {
    return false;
  }
  if (mode === 'sunday') {
    const newsletterRows = rows.filter(
      row => !SUNDAY_SHOPS_WITHOUT_NEWSLETTER.includes(row.shop.toUpperCase()) && hasPlannableNewsletter(row, issueDate),
    );
    return newsletterRows.length > 0 && newsletterRows.every(row => row.columnStatuses.nsltAccepted === 1);
  }
  return true;
};
