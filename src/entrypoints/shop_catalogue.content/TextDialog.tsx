import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { fetchTexts, saveText } from './api';
import { getLanguageName } from './languages';
import { FIELD_LABELS, getTextSource, limitOf, toOneLine, type Category, type Limits, type TextField } from './model';
import styles from './catalogue.module.scss';

type Values = Partial<Record<string, string>>;

type TextDialogProps = {
  shopId: number;
  category: Category;
  name: string;
  field: TextField;
  languages: readonly string[];
  /** Language that was clicked. */
  language: string;
  /** Texts of the table; a language that is not loaded is missing. */
  values: Values;
  limits: Limits;
  hasNext: boolean;
  /** The text of the server, after a save or because a colleague changed it. */
  onStored: (language: string, value: string, urls: Record<number, string>) => void;
  onNext: () => void;
  onClose: () => void;
};

const ROWS: Partial<Record<TextField, number>> = { name: 1, alias: 1, title: 2, allProductsText: 2 };

/** One text of a category, in all shown languages. */
export const TextDialog = ({
  shopId,
  category,
  name,
  field,
  languages,
  language: clicked,
  values,
  limits,
  hasNext,
  onStored,
  onNext,
  onClose,
}: TextDialogProps) => {
  const { id } = category;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const clickedRef = useRef<HTMLTextAreaElement>(null);
  /** Texts of the server, as far as this dialog knows. */
  const [stored, setStored] = useState<Values>(values);
  const [drafts, setDrafts] = useState<Values>(values);
  const [conflicts, setConflicts] = useState<Values>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = getTextSource(category, field);
  const limit = limitOf(field, limits);
  const changed = languages.filter(language => drafts[language] !== undefined && drafts[language] !== stored[language]);

  useEffect(() => {
    dialogRef.current?.showModal();
    // showModal focuses the first control, which is "Close"
    clickedRef.current?.focus();
  }, []);

  const latest = useRef({ stored, drafts, onStored });
  latest.current = { stored, drafts, onStored };
  const savedLanguages = useRef(new Set<string>());

  // the table may be hours old: a colleague's text must not be overwritten unseen
  useEffect(() => {
    const request = new AbortController();
    const check = async () => {
      const texts = await fetchTexts(shopId, languages, { fields: [field], signal: request.signal });
      if (request.signal.aborted) return;
      for (const language of languages) {
        const value = texts[language]?.[id]?.[field] ?? '';
        const before = latest.current.stored[language];
        if (value === before || savedLanguages.current.has(language)) continue;
        const draft = latest.current.drafts[language];
        if (draft === before) setDrafts(current => ({ ...current, [language]: value }));
        else if (draft !== value) setConflicts(current => ({ ...current, [language]: value }));
        setStored(current => ({ ...current, [language]: value }));
        if (before !== undefined) latest.current.onStored(language, value, {});
      }
    };
    check().catch(() => {
      // the texts of the table stay: a save tells whether the server can be reached
    });
    return () => request.abort();
  }, [shopId, id, field, languages]);

  /** Whether everything is on the server. */
  const save = async (): Promise<boolean> => {
    if (saving) return false;
    if (changed.length === 0) return true;
    setSaving(true);
    setError(null);
    try {
      for (const language of changed) {
        const value = toOneLine(drafts[language] ?? '');
        savedLanguages.current.add(language);
        let result: Awaited<ReturnType<typeof saveText>>;
        try {
          result = await saveText(shopId, id, language, field, value);
        } catch (reason) {
          savedLanguages.current.delete(language);
          throw new Error(`${getLanguageName(language)} was not saved. ${errorText(reason)}`, { cause: reason });
        }
        setStored(current => ({ ...current, [language]: result.value }));
        setDrafts(current => ({ ...current, [language]: result.value }));
        setConflicts(current => ({ ...current, [language]: undefined }));
        onStored(language, result.value, result.urls);
        if (result.value !== value) {
          toast.info(`${getLanguageName(language)}: Prologistics stored “${result.value}”`);
        }
      }
      toast.success(`${name}: ${FIELD_LABELS[field]} saved (${changed.map(getLanguageName).join(', ')})`);
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save()) onClose();
  };
  const saveAndNext = async () => {
    if (await save()) onNext();
  };

  const close = () => {
    if (saving) return;
    if (changed.length > 0 && !window.confirm('Close without saving the changed text?')) return;
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.repeat || source !== null) return;
    if ((event.ctrlKey || event.metaKey) && hasNext) void saveAndNext();
    else void submit(event);
  };

  return (
    <dialog
      ref={dialogRef}
      className={clsx(base.dialog, styles.textDialog)}
      aria-label={FIELD_LABELS[field]}
      onCancel={event => {
        event.preventDefault();
        close();
      }}
    >
      <form onSubmit={event => void submit(event)}>
        <header>
          <h2>
            {FIELD_LABELS[field]}{' '}
            <span className={base.muted}>
              {name} · #{id}
            </span>
          </h2>
          <button type="button" className={base.iconButton} aria-label="Close" disabled={saving} onClick={close}>
            <Icon icon="mdi:close" width="18" height="18" />
          </button>
        </header>
        <div className={base.dialogBody}>
          {source !== null && (
            <p className={base.notice}>
              This text comes from category{' '}
              <a href={`/shop_cat.php?id=0&cat_id=${source}&shop_id=${shopId}`}>#{source}</a> and can only be changed
              there.
            </p>
          )}
          {languages.map(language => {
            const draft = drafts[language];
            const conflict = conflicts[language];
            const over = limit !== null && draft !== undefined ? draft.length - limit : 0;
            return (
              <div key={language}>
                <label className={base.inputField}>
                  <span className={base.fieldLabel}>
                    {getLanguageName(language)}
                    {changed.includes(language) && <span className={styles.unsaved}> · not saved</span>}
                  </span>
                  <textarea
                    rows={ROWS[field] ?? 4}
                    ref={language === clicked ? clickedRef : undefined}
                    placeholder={draft === undefined ? 'Loading…' : undefined}
                    disabled={draft === undefined || source !== null || saving}
                    value={draft ?? ''}
                    onFocus={event => {
                      const { length } = event.target.value;
                      event.target.setSelectionRange(length, length);
                    }}
                    onChange={({ target: { value } }) => setDrafts(current => ({ ...current, [language]: value }))}
                    onKeyDown={onKeyDown}
                  />
                </label>
                <span className={clsx(base.counter, over > 0 && styles.over)}>
                  {draft?.length ?? 0}
                  {limit !== null && ` / ${limit}`}
                  {over > 0 && `, ${over} too many`}
                </span>
                {conflict !== undefined && (
                  <p className={base.notice} role="alert">
                    Changed by somebody else since this page was loaded, to “{conflict || 'an empty text'}”. Saving
                    replaces it.{' '}
                    <button
                      type="button"
                      className={base.textButton}
                      onClick={() => {
                        setDrafts(current => ({ ...current, [language]: conflict }));
                        setConflicts(current => ({ ...current, [language]: undefined }));
                      }}
                    >
                      Take that text
                    </button>
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <footer>
          <p role={error ? 'alert' : undefined} className={error ? base.errorText : base.muted}>
            {error ?? (hasNext ? 'Enter saves, Ctrl + Enter saves and opens the next category' : 'Enter saves')}
          </p>
          <button type="button" className={base.button} disabled={saving} onClick={close}>
            Cancel
          </button>
          {hasNext && (
            <button type="button" className={base.button} disabled={saving} onClick={() => void saveAndNext()}>
              {changed.length > 0 ? 'Save and next' : 'Next'}
            </button>
          )}
          <button type="submit" className={base.primaryButton} disabled={saving || changed.length === 0}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </footer>
      </form>
    </dialog>
  );
};
