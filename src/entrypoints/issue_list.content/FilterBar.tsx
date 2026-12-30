import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import {
  FILTER_DEFS,
  countActive,
  getValues,
  isoDaysAgo,
  setFilter,
  type FilterDef,
  type FilterGroup,
  type FilterKey,
  type Filters,
} from './filters';
import type { CoreOptions } from './hooks';
import type { BoardColumn } from './model';
import type { Option } from './options';
import { Picker } from './Picker';
import styles from './list.module.scss';

const SEARCH_DELAY_MS = 450;
const STATUSES = [
  { label: 'Open', values: ['open'] },
  { label: 'Closed', values: ['close'] },
  { label: 'All', values: ['open', 'close'] },
];
const PERIODS = [
  { label: 'Last week', days: 7 },
  { label: 'Last month', days: 30 },
  { label: 'Last year', days: 365 },
];
const GROUP_TITLES: Partial<Record<FilterGroup, string>> = { more: 'People, dates and source', order: 'Order' };

type FilterBarProps = {
  filters: Filters;
  username: string;
  core: CoreOptions;
  columns: BoardColumn[] | null;
  lazyOptions: Partial<Record<FilterKey, Option[]>>;
  onLoadOptions: (key: FilterKey) => void;
  onChange: (filters: Filters) => void;
};

export const FilterBar = ({
  filters,
  username,
  core,
  columns,
  lazyOptions,
  onLoadOptions,
  onChange,
}: FilterBarProps) => {
  const [expanded, setExpanded] = useState(false);
  const search = getValues(filters, 'by_comment')[0] ?? '';
  const [searchText, setSearchText] = useState(search);
  const searchRef = useRef<HTMLInputElement>(null);

  // filters changed elsewhere: a saved filter, "Clear all" or a removed chip
  useEffect(() => setSearchText(search), [search]);

  const applySearch = (value: string) => {
    if (value.trim() !== search) onChange(setFilter(filters, 'by_comment', [value.trim()]));
  };
  useEffect(() => {
    if (searchText.trim() === search) return;
    const timer = setTimeout(() => applySearch(searchText), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const isTyping = target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName);
      if (event.key !== '/' || isTyping || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const optionsOf = (key: FilterKey): readonly Option[] | undefined => {
    switch (key) {
      case 'status':
        return [
          { value: 'open', label: 'Open' },
          { value: 'close', label: 'Closed' },
        ];
      case 'issue_board':
        return core.boards;
      case 'issue_board_column':
        return columns?.map(({ id, name }) => ({ value: id, label: name }));
      case 'issue_type':
      case 'issue_type_exclude':
        return core.tags;
      case 'issue_priority':
        return core.priorities;
      case 'solving_resp_username':
      case 'resp_username':
      case 'added_person':
        return core.users;
      default:
        return lazyOptions[key];
    }
  };
  const labelOf = (key: FilterKey, value: string) =>
    optionsOf(key)?.find(option => option.value === value)?.label ?? value;

  const set = (key: FilterKey, values: readonly string[]) => onChange(setFilter(filters, key, values));

  const renderPicker = ({ key, label, multi }: FilterDef, field = false) => (
    <Picker
      key={key}
      label={label}
      field={field}
      multi={multi}
      options={optionsOf(key as FilterKey)}
      value={getValues(filters, key as FilterKey)}
      disabled={key === 'issue_board_column' && getValues(filters, 'issue_board').length === 0}
      onOpen={() => onLoadOptions(key as FilterKey)}
      onChange={values => set(key as FilterKey, values)}
    />
  );

  const renderField = (def: FilterDef) => {
    const key = def.key as FilterKey;
    const value = getValues(filters, key)[0] ?? '';
    if (!def.input) return renderPicker(def, true);
    if (def.input === 'flag') {
      return (
        <label key={key} className={styles.checkbox}>
          <input
            type="checkbox"
            checked={value === '1'}
            onChange={event => set(key, [event.target.checked ? '1' : ''])}
          />
          {def.label}
        </label>
      );
    }
    return (
      <label key={key} className={styles.inputField}>
        <span className={styles.fieldLabel}>{def.label}</span>
        <input
          type={def.input}
          min={def.input === 'number' ? 0 : undefined}
          value={value}
          onChange={event => set(key, [event.target.value])}
        />
      </label>
    );
  };

  const statuses = getValues(filters, 'status');
  const solvers = getValues(filters, 'solving_resp_username');
  const mineOnly = solvers.length === 1 && solvers[0] === username;
  const extraCount = countActive(filters, ['more', 'order']);

  // the main row shows its own values, a chip is needed only for what it cuts off ("+2")
  const chips = FILTER_DEFS.flatMap(({ key, label, group, ...rest }) => {
    const values = getValues(filters, key);
    if (key === 'status' || (group === 'main' && values.length < 2)) return [];
    return values.map(value => ({
      key,
      value,
      text: 'input' in rest && rest.input === 'flag' ? label : `${label}: ${labelOf(key, value)}`,
    }));
  });

  return (
    <section className={styles.filters} aria-label="Filters">
      <div className={styles.filterRow}>
        <div className={styles.segments} role="group" aria-label="Whose issues">
          <button type="button" aria-pressed={!mineOnly} onClick={() => mineOnly && set('solving_resp_username', [])}>
            Everyone
          </button>
          <button type="button" aria-pressed={mineOnly} onClick={() => set('solving_resp_username', [username])}>
            My issues
          </button>
        </div>
        <div className={styles.segments} role="group" aria-label="Status">
          {STATUSES.map(({ label, values }) => {
            const pressed =
              statuses.length === 0 ? values.length === 2 : [...statuses].sort().join() === [...values].sort().join();
            return (
              <button key={label} type="button" aria-pressed={pressed} onClick={() => set('status', values)}>
                {label}
              </button>
            );
          })}
        </div>
        <input
          ref={searchRef}
          type="search"
          className={styles.search}
          placeholder="Search issues, comments or a number…  ( / )"
          aria-label="Search issues"
          autoComplete="off"
          value={searchText}
          onChange={event => setSearchText(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') applySearch(searchText);
            if (event.key === 'Escape') {
              setSearchText('');
              applySearch('');
            }
          }}
        />
        {FILTER_DEFS.filter(def => def.group === 'main' && !('input' in def) && def.key !== 'status').map(def =>
          renderPicker(def),
        )}
        <button
          type="button"
          className={clsx(styles.button, extraCount > 0 && styles.buttonSet)}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Icon icon="mdi:tune-variant" width="14" height="14" />
          {expanded ? 'Fewer filters' : 'More filters'}
          {extraCount > 0 && <span className={styles.badge}>{extraCount}</span>}
        </button>
        {countActive(filters, ['main', 'more', 'order']) > (statuses.length > 0 ? 1 : 0) && (
          <button type="button" className={styles.textButton} onClick={() => onChange({ status: ['open'] })}>
            Clear all
          </button>
        )}
      </div>

      {expanded &&
        (['more', 'order'] as const).map(group => (
          <fieldset key={group} className={styles.moreFilters}>
            <legend>{GROUP_TITLES[group]}</legend>
            {FILTER_DEFS.filter(def => def.group === group).map(def => renderField(def))}
            {group === 'more' && (
              <div className={styles.periods}>
                {PERIODS.map(({ label, days }) => (
                  <button
                    key={label}
                    type="button"
                    className={styles.textButton}
                    onClick={() =>
                      onChange(
                        setFilter(setFilter(filters, 'date_from', [isoDaysAgo(days)]), 'date_to', [isoDaysAgo(0)]),
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
        ))}

      {chips.length > 0 && (
        <div className={styles.activeFilters}>
          {chips.map(({ key, value, text }) => (
            <button
              key={`${key}.${value}`}
              type="button"
              className={styles.filterChip}
              title={`Remove ${text}`}
              onClick={() =>
                set(
                  key,
                  getValues(filters, key).filter(item => item !== value),
                )
              }
            >
              {text}
              <Icon icon="mdi:close" width="12" height="12" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
