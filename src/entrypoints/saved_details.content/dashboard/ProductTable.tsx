import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { CopyButton } from '../CopyButton';
import { describeFailure } from '../engine/fetchJson';
import { countryActivity, masterName, masterStatus, type MasterState, type MasterStatus } from '../model';
import type { PageMaster } from '../pageData';
import styles from './dashboard.module.scss';

type Filter = 'all' | 'problems' | 'inactive' | 'failed';

const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  problems: 'With problems',
  inactive: 'Inactive',
  failed: 'Failed',
};

const STATUS_LABEL: Record<MasterStatus, string> = {
  idle: 'not fetched',
  loading: 'loading',
  ok: 'ok',
  failed: 'failed',
  incomplete: 'incomplete',
};

const STATUS_ICON: Record<MasterStatus, string> = {
  idle: 'mdi:circle-outline',
  loading: 'mdi:loading',
  ok: 'mdi:check',
  failed: 'mdi:close-circle-outline',
  incomplete: 'mdi:circle-half-full',
};

type RowModel = {
  master: MasterState;
  page?: PageMaster;
  name: string;
  status: MasterStatus;
  inactiveCountries: string[];
  everywhereInactive: boolean;
  okCount: number;
};

const toRowModel = (master: MasterState, page: PageMaster | undefined): RowModel => {
  const activity = countryActivity(master);
  const inactiveCountries = [...activity].filter(([, active]) => !active).map(([country]) => country);
  return {
    master,
    page,
    name: masterName(master),
    status: masterStatus(master),
    inactiveCountries,
    everywhereInactive: activity.size > 0 && inactiveCountries.length === activity.size,
    okCount: master.slaves.filter(slave => slave.status === 'ok').length,
  };
};

const matchesFilter = (row: RowModel, filter: Filter): boolean => {
  switch (filter) {
    case 'all':
      return true;
    case 'failed':
      return row.status === 'failed';
    case 'inactive':
      return row.inactiveCountries.length > 0;
    case 'problems':
      return row.status === 'failed' || row.status === 'incomplete' || row.inactiveCountries.length > 0;
  }
};

const Thumb = ({ page }: { page?: PageMaster }) => (
  <div className={styles.thumb} title={page?.colorImage ? 'Hover: arrangement picture' : undefined}>
    {page?.packshot ? (
      <img src={page.packshot} alt="" loading="lazy" />
    ) : (
      <Icon icon="mdi:image-off-outline" width="18" height="18" />
    )}
    {page?.colorImage && <img src={page.colorImage} alt="" loading="lazy" className={styles.thumbAlt} />}
  </div>
);

const SellerDetails = ({ master }: { master: MasterState }) => {
  if (master.metaFailure) {
    return (
      <div className={styles.skippedNote}>
        {master.metaFailure.kind} request failed: {describeFailure(master.metaFailure)}
      </div>
    );
  }
  if (!master.meta) return <div className={styles.skippedNote}>Not fetched yet.</div>;

  return (
    <>
      <table className={styles.sellerTable}>
        <thead>
          <tr>
            <th>Country</th>
            <th>Seller</th>
            <th>Slave ID</th>
            <th>Price</th>
            <th>Old price</th>
            <th>Aliases</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {master.slaves.map(slave => (
            <tr key={slave.id} className={clsx(slave.ownMaster === false && styles.sellerOther)}>
              <td>
                <b>{slave.country}</b>
              </td>
              <td>
                {slave.seller}
                {slave.ownMaster === false && <span className={styles.muted}> · other master</span>}
              </td>
              <td className={styles.mono}>
                <span className={styles.cellActions}>
                  {slave.id}
                  <CopyButton textToCopy={slave.id} label="" title="Copy slave ID" className={styles.copyInline} />
                </span>
              </td>
              <td className={styles.mono}>{slave.price ?? '—'}</td>
              <td className={styles.mono}>{slave.oldPrice ?? '—'}</td>
              <td>{slave.aliasCount ?? '—'}</td>
              <td>
                {slave.status === 'ok' &&
                  (slave.inactive ? (
                    <span className={clsx(styles.chip, styles['chip-inactive'])}>inactive</span>
                  ) : (
                    <span className={clsx(styles.chip, styles['chip-ok'])}>active</span>
                  ))}
                {slave.status === 'failed' && (
                  <span className={clsx(styles.chip, styles['chip-failed'])}>
                    {slave.failure ? describeFailure(slave.failure) : 'failed'}
                  </span>
                )}
                {slave.status === 'loading' && (
                  <span className={clsx(styles.chip, styles['chip-loading'])}>
                    {slave.retry ? `retry ${slave.retry.attempt}/${slave.retry.maxRetries}` : 'loading'}
                  </span>
                )}
                {slave.status === 'pending' && <span className={styles.chip}>not fetched</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {master.meta.skipped.length > 0 && (
        <div className={styles.skippedNote}>
          Skipped (other sellers, never fetched):{' '}
          {master.meta.skipped.map(slave => `${slave.username || '?'} (${slave.id})`).join(', ')}
        </div>
      )}
    </>
  );
};

type ProductTableProps = {
  masters: MasterState[];
  pageById: Map<string, PageMaster>;
  running: boolean;
  onRetry: (masterId: string) => void;
  /** Set from the side panels: show and expand this master. */
  focus: { id: string; nonce: number } | null;
};

const ProductTable = ({ masters, pageById, running, onRetry, focus }: ProductTableProps) => {
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());

  const rows = useMemo(() => masters.map(master => toRowModel(master, pageById.get(master.id))), [masters, pageById]);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(FILTER_LABEL) as Filter[]).map(key => [key, rows.filter(row => matchesFilter(row, key)).length]),
      ) as Record<Filter, number>,
    [rows],
  );

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter(
      row =>
        matchesFilter(row, filter) &&
        (!query || row.name.toLowerCase().includes(query) || row.master.id.includes(query)),
    );
  }, [rows, filter, search]);

  useEffect(() => {
    if (!focus) return;
    setFilter('all');
    setSearch('');
    setExpanded(previous => new Set(previous).add(focus.id));
    requestAnimationFrame(() => rowRefs.current.get(focus.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }, [focus]);

  const toggle = (id: string) =>
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allExpanded = visible.length > 0 && visible.every(row => expanded.has(row.master.id));

  return (
    <div className={clsx(styles.card, styles.cardGrow)}>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Icon icon="mdi:magnify" width="14" height="14" />
          <input
            type="search"
            placeholder="Search name or ID"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>

        <div className={styles.tabs}>
          {(Object.keys(FILTER_LABEL) as Filter[]).map(key => (
            <button
              key={key}
              type="button"
              className={clsx(styles.tab, filter === key && styles.tabActive)}
              onClick={() => setFilter(key)}
            >
              {FILTER_LABEL[key]}
              <span className={styles.count}>{counts[key]}</span>
            </button>
          ))}
        </div>

        <div className={styles.toolbarRight}>
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => setExpanded(allExpanded ? new Set() : new Set(visible.map(row => row.master.id)))}
          >
            <Icon
              icon={allExpanded ? 'mdi:unfold-less-horizontal' : 'mdi:unfold-more-horizontal'}
              width="12"
              height="12"
            />
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      </div>

      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>#</th>
              <th>Picture</th>
              <th>Name</th>
              <th>Master ID</th>
              <th>Sellers</th>
              <th>Status</th>
              <th>Inactive</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={8} className={styles.empty}>
                  No products match.
                </td>
              </tr>
            )}
            {visible.map(row => {
              const { master, page, status } = row;
              const isOpen = expanded.has(master.id);
              const skipped = master.meta?.skipped.length ?? 0;
              return (
                <Fragment key={master.id}>
                  <tr
                    ref={element => {
                      if (element) rowRefs.current.set(master.id, element);
                      else rowRefs.current.delete(master.id);
                    }}
                    className={clsx(styles.row, isOpen && styles.rowExpanded)}
                    onClick={() => toggle(master.id)}
                  >
                    <td className={styles.num}>{master.index + 1}</td>
                    <td>
                      <Thumb page={page} />
                    </td>
                    <td>
                      <div className={styles.nameCell}>
                        <strong>{row.name || <span className={styles.muted}>—</span>}</strong>
                        {row.name && (
                          <span>
                            <CopyButton
                              textToCopy={row.name}
                              label="Copy name"
                              title="Copy name"
                              className={styles.copyInline}
                            />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={styles.mono}>
                      <span className={styles.cellActions}>
                        {master.id}
                        <CopyButton textToCopy={master.id} title="Copy master ID" className={styles.copyInline} />
                      </span>
                    </td>
                    <td>
                      {master.meta ? (
                        <span title={skipped ? `${skipped} slaves of other sellers skipped` : undefined}>
                          <b>{row.okCount}</b>/{master.slaves.length}
                          {skipped > 0 && <span className={styles.muted}> +{skipped} skipped</span>}
                        </span>
                      ) : (
                        <span className={styles.muted}>—</span>
                      )}
                    </td>
                    <td>
                      <span className={clsx(styles.chip, styles[`chip-${status}`])}>
                        <Icon
                          icon={STATUS_ICON[status]}
                          width="12"
                          height="12"
                          className={clsx(status === 'loading' && styles.spin)}
                        />
                        {STATUS_LABEL[status]}
                      </span>
                    </td>
                    <td>
                      {row.everywhereInactive ? (
                        <span className={clsx(styles.chip, styles['chip-inactive'])}>everywhere</span>
                      ) : (
                        <div className={styles.chips}>
                          {row.inactiveCountries.map(country => (
                            <span key={country} className={styles.countryChip}>
                              {country}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td onClick={event => event.stopPropagation()}>
                      <span className={styles.cellActions}>
                        {(status === 'failed' || status === 'incomplete') && (
                          <button
                            type="button"
                            className={styles.iconButton}
                            title="Retry this product"
                            disabled={running}
                            onClick={() => onRetry(master.id)}
                          >
                            <Icon icon="mdi:reload" width="14" height="14" />
                          </button>
                        )}
                        {page?.saHref && (
                          <a
                            className={styles.iconButton}
                            href={page.saHref}
                            target="_blank"
                            rel="noreferrer"
                            title="Open SA in a new tab"
                          >
                            <Icon icon="mdi:open-in-new" width="14" height="14" />
                          </a>
                        )}
                        <button
                          type="button"
                          className={styles.iconButton}
                          title={isOpen ? 'Hide sellers' : 'Show sellers'}
                          onClick={() => toggle(master.id)}
                        >
                          <Icon icon={isOpen ? 'mdi:chevron-up' : 'mdi:chevron-down'} width="14" height="14" />
                        </button>
                      </span>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={8} className={styles.detailCell}>
                        <SellerDetails master={master} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ProductTable;
