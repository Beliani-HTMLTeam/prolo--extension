import { Icon } from '@iconify/react';
import { memo, useMemo, useState } from 'react';
import {
  type CampaignTabItem,
  groupCampaignTabs,
  TAB_WEEK_RANGE_DAYS,
  type TabFilter,
} from '../helpers/campaignTabs';
import { type CustomDateProps, formatIsoDate } from '../helpers/customDate';
import {
  generateImageUrl,
  generateImageVersion,
  generateLpPath,
  getDefaultImageName,
  getUtmCampaign,
  normalizeImageName,
  normalizeImageVersion,
  normalizeUtmCampaign,
  parseCampaignName,
} from '../helpers/slugMapper';
import styles from '../push.module.scss';
import { type CampaignSelectorProps } from '../types/push';

const TAB_FILTERS: { value: TabFilter; label: string; title: string }[] = [
  {
    value: 'week',
    label: `±${TAB_WEEK_RANGE_DAYS} days`,
    title: `Campaigns dated up to ${TAB_WEEK_RANGE_DAYS} days back or forward`,
  },
  { value: 'undated', label: 'No date', title: 'Campaigns without a date in the name (e.g. AdventPush_Deal)' },
  { value: 'all', label: 'All', title: 'All campaigns' },
];

type Props = CampaignSelectorProps &
  CustomDateProps & {
    /** Disables the date field while generating. */
    isGenerating?: boolean;
  };

export const CampaignSelector = memo(
  ({
    campaignName,
    availableTabs,
    isLoadingTabs,
    isLoadingTranslations,
    dateWarning,
    tabsError = null,
    onReloadTabs,
    appendSlugToImage = false,
    isAppendSlugPending = false,
    onSetAppendSlugToImage,
    imageName = '',
    isImageNamePending = false,
    onSetImageName,
    imageVersion = '',
    isImageVersionPending = false,
    onSetImageVersion,
    utmCampaign = '',
    adventUtmCampaign = '',
    isUtmCampaignPending = false,
    onSetUtmCampaign,
    onSetCampaignName,
    isGenerating = false,
    customDate = '',
    effectiveCampaignName,
    isCustomDateActive = false,
    isCustomDatePending = false,
    customDateError = null,
    onSetCustomDate,
    onClearCustomDate,
  }: Props) => {
    // Everything shown here follows the date that will actually be used.
    const sourceName = effectiveCampaignName || campaignName;

    const meta = useMemo(() => {
      if (!sourceName) return null;
      const parsed = parseCampaignName(sourceName);
      if (!parsed) return null;
      return {
        parsed,
        imageUrl: generateImageUrl(sourceName, appendSlugToImage ? '{slug}' : '', imageName, imageVersion),
        defaultImageName: getDefaultImageName(sourceName),
        lpPath: generateLpPath(sourceName),
      };
    }, [sourceName, appendSlugToImage, imageName, imageVersion]);

    const isImageNameActive = !!normalizeImageName(imageName);
    const isImageVersionActive = !!normalizeImageVersion(imageVersion);

    // utm_campaign doesn't depend on the date, so it follows the real tab name.
    const defaultUtmCampaign = useMemo(() => (campaignName ? getUtmCampaign(campaignName) : ''), [campaignName]);
    const isUtmCampaignActive = !!normalizeUtmCampaign(utmCampaign);
    const shownUtmCampaign = normalizeUtmCampaign(utmCampaign) || defaultUtmCampaign;

    const [tabFilter, setTabFilter] = useState<TabFilter>('week');
    const [tabSearch, setTabSearch] = useState('');

    const tabGroups = useMemo(
      () => groupCampaignTabs(availableTabs, tabFilter, tabSearch),
      [availableTabs, tabFilter, tabSearch],
    );
    const isSearching = !!tabSearch.trim();
    const visibleTabCount = tabGroups.dated.length + tabGroups.undated.length;
    // The selected campaign stays in the list even when the filter hides it (else the select shows nothing).
    const isSelectedHidden =
      !!campaignName &&
      !tabGroups.dated.some(item => item.tab === campaignName) &&
      !tabGroups.undated.some(item => item.tab === campaignName);
    const useOptGroups = tabGroups.dated.length > 0 && tabGroups.undated.length > 0;

    const showDateField = !!campaignName && !!onSetCustomDate;
    const isBusy = isGenerating || isLoadingTranslations;
    const hasTabs = availableTabs.length > 0;
    const showRetry = !!onReloadTabs && !hasTabs && (isLoadingTabs || !!tabsError);

    const placeholder = isLoadingTabs
      ? 'Loading campaigns...'
      : !hasTabs
        ? 'No campaigns loaded'
        : visibleTabCount === 0
          ? 'No campaigns match'
          : `Select a campaign (${visibleTabCount})`;

    const renderTabOption = ({ tab, isToday }: CampaignTabItem) => (
      <option key={tab} value={tab} className={isToday ? styles.todayOption : undefined}>
        {isToday ? `${tab} (today)` : tab}
      </option>
    );

    const exampleImageName = `pl${normalizeImageName(imageName) || meta?.defaultImageName || 'YYYYMMDDpush'}.png`;

    return (
      <div className={styles.fieldGroup}>
        <label htmlFor="push-campaign-select">Campaign Name:</label>
        {hasTabs && (
          <div className={styles.tabFilterBar}>
            <input
              type="search"
              value={tabSearch}
              onChange={e => setTabSearch(e.target.value)}
              placeholder="Search all campaigns..."
              className={styles.inputSmall}
              aria-label="Search campaigns"
            />
            <div className={styles.tabFilterChips} role="group" aria-label="Campaign filter">
              {TAB_FILTERS.map(({ value, label, title }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setTabFilter(value);
                    setTabSearch('');
                  }}
                  className={`${styles.tabFilterChip} ${!isSearching && tabFilter === value ? styles.tabFilterChipActive : ''}`}
                  aria-pressed={!isSearching && tabFilter === value}
                  title={title}
                >
                  {label} <span className={styles.tabFilterCount}>{tabGroups.counts[value]}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className={styles.campaignSelectRow}>
          <select
            id="push-campaign-select"
            value={campaignName}
            onChange={e => onSetCampaignName(e.target.value)}
            className={styles.select}
            disabled={!hasTabs || isLoadingTabs}
            aria-busy={isLoadingTabs}
          >
            <option value="">{placeholder}</option>
            {isSelectedHidden && <option value={campaignName}>{campaignName}</option>}
            {useOptGroups ? (
              <>
                <optgroup label="With date">{tabGroups.dated.map(renderTabOption)}</optgroup>
                <optgroup label="No date">{tabGroups.undated.map(renderTabOption)}</optgroup>
              </>
            ) : (
              [...tabGroups.dated, ...tabGroups.undated].map(renderTabOption)
            )}
          </select>
          {showRetry && (
            <button
              type="button"
              onClick={onReloadTabs}
              className={`${styles.retryButton} ${tabsError && !isLoadingTabs ? styles.retryButtonError : ''}`}
              title={isLoadingTabs ? 'Loading campaigns...' : 'Retry loading campaigns'}
              aria-label={isLoadingTabs ? 'Loading campaigns' : 'Retry loading campaigns'}
              disabled={isLoadingTabs}
            >
              <Icon
                icon="lucide:refresh-cw"
                width="16"
                height="16"
                className={isLoadingTabs ? styles.spinning : undefined}
              />
            </button>
          )}
        </div>

        {tabsError && !isLoadingTabs && (
          <div className={styles.tabsError} role="alert">
            <Icon icon="lucide:circle-alert" width="14" height="14" />
            <span>{tabsError} Click the retry button to try again.</span>
          </div>
        )}

        {onSetAppendSlugToImage && (
          <label className={styles.appendSlugRow}>
            <input
              type="checkbox"
              checked={appendSlugToImage}
              onChange={e => onSetAppendSlugToImage(e.target.checked)}
              disabled={isBusy}
            />
            <span>Append slug to image name</span>
            <span className={styles.appendSlugHint}>e.g. {exampleImageName}</span>
          </label>
        )}
        {isAppendSlugPending && (
          <div className={styles.dateWarning}>Image name option changed — click "Generate All" to apply it.</div>
        )}

        {campaignName && onSetImageName && (
          <div className={styles.customDateRow}>
            <label className={styles.customDateLabel} htmlFor="push-image-name">
              Image name:
            </label>
            <input
              id="push-image-name"
              type="text"
              value={imageName}
              onChange={e => onSetImageName(e.target.value)}
              placeholder={meta?.defaultImageName ?? 'YYYYMMDDpush'}
              title="Overrides the image file name for all slugs. Leave empty to use the name from the campaign."
              className={styles.inputSmall}
              disabled={isBusy}
            />
            {imageName && (
              <button
                type="button"
                onClick={() => onSetImageName('')}
                className={styles.iconCancel}
                title="Reset to the image name from the campaign name"
                disabled={isBusy}
              >
                ✕
              </button>
            )}
          </div>
        )}
        {isImageNamePending && (
          <div className={styles.dateWarning}>Image name changed — click "Generate All" to apply it.</div>
        )}

        {campaignName && onSetImageVersion && (
          <div className={styles.customDateRow}>
            <label className={styles.customDateLabel} htmlFor="push-image-version">
              Image version:
            </label>
            <input
              id="push-image-version"
              type="text"
              value={imageVersion}
              onChange={e => onSetImageVersion(e.target.value)}
              placeholder={meta?.parsed.version ?? '1'}
              title="?ver= of every image URL. A new random value is set on every page load. Leave empty to use the version from the campaign name."
              className={styles.inputSmall}
              disabled={isBusy}
            />
            <button
              type="button"
              onClick={() => onSetImageVersion(generateImageVersion())}
              className={styles.presetButton}
              title="New random 5-digit version"
              disabled={isBusy}
            >
              Random
            </button>
            {imageVersion && (
              <button
                type="button"
                onClick={() => onSetImageVersion('')}
                className={styles.iconCancel}
                title="Reset to the version from the campaign name"
                disabled={isBusy}
              >
                ✕
              </button>
            )}
          </div>
        )}
        {isImageVersionPending && (
          <div className={styles.dateWarning}>Image version changed — click "Generate All" to apply it.</div>
        )}

        {campaignName && onSetUtmCampaign && (
          <div className={styles.customDateRow}>
            <label className={styles.customDateLabel} htmlFor="push-utm-campaign">
              UTM campaign:
            </label>
            <input
              id="push-utm-campaign"
              type="text"
              value={utmCampaign}
              onChange={e => onSetUtmCampaign(e.target.value)}
              placeholder={defaultUtmCampaign}
              title="Overrides utm_campaign in every click_action. Leave empty to use the one from the campaign name."
              className={styles.inputSmall}
              disabled={isBusy}
            />
            {adventUtmCampaign && (
              <button
                type="button"
                onClick={() => onSetUtmCampaign(adventUtmCampaign)}
                className={styles.presetButton}
                title={`Set utm_campaign=${adventUtmCampaign} (today's day, or the custom date if set)`}
                disabled={isBusy || utmCampaign === adventUtmCampaign}
              >
                Advent
              </button>
            )}
            {utmCampaign && (
              <button
                type="button"
                onClick={() => onSetUtmCampaign('')}
                className={styles.iconCancel}
                title="Reset to the utm_campaign from the campaign name"
                disabled={isBusy}
              >
                ✕
              </button>
            )}
          </div>
        )}
        {isUtmCampaignPending && (
          <div className={styles.dateWarning}>UTM campaign changed — click "Generate All" to apply it.</div>
        )}

        {showDateField && (
          <div className={styles.customDateRow}>
            <label className={styles.customDateLabel} htmlFor="push-custom-date">
              Custom date:
            </label>
            <input
              id="push-custom-date"
              type="date"
              value={customDate}
              onChange={e => onSetCustomDate?.(e.target.value)}
              className={styles.inputSmall}
              disabled={isBusy}
            />
            {customDate && (
              <button
                type="button"
                onClick={onClearCustomDate}
                className={styles.iconCancel}
                title="Reset to the date from the campaign name"
                disabled={isBusy}
              >
                ✕
              </button>
            )}
          </div>
        )}

        {customDateError && <div className={styles.dateWarning}>{customDateError}</div>}
        {isCustomDatePending && (
          <div className={styles.dateWarning}>Date changed — click "Generate All" to apply it.</div>
        )}

        {/* The "no date in name" warning is irrelevant once a custom date is in use. */}
        {dateWarning && !isCustomDateActive && <div className={styles.dateWarning}>{dateWarning}</div>}

        {meta && (
          <div className={styles.metaRowInfo}>
            <span>
              Date: {meta.parsed.date}
              {isCustomDateActive && (
                <span className={styles.customDateBadge} title={`Overridden: ${formatIsoDate(customDate)}`}>
                  custom
                </span>
              )}
            </span>
            <span>
              Version: {normalizeImageVersion(imageVersion) || meta.parsed.version}
              {isImageVersionActive && <span className={styles.customDateBadge}>custom</span>}
            </span>
            <span>LP Path: {meta.lpPath}</span>
            <span className={styles.metaWide}>
              Image: {meta.imageUrl}
              {isImageNameActive && <span className={styles.customDateBadge}>custom</span>}
            </span>
            <span className={styles.metaWide}>
              UTM campaign: {shownUtmCampaign}
              {isUtmCampaignActive && <span className={styles.customDateBadge}>custom</span>}
            </span>
            {!meta.parsed.hasDate && <span>No date in name</span>}
          </div>
        )}
        {isLoadingTranslations && <div className={styles.loadingIndicator}>Loading translations...</div>}
      </div>
    );
  },
);

CampaignSelector.displayName = 'CampaignSelector';
