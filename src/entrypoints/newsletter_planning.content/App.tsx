import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
import clsx from 'clsx';
import { fetchPlanningList, setFinished, setInactive, setPlan, type PlanningRow } from './api';
import { loadSundaySubjects } from './sundaySubjects';
import { cachedFamilies, lookupFamily, type NewsletterInfo } from './families';
import { qaSheetUrl, verifyPacks, type PackCheck } from './approval';
import {
  cleanupCutoff,
  defaultGroupDates,
  defaultPlanTime,
  groupByFamily,
  isArmed,
  isFuturePlan,
  isStartable,
  PLAN_TIME,
  selectCleanup,
  selectPacks,
  sharedPlan,
  toIsoDate,
  toPlanValue,
  weekdayName,
  type FamilyGroup,
} from './logic';
import { clearMarks, replaceMarks, scrollToRow, setMark, setMarks } from './highlight';
import styles from './planning.module.scss';

/** Login (`body[data-user]`) → name shown in the list, fallback when the logout link is missing. */
const KNOWN_USERS: Record<string, string> = {
  RKobus: 'Rafał Kobus',
  KrBiranowski: 'Krzysztof Biranowski',
  KaKazaniecki: 'Kamil Kazaniecki',
  DmyKrapyvianskyi: 'Dmytro Krapyvianskyi',
  JaGajowiecki: 'Jakub Gajowiecki',
};

const STORAGE = { open: 'prolo-np-open', reload: 'prolo-np-reload-after-set' };
const STEP_DELAY_MS = 150;
const CLOCK_MS = 5000;

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage blocked */
    }
  },
};

function currentUserName(): string {
  const logout = document.querySelector<HTMLAnchorElement>('a[href^="/logout.php"]');
  const fromLink = logout?.textContent?.replace(/^\s*Logout\s*/i, '').trim();
  if (fromLink) return fromLink;
  return KNOWN_USERS[document.body.dataset.user ?? ''] ?? '';
}

function serverToday(): string {
  const d = document.body.dataset.current_date?.slice(0, 10);
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : toIsoDate(new Date());
}

const nowPlanValue = () => {
  const n = new Date();
  return `${toIsoDate(n)} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
};

function confirmDialog(title: string, html: string, confirmText: string, danger = false) {
  return Swal.fire({
    title,
    html,
    icon: danger ? 'warning' : 'question',
    showCancelButton: true,
    confirmButtonText: confirmText,
    confirmButtonColor: danger ? '#c91f19' : '#328a35',
    focusCancel: danger,
    didOpen: () => {
      const container = Swal.getContainer();
      if (container) container.style.zIndex = '2137421';
    },
  }).then(r => r.isConfirmed);
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Named after the family's CHDE newsletter, or another planned newsletter of it when CHDE has no pack here. */
const groupTitle = (g: FamilyGroup) => {
  const name = `Newsletter ${g.title.newsletterId}${g.title.shop ? ` (${g.title.shop})` : ''}`;
  return g.pending ? `${name} – family loading…` : g.familyId ? name : `${name} – no family`;
};

const swalOnTop = () => {
  const container = Swal.getContainer();
  if (container) container.style.zIndex = '2137421';
};

const listHtml = (items: string[]) =>
  `<ul style="text-align:left;margin:8px 0 0;padding-left:18px">${items.join('')}</ul>`;

/** Card hint: does the card's date match the approved newsletter in the QA sheet issue? */
function CheckLine({ check, date }: { check: CardCheck | undefined; date: string }) {
  if (!check || check.date !== date)
    return <p className={styles.check}>Checking the QA sheet for {date || 'this date'}…</p>;
  if (check.ok === check.total)
    return (
      <p className={clsx(styles.check, styles.checkOk)}>
        ✔ Approved for {date} in the{' '}
        <a href={qaSheetUrl(date)} target="_blank" rel="noreferrer">
          QA sheet
        </a>{' '}
        issue — START arms all packs in one go
      </p>
    );
  return (
    <p className={clsx(styles.check, styles.checkBad)} title={check.reasons.join('\n')}>
      ⚠ {check.total - check.ok} of {check.total} packs not approved for {date} — START asks for each of them
      <br />
      <span className={styles.hint}>{check.reasons[0]}</span>
    </p>
  );
}

type LogEntry = { id: number; text: string; ok: boolean };
type PackDecision = 'arm' | 'skip' | 'stop';
type BatchOptions = {
  /** Asked before each row; `skip` leaves it, `stop` ends the batch. */
  confirmEach?: (row: PlanningRow, index: number) => Promise<PackDecision>;
  /** Reload the page when every row succeeded. */
  reloadOnSuccess?: boolean;
};
/** Checklist preview of one family card for its current date. */
type CardCheck = { date: string; ok: number; total: number; reasons: string[] };
type Progress = { label: string; done: number; total: number };
type Tab = 'plan' | 'cleanup';

export default function App() {
  const [open, setOpen] = useState(() => store.get(STORAGE.open) === '1');
  const [tab, setTab] = useState<Tab>('plan');

  const [rows, setRows] = useState<PlanningRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<Set<string> | null>(null);
  const [subjectsError, setSubjectsError] = useState<string | null>(null);

  const today = useMemo(serverToday, []);
  const [userName, setUserName] = useState(currentUserName);
  const [createdOn, setCreatedOn] = useState(today);
  /** Per-family overrides of the default send day, keyed by `FamilyGroup.key`. */
  const [groupDates, setGroupDates] = useState<Record<string, string>>({});
  /** Per-family send times, used only while the family's date is today (other days: 07:00). */
  const [groupTimes, setGroupTimes] = useState<Record<string, string>>({});
  /** Current minute, so a time that passes while the panel is open is rejected. */
  const [now, setNow] = useState(nowPlanValue);
  const [reloadAfterSet, setReloadAfterSet] = useState(() => store.get(STORAGE.reload) !== '0');
  const [checking, setChecking] = useState(false);
  const [cardChecks, setCardChecks] = useState<Record<string, CardCheck>>({});
  const [showArmed, setShowArmed] = useState(false);

  /** Newsletter id → family id (`''` = no family) and shop code. */
  const [families, setFamilies] = useState<Map<number, NewsletterInfo>>(cachedFamilies);
  const [familyProgress, setFamilyProgress] = useState<{ done: number; total: number } | null>(null);
  const [familyErrors, setFamilyErrors] = useState<Map<number, string>>(() => new Map());
  const resolvingRef = useRef(false);

  const [progress, setProgress] = useState<Progress | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [tableStale, setTableStale] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const reloadRows = useCallback(async () => {
    setRowsLoading(true);
    setRowsError(null);
    try {
      setRows(await fetchPlanningList());
    } catch (e) {
      setRowsError(e instanceof Error ? e.message : String(e));
    } finally {
      setRowsLoading(false);
    }
  }, []);

  const reloadSubjects = useCallback(async () => {
    setSubjectsError(null);
    try {
      setSubjects(await loadSundaySubjects());
    } catch (e) {
      setSubjects(null);
      setSubjectsError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!rows.length && !rowsLoading) void reloadRows();
    if (!subjects && !subjectsError) void reloadSubjects();
  }, [open]);

  useEffect(() => store.set(STORAGE.open, open ? '1' : '0'), [open]);
  useEffect(() => store.set(STORAGE.reload, reloadAfterSet ? '1' : '0'), [reloadAfterSet]);

  useEffect(() => {
    if (!open) return;
    setNow(nowPlanValue());
    const timer = setInterval(() => setNow(nowPlanValue()), CLOCK_MS);
    return () => clearInterval(timer);
  }, [open]);

  // Escape cancels a running batch (old tool behaviour).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') abortRef.current?.abort();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const userNames = useMemo(() => {
    const names = new Set(rows.map(r => r.user_name.trim()).filter(Boolean));
    if (userName) names.add(userName);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [rows, userName]);

  const packs = useMemo(() => selectPacks(rows, { userName, createdOn }), [rows, userName, createdOn]);
  const groups = useMemo(() => groupByFamily(packs, families, subjects), [packs, families, subjects]);
  const defaultDates = useMemo(() => defaultGroupDates(groups, today), [groups, today]);
  const armed = useMemo(() => rows.filter(isArmed), [rows]);
  const cutoff = useMemo(() => cleanupCutoff(new Date()), []);
  const cleanupRows = useMemo(() => selectCleanup(rows, cutoff), [rows, cutoff]);

  // Own choice first, then the day the packs are already planned for (e.g. after the reload), then the default.
  const dateOf = (g: FamilyGroup) => groupDates[g.key] ?? sharedPlan(g.packs, now)?.date ?? defaultDates[g.key] ?? '';
  const isToday = (g: FamilyGroup) => dateOf(g) === now.slice(0, 10);
  const timeOf = (g: FamilyGroup) => {
    if (!isToday(g)) return PLAN_TIME;
    const shared = sharedPlan(g.packs, now);
    return groupTimes[g.key] ?? (shared?.date === dateOf(g) ? shared.time : defaultPlanTime(dateOf(g), now));
  };
  /** Planned start of the card, null when it is incomplete, invalid or not in the future. */
  const planOf = (g: FamilyGroup) => {
    const plan = toPlanValue(dateOf(g), timeOf(g));
    return isFuturePlan(plan, now) ? plan : null;
  };
  const toReplanIn = (g: FamilyGroup) => {
    const plan = planOf(g);
    return g.pending || !plan ? [] : g.packs.filter(r => r.plan !== plan && !r.started);
  };
  const startableIn = (g: FamilyGroup) => (g.pending ? [] : g.packs.filter(isStartable));
  const readyGroups = groups.filter(g => !g.pending);
  const allToReplan = readyGroups.flatMap(toReplanIn);
  const allStartable = readyGroups.flatMap(startableIn);

  // Resolve the newsletter family of every pack: one news_email.php fetch per family, cached.
  useEffect(() => {
    if (!open || resolvingRef.current) return;
    const missing = [...new Set(packs.map(r => r.spam_id))].filter(id => !families.has(id) && !familyErrors.has(id));
    if (!missing.length) return;
    resolvingRef.current = true;
    void (async () => {
      let known = families;
      const errors = new Map(familyErrors);
      let done = 0;
      setFamilyProgress({ done, total: missing.length });
      for (const id of missing) {
        // An earlier lookup in this loop may already have resolved it (same family).
        if (!known.has(id)) {
          try {
            known = await lookupFamily(id);
            setFamilies(known);
          } catch (e) {
            errors.set(id, e instanceof Error ? e.message : String(e));
          }
        }
        setFamilyProgress({ done: ++done, total: missing.length });
      }
      setFamilyErrors(errors);
      setFamilyProgress(null);
      resolvingRef.current = false;
    })();
  }, [open, packs, families, familyErrors]);

  // Checklist preview per card for the card's date (a hint only — START checks again, fresh). Time doesn't matter.
  const previewWork = groups.filter(g => !g.pending && toPlanValue(dateOf(g)));
  const previewKey =
    open && !rowsLoading && !familyProgress
      ? previewWork.map(g => `${g.key}@${dateOf(g)}:${g.packs.map(r => r.spam_id).join(',')}`).join('|')
      : '';
  useEffect(() => {
    if (!previewKey) return;
    let cancelled = false;
    const work = previewWork.map(g => ({ key: g.key, date: dateOf(g), plan: toPlanValue(dateOf(g))!, packs: g.packs }));
    const timer = setTimeout(() => {
      void verifyPacks(work.flatMap(w => w.packs.map(r => ({ ...r, plan: w.plan })))).then(checks => {
        if (cancelled) return;
        const next: Record<string, CardCheck> = {};
        for (const w of work) {
          const failed = w.packs.map(r => checks.get(r.id)).filter(c => c?.ok !== true);
          next[w.key] = {
            date: w.date,
            ok: w.packs.length - failed.length,
            total: w.packs.length,
            reasons: [...new Set(failed.map(c => c?.reason ?? 'not checked'))],
          };
        }
        setCardChecks(next);
      });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [previewKey]);

  // Row highlighting on the page's own table.
  useEffect(() => {
    if (!open || progress) return;
    if (showArmed)
      setMarks(
        armed.map(r => r.id),
        'armed',
      );
    else if (tab === 'cleanup')
      setMarks(
        cleanupRows.map(r => r.id),
        'cleanup',
      );
    else replaceMarks(groups.flatMap(g => g.packs.map(r => [r.id, g.sunday ? 'sunday' : 'pack'] as const)));
  }, [open, progress, showArmed, tab, armed, cleanupRows, groups]);

  useEffect(() => {
    if (!open) clearMarks();
  }, [open]);

  const runBatch = useCallback(
    async (
      label: string,
      items: PlanningRow[],
      action: (row: PlanningRow) => Promise<unknown>,
      options: BatchOptions = {},
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setShowArmed(false);
      setLog([]);
      setProgress({ label, done: 0, total: items.length });
      setMarks(
        items.map(r => r.id),
        'pack',
      );
      let ok = 0;
      let failed = 0;
      let skipped = 0;
      try {
        for (const [i, row] of items.entries()) {
          if (controller.signal.aborted) break;
          if (options.confirmEach) {
            const decision = await options.confirmEach(row, i);
            if (decision === 'stop' || controller.signal.aborted) {
              controller.abort();
              break;
            }
            if (decision === 'skip') {
              skipped++;
              setLog(l => [...l, { id: row.id, ok: true, text: `#${row.id} skipped (not armed)` }]);
              setProgress({ label, done: i + 1, total: items.length });
              continue;
            }
          }
          // Cancel only stops before the next row: the request in flight is let through,
          // because the server may already have applied it.
          try {
            await action(row);
            ok++;
            setMark(row.id, 'done');
            setLog(l => [...l, { id: row.id, ok: true, text: `#${row.id} ${row.subject}` }]);
          } catch (e) {
            failed++;
            setMark(row.id, 'error');
            const msg = e instanceof Error ? e.message : String(e);
            setLog(l => [...l, { id: row.id, ok: false, text: `#${row.id} ${msg}` }]);
          }
          setProgress({ label, done: i + 1, total: items.length });
          await new Promise(r => setTimeout(r, STEP_DELAY_MS));
        }
      } finally {
        abortRef.current = null;
        const cancelled = controller.signal.aborted;
        const notDone = items.length - ok - failed - skipped;
        // Reload only after a clean run; with errors / cancel the log stays visible instead.
        const reload = Boolean(options.reloadOnSuccess) && !failed && !cancelled && ok > 0;
        setProgress(null);
        setTableStale(true);
        if (!reload) await reloadRows();
        void Swal.fire({
          icon: cancelled ? 'warning' : failed ? 'error' : 'success',
          title: cancelled ? `${label}: stopped` : `${label}: done`,
          text: `${ok} ok${failed ? `, ${failed} failed` : ''}${skipped ? `, ${skipped} skipped` : ''}${
            cancelled ? `, ${notDone} not done` : ''
          }.${reload ? (skipped ? ' The page reloads after OK.' : ' Reloading the page…') : ''}`,
          // Skipped packs: keep the summary until OK so the count isn't missed before the reload.
          timer: failed || cancelled || skipped ? undefined : reload ? 1200 : 2000,
          showConfirmButton: Boolean(failed || cancelled || skipped),
          didOpen: swalOnTop,
        }).then(() => {
          if (reload) location.reload();
        });
      }
    },
    [reloadRows],
  );

  /** Set date for the given families, each to its own planned start. */
  const onSetPlan = async (targets: FamilyGroup[]) => {
    const current = nowPlanValue();
    const invalid = targets.filter(g => g.packs.some(r => !r.started) && !isFuturePlan(planOf(g), current));
    if (invalid.length) {
      void Swal.fire({
        icon: 'error',
        title: 'Pick a date and time in the future',
        text: invalid.map(groupTitle).join(', '),
        didOpen: swalOnTop,
      });
      return;
    }
    const work = targets.map(g => ({ g, plan: planOf(g)!, rows: toReplanIn(g) })).filter(w => w.rows.length);
    if (!work.length) return;
    const lines = work.map(({ g, plan, rows: items }) => {
      const day = weekdayName(dateOf(g));
      const warning = g.sunday && day !== 'Sunday' ? `Sunday family planned for a ${day}!` : '';
      return `<li><b>${escapeHtml(groupTitle(g))}</b>${g.sunday ? ' (Sunday)' : ''}: <b>${items.length}</b> packs → <b>${day}, ${plan}</b>${
        warning && `<br><span style="color:#c91f19"><b>${warning}</b></span>`
      }</li>`;
    });
    const regularDays = work.filter(w => !w.g.sunday).map(w => dateOf(w.g));
    const sharedDays = [...new Set(regularDays.filter((d, i) => regularDays.indexOf(d) !== i))];
    const sharedNote = sharedDays.length
      ? `<p style="color:#b26a00">More than one family on ${sharedDays.join(', ')}.</p>`
      : '';
    const reloadNote = reloadAfterSet ? '<p>The page reloads when done.</p>' : '';
    const ok = await confirmDialog('Set planned start?', sharedNote + listHtml(lines) + reloadNote, 'Set date');
    if (!ok) return;
    const planById = new Map(work.flatMap(w => w.rows.map(r => [r.id, w.plan] as const)));
    await runBatch(
      'Set date',
      work.flatMap(w => w.rows),
      async r => {
        const plan = planById.get(r.id)!;
        // The time may pass while the popup is open; an armed pack with a past start is sent right away.
        if (!isFuturePlan(plan, nowPlanValue())) throw new Error(`${plan} has already passed — date not set`);
        await setPlan(r.id, plan);
      },
      { reloadOnSuccess: reloadAfterSet },
    );
  };

  const onStart = async (targets: FamilyGroup[]) => {
    const work = targets.map(g => ({ g, rows: startableIn(g) })).filter(w => w.rows.length);
    if (!work.length) return;
    const current = nowPlanValue();
    const blocked = work.flatMap(w => w.rows).filter(r => !isFuturePlan(r.plan, current));
    if (blocked.length) {
      void Swal.fire({
        icon: 'error',
        title: 'Set the date first',
        html: `${blocked.length} packs have no planned start in the future — they would be sent right away.<br>IDs: ${blocked
          .map(r => r.id)
          .join(', ')}`,
      });
      return;
    }
    // Fresh check of every pack's own planned day against the QA sheet + "Newsletter Testing approved".
    const rowsToArm = work.flatMap(w => w.rows);
    setChecking(true);
    let checks: Map<number, PackCheck>;
    try {
      checks = await verifyPacks(rowsToArm);
    } finally {
      setChecking(false);
    }
    const unverified = new Set(rowsToArm.filter(r => checks.get(r.id)?.ok !== true).map(r => r.id));
    const reasonOf = (r: PlanningRow) => checks.get(r.id)?.reason ?? 'not checked';
    const lines = work.map(({ g, rows: items }) => {
      const bad = items.filter(r => unverified.has(r.id));
      const when = [...new Set(items.map(r => `${weekdayName(r.plan!.slice(0, 10))} ${r.plan}`))].join(', ');
      const status = bad.length
        ? `<br><span style="color:#c91f19"><b>${bad.length} of ${items.length} not confirmed by the checklist</b> – one popup per pack:</span>${[
            ...new Set(bad.map(reasonOf)),
          ]
            .map(x => `<br><span style="color:#c91f19">• ${escapeHtml(x)}</span>`)
            .join('')}`
        : `<br><span style="color:#328a35"><b>✔ approved for this date (QA sheet checklist)</b></span>`;
      return `<li><b>${escapeHtml(groupTitle(g))}</b>: <b>${items.length}</b> packs at <b>${escapeHtml(when)}</b>${status}</li>`;
    });
    const intro = unverified.size
      ? `<p><b>${unverified.size}</b> of ${rowsToArm.length} packs are not confirmed for their date — you will confirm each of them in its own popup.</p>`
      : `<p>All <b>${rowsToArm.length}</b> packs match the approved newsletter of their date and are armed in one go.</p>`;
    const reloadNote = reloadAfterSet ? '<p>The page reloads when done.</p>' : '';
    const ok = await confirmDialog(
      'START sending?',
      `${intro}${listHtml(lines)}${reloadNote}`,
      unverified.size ? 'Continue' : 'START',
      true,
    );
    if (!ok) return;
    const arm = async (r: PlanningRow) => {
      // The planned start may pass while the popups are open; arming then would send right away.
      if (!isFuturePlan(r.plan, nowPlanValue())) throw new Error(`${r.plan} has already passed — not armed`);
      await setFinished(r.id, false);
    };
    await runBatch('Start', rowsToArm, arm, {
      reloadOnSuccess: reloadAfterSet,
      confirmEach: async (r, index) => {
        if (!unverified.has(r.id)) return 'arm';
        const shop = families.get(r.spam_id)?.shop;
        const day = r.plan!.slice(0, 10);
        const result = await Swal.fire({
          title: `Arm pack #${r.id}?`,
          html: `<div style="text-align:left">
            <p>Pack <b>${index + 1} of ${rowsToArm.length}</b></p>
            <p>Newsletter <b>${r.spam_id}${shop ? ` (${escapeHtml(shop)})` : ''}</b><br>${escapeHtml(r.subject ?? '')}</p>
            <p>Sends: <b>${escapeHtml(`${weekdayName(day)}, ${r.plan}`)}</b></p>
            <p style="color:#c91f19"><b>Not confirmed:</b> ${escapeHtml(reasonOf(r))}</p>
          </div>`,
          icon: 'warning',
          showDenyButton: true,
          showCancelButton: true,
          confirmButtonText: 'Arm this pack',
          denyButtonText: 'Skip',
          cancelButtonText: 'Stop',
          confirmButtonColor: '#c91f19',
          denyButtonColor: '#777',
          focusDeny: true,
          allowOutsideClick: false,
          didOpen: swalOnTop,
        });
        return result.isConfirmed ? 'arm' : result.isDenied ? 'skip' : 'stop';
      },
    });
  };

  const onCleanup = async () => {
    if (!cleanupRows.length) return;
    const ok = await confirmDialog(
      'Set old rows inactive?',
      `<b>${cleanupRows.length}</b> rows created on or before <b>${cutoff}</b> will be set to Inactive.`,
      'Set inactive',
      true,
    );
    if (ok) await runBatch('Set inactive', cleanupRows, r => setInactive(r.id, true));
  };

  const busy = Boolean(progress) || checking;
  const ready = !rowsLoading && !familyProgress;

  if (!open) {
    return (
      <button type="button" className={styles.toggle} onClick={() => setOpen(true)}>
        Planning tool
      </button>
    );
  }

  return (
    <div className={styles.panel}>
      <header className={styles.header}>
        <strong>Hi, {userName.split(' ')[0] || 'there'}</strong>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghost} onClick={() => void reloadRows()} disabled={busy}>
            {rowsLoading ? 'Loading…' : 'Refresh'}
          </button>
          <button
            type="button"
            className={styles.close}
            onClick={() => setOpen(false)}
            disabled={busy}
            aria-label="Close"
          >
            ×
          </button>
        </div>
      </header>

      <nav className={styles.tabs}>
        <button type="button" className={clsx(tab === 'plan' && styles.activeTab)} onClick={() => setTab('plan')}>
          Plan &amp; start
        </button>
        <button type="button" className={clsx(tab === 'cleanup' && styles.activeTab)} onClick={() => setTab('cleanup')}>
          Remove old ({cleanupRows.length})
        </button>
      </nav>

      {rowsError && <p className={styles.error}>List: {rowsError}</p>}
      {subjectsError && (
        <p className={styles.error}>
          Sunday subjects could not be loaded ({subjectsError}) — Sunday families aren't marked.{' '}
          <button type="button" className={styles.link} onClick={() => void reloadSubjects()}>
            Retry
          </button>
        </p>
      )}

      {tab === 'plan' && (
        <section className={styles.body}>
          <div className={styles.grid}>
            <label>
              User
              <select value={userName} onChange={e => setUserName(e.target.value)} disabled={busy}>
                {userNames.map(n => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              Created on
              <input type="date" value={createdOn} onChange={e => setCreatedOn(e.target.value)} disabled={busy} />
            </label>
          </div>

          <label className={styles.inlineLabel}>
            <input
              type="checkbox"
              checked={reloadAfterSet}
              onChange={e => setReloadAfterSet(e.target.checked)}
              disabled={busy}
            />
            Reload the page after Set date / START
          </label>

          {checking && <p className={styles.summary}>Checking the QA sheet and the approved checklists…</p>}

          <p className={styles.summary}>
            {rowsLoading ? (
              'Loading packs…'
            ) : familyProgress ? (
              `Looking up newsletter families ${familyProgress.done}/${familyProgress.total}…`
            ) : packs.length ? (
              <>
                <b>{packs.length}</b> packs in <b>{groups.length}</b> {groups.length === 1 ? 'family' : 'families'} ·{' '}
                {allStartable.length} paused
              </>
            ) : (
              'No packs found for this user and day.'
            )}
          </p>

          {familyErrors.size > 0 && (
            <p className={styles.error}>
              Family lookup failed for newsletter {[...familyErrors.keys()].join(', ')}.{' '}
              <button type="button" className={styles.link} onClick={() => setFamilyErrors(new Map())}>
                Retry
              </button>
            </p>
          )}

          {groups.length > 1 && (
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                onClick={() => void onSetPlan(readyGroups)}
                disabled={busy || !ready || !allToReplan.length}
              >
                1 · Set all dates ({allToReplan.length})
              </button>
              <button
                type="button"
                className={styles.danger}
                onClick={() => void onStart(readyGroups)}
                disabled={busy || !ready || !allStartable.length}
              >
                2 · START all ({allStartable.length})
              </button>
            </div>
          )}

          {groups.map(g => {
            const plan = planOf(g);
            const time = timeOf(g);
            const toReplan = toReplanIn(g);
            const startable = startableIn(g);
            return (
              <div key={g.key} className={clsx(styles.family, g.sunday && styles.familySunday)}>
                <div className={styles.familyHead}>
                  <b>{groupTitle(g)}</b>
                  {g.sunday && <span className={styles.badge}>Sunday</span>}
                  <span className={styles.hint}>
                    {g.packs.length} packs · {startable.length} paused
                  </span>
                </div>
                <div className={styles.familyRow}>
                  <input
                    type="date"
                    value={dateOf(g)}
                    min={now.slice(0, 10)}
                    onChange={e => setGroupDates(d => ({ ...d, [g.key]: e.target.value }))}
                    disabled={busy || g.pending}
                    aria-label="Planned date"
                  />
                  <span className={styles.weekday}>{weekdayName(dateOf(g))}</span>
                  {isToday(g) ? (
                    <input
                      type="time"
                      value={time}
                      onChange={e => setGroupTimes(t => ({ ...t, [g.key]: e.target.value }))}
                      disabled={busy || g.pending}
                      aria-label="Planned time"
                      aria-invalid={!plan}
                    />
                  ) : (
                    <span className={styles.time}>{time}</span>
                  )}
                </div>
                {!g.pending && !plan && (
                  <p className={clsx(styles.check, styles.checkBad)}>
                    {isToday(g)
                      ? time
                        ? `${time} has already passed — pick a later time`
                        : 'Pick a send time for today'
                      : 'Pick a date that is not in the past'}
                  </p>
                )}
                {!g.pending && <CheckLine check={cardChecks[g.key]} date={dateOf(g)} />}
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => void onSetPlan([g])}
                    disabled={busy || !ready || !toReplan.length}
                  >
                    Set date ({toReplan.length})
                  </button>
                  <button
                    type="button"
                    className={styles.danger}
                    onClick={() => void onStart([g])}
                    disabled={busy || !ready || !startable.length}
                  >
                    START ({startable.length})
                  </button>
                </div>
                <ul className={styles.list}>
                  {g.packs.map(r => (
                    <li key={r.id} onClick={() => void scrollToRow(r.id)} title="Scroll to row">
                      <span className={styles.id}>#{r.id}</span>
                      <span className={styles.subject}>{r.subject}</span>
                      <span className={clsx(styles.state, plan && r.plan === plan && styles.stateOk)}>
                        {r.plan ?? 'no plan'}
                      </span>
                      <span
                        className={clsx(
                          styles.state,
                          r.started ? styles.stateSent : r.finished ? '' : styles.stateArmed,
                        )}
                      >
                        {r.started ? 'sent' : r.finished ? 'paused' : 'armed'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <button
            type="button"
            className={clsx(styles.ghost, showArmed && styles.ghostActive)}
            onClick={() => setShowArmed(s => !s)}
            disabled={busy}
          >
            {showArmed ? 'Hide' : 'Show'} armed / STOP rows ({armed.length})
          </button>
        </section>
      )}

      {tab === 'cleanup' && (
        <section className={styles.body}>
          <p>
            Sets <b>Inactive</b> every active row created on or before <b className={styles.cutoff}>{cutoff}</b>
            <br />
            <span className={styles.hint}>(older than 2 weeks, rounded back to Monday)</span>
          </p>
          <p className={styles.summary}>
            <b>{cleanupRows.length}</b> rows
            {cleanupRows.length > 0 &&
              ` · ${cleanupRows[cleanupRows.length - 1]?.datetime.slice(0, 10)} … ${cleanupRows[0]?.datetime.slice(0, 10)}`}
          </p>
          <button
            type="button"
            className={styles.danger}
            onClick={() => void onCleanup()}
            disabled={busy || rowsLoading || !cleanupRows.length}
          >
            Set {cleanupRows.length} rows inactive
          </button>
          {cleanupRows.length > 0 && (
            <ul className={styles.list}>
              {cleanupRows.map(r => (
                <li key={r.id} onClick={() => void scrollToRow(r.id)} title="Scroll to row">
                  <span className={styles.id}>#{r.id}</span>
                  <span className={styles.subject}>{r.subject}</span>
                  <span className={styles.state}>{r.datetime.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {progress && (
        <div className={styles.progress}>
          <div>
            {progress.label}: {progress.done}/{progress.total}
          </div>
          <div className={styles.bar}>
            <div style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }} />
          </div>
          <button type="button" className={styles.ghost} onClick={() => abortRef.current?.abort()}>
            Cancel (Esc)
          </button>
        </div>
      )}

      {tableStale && !progress && (
        <p className={styles.stale}>
          The page table shows old data.{' '}
          <button type="button" className={styles.link} onClick={() => location.reload()}>
            Reload page
          </button>
        </p>
      )}

      {log.length > 0 && (
        <details className={styles.log} open={log.some(l => !l.ok)}>
          <summary>
            Log ({log.filter(l => l.ok).length} ok, {log.filter(l => !l.ok).length} failed)
          </summary>
          {log.map((l, i) => (
            <div key={i} className={l.ok ? undefined : styles.logError}>
              {l.ok ? '✔' : '✘'} {l.text}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
