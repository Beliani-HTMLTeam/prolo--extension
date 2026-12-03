import { useCallback, useEffect, useState } from 'react';
import 'sweetalert2/dist/sweetalert2.min.css';
import Overlay from '@/components/overlay/Overlay';
import { OverlayToggleButton } from './components/OverlayToggleButton';
import { PackageCheckButton } from './components/PackageCheckButton';
import { DashboardContent } from './components/DashboardContent';
import { useCampaignPush } from './components/hooks/useCampaignPush';
import { useGenerateCampaign } from './components/hooks/useGenerateCampaign';
import { useSlugSelection } from './components/hooks/useSlugSelection';
import { useCampaignNameAndTranslations } from './components/hooks/useCampaignNameAndTranslations';
import { useCampaignStorage } from './components/hooks/useCampaignStorage';
import { useGeneratingGuard } from './components/hooks/useGeneratingGuard';
import { useAvailableTabs } from './components/hooks/useAvailableTabs';
import { useHideAlertifyLogs } from './components/hooks/useHideAlertifyLogs';
import { useCustomOverrides } from './components/hooks/useCustomOverrides';
import { useCustomDate } from './components/hooks/useCustomDate';
import {
  getAdventUtmCampaign,
  isAdventCampaign,
  generateImageVersion,
  normalizeImageName,
  normalizeImageVersion,
  normalizeUtmCampaign,
  parseCampaignName,
} from './helpers/slugMapper';

const NEWSLETTER_SPREADSHEET =
  'https://docs.google.com/spreadsheets/d/1RcsQspit0B3b3xX1NwZ9RWnUzZrkoVDULu2cnPMZ04U/edit?gid=337547236#gid=337547236';

export default function App() {
  const [visible, setVisible] = useState(true);

  // ---- Domain hooks ----
  useHideAlertifyLogs();

  const generating = useGeneratingGuard(60_000);
  const { availableTabs, isLoadingTabs, tabsError, reloadTabs } = useAvailableTabs();
  const [useOldNewsletterFamily, setUseOldNewsletterFamily] = useState(false);
  const [appendSlugToImage, setAppendSlugToImage] = useState(false);
  const [generatedAppendSlug, setGeneratedAppendSlug] = useState<boolean | null>(null);
  // Global image name override; belongs to one campaign (cleared when the campaign changes).
  const [imageName, setImageName] = useState('');
  const [generatedImageName, setGeneratedImageName] = useState<string | null>(null);
  // Global image ?ver= override: new random value on every page load, so pushes never reuse a cached image.
  const [imageVersion, setImageVersion] = useState(generateImageVersion);
  const [generatedImageVersion, setGeneratedImageVersion] = useState<string | null>(null);
  // Global utm_campaign override; belongs to one campaign (cleared when the campaign changes).
  const [utmCampaign, setUtmCampaign] = useState('');
  const [generatedUtmCampaign, setGeneratedUtmCampaign] = useState<string | null>(null);
  const [oldNewsletterFamilyIds, setOldNewsletterFamilyIds] = useState<Record<string, string>>({});

  const {
    campaign,
    setCampaign,
    campaignVersion,
    bumpVersion,
    chdeTemplateId,
    setChdeTemplateId,
    previewImage,
    setPreviewImage,
  } = useCampaignStorage();

  const {
    campaignName,
    pushTranslations,
    isLoadingTranslations,
    dateWarning,
    checkCampaignNameDate,
    fetchTranslations,
    handleCampaignNameChange,
    clearTranslations,
  } = useCampaignNameAndTranslations(NEWSLETTER_SPREADSHEET);

  const handleSetCampaignName = useCallback(
    (name: string) => {
      setImageName('');
      setUtmCampaign('');
      handleCampaignNameChange(name);
    },
    [handleCampaignNameChange],
  );

  // Clear translations when storage is wiped on mount
  useEffect(() => {
    clearTranslations();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { selectedSlugs, toggleSlugSelection, selectAllSlugs, deselectAllSlugs } = useSlugSelection();

  const {
    customImages,
    customTemplates,
    customLpPaths,
    toggleCustomImage,
    updateCustomImageUrl,
    saveCustomImage,
    toggleCustomTemplate,
    updateCustomTemplateValue,
    saveCustomTemplate,
    toggleCustomLpPath,
    updateCustomLpPath,
    saveCustomLpPath,
    applyOverridesToData,
    addCustomTemplate,
    removeCustomTemplate,
  } = useCustomOverrides(campaign, setCampaign, campaignName, bumpVersion);

  const {
    activeSlug,
    setActiveSlug,
    busySlug,
    isRandomTesting,
    isSendingAll,
    testProgress,
    confirmation,
    closeConfirmation,
    handleTest3Random,
    sendAllProgress,
    handleSendAll,
    handleTestRow,
    handleSendRow,
    showSuccess,
    success,
    closeSuccess
  } = useCampaignPush(campaign);

  const customDate = useCustomDate(campaignName);
  const { markGenerated } = customDate;

  // The Advent tab covers the whole month, so its name always carries 01.12 — the day comes from
  // today, or from the custom date when one is set.
  const adventDay = customDate.isCustomDateActive
    ? parseCampaignName(customDate.effectiveCampaignName).day
    : new Date().getDate();
  // "Advent" preset button is shown only for the Advent campaign tab.
  const adventUtmCampaign = isAdventCampaign(campaignName) ? getAdventUtmCampaign(adventDay) : '';
  const utmCampaignOverride = normalizeUtmCampaign(utmCampaign);

  const handleGenerated = useCallback(
    (info: {
      campaignName: string;
      effectiveCampaignName: string;
      appendSlugToImage: boolean;
      imageName: string;
      imageVersion: string;
      utmCampaign: string;
    }) => {
      markGenerated(info);
      setGeneratedAppendSlug(info.appendSlugToImage);
      setGeneratedImageName(normalizeImageName(info.imageName));
      setGeneratedImageVersion(normalizeImageVersion(info.imageVersion));
      setGeneratedUtmCampaign(normalizeUtmCampaign(info.utmCampaign));
    },
    [markGenerated],
  );

  const isAppendSlugPending = !!campaign && generatedAppendSlug !== null && generatedAppendSlug !== appendSlugToImage;
  const isImageNamePending =
    !!campaign && generatedImageName !== null && generatedImageName !== normalizeImageName(imageName);
  const isImageVersionPending =
    !!campaign && generatedImageVersion !== null && generatedImageVersion !== normalizeImageVersion(imageVersion);
  const isUtmCampaignPending =
    !!campaign && generatedUtmCampaign !== null && generatedUtmCampaign !== utmCampaignOverride;

  const { handleGenerateAllSlugs } = useGenerateCampaign({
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
    useOldNewsletterFamily, // Add this
    oldNewsletterFamilyIds, // Add this
    onShowSuccess: showSuccess,
    effectiveCampaignName: customDate.effectiveCampaignName,
    appendSlugToImage,
    imageName,
    imageVersion,
    utmCampaign: utmCampaignOverride,
    onGenerated: handleGenerated,
  });

  const showOverlay = useCallback(() => setVisible(true), []);
  const hideOverlay = useCallback(() => setVisible(false), []);

  return (
    <>
      {!visible && <OverlayToggleButton onClick={showOverlay} />}
      {!visible && <PackageCheckButton />}
      <Overlay visible={visible}>
        {visible && (
          <DashboardContent
            visible={visible}
            campaign={campaign}
            campaignVersion={campaignVersion}
            activeSlug={activeSlug}
            busySlug={busySlug}
            isRandomTesting={isRandomTesting}
            isSendingAll={isSendingAll}
            campaignName={campaignName}
            chdeTemplateId={chdeTemplateId}
            pushTranslations={pushTranslations}
            selectedSlugs={selectedSlugs}
            previewImage={previewImage}
            customImages={customImages}
            customTemplates={customTemplates}
            customLpPaths={customLpPaths}
            dateWarning={dateWarning}
            isLoadingTranslations={isLoadingTranslations}
            isGenerating={generating.isGenerating}
            isLoadingTabs={isLoadingTabs}
            availableTabs={availableTabs}
            tabsError={tabsError}
            onReloadTabs={reloadTabs}
            appendSlugToImage={appendSlugToImage}
            isAppendSlugPending={isAppendSlugPending}
            onSetAppendSlugToImage={setAppendSlugToImage}
            imageName={imageName}
            isImageNamePending={isImageNamePending}
            onSetImageName={setImageName}
            imageVersion={imageVersion}
            isImageVersionPending={isImageVersionPending}
            onSetImageVersion={setImageVersion}
            utmCampaign={utmCampaign}
            adventUtmCampaign={adventUtmCampaign}
            isUtmCampaignPending={isUtmCampaignPending}
            onSetUtmCampaign={setUtmCampaign}
            onHideOverlay={hideOverlay}
            onSetCampaignName={handleSetCampaignName}
            onSetChdeTemplateId={setChdeTemplateId}
            onGenerateAll={handleGenerateAllSlugs}
            onSelectAll={selectAllSlugs}
            onDeselectAll={deselectAllSlugs}
            onToggleSlug={toggleSlugSelection}
            onSetPreviewImage={setPreviewImage}
            onToggleCustomImage={toggleCustomImage}
            onUpdateCustomImageUrl={updateCustomImageUrl}
            onSaveCustomImage={saveCustomImage}
            onToggleCustomTemplate={toggleCustomTemplate}
            onUpdateCustomTemplateValue={updateCustomTemplateValue}
            onSaveCustomTemplate={saveCustomTemplate}
            onAddCustomTemplate={addCustomTemplate}
            onRemoveCustomTemplate={removeCustomTemplate}
            onToggleCustomLpPath={toggleCustomLpPath}
            onUpdateCustomLpPath={updateCustomLpPath}
            onSaveCustomLpPath={saveCustomLpPath}
            onTest3Random={handleTest3Random}
            onSendAll={handleSendAll}
            onTestRow={handleTestRow}
            onSendRow={handleSendRow}
            testProgress={testProgress}
            closeConfirmation={closeConfirmation}
            confirmation={confirmation}
            sendAllProgress={sendAllProgress}
            useOldNewsletterFamily={useOldNewsletterFamily}
            oldNewsletterFamilyIds={oldNewsletterFamilyIds}
            onUseOldNewsletterFamily={setUseOldNewsletterFamily}
            onOldNewsletterIdsChange={setOldNewsletterFamilyIds}
            closeSuccess={closeSuccess}
            success={success}
            {...customDate.dashboardProps}
          />
        )}
      </Overlay>
    </>
  );
}
