import { type ActivationResult, type UpdateResult, type UpdaterSelectedItem } from '@/entrypoints/issue.content/types/Updater';
import { formatDateForAPI } from '../dates';
import { type LineTitleTranslations } from '@/entrypoints/issue.content/lib/types';
import { DEFAULT_SERVERS, LANG_TO_SLUG, NL_SERVERS, SELLER_TO_SLUG } from '../constants';
import { SLUG_ID_MAP } from '@/entrypoints/issue.content/lib/planningConfig';
import { sendBatchUpdates } from '@/entrypoints/issue.content/api/updater';
import { encodeEmojiToHtmlEntities, trimAllLineBreaks } from '../stringUtils';
import { normalizeSlugForSlug } from '../../planning/slugNormalization';
import {
  checkAndActivateMultipleShopContents,
  fetchNsltIdFromLandingPage,
} from '@/entrypoints/issue.content/api/shopContentService';

// Shops that only have landing pages (no newsletters). They never get a subject line
// update and must never pick up an NSLT ID from their LP (it would point to another shop's newsletter;
// for CHIT that is CHDE's newsletter, whose subject would get overwritten with the Italian one).
export const SLUGS_WITHOUT_NEWSLETTER = new Set(['HR', 'SI', 'CHIT']);
export const hasNoNewsletter = (slug: string) => SLUGS_WITHOUT_NEWSLETTER.has(slug.toUpperCase());

export interface UpdateRunSummary {
  /** false when nothing was sent (no items / no valid updates) */
  ran: boolean;
  total: number;
  successCount: number;
  failureCount: number;
}

const NOT_RUN: UpdateRunSummary = { ran: false, total: 0, successCount: 0, failureCount: 0 };

interface FormattedUpdateRecord {
  slug: string;
  nsltId: string;
  lpId?: string;
  landingPage?: string;
  activateDate: { date: string; time: string };
  deactivateDate: { date: string; time: string };
  subjectLine?: string;
  pageTitle?: string;
  seller?: string;
  lang?: string;
  servers?: number[];
  shopId?: string;
  variant: 'a' | 'b';
}

interface UseUpdateHandlerProps {
  getLPForSlug: (slug: string, variant?: 'a' | 'b') => string;
  getDateForSlug: (slug: string, type: 'activate' | 'deactivate') => Date;
  newsletterIds?: Record<string, { aId?: string; bId?: string }>;
  landingPageIds?: Record<string, { aId?: string; bId?: string }>;
  onClearSelections?: () => void;
}

export const TRANSLATION_NOT_FOUND = 'TRANSLATION NOT FOUND';

const enrichMissingNsltIds = async (
  updatesBySlug: Record<
    string,
    {
      slug: string;
      subjectLine?: string;
      pageTitle?: string;
      landingPageA?: string;
      landingPageB?: string;
      activateDate: Date;
      deactivateDate: Date;
      lpAId?: string;
      lpBId?: string;
    }
  >,
  existingNewsletterIds: Record<string, { aId?: string; bId?: string }> = {},
): Promise<Record<string, { aId?: string; bId?: string }>> => {
  const enrichedIds: Record<string, { aId?: string; bId?: string }> = {};

  // Start with existing IDs
  for (const [slug, ids] of Object.entries(existingNewsletterIds)) {
    enrichedIds[slug] = { ...ids };
  }

  for (const [slug, update] of Object.entries(updatesBySlug)) {
    if (hasNoNewsletter(slug)) continue;

    const existingNsltData = enrichedIds[slug] || {};

    // Check what we have and what we need
    const hasA = !!existingNsltData.aId;
    const hasB = !!existingNsltData.bId;
    
    // If the slug has subject line updates but no NSLT IDs, try to fetch
    if (update.subjectLine && (!hasA || !hasB)) {
      console.log(`🔍 Trying to fetch NSLT IDs for ${slug}`);
      
      // Try to fetch A if missing and we have lpAId
      if (!hasA && update.lpAId) {
        const shopId = SLUG_ID_MAP[slug as keyof typeof SLUG_ID_MAP];
        if (shopId) {
          const nsltId = await fetchNsltIdFromLandingPage(update.lpAId, String(shopId));
          if (nsltId) {
            enrichedIds[slug] = { ...enrichedIds[slug], aId: nsltId };
            console.log(`✅ Enriched NSLT ID (A) for ${slug}: ${nsltId}`);
          }
        }
      }

      // Try to fetch B if missing and we have lpBId
      if (!hasB && update.lpBId) {
        const shopId = SLUG_ID_MAP[slug as keyof typeof SLUG_ID_MAP];
        if (shopId) {
          const nsltId = await fetchNsltIdFromLandingPage(update.lpBId, String(shopId));
          if (nsltId) {
            enrichedIds[slug] = { ...enrichedIds[slug], bId: nsltId };
            console.log(`✅ Enriched NSLT ID (B) for ${slug}: ${nsltId}`);
          }
        }
      }
    }
  }

  console.log('🔍 Enriched newsletter IDs:', enrichedIds);
  return enrichedIds;
};
export const useUpdateHandler = ({
  getLPForSlug,
  getDateForSlug,
  newsletterIds,
  landingPageIds,
  onClearSelections,
}: UseUpdateHandlerProps) => {
  const [updateProgress, setUpdateProgress] = useState({ completed: 0, total: 0 });
  const [updateResults, setUpdateResults] = useState<UpdateResult[]>([]);
  const [updatingSlugs, setUpdatingSlugs] = useState<Set<string>>(new Set());
  const [originalSelectedItems, setOriginalSelectedItems] = useState<UpdaterSelectedItem[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [activationResults, setActivationResults] = useState<ActivationResult[]>([]);
  const [isActivating, setIsActivating] = useState(false);
  const [activationProgress, setActivationProgress] = useState({ completed: 0, total: 0 });

  const getServersForSlug = (slug: string): number[] => {
    return slug === 'NL' ? NL_SERVERS : DEFAULT_SERVERS;
  };

  const handleUpdateSelected = async (selectedItems: UpdaterSelectedItem[]): Promise<UpdateRunSummary> => {
    console.log('🔍 handleUpdateSelected called with:', selectedItems);

    if (selectedItems.length === 0) {
      console.warn('No items selected to update');
      return NOT_RUN;
    }

    setUpdateResults([]);
    setUpdateProgress({ completed: 0, total: 0 });
    setOriginalSelectedItems(selectedItems);
    setIsComplete(false);
    setIsUpdating(true);

    const slugsToUpdate = new Set(selectedItems.map(item => item.slug));
    setUpdatingSlugs(slugsToUpdate);

    try {
      const formattedUpdates: FormattedUpdateRecord[] = [];

      const updatesBySlug: Record<
        string,
        {
          slug: string;
          subjectLine?: string;
          pageTitle?: string;
          landingPageA?: string;
          landingPageB?: string;
          activateDate: Date;
          deactivateDate: Date;
          lpAId?: string;
          lpBId?: string;
        }
      > = {};

      selectedItems.forEach(item => {
        if (!updatesBySlug[item.slug]) {
          updatesBySlug[item.slug] = {
            slug: item.slug,
            landingPageA: getLPForSlug(item.slug, 'a'),
            landingPageB: getLPForSlug(item.slug, 'b'),
            activateDate: getDateForSlug(item.slug, 'activate'),
            deactivateDate: getDateForSlug(item.slug, 'deactivate'),
            lpAId: landingPageIds?.[item.slug]?.aId,
            lpBId: landingPageIds?.[item.slug]?.bId,
          };
        }

        if (item.type === 'subjectLine') {
          updatesBySlug[item.slug].subjectLine = item.content;
        } else if (item.type === 'pageTitle') {
          updatesBySlug[item.slug].pageTitle = item.content;
        }
      });

      const enrichedNewsletterIds = await enrichMissingNsltIds(updatesBySlug, newsletterIds);

      Object.values(updatesBySlug).forEach(update => {
        const nsltData = enrichedNewsletterIds?.[update.slug] || newsletterIds?.[update.slug];

        const slug = update.slug;
        const seller = SELLER_TO_SLUG[slug as keyof typeof SELLER_TO_SLUG];
        const lang = LANG_TO_SLUG[slug as keyof typeof LANG_TO_SLUG];
        const servers = getServersForSlug(slug);
        let shopId = SLUG_ID_MAP[slug as keyof typeof SLUG_ID_MAP];

        if (!shopId) {
          const normalizedSlug = normalizeSlugForSlug(slug);
          shopId = SLUG_ID_MAP[normalizedSlug as keyof typeof SLUG_ID_MAP];
        }

        if (nsltData?.aId && nsltData?.bId) {
  // Both A and B exist - create two records
  const recordA: FormattedUpdateRecord = {
    slug: update.slug,
    nsltId: nsltData.aId,
    lpId: update.lpAId,
    landingPage: update.landingPageA!,
    activateDate: formatDateForAPI(update.activateDate),
    deactivateDate: formatDateForAPI(update.deactivateDate),
    seller,
    lang,
    servers,
    shopId,
    variant: 'a',
  };
  if (update.subjectLine !== undefined) recordA.subjectLine = trimAllLineBreaks(update.subjectLine);
  if (update.pageTitle !== undefined) recordA.pageTitle = trimAllLineBreaks(update.pageTitle);
  formattedUpdates.push(recordA);

  const recordB: FormattedUpdateRecord = {
    slug: update.slug,
    nsltId: nsltData.bId,
    lpId: update.lpBId,
    landingPage: update.landingPageB!,
    activateDate: formatDateForAPI(update.activateDate),
    deactivateDate: formatDateForAPI(update.deactivateDate),
    seller,
    lang,
    servers,
    shopId,
    variant: 'b',
  };
  if (update.subjectLine !== undefined) recordB.subjectLine = trimAllLineBreaks(update.subjectLine);
  if (update.pageTitle !== undefined) recordB.pageTitle = trimAllLineBreaks(update.pageTitle);
  formattedUpdates.push(recordB);
} else if (nsltData?.aId) {
  // Only A exists - create just A record
  const record: FormattedUpdateRecord = {
    slug: update.slug,
    nsltId: nsltData.aId,
    lpId: update.lpAId,
    ...(update.landingPageA && update.landingPageA !== 'lp00-00-00' && { landingPage: update.landingPageA }),
    activateDate: formatDateForAPI(update.activateDate),
    deactivateDate: formatDateForAPI(update.deactivateDate),
    seller,
    lang,
    servers,
    shopId,
    variant: 'a',
  };
  if (update.subjectLine !== undefined) record.subjectLine = trimAllLineBreaks(update.subjectLine);
  if (update.pageTitle !== undefined) record.pageTitle = trimAllLineBreaks(update.pageTitle);
  formattedUpdates.push(record);
} else if (nsltData?.bId) {
  // Only B exists - create just B record
  const record: FormattedUpdateRecord = {
    slug: update.slug,
    nsltId: nsltData.bId,
    lpId: update.lpBId,
    ...(update.landingPageB && update.landingPageB !== 'lp00-00-00' && { landingPage: update.landingPageB }),
    activateDate: formatDateForAPI(update.activateDate),
    deactivateDate: formatDateForAPI(update.deactivateDate),
    seller,
    lang,
    servers,
    shopId,
    variant: 'b',
  };
  if (update.subjectLine !== undefined) record.subjectLine = trimAllLineBreaks(update.subjectLine);
  if (update.pageTitle !== undefined) record.pageTitle = trimAllLineBreaks(update.pageTitle);
  formattedUpdates.push(record);
} else {
  // No NSLT ID exists (e.g. HR/SI have no newsletters) - still allow page title update.
  // In an A/B test the LP exists in both groups, so update LP A and LP B.
  const record: FormattedUpdateRecord = {
    slug: update.slug,
    nsltId: '', // Empty string for missing NSLT ID
    lpId: update.lpAId,
    ...(update.landingPageA && update.landingPageA !== 'lp00-00-00' && { landingPage: update.landingPageA }),
    activateDate: formatDateForAPI(update.activateDate),
    deactivateDate: formatDateForAPI(update.deactivateDate),
    seller,
    lang,
    servers,
    shopId,
    variant: 'a',
  };
  if (update.subjectLine !== undefined) record.subjectLine = trimAllLineBreaks(update.subjectLine);
  if (update.pageTitle !== undefined) record.pageTitle = trimAllLineBreaks(update.pageTitle);
  formattedUpdates.push(record);

  if (update.lpBId && update.lpBId !== update.lpAId) {
    const recordB: FormattedUpdateRecord = {
      slug: update.slug,
      nsltId: '',
      lpId: update.lpBId,
      ...(update.landingPageB && update.landingPageB !== 'lp00-00-00' && { landingPage: update.landingPageB }),
      activateDate: formatDateForAPI(update.activateDate),
      deactivateDate: formatDateForAPI(update.deactivateDate),
      seller,
      lang,
      servers,
      shopId,
      variant: 'b',
    };
    if (update.subjectLine !== undefined) recordB.subjectLine = trimAllLineBreaks(update.subjectLine);
    if (update.pageTitle !== undefined) recordB.pageTitle = trimAllLineBreaks(update.pageTitle);
    formattedUpdates.push(recordB);
  }
}
      });

      if (formattedUpdates.length === 0) {
        console.warn('No formatted updates to send');
        return NOT_RUN;
      }

      // "TRANSLATION NOT FOUND" is written as-is into the SL / PT, so it's visible in Prologistics
      const missing = formattedUpdates.filter(
        r => r.subjectLine === TRANSLATION_NOT_FOUND || r.pageTitle === TRANSLATION_NOT_FOUND,
      );
      if (missing.length > 0) {
        console.warn(
          `⚠️ Writing "${TRANSLATION_NOT_FOUND}" for: ${missing.map(r => `${r.slug} ${r.variant.toUpperCase()}`).join(', ')}`,
        );
      }

      const updatesToSend: Array<{ type: 'newsletter' | 'landing-page'; data: any; slug: string; variant: 'a' | 'b' }> =
        [];

      const slugsWithSubjectLineUpdates = new Set<string>();

      for (const update of formattedUpdates) {
        const hasSubjectLine = !!update.subjectLine;
        const hasPageTitle = !!update.pageTitle;

        if (hasSubjectLine && update.nsltId) {
          slugsWithSubjectLineUpdates.add(update.slug);
        }

        if (hasSubjectLine && update.nsltId) {
          updatesToSend.push({
            type: 'newsletter',
            slug: update.slug,
            variant: update.variant,
            data: {
              activate_from_date: update.activateDate.date,
              activate_from_time: update.activateDate.time,
              deactivate_from_date: update.deactivateDate.date,
              deactivate_from_time: update.deactivateDate.time,
              update: 'Update',
              seller: update.seller || '',
              shop_content_id: update.lpId || null, // Use lpId, not null
              lang: update.lang || '',
              subject: update.subjectLine,
              id: update.nsltId,
              smtp_id: update.servers || [],
            },
          });
        }
        if (hasPageTitle && update.lpId && update.shopId) {
          let newsletterTemplateId = update.nsltId;

          const pageTitleForProLogistics = encodeEmojiToHtmlEntities(update.pageTitle || '');

          // CHFR / CHIT use CHDE's nslt (CHDE is the primary one) - per A/B variant
          if (update.slug === 'CHFR' || update.slug === 'CHDE' || update.slug === 'CHIT') {
            const chdeNsltData = enrichedNewsletterIds?.['CHDE'] || newsletterIds?.['CHDE'];
            if (update.variant === 'b') {
              newsletterTemplateId = chdeNsltData?.bId || update.nsltId;
            } else {
              newsletterTemplateId = chdeNsltData?.aId || update.nsltId;
            }
          }

          // If this is BEFR, use BENL's nsltId (BENL is the primary one) - per A/B variant
          if (update.slug === 'BEFR' || update.slug === 'BENL') {
            const benlNsltData = enrichedNewsletterIds?.['BENL'] || newsletterIds?.['BENL'];
            if (update.variant === 'b') {
              newsletterTemplateId = benlNsltData?.bId || update.nsltId;
            } else {
              newsletterTemplateId = benlNsltData?.aId || update.nsltId;
            }
          }

          updatesToSend.push({
            type: 'landing-page',
            slug: update.slug,
            variant: update.variant,
            data: {
              activate_from_date: update.activateDate.date,
              activate_from_time: update.activateDate.time,
              deactivate_from_date: update.deactivateDate.date,
              deactivate_from_time: update.deactivateDate.time,
              update: 'Update',
              name: update.landingPage,
              newsletter_template_id: newsletterTemplateId,
              id: update.lpId,
              shop_id: update.shopId,
              title_menu: { [update.lang || '']: update.landingPage },
              alias: { [update.lang || '']: update.landingPage },
              description: { [update.lang || '']: update.landingPage },
              title: { [update.lang || '']: pageTitleForProLogistics },
            },
          });
        }
      }

      if (updatesToSend.length === 0) {
        console.log('formatterLog', formattedUpdates);

        console.warn('No updates to send');
        return NOT_RUN;
      }

      const totalUpdates = updatesToSend.length;
      setUpdateProgress({ completed: 0, total: totalUpdates });

      const slugsToUpdate = new Set(selectedItems.map(item => item.slug));
      setUpdatingSlugs(slugsToUpdate);

      // Family A (nsltA/lpA) must fully complete before family B (nsltB/lpB) starts.
      const familyAUpdates = updatesToSend.filter(u => u.variant === 'a');
      const familyBUpdates = updatesToSend.filter(u => u.variant === 'b');

      const results: UpdateResult[] = [];
      let completedSoFar = 0;

      if (familyAUpdates.length > 0) {
        const resultsA = await sendBatchUpdates(familyAUpdates, (completed, total, result) => {
          setUpdateProgress({ completed: completedSoFar + completed, total: totalUpdates });
          setUpdateResults(prev => [...prev, result]);
        });
        results.push(...resultsA);
        completedSoFar += resultsA.length;
      }

      if (familyBUpdates.length > 0) {
        const resultsB = await sendBatchUpdates(familyBUpdates, (completed, total, result) => {
          setUpdateProgress({ completed: completedSoFar + completed, total: totalUpdates });
          setUpdateResults(prev => [...prev, result]);
        });
        results.push(...resultsB);
        completedSoFar += resultsB.length;
      }

      const successCount = results.filter(r => r.success).length;
      const failureCount = results.filter(r => !r.success).length;

      setUpdatingSlugs(new Set());

      console.log(`Update complete! Success: ${successCount}, Failed: ${failureCount}`);
      const successfullyUpdatedNewsletters = results.filter(
        r => r.success && r.type === 'newsletter' && slugsWithSubjectLineUpdates.has(r.slug),
      );
      if (successfullyUpdatedNewsletters.length > 0) {
        // A/B slugs return two newsletter results (A + B) - activate each slug's LP only once
        const activatedSlugs = new Set<string>();

        // Get shop IDs for each updated item
        const itemsToActivate = successfullyUpdatedNewsletters
          .map(result => {
            if (activatedSlugs.has(result.slug)) return null;
            activatedSlugs.add(result.slug);

            const update = updatesBySlug[result.slug];
            if (!update || !update.lpAId) return null;

            const normalizedSlug = normalizeSlugForSlug(result.slug);
            let shopId = SLUG_ID_MAP[result.slug as keyof typeof SLUG_ID_MAP];

            // If not found with original slug, try normalized slug
            if (!shopId) {
              shopId = SLUG_ID_MAP[normalizedSlug as keyof typeof SLUG_ID_MAP];
            }

            // Get the newsletter template ID (nsltId) from the update
            const nsltData = enrichedNewsletterIds?.[result.slug] || newsletterIds?.[result.slug];
            const newsletterTemplateId = nsltData?.aId || nsltData?.bId || '';

            return {
              lpId: update.lpAId,
              shopId: String(shopId),
              slug: result.slug,
              landingPage: update.landingPageA || '',
              activateDate: {
                date: update.activateDate ? formatDateForAPI(update.activateDate).date : '',
                time: update.activateDate ? formatDateForAPI(update.activateDate).time : '',
              },
              deactivateDate: {
                date: update.deactivateDate ? formatDateForAPI(update.deactivateDate).date : '',
                time: update.deactivateDate ? formatDateForAPI(update.deactivateDate).time : '',
              },
              newsletterTemplateId: newsletterTemplateId,
            };
          })
          .filter(
            (
              item,
            ): item is {
              lpId: string;
              shopId: string;
              slug: string;
              landingPage: string;
              activateDate: { date: string; time: string };
              deactivateDate: { date: string; time: string };
              newsletterTemplateId: string;
            } => item !== null,
          );

        if (itemsToActivate.length > 0) {
          setActivationProgress({ completed: 0, total: itemsToActivate.length });

          setIsActivating(true);

          try {
            const activationResults = await checkAndActivateMultipleShopContents(
              itemsToActivate,
              newsletterIds,
              (completed, total, result) => {
                setActivationProgress({ completed, total });
              },
            );
            setActivationResults(activationResults);
          } catch (error) {
            console.error('Activation error:', error);
          } finally {
            setIsActivating(false);
          }
        }
      }

      if (onClearSelections) {
        onClearSelections();
      }

      setUpdateProgress({ completed: 0, total: 0 });
      setIsComplete(true);

      // resolves only now: all SL/PT requests (family A, then B) and LP activation are finished
      return { ran: true, total: results.length, successCount, failureCount };
    } catch (error) {
      console.error('Failed to update translations: ', error);
      throw error;
    } finally {
      // Also covers early returns / errors, so rows are not left stuck in "updating" state
      setUpdatingSlugs(new Set());
      setIsUpdating(false);
    }
  };

  const handleRetryFailed = async () => {
    if (updateResults.length === 0) return;

    const failedSlugs = updateResults.filter(r => !r.success).map(r => r.slug);

    const failedItems = originalSelectedItems.filter(item => failedSlugs.includes(item.slug));

    if (failedItems.length === 0) return;

    setUpdateResults([]);
    setUpdateProgress({ completed: 0, total: 0 });
    await handleUpdateSelected(failedItems);
  };

  const handleUpdateAll = async (
    translations: LineTitleTranslations | null,
    updateSelected: (items: UpdaterSelectedItem[]) => Promise<UpdateRunSummary>,
  ): Promise<UpdateRunSummary> => {
    if (!translations) return NOT_RUN;

    const allItems: UpdaterSelectedItem[] = [];

    if (translations.subjectLine) {
      Object.entries(translations.subjectLine).forEach(([slug, content]) => {
        // "TRANSLATION NOT FOUND" stays in: the update keeps the current subject and still sets dates/LP
        if (hasNoNewsletter(slug)) return;
        allItems.push({
          slug,
          type: 'subjectLine',
          content,
        });
      });
    }

    if (translations.pageTitle) {
      Object.entries(translations.pageTitle).forEach(([slug, content]) => {
        allItems.push({
          slug,
          type: 'pageTitle',
          content,
        });
      });
    }

    if (allItems.length === 0) {
      console.warn('No items to update');
      return NOT_RUN;
    }

    return updateSelected(allItems);
  };

  return {
    isUpdating,
    updateProgress,
    updateResults,
    updatingSlugs,
    isComplete,
    isActivating,
    activationResults,
    activationProgress,
    handleUpdateSelected,
    handleRetryFailed,
    handleUpdateAll,
    reset: () => {
      setIsUpdating(false);
      setUpdatingSlugs(new Set());
      setIsComplete(false);
      setUpdateProgress({ completed: 0, total: 0 });
      setUpdateResults([]);
      setIsActivating(false);
      setActivationResults([]);
      setActivationProgress({ completed: 0, total: 0 });
    },
  };
};