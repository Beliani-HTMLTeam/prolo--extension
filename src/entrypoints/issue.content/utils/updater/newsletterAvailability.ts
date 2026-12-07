// Shops that only have landing pages (no newsletters). They never get a subject line
// update and must never pick up an NSLT ID from their LP (it would point to another shop's newsletter;
// for CHIT that is CHDE's newsletter, whose subject would get overwritten with the Italian one).
export const SLUGS_WITHOUT_NEWSLETTER = new Set(['SI', 'CHIT']);

// Shops that get their own newsletter from a given newsletter date (local midnight). Before it they
// are handled like SLUGS_WITHOUT_NEWSLETTER (page title only).
export const NEWSLETTER_START_DATES: Record<string, Date> = {
  HR: new Date(2026, 11, 27), // 27.12.2026
};

/**
 * @param newsletterDate date of the newsletter (from the spreadsheet tab name); unknown → today
 */
export const hasNoNewsletter = (slug: string, newsletterDate?: Date | null) => {
  const upper = slug.toUpperCase();
  if (SLUGS_WITHOUT_NEWSLETTER.has(upper)) return true;
  const start = NEWSLETTER_START_DATES[upper];
  if (!start) return false;
  const date = newsletterDate ? new Date(newsletterDate) : new Date();
  date.setHours(0, 0, 0, 0);
  return date.getTime() < start.getTime();
};
