import type { CSSProperties, ReactNode } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import {
  formatDay,
  formatDuration,
  isOpen,
  parseDuration,
  type Approval,
  type ApprovalType,
  type EventItem,
  type Group,
  type Sort,
  type SortKey,
  type Stamp,
  type TimeCell,
  type TimeField,
} from './model';
import styles from './timestamps.module.scss';

export type Edit =
  | { kind: 'time'; stamp: Stamp; field: TimeField }
  | { kind: 'comment'; stamp: Stamp }
  | { kind: 'event'; stamp: Stamp; event: EventItem };

type StampTableProps = {
  groups: Group[];
  /** All loaded rows: they decide which columns are worth showing. */
  stamps: readonly Stamp[];
  extraHeads: string[];
  allColumns: boolean;
  sort: Sort | null;
  busy: ReadonlySet<string>;
  onSort: (key: SortKey) => void;
  onEdit: (edit: Edit) => void;
  onDecide: (stamp: Stamp, type: ApprovalType, approval: Approval, approve: boolean) => void;
};

export const Diff = ({ value }: { value: string }) => {
  const seconds = parseDuration(value);
  if (seconds === null) return <>{value}</>;
  return (
    <span className={clsx(seconds < 0 && styles.minus, seconds > 0 && styles.plus)}>
      {formatDuration(seconds, true)}
    </span>
  );
};

type Column = {
  id: string;
  label: string;
  sort?: SortKey;
  number?: boolean;
  /** Shown only when a row has something in it. */
  used: boolean;
  /** Empty in the second stamp of a day. */
  render: (stamp: Stamp, previous: Stamp | undefined) => ReactNode;
};

export const StampTable = ({
  groups,
  stamps,
  extraHeads,
  allColumns,
  sort,
  busy,
  onSort,
  onEdit,
  onDecide,
}: StampTableProps) => {
  const some = (read: (stamp: Stamp) => unknown) => stamps.some(stamp => !!read(stamp));
  const several = (read: (stamp: Stamp) => string) => new Set(stamps.map(read)).size > 1;

  const time = (stamp: Stamp, field: TimeField) => (
    <Time
      stamp={stamp}
      cell={field === 'time_from' ? stamp.from : stamp.to}
      field={field}
      onEdit={() => onEdit({ kind: 'time', stamp, field })}
    />
  );
  const approval = (stamp: Stamp, type: ApprovalType) => (
    <Decision
      approval={stamp[type]}
      supervisor={stamp.supervisors[type]}
      onDecide={approve => onDecide(stamp, type, stamp[type], approve)}
    />
  );

  const columns: Column[] = [
    {
      id: 'day',
      label: 'Day',
      sort: 'day',
      used: true,
      render: (stamp, previous) => {
        const repeated = previous?.from.date === stamp.from.date && previous.login === stamp.login;
        return (
          <span className={clsx(repeated && styles.repeated)}>
            <span className={styles.weekday}>{stamp.weekday.slice(0, 3)}</span> {formatDay(stamp.from.date)}
          </span>
        );
      },
    },
    {
      id: 'person',
      label: 'Person',
      sort: 'person',
      used: several(({ login }) => login),
      // the native script shows its card for this class
      render: ({ login, person }) => (
        <span className="js-employee-preview" data-username={login}>
          {person}
        </span>
      ),
    },
    {
      id: 'department',
      label: 'Department',
      sort: 'department',
      used: several(({ department }) => department),
      render: ({ department }) => department,
    },
    {
      id: 'company',
      label: 'Company',
      sort: 'company',
      used: several(({ company }) => company),
      render: ({ company }) => company,
    },
    { id: 'from', label: 'From', sort: 'from', number: true, used: true, render: stamp => time(stamp, 'time_from') },
    { id: 'to', label: 'To', sort: 'to', number: true, used: true, render: stamp => time(stamp, 'time_to') },
    {
      id: 'worked',
      label: 'Working time',
      sort: 'worked',
      number: true,
      used: true,
      render: stamp => (isOpen(stamp) ? <span className={styles.open}>Open</span> : stamp.worked),
    },
    {
      id: 'diff',
      label: 'Difference',
      sort: 'diff',
      number: true,
      used: true,
      render: ({ diff }) => <Diff value={diff} />,
    },
    {
      id: 'absence',
      label: 'Absence',
      sort: 'absence',
      used: some(({ absence }) => absence),
      render: ({ absence, color }) =>
        absence && (
          <span className={styles.absence}>
            {color && <span className={base.swatch} style={{ background: color }} />}
            {absence}
          </span>
        ),
    },
    {
      id: 'event',
      label: 'Event',
      sort: 'event',
      used: some(({ events }) => events.some(({ label, canEdit }) => label || canEdit)),
      render: stamp =>
        stamp.events.map((event, index) => (
          <Event key={event.eventId || index} event={event} onEdit={() => onEdit({ kind: 'event', stamp, event })} />
        )),
    },
    {
      id: 'comment',
      label: 'Comment',
      sort: 'comment',
      used: true,
      render: stamp =>
        stamp.canComment ? (
          <button
            type="button"
            className={clsx(styles.cellButton, styles.comment, !stamp.comment && styles.quiet)}
            onClick={() => onEdit({ kind: 'comment', stamp })}
          >
            {stamp.comment || 'Add comment'}
          </button>
        ) : (
          <span className={styles.comment}>{stamp.comment}</span>
        ),
    },
    {
      id: 'break',
      label: 'Break time',
      number: true,
      used: some(({ breakTime }) => breakTime),
      render: ({ breakTime }) => breakTime,
    },
    {
      id: 'breakSum',
      label: 'Break time sum',
      number: true,
      used: some(({ breakSum }) => breakSum),
      render: ({ breakSum }) => breakSum,
    },
    {
      id: 'breakDiff',
      label: 'Break difference',
      number: true,
      used: some(({ breakDiff }) => breakDiff),
      render: ({ breakDiff }) => <Diff value={breakDiff} />,
    },
    {
      id: 'approval',
      label: 'Approval',
      sort: 'approval',
      used: some(stamp => stamp.approval),
      render: stamp =>
        stamp.approval && (
          <span
            className={clsx(
              styles.status,
              stamp.approval === 'Yes' && styles.statusYes,
              stamp.approval === 'No' && styles.statusNo,
            )}
          >
            {{ Yes: 'Approved', No: 'Declined' }[stamp.approval] ?? stamp.approval}
          </span>
        ),
    },
    {
      id: 'direct',
      label: 'Direct supervisor',
      used: some(({ direct }) => direct.text || direct.log || direct.canDecide),
      render: stamp => approval(stamp, 'direct'),
    },
    {
      id: 'main',
      label: 'Main supervisor',
      used: some(({ main }) => main.text || main.log || main.canDecide),
      render: stamp => approval(stamp, 'main'),
    },
    ...extraHeads.map((label, index) => ({
      id: `extra-${index}`,
      label,
      used: some(({ extra }) => extra[index]),
      render: ({ extra }: Stamp) => extra[index],
    })),
  ];
  const shown = columns.filter(({ used }) => used || allColumns);

  return (
    <div className={clsx(base.tableWrap, styles.tableWrap)}>
      <table className={clsx(base.table, styles.table)}>
        <thead>
          <tr>
            {shown.map(({ id, label, sort: key, number }) => {
              const isSorted = !!key && sort?.key === key;
              return (
                <th
                  key={id}
                  scope="col"
                  className={clsx(number && styles.number)}
                  aria-sort={isSorted ? (sort.descending ? 'descending' : 'ascending') : undefined}
                >
                  {key ? (
                    <button type="button" className={styles.sortButton} onClick={() => onSort(key)}>
                      {label}
                      <Icon
                        icon={isSorted && sort.descending ? 'mdi:arrow-down' : 'mdi:arrow-up'}
                        width="13"
                        height="13"
                        className={clsx(!isSorted && base.invisible)}
                      />
                    </button>
                  ) : (
                    label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        {groups.map(group => (
          <tbody key={group.key}>
            {group.label && (
              <tr className={styles.groupRow}>
                <th colSpan={shown.length} scope="rowgroup">
                  <strong>{group.label}</strong>
                  <span>Worked {formatDuration(group.worked)}</span>
                  <span>
                    Difference <Diff value={formatDuration(group.diff)} />
                  </span>
                </th>
              </tr>
            )}
            {group.stamps.map((stamp, index) => (
              <tr
                key={stamp.key}
                className={clsx(stamp.color && styles.tinted)}
                style={stamp.color ? ({ '--tint': stamp.color } as CSSProperties) : undefined}
                aria-busy={busy.has(stamp.key)}
              >
                {shown.map(({ id, number, render }) => (
                  <td key={id} className={clsx(number && styles.number)}>
                    {render(stamp, group.stamps[index - 1])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
};

type TimeProps = { stamp: Stamp; cell: TimeCell; field: TimeField; onEdit: () => void };

const Time = ({ stamp, cell, field, onEdit }: TimeProps) => {
  const label = field === 'time_from' ? 'From' : 'To';
  const otherDay = field === 'time_to' && cell.date !== '' && cell.date !== stamp.from.date;
  return (
    <>
      {cell.stampId ? (
        <button
          type="button"
          className={clsx(styles.cellButton, !cell.time && styles.quiet)}
          aria-label={`${label}, ${formatDay(stamp.from.date)}: ${cell.time || 'open'}. Change`}
          title="Change the time"
          onClick={onEdit}
        >
          {cell.time || 'Not yet'}
        </button>
      ) : (
        <span className={base.muted}>{cell.time}</span>
      )}
      {otherDay && <span className={styles.note}>{formatDay(cell.date)}</span>}
      {cell.requested && (
        <span className={clsx(styles.note, styles.requested)}>
          {cell.requested === 'requested' ? 'Change requested' : `Requested ${cell.requested}`}
        </span>
      )}
      {cell.note && <span className={styles.note}>{cell.note}</span>}
    </>
  );
};

const Event = ({ event, onEdit }: { event: EventItem; onEdit: () => void }) => {
  const text = [event.label, event.time].filter(Boolean).join(' ');
  return (
    <div>
      {event.canEdit || event.canEditTime ? (
        <button type="button" className={clsx(styles.cellButton, !text && styles.quiet)} onClick={onEdit}>
          {text || 'Add event'}
        </button>
      ) : (
        text
      )}
      {event.log && <span className={styles.note}>{event.log}</span>}
    </div>
  );
};

type DecisionProps = { approval: Approval; supervisor: string; onDecide: (approve: boolean) => void };

const Decision = ({ approval, supervisor, onDecide }: DecisionProps) => (
  <div title={supervisor ? `Supervisor: ${supervisor}` : undefined}>
    {{ Yes: 'Approved', No: 'Declined' }[approval.text] ?? approval.text}
    {approval.log && <span className={styles.note}>{approval.log}</span>}
    {approval.canDecide && (
      <span className={styles.decide}>
        <button type="button" className={base.textButton} onClick={() => onDecide(true)}>
          Approve
        </button>
        <button type="button" className={base.textButton} onClick={() => onDecide(false)}>
          Decline
        </button>
      </span>
    )}
  </div>
);
