import { memo, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { useChecklistSummary } from './hooks';
import {
  daysFromToday,
  formatAgo,
  formatDays,
  getIssueDate,
  getIssueKind,
  getLinkButtons,
  isMyIssue,
  parseServerDate,
  splitIssueText,
  type BoardIssue,
  type CheckGroup,
} from './model';
import styles from './start.module.scss';

const MAX_CHIPS = 8;
const dateFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export const issueUrl = (id: string) => `/react/logs/issue_logs/${id}`;

type CheckRowProps = { label: string; group: CheckGroup; doneText?: string };

const CheckRow = ({ label, group: { missing, total }, doneText = 'Done' }: CheckRowProps) => {
  const [expanded, setExpanded] = useState(false);
  // "+1" would take the place of the chip it hides
  const visible = expanded || missing.length <= MAX_CHIPS + 1 ? missing : missing.slice(0, MAX_CHIPS);
  const hiddenCount = missing.length - visible.length;

  return (
    <div className={styles.check}>
      <div className={styles.checkHead}>
        <span>{label}</span>
        {missing.length === 0 ? (
          <span className={styles.done}>
            <Icon icon="mdi:check" width="13" height="13" />
            {doneText}
          </span>
        ) : (
          <span className={styles.count}>
            {total - missing.length}/{total}
          </span>
        )}
      </div>
      {missing.length > 0 && (
        <div className={styles.chips} aria-label={`${label} missing`}>
          {visible.map(shop => (
            <span key={shop} className={styles.missing}>
              {shop}
            </span>
          ))}
          {(hiddenCount > 0 || expanded) && (
            <button type="button" className={styles.moreChips} onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Less' : `+${hiddenCount} more`}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** An issue the account may not see: the server sends no text, so there is nothing else to show. */
export const RestrictedCard = ({ id }: { id: string }) => (
  <article className={clsx(styles.card, styles.restricted)}>
    <span>No access to this issue</span>
    <span>{id}</span>
  </article>
);

type IssueCardProps = {
  issue: BoardIssue;
  username: string;
  unread: boolean;
  revision: number;
  onOpenComments: (issue: BoardIssue) => void;
};

export const IssueCard = memo(({ issue, username, unread, revision, onOpenComments }: IssueCardProps) => {
  const { summary, loading, failed } = useChecklistSummary(issue, revision);
  const { title, subtitle } = splitIssueText(issue.issue);
  const kind = getIssueKind(issue);
  const mine = isMyIssue(issue, username);
  const date = getIssueDate(issue);
  const lastComment = parseServerDate(issue.last_comment_added_date);
  const total = Number(issue.checkpoints_total ?? 0);
  const percent = total > 0 ? Math.round((Number(issue.checkpoints_done ?? 0) / total) * 100) : null;

  const commentTitle = lastComment
    ? `Comments. Last by ${issue.last_comment_added_name || 'unknown'}, ${issue.last_comment_added_date}`
    : 'Comments';

  return (
    <article className={clsx(styles.card, mine && styles.mine)}>
      <div className={styles.cardTop}>
        {kind && <span className={clsx(styles.kind, styles[kind.kind])}>{kind.label}</span>}
        {date && (
          <span className={styles.date} title={formatDays(daysFromToday(date))}>
            {dateFormat.format(date)}
          </span>
        )}
        {issue.issue_priority && (
          <span
            className={clsx(styles.priority, issue.issue_priority === 'Low' && styles.lowPriority)}
            style={issue.issue_priority === 'Low' ? undefined : { background: issue.issue_priority_color }}
            title={`Priority: ${issue.issue_priority}`}
          >
            {issue.issue_priority}
          </span>
        )}
      </div>

      <a className={styles.title} href={issueUrl(issue.id)} target="_blank" rel="noreferrer" title={title}>
        {title || `Issue ${issue.id}`}
      </a>
      {subtitle && (
        <p className={styles.subtitle} title={subtitle}>
          {subtitle}
        </p>
      )}

      {percent !== null && (
        <div className={styles.progress} title={`${issue.checkpoints_done} of ${total} checkpoints done`}>
          <div className={styles.track}>
            <div className={clsx(styles.bar, percent === 100 && styles.barDone)} style={{ width: `${percent}%` }} />
          </div>
          <span>{percent}%</span>
        </div>
      )}

      {loading && <div className={styles.checkSkeleton} aria-label="Loading checklists" />}
      {failed && <p className={styles.checkError}>Checklists could not be loaded</p>}
      {summary?.translations && <CheckRow label="Translations" group={summary.translations} />}
      {summary?.translationsConfirmed === false && !summary.translations?.missing.length && (
        <div className={clsx(styles.check, styles.checkHead)}>
          <span>All translations done</span>
          <span className={styles.pending}>Not ticked</span>
        </div>
      )}
      {summary?.approvals && <CheckRow label="Approvals" group={summary.approvals} doneText="All approved" />}

      <span
        className={clsx(styles.solver, issue.solving_resp_username === username && styles.me)}
        title={`Solving user: ${issue.solving_user_name ?? 'none'}`}
      >
        {issue.solving_user_name || 'Nobody assigned'}
      </span>
      <div className={styles.cardFoot}>
        {getLinkButtons(issue).map(({ label, icon, color, url }) => (
          <a
            key={label}
            className={styles.iconButton}
            href={url}
            target="_blank"
            rel="noreferrer"
            title={label}
            aria-label={label}
          >
            {icon ? <Icon icon={icon} color={color} width="14" height="14" /> : 'SA'}
          </a>
        ))}
        <button
          type="button"
          className={clsx(styles.iconButton, styles.commentButton, unread && styles.unread)}
          title={unread ? `New: ${commentTitle}` : commentTitle}
          aria-label={unread ? 'Comments, new' : 'Comments'}
          onClick={() => onOpenComments(issue)}
        >
          <Icon icon="mdi:message-outline" width="14" height="14" />
          {lastComment && formatAgo(lastComment)}
        </button>
      </div>
    </article>
  );
});

IssueCard.displayName = 'IssueCard';
