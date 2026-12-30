import type { RefObject } from 'react';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { ColumnMenu } from './ColumnMenu';
import type { Column } from './columns';
import { STATUSES, type Query } from './filters';
import { getLanguageName } from './languages';
import { CHECK_LABELS, type Check, type Options } from './model';
import styles from './catalogue.module.scss';

type FilterBarProps = {
  query: Query;
  languages: readonly string[];
  /** Of the shop, null while they load. */
  options: Options | null;
  shops: Options['shops'] | undefined;
  columns: readonly Column[];
  hidden: readonly string[];
  /** How many of the found categories have what the check looks for. */
  counts: ReadonlyMap<Check, number>;
  check: Check | null;
  searchRef: RefObject<HTMLInputElement | null>;
  onChange: (change: Partial<Query>) => void;
  onShop: (shopId: number) => void;
  onLanguages: (languages: string[]) => void;
  /** Of a column preset: for this visit, the saved choice stays. */
  onPresetLanguages: (languages: string[]) => void;
  onHidden: (hidden: string[]) => void;
  onCheck: (check: Check | null) => void;
};

export const FilterBar = ({
  query,
  languages,
  options,
  shops,
  columns,
  hidden,
  counts,
  check,
  searchRef,
  onChange,
  onShop,
  onLanguages,
  onPresetLanguages,
  onHidden,
  onCheck,
}: FilterBarProps) => (
  <section className={styles.filters} aria-label="Filters">
    <div className={base.filterRow}>
      <Picker
        label="Shop"
        required
        options={shops?.map(({ id, name }) => ({ value: String(id), label: name }))}
        value={[String(query.shopId)]}
        onChange={([shop]) => shop && Number(shop) !== query.shopId && onShop(Number(shop))}
      />
      <Picker
        label="Languages"
        multi
        required
        disabled={!options}
        options={options?.languages.map(({ code }) => ({ value: code, label: getLanguageName(code) }))}
        value={languages}
        // the texts need at least one
        onChange={next => next.length > 0 && onLanguages(next)}
      />
      <div className={base.segments} role="group" aria-label="Status">
        {STATUSES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={query.status === value}
            onClick={() => onChange({ status: value })}
          >
            {label}
          </button>
        ))}
      </div>
      <input
        ref={searchRef}
        type="search"
        className={base.search}
        placeholder="Search ID and texts in the shown languages"
        aria-label="Search in the table"
        title="Ctrl + F"
        value={query.text}
        onChange={event => onChange({ text: event.target.value })}
      />
      <label className={base.checkbox}>
        <input
          type="checkbox"
          checked={query.onlyMainIcon}
          onChange={event => onChange({ onlyMainIcon: event.target.checked })}
        />
        Only main icon
      </label>
      <ColumnMenu
        columns={columns}
        hidden={hidden}
        languages={languages}
        allLanguages={options?.languages ?? []}
        onChange={onHidden}
        onLanguages={onPresetLanguages}
      />
    </div>
    <div className={styles.chips} role="group" aria-label="Show only">
      {(Object.keys(CHECK_LABELS) as Check[])
        .filter(key => key === check || counts.has(key))
        .map(key => (
          <button
            key={key}
            type="button"
            aria-pressed={key === check}
            onClick={() => onCheck(key === check ? null : key)}
          >
            {CHECK_LABELS[key]} <strong>{(counts.get(key) ?? 0).toLocaleString('en-GB')}</strong>
          </button>
        ))}
    </div>
  </section>
);
