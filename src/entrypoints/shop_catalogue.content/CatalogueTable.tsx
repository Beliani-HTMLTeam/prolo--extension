import { memo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { useGrowing } from '@/entrypoints/employees.content/hooks';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import type { Column } from './columns';
import { getLanguageName, getShortName } from './languages';
import {
  getOrdering,
  getTextSource,
  limitOf,
  type Category,
  type Edit,
  type Edits,
  type Limits,
  type Row,
  type RowErrors,
  type Sort,
  type TextField,
  type TextsByLanguage,
} from './model';
import styles from './catalogue.module.scss';

const CHECK_WIDTH = 34;
const CATEGORY_WIDTH = 270;
const LANGUAGE_WIDTH = 46;
const INDENT = 18;

export type RowActions = {
  onSelect: (id: number, selected: boolean) => void;
  onCollapse: (id: number) => void;
  onText: (id: number, field: TextField, language: string) => void;
  onOrdering: (category: Category, key: string, value: string) => void;
  onStatus: (category: Category) => void;
  onIconInactive: (category: Category, inactive: boolean) => void;
  onRecount: (category: Category) => void;
};

type Shared = {
  shopId: number;
  columns: readonly Column[];
  languages: readonly string[];
  texts: TextsByLanguage;
  loadingTexts: boolean;
  limits: Limits;
  onlyMainIcon: boolean;
  /** Parents above their children; otherwise a row names its parent. */
  isTree: boolean;
  actions: RowActions;
};

type CatalogueTableProps = Shared & {
  rows: readonly Row[];
  /** Another list than before: starts at the top again. */
  listKey: string;
  sort: Sort | null;
  selected: ReadonlySet<number>;
  collapsed: ReadonlySet<number>;
  busy: ReadonlySet<number>;
  edits: Edits;
  errors: RowErrors;
  onSort: (key: string) => void;
  onSelectAll: (selected: boolean) => void;
  onSubmit: () => void;
};

export const CatalogueTable = ({
  rows,
  listKey,
  sort,
  selected,
  collapsed,
  busy,
  edits,
  errors,
  onSort,
  onSelectAll,
  onSubmit,
  ...common
}: CatalogueTableProps) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { limit, endRef } = useGrowing(rows.length, listKey, scrollerRef);
  const { columns } = common;
  const firstText = columns.findIndex(({ kind }) => kind === 'text' || kind === 'url');
  const width =
    CHECK_WIDTH +
    CATEGORY_WIDTH +
    (firstText >= 0 || !common.onlyMainIcon ? LANGUAGE_WIDTH : 0) +
    columns.reduce((sum, column) => sum + column.width, 0);
  const count = rows.filter(({ category }) => selected.has(category.id)).length;

  const head = (key: string, label: string, title: string) => (
    <button type="button" className={shared.sortButton} title={`Sort by: ${title}`} onClick={() => onSort(key)}>
      {label}
      {sort?.key === key && <Icon icon={sort.descending ? 'mdi:arrow-down' : 'mdi:arrow-up'} width="13" height="13" />}
    </button>
  );
  const sortOf = (key: string) => (sort?.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined);

  return (
    <IconPreview>
      <div ref={scrollerRef} className={styles.scroller} key={listKey}>
        <table
          className={clsx(base.table, shared.table, styles.table)}
          style={{ width }}
          onKeyDown={event => {
            if (event.key !== 'Enter' || !(event.target as HTMLElement).matches(`.${styles.ordering}`)) return;
            event.preventDefault();
            onSubmit();
          }}
        >
          <colgroup>
            <col style={{ width: CHECK_WIDTH }} />
            <col style={{ width: CATEGORY_WIDTH }} />
            {columns.map((column, index) => (
              <ColumnWidth key={column.key} column={column} withLanguage={index === firstText} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className={styles.stickyCheck}>
                <input
                  type="checkbox"
                  aria-label="Select all listed categories"
                  checked={rows.length > 0 && count === rows.length}
                  ref={input => {
                    if (input) input.indeterminate = count > 0 && count < rows.length;
                  }}
                  onChange={event => onSelectAll(event.target.checked)}
                />
              </th>
              <th className={styles.stickyCategory} aria-sort={sortOf('id')}>
                {head('id', 'Category', 'ID')}
              </th>
              {columns.map((column, index) => (
                <HeadCells key={column.key} withLanguage={index === firstText}>
                  <th title={column.title} aria-sort={sortOf(column.key)}>
                    {column.kind === 'icons' ? column.label : head(column.key, column.label, column.title)}
                  </th>
                </HeadCells>
              ))}
            </tr>
          </thead>
          {rows.slice(0, limit).map(row => {
            const { id } = row.category;
            return (
              <CategoryRows
                {...common}
                key={id}
                row={row}
                firstText={firstText}
                selected={selected.has(id)}
                collapsed={collapsed.has(id)}
                busy={busy.has(id)}
                edit={edits[id]}
                errors={errors[id]}
              />
            );
          })}
        </table>
        <div ref={endRef} />
      </div>
    </IconPreview>
  );
};

const ColumnWidth = ({ column, withLanguage }: { column: Column; withLanguage: boolean }) => (
  <>
    {withLanguage && <col style={{ width: LANGUAGE_WIDTH }} />}
    <col style={{ width: column.width }} />
  </>
);

const HeadCells = ({ withLanguage, children }: { withLanguage: boolean; children: ReactNode }) => (
  <>
    {withLanguage && (
      <th className={styles.language}>
        <span className={base.srOnly}>Language</span>
      </th>
    )}
    {children}
  </>
);

type CategoryRowsProps = Shared & {
  row: Row;
  firstText: number;
  selected: boolean;
  collapsed: boolean;
  busy: boolean;
  edit: Edit | undefined;
  errors: string[] | undefined;
};

/** One category: a line per language, everything that is not a text spans them. */
const CategoryRows = memo(
  ({ row, firstText, selected, collapsed, busy, edit, errors, ...common }: CategoryRowsProps) => {
    const { columns, languages, actions } = common;
    const { category } = row;
    const { id } = category;
    // without texts one line is enough
    const lines = firstText >= 0 ? languages : languages.slice(0, 1);
    const span = lines.length;

    return (
      <tbody
        className={clsx(
          selected && styles.selected,
          edit && styles.changed,
          errors && styles.failed,
          !category.isActive && styles.inactive,
        )}
        aria-busy={busy || undefined}
      >
        {lines.map((language, line) => (
          <tr key={language}>
            {line === 0 && (
              <>
                <td rowSpan={span} className={styles.stickyCheck}>
                  <input
                    type="checkbox"
                    aria-label={`Select category ${id}`}
                    checked={selected}
                    onChange={event => actions.onSelect(id, event.target.checked)}
                  />
                </td>
                <th scope="rowgroup" rowSpan={span} className={styles.stickyCategory}>
                  <CategoryCell {...common} row={row} collapsed={collapsed} errors={errors} />
                </th>
              </>
            )}
            {columns.map((column, index) => {
              const languageCell = index === firstText && (
                <td key="language" className={styles.language} title={getLanguageName(language)}>
                  {getShortName(language)}
                </td>
              );
              if (column.kind === 'text' || column.kind === 'url') {
                return [
                  languageCell,
                  <td key={column.key}>
                    {column.kind === 'text' ? (
                      <TextCell {...common} category={category} field={column.field} language={language} />
                    ) : (
                      <UrlCell url={common.texts[language]?.[id]?.categoryUrl} />
                    )}
                  </td>,
                ];
              }
              if (line > 0) return null;
              return (
                <td key={column.key} rowSpan={span}>
                  <CommonCell {...common} column={column} category={category} busy={busy} edit={edit} />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    );
  },
  isSameRow,
);
CategoryRows.displayName = 'CategoryRows';

/** A saved text makes a new `texts`: only the rows whose texts changed are rendered again. */
function isSameRow(previous: CategoryRowsProps, next: CategoryRowsProps) {
  const { texts: oldTexts, row: oldRow, ...oldProps } = previous;
  const { texts, row, ...props } = next;
  if (oldRow.category !== row.category || oldRow.children !== row.children) return false;
  if (oldRow.path.length !== row.path.length || oldRow.path.some(({ id }, index) => id !== row.path[index].id)) {
    return false;
  }
  if ((Object.keys(props) as (keyof typeof props)[]).some(key => props[key] !== oldProps[key])) return false;
  return props.languages.every(
    language =>
      oldTexts[language]?.[row.category.id] === texts[language]?.[row.category.id] &&
      !oldTexts[language] === !texts[language] &&
      oldTexts[language]?.[row.category.parentId]?.name === texts[language]?.[row.category.parentId]?.name,
  );
}

type CategoryCellProps = Shared & { row: Row; collapsed: boolean; errors: string[] | undefined };

const CategoryCell = ({ shopId, languages, texts, isTree, actions, row, collapsed, errors }: CategoryCellProps) => {
  const { category, path, children } = row;
  const { id, parentId } = category;
  const nameOf = (key: number) => languages.map(language => texts[language]?.[key]?.name).find(Boolean);
  const editUrl = `/shop_cat.php?id=0&cat_id=${id}&shop_id=${shopId}`;
  const name = nameOf(id) ?? `Category ${id}`;
  return (
    <div className={styles.category} style={{ '--indent': `${isTree ? path.length * INDENT : 0}px` } as CSSProperties}>
      {isTree && children > 0 ? (
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={!collapsed}
          aria-label={`Subcategories of ${name}`}
          title={collapsed ? `Show ${children} subcategories` : 'Hide the subcategories'}
          onClick={() => actions.onCollapse(id)}
        >
          <Icon icon={collapsed ? 'mdi:chevron-right' : 'mdi:chevron-down'} width="16" height="16" />
        </button>
      ) : (
        isTree && <span className={styles.toggle} />
      )}
      <div className={styles.categoryText}>
        <a className={base.title} href={editUrl} title="Open the category">
          {name}
        </a>
        <span className={base.muted}>
          #{id}
          {category.isGroup && ' · group'}
          {collapsed && ` · ${children} hidden`}
          {!isTree && parentId > 0 && ` · in ${nameOf(parentId) ?? `#${parentId}`}`}
        </span>
        {category.contentFromId !== null && (
          <span className={base.muted}>
            Content from{' '}
            <a href={`/shop_cat.php?id=0&cat_id=${category.contentFromId}&shop_id=${shopId}`}>
              #{category.contentFromId}
            </a>
          </span>
        )}
        {errors?.map(message => (
          <span key={message} className={styles.rowError}>
            {message}
          </span>
        ))}
        <span className={styles.links}>
          <a href={editUrl}>Edit</a>
          {/* groups cannot have subcategories */}
          {!category.isGroup && <a href={`/shop_cat.php?id=0&parent_id=${id}&shop_id=${shopId}`}>Add a child</a>}
        </span>
      </div>
    </div>
  );
};

type TextCellProps = Shared & { category: Category; field: TextField; language: string };

const TextCell = ({ texts, loadingTexts, limits, actions, category, field, language }: TextCellProps) => {
  const loaded = texts[language];
  if (!loaded) return <span className={base.muted}>{loadingTexts ? 'Loading…' : 'Not loaded'}</span>;
  const value = loaded[category.id]?.[field] ?? '';
  const limit = limitOf(field, limits);
  const source = getTextSource(category, field);
  return (
    <button
      type="button"
      className={clsx(styles.text, source !== null && styles.taken, !value && styles.empty)}
      title={value || undefined}
      onClick={() => actions.onText(category.id, field, language)}
    >
      <span className={styles.clamp}>{value || (source === null ? 'Add' : 'Empty')}</span>
      {limit !== null && value && (
        <span className={clsx(styles.count, value.length > limit && styles.over)}>
          {value.length} / {limit}
        </span>
      )}
    </button>
  );
};

const UrlCell = ({ url }: { url: string | undefined }) =>
  url ? (
    <a className={styles.url} href={url} target="_blank" rel="noreferrer" title={url}>
      {url.replace(/^https?:\/\/(?:www\.)?/, '')}
    </a>
  ) : null;

type CommonCellProps = Shared & { column: Column; category: Category; busy: boolean; edit: Edit | undefined };

const CommonCell = ({
  shopId,
  languages,
  texts,
  onlyMainIcon,
  actions,
  column,
  category,
  busy,
  edit,
}: CommonCellProps): ReactNode => {
  const { id } = category;
  switch (column.kind) {
    case 'icons':
      return (
        <div className={styles.icons}>
          {onlyMainIcon ? (
            <Icons white={category.icons.white} colour={category.icons.colour} />
          ) : (
            languages.map(language => {
              const own = texts[language]?.[id];
              return (
                <Icons
                  key={language}
                  label={getShortName(language)}
                  white={own?.iconWhite ?? ''}
                  colour={own?.iconColour ?? ''}
                />
              );
            })
          )}
          <label className={styles.iconSwitch}>
            <input
              type="checkbox"
              checked={category.iconInactive}
              // the icon follows the category the content comes from
              disabled={busy || category.contentFromId !== null}
              onChange={event => actions.onIconInactive(category, event.target.checked)}
            />
            Icon inactive
          </label>
        </div>
      );
    case 'status':
      return (
        <button
          type="button"
          className={clsx(
            styles.status,
            !category.isActive ? styles.statusOff : category.hasOffers ? styles.statusOn : styles.statusEmpty,
          )}
          disabled={busy || category.contentFromId !== null}
          title={
            category.contentFromId !== null
              ? `Follows the status of category ${category.contentFromId}, which it takes the content from`
              : category.isActive
                ? `${category.hasOffers ? 'Published on the shop' : 'Active but not published (no SA)'}. Click to set inactive.`
                : 'Click to set active'
          }
          onClick={() => actions.onStatus(category)}
        >
          {category.isActive ? (category.hasOffers ? 'Active' : 'No SA') : 'Inactive'}
        </button>
      );
    case 'ordering': {
      const saved = getOrdering(category, column.ordering);
      if (saved === '') return null;
      const value = edit?.[column.ordering];
      return (
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className={clsx(styles.ordering, value !== undefined && styles.edited)}
          aria-label={`${column.title} of category ${id}`}
          title={value !== undefined ? `Not saved yet, was ${saved}` : undefined}
          value={value ?? saved}
          onFocus={event => event.target.select()}
          onChange={event => {
            if (/^\d*$/.test(event.target.value)) actions.onOrdering(category, column.ordering, event.target.value);
          }}
        />
      );
    }
    case 'offers':
      return (
        <div className={styles.offers}>
          {category.hasOffers ? (
            <a href={`/shop_articles.php?edit_id=${id}&shop_id=${shopId}`} title="Open the saved auctions">
              {category.offers.toLocaleString('en-GB')}
            </a>
          ) : (
            <span className={base.muted}>0</span>
          )}
          <button
            type="button"
            className={base.iconButton}
            disabled={busy || category.isCounting}
            title={category.isCounting ? 'The count is being refreshed' : 'Count the saved auctions again'}
            aria-label={`Count the saved auctions of category ${id} again`}
            onClick={() => actions.onRecount(category)}
          >
            <Icon icon={category.isCounting ? 'mdi:clock-outline' : 'mdi:refresh'} width="14" height="14" />
          </button>
        </div>
      );
    case 'changed':
      return category.changedBy ? (
        <span className={base.muted}>
          <span className="js-employee-preview" data-username={category.changedBy.username}>
            {category.changedBy.name}
          </span>
          <br />
          {category.changedBy.date.slice(0, 16)}{' '}
          <a
            href={`/change_log.php?table_name=shop_catalogue_shop&tableid=${category.shopRowId}&field_name=hidden`}
            target="_blank"
            rel="noreferrer"
          >
            Log
          </a>
        </span>
      ) : null;
    default:
      return null;
  }
};

const Icons = ({ label, white, colour }: { label?: string; white: string; colour: string }) => (
  <div className={styles.iconPair}>
    {[white, colour].map(
      (source, index) =>
        source && (
          <img
            key={index}
            src={source}
            data-icon=""
            alt={`${label ? `${label} icon` : 'Icon'} on ${index === 0 ? 'white' : 'colour'}`}
            loading="lazy"
            decoding="async"
            width="52"
            height="52"
            onError={event => (event.currentTarget.style.visibility = 'hidden')}
          />
        ),
    )}
    {label && <span>{label}</span>}
  </div>
);

const PREVIEW_SIZE = 200;

/** Shows the icon under the pointer in full size. Fixed, because the table would cut it off. */
const IconPreview = ({ children }: { children: ReactNode }) => {
  const [preview, setPreview] = useState<{ source: string; top: number; left: number } | null>(null);
  const onPointerOver = ({ target }: PointerEvent) => {
    if (!(target instanceof HTMLImageElement) || target.dataset.icon === undefined) {
      setPreview(null);
      return;
    }
    const { top, right } = target.getBoundingClientRect();
    setPreview({ source: target.src, top: Math.min(top, window.innerHeight - PREVIEW_SIZE - 8), left: right + 8 });
  };
  return (
    <div className={styles.tableArea} onPointerOver={onPointerOver} onPointerLeave={() => setPreview(null)}>
      {children}
      {preview && (
        <img className={styles.preview} src={preview.source} alt="" style={{ top: preview.top, left: preview.left }} />
      )}
    </div>
  );
};
