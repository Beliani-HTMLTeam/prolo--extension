import { fetchCustomerCountsForNewsletters } from '@/entrypoints/issue.content/api/planning';
import { type PlanningEntry, type PlanningResult, type SpamPlanEntry } from '../../types/Planning';

export const aggregateCustomerCounts = async (
  allNewsletterIds: number[],
  results: PlanningResult[],
  groupedBySlug: Map<string, PlanningEntry[]>,
  signal?: AbortSignal,
): Promise<PlanningResult[]> => {
  if (signal?.aborted) {
    throw new DOMException('Cancelled', 'AbortError');
  }

  // Primary source: count from the sendToSpam response. Fallback: newsmail_spam page,
  // only fetched when some result has no response count (or no subject line).
  const needsFallback = results.some(r => !r.countFromResponse || !r.subjectLine);
  let spamPlanMap = new Map<number, SpamPlanEntry>();

  if (needsFallback) {
    await new Promise(resolve => setTimeout(resolve, 3000));

    if (signal?.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }

    try {
      spamPlanMap = await fetchCustomerCountsForNewsletters(allNewsletterIds, { signal });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      // Only fatal if some count can't be taken from the response
      if (results.some(r => !r.countFromResponse)) throw err;
      console.warn('newsmail_spam fallback failed, keeping response counts:', err);
    }
  }

  let updatedResults = results.map(result => {
    if (result.countFromResponse) {
      return {
        ...result,
        subjectLine: result.subjectLine || spamPlanMap.get(result.newsletterId)?.subjectLine || '',
      };
    }

    const entry = spamPlanMap.get(result.newsletterId);
    if (entry) {
      return {
        ...result,
        customers: entry.customerCount,
        subjectLine: entry.subjectLine,
      };
    } else {
      console.warn(`No spam plan data found for newsletter ${result.newsletterId} (${result.slug})`);
      return { ...result, subjectLine: '' };
    }
  });

  for (const [slug, entries] of groupedBySlug.entries()) {
    if (entries.length === 2) {
      const aEntry = entries.find(e => e.type === 'A');
      const bEntry = entries.find(e => e.type === 'B');

      if (aEntry && bEntry) {
        const aResult = updatedResults.find(r => r.newsletterId === aEntry.newsletterId);
        const bResult = updatedResults.find(r => r.newsletterId === bEntry.newsletterId);

        // Response counts are already the slug total (A+B), don't sum twice
        if (aResult && bResult && !aResult.countFromResponse && !bResult.countFromResponse) {
          const totalCustomers = (aResult.customers || 0) + (bResult.customers || 0);
          const subjectLine = aResult.subjectLine || bResult.subjectLine || '';

          updatedResults = updatedResults.map(r => {
            if (r.newsletterId === aEntry.newsletterId || r.newsletterId === bEntry.newsletterId) {
              return { ...r, customers: totalCustomers, subjectLine };
            }
            return r;
          });
          console.log(
            `📊 ${slug} AB Test total: ${totalCustomers} customers (A: ${aResult.customers}, B: ${bResult.customers}) - Subject: ${subjectLine}`,
          );
        }
      }
    }
  }

  const seenSlugs = new Set<string>();
  const deduplicatedResults: PlanningResult[] = [];

  for (const result of updatedResults) {
    if (!seenSlugs.has(result.slug)) {
      seenSlugs.add(result.slug);
      deduplicatedResults.push(result);
    }
  }

  const finalResults = deduplicatedResults.map(result => ({
    ...result,
    aggregated: true,
  }));

  return finalResults;
};
