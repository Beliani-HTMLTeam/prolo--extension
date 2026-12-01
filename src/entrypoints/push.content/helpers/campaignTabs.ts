import { parseCampaignName } from './slugMapper';

/** Which campaign tabs the dropdown shows. */
export type TabFilter = 'week' | 'undated' | 'all';

/** "week" = this many days back and forward from today. */
export const TAB_WEEK_RANGE_DAYS = 7;

export type CampaignTabItem = {
  tab: string;
  /** YYYYMMDD, '' for tabs without a date in the name. */
  date: string;
  isToday: boolean;
};

export type CampaignTabGroups = {
  /** Dated tabs, newest first. */
  dated: CampaignTabItem[];
  /** Tabs without a date, in spreadsheet order. */
  undated: CampaignTabItem[];
  counts: Record<TabFilter, number>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const toYmd = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** Days between a YYYYMMDD date and `today` (negative = in the past). */
const daysFrom = (ymd: string, today: Date): number => {
  const date = new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)));
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((date.getTime() - start.getTime()) / DAY_MS);
};

/**
 * Splits the campaign tabs into dated / undated groups for the dropdown.
 * A non-empty search looks through ALL tabs and ignores the filter.
 */
export function groupCampaignTabs(
  tabs: string[],
  filter: TabFilter,
  search = '',
  today: Date = new Date(),
): CampaignTabGroups {
  const todayYmd = toYmd(today);

  const items = tabs.map((tab, index) => {
    const { date, hasDate } = parseCampaignName(tab);
    return { tab, index, date: hasDate ? date : '', isToday: hasDate && date === todayYmd };
  });

  const isInWeek = (item: { date: string }) =>
    !!item.date && Math.abs(daysFrom(item.date, today)) <= TAB_WEEK_RANGE_DAYS;

  const counts: Record<TabFilter, number> = {
    week: items.filter(isInWeek).length,
    undated: items.filter(item => !item.date).length,
    all: items.length,
  };

  const query = search.trim().toLowerCase();
  const visible = query
    ? items.filter(item => item.tab.toLowerCase().includes(query))
    : items.filter(item => (filter === 'week' ? isInWeek(item) : filter === 'undated' ? !item.date : true));

  const dated = visible
    .filter(item => item.date)
    .sort((a, b) => (a.date === b.date ? a.index - b.index : a.date < b.date ? 1 : -1));
  const undated = visible.filter(item => !item.date);

  const strip = ({ tab, date, isToday }: CampaignTabItem & { index: number }): CampaignTabItem => ({
    tab,
    date,
    isToday,
  });

  return { dated: dated.map(strip), undated: undated.map(strip), counts };
}
