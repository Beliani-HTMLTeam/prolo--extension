import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import { CommentsDrawer } from '@/entrypoints/start_page.content/CommentsDrawer';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { issueUrl } from '@/entrypoints/start_page.content/IssueCard';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { changePriority, changeSolver, changeStatus, fetchColumnOrder, moveIssue, saveFilter } from './api';
import { FilterBar } from './FilterBar';
import {
  BOARD_SORTS,
  defaultQuery,
  getValues,
  parseSavedFilter,
  parseSearch,
  setFilter,
  toSearch,
  type Filters,
  type Query,
} from './filters';
import { useBoardColumns, useCoreOptions, useIssues, useLazyOptions } from './hooks';
import { IssueBoard } from './IssueBoard';
import { IssueTable } from './IssueTable';
import { getPageButtons, insertIntoOrder, isRestricted, type BoardColumn, type ListIssue } from './model';
import { NewIssueDialog } from './NewIssueDialog';
import { Picker } from './Picker';
import styles from './list.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const countFormat = new Intl.NumberFormat('en-GB');
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const plural = (count: number) => `${count} ${count === 1 ? 'issue' : 'issues'}`;

type AppProps = {
  username: string;
  /** Query string the page was opened with (the native script rewrites the address while it starts). */
  initialSearch: string;
  onClassic: () => void;
};

const App = ({ username, initialSearch, onClassic }: AppProps) => {
  const [stored, setStored] = useStored<string>('issueList.query', '');
  const [query, setQuery] = useState<Query>(
    () => parseSearch(initialSearch) ?? parseSearch(stored) ?? defaultQuery(username),
  );
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [openIssue, setOpenIssue] = useState<ListIssue | null>(null);
  const [creating, setCreating] = useState(false);
  const lastSelected = useRef<string | null>(null);

  const { filters, view, sort } = query;
  const boardId = getValues(filters, 'issue_board')[0];
  const needsBoard = view === 'board' && !boardId;

  const { options: core, error: optionsError, reload: reloadOptions } = useCoreOptions();
  const columns = useBoardColumns(boardId);
  const lazy = useLazyOptions(filters);
  const { page, updatedAt, error, stale, loading, refresh, patch } = useIssues(query, !needsBoard);
  const issues = useMemo(() => page?.issues ?? [], [page]);
  const selectableIds = useMemo(() => issues.filter(issue => !isRestricted(issue)).map(({ id }) => id), [issues]);
  const pageCount = view === 'list' ? (page?.pageCount ?? 1) : 1;

  const search = toSearch(query);
  useEffect(() => {
    setStored(toSearch({ ...query, page: 1 }));
    // only when the state changes
  }, [search]);
  // again after each load: the native script may have put its own filters into the address meanwhile
  useEffect(() => {
    if (window.location.search !== search) window.history.replaceState(window.history.state, '', search);
  }, [search, updatedAt]);

  // rows that left the list must not stay selected unseen
  useEffect(() => {
    if (!page) return;
    setSelection(current => {
      const kept = page.issues.filter(({ id }) => current.has(id)).map(({ id }) => id);
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [page]);

  const changeFilters = useCallback((next: Filters) => {
    setQuery(current => ({ ...current, filters: next, page: 1 }));
  }, []);
  const pickTag = useCallback((id: string) => {
    setQuery(current => ({ ...current, filters: setFilter(current.filters, 'issue_type', [id]), page: 1 }));
  }, []);
  const pickSolver = useCallback((login: string) => {
    setQuery(current => ({
      ...current,
      filters: setFilter(current.filters, 'solving_resp_username', [login]),
      page: 1,
    }));
  }, []);
  const openComments = useCallback((issue: ListIssue) => setOpenIssue(issue), []);

  const goToPage = (next: number) => {
    setQuery({ ...query, page: next });
    window.scrollTo({ top: 0 });
  };

  /** Runs a change, tells the result (checked on the server) and loads the list again. */
  const runChange = useCallback(
    async (ids: readonly string[], done: string, change: () => Promise<string[]>, undo?: () => void) => {
      setBusy(current => new Set([...current, ...ids]));
      try {
        const unchanged = await change();
        const changed = ids.length - unchanged.length;
        if (changed > 0) {
          toast.success(changed === 1 && ids.length === 1 ? done : `${done} (${plural(changed)})`, {
            action: undo && { label: 'Undo', onClick: undo },
          });
        }
        if (unchanged.length > 0) {
          toast.error(`Not changed: ${unchanged.join(', ')}. You may not have the rights for it.`);
        }
      } catch (reason) {
        toast.error(errorText(reason));
      } finally {
        setBusy(current => new Set([...current].filter(id => !ids.includes(id))));
        await refresh();
      }
    },
    [refresh],
  );

  const onPriority = useCallback(
    (issue: ListIssue, priorityId: string) => {
      const priority = core.priorities.find(({ value }) => value === priorityId);
      patch(issue.id, { issue_priority: priority?.label, issue_priority_color: priority?.color });
      void runChange([issue.id], `Priority of ${issue.id}: ${priority?.label}`, () =>
        changePriority([issue.id], priorityId),
      );
    },
    [core.priorities, patch, runChange],
  );

  const onStatus = useCallback(
    (issue: ListIssue, status: 'open' | 'close') => {
      if (status === 'close' && !window.confirm(`Close issue ${issue.id}?\n\n${issue.issue}`)) return;
      void runChange([issue.id], `Issue ${issue.id} ${status === 'close' ? 'closed' : 'reopened'}`, () =>
        changeStatus([issue.id], status),
      );
    },
    [runChange],
  );

  const onSelect = useCallback(
    (id: string, selected: boolean, range: boolean) => {
      const from = range && lastSelected.current ? selectableIds.indexOf(lastSelected.current) : -1;
      const to = selectableIds.indexOf(id);
      const picked = from === -1 ? [id] : selectableIds.slice(Math.min(from, to), Math.max(from, to) + 1);
      lastSelected.current = id;
      setSelection(current => {
        const next = new Set(current);
        for (const item of picked) {
          if (selected) next.add(item);
          else next.delete(item);
        }
        return next;
      });
    },
    [selectableIds],
  );

  const bulk = (question: string, done: string, change: (ids: string[]) => Promise<string[]>) => {
    const ids = [...selection];
    if (ids.length === 0 || !window.confirm(`${question}\n\nIssues: ${ids.join(', ')}`)) return;
    void runChange(ids, done, () => change(ids));
  };

  const onMove = useCallback(
    (issue: ListIssue, column: BoardColumn, beforeId: string | null | undefined) => {
      const board = boardId;
      if (!board) return;
      const previous = columns?.find(({ id }) => id === issue.issue_board_column);
      const move = async (to: BoardColumn, before: string | null | undefined) => {
        const order = insertIntoOrder(await fetchColumnOrder(board, to.id), issue.id, before);
        return moveIssue(issue.id, board, to.id, order);
      };
      patch(issue.id, { issue_board_column: column.id, issue_board_column_name: column.name });
      const isReorder = previous?.id === column.id;
      void runChange(
        [issue.id],
        isReorder ? `${issue.id} reordered` : `${issue.id} moved to ${column.name}`,
        () => move(column, beforeId),
        previous && !isReorder
          ? () =>
              void runChange([issue.id], `${issue.id} moved back to ${previous.name}`, () => move(previous, undefined))
          : undefined,
      );
    },
    [boardId, columns, patch, runChange],
  );

  const applySavedFilter = (id: string) => {
    const saved = core.savedFilters.find(filter => filter.id === id);
    if (saved) setQuery(parseSavedFilter(saved));
  };
  const savedFilterId = core.savedFilters.find(
    saved => toSearch({ ...parseSavedFilter(saved), page: 1 }) === toSearch({ ...query, page: 1 }),
  )?.id;

  const saveCurrentFilter = async () => {
    const title = window.prompt('Name of the new saved filter')?.trim();
    if (!title) return;
    try {
      await saveFilter(title, query);
      await reloadOptions();
      toast.success(`Filter “${title}” saved`);
    } catch (reason) {
      toast.error(errorText(reason));
    }
  };

  const total = page && !stale ? page.total : null;

  return (
    <div className={clsx(styles.page, view === 'board' && !needsBoard && styles.boardPage)}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1>Issue log</h1>
          <p aria-live="polite">
            {needsBoard
              ? 'Choose a board'
              : total === null
                ? error && !loading
                  ? 'Not loaded'
                  : 'Loading…'
                : `${countFormat.format(total)} ${total === 1 ? 'issue' : 'issues'}`}
          </p>
        </div>

        <div className={styles.segments} role="group" aria-label="View">
          <button
            type="button"
            aria-pressed={view === 'list'}
            onClick={() => setQuery({ ...query, view: 'list', page: 1 })}
          >
            <Icon icon="mdi:format-list-bulleted" width="14" height="14" /> List
          </button>
          <button
            type="button"
            aria-pressed={view === 'board'}
            onClick={() => setQuery({ ...query, view: 'board', page: 1 })}
          >
            <Icon icon="mdi:view-column-outline" width="14" height="14" /> Board
          </button>
        </div>

        {view === 'board' && (
          <select
            aria-label="Sort the board"
            title="Sort the board"
            value={sort}
            onChange={event => setQuery({ ...query, sort: event.target.value })}
          >
            {BOARD_SORTS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
        {core.savedFilters.length > 0 && (
          <select
            aria-label="Saved filters"
            value={savedFilterId ?? ''}
            onChange={event => applySavedFilter(event.target.value)}
          >
            <option value="" disabled>
              Saved filters
            </option>
            {core.savedFilters.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        )}
        <button type="button" className={styles.button} onClick={() => void saveCurrentFilter()}>
          Save filter
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={loading || needsBoard}
          title={updatedAt ? `Updated at ${timeFormat.format(updatedAt)}` : undefined}
          onClick={() => void refresh()}
        >
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(loading && styles.spin)} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <ThemeButton className={styles.button} />
        <button
          type="button"
          className={styles.button}
          title="Export, print, attachments and approval requests are on the classic page"
          onClick={onClassic}
        >
          Classic page
        </button>
        <button type="button" className={styles.primaryButton} onClick={() => setCreating(true)}>
          <Icon icon="mdi:plus" width="15" height="15" /> New issue
        </button>
      </header>

      <FilterBar
        filters={filters}
        username={username}
        core={core}
        columns={columns}
        lazyOptions={lazy.options}
        onLoadOptions={lazy.load}
        onChange={changeFilters}
      />

      {optionsError && (
        <div className={styles.error} role="alert">
          <span>Filter lists could not be loaded. {optionsError}</span>
          <button type="button" className={styles.button} onClick={() => void reloadOptions()}>
            Try again
          </button>
        </div>
      )}
      {error && !loading && (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.button} onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      )}

      {needsBoard && (
        <div className={styles.empty}>
          <p>The board view shows one board at a time.</p>
          <Picker
            label="Board"
            options={core.boards}
            value={[]}
            onChange={value => changeFilters(setFilter(filters, 'issue_board', value))}
          />
        </div>
      )}

      {!needsBoard && !page && !error && (
        <div className={styles.skeletons} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} />
          ))}
        </div>
      )}

      {!needsBoard && page && (
        <div className={clsx(styles.results, stale && styles.stale)} aria-busy={stale && loading}>
          {view === 'board' && columns ? (
            <IssueBoard
              issues={issues}
              columns={columns}
              username={username}
              busy={busy}
              canReorder={sort === 'custom'}
              onOpenComments={openComments}
              onPickTag={pickTag}
              onMove={onMove}
            />
          ) : view === 'list' && issues.length > 0 ? (
            <IssueTable
              issues={issues}
              username={username}
              selection={selection}
              busy={busy}
              priorities={core.priorities}
              onSelectAll={selected => setSelection(new Set(selected ? selectableIds : []))}
              onSelect={onSelect}
              onOpenComments={openComments}
              onPickTag={pickTag}
              onPickSolver={pickSolver}
              onPriority={onPriority}
              onStatus={onStatus}
            />
          ) : (
            view === 'list' && !stale && <p className={styles.empty}>No issues match the filters.</p>
          )}

          {pageCount > 1 && (
            <nav className={styles.pages} aria-label="Pages">
              <button type="button" disabled={query.page <= 1} onClick={() => goToPage(query.page - 1)}>
                Previous
              </button>
              {getPageButtons(query.page, pageCount).map((value, index) =>
                value === null ? (
                  <span key={`gap-${index}`}>…</span>
                ) : (
                  <button
                    key={value}
                    type="button"
                    aria-current={value === query.page ? 'page' : undefined}
                    onClick={() => goToPage(value)}
                  >
                    {value}
                  </button>
                ),
              )}
              <button type="button" disabled={query.page >= pageCount} onClick={() => goToPage(query.page + 1)}>
                Next
              </button>
            </nav>
          )}
        </div>
      )}

      {view === 'list' && selection.size > 0 && (
        <div className={styles.bulkBar} role="region" aria-label="Change selected issues">
          <strong>{plural(selection.size)} selected</strong>
          <Picker
            label="Change solving user"
            placeholder=""
            up
            options={core.users}
            value={[]}
            onChange={([login]) => {
              const user = core.users.find(({ value }) => value === login);
              if (!user) return;
              bulk(
                `Set ${user.label} as the solving user of ${plural(selection.size)}?`,
                `Solving user: ${user.label}`,
                ids => changeSolver(ids, user.value, user.label),
              );
            }}
          />
          <Picker
            label="Change priority"
            placeholder=""
            up
            options={core.priorities}
            value={[]}
            onChange={([id]) => {
              const priority = core.priorities.find(({ value }) => value === id);
              if (!priority) return;
              bulk(
                `Set priority ${priority.label} for ${plural(selection.size)}?`,
                `Priority: ${priority.label}`,
                ids => changePriority(ids, id),
              );
            }}
          />
          <button
            type="button"
            className={styles.button}
            onClick={() => bulk(`Close ${plural(selection.size)}?`, 'Closed', ids => changeStatus(ids, 'close'))}
          >
            Close issues
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={() => bulk(`Reopen ${plural(selection.size)}?`, 'Reopened', ids => changeStatus(ids, 'open'))}
          >
            Reopen
          </button>
          <button type="button" className={styles.textButton} onClick={() => setSelection(new Set())}>
            Clear selection
          </button>
        </div>
      )}

      {creating && (
        <NewIssueDialog
          core={core}
          username={username}
          boardId={boardId ?? ''}
          onClassic={onClassic}
          onClose={() => setCreating(false)}
          onCreated={id => {
            setCreating(false);
            if (id) {
              toast.success(`Issue ${id} added`, {
                action: { label: 'Open', onClick: () => window.open(issueUrl(id), '_blank', 'noopener') },
              });
            } else {
              toast.warning(
                'The issue was sent, but its number could not be read. Check the list before adding it again.',
              );
            }
            void refresh();
          }}
        />
      )}

      {openIssue && (
        <CommentsDrawer
          key={openIssue.id}
          issue={openIssue}
          onClose={() => {
            setOpenIssue(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
};

export default App;
