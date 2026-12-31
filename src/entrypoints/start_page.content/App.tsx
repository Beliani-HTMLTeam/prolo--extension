import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { CommentsDrawer } from './CommentsDrawer';
import { IssueCard, RestrictedCard } from './IssueCard';
import { useBoard, useCardsPerRow, useStored } from './hooks';
import {
  ISSUE_KINDS,
  filterIssues,
  getIssueKind,
  getSolvers,
  groupByColumn,
  hasUnread,
  isMyIssue,
  isRestricted,
  updateSeen,
  type BoardIssue,
  type IssueFilter,
  type SeenComments,
} from './model';
import styles from './start.module.scss';

/** "Graphic & HTML Team" */
const DEFAULT_BOARD_ID = '13';
const CARD_MIN_WIDTH = 236;
const CARD_GAP = 10;
const COLLAPSED_ROWS = 2;
const NO_FILTER: IssueFilter = { query: '', mineOnly: false, solver: '', kind: '' };

const loginFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

type AppProps = { username: string; fullName: string; lastLogin: Date | null };

const App = ({ username, fullName, lastLogin }: AppProps) => {
  // not stored on purpose: the page always opens on the team's board
  const [boardId, setBoardId] = useState(DEFAULT_BOARD_ID);
  const [mineOnly, setMineOnly] = useStored('mineOnly', false);
  const [closedColumns, setClosedColumns] = useStored<string[]>('closedColumns', []);
  const [seen, setSeen] = useStored<SeenComments>(`seenComments.${boardId}`, {});
  const [filter, setFilter] = useState(NO_FILTER);
  const [expandedColumns, setExpandedColumns] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [openIssue, setOpenIssue] = useState<BoardIssue | null>(null);
  const { issues, boards, loading, error, updatedAt, refresh } = useBoard(boardId);

  const boardRef = useRef<HTMLDivElement>(null);
  const cardsPerRow = useCardsPerRow(boardRef, CARD_MIN_WIDTH, CARD_GAP);

  useEffect(() => {
    if (issues) setSeen(updateSeen(seen, issues, fullName));
    // only when a new list arrives
  }, [issues]);

  const activeFilter = useMemo(() => ({ ...filter, mineOnly }), [filter, mineOnly]);
  const isFiltered = mineOnly || !!filter.query.trim() || !!filter.solver || !!filter.kind;
  const visibleIssues = useMemo(
    () => filterIssues(issues ?? [], activeFilter, username),
    [issues, activeFilter, username],
  );
  const columns = useMemo(() => groupByColumn(visibleIssues), [visibleIssues]);
  const solvers = useMemo(() => getSolvers(issues ?? []), [issues]);
  const mineCount = useMemo(
    () => (issues ?? []).filter(issue => isMyIssue(issue, username)).length,
    [issues, username],
  );
  const kinds = useMemo(() => {
    const present = new Set((issues ?? []).map(issue => getIssueKind(issue)?.kind));
    return ISSUE_KINDS.filter(({ kind }) => present.has(kind));
  }, [issues]);

  const clearFilters = () => {
    setFilter(NO_FILTER);
    setMineOnly(false);
  };

  const changeBoard = (id: string) => {
    // solvers and types differ between boards
    setFilter({ ...NO_FILTER, query: filter.query });
    setExpandedColumns([]);
    setBoardId(id);
  };

  const openComments = useCallback((issue: BoardIssue) => setOpenIssue(issue), []);

  const closeComments = useCallback(async () => {
    const issueId = openIssue?.id;
    setOpenIssue(null);
    if (!issueId) return;
    const markSeen = (list: readonly BoardIssue[]) => {
      const latest = list.find(({ id }) => id === issueId)?.last_comment_added_date ?? '';
      setSeen({ ...updateSeen(seen, list, fullName), [issueId]: latest });
    };
    markSeen(issues ?? []);
    // comments added while the panel was open have been read too
    const fresh = await refresh();
    if (fresh) markSeen(fresh);
  }, [openIssue, issues, seen, fullName, refresh, setSeen]);

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(item => item !== id) : [...list, id]);

  return (
    <div className={styles.page} ref={boardRef}>
      <header className={styles.header}>
        <div className={styles.greeting}>
          <h1>Hello, {fullName || username}</h1>
          {lastLogin && <p>Last login {loginFormat.format(lastLogin)}</p>}
        </div>
        <label className={styles.boardSelect}>
          Board
          <select value={boardId} onChange={event => changeBoard(event.target.value)}>
            {!boards.some(({ id }) => id === boardId) && <option value={boardId}>Board {boardId}</option>}
            {boards.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={styles.button}
          disabled={loading}
          title={updatedAt ? `Updated at ${timeFormat.format(updatedAt)}` : undefined}
          onClick={() => {
            setRevision(revision + 1);
            void refresh();
          }}
        >
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(loading && styles.spin)} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <ThemeButton className={styles.button} />
        <a className={styles.button} href="/" target="_blank" rel="noreferrer">
          Open home
        </a>
      </header>

      <div className={styles.filters}>
        <div className={styles.segments} role="group" aria-label="Whose tasks">
          <button type="button" aria-pressed={!mineOnly} onClick={() => setMineOnly(false)}>
            All tasks {issues && <span>{issues.length}</span>}
          </button>
          <button type="button" aria-pressed={mineOnly} onClick={() => setMineOnly(true)}>
            My tasks {issues && <span>{mineCount}</span>}
          </button>
        </div>
        <input
          type="search"
          placeholder="Filter tasks…"
          aria-label="Filter tasks by title, number or person"
          autoComplete="off"
          value={filter.query}
          onChange={event => setFilter({ ...filter, query: event.target.value })}
          onKeyDown={event => event.key === 'Escape' && setFilter({ ...filter, query: '' })}
        />
        <select
          aria-label="Solving user"
          value={filter.solver}
          onChange={event => setFilter({ ...filter, solver: event.target.value })}
        >
          <option value="">Everyone</option>
          {solvers.map(({ login, name }) => (
            <option key={login} value={login}>
              {name}
            </option>
          ))}
        </select>
        {kinds.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            className={clsx(styles.kindFilter, styles[kind])}
            aria-pressed={filter.kind === kind}
            onClick={() => setFilter({ ...filter, kind: filter.kind === kind ? '' : kind })}
          >
            {label}
          </button>
        ))}
        {isFiltered && (
          <button type="button" className={styles.textButton} onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.button} onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      )}

      {!issues && !error && (
        <div className={styles.grid} style={{ '--cards-per-row': cardsPerRow } as React.CSSProperties} aria-busy="true">
          {Array.from({ length: cardsPerRow * 2 }, (_, index) => (
            <div key={index} className={styles.cardSkeleton} />
          ))}
        </div>
      )}

      {issues && columns.length === 0 && (
        <p className={styles.empty}>{isFiltered ? 'No tasks match the filters.' : 'No open tasks on this board.'}</p>
      )}

      {columns.map(column => {
        const columnKey = `${boardId}.${column.id}`;
        // a filter shows everything it found, also in closed sections
        const isOpen = isFiltered || !closedColumns.includes(columnKey);
        const limit = cardsPerRow * COLLAPSED_ROWS;
        const canExpand = !isFiltered && column.issues.length > limit;
        const isExpanded = expandedColumns.includes(columnKey);
        const cards = canExpand && !isExpanded ? column.issues.slice(0, limit) : column.issues;
        const unreadCount = column.issues.filter(issue => hasUnread(issue, seen)).length;

        return (
          <section key={column.id} className={styles.column}>
            <div className={styles.columnHead}>
              <h2>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  disabled={isFiltered}
                  onClick={() => setClosedColumns(toggle(closedColumns, columnKey))}
                >
                  {column.title}
                  <span className={styles.columnCount}>{column.issues.length}</span>
                  {unreadCount > 0 && <span className={styles.columnUnread}>{unreadCount} new</span>}
                </button>
              </h2>
              {isOpen && canExpand && (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => setExpandedColumns(current => toggle(current, columnKey))}
                >
                  {isExpanded ? 'Show less' : `Show all ${column.issues.length}`}
                </button>
              )}
            </div>
            {isOpen && (
              <div className={styles.grid} style={{ '--cards-per-row': cardsPerRow } as React.CSSProperties}>
                {cards.map(issue =>
                  isRestricted(issue) ? (
                    <RestrictedCard key={issue.id} id={issue.id} />
                  ) : (
                    <IssueCard
                      key={issue.id}
                      issue={issue}
                      username={username}
                      unread={hasUnread(issue, seen)}
                      revision={revision}
                      onOpenComments={openComments}
                    />
                  ),
                )}
              </div>
            )}
          </section>
        );
      })}

      {openIssue && <CommentsDrawer key={openIssue.id} issue={openIssue} onClose={() => void closeComments()} />}
    </div>
  );
};

export default App;
