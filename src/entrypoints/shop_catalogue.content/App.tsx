import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import { recount, saveIconInactive, saveLanguages, saveOrderings, saveStatus } from './api';
import { CatalogueTable, type RowActions } from './CatalogueTable';
import { getColumns, getExportColumns, getMenuLabel, type Column } from './columns';
import { FilterBar } from './FilterBar';
import { guessLanguages, hasMainLanguage, parseSearch, resolveLanguages, toSearch, type Query } from './filters';
import { useCategories, useLeaveGuard, useOptions, useTexts } from './hooks';
import {
  applyText,
  buildTree,
  dropSavedEdits,
  fillCleared,
  getChecks,
  getOrdering,
  getOrderingChanges,
  getTextSource,
  getUnchanged,
  hideCollapsed,
  nextSort,
  plural,
  searchRows,
  setOrdering,
  sortRows,
  type Category,
  type Check,
  type Edits,
  type Limits,
  type Options,
  type Row,
  type RowErrors,
  type Sort,
  type SortValue,
  type TextField,
  type TextsByLanguage,
} from './model';
import { StatusDialog } from './StatusDialog';
import { TextDialog } from './TextDialog';
import { ToolsPanel } from './ToolsPanel';
import styles from './catalogue.module.scss';

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
/** Languages are often picked in a row, and the server keeps only the last choice. */
const SAVE_LANGUAGES_MS = 1000;
const NO_CATEGORIES: Category[] = [];
const NO_MENUS: Options['menus'] = [];
const NO_LIMITS: Limits = { title: 0, description: 0 };

const App = ({ onClassic }: { onClassic: () => void }) => {
  const [query, setQuery] = useState<Query>(() => parseSearch(window.location.search));
  const { shopId, status, onlyMainIcon } = query;
  const [hidden, setHidden] = useStored<string[]>('shopCatalogue.hiddenColumns', []);
  const [sort, setSort] = useState<Sort | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [edits, setEdits] = useState<Edits>({});
  const [rowErrors, setRowErrors] = useState<RowErrors>({});
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [showsTools, setShowsTools] = useState(false);
  const [editedText, setEditedText] = useState<{ id: number; field: TextField; language: string } | null>(null);
  const [statusChange, setStatusChange] = useState<{ ids: number[]; active: boolean } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const options = useOptions(shopId);
  const list = useCategories(shopId, status);
  const { refresh, apply } = list;

  // until the languages of the shop are known, the ones it will most likely be
  const languageKey = (
    options.value ? resolveLanguages(query.languages, options.value) : (guessLanguages(query) ?? [])
  ).join();
  const languages = useMemo(() => languageKey.split(',').filter(Boolean), [languageKey]);
  const {
    texts,
    error: textsError,
    loading: loadingTexts,
    reload: reloadTexts,
    update: updateTexts,
  } = useTexts(shopId, languageKey ? languages : null, !onlyMainIcon);

  const menus = options.value?.menus ?? options.latest?.menus ?? NO_MENUS;
  const limits = options.value?.limits ?? NO_LIMITS;
  const columns = useMemo(() => getColumns(menus), [menus]);
  const visibleColumns = useMemo(() => columns.filter(({ key }) => !hidden.includes(key)), [columns, hidden]);
  const editCount = Object.keys(edits).length;
  useLeaveGuard(editCount > 0);

  const change = (next: Partial<Query>) => setQuery(current => ({ ...current, ...next }));

  // the address follows the filters: reload, bookmark and the classic page open the same
  const search = options.value ? toSearch({ ...query, languages }) : null;
  useEffect(() => {
    if (search === null || window.location.search === search) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + search);
  }, [search]);

  // like the native page: the browser's own search would miss the rows that are not rendered yet
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const input = searchRef.current;
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyF' || !input) return;
      // the hidden native page would take every press for its own search
      event.stopImmediatePropagation();
      // a second press opens the browser's search
      if (document.activeElement === input || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const changeShop = (next: number) => {
    if (editCount > 0 && !window.confirm('Discard the unsaved orderings of this shop?')) return;
    setEdits({});
    setRowErrors({});
    setSelected(new Set());
    setCollapsed(new Set());
    setCheck(null);
    // each shop has its own languages, and its own saved choice
    change({ shopId: next, languages: null });
  };

  const languageTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changeLanguages = (next: string[]) => {
    change({ languages: next });
    clearTimeout(languageTimer.current);
    const known = options.value?.languages ?? [];
    if (!hasMainLanguage(next, known)) return;
    const ordered = known.map(({ code }) => code).filter(code => next.includes(code));
    languageTimer.current = setTimeout(() => {
      saveLanguages(shopId, ordered).catch(error =>
        toast.error(`The languages could not be saved for the next visit. ${errorText(error)}`),
      );
    }, SAVE_LANGUAGES_MS);
  };

  // rows

  const categories = useMemo(
    () =>
      list.categories?.filter(({ isActive }) => status === 'all' || list.stale || isActive === (status === 'active')) ??
      NO_CATEGORIES,
    [list.categories, list.stale, status],
  );
  const byId = useMemo(() => new Map(list.categories?.map(category => [category.id, category])), [list.categories]);
  const tree = useMemo(() => buildTree(categories), [categories]);
  // typing stays quick while hundreds of rows are searched
  const text = useDeferredValue(query.text.trim());
  const found = useMemo(() => searchRows(tree, text, texts, languages), [tree, text, texts, languages]);
  const checks = useMemo(
    () => new Map(found.map(({ category }) => [category.id, getChecks(category, texts, languages, limits)])),
    [found, texts, languages, limits],
  );
  const counts = useMemo(() => {
    const result = new Map<Check, number>();
    for (const item of [...checks.values()].flat()) result.set(item, (result.get(item) ?? 0) + 1);
    return result;
  }, [checks]);
  const isTree = !text && !check && !sort;
  const rows = useMemo(() => {
    const matches = check ? found.filter(({ category }) => checks.get(category.id)?.includes(check)) : found;
    if (isTree) return hideCollapsed(matches, collapsed);
    const column = columns.find(({ key }) => key === sort?.key);
    return sortRows(matches, sort, row => getSortValue(row, column, texts, languages[0]));
  }, [found, checks, check, isTree, collapsed, sort, columns, texts, languages]);
  const listKey = [list.key, text, check, sort?.key, sort?.descending].join('|');

  const nameOf = useCallback(
    (id: number) => languages.map(language => texts[language]?.[id]?.name).find(Boolean) ?? `Category ${id}`,
    [languages, texts],
  );

  // what is gone from the list cannot be selected, and what the server has by now is no edit
  useEffect(() => {
    if (!list.categories) return;
    const known = new Set(categories.map(({ id }) => id));
    setSelected(current =>
      [...current].every(id => known.has(id)) ? current : new Set([...current].filter(id => known.has(id))),
    );
    setEdits(current => dropSavedEdits(current, categories));
  }, [list.categories, categories]);

  const selectedIds = useMemo(
    () => tree.map(({ category }) => category.id).filter(id => selected.has(id)),
    [tree, selected],
  );

  // changes

  const run = useCallback(async (ids: readonly number[], work: () => Promise<void>) => {
    setBusy(current => new Set([...current, ...ids]));
    try {
      await work();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(current => new Set([...current].filter(id => !ids.includes(id))));
    }
  }, []);

  const changeIconInactive = useCallback(
    (ids: readonly number[], inactive: boolean) =>
      run(ids, async () => {
        const saved = await saveIconInactive(shopId, ids, inactive);
        apply(saved.rows);
        const done = new Set(saved.rows.filter(row => row.iconInactive === inactive).map(({ id }) => id));
        const failed = ids.filter(id => !done.has(id));
        if (failed.length === 0) {
          toast.success(`Icon ${inactive ? 'inactive' : 'active'}: ${ids.length === 1 ? `#${ids[0]}` : ids.length}`);
          return;
        }
        const reasons = [...new Set(Object.values(saved.errors).flat())].join(' ');
        toast.error(`The icon was not changed for ${failed.map(id => `#${id}`).join(', ')}. ${reasons}`);
        void refresh();
      }),
    [run, shopId, apply, refresh],
  );

  const actions = useMemo<RowActions>(
    () => ({
      onSelect: (id, isSelected) =>
        setSelected(current => {
          const next = new Set(current);
          if (isSelected) next.add(id);
          else next.delete(id);
          return next;
        }),
      onCollapse: id =>
        setCollapsed(current => {
          const next = new Set(current);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
      onText: (id, field, language) => setEditedText({ id, field, language }),
      onOrdering: (category, key, value) => {
        setEdits(current => setOrdering(current, category, key, value));
        setRowErrors(current => {
          if (!(category.id in current)) return current;
          const { [category.id]: _, ...rest } = current;
          return rest;
        });
      },
      onStatus: ({ id, isActive }) => setStatusChange({ ids: [id], active: !isActive }),
      onIconInactive: ({ id }, inactive) => void changeIconInactive([id], inactive),
      onRecount: category =>
        void run([category.id], async () => {
          await recount(shopId, category.id);
          apply([{ ...category, isCounting: true }]);
          toast.success(`The saved auctions of #${category.id} are being counted`);
        }),
    }),
    [changeIconInactive, run, shopId, apply],
  );

  const saveEdits = async () => {
    if (saving || editCount === 0) return;
    if (list.stale) return void toast.warning('Wait until the list is loaded.');
    const sent = dropSavedEdits(fillCleared(edits), categories);
    const menuLabels = Object.fromEntries(menus.map(menu => [menu.code, getMenuLabel(menu)]));
    const changes = getOrderingChanges(sent, menuLabels);
    setEdits(sent);
    setRowErrors(changes.errors);
    if (Object.keys(changes.errors).length > 0) {
      toast.error('Some orderings are not valid, nothing was saved.');
      return;
    }
    if (changes.rows.length === 0) return;
    setSaving(true);
    try {
      const saved = await saveOrderings(shopId, changes.rows);
      // whatever the server did not take stays an unsaved change
      const left = dropSavedEdits(sent, saved.rows);
      apply(saved.rows);
      setEdits(current => dropSavedEdits(current, saved.rows));
      setRowErrors(saved.errors);
      const failed = Object.keys(left).length;
      if (failed === 0) toast.success(`Saved ${plural(changes.rows.length, 'category', 'categories')}`);
      else toast.error(`${plural(failed, 'category', 'categories')} not saved, see the marked rows.`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async () => {
    if (!statusChange) return;
    const { ids, active } = statusChange;
    const result = await saveStatus(shopId, ids, active, false);
    apply(result.rows);
    const failed = getUnchanged(ids, active, result);
    const word = active ? 'active' : 'inactive';
    if (failed.length === 0) {
      toast.success(ids.length === 1 ? `${nameOf(ids[0])} is ${word} now` : `${ids.length} categories are ${word} now`);
    } else {
      const reasons = failed.map(id => `#${id}${result.refused[id] ? ` (${result.refused[id].join(' ')})` : ''}`);
      toast.warning(`Not set ${word}: ${reasons.join(', ')}`);
    }
    // categories that were not in the list may belong there now
    if (result.rows.some(({ id }) => !byId.has(id))) void refresh();
  };

  const reload = () => {
    if (options.error) options.reload();
    void refresh();
    void reloadTexts();
  };

  const loading = list.loading || loadingTexts;
  const editedCategory = editedText && byId.get(editedText.id);
  const nextEdited =
    editedText &&
    rows
      .slice(rows.findIndex(({ category }) => category.id === editedText.id) + 1)
      .find(({ category }) => getTextSource(category, editedText.field) === null);

  return (
    <div className={clsx(base.page, base.boardPage, shared.page, styles.page)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Shop catalogue</h1>
          <p aria-live="polite">
            {!list.categories || list.stale
              ? list.error && !list.loading
                ? 'Not loaded'
                : 'Loading…'
              : rows.length === categories.length
                ? plural(categories.length, 'category', 'categories')
                : `${rows.length.toLocaleString('en-GB')} of ${plural(categories.length, 'category', 'categories')}`}
          </p>
        </div>
        {isTree && tree.some(({ children }) => children > 0) && (
          <button
            type="button"
            className={base.button}
            onClick={() =>
              setCollapsed(
                collapsed.size > 0
                  ? new Set()
                  : new Set(tree.filter(({ children }) => children > 0).map(({ category }) => category.id)),
              )
            }
          >
            <Icon
              icon={collapsed.size > 0 ? 'mdi:unfold-more-horizontal' : 'mdi:unfold-less-horizontal'}
              width="15"
              height="15"
            />
            {collapsed.size > 0 ? 'Expand all' : 'Collapse all'}
          </button>
        )}
        <a className={clsx(base.button, styles.linkButton)} href={`/shop_cat.php?id=0&parent_id=0&shop_id=${shopId}`}>
          <Icon icon="mdi:plus" width="15" height="15" />
          New root category
        </a>
        <button
          type="button"
          className={clsx(base.button, showsTools && base.buttonSet)}
          aria-expanded={showsTools}
          disabled={!options.value}
          onClick={() => setShowsTools(!showsTools)}
        >
          <Icon icon="mdi:swap-vertical" width="15" height="15" />
          Export, import, cache
        </button>
        <button
          type="button"
          className={base.button}
          disabled={loading}
          title={list.updatedAt ? `Updated at ${timeFormat.format(list.updatedAt)}` : undefined}
          onClick={reload}
        >
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(loading && base.spin)} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button type="button" className={base.button} onClick={onClassic}>
          Classic page
        </button>
      </header>

      <FilterBar
        query={query}
        languages={languages}
        options={options.value}
        shops={options.latest?.shops}
        columns={columns}
        hidden={hidden}
        counts={counts}
        check={check}
        searchRef={searchRef}
        onChange={change}
        onShop={changeShop}
        onLanguages={changeLanguages}
        onPresetLanguages={codes => change({ languages: codes })}
        onHidden={setHidden}
        onCheck={setCheck}
      />

      {showsTools && options.value && (
        <ToolsPanel
          shopId={shopId}
          languages={languages}
          allLanguages={options.value.languages}
          ids={selectedIds.length > 0 ? selectedIds : rows.map(({ category }) => category.id)}
          hasSelection={selectedIds.length > 0}
          getColumns={codes =>
            getExportColumns(
              visibleColumns,
              { menus, iconLanguage: options.value?.iconLanguage ?? '' },
              codes,
              onlyMainIcon,
            )
          }
          nameOf={nameOf}
          onFind={id => {
            setCheck(null);
            change({ text: String(id) });
          }}
          onImported={reload}
          onRecounted={() => void refresh()}
        />
      )}

      {options.error && (
        <LoadError text={`The shops and languages could not be loaded. ${options.error}`} onRetry={options.reload} />
      )}
      {list.error && !list.loading && <LoadError text={list.error} onRetry={() => void refresh()} />}
      {textsError && !loadingTexts && (
        <LoadError text={`The texts could not be loaded. ${textsError}`} onRetry={() => void reloadTexts()} />
      )}

      {!list.categories && !list.error && (
        <div className={base.skeletons} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} />
          ))}
        </div>
      )}

      {list.categories && (
        <div className={clsx(base.results, list.stale && base.stale)} inert={list.stale} aria-busy={list.stale}>
          {rows.length === 0 ? (
            <p className={base.empty}>{list.stale ? 'Loading…' : 'No categories match the filters.'}</p>
          ) : (
            <CatalogueTable
              shopId={shopId}
              rows={rows}
              listKey={listKey}
              columns={visibleColumns}
              languages={languages}
              texts={texts}
              loadingTexts={loadingTexts}
              limits={limits}
              onlyMainIcon={onlyMainIcon}
              isTree={isTree}
              sort={sort}
              selected={selected}
              collapsed={collapsed}
              busy={busy}
              edits={edits}
              errors={rowErrors}
              actions={actions}
              onSort={key => setSort(nextSort(sort, key))}
              onSelectAll={all =>
                setSelected(current => {
                  const next = new Set(current);
                  for (const { category } of rows) {
                    if (all) next.add(category.id);
                    else next.delete(category.id);
                  }
                  return next;
                })
              }
              onSubmit={() => void saveEdits()}
            />
          )}
        </div>
      )}

      {(editCount > 0 || selectedIds.length > 0) && (
        <div className={clsx(base.bulkBar, styles.bar)} role="region" aria-label="Changes">
          {selectedIds.length > 0 && (
            <>
              <strong>{selectedIds.length} selected</strong>
              <button
                type="button"
                className={base.button}
                onClick={() => setStatusChange({ ids: selectedIds, active: true })}
              >
                Set active
              </button>
              <button
                type="button"
                className={base.button}
                onClick={() => setStatusChange({ ids: selectedIds, active: false })}
              >
                Set inactive
              </button>
              {[true, false].map(inactive => {
                // icons of categories that take content follow their source
                const ids = selectedIds.filter(id => {
                  const category = byId.get(id);
                  return category?.contentFromId === null && category.iconInactive !== inactive;
                });
                return (
                  <button
                    key={String(inactive)}
                    type="button"
                    className={base.button}
                    disabled={ids.length === 0 || ids.some(id => busy.has(id))}
                    onClick={() => void changeIconInactive(ids, inactive)}
                  >
                    Icon {inactive ? 'inactive' : 'active'}
                  </button>
                );
              })}
              <button type="button" className={base.textButton} onClick={() => setSelected(new Set())}>
                Clear
              </button>
            </>
          )}
          {editCount > 0 && (
            <>
              <strong className={styles.unsaved}>
                {plural(editCount, 'category', 'categories')} with unsaved order
              </strong>
              <button
                type="button"
                className={base.textButton}
                disabled={saving}
                onClick={() => {
                  setEdits({});
                  setRowErrors({});
                }}
              >
                Discard
              </button>
              <button
                type="button"
                className={base.primaryButton}
                disabled={saving}
                title="Enter in an order field"
                onClick={() => void saveEdits()}
              >
                {saving ? 'Saving…' : 'Save order'}
              </button>
            </>
          )}
        </div>
      )}

      {editedText && editedCategory && (
        <TextDialog
          key={`${editedText.id}|${editedText.field}`}
          shopId={shopId}
          category={editedCategory}
          name={nameOf(editedText.id)}
          field={editedText.field}
          language={editedText.language}
          languages={languages}
          values={Object.fromEntries(
            languages.flatMap(code => {
              const loaded = texts[code];
              return loaded ? [[code, loaded[editedText.id]?.[editedText.field] ?? '']] : [];
            }),
          )}
          limits={limits}
          hasNext={!!nextEdited}
          onStored={(language, value, urls) =>
            updateTexts(current =>
              applyText(current, list.categories ?? NO_CATEGORIES, {
                id: editedText.id,
                field: editedText.field,
                language,
                value,
                urls,
              }),
            )
          }
          onNext={() => nextEdited && setEditedText({ ...editedText, id: nextEdited.category.id })}
          onClose={() => setEditedText(null)}
        />
      )}
      {statusChange && (
        <StatusDialog
          shopId={shopId}
          ids={statusChange.ids}
          active={statusChange.active}
          nameOf={nameOf}
          onSave={changeStatus}
          onClose={() => setStatusChange(null)}
        />
      )}
    </div>
  );
};

/** Texts are sorted by the first shown language. */
function getSortValue(
  { category }: Row,
  column: Column | undefined,
  texts: TextsByLanguage,
  language: string | undefined,
): SortValue {
  if (!column) return category.id;
  switch (column.kind) {
    case 'ordering': {
      const value = getOrdering(category, column.ordering);
      return value === '' ? null : Number(value);
    }
    case 'status':
      return category.isActive ? (category.hasOffers ? 0 : 1) : 2;
    case 'offers':
      return category.offers;
    case 'changed':
      return category.changedBy?.date ?? null;
    case 'text':
      return language ? (texts[language]?.[category.id]?.[column.field] ?? '') : null;
    case 'url':
      return language ? (texts[language]?.[category.id]?.categoryUrl ?? '') : null;
    default:
      return null;
  }
}

const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div className={base.error} role="alert">
    <span>{text}</span>
    <button type="button" className={base.button} onClick={onRetry}>
      Try again
    </button>
  </div>
);

export default App;
