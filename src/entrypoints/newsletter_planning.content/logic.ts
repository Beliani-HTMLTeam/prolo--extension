import type { PlanningRow } from './api';
import type { NewsletterInfo } from './families';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** Local `YYYY-MM-DD`. */
export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toIsoDate(new Date(y, m - 1, d + days));
}

export function weekdayName(iso: string): string {
  if (!DATE_RE.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long' });
}

/** First Sunday strictly after `iso`. */
export function nextSunday(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return addDays(iso, day === 0 ? 7 : 7 - day);
}

/** Every newsletter goes out at 07:00 on its day. */
export const PLAN_TIME = '07:00';

/** Same format the page builds before calling setPlan: `YYYY-MM-DD 07:00`, or null when the date is invalid. */
export function toPlanValue(date: string): string | null {
  const d = date.trim();
  if (!DATE_RE.test(d)) return null;
  const [y, m, day] = d.split('-').map(Number);
  // Reject impossible dates like 2026-02-31 (Date would roll them over).
  if (toIsoDate(new Date(y, m - 1, day)) !== d) return null;
  return `${d} ${PLAN_TIME}`;
}

/** Trimmed, whitespace-collapsed, NFC — so sheet text and API text compare equal. */
export function normalizeSubject(s: string | null | undefined): string {
  return (s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function isSundayRow(row: PlanningRow, sundaySubjects: ReadonlySet<string>): boolean {
  return sundaySubjects.has(normalizeSubject(row.subject));
}

export type SelectOptions = {
  userName: string;
  /** Creation day `YYYY-MM-DD` (the old tool: "today"). */
  createdOn: string;
};

/** The user's active packs created on `createdOn` (old `sortedTableToCurrent`, without the Sunday split). */
export function selectPacks(rows: readonly PlanningRow[], o: SelectOptions): PlanningRow[] {
  return rows.filter(
    r => !r.inactive && r.user_name.trim() === o.userName.trim() && r.datetime.slice(0, 10) === o.createdOn,
  );
}

export type FamilyGroup = {
  /** `f<familyId>`, `n<newsletterId>` (no family table), or `?<newsletterId>` (not looked up yet / failed). */
  key: string;
  familyId: string | null;
  /** Family not resolved yet — the group can't be planned. */
  pending: boolean;
  sunday: boolean;
  packs: PlanningRow[];
  /** Newsletter shown as the group's name: the CHDE one when it has packs here, else another planned one. */
  title: { newsletterId: number; shop: string };
};

/**
 * Groups packs by newsletter family (`news_email.php` → "Newsletter family"). `families` maps newsletter id
 * (`spam_id`) → family id (`''` when the newsletter has no family) and shop. Groups are ordered by family id,
 * unresolved last.
 */
export function groupByFamily(
  packs: readonly PlanningRow[],
  families: ReadonlyMap<number, NewsletterInfo>,
  sundaySubjects: ReadonlySet<string> | null,
): FamilyGroup[] {
  const groups = new Map<string, FamilyGroup>();
  for (const row of packs) {
    const family = families.get(row.spam_id)?.family;
    const key = family === undefined ? `?${row.spam_id}` : family ? `f${family}` : `n${row.spam_id}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        familyId: family || null,
        pending: family === undefined,
        sunday: false,
        packs: [],
        title: { newsletterId: row.spam_id, shop: '' },
      };
      groups.set(key, group);
    }
    group.packs.push(row);
  }
  for (const g of groups.values()) {
    // A family is a Sunday one when most of its subjects are Sunday subject lines.
    const sundayCount = sundaySubjects ? g.packs.filter(r => isSundayRow(r, sundaySubjects)).length : 0;
    g.sunday = sundayCount * 2 > g.packs.length;
    g.title = groupTitleNewsletter(g.packs, families);
  }
  const order = (g: FamilyGroup) => (g.pending ? Infinity : Number(g.familyId ?? g.key.slice(1)));
  return [...groups.values()].sort((a, b) => order(a) - order(b) || a.key.localeCompare(b.key));
}

/** The CHDE newsletter of the packs, else the lowest planned newsletter id (with its shop when known). */
export function groupTitleNewsletter(
  packs: readonly PlanningRow[],
  families: ReadonlyMap<number, NewsletterInfo>,
): { newsletterId: number; shop: string } {
  const ids = [...new Set(packs.map(r => r.spam_id))].sort((a, b) => a - b);
  const chde = ids.find(id => families.get(id)?.shop === 'CHDE');
  const id = chde ?? ids[0] ?? 0;
  return { newsletterId: id, shop: families.get(id)?.shop ?? '' };
}

/**
 * The send day all packs already share (`YYYY-MM-DD`), when it is a 07:00 plan after `today`; else null.
 * Fresh packs carry their creation time as plan, which never qualifies.
 */
export function sharedPlanDate(packs: readonly PlanningRow[], today: string): string | null {
  const plans = new Set(packs.map(r => r.plan));
  if (plans.size !== 1) return null;
  const plan = [...plans][0];
  if (!plan || !plan.endsWith(` ${PLAN_TIME}`)) return null;
  const day = plan.slice(0, 10);
  return DATE_RE.test(day) && day > today ? day : null;
}

/**
 * Default send day per group: regular families one day apart starting tomorrow (in family order),
 * Sunday families the next Sunday.
 */
export function defaultGroupDates(groups: readonly FamilyGroup[], today: string): Record<string, string> {
  const out: Record<string, string> = {};
  let offset = 1;
  for (const g of groups) {
    if (g.pending) continue;
    out[g.key] = g.sunday ? nextSunday(today) : addDays(today, offset++);
  }
  return out;
}

/**
 * Rows that START would arm: paused (`finished`) and never sent (`started` null).
 * Rows that already went out are never touched — re-arming them would resend.
 */
export function isStartable(r: PlanningRow): boolean {
  return r.finished && !r.started;
}

/** Rows currently armed (button shows STOP) — old "Show current stop". */
export function isArmed(r: PlanningRow): boolean {
  return !r.finished && !r.inactive;
}

/**
 * Old remove tool cut-off: today minus 14 days, then back to that week's Monday.
 * Everything created on or before this date may be set inactive.
 */
export function cleanupCutoff(now: Date): string {
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14);
  const day = cutoff.getDay();
  cutoff.setDate(cutoff.getDate() - (day === 0 ? 6 : day - 1));
  return toIsoDate(cutoff);
}

export function selectCleanup(rows: readonly PlanningRow[], cutoff: string): PlanningRow[] {
  return rows.filter(r => !r.inactive && r.datetime.slice(0, 10) <= cutoff);
}

/**
 * Sunday subject sheet → set of subjects. Same filter as the old extension: the first 6 rows,
 * every non-empty string cell except the "Newsletter" / "Subject Line…" labels.
 */
export function extractSundaySubjects(cells: unknown[][]): Set<string> {
  const out = new Set<string>();
  for (const cell of cells.slice(0, 6).flat()) {
    if (typeof cell !== 'string') continue;
    const s = normalizeSubject(cell);
    if (!s || s === 'Newsletter' || s.startsWith('Subject Line')) continue;
    out.add(s);
  }
  return out;
}
