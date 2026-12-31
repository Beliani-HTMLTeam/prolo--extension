import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { createFamily } from '@/entrypoints/news_email.content/page/api';
import { getFamilyWarning } from '@/entrypoints/news_email.content/page/model';
import { todayIso } from '@/entrypoints/timestamp_filter.content/filters';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { createNewsletter, moveNewsletters } from './api';
import { AutoSelect } from './AutoSelect';
import { addToRanges, EMPTY_RANGE, findOld, getKeptCheck, getMonthAgo, type KeepRange } from './oldSelection';
import { MoveDialog, NewDialog, type NewNewsletter } from './dialogs';
import { getSource, parseSearch, STATUSES, toSearch, type Query } from './filters';
import { useNewsletters, useSellers } from './hooks';
import {
  DEFAULT_SORT,
  describeList,
  filterNewsletters,
  formatIds,
  getRange,
  isDefaultSort,
  nextSort,
  plural,
  sortNewsletters,
  type Newsletter,
  type Sort,
} from './model';
import { newsletterUrl, TemplateTable, type RowActions } from './TemplateTable';
import styles from './templates.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const NO_ROWS: Newsletter[] = [];

type Move = { newsletters: Newsletter[]; active: boolean };

const App = ({ onClassic }: { onClassic: () => void }) => {
  const [query, setQuery] = useState<Query>(() => parseSearch(window.location.search));
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [move, setMove] = useState<Move | null>(null);
  const [showsNew, setShowsNew] = useState(false);
  const [showsAutoSelect, setShowsAutoSelect] = useState(false);
  const [before, setBefore] = useState(() => getMonthAgo(todayIso()));
  const [ranges, setRanges] = useState<KeepRange[]>([EMPTY_RANGE]);
  const searchRef = useRef<HTMLInputElement>(null);
  const lastSelected = useRef<number | null>(null);

  const { seller, status } = query;
  // typing stays quick while thousands of rows are searched
  const text = useDeferredValue(query.text.trim());
  const sellers = useSellers();
  const { list, stale, loading, error, updatedAt, hasMore, refresh, retry, loadMore, applyMove } = useNewsletters(
    getSource(query),
    status === 'active' || text !== '' || !isDefaultSort(sort),
  );

  const change = useCallback((next: Partial<Query>) => setQuery(current => ({ ...current, ...next })), []);

  // the address follows the filters: reload, bookmark and the classic page open the same
  const search = toSearch(query);
  useEffect(() => {
    if (window.location.search === search) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + search);
  }, [search]);

  // the browser's own search would miss the rows that are not rendered yet
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const input = searchRef.current;
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyF' || !input) return;
      // a second press opens the browser's search
      if (document.activeElement === input || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const loaded = list?.rows ?? NO_ROWS;
  const rows = useMemo(
    // the previous list stays as it is until the new one comes
    () => sortNewsletters(stale ? loaded : filterNewsletters(loaded, seller, text), sort),
    [loaded, stale, seller, text, sort],
  );
  const listKey = [status, seller, text, sort.key, sort.descending].join('|');
  // what is gone from the list is not selected any more
  const picked = useMemo(() => loaded.filter(({ id }) => selected.has(id)), [loaded, selected]);
  const pickedHidden = useMemo(() => {
    const shown = new Set(rows.map(({ id }) => id));
    return picked.filter(({ id }) => !shown.has(id)).length;
  }, [picked, rows]);

  // only there: the others are inactive already
  const autoSelects = showsAutoSelect && status === 'active';
  const isKept = useMemo(() => getKeptCheck(ranges), [ranges]);
  const oldIds = useMemo(() => (autoSelects ? findOld(rows, before, isKept) : []), [autoSelects, rows, before, isKept]);

  const changeStatus = (next: Query['status']) => {
    setSelected(new Set());
    change({ status: next });
  };

  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const actions = useMemo<RowActions>(
    () => ({
      onSelect: (id, isSelected, range) => {
        const ids = range ? getRange(rowsRef.current, lastSelected.current, id) : [id];
        lastSelected.current = id;
        setSelected(current => withIds(current, ids, isSelected));
      },
      onSeller: next => change({ seller: next }),
      onKeep: id => setRanges(current => addToRanges(current, id)),
      onMove: newsletter => setMove({ newsletters: [newsletter], active: !newsletter.active }),
    }),
    [change],
  );

  /** Throws when it is not known whether the change arrived. */
  const runMove = useCallback(
    async (newsletters: readonly Newsletter[], active: boolean) => {
      const ids = newsletters.map(({ id }) => id);
      const target = active ? 'active' : 'inactive';
      setBusy(current => withIds(current, ids, true));
      try {
        const result = await moveNewsletters(ids, active);
        const { moved, already, failed } = result;
        applyMove(active, result);
        setSelected(current => withIds(current, [...moved, ...already], false));
        if (moved.length > 0) {
          const done = new Set(moved);
          toast.success(`${plural(moved.length)} moved to ${target}`, {
            duration: 8000,
            action: {
              label: 'Undo',
              onClick: () =>
                void runMove(
                  newsletters.filter(({ id }) => done.has(id)),
                  !active,
                ).catch(reason => toast.error(errorText(reason))),
            },
          });
        }
        if (already.length > 0) toast.info(`Already ${target}: ${formatIds(already)}`);
        if (failed.length > 0) {
          toast.warning(`Prologistics accepted the change, but these are not ${target}: ${formatIds(failed)}`);
        }
      } catch (reason) {
        void refresh();
        throw reason;
      } finally {
        setBusy(current => withIds(current, ids, false));
      }
    },
    [applyMove, refresh],
  );

  const [creating, setCreating] = useState(false);
  // leaving between the steps would leave a newsletter without its family
  useEffect(() => {
    if (!creating) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [creating]);

  const create = async ({ subject, family }: NewNewsletter) => {
    setCreating(true);
    try {
      const id = await createNewsletter(subject);
      const options = {
        duration: 10_000,
        action: { label: 'Open', onClick: () => window.location.assign(newsletterUrl(id)) },
      };
      if (!family) {
        toast.success(`Newsletter ${id} created`, options);
        return;
      }
      try {
        const { newsletter } = await createFamily(String(id), family.withShopContent);
        const warning = getFamilyWarning(newsletter.family, family.withShopContent);
        if (warning) toast.warning(warning, options);
        else toast.success(`Family of ${id} created: ${plural(newsletter.family.length)}`, options);
      } catch (reason) {
        // the newsletter is there: the dialog closes, trying again in it would create a second one
        toast.error(`Newsletter ${id} was created, its family was not. ${errorText(reason)}`, {
          ...options,
          duration: Infinity,
          closeButton: true,
        });
      }
    } finally {
      setCreating(false);
      void refresh();
    }
  };

  const isFiltered = text !== '' || (status === 'active' && seller !== '');

  return (
    <div className={clsx(base.page, shared.page, styles.page)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Newsletter templates</h1>
          <p aria-live="polite">
            {!list || stale
              ? error && !loading
                ? 'Not loaded'
                : 'Loading…'
              : describeList(list, rows.length, isFiltered)}
          </p>
        </div>
        {status === 'active' && (
          <button
            type="button"
            className={clsx(base.button, showsAutoSelect && base.buttonSet)}
            aria-expanded={showsAutoSelect}
            title="Select old newsletters to move them to inactive"
            onClick={() => setShowsAutoSelect(!showsAutoSelect)}
          >
            <Icon icon="mdi:checkbox-multiple-marked-outline" width="15" height="15" />
            Auto-select
          </button>
        )}
        <button type="button" className={base.button} onClick={() => setShowsNew(true)}>
          <Icon icon="mdi:plus" width="15" height="15" />
          New newsletter
        </button>
        <button
          type="button"
          className={base.button}
          disabled={loading}
          title={updatedAt ? `Updated at ${timeFormat.format(updatedAt)}` : undefined}
          onClick={() => void refresh()}
        >
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(loading && base.spin)} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <ThemeButton className={base.button} />
        <button type="button" className={base.button} onClick={onClassic}>
          Classic page
        </button>
      </header>

      <section className={base.filters} aria-label="Filters">
        <div className={base.filterRow}>
          <Picker
            label={seller ? 'Seller' : 'Seller: All'}
            placeholder=""
            // without the list, at least the sellers on screen
            options={sellers.value ?? (sellers.error ? getSellers(loaded) : undefined)}
            value={seller ? [seller] : []}
            onChange={([next = '']) => change({ seller: next })}
          />
          <div className={base.segments} role="group" aria-label="Status">
            {STATUSES.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => changeStatus(value)}>
                {label}
              </button>
            ))}
          </div>
          <input
            ref={searchRef}
            type="search"
            className={base.search}
            placeholder="Search by subject, ID or seller"
            aria-label="Search newsletters"
            title="Ctrl + F"
            value={query.text}
            onChange={event => change({ text: event.target.value })}
          />
          {(seller !== '' || query.text !== '') && (
            <button type="button" className={base.textButton} onClick={() => change({ seller: '', text: '' })}>
              Clear filters
            </button>
          )}
        </div>
      </section>

      {autoSelects && (
        <AutoSelect
          before={before}
          ranges={ranges}
          count={oldIds.length}
          // a part of the list would leave old newsletters out
          disabled={stale || hasMore}
          onBefore={setBefore}
          onRanges={setRanges}
          onSelect={() =>
            setSelected(current =>
              withIds(
                withIds(
                  current,
                  rows.map(({ id }) => id),
                  false,
                ),
                oldIds,
                true,
              ),
            )
          }
        />
      )}

      {sellers.error && (
        <LoadError text={`The sellers could not be loaded. ${sellers.error}`} onRetry={() => void sellers.reload()} />
      )}
      {error && !loading && <LoadError text={error} onRetry={retry} />}

      {!list && !error && (
        <div className={base.skeletons} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} />
          ))}
        </div>
      )}

      {list && (
        <div className={clsx(base.results, stale && base.stale)} inert={stale} aria-busy={stale}>
          {rows.length === 0 ? (
            <p className={base.empty}>
              {stale || (hasMore && !error) ? 'Loading…' : 'No newsletters match the filters.'}
            </p>
          ) : (
            <TemplateTable
              rows={rows}
              selected={selected}
              busy={busy}
              sort={sort}
              listKey={listKey}
              today={todayIso()}
              showsStatus={status === 'all'}
              isKept={autoSelects ? isKept : null}
              hasMore={hasMore && !error}
              loading={loading}
              onEnd={loadMore}
              onSort={key => setSort(nextSort(sort, key))}
              onSelectAll={all =>
                setSelected(current =>
                  withIds(
                    current,
                    rows.map(({ id }) => id),
                    all,
                  ),
                )
              }
              actions={actions}
            />
          )}
        </div>
      )}

      {picked.length > 0 && !stale && (
        <div className={base.bulkBar} role="region" aria-label="Selected newsletters">
          <strong>{picked.length} selected</strong>
          {pickedHidden > 0 && <span className={base.muted}>{pickedHidden} not shown by the filters</span>}
          {[false, true].map(active => {
            const newsletters = picked.filter(newsletter => newsletter.active !== active);
            if (newsletters.length === 0) return null;
            return (
              <button
                key={String(active)}
                type="button"
                className={base.primaryButton}
                disabled={newsletters.some(({ id }) => busy.has(id))}
                onClick={() => setMove({ newsletters, active })}
              >
                Move {newsletters.length < picked.length ? `${newsletters.length} ` : ''}to{' '}
                {active ? 'active' : 'inactive'}
              </button>
            );
          })}
          <button type="button" className={base.textButton} onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}

      {move && (
        <MoveDialog {...move} onMove={() => runMove(move.newsletters, move.active)} onClose={() => setMove(null)} />
      )}
      {showsNew && <NewDialog onCreate={create} onClose={() => setShowsNew(false)} />}
    </div>
  );
};

function withIds(current: ReadonlySet<number>, ids: readonly number[], present: boolean): ReadonlySet<number> {
  const next = new Set(current);
  for (const id of ids) {
    if (present) next.add(id);
    else next.delete(id);
  }
  return next;
}

const getSellers = (rows: readonly Newsletter[]) =>
  [...new Set(rows.map(({ seller }) => seller))]
    .filter(Boolean)
    .sort()
    .map(seller => ({ value: seller, label: seller }));

const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div className={base.error} role="alert">
    <span>{text}</span>
    <button type="button" className={base.button} onClick={onRetry}>
      Try again
    </button>
  </div>
);

export default App;
