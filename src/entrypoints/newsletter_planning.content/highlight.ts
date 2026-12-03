/**
 * Colours rows of the page's own table by planning row id. The table is React-rendered
 * (rows can be re-created on sort / filter / refetch), so marks are kept in a map and
 * re-applied by a MutationObserver. Marks are a data attribute; styles live in one <style>.
 */

export type RowMark = 'pack' | 'sunday' | 'armed' | 'done' | 'error' | 'cleanup';

const ATTR = 'data-prolo-plan';
const STYLE_ID = 'prolo-newsletter-planning-marks';

const CSS = `
tr[${ATTR}] td { transition: background .3s ease; }
tr[${ATTR}="pack"] td { background: #ffe599 !important; }
tr[${ATTR}="sunday"] td { background: #b7e1b9 !important; }
tr[${ATTR}="armed"] td { background: #fff3a0 !important; }
tr[${ATTR}="armed"] td:first-child { box-shadow: inset 4px 0 0 #e0a800; }
tr[${ATTR}="done"] td { background: #d6ecd7 !important; }
tr[${ATTR}="error"] td { background: #f8d0ce !important; }
tr[${ATTR}="cleanup"] td { background: #e8e2e2 !important; text-decoration: line-through; }
`;

const marks = new Map<number, RowMark>();
let observer: MutationObserver | null = null;
let scheduled = false;

function findPlanningTable(): HTMLTableElement | null {
  const header = Array.from(document.querySelectorAll('th')).find(
    th => th.textContent?.trim() === 'Planned Start time',
  );
  return header?.closest('table') ?? null;
}

function rowId(tr: HTMLTableRowElement): number | null {
  const first = tr.querySelector(':scope > td');
  const n = Number(first?.textContent?.trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

function apply() {
  scheduled = false;
  const table = findPlanningTable();
  if (!table) return;
  table.querySelectorAll<HTMLTableRowElement>('tr').forEach(tr => {
    const id = rowId(tr);
    const mark = id === null ? undefined : marks.get(id);
    if (mark) {
      if (tr.getAttribute(ATTR) !== mark) tr.setAttribute(ATTR, mark);
    } else if (tr.hasAttribute(ATTR)) {
      tr.removeAttribute(ATTR);
    }
  });
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(apply);
}

function ensureSetup() {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  if (!observer) {
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

/** Replaces all marks. */
export function setMarks(ids: Iterable<number>, mark: RowMark) {
  ensureSetup();
  marks.clear();
  for (const id of ids) marks.set(id, mark);
  schedule();
}

/** Replaces all marks with per-row marks. */
export function replaceMarks(entries: Iterable<[number, RowMark]>) {
  ensureSetup();
  marks.clear();
  for (const [id, mark] of entries) marks.set(id, mark);
  schedule();
}

export function setMark(id: number, mark: RowMark) {
  ensureSetup();
  marks.set(id, mark);
  schedule();
}

export function clearMarks() {
  marks.clear();
  schedule();
}

function findRow(id: number): HTMLTableRowElement | undefined {
  const table = findPlanningTable();
  return Array.from(table?.querySelectorAll<HTMLTableRowElement>('tr') ?? []).find(r => rowId(r) === id);
}

/**
 * Scrolls the page table to the row. The table is virtualized (only rows near the viewport
 * exist), so when the row isn't rendered the page is scrolled down from the top in steps
 * until it appears.
 */
export async function scrollToRow(id: number) {
  let tr = findRow(id);
  if (!tr) {
    const step = Math.max(window.innerHeight * 0.8, 300);
    for (let y = 0; y <= document.documentElement.scrollHeight && !tr; y += step) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 80));
      tr = findRow(id);
    }
  }
  tr?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
