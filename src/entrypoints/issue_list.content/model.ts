import type { BoardIssue } from '@/entrypoints/start_page.content/model';

/** Issue of `/api/issueLog/list/?setting_view=1` (only the fields this page uses). */
export type ListIssue = BoardIssue & {
  added_person?: string;
  /** Responsible user. */
  user_name?: string;
  department_name?: string;
  issue_board?: string;
  issue_board_name?: string;
  allow_change_priority?: boolean;
  days_passed?: string;
  /** 1 = the account may not see this issue: the server sends little more than its id (no text, status or dates). */
  no_access?: number | string;
};

export const isRestricted = (issue: ListIssue): boolean =>
  Number(issue.no_access) === 1 || typeof issue.issue !== 'string';

export type BoardColumn = { id: string; name: string };
export type ColumnGroup = BoardColumn & { issues: ListIssue[]; droppable: boolean };

/** Fills the short issues of the board answer with the fields of the list answer; order and issues stay the board's. */
export const addDetails = (issues: readonly ListIssue[], details: readonly ListIssue[]): ListIssue[] => {
  const byId = new Map(details.map(issue => [issue.id, issue]));
  return issues.map(issue => ({ ...issue, ...byId.get(issue.id) }));
};

/** Puts the issues into the board's columns; issues of an unknown (e.g. inactive) column get their own at the end. */
export const groupIntoColumns = (issues: readonly ListIssue[], columns: readonly BoardColumn[]): ColumnGroup[] => {
  const groups = new Map<string, ColumnGroup>(
    columns.map(column => [column.id, { ...column, issues: [], droppable: true }]),
  );
  for (const issue of issues) {
    const id = issue.issue_board_column ?? '';
    let group = groups.get(id);
    if (!group) {
      group = { id, name: issue.issue_board_column_name?.trim() || 'No column', issues: [], droppable: false };
      groups.set(id, group);
    }
    group.issues.push(issue);
  }
  return [...groups.values()];
};

/**
 * Order of a column after a card is dropped before `beforeId` (null = at the end, undefined = at the top).
 * `columnIds` has to be the column's whole custom order: ids missing here would keep their old positions.
 */
export const insertIntoOrder = (
  columnIds: readonly string[],
  issueId: string,
  beforeId: string | null | undefined,
): string[] => {
  const rest = columnIds.filter(id => id !== issueId);
  if (beforeId === undefined) return [issueId, ...rest];
  const index = beforeId === null ? -1 : rest.indexOf(beforeId);
  return index === -1 ? [...rest, issueId] : [...rest.slice(0, index), issueId, ...rest.slice(index)];
};

/** `2 pages` → [1, 2]; long lists are cut around the current page, null = gap. */
export const getPageButtons = (page: number, pageCount: number): (number | null)[] => {
  const pages = [1, page - 1, page, page + 1, pageCount].filter(value => value >= 1 && value <= pageCount);
  const unique = [...new Set(pages)].sort((a, b) => a - b);
  return unique.flatMap((value, index) => {
    const gap = index > 0 ? value - unique[index - 1] : 1;
    if (gap === 2) return [value - 1, value];
    return gap > 2 ? [null, value] : [value];
  });
};

/** Server answers of write calls differ; `success: false` or an `error` is a refusal in all of them. */
export const getRefusal = (body: string): string | null => {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    // some js_backend functions answer with plain text; the login page is html
    return /<form[^>]*login|name=["']password/i.test(body) ? 'Your session has expired. Reload the page.' : null;
  }
  if (!data || typeof data !== 'object') return null;
  const { success, error, message, msg } = data as Record<string, unknown>;
  if (success !== false && !error) return null;
  const text = [error, message, msg].find(value => typeof value === 'string' && value.trim());
  return typeof text === 'string' ? text : 'Prologistics refused the change.';
};
