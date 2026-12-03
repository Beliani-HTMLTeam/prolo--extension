/**
 * Client for the React "Newsletter Planning" page backend
 * (`/react/reports_page/newsletter_planning/`). Same endpoints the page itself
 * uses (RTK Query, `baseUrl: /api/newsletterPlanning`), JSON in / JSON out,
 * session cookie auth from the page.
 */

export type PlanningRow = {
  id: number;
  user_name: string;
  /** Creation time, `YYYY-MM-DD HH:MM:SS`. */
  datetime: string;
  /** Planned start, `YYYY-MM-DD HH:MM`, or null. */
  plan: string | null;
  /** Real start time once sending began, or null. */
  started: string | null;
  spam_id: number;
  subject: string;
  group_title: string | null;
  emails_added: number;
  emails_success: number;
  /** true = paused (button shows START), false = running/armed (button shows STOP). */
  finished: boolean;
  inactive: boolean;
};

/** Values of the page's "Active / Inactive / All" filter. */
export const LIST_STATUS = { active: 0, inactive: 1, all: -1 } as const;

type ApiEnvelope = { success?: boolean; error?: string };

const base = () => `${window.location.origin}/api/newsletterPlanning`;

async function readEnvelope<T extends ApiEnvelope>(response: Response, fallback: string): Promise<T> {
  let json: T | null = null;
  try {
    json = (await response.json()) as T;
  } catch {
    // not JSON (login page, 500 HTML, ...)
  }
  if (!response.ok || !json || json.success === false) {
    throw new Error(json?.error || `${fallback} (HTTP ${response.status})`);
  }
  return json;
}

async function post<T extends ApiEnvelope>(path: string, body: object, fallback: string, signal?: AbortSignal) {
  const response = await fetch(`${base()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
    signal,
  });
  return readEnvelope<T>(response, fallback);
}

export async function fetchPlanningList(
  status: number = LIST_STATUS.active,
  signal?: AbortSignal,
): Promise<PlanningRow[]> {
  const response = await fetch(`${base()}/list?status=${status}`, { credentials: 'same-origin', signal });
  const json = await readEnvelope<ApiEnvelope & { rows?: PlanningRow[] }>(response, 'The list could not be loaded');
  return Array.isArray(json.rows) ? json.rows : [];
}

/** `plan` must be `YYYY-MM-DD HH:MM` (see `toPlanValue`). */
export function setPlan(id: number, plan: string, signal?: AbortSignal) {
  return post('/setPlan', { id, plan }, 'The planned start could not be saved', signal);
}

/** `finished: false` = START (arm the send), `finished: true` = STOP. */
export function setFinished(id: number, finished: boolean, signal?: AbortSignal) {
  return post('/setFinished', { id, finished }, 'The activity could not be changed', signal);
}

export function setInactive(id: number, inactive: boolean, signal?: AbortSignal) {
  return post('/setInactive', { id, inactive }, 'The row could not be (de)activated', signal);
}
