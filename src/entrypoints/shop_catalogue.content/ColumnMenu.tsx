import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { fetchPresets } from './api';
import { getPresetColumns, getPresetLanguages, type Column } from './columns';
import type { Language, Preset } from './model';
import styles from './catalogue.module.scss';

type ColumnMenuProps = {
  columns: readonly Column[];
  hidden: readonly string[];
  languages: readonly string[];
  /** Of the shop. */
  allLanguages: Language[];
  onChange: (hidden: string[]) => void;
  onLanguages: (languages: string[]) => void;
};

export const ColumnMenu = ({ columns, hidden, languages, allLanguages, onChange, onLanguages }: ColumnMenuProps) => {
  const [open, setOpen] = useState(false);
  const [presets, setPresets] = useState<Preset[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const shown = columns.filter(({ key }) => !hidden.includes(key));

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  // rarely used, so only when the menu is opened
  useEffect(() => {
    if (!open || presets) return;
    fetchPresets().then(
      loaded => {
        setPresets(loaded);
        setError(null);
      },
      reason => setError(errorText(reason)),
    );
  }, [open, presets]);

  const show = (keys: readonly string[]) =>
    onChange(columns.filter(({ key }) => !keys.includes(key)).map(({ key }) => key));
  const isShown = (keys: readonly string[]) =>
    keys.length === shown.length && shown.every(({ key }) => keys.includes(key));

  return (
    <div
      className={base.picker}
      ref={rootRef}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={clsx(base.pickerButton, shown.length < columns.length && base.pickerSet)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={base.pickerName}>Columns</span>
        {shown.length < columns.length && (
          <span className={base.pickerValue}>
            {shown.length} of {columns.length}
          </span>
        )}
        <Icon icon="mdi:chevron-down" width="15" height="15" />
      </button>
      {open && (
        <div className={clsx(base.popover, styles.columnMenu)} role="group" aria-label="Columns">
          <div className={styles.columnList}>
            {columns.map(({ key, title }) => (
              <label key={key} className={base.checkbox}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(key)}
                  onChange={({ target: { checked } }) =>
                    onChange(checked ? hidden.filter(item => item !== key) : [...hidden, key])
                  }
                />
                {title}
              </label>
            ))}
          </div>
          <button
            type="button"
            className={base.textButton}
            disabled={shown.length === columns.length}
            onClick={() => show(columns.map(({ key }) => key))}
          >
            Show all
          </button>
          {(presets?.length ?? 0) > 0 && (
            <div className={styles.presets}>
              <span className={base.fieldLabel}>From Shop Catalogue Settings</span>
              {presets?.map(preset => {
                const keys = getPresetColumns(preset, columns);
                const codes = getPresetLanguages(preset, allLanguages);
                const hasLanguages = codes.length === 0 || codes.join() === languages.join();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={base.textButton}
                    aria-pressed={isShown(keys) && hasLanguages}
                    onClick={() => {
                      show(keys);
                      if (!hasLanguages) onLanguages(codes);
                    }}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          )}
          {error && <p className={base.popoverNote}>The presets could not be loaded. {error}</p>}
        </div>
      )}
    </div>
  );
};
