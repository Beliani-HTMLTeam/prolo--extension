import { memo, useEffect, useRef } from 'react';
import clsx from 'clsx';
import { issueUrl } from '@/entrypoints/start_page.content/IssueCard';
import { formatAgo, parseServerDate, splitIssueText } from '@/entrypoints/start_page.content/model';
import { isRestricted, type ListIssue } from './model';
import type { Option } from './options';
import { CommentButton, LinkButtons, Priority, Progress, Tags } from './parts';
import styles from './list.module.scss';

export type RowActions = {
  onOpenComments: (issue: ListIssue) => void;
  onPickTag: (tagId: string) => void;
  onPickSolver: (login: string) => void;
  onPriority: (issue: ListIssue, priorityId: string) => void;
  onStatus: (issue: ListIssue, status: 'open' | 'close') => void;
  onSelect: (id: string, selected: boolean, range: boolean) => void;
};

type RowProps = RowActions & {
  issue: ListIssue;
  mine: boolean;
  selected: boolean;
  busy: boolean;
  priorities: readonly Option[];
};

const Row = memo(({ issue, mine, selected, busy, priorities, ...actions }: RowProps) => {
  const { title, subtitle } = splitIssueText(issue.issue);
  const created = parseServerDate(issue.added_time);
  const isOpen = issue.status !== 'close';
  const priority = priorities.find(({ label }) => label === issue.issue_priority);
  const isLow = issue.issue_priority === 'Low';

  return (
    <tr className={clsx(mine && styles.mine, selected && styles.selected, !isOpen && styles.closed)} aria-busy={busy}>
      <td className={styles.cellCheck}>
        <input
          type="checkbox"
          aria-label={`Select issue ${issue.id}`}
          checked={selected}
          onChange={event =>
            actions.onSelect(issue.id, event.target.checked, (event.nativeEvent as MouseEvent).shiftKey)
          }
        />
      </td>
      <td className={styles.cellSubject}>
        <a className={styles.title} href={issueUrl(issue.id)} target="_blank" rel="noreferrer">
          {title || `Issue ${issue.id}`}
        </a>
        {subtitle && (
          <p className={styles.subtitle} title={subtitle}>
            {subtitle}
          </p>
        )}
        <Tags issue={issue} onPick={actions.onPickTag} />
      </td>
      <td className={styles.cellId}>{issue.id}</td>
      <td>
        {issue.issue_board_name && <div>{issue.issue_board_name}</div>}
        {issue.issue_board_column_name && <div className={styles.muted}>{issue.issue_board_column_name}</div>}
      </td>
      <td>
        {issue.solving_resp_username ? (
          <button
            type="button"
            className={clsx(styles.person, mine && styles.me)}
            title="Show only this person's issues"
            onClick={() => actions.onPickSolver(issue.solving_resp_username ?? '')}
          >
            {issue.solving_user_name || issue.solving_resp_username}
          </button>
        ) : (
          <span className={styles.muted}>Nobody</span>
        )}
      </td>
      <td>
        <div title="Reporting user">{issue.added_person}</div>
        {issue.user_name && issue.user_name !== issue.added_person && (
          <div className={styles.muted} title="Responsible user">
            {issue.user_name}
          </div>
        )}
      </td>
      <td>
        {issue.allow_change_priority && priority ? (
          <select
            className={clsx(styles.priority, isLow && styles.lowPriority)}
            style={isLow ? undefined : { background: issue.issue_priority_color }}
            aria-label={`Priority of issue ${issue.id}`}
            disabled={busy}
            value={priority.value}
            onChange={event => actions.onPriority(issue, event.target.value)}
          >
            {priorities.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          <Priority issue={issue} title="You cannot change this priority" />
        )}
      </td>
      <td className={styles.cellProgress}>
        <Progress issue={issue} />
      </td>
      <td className={styles.cellDate} title={issue.added_time}>
        {created && formatAgo(created)}
      </td>
      <td className={styles.cellActions}>
        <div>
          <LinkButtons issue={issue} />
          <CommentButton issue={issue} onOpen={actions.onOpenComments} />
          <button
            type="button"
            className={clsx(styles.textButton, styles.rowAction)}
            disabled={busy}
            onClick={() => actions.onStatus(issue, isOpen ? 'close' : 'open')}
          >
            {isOpen ? 'Close' : 'Reopen'}
          </button>
        </div>
      </td>
    </tr>
  );
});
Row.displayName = 'Row';

/** Takes its place in the list, so that the rows match the total, but there is nothing to open or change. */
const RestrictedRow = ({ id }: { id: string }) => (
  <tr>
    <td className={styles.cellCheck} />
    <td className={styles.cellSubject}>
      <span className={styles.muted}>No access to this issue</span>
    </td>
    <td className={styles.cellId}>{id}</td>
    <td colSpan={7} />
  </tr>
);

type IssueTableProps = RowActions & {
  issues: readonly ListIssue[];
  username: string;
  selection: ReadonlySet<string>;
  busy: ReadonlySet<string>;
  priorities: readonly Option[];
  onSelectAll: (selected: boolean) => void;
};

export const IssueTable = ({
  issues,
  username,
  selection,
  busy,
  priorities,
  onSelectAll,
  ...actions
}: IssueTableProps) => {
  const allRef = useRef<HTMLInputElement>(null);
  const selectable = issues.filter(issue => !isRestricted(issue));
  const selectedCount = selectable.filter(({ id }) => selection.has(id)).length;
  const allSelected = selectable.length > 0 && selectedCount === selectable.length;
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = selectedCount > 0 && !allSelected;
  }, [selectedCount, allSelected]);

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.cellCheck}>
              <input
                ref={allRef}
                type="checkbox"
                aria-label="Select all issues on this page"
                checked={allSelected}
                onChange={event => onSelectAll(event.target.checked)}
              />
            </th>
            <th>Subject</th>
            <th>Number</th>
            <th>Board</th>
            <th>Solving</th>
            <th>Reported / responsible</th>
            <th>Priority</th>
            <th>Checklists</th>
            <th>Age</th>
            <th>
              <span className={styles.srOnly}>Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {issues.map(issue =>
            isRestricted(issue) ? (
              <RestrictedRow key={issue.id} id={issue.id} />
            ) : (
              <Row
                key={issue.id}
                issue={issue}
                mine={issue.solving_resp_username === username}
                selected={selection.has(issue.id)}
                busy={busy.has(issue.id)}
                priorities={priorities}
                {...actions}
              />
            ),
          )}
        </tbody>
      </table>
    </div>
  );
};
