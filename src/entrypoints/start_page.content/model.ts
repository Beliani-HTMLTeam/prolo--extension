import { extractIssueLinks } from '@/entrypoints/issue.content/api/issueLinks';
import { parseIssueInfo } from '@/entrypoints/issue.content/api/issueParsing';
import type { ChecklistApiChecklist, IssueListItem } from '@/entrypoints/issue.content/lib/types';

/** Issue as returned by `/api/issueLog/list/?setting_view=1` (only the fields the start page uses). */
export type BoardIssue = IssueListItem & {
  solving_resp_username?: string;
  issue_priority?: string;
  issue_board_column?: string;
  issue_board_column_ordering?: string;
  last_comment_added_date?: string | null;
  last_comment_added_name?: string | null;
  /** 1 = the account may not see this issue: the server sends little more than its id (no text, status or dates). */
  no_access?: number | string;
};

export const isRestricted = (issue: BoardIssue): boolean =>
  Number(issue.no_access) === 1 || typeof issue.issue !== 'string';

export type Board = { id: string; name: string };

export type IssueKind = 'sunday' | 'newsletter' | 'banners' | 'cgb';

/** Issue types that decide the kind, first match wins (a Sunday issue is a newsletter issue too). */
export const ISSUE_KINDS: { kind: IssueKind; typeId: string; label: string }[] = [
  { kind: 'sunday', typeId: '1238', label: 'Sunday' },
  { kind: 'newsletter', typeId: '1197', label: 'Newsletter' },
  { kind: 'banners', typeId: '1192', label: 'Banners' },
  { kind: 'cgb', typeId: '1203', label: 'CGB' },
];

/** Login → id of the personal issue type ("HTML Kamil K.") that marks an issue as theirs. */
const PERSONAL_TYPE_IDS: Record<string, string> = {
  KrBiranowski: '2150',
  KaKazaniecki: '1193',
  DmyKrapyvianskyi: '1910',
  JaGajowiecki: '1989',
  RKobus: '1204',
};

const COLUMN_ORDER = [
  'CAMPAIGN HTML',
  'HTML TASKS',
  'CENTRAL GRID BANNERS',
  'CAMPAIGN GRAPHICS',
  'CAMPAIGNS',
  'GRAPHIC OTHER TASKS',
  'PERFORMANCE MARKETING',
];

const hasType = (issue: BoardIssue, typeId: string) => !!issue.issue_type?.some(type => String(type.id) === typeId);

export const getIssueKind = (issue: BoardIssue) => ISSUE_KINDS.find(({ typeId }) => hasType(issue, typeId));

export const isMyIssue = (issue: BoardIssue, username: string): boolean => {
  if (issue.solving_resp_username === username) return true;
  const typeId = PERSONAL_TYPE_IDS[username];
  return !!typeId && hasType(issue, typeId);
};

/** First line is the title, the rest (usually "SL: …") goes below it. */
export const splitIssueText = (text: string) => {
  const [title = '', ...rest] = text.trim().split('\n');
  return { title: title.trim(), subtitle: rest.join(' ').replace(/\s+/g, ' ').trim() };
};

export type BoardColumn = { id: string; title: string; issues: BoardIssue[] };

export const groupByColumn = (issues: readonly BoardIssue[]): BoardColumn[] => {
  const columns = new Map<string, BoardColumn>();
  for (const issue of issues) {
    const id = issue.issue_board_column ?? '';
    const column = columns.get(id) ?? { id, title: issue.issue_board_column_name?.trim() || 'No column', issues: [] };
    column.issues.push(issue);
    columns.set(id, column);
  }

  const rank = ({ title }: BoardColumn) => {
    const index = COLUMN_ORDER.indexOf(title.toUpperCase());
    return index === -1 ? COLUMN_ORDER.length : index;
  };
  const position = (issue: BoardIssue) => Number(issue.issue_board_column_ordering ?? 0);

  return [...columns.values()]
    .map(column => ({ ...column, issues: column.issues.toSorted((a, b) => position(a) - position(b)) }))
    .sort((a, b) => rank(a) - rank(b) || Number(a.id) - Number(b.id) || a.title.localeCompare(b.title));
};

export type IssueFilter = { query: string; mineOnly: boolean; solver: string; kind: IssueKind | '' };

export const filterIssues = (issues: readonly BoardIssue[], filter: IssueFilter, username: string): BoardIssue[] => {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return issues.filter(issue => {
    if (filter.mineOnly && !isMyIssue(issue, username)) return false;
    if (filter.solver && issue.solving_resp_username !== filter.solver) return false;
    if (filter.kind && getIssueKind(issue)?.kind !== filter.kind) return false;
    const text = `${issue.id} ${issue.issue ?? ''} ${issue.solving_user_name ?? ''}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
};

/** People solving something on the board, sorted by name. */
export const getSolvers = (issues: readonly BoardIssue[]) => {
  const names = new Map<string, string>();
  for (const { solving_resp_username: login, solving_user_name: name } of issues) {
    if (login) names.set(login, name || login);
  }
  return [...names].map(([login, name]) => ({ login, name })).sort((a, b) => a.name.localeCompare(b.name));
};

/** Send / publish day from the title, else the due date field. */
export const getIssueDate = (issue: BoardIssue): Date | null => {
  const { issueDate, dueDate } = parseIssueInfo(issue);
  if (issueDate) {
    const [year, month, day] = issueDate.split('.').map(Number);
    return new Date(year, month - 1, day);
  }
  // CGB titles have a two-digit year: "CGB - 4.01.27"
  const short = splitIssueText(issue.issue).title.match(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{2})(?![\d.])/);
  if (short && Number(short[2]) <= 12) return new Date(2000 + Number(short[3]), Number(short[2]) - 1, Number(short[1]));
  return dueDate;
};

export const daysFromToday = (date: Date, now = new Date()) =>
  Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86_400_000,
  );

const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export const formatDays = (days: number) => relativeTime.format(days, 'day');

/** Server timestamps look like `2026-12-29 15:39:48`. */
export const parseServerDate = (value?: string | null): Date | null => {
  if (!value) return null;
  const date = new Date(value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatAgo = (date: Date, now = new Date()): string => {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (24 * 60))}d`;
};

const LINK_BUTTONS: { label: string; icon?: string; color?: string; name: RegExp }[] = [
  { label: 'Dropbox', icon: 'logos:dropbox', name: /dropbox/i },
  {
    label: 'Translation spreadsheet',
    icon: 'mdi:google-spreadsheet',
    color: '#0f9c57',
    name: /translation spreadsheet/i,
  },
  { label: 'Figma', icon: 'logos:figma', name: /figma/i },
  { label: 'SA details', name: /sa details/i },
];

/** One button per link type; unfilled fields ("---") have no url and give no button. */
export const getLinkButtons = (issue: BoardIssue) => {
  const links = extractIssueLinks(issue).filter(({ url }) => /^https?:\/\//i.test(url));
  return LINK_BUTTONS.flatMap(({ label, icon, color, name }) => {
    const link = links.find(candidate => name.test(candidate.name));
    return link ? [{ label, icon, color, url: link.url }] : [];
  });
};

export type CheckGroup = { missing: string[]; total: number };

export type ChecklistSummary = {
  translations: CheckGroup | null;
  /** "All translations done" sign-off checklist: null = the issue has none. */
  translationsConfirmed: boolean | null;
  approvals: CheckGroup | null;
};

const SIGN_OFF_TITLE = /^\s*all translations done/i;

/** Merges checklists by shop: with A/B lists a shop is done only when it is ticked in each of them. */
const mergeCheckpoints = (lists: ChecklistApiChecklist[]): CheckGroup | null => {
  const done = new Map<string, boolean>();
  for (const { checkpoints } of lists) {
    for (const checkpoint of checkpoints ?? []) {
      const shop = checkpoint.description.trim().split(/\s+/)[0];
      if (shop) done.set(shop, (done.get(shop) ?? true) && checkpoint.done === '1');
    }
  }
  if (done.size === 0) return null;
  return { missing: [...done].filter(([, isDone]) => !isDone).map(([shop]) => shop), total: done.size };
};

export const summarizeChecklists = (checklists: ChecklistApiChecklist[]): ChecklistSummary => {
  const titled = (pattern: RegExp) => checklists.filter(({ title }) => pattern.test(title ?? ''));
  const signOff = titled(SIGN_OFF_TITLE).flatMap(({ checkpoints }) => checkpoints ?? []);
  return {
    translations: mergeCheckpoints(titled(/translations/i).filter(({ title }) => !SIGN_OFF_TITLE.test(title))),
    translationsConfirmed: signOff.length > 0 ? signOff.every(({ done }) => done === '1') : null,
    approvals: mergeCheckpoints(titled(/newsletter testing approved/i)),
  };
};

/** Issue id → date of the newest comment already seen. */
export type SeenComments = Record<string, string>;

/**
 * Keeps the seen dates of issues still on the board. An issue met for the first time, or whose newest comment
 * is my own, counts as read.
 */
export const updateSeen = (seen: SeenComments, issues: readonly BoardIssue[], myName: string): SeenComments =>
  Object.fromEntries(
    issues.map(issue => {
      const latest = issue.last_comment_added_date ?? '';
      const isMine = !!myName && issue.last_comment_added_name === myName;
      return [issue.id, isMine ? latest : (seen[issue.id] ?? latest)];
    }),
  );

export const hasUnread = (issue: BoardIssue, seen: SeenComments) =>
  seen[issue.id] !== undefined && (issue.last_comment_added_date ?? '') > seen[issue.id];
