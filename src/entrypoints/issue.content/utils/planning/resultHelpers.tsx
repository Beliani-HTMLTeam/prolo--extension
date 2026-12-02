import { type PlanningResult } from '../../types/Planning';

export const getTotalCustomers = (results: PlanningResult[]): number => {
  const shopTotals = new Map<string, number>();
  for (const result of results) {
    if (!shopTotals.has(result.slug)) {
      shopTotals.set(result.slug, result.customers);
    }
  }
  return Array.from(shopTotals.values()).reduce((sum, count) => sum + count, 0);
};

export const getSuccessfulCount = (results: PlanningResult[]): number => {
  return results.filter(r => r.status === 'success').length;
};

/**
 * One line per result. When `slugs` is given, every slug gets its rows in that order
 * and slugs without results (not planned) become empty lines, so pasting into the
 * sheet keeps each country on its own row.
 */
export const formatResultsForClipboard = (
  results: PlanningResult[],
  slugs?: string[],
  normalize: (slug: string) => string = s => s,
  rowsPerSlug: (slug: string) => number = () => 1,
): string => {
  if (!slugs || slugs.length === 0) {
    return results.map(r => r.customers).join('\n');
  }

  const lines: string[] = [];
  for (const slug of slugs) {
    const normalized = normalize(slug);
    const slugResults = results
      .filter(r => r.slug === slug || r.slug === normalized)
      .sort((a, b) => a.type.localeCompare(b.type));

    if (slugResults.length > 0) {
      lines.push(...slugResults.map(r => String(r.customers)));
    } else {
      lines.push(...Array.from({ length: Math.max(1, rowsPerSlug(slug)) }, () => ''));
    }
  }
  return lines.join('\n');
};

export const formatShopTotalsForClipboard = (results: PlanningResult[]): string => {
  const shopTotals = new Map<string, number>();
  for (const result of results) {
    if (!shopTotals.has(result.slug)) {
      shopTotals.set(result.slug, result.customers);
    }
  }
  return Array.from(shopTotals.values()).join('\n');
};

export const getCustomerCount = (
  result: PlanningResult | undefined,
  planningStarted: boolean,
  slug: string,
  aggregating: boolean,
  selectedSlugs: Set<string>,
) => {
  if (!planningStarted) return '-';
  if (!selectedSlugs.has(slug || '')) return '-';
  if (aggregating) return null;
  if (!result) return null;
  if (!result.aggregated) return null;
  if (result.status === 'error') return '0';
  return result.customers !== undefined ? result.customers.toLocaleString() : '-';
};

export const getSubjectLine = (
  result: PlanningResult | undefined,
  planningStarted: boolean,
  slug: string,
  aggregating: boolean,
  selectedSlugs: Set<string>,
) => {
  if (!planningStarted) return '-';
  if (!selectedSlugs.has(slug || '')) return '-';
  if (aggregating) return null;
  if (!result) return null;
  if (!result.aggregated) return null;
  return result.subjectLine || '-';
};
