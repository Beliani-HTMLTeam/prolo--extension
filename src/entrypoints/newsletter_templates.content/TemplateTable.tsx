import { memo, useEffect, useRef } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { useGrowing } from '@/entrypoints/employees.content/hooks';
import { formatDateTime } from '@/entrypoints/employees.content/model';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import type { Newsletter, Sort, SortKey } from './model';
import styles from './templates.module.scss';

export const newsletterUrl = (id: number) => `/news_email.php?id=${id}`;

export type RowActions = {
  /** `range`: with everything between this row and the one clicked before. */
  onSelect: (id: number, selected: boolean, range: boolean) => void;
  onSeller: (seller: string) => void;
  onMove: (newsletter: Newsletter) => void;
  onKeep: (id: number) => void;
};

const COLUMNS: readonly { key: SortKey; label: string }[] = [
  { key: 'id', label: 'ID' },
  { key: 'seller', label: 'Seller' },
  { key: 'created', label: 'Creation time' },
  { key: 'subject', label: 'Subject' },
];

type TemplateTableProps = {
  rows: readonly Newsletter[];
  selected: ReadonlySet<number>;
  busy: ReadonlySet<number>;
  sort: Sort;
  /** Changes with the filters: the list starts at its top again. */
  listKey: string;
  today: string;
  showsStatus: boolean;
  /** Newsletters the auto-select leaves out, null while it is closed. */
  isKept: ((id: number) => boolean) | null;
  /** The server has rows that are not loaded yet. */
  hasMore: boolean;
  loading: boolean;
  onEnd: () => void;
  onSort: (key: SortKey) => void;
  onSelectAll: (selected: boolean) => void;
  /** Must not change between renders: many rows depend on it. */
  actions: RowActions;
};

export const TemplateTable = ({
  rows,
  selected,
  busy,
  sort,
  listKey,
  today,
  showsStatus,
  isKept,
  hasMore,
  loading,
  onEnd,
  onSort,
  onSelectAll,
  actions,
}: TemplateTableProps) => {
  const { limit, endRef } = useGrowing(rows.length, listKey);
  const isAtEnd = limit >= rows.length;
  useEffect(() => {
    if (isAtEnd && hasMore && !loading) onEnd();
  }, [isAtEnd, hasMore, loading, onEnd]);

  const allRef = useRef<HTMLInputElement>(null);
  const selectedCount = rows.filter(({ id }) => selected.has(id)).length;
  const allSelected = rows.length > 0 && selectedCount === rows.length;
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = selectedCount > 0 && !allSelected;
  }, [selectedCount, allSelected]);

  return (
    <>
      <div className={base.tableWrap}>
        <table className={clsx(base.table, shared.table, styles.table)}>
          <thead>
            <tr>
              <th className={base.cellCheck}>
                <input
                  ref={allRef}
                  type="checkbox"
                  aria-label={`Select all ${rows.length} newsletters in the list`}
                  title={`Select all ${rows.length} in the list`}
                  checked={allSelected}
                  onChange={event => onSelectAll(event.target.checked)}
                />
              </th>
              {COLUMNS.map(({ key, label }) => (
                <SortableHead key={key} label={label} sortKey={key} sort={sort} onSort={onSort} />
              ))}
              {showsStatus && <th scope="col">Status</th>}
              <th>
                <span className={base.srOnly}>Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map(newsletter => (
              <Row
                key={newsletter.id}
                newsletter={newsletter}
                selected={selected.has(newsletter.id)}
                busy={busy.has(newsletter.id)}
                today={today}
                showsStatus={showsStatus}
                kept={isKept && isKept(newsletter.id)}
                actions={actions}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div ref={endRef} />
      {isAtEnd && hasMore && <p className={styles.more}>Loading more…</p>}
    </>
  );
};

type SortableHeadProps = { label: string; sortKey: SortKey; sort: Sort; onSort: (key: SortKey) => void };

const SortableHead = ({ label, sortKey, sort, onSort }: SortableHeadProps) => {
  const isSorted = sort.key === sortKey;
  return (
    <th scope="col" aria-sort={isSorted ? (sort.descending ? 'descending' : 'ascending') : undefined}>
      <button type="button" className={shared.sortButton} onClick={() => onSort(sortKey)}>
        {label}
        <Icon
          icon={isSorted && sort.descending ? 'mdi:arrow-down' : 'mdi:arrow-up'}
          width="13"
          height="13"
          className={clsx(!isSorted && base.invisible)}
        />
      </button>
    </th>
  );
};

type RowProps = {
  newsletter: Newsletter;
  selected: boolean;
  busy: boolean;
  today: string;
  showsStatus: boolean;
  /** null: the auto-select is closed. */
  kept: boolean | null;
  actions: RowActions;
};

const Row = memo(({ newsletter, selected, busy, today, showsStatus, kept, actions }: RowProps) => {
  const { id, seller, subject, created, active } = newsletter;
  return (
    <tr className={clsx(selected && base.selected)} aria-busy={busy}>
      <td className={base.cellCheck}>
        <input
          type="checkbox"
          aria-label={`Select newsletter ${id}`}
          title="Shift + click selects everything in between"
          checked={selected}
          disabled={busy}
          onChange={event => actions.onSelect(id, event.target.checked, (event.nativeEvent as MouseEvent).shiftKey)}
        />
      </td>
      <td className={base.cellId}>
        <span className={styles.cellIdKeep}>
          {kept !== null && (
            <button
              type="button"
              className={styles.keep}
              aria-label={kept ? `Newsletter ${id} is kept` : `Keep newsletter ${id}`}
              title={kept ? 'Kept, not auto-selected' : 'Put this ID into a range to keep'}
              disabled={kept}
              onClick={() => actions.onKeep(id)}
            >
              <Icon icon={kept ? 'mdi:bookmark' : 'mdi:bookmark-plus-outline'} width="15" height="15" />
            </button>
          )}
          <a href={newsletterUrl(id)}>{id}</a>
        </span>
      </td>
      <td className={styles.cellSeller}>
        {seller && (
          <button
            type="button"
            className={base.person}
            title={`Show only ${seller}`}
            onClick={() => actions.onSeller(seller)}
          >
            {seller}
          </button>
        )}
      </td>
      <td className={base.cellDate} title={created}>
        {formatDateTime(created, today)}
      </td>
      <td className={base.cellSubject}>
        <a className={clsx(base.title, !subject && styles.noSubject)} href={newsletterUrl(id)}>
          {subject || 'No subject'}
        </a>
      </td>
      {showsStatus && (
        <td>
          <span className={clsx(shared.status, active && shared.statusYes)}>{active ? 'Active' : 'Inactive'}</span>
        </td>
      )}
      <td className={base.cellActions}>
        <div>
          <button
            type="button"
            className={clsx(base.textButton, base.rowAction)}
            disabled={busy}
            onClick={() => actions.onMove(newsletter)}
          >
            Move to {active ? 'inactive' : 'active'}
          </button>
        </div>
      </td>
    </tr>
  );
});
Row.displayName = 'Row';
