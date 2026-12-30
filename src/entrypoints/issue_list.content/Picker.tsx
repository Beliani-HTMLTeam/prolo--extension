import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import type { Option } from './options';
import styles from './list.module.scss';

const MAX_VISIBLE = 80;

type PickerProps = {
  label: string;
  options: readonly Option[] | undefined;
  value: readonly string[];
  onChange: (value: string[]) => void;
  multi?: boolean;
  /** Shown when nothing is picked. */
  placeholder?: string;
  /** Label above the button instead of inside it. */
  field?: boolean;
  required?: boolean;
  /** Opens above the button (bar at the bottom of the screen). */
  up?: boolean;
  disabled?: boolean;
  onOpen?: () => void;
};

/** Select with a search box, for one or several values. */
export const Picker = ({
  label,
  options,
  value,
  onChange,
  multi = false,
  placeholder = 'Any',
  field = false,
  required = false,
  up = false,
  disabled = false,
  onOpen,
}: PickerProps) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  // picked values go first, but the list must not jump while the user picks
  const [pinned, setPinned] = useState<readonly string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();

  const found = useMemo(() => {
    if (!open || !options) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = options.filter(option => words.every(word => option.label.toLowerCase().includes(word)));
    return [
      ...matches.filter(option => pinned.includes(option.value)),
      ...matches.filter(option => !pinned.includes(option.value)),
    ];
  }, [open, options, query, pinned]);
  const visible = found.slice(0, MAX_VISIBLE);

  const labelOf = (item: string) => options?.find(option => option.value === item)?.label ?? item;

  const close = (refocus = true) => {
    setOpen(false);
    setQuery('');
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  };

  const show = () => {
    onOpen?.();
    setPinned(value);
    setActive(0);
    setOpen(true);
  };

  const pick = (item: string) => {
    if (multi) {
      onChange(value.includes(item) ? value.filter(other => other !== item) : [...value, item]);
      return;
    }
    onChange(value.includes(item) && !required ? [] : [item]);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      // a dialog around the picker stays open
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(current => Math.min(Math.max(current + step, 0), Math.max(visible.length - 1, 0)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (visible[active]) pick(visible[active].value);
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  const summary = value.length === 0 ? placeholder : labelOf(value[0]);

  return (
    <div className={clsx(styles.picker, field && styles.pickerField)} ref={rootRef}>
      {field && (
        <span className={styles.fieldLabel} id={`${id}-label`}>
          {label}
          {required && <span aria-hidden="true"> *</span>}
        </span>
      )}
      <button
        ref={buttonRef}
        type="button"
        className={clsx(styles.pickerButton, value.length > 0 && styles.pickerSet)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={[label, value.map(labelOf).join(', ') || placeholder].filter(Boolean).join(': ')}
        title={value.length > 0 ? value.map(labelOf).join(', ') : undefined}
        onClick={() => (open ? close() : show())}
      >
        {!field && <span className={styles.pickerName}>{label}</span>}
        {(field || value.length > 0) && <span className={styles.pickerValue}>{summary}</span>}
        {value.length > 1 && <span className={styles.pickerMore}>+{value.length - 1}</span>}
        <Icon icon="mdi:chevron-down" width="15" height="15" />
      </button>

      {open && (
        <div className={clsx(styles.popover, up && styles.popoverUp)} onKeyDown={onKeyDown}>
          <input
            type="search"
            autoFocus
            autoComplete="off"
            placeholder="Type to search…"
            role="combobox"
            aria-label={`${label}: search`}
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={visible[active] ? `${id}-${active}` : undefined}
            value={query}
            onChange={event => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
          <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label={label} aria-multiselectable={multi}>
            {visible.map((option, index) => {
              const selected = value.includes(option.value);
              return (
                <li
                  key={option.value}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={selected}
                  className={clsx(index === active && styles.optionActive)}
                  onPointerMove={() => index !== active && setActive(index)}
                  onClick={() => pick(option.value)}
                >
                  <Icon icon="mdi:check" width="14" height="14" className={clsx(!selected && styles.invisible)} />
                  {option.color && <span className={styles.swatch} style={{ background: option.color }} />}
                  <span>{option.label}</span>
                </li>
              );
            })}
          </ul>
          {!options && <p className={styles.popoverNote}>Loading…</p>}
          {options && found.length === 0 && <p className={styles.popoverNote}>Nothing found</p>}
          {found.length > visible.length && (
            <p className={styles.popoverNote}>{found.length - visible.length} more, type to narrow down</p>
          )}
          {value.length > 0 && !required && (
            <button type="button" className={styles.textButton} onClick={() => onChange([])}>
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
};
