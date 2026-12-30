import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { formatDay } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import {
  countPeople,
  isDeclined,
  type Approval,
  type ApprovalType,
  type Entry,
  type Group,
  type Log,
  type Sort,
  type SortKey,
} from './model';
import styles from './vacation.module.scss';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const Status = ({ text }: { text: string }) =>
  text && (
    <span className={clsx(shared.status, text === 'Yes' && shared.statusYes, text === 'No' && shared.statusNo)}>
      {{ Yes: 'Approved', No: 'Declined' }[text] ?? text}
    </span>
  );

type EntryTableProps = {
  groups: Group[];
  /** All loaded rows: they decide which columns are worth showing. */
  entries: readonly Entry[];
  extraHeads: string[];
  allColumns: boolean;
  sort: Sort;
  today: string;
  busy: ReadonlySet<string>;
  /** Row to scroll to, picked on the timeline. */
  marked: string | null;
  /** null when nothing can be done with picked rows. */
  picked: ReadonlySet<string> | null;
  onPick: (ids: ReadonlySet<string>) => void;
  onSort: (key: SortKey) => void;
  onEdit: (entry: Entry) => void;
  onDecide: (entry: Entry, type: ApprovalType, value: string) => void;
};

type Column = {
  id: string;
  label: string;
  title?: string;
  sort?: SortKey;
  number?: boolean;
  /** Shown only when a row has something in it. */
  used: boolean;
  render: (entry: Entry) => ReactNode;
};

export const EntryTable = ({
  groups,
  entries,
  extraHeads,
  allColumns,
  sort,
  today,
  busy,
  marked,
  picked,
  onPick,
  onSort,
  onEdit,
  onDecide,
}: EntryTableProps) => {
  const markedRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (marked) markedRef.current?.scrollIntoView({ block: 'center' });
  }, [marked]);

  const some = (read: (entry: Entry) => unknown) => entries.some(entry => !!read(entry));
  const several = (read: (entry: Entry) => string) => new Set(entries.map(read)).size > 1;
  const approval = (entry: Entry, type: ApprovalType) => (
    <Decision
      approval={entry[type]}
      label={`${type === 'direct' ? 'Direct' : 'Main'} supervisor, ${entry.person}, ${formatDay(entry.from)}`}
      disabled={busy.has(entry.id)}
      onDecide={value => onDecide(entry, type, value)}
    />
  );
  const canEdit = ({ editable }: Entry) => editable.from || editable.to || editable.type;

  const columns: Column[] = [
    {
      id: 'person',
      label: 'Employee',
      sort: 'person',
      used: countPeople(entries) > 1,
      render: ({ login, person }) =>
        login ? <a href={`/user.php?original_username=${encodeURIComponent(login)}`}>{person}</a> : person,
    },
    {
      id: 'type',
      label: 'Absence',
      sort: 'type',
      used: true,
      render: ({ type, color, logs }) => (
        <>
          <span className={shared.absence}>
            {color && <span className={base.swatch} style={{ background: color }} />}
            {type || 'Not set'}
          </span>
          <History log={logs.type} />
        </>
      ),
    },
    {
      id: 'from',
      label: 'From',
      sort: 'from',
      used: true,
      render: ({ from, logs }) => <Day iso={from} log={logs.from} today={today} />,
    },
    {
      id: 'to',
      label: 'To',
      sort: 'to',
      used: true,
      render: ({ to, logs }) => <Day iso={to} log={logs.to} today={today} />,
    },
    {
      id: 'days',
      label: 'Days',
      title: 'Vac days',
      sort: 'days',
      number: true,
      used: true,
      render: ({ days }) => days,
    },
    {
      id: 'daysLeft',
      label: 'Vacation left',
      title: 'Vacation days left after this entry',
      sort: 'daysLeft',
      number: true,
      used: true,
      render: ({ daysLeft }) => daysLeft,
    },
    {
      id: 'absenceDays',
      label: 'Absence days',
      sort: 'absenceDays',
      number: true,
      used: some(({ absenceDays }) => absenceDays),
      render: ({ absenceDays }) => absenceDays,
    },
    {
      id: 'absenceYear',
      label: 'Last 365 days',
      title: 'Absence days, last 365 days',
      sort: 'absenceYear',
      number: true,
      used: some(({ absenceYear }) => absenceYear),
      render: ({ absenceYear }) => absenceYear,
    },
    {
      id: 'company',
      label: 'Company',
      sort: 'company',
      used: several(({ company }) => company),
      render: ({ company }) => company,
    },
    {
      id: 'approval',
      label: 'Approval',
      sort: 'approval',
      used: true,
      render: entry => <Status text={entry.approval} />,
    },
    {
      id: 'direct',
      label: 'Direct supervisor',
      used: some(({ direct }) => direct.text || direct.options.length),
      render: entry => approval(entry, 'direct'),
    },
    {
      id: 'main',
      label: 'Main supervisor',
      used: some(({ main }) => main.text || main.options.length),
      render: entry => approval(entry, 'main'),
    },
    {
      id: 'comment',
      label: 'Comment',
      sort: 'comment',
      used: true,
      render: entry =>
        entry.editable.comment ? (
          <button
            type="button"
            className={clsx(shared.cellButton, shared.comment, !entry.comment && shared.quiet)}
            onClick={() => onEdit(entry)}
          >
            {entry.comment || 'Add comment'}
          </button>
        ) : (
          <span className={shared.comment}>{entry.comment}</span>
        ),
    },
    {
      id: 'filed',
      label: 'In personnel files',
      sort: 'filed',
      used: some(({ filed }) => filed && filed !== 'No'),
      render: ({ filed }) => filed,
    },
    {
      id: 'created',
      label: 'Applied',
      sort: 'created',
      used: true,
      render: ({ created }) => (
        <span className={base.muted} title={created}>
          {formatDay(created.slice(0, 10), true)}
        </span>
      ),
    },
    ...extraHeads.map((label, index) => ({
      id: `extra-${index}`,
      label,
      used: some(({ extra }) => extra[index]),
      render: ({ extra }: Entry) => extra[index],
    })),
    {
      id: 'edit',
      label: '',
      used: some(canEdit),
      render: entry =>
        canEdit(entry) && (
          <button
            type="button"
            className={base.iconButton}
            aria-label={`Change ${entry.type}, ${formatDay(entry.from)}`}
            title="Change"
            disabled={busy.has(entry.id)}
            onClick={() => onEdit(entry)}
          >
            <Icon icon="mdi:pencil-outline" width="16" height="16" />
          </button>
        ),
    },
  ];
  const shown = columns.filter(({ id, used }) => used || (allColumns && id !== 'edit'));

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    onPick(next);
  };
  const allPicked = !!picked && entries.length > 0 && entries.every(({ id }) => picked.has(id));

  return (
    <div className={clsx(base.tableWrap, shared.tableWrap)}>
      <table className={clsx(base.table, shared.table, styles.table)}>
        <thead>
          <tr>
            {picked && (
              <th scope="col" className={base.cellCheck}>
                <input
                  type="checkbox"
                  aria-label="Select all rows"
                  checked={allPicked}
                  onChange={() => onPick(new Set(allPicked ? [] : entries.map(({ id }) => id)))}
                />
              </th>
            )}
            {shown.map(({ id, label, title, sort: key, number }) => {
              const isSorted = !!key && sort.key === key;
              return (
                <th
                  key={id}
                  scope="col"
                  title={title}
                  className={clsx(number && shared.number)}
                  aria-sort={isSorted ? (sort.descending ? 'descending' : 'ascending') : undefined}
                >
                  {key ? (
                    <button type="button" className={shared.sortButton} onClick={() => onSort(key)}>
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
              <tr className={shared.groupRow}>
                <th colSpan={shown.length + (picked ? 1 : 0)} scope="rowgroup">
                  <strong>{group.label}</strong>
                  <span>{plural(group.days, 'day')}</span>
                </th>
              </tr>
            )}
            {group.entries.map(entry => (
              <tr
                key={entry.id}
                ref={entry.id === marked ? markedRef : undefined}
                className={clsx(
                  (entry.id === marked || picked?.has(entry.id)) && base.selected,
                  isDeclined(entry) && styles.declined,
                )}
                aria-busy={busy.has(entry.id)}
              >
                {picked && (
                  <td className={base.cellCheck}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${entry.person}, ${entry.type}, ${formatDay(entry.from)}`}
                      checked={picked.has(entry.id)}
                      onChange={() => toggle(entry.id)}
                    />
                  </td>
                )}
                {shown.map(({ id, number, render }) => (
                  <td key={id} className={clsx(number && shared.number)}>
                    {render(entry)}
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

const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

const Day = ({ iso, log, today }: { iso: string; log: Log; today: string }) => {
  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  return (
    <span className={styles.day}>
      {isDate && <span className={shared.weekday}>{weekday.format(new Date(`${iso}T00:00:00Z`))}</span>}{' '}
      {formatDay(iso, iso.slice(0, 4) !== today.slice(0, 4))}
      <History log={log} />
    </span>
  );
};

/** Who changed the value last; opens all its changes. */
const History = ({ log }: { log: Log }) =>
  log.url && (
    <a
      className={styles.history}
      href={log.url}
      target="_blank"
      rel="noreferrer"
      title={log.text}
      aria-label={`Changes: ${log.text}`}
    >
      <Icon icon="mdi:history" width="13" height="13" />
    </a>
  );

type DecisionProps = { approval: Approval; label: string; disabled: boolean; onDecide: (value: string) => void };

const Decision = ({ approval, label, disabled, onDecide }: DecisionProps) => (
  <>
    {approval.options.length > 0 ? (
      <select
        aria-label={label}
        value={approval.value}
        disabled={disabled}
        onChange={event => onDecide(event.target.value)}
      >
        {!approval.options.some(({ value }) => value === approval.value) && (
          <option value={approval.value}>{approval.text || 'Decide…'}</option>
        )}
        {approval.options.map(({ value, label: text }) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    ) : (
      <Status text={approval.text} />
    )}
    {approval.calendarUrl && (
      <a className={styles.history} href={approval.calendarUrl} title="Calendar file" aria-label="Calendar file">
        <Icon icon="mdi:calendar-export" width="14" height="14" />
      </a>
    )}
    {approval.log && <span className={shared.note}>{approval.log}</span>}
  </>
);
