import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { deactivateAndUpdate, purgeAliases, realUpdate } from '../actions';
import { describeChanges, LanguageCard, LanguageStrip, PageCard, ScheduleCard, Stamp } from './cards';
import { errorText, getLanguages, getProblems } from './model';
import { saveForm, useNativeForm, useServerCheck, type PageInfo } from './native';
import styles from './page.module.scss';

/** After this long without a reload the page did not take the update (its own message says why). */
const RELOAD_TIMEOUT_MS = 20_000;

type AppProps = { page: PageInfo; form: HTMLFormElement; onClassic: () => void };

const App = ({ page, form, onClassic }: AppProps) => {
  const native = useNativeForm(form);
  const checkServer = useServerCheck(form, page.id, page.shopId);
  const [busy, setBusy] = useState<'save' | 'real' | 'toggle' | 'purge' | null>(null);
  /** The page is being saved and will reload: no question about unsaved changes. */
  const leaving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { values, changed, touchedEditors } = native;
  const dirty = changed.length > 0 || touchedEditors.length > 0;
  const problems = dirty ? getProblems(values) : [];
  const languages = getLanguages(Object.keys(values));

  /** Runs something that ends with a reload of the page by its own scripts. */
  const submit = async (kind: 'save' | 'real' | 'toggle', run: () => void | Promise<void>) => {
    if (busy) return;
    if (problems.length > 0) {
      toast.error(`Not saved. ${problems.join('. ')}.`);
      return;
    }
    setBusy(kind);
    try {
      const theirs = await checkServer();
      if (theirs.length > 0) {
        const fields = theirs.filter(name => !name.startsWith('html['));
        const editors = theirs.filter(name => name.startsWith('html['));
        const question = `Somebody else saved this page after you opened it:\n\n${describeChanges(fields, editors)}\n\nSaving puts the values of this tab back. Save anyway?`;
        if (!window.confirm(question)) {
          setBusy(null);
          return;
        }
      }
      leaving.current = true;
      await run();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        leaving.current = false;
        setBusy(null);
        toast.warning('The page did not reload after the update. Check whether it was saved.');
      }, RELOAD_TIMEOUT_MS);
    } catch (error) {
      leaving.current = false;
      setBusy(null);
      toast.error(`Not saved. ${errorText(error)}`);
    }
  };

  const save = () => submit('save', () => saveForm(form, touchedEditors));

  const toggle = () => {
    const question = page.active
      ? 'Take this page offline?\n\nYour changes on this page are saved too.'
      : 'Put this page online?\n\nYour changes on this page are saved too.';
    if (window.confirm(question)) void submit('toggle', deactivateAndUpdate);
  };

  const purge = async () => {
    setBusy('purge');
    try {
      const { count, failed } = await purgeAliases();
      if (count === 0) toast.warning('This page has no address to purge.');
      else if (failed > 0) toast.error(`${failed} of ${count} addresses were not purged.`);
      else toast.success(count === 1 ? 'Purged 1 address' : `Purged ${count} addresses`);
    } finally {
      setBusy(null);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (dirtyRef.current) void saveRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className={clsx(base.page, styles.content)}>
      <header className={base.header}>
        <div className={base.heading}>
          {page.listHref && (
            <a className={styles.back} href={page.listHref}>
              <Icon icon="mdi:chevron-left" width="14" height="14" />
              Back to list
            </a>
          )}
          <h1>
            {values.name || 'Shop content'} <span className={styles.id}>#{page.id}</span>
            {page.status && (
              <span className={clsx(styles.status, page.active && styles.statusActive)}>{page.status}</span>
            )}
          </h1>
          <Stamp stamp={page.statusStamp} />
        </div>
        {page.shopLinks.map(({ text, href }) => (
          <a
            key={href}
            className={base.button}
            href={href}
            target="_blank"
            rel="noreferrer"
            title={`Open ${href} in a new tab`}
          >
            <Icon icon="mdi:open-in-new" width="14" height="14" />
            {text}
          </a>
        ))}
        <button
          type="button"
          className={base.button}
          disabled={!!busy}
          title="Clears the shop cache of this page"
          onClick={() => void purge()}
        >
          <Icon icon="mdi:broom" width="15" height="15" />
          {busy === 'purge' ? 'Purging…' : 'Purge'}
        </button>
        {page.toggleLabel && (
          <button type="button" className={base.button} disabled={!!busy} onClick={toggle}>
            <Icon icon="mdi:power" width="15" height="15" />
            {busy === 'toggle' ? 'Updating…' : page.toggleLabel}
          </button>
        )}
        <button
          type="button"
          className={base.button}
          disabled={!!busy}
          title="Updates the code of every language of this shop, then the page"
          onClick={() => void submit('real', realUpdate)}
        >
          <Icon icon="mdi:refresh" width="15" height="15" className={clsx(busy === 'real' && base.spin)} />
          {busy === 'real' ? 'Updating…' : 'Real update'}
        </button>
        <ThemeButton className={base.button} />
        <button type="button" className={base.button} onClick={onClassic}>
          Classic page
        </button>
        <button
          type="button"
          className={base.primaryButton}
          disabled={!dirty || !!busy}
          title="Ctrl+S"
          onClick={() => void save()}
        >
          {busy === 'save' ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
        </button>
      </header>

      <LanguageStrip disabled={dirty || !!busy} />

      <div className={styles.cards}>
        <PageCard form={form} native={native} />
        <ScheduleCard form={form} native={native} />
        {languages.map(language => (
          <LanguageCard key={language} form={form} native={native} language={language} />
        ))}
      </div>

      {/* the page's own code editors follow, placed by native.scss */}

      {dirty && (
        <div className={clsx(base.bulkBar, styles.saveBar)} role="region" aria-label="Unsaved changes">
          <strong>Not saved:</strong>
          <span>{describeChanges(changed, touchedEditors)}</span>
          {problems.length > 0 && <span className={base.errorText}>{problems.join('. ')}</span>}
          <button
            type="button"
            className={base.primaryButton}
            disabled={!!busy || problems.length > 0}
            onClick={() => void save()}
          >
            {busy === 'save' ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
