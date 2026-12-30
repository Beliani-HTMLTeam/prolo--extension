import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { formatAgo, getLinkButtons, parseServerDate } from '@/entrypoints/start_page.content/model';
import type { ListIssue } from './model';
import { decode } from './options';
import styles from './list.module.scss';

/** Pieces shared by the table rows and the board cards. */

const MAX_TAGS = 4;

/** Most tags have the default near-white colour; a dot in it looks like an empty checkbox. */
const isVisible = (color: string | undefined) => {
  const channels = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color ?? '')?.slice(1);
  return !!channels && channels.some(channel => parseInt(channel, 16) < 230);
};

type TagsProps = {
  issue: ListIssue;
  /** Tag shown elsewhere already. */
  hiddenId?: string;
  max?: number;
  onPick: (tagId: string) => void;
};

export const Tags = ({ issue, hiddenId, max = MAX_TAGS, onPick }: TagsProps) => {
  const tags = (issue.issue_type ?? [])
    .filter(({ id }) => String(id) !== hiddenId)
    .map(tag => ({ ...tag, name: decode(tag.name) }));
  if (tags.length === 0) return null;
  const hidden = tags.slice(max);
  return (
    <div className={styles.tags}>
      {tags.slice(0, max).map(tag => (
        <button
          key={tag.id}
          type="button"
          className={styles.tag}
          title={`Show only “${tag.name}”`}
          onClick={() => onPick(String(tag.id))}
        >
          {isVisible(tag.color) && <span className={styles.dot} style={{ background: tag.color }} />}
          {tag.name}
        </button>
      ))}
      {hidden.length > 0 && (
        <span className={styles.moreTags} title={hidden.map(({ name }) => name).join(', ')}>
          +{hidden.length}
        </span>
      )}
    </div>
  );
};

/** Low is the default: only the others get their colour, like on the start page. */
export const Priority = ({ issue, title }: { issue: ListIssue; title?: string }) =>
  issue.issue_priority ? (
    <span
      className={clsx(styles.priority, issue.issue_priority === 'Low' && styles.lowPriority)}
      style={issue.issue_priority === 'Low' ? undefined : { background: issue.issue_priority_color }}
      title={title ?? `Priority: ${issue.issue_priority}`}
    >
      {issue.issue_priority}
    </span>
  ) : null;

export const Progress = ({ issue }: { issue: ListIssue }) => {
  const total = Number(issue.checkpoints_total ?? 0);
  if (total === 0) return null;
  const done = Number(issue.checkpoints_done ?? 0);
  const percent = Math.round((done / total) * 100);
  return (
    <div className={styles.progress} title={`${done} of ${total} checkpoints done`}>
      <div className={styles.track}>
        <div className={clsx(styles.bar, percent === 100 && styles.barDone)} style={{ width: `${percent}%` }} />
      </div>
      <span>{percent}%</span>
    </div>
  );
};

export const LinkButtons = ({ issue }: { issue: ListIssue }) =>
  getLinkButtons(issue).map(({ label, icon, color, url }) => (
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
  ));

export const CommentButton = ({ issue, onOpen }: { issue: ListIssue; onOpen: (issue: ListIssue) => void }) => {
  const last = parseServerDate(issue.last_comment_added_date);
  const title = last
    ? `Comments. Last by ${issue.last_comment_added_name || 'unknown'}, ${issue.last_comment_added_date}`
    : 'Comments';
  return (
    <button type="button" className={styles.iconButton} title={title} aria-label={title} onClick={() => onOpen(issue)}>
      <Icon icon="mdi:message-outline" width="14" height="14" />
      {last && formatAgo(last)}
    </button>
  );
};
