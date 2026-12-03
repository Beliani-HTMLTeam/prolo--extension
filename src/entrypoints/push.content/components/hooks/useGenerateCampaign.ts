import { useCallback } from 'react';
import Swal from 'sweetalert2';

import { generateCampaignData, getAllSlugs, isValidTemplateId } from '../../helpers/slugMapper';
import { showErrorAlert } from '../Alerts';
import { type StoredCampaign, type UseGenerateCampaignProps } from '../../types/push';
import { type FetchTranslationsOptions } from './useCampaignNameAndTranslations';

type GenerateCampaignProps = Omit<UseGenerateCampaignProps, 'fetchTranslations'> & {
  fetchTranslations: (
    name: string,
    options?: FetchTranslationsOptions,
  ) => ReturnType<UseGenerateCampaignProps['fetchTranslations']>;
  /** Campaign name with the custom date applied (from useCustomDate). Defaults to campaignName. */
  effectiveCampaignName?: string;
  appendSlugToImage?: boolean;
  /** Global image file name override ('' = default from the campaign name). */
  imageName?: string;
  /** Global image ?ver= override ('' = version from the campaign name). */
  imageVersion?: string;
  /** utm_campaign override for every click_action ('' = derived from the campaign name). */
  utmCampaign?: string;
  /** Called after a successful generation. */
  onGenerated?: (info: {
    campaignName: string;
    effectiveCampaignName: string;
    appendSlugToImage: boolean;
    imageName: string;
    imageVersion: string;
    utmCampaign: string;
  }) => void;
};

export function useGenerateCampaign({
  campaignName,
  chdeTemplateId,
  selectedSlugs,
  fetchTranslations,
  checkCampaignNameDate,
  applyOverridesToData,
  generating,
  setCampaign,
  setActiveSlug,
  bumpVersion,
  useOldNewsletterFamily = false,
  oldNewsletterFamilyIds = {},
  onShowSuccess,
  effectiveCampaignName,
  appendSlugToImage = false,
  imageName = '',
  imageVersion = '',
  utmCampaign = '',
  onGenerated,
}: GenerateCampaignProps) {
  const handleGenerateAllSlugs = useCallback(async () => {
    if (generating.isGenerating) {
      return;
    }

    if (!campaignName || !campaignName.trim()) {
      await showErrorAlert('Please select a campaign name first.');
      return;
    }

    // Date-dependent data comes from the effective name; translations still use the real tab name.
    const dateSourceName = effectiveCampaignName || campaignName;
    const hasDateOverride = dateSourceName !== campaignName;

    setCampaign(null);
    setActiveSlug(null);
    bumpVersion();

    await browser.storage.local.remove('push_campaign');

    generating.setIsGenerating(true);

    try {
      const result = checkCampaignNameDate(dateSourceName);
      if (result && !result.hasDate) {
        const confirmResult = await Swal.fire({
          icon: 'warning',
          title: 'No Date Found',
          text: `No date found in campaign name. Using today's date: ${result.day}.${result.month}.${result.year}. Continue?`,
          showCancelButton: true,
          confirmButtonText: 'Continue',
          cancelButtonText: 'Cancel',
        });

        if (!confirmResult.isConfirmed) {
          generating.setIsGenerating(false);
          return;
        }
      }

      const translations = await fetchTranslations(campaignName, { skipDateWarning: hasDateOverride });
      if (!translations) {
        await showErrorAlert('Failed to load translations. Please check the campaign name and try again.');
        generating.setIsGenerating(false);
        return;
      }

      if (!isValidTemplateId(chdeTemplateId)) {
        await showErrorAlert('Please enter a valid CHDE template ID (numbers only).');
        generating.setIsGenerating(false);
        return;
      }

      const slugsToUse = selectedSlugs.length > 0 ? selectedSlugs : getAllSlugs();
      let oldIds = undefined;
      if (useOldNewsletterFamily) {
        const filteredIds: Record<string, string> = {};
        if (oldNewsletterFamilyIds.HR?.trim()) {
          filteredIds.HR = oldNewsletterFamilyIds.HR.trim();
        }
        if (oldNewsletterFamilyIds.SI?.trim()) {
          filteredIds.SI = oldNewsletterFamilyIds.SI.trim();
        }
        if (Object.keys(filteredIds).length > 0) {
          oldIds = filteredIds;
        } else {
          console.warn('Old family selected but no IDs provided for HR/SI');
        }
      }

      let campaignData = generateCampaignData(
        slugsToUse,
        chdeTemplateId,
        translations,
        dateSourceName,
        undefined,
        undefined,
        oldIds,
        appendSlugToImage,
        imageName,
        utmCampaign,
        imageVersion,
      );

      campaignData = applyOverridesToData(campaignData);

      if (Object.keys(campaignData).length === 0) {
        await showErrorAlert('No campaign data generated. Please check your configuration.');
        generating.setIsGenerating(false);
        return;
      }

      const stored: StoredCampaign = {
        id: Date.now(),
        title: campaignName || 'Push Campaign',
        data: campaignData,
      };

      await browser.storage.local.set({ push_campaign: stored });
      setCampaign(stored);
      setActiveSlug(null);

      bumpVersion();
      onGenerated?.({
        campaignName,
        effectiveCampaignName: dateSourceName,
        appendSlugToImage,
        imageName,
        imageVersion,
        utmCampaign,
      });

      generating.setIsGenerating(false);

      if (onShowSuccess) {
        await onShowSuccess(
          'Campaign Generated!',
          `Generated ${Object.keys(campaignData).length} rows with template ID ${chdeTemplateId}`,
        );
      }
    } catch (error) {
      console.error('Error generating campaign:', error);
      await showErrorAlert('An error occurred while generating the campaign.');
      generating.setIsGenerating(false);
    }
  }, [
    campaignName,
    chdeTemplateId,
    selectedSlugs,
    fetchTranslations,
    checkCampaignNameDate,
    applyOverridesToData,
    generating,
    setCampaign,
    setActiveSlug,
    bumpVersion,
    useOldNewsletterFamily,
    oldNewsletterFamilyIds,
    effectiveCampaignName,
    appendSlugToImage,
    imageName,
    imageVersion,
    utmCampaign,
    onGenerated,
    onShowSuccess,
  ]);

  return { handleGenerateAllSlugs };
}
