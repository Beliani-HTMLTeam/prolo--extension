import type { CSSProperties } from 'react';
import clsx from 'clsx';
import type { Period } from '@/entrypoints/timestamp_filter.content/filters';
import { formatDay } from '@/entrypoints/timestamp_filter.content/model';
import { getSpan, getTicks, groupEntries, isDeclined, type Entry } from './model';
import styles from './vacation.module.scss';

type TimelineProps = {
  entries: readonly Entry[];
  period: Period;
  today: string;
  onOpen: (entry: Entry) => void;
};

/** One line per person, one bar per absence. */
export const Timeline = ({ entries, period, today, onOpen }: TimelineProps) => {
  const now = getSpan({ from: today, to: today }, period);
  const ticks = getTicks(period).map(day => ({ day, left: getSpan({ from: day, to: day }, period)!.left }));
  const lines = ticks.map(({ day, left }) => (
    <span key={day} className={styles.gridLine} style={{ left: `${left}%` }} />
  ));

  return (
    <div className={styles.timeline}>
      <div className={styles.timelineRow}>
        <span />
        <div className={styles.ticks} aria-hidden="true">
          {ticks.map(({ day, left }) => (
            <span key={day} style={{ left: `${left}%` }}>
              {formatDay(day)}
            </span>
          ))}
        </div>
      </div>
      {groupEntries(entries, 'person').map(group => (
        <div key={group.key} className={styles.timelineRow}>
          <span className={styles.timelineName} title={group.label}>
            {group.label}
          </span>
          <div className={styles.track}>
            {lines}
            {now && <span className={styles.now} style={{ left: `${now.left}%` }} title="Today" />}
            {group.entries.map(entry => {
              const span = getSpan(entry, period);
              if (!span) return null;
              const range =
                entry.from === entry.to ? formatDay(entry.from) : `${formatDay(entry.from)} – ${formatDay(entry.to)}`;
              const status = { Yes: 'approved', No: 'declined' }[entry.approval] ?? entry.approval.toLowerCase();
              const text = [entry.type, range, status].filter(Boolean).join(', ');
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={clsx(
                    styles.bar,
                    entry.approval !== 'Yes' && styles.barOpen,
                    isDeclined(entry) && styles.barDeclined,
                  )}
                  style={
                    {
                      left: `${span.left}%`,
                      width: `${span.width}%`,
                      '--bar': entry.color || undefined,
                    } as CSSProperties
                  }
                  title={text}
                  aria-label={`${entry.person}: ${text}. Show in the list`}
                  onClick={() => onOpen(entry)}
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};
