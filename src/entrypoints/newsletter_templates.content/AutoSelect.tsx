import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { EMPTY_RANGE, type KeepRange } from './oldSelection';
import { plural } from './model';
import styles from './templates.module.scss';

type AutoSelectProps = {
  before: string;
  ranges: readonly KeepRange[];
  /** How many newsletters of the list would be selected. */
  count: number;
  disabled: boolean;
  onBefore: (before: string) => void;
  onRanges: (ranges: KeepRange[]) => void;
  onSelect: () => void;
};

/** Selects the old newsletters, except for the ones to keep. */
export const AutoSelect = ({ before, ranges, count, disabled, onBefore, onRanges, onSelect }: AutoSelectProps) => {
  const change = (index: number, next: Partial<KeepRange>) =>
    onRanges(ranges.map((range, position) => (position === index ? { ...range, ...next } : range)));

  return (
    <section className={clsx(base.filters, styles.autoSelect)} aria-label="Auto-select">
      <div className={base.filterRow}>
        <label className={base.checkbox}>
          Created before
          <input type="date" value={before} onChange={event => onBefore(event.target.value)} />
        </label>
        <button type="button" className={base.primaryButton} disabled={disabled || count === 0} onClick={onSelect}>
          Select {plural(count)}
        </button>
      </div>
      <div className={base.filterRow}>
        <span>Keep IDs</span>
        {ranges.map((range, index) => (
          <span key={index} className={styles.range} role="group" aria-label={`Kept range ${index + 1}`}>
            <input
              type="text"
              inputMode="numeric"
              placeholder="from"
              aria-label="From ID"
              value={range.from}
              onChange={event => change(index, { from: event.target.value })}
            />
            –
            <input
              type="text"
              inputMode="numeric"
              placeholder="to"
              aria-label="To ID"
              value={range.to}
              onChange={event => change(index, { to: event.target.value })}
            />
            <button
              type="button"
              className={base.iconButton}
              aria-label="Remove range"
              title="Remove range"
              onClick={() => {
                const left = ranges.filter((_, position) => position !== index);
                onRanges(left.length > 0 ? left : [EMPTY_RANGE]);
              }}
            >
              <Icon icon="mdi:close" width="14" height="14" />
            </button>
          </span>
        ))}
        <button type="button" className={base.textButton} onClick={() => onRanges([...ranges, EMPTY_RANGE])}>
          Add range
        </button>
      </div>
      <p className={base.muted}>
        Only newsletters shown in the list are selected. The bookmark next to an ID puts it into a range: click the
        first and the last one to keep.
      </p>
    </section>
  );
};
