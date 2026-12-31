/**
 * "Is this the newsletter of that day?" check before arming packs in one go.
 *
 * The QA sheet has one row per day with the campaign's issue link. That issue's "Newsletter Testing approved"
 * checklist lists every approved newsletter (`CHDE\t…/news_email.php?id=N`). A pack may be armed together with
 * the others only when its newsletter is ticked in the checklist of the issue planned for the pack's send day.
 * Anything else (no row for that day, other newsletter, not ticked, lookup failed) → confirm each pack by hand.
 *
 * Send days up to 2026-12-31 are in the tab "HTML Schedule", later ones in "HTML schedule 2027". The rows without
 * a date in the 2027 tab (second row of a Friday) are banner campaigns, not newsletters, and are skipped.
 */
import type { PlanningRow } from './api';
import { pad2 } from './logic';

const QA_SHEET = 'https://docs.google.com/spreadsheets/d/1prLX1zu8-5NPN49gcdcRSSNluiYELaAYC7YjLTfXYC0';
const TAB_UNTIL_2026 = '365433575';
const TAB_2027 = '319201934';

/** Tab (gid) of the QA sheet that has the send day (`YYYY-MM-DD`). Exported for tests. */
export const qaSheetTab = (day: string) => (day >= '2027-01-01' ? TAB_2027 : TAB_UNTIL_2026);

export const qaSheetUrl = (day: string) => `${QA_SHEET}/edit?gid=${qaSheetTab(day)}#gid=${qaSheetTab(day)}`;

/** Header of the issue link column: "Url" until 2026, "ISSUE LINK" in the 2027 tab. */
const LINK_LABELS = ['url', 'issue link'];

const APPROVED_TITLE = 'newsletter testing approved';

type GvizCell = { v?: unknown; f?: string } | null;
type GvizTable = { cols: { label?: string; type?: string }[]; rows: { c: GvizCell[] }[] };

/** Sheet day (`YYYY-MM-DD`) → issue ids linked on that day. Exported for tests. */
export function parseQaSheet(table: GvizTable): Map<string, number[]> {
  const dateCol = table.cols.findIndex(c => c.type === 'date');
  const urlCol = table.cols.findIndex(c => LINK_LABELS.includes(c.label?.trim().toLowerCase() ?? ''));
  if (dateCol < 0 || urlCol < 0) throw new Error('QA sheet: date or issue link column not found');
  const out = new Map<string, number[]>();
  for (const { c } of table.rows) {
    // gviz dates are "Date(2026,11,4)" with a 0-based month.
    const m = String(c?.[dateCol]?.v ?? '').match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})/);
    const issue = Number(String(c?.[urlCol]?.v ?? '').match(/issue_logs\/(\d+)/)?.[1]);
    if (!m || !issue) continue;
    const day = `${m[1]}-${pad2(Number(m[2]) + 1)}-${pad2(Number(m[3]))}`;
    out.set(day, [...(out.get(day) ?? []), issue]);
  }
  return out;
}

export async function loadQaSheet(tab: string): Promise<Map<string, number[]>> {
  const response = await fetch(`${QA_SHEET}/gviz/tq?tqx=out:json&gid=${tab}`, { credentials: 'omit' });
  if (!response.ok) throw new Error(`QA sheet: HTTP ${response.status}`);
  const text = await response.text();
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as {
    status?: string;
    table?: GvizTable;
  };
  if (json.status !== 'ok' || !json.table) throw new Error('QA sheet: unexpected response');
  return parseQaSheet(json.table);
}

type ApiChecklist = { title?: string; checkpoints?: { description?: string; done?: unknown }[] };

/** Newsletter id → ticked, from every "Newsletter Testing approved…" checklist. Exported for tests. */
export function parseApproved(checklists: readonly ApiChecklist[]): Map<number, boolean> {
  const out = new Map<number, boolean>();
  for (const list of checklists) {
    if (!list.title?.trim().toLowerCase().startsWith(APPROVED_TITLE)) continue;
    for (const cp of list.checkpoints ?? []) {
      const id = Number(cp.description?.match(/news_email\.php\?id=(\d+)/)?.[1]);
      if (!id) continue;
      const done = cp.done === '1' || cp.done === 1 || cp.done === true;
      out.set(id, (out.get(id) ?? false) || done);
    }
  }
  return out;
}

export async function loadApproved(issueId: number): Promise<Map<number, boolean>> {
  const response = await fetch(`${window.location.origin}/api/issueLog/checklist/?issue_id=${issueId}`, {
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error(`issue ${issueId} checklists: HTTP ${response.status}`);
  const json = (await response.json()) as { success?: boolean; checklists?: ApiChecklist[] };
  if (json.success === false || !Array.isArray(json.checklists)) throw new Error(`issue ${issueId}: no checklists`);
  return parseApproved(json.checklists);
}

export type PackCheck = { ok: boolean; reason: string };

/**
 * Pure check of one pack against its send day. `sheet` = parsed QA sheet, `approved` = loaded checklists per
 * issue id (an Error when loading failed). Exported for tests.
 */
export function checkPack(
  row: PlanningRow,
  sheet: ReadonlyMap<string, number[]>,
  approved: ReadonlyMap<number, Map<number, boolean> | Error>,
): PackCheck {
  const day = row.plan?.slice(0, 10) ?? '';
  if (!day) return { ok: false, reason: 'no planned date' };
  const issues = sheet.get(day) ?? [];
  if (!issues.length) return { ok: false, reason: `no issue in the QA sheet for ${day}` };
  const failures: string[] = [];
  for (const issue of issues) {
    const list = approved.get(issue);
    if (list === undefined) failures.push(`issue ${issue} not loaded`);
    else if (list instanceof Error) failures.push(`issue ${issue}: ${list.message}`);
    else if (list.get(row.spam_id) === true)
      return { ok: true, reason: `approved in issue ${issue} (QA sheet ${day})` };
    else if (list.has(row.spam_id)) failures.push(`newsletter ${row.spam_id} not ticked in issue ${issue}`);
    else failures.push(`newsletter ${row.spam_id} is not in the approved checklist of issue ${issue}`);
  }
  return { ok: false, reason: `${failures.join('; ')} (QA sheet ${day})` };
}

/**
 * Loads the QA sheet (only the tabs of the packs' send days) and the checklists of every issue those days point to
 * (fresh, no cache), then checks each pack. Never throws: a failed load makes the affected packs "not verified".
 */
export async function verifyPacks(rows: readonly PlanningRow[]): Promise<Map<number, PackCheck>> {
  const out = new Map<number, PackCheck>();
  const dayOf = (r: PlanningRow) => r.plan?.slice(0, 10) ?? '';
  const sheet = new Map<string, number[]>();
  for (const tab of new Set(rows.map(r => qaSheetTab(dayOf(r))))) {
    try {
      for (const [day, issues] of await loadQaSheet(tab)) if (qaSheetTab(day) === tab) sheet.set(day, issues);
    } catch (e) {
      const reason = `QA sheet could not be read (${e instanceof Error ? e.message : String(e)})`;
      for (const r of rows) if (qaSheetTab(dayOf(r)) === tab) out.set(r.id, { ok: false, reason });
    }
  }
  const issues = new Set(rows.flatMap(r => sheet.get(dayOf(r)) ?? []));
  const approved = new Map<number, Map<number, boolean> | Error>();
  for (const issue of issues) {
    try {
      approved.set(issue, await loadApproved(issue));
    } catch (e) {
      approved.set(issue, e instanceof Error ? e : new Error(String(e)));
    }
  }
  for (const r of rows) if (!out.has(r.id)) out.set(r.id, checkPack(r, sheet, approved));
  return out;
}
