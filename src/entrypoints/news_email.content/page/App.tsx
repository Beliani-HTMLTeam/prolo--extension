import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { fetchNewsletter, newsletterUrl, saveNewsletter } from './api';
import { BodyPanel } from './BodyPanel';
import { DeliveryCard, DetailsCard, DocumentsCard, ReminderCard } from './cards';
import { FamilyStrip } from './FamilyStrip';
import {
  cleanDraft,
  errorText,
  FIELD_LABELS,
  getChangedKeys,
  getConflicts,
  getFieldProblems,
  type Draft,
  type FieldKey,
  type Fields,
  type Newsletter,
} from './model';
import { Records } from './Records';
import { SendTestCard } from './SendTestCard';
import styles from './page.module.scss';

const names = (keys: readonly FieldKey[]) => keys.map(key => FIELD_LABELS[key]).join(', ');

type AppProps = { initial: Newsletter; onClassic: () => void };

const App = ({ initial, onClassic }: AppProps) => {
  const [newsletter, setNewsletter] = useState(initial);
  const [draft, setDraft] = useState<Draft>({});
  const [conflict, setConflict] = useState<{ newsletter: Newsletter; keys: FieldKey[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  /** Something is being sent that leaving the page would cut off. */
  const [busy, setBusy] = useState(false);

  const { id } = newsletter;
  const fields: Fields = { ...newsletter.fields, ...draft };
  const changed = getChangedKeys(newsletter.fields, draft);
  const dirty = changed.length > 0;
  const problems = dirty ? getFieldProblems(fields) : [];

  const change = useCallback((next: Draft) => setDraft(current => ({ ...current, ...next })), []);

  const latest = useRef({ newsletter, draft });
  latest.current = { newsletter, draft };

  /** Shows a newer version from the server, unless it clashes with what is being edited here. */
  const accept = useCallback((next: Newsletter) => {
    const { newsletter: current, draft: edits } = latest.current;
    const keys = getConflicts(current.fields, next.fields, edits);
    if (keys.length > 0) {
      setConflict({ newsletter: next, keys });
      return;
    }
    setConflict(null);
    setNewsletter(next);
    setDraft(cleanDraft(next.fields, edits));
  }, []);

  const refresh = async () => {
    setLoading(true);
    try {
      accept(await fetchNewsletter(id));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setLoading(false);
    }
  };

  const save = async (edits: Draft = draft, overwrite = false) => {
    if (saving) return;
    const sent = cleanDraft(newsletter.fields, edits);
    const keys = getChangedKeys(newsletter.fields, edits);
    if (keys.length === 0) return;
    const wrong = getFieldProblems({ ...newsletter.fields, ...sent });
    if (wrong.length > 0) {
      toast.error(`Not saved. ${wrong.join('. ')}.`);
      return;
    }
    setSaving(true);
    try {
      const result = await saveNewsletter(newsletter, sent, overwrite);
      if (result.status === 'conflict') {
        setConflict(result);
        toast.warning('Not saved: somebody else changed the same field.');
        return;
      }
      setConflict(null);
      setNewsletter(result.newsletter);
      // what was typed while saving stays, and so does what the server refused
      setDraft(current =>
        Object.fromEntries(
          Object.entries(current).filter(
            ([key, value]) => sent[key as FieldKey] !== value || result.unsaved.includes(key as FieldKey),
          ),
        ),
      );
      if (result.unsaved.length > 0) {
        toast.error(`The server stored something else for: ${names(result.unsaved)}. Check it before sending.`);
      } else {
        toast.success(`Saved: ${names(keys)}`);
      }
    } catch (error) {
      toast.error(`Not saved. ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    if (window.confirm(`Discard your changes?\n\n${names(changed)}`)) {
      setDraft({});
      if (conflict) setNewsletter(conflict.newsletter);
      setConflict(null);
    }
  };

  const takeTheirs = () => {
    if (!conflict) return;
    const rest = Object.entries(draft).filter(([key]) => !conflict.keys.includes(key as FieldKey));
    setNewsletter(conflict.newsletter);
    setDraft(cleanDraft(conflict.newsletter.fields, Object.fromEntries(rest)));
    setConflict(null);
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      void saveRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const mustStay = dirty || saving || busy;
  useEffect(() => {
    if (!mustStay) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [mustStay]);

  return (
    <div className={clsx(base.page, styles.newsletter)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Newsletter {id}</h1>
          <p>
            {[newsletter.fields.seller || 'No seller', newsletter.fields.lang].filter(Boolean).join(' · ')}
            {newsletter.familyId && ` · Family ${newsletter.familyId}`}
            {newsletter.copiedFrom && (
              <>
                {' · Copied from '}
                <a href={newsletterUrl(newsletter.copiedFrom)}>{newsletter.copiedFrom}</a>
              </>
            )}
          </p>
        </div>
        <button type="button" className={base.button} disabled={loading || saving} onClick={() => void refresh()}>
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(loading && base.spin)} />
          {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button
          type="button"
          className={base.button}
          title="Stopping a sending and running it again are only on the classic page"
          onClick={onClassic}
        >
          Classic page
        </button>
        <button
          type="button"
          className={base.primaryButton}
          disabled={!dirty || saving}
          title="Ctrl+S"
          onClick={() => void save()}
        >
          {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
        </button>
      </header>

      {newsletter.family.length > 1 && <FamilyStrip family={newsletter.family} currentId={id} />}

      {newsletter.serverMessage && (
        <div className={base.error} role="alert">
          {newsletter.serverMessage}
        </div>
      )}
      {conflict && (
        <div className={base.error} role="alert">
          <span className={styles.grow}>
            {names(conflict.keys)} changed on the server after you opened this page
            {conflict.keys.includes('body') && conflict.newsletter.bodyBy && ` (${conflict.newsletter.bodyBy.text})`}.
          </span>
          <button type="button" className={base.button} disabled={saving} onClick={takeTheirs}>
            Use the server version
          </button>
          <button type="button" className={base.button} disabled={saving} onClick={() => void save(draft, true)}>
            Overwrite with mine
          </button>
        </div>
      )}

      <div className={styles.columns}>
        <main className={styles.main}>
          <section className={styles.card}>
            <label className={base.inputField}>
              <span className={base.fieldLabel}>Subject</span>
              <input
                type="text"
                className={styles.subject}
                value={fields.subject}
                onChange={event => change({ subject: event.target.value })}
              />
            </label>
            <p className={base.counter}>{[...fields.subject].length} characters</p>
          </section>

          <BodyPanel
            body={fields.body}
            saved={!changed.includes('body')}
            seller={fields.seller}
            stamp={newsletter.bodyBy}
            saving={saving}
            onChange={body => change({ body })}
            onPaste={body => {
              change({ body });
              void save({ ...draft, body });
            }}
          />
        </main>

        <aside className={styles.side}>
          <SendTestCard newsletter={newsletter} dirty={dirty} onBusy={setBusy} onUpdate={accept} />
          <DetailsCard
            newsletter={newsletter}
            fields={fields}
            dirty={dirty}
            onChange={change}
            onBusy={setBusy}
            onUpdate={accept}
          />
          <DeliveryCard newsletter={newsletter} fields={fields} onChange={change} />
          <DocumentsCard newsletter={newsletter} />
          <ReminderCard />
        </aside>
      </div>

      <Records
        newsletter={newsletter}
        bodyDirty={changed.includes('body')}
        dirty={dirty}
        onBusy={setBusy}
        onUpdate={accept}
      />

      {dirty && (
        <div className={base.bulkBar} role="region" aria-label="Unsaved changes">
          <strong>Not saved:</strong>
          <span>{names(changed)}</span>
          {problems.length > 0 && <span className={base.errorText}>{problems.join('. ')}</span>}
          <button type="button" className={base.textButton} disabled={saving} onClick={discard}>
            Discard
          </button>
          <button
            type="button"
            className={base.primaryButton}
            disabled={saving || problems.length > 0}
            onClick={() => void save()}
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
