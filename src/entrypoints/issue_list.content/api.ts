import pLimit from 'p-limit';
import { config } from '@/config/prolo';
import { toApiParams, type Query, type SavedFilter } from './filters';
import { addDetails, getRefusal, type BoardColumn, type ListIssue } from './model';

const API = {
  options: '/api/filtersOptions/',
  boardColumns: '/api/issueLog/getIssueBoardColumns/',
  typeFields: '/api/issueLog/issueTypeFieldlist/',
  changeSolver: '/api/issueLog/changeMassSolvingResponsible',
  changePriority: '/api/issueLog/changeIssuePriority/',
  changeStatus: '/api/issueLog/changeIssueStatus',
  changeColumn: '/api/issueLog/changeIssuelogBoardColumn/',
  saveFilter: '/api/issueLog/saveFilterSettings/',
  backend: '/js_backend.php',
};

const url = (path: string, params: URLSearchParams) => `${window.location.origin}${path}?${params}`;

async function getJson<T>(path: string, params: URLSearchParams, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url(path, params), { credentials: 'same-origin', signal });
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  try {
    return (await response.json()) as T;
  } catch (error) {
    if (signal?.aborted) throw error;
    // a login page instead of JSON
    throw new Error('The answer could not be read. Your session may have expired, reload the page.');
  }
}

/** The native page sends its changes as GET requests too, except the board move. */
async function send(request: Promise<Response>): Promise<string> {
  const response = await request;
  if (!response.ok) throw new Error(`Prologistics answered with an error (HTTP ${response.status}).`);
  const body = await response.text();
  const refusal = getRefusal(body);
  if (refusal) throw new Error(refusal);
  return body;
}

const sendGet = (path: string, params: URLSearchParams) =>
  send(fetch(url(path, params), { credentials: 'same-origin' }));

type ListResponse = {
  issue_list?: ListIssue[] | null;
  issue_pagination?: { per_page?: number | string; total?: number | string };
};

export type IssuePage = { issues: ListIssue[]; total: number; pageCount: number };

async function fetchPage(params: URLSearchParams, signal?: AbortSignal): Promise<IssuePage> {
  const data = await getJson<ListResponse>(config.paths.issueLogList, params, signal);
  const total = Number(data.issue_pagination?.total) || 0;
  const perPage = Number(data.issue_pagination?.per_page) || 50;
  return { issues: data.issue_list ?? [], total, pageCount: Math.max(1, Math.ceil(total / perPage)) };
}

/**
 * `view_type=board` answers without the solving user, comments and additional fields, `view_type=list` ignores
 * `board_sort`. So a board needs both: the order from the first, the details from the second.
 */
export async function fetchIssues(query: Query, signal?: AbortSignal): Promise<IssuePage> {
  const params = toApiParams(query);
  if (query.view === 'list') return fetchPage(params, signal);
  const detailParams = new URLSearchParams(params);
  detailParams.set('view_type', 'list');
  const [board, details] = await Promise.all([fetchPage(params, signal), fetchPage(detailParams, signal)]);
  return { ...board, issues: addDetails(board.issues, details.issues) };
}

/** One issue as saved on the server. Here `issue_priority` is the priority's id, not its name. */
export async function fetchIssue(id: string): Promise<ListIssue | null> {
  const params = new URLSearchParams({ page_id: id, show_with_inactive: '1' });
  const data = await getJson<ListResponse>(config.paths.issueLogList, params);
  return data.issue_list?.find(issue => issue.id === id) ?? null;
}

export const fetchOptions = async (types: readonly string[]): Promise<Record<string, unknown>> => {
  const params = new URLSearchParams(types.map(type => ['type[]', type]));
  const data = await getJson<Record<string, unknown>>(API.options, params);
  return (data.options as Record<string, unknown> | undefined) ?? data;
};

export async function fetchBoardColumns(boardId: string): Promise<BoardColumn[]> {
  const params = new URLSearchParams({ board_id: boardId, inactive: '0' });
  const data = await getJson<{ issue_board_columns?: (BoardColumn & { ordering?: string })[] }>(
    API.boardColumns,
    params,
  );
  return (data.issue_board_columns ?? [])
    .toSorted((a, b) => Number(a.ordering ?? 0) - Number(b.ordering ?? 0))
    .map(({ id, name }) => ({ id: String(id), name: name.trim() }));
}

/** Tags with mandatory extra fields: a new issue with them can only be added on the classic page. */
export async function fetchTagsWithRequiredFields(): Promise<Set<string>> {
  const params = new URLSearchParams({ inactive: '0', show_in_popup: '1' });
  const data = await getJson<{ fieldlist?: { obligatory?: string; issue_types?: { id: string }[] }[] }>(
    API.typeFields,
    params,
  );
  return new Set(
    (data.fieldlist ?? [])
      .filter(field => String(field.obligatory) === '1')
      .flatMap(field => (field.issue_types ?? []).map(({ id }) => String(id))),
  );
}

const writeLimit = pLimit(4);

/**
 * Reads the issues back after a change: the server can answer 200 and still ignore it (missing rights).
 * Returns the ids that do not have the new value.
 */
async function findUnchanged(ids: readonly string[], isChanged: (issue: ListIssue) => boolean): Promise<string[]> {
  const results = await Promise.all(
    ids.map(id =>
      writeLimit(async () => {
        const issue = await fetchIssue(id);
        return issue && isChanged(issue) ? [] : [id];
      }),
    ),
  );
  return results.flat();
}

export async function changeSolver(ids: readonly string[], login: string, name: string) {
  const params = new URLSearchParams(ids.map(id => ['issue_id[]', id]));
  params.set('solving_resp_person', login);
  params.set('username', name);
  await sendGet(API.changeSolver, params);
  return findUnchanged(ids, issue => issue.solving_resp_username === login);
}

export async function changePriority(ids: readonly string[], priorityId: string) {
  await Promise.all(
    ids.map(id =>
      writeLimit(() => sendGet(API.changePriority, new URLSearchParams({ page_id: id, issue_priority: priorityId }))),
    ),
  );
  return findUnchanged(ids, issue => String(issue.issue_priority) === priorityId);
}

export async function changeStatus(ids: readonly string[], status: 'open' | 'close') {
  const params = new URLSearchParams(ids.map(id => ['issue_id[]', id]));
  params.set('issue_status', status);
  await sendGet(API.changeStatus, params);
  return findUnchanged(ids, issue => issue.status === status);
}

/** All open issues of a column in their custom order, whatever filters are on. */
export async function fetchColumnOrder(boardId: string, columnId: string): Promise<string[]> {
  const { issues } = await fetchPage(
    toApiParams({
      filters: { status: ['open'], issue_board: [boardId], issue_board_column: [columnId] },
      view: 'board',
      sort: 'custom',
      page: 1,
    }),
  );
  const position = (issue: ListIssue) => Number(issue.issue_board_column_ordering ?? 0);
  return issues.toSorted((a, b) => position(a) - position(b)).map(({ id }) => id);
}

export async function moveIssue(id: string, boardId: string, columnId: string, order: readonly string[]) {
  const body = new URLSearchParams({ issue_id: id, board_column_id: columnId, board_id: boardId });
  order.forEach((issueId, index) => body.set(`issue_ordering[${issueId}]`, String(index + 1)));
  await send(
    fetch(`${window.location.origin}${API.changeColumn}`, { method: 'POST', credentials: 'same-origin', body }),
  );
  return findUnchanged([id], issue => issue.issue_board_column === columnId);
}

export type NewIssue = {
  subject: string;
  solver: string;
  departmentId: string;
  tagIds: string[];
  boardId: string;
  columnId: string;
};

/** Adds an issue and returns its id, or null when it was sent but could not be found afterwards. */
export async function createIssue(issue: NewIssue, myLogin: string): Promise<string | null> {
  const params = new URLSearchParams({
    fn: 'addIssueLog',
    // the parameter is misspelled on the server
    depatament_id: issue.departmentId,
    issue_name: issue.subject,
    issue_priority: '0',
    position: '',
    responsible_id: issue.solver,
    restricted_access: '',
  });
  for (const id of issue.tagIds) params.append('issue_type[]', id);
  if (issue.boardId) params.set('board_id', issue.boardId);
  if (issue.boardId && issue.columnId) params.set('board_column_id', issue.columnId);
  await sendGet(API.backend, params);

  try {
    const { issues } = await fetchIssues({
      filters: { status: ['open'], added_person: [myLogin], solving_resp_username: [issue.solver] },
      view: 'list',
      sort: '',
      page: 1,
    });
    const mine = issues.filter(({ issue: text }) => text.trim() === issue.subject);
    return mine.map(({ id }) => id).sort((a, b) => Number(b) - Number(a))[0] ?? null;
  } catch {
    // it was added; only the lookup failed
    return null;
  }
}

export async function saveFilter(title: string, query: Query) {
  const params = toApiParams({ ...query, page: 1 });
  params.delete('page');
  params.set('settingName', title);
  await sendGet(API.saveFilter, params);
}

export const readSavedFilters = (value: unknown): SavedFilter[] =>
  Object.entries((value ?? {}) as Record<string, Omit<SavedFilter, 'id'>>).map(([id, saved]) => ({ ...saved, id }));
