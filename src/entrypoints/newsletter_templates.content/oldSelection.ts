import type { Newsletter } from './model';

/** Newsletters that stay active, as typed: from one ID to the other. */
export type KeepRange = { from: string; to: string };

export const EMPTY_RANGE: KeepRange = { from: '', to: '' };

const readId = (value: string): number | null => {
  const id = Number(value.trim());
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** Either end may be the higher one, and one alone keeps just that newsletter. */
function readRange({ from, to }: KeepRange): [number, number] | null {
  const start = readId(from) ?? readId(to);
  const end = readId(to) ?? start;
  return start === null || end === null ? null : [Math.min(start, end), Math.max(start, end)];
}

export function getKeptCheck(ranges: readonly KeepRange[]): (id: number) => boolean {
  const known = ranges.map(readRange).filter(range => range !== null);
  return id => known.some(([start, end]) => id >= start && id <= end);
}

/** Puts the ID into the first free field, or into a new range. */
export function addToRanges(ranges: readonly KeepRange[], id: number): KeepRange[] {
  const index = ranges.findIndex(({ from, to }) => !from.trim() || !to.trim());
  if (index < 0) return [...ranges, { from: String(id), to: '' }];
  return ranges.map((range, position) => {
    if (position !== index) return range;
    return range.from.trim() ? { ...range, to: String(id) } : { ...range, from: String(id) };
  });
}

/** Same day of the month before, or its last day: 31 December → 30 November. */
export function getMonthAgo(today: string): string {
  const [year, month, day] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 2, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** IDs of the newsletters created before the day, without the kept ones. */
export const findOld = (rows: readonly Newsletter[], before: string, isKept: (id: number) => boolean): number[] =>
  before === ''
    ? []
    : rows
        .filter(({ id, created }) => created !== '' && created.slice(0, 10) < before && !isKept(id))
        .map(({ id }) => id);
