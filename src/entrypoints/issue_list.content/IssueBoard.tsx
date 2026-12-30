import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { issueUrl } from '@/entrypoints/start_page.content/IssueCard';
import {
  daysFromToday,
  formatDays,
  getIssueDate,
  getIssueKind,
  splitIssueText,
} from '@/entrypoints/start_page.content/model';
import { groupIntoColumns, isRestricted, type BoardColumn, type ListIssue } from './model';
import { CommentButton, LinkButtons, Priority, Progress, Tags } from './parts';
import styles from './list.module.scss';

const MAX_CARD_TAGS = 3;
const dateFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

type IssueBoardProps = {
  issues: readonly ListIssue[];
  columns: readonly BoardColumn[];
  username: string;
  busy: ReadonlySet<string>;
  /** Custom sort: cards can be reordered inside a column too. */
  canReorder: boolean;
  onOpenComments: (issue: ListIssue) => void;
  onPickTag: (tagId: string) => void;
  /** `beforeId`: null = at the end, undefined = no position (the sort decides). */
  onMove: (issue: ListIssue, column: BoardColumn, beforeId: string | null | undefined) => void;
};

type DropTarget = { columnId: string; beforeId: string | null };

export const IssueBoard = ({
  issues,
  columns,
  username,
  busy,
  canReorder,
  onOpenComments,
  onPickTag,
  onMove,
}: IssueBoardProps) => {
  const [dragged, setDragged] = useState<ListIssue | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const groups = useMemo(() => groupIntoColumns(issues, columns), [issues, columns]);

  const endDrag = () => {
    setDragged(null);
    setTarget(null);
  };

  /** The card under the pointer decides the position: its upper half = before it, lower half = after it. */
  const findTarget = (event: React.DragEvent, columnId: string): DropTarget => {
    const cards = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-issue]')).filter(
      card => card.dataset.issue !== dragged?.id,
    );
    const next = cards.find(card => {
      const box = card.getBoundingClientRect();
      return event.clientY < box.top + box.height / 2;
    });
    return { columnId, beforeId: next?.dataset.issue ?? null };
  };

  const isNoop = ({ columnId, beforeId }: DropTarget) => {
    if (!dragged || columnId !== dragged.issue_board_column) return false;
    if (!canReorder) return true;
    const ids = groups.find(({ id }) => id === columnId)?.issues.map(({ id }) => id) ?? [];
    return (ids[ids.indexOf(dragged.id) + 1] ?? null) === beforeId;
  };

  return (
    <div className={styles.board}>
      {groups.map(column => {
        const isTarget = target?.columnId === column.id && !isNoop(target);
        return (
          <section
            key={column.id}
            className={clsx(styles.boardColumn, isTarget && styles.dropColumn)}
            aria-label={column.name}
            onDragOver={event => {
              if (!dragged || !column.droppable) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              const next = findTarget(event, column.id);
              if (next.columnId !== target?.columnId || next.beforeId !== target.beforeId) setTarget(next);
            }}
            onDragLeave={event => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
            }}
            onDrop={event => {
              event.preventDefault();
              if (dragged && column.droppable) {
                const drop = findTarget(event, column.id);
                if (!isNoop(drop)) onMove(dragged, column, canReorder ? drop.beforeId : undefined);
              }
              endDrag();
            }}
          >
            <h2>
              {column.name} <span>{column.issues.length}</span>
            </h2>
            <div className={styles.boardCards}>
              {column.issues.map(issue => {
                if (isRestricted(issue)) {
                  return (
                    <article key={issue.id} data-issue={issue.id} className={styles.card}>
                      <span className={styles.muted}>No access to this issue</span>
                      <span className={styles.cardId}>{issue.id}</span>
                    </article>
                  );
                }
                const { title, subtitle } = splitIssueText(issue.issue);
                const date = getIssueDate(issue);
                const kind = getIssueKind(issue);
                const mine = issue.solving_resp_username === username;
                return (
                  <article
                    key={issue.id}
                    data-issue={issue.id}
                    className={clsx(
                      styles.card,
                      mine && styles.mine,
                      dragged?.id === issue.id && styles.dragged,
                      isTarget && canReorder && target.beforeId === issue.id && styles.dropBefore,
                    )}
                    aria-busy={busy.has(issue.id)}
                    draggable={!busy.has(issue.id)}
                    onDragStart={event => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', issue.id);
                      setDragged(issue);
                    }}
                    onDragEnd={endDrag}
                  >
                    <div className={styles.cardTop}>
                      {kind && <span className={clsx(styles.kind, styles[kind.kind])}>{kind.label}</span>}
                      {date && <span title={formatDays(daysFromToday(date))}>{dateFormat.format(date)}</span>}
                      <Priority issue={issue} />
                    </div>
                    <a
                      className={styles.title}
                      href={issueUrl(issue.id)}
                      target="_blank"
                      rel="noreferrer"
                      // dragging the title must move the card, not the link
                      draggable={false}
                      title={title}
                    >
                      {title || `Issue ${issue.id}`}
                    </a>
                    {subtitle && (
                      <p className={styles.subtitle} title={subtitle}>
                        {subtitle}
                      </p>
                    )}
                    <Tags issue={issue} hiddenId={kind?.typeId} max={MAX_CARD_TAGS} onPick={onPickTag} />
                    <Progress issue={issue} />
                    <div className={styles.cardPeople}>
                      <span className={clsx(styles.solver, mine && styles.me)} title="Solving user">
                        {issue.solving_user_name || issue.solving_resp_username || 'Nobody assigned'}
                      </span>
                      <span className={styles.cardId}>{issue.id}</span>
                    </div>
                    <div className={styles.cardFoot}>
                      <LinkButtons issue={issue} />
                      <span className={styles.spacer} />
                      <CommentButton issue={issue} onOpen={onOpenComments} />
                      {columns.length > 1 && (
                        <span className={clsx(styles.iconButton, styles.move)} title="Move to another column">
                          <Icon icon="mdi:swap-horizontal" width="16" height="16" />
                          <select
                            aria-label={`Move issue ${issue.id} to another column`}
                            value={column.id}
                            disabled={busy.has(issue.id)}
                            onChange={event => {
                              const next = columns.find(({ id }) => id === event.target.value);
                              if (next) onMove(issue, next, undefined);
                            }}
                          >
                            {!column.droppable && <option value={column.id}>{column.name}</option>}
                            {columns.map(({ id, name }) => (
                              <option key={id} value={id}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
              {isTarget && canReorder && target.beforeId === null && <div className={styles.dropEnd} />}
              {column.issues.length === 0 && <p className={styles.columnEmpty}>No issues</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
};
