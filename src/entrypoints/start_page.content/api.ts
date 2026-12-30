import pLimit from 'p-limit';
import { config } from '@/config/prolo';
import type { Board, BoardIssue } from './model';

type ListResponse = {
  issue_list?: BoardIssue[] | null;
  issue_pagination?: { per_page?: number | string; total?: number | string };
  issue_boards?: Record<string, { name: string; inactive: string }>;
};

const PAGE_CONCURRENCY = 4;

async function fetchPage(boardId: string, page: number, signal: AbortSignal): Promise<ListResponse> {
  const params = new URLSearchParams({ status: 'open', setting_view: '1', issue_board: boardId, page: String(page) });
  const response = await fetch(`${window.location.origin}${config.paths.issueLogList}?${params}`, {
    credentials: 'same-origin',
    signal,
  });
  if (!response.ok) throw new Error(`Issues could not be loaded (HTTP ${response.status}).`);
  try {
    return (await response.json()) as ListResponse;
  } catch (error) {
    if (signal.aborted) throw error;
    // a login page instead of JSON
    throw new Error('Issues could not be loaded. Your session may have expired, reload the page.');
  }
}

/** All open issues of a board (the endpoint returns 50 per page) and the list of active boards. */
export async function fetchBoard(boardId: string, signal: AbortSignal) {
  const first = await fetchPage(boardId, 1, signal);
  const perPage = Number(first.issue_pagination?.per_page) || 50;
  const pageCount = Math.ceil((Number(first.issue_pagination?.total) || 0) / perPage);

  const limit = pLimit(PAGE_CONCURRENCY);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pageCount - 1) }, (_, i) => limit(() => fetchPage(boardId, i + 2, signal))),
  );

  // an issue can move to another page while the pages load
  const issues = new Map([first, ...rest].flatMap(page => page.issue_list ?? []).map(issue => [issue.id, issue]));
  const boards: Board[] = Object.entries(first.issue_boards ?? {})
    .filter(([, board]) => board.inactive !== '1')
    .map(([id, board]) => ({ id, name: board.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { issues: [...issues.values()], boards };
}
