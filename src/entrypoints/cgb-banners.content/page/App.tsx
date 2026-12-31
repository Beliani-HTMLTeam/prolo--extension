import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { saveBanner, type Version } from './api';
import { BannerContext } from './context';
import { devicesOf, type Shown } from './DeviceChoice';
import { ColorField, Stamp, TextField } from './fields';
import { LanguagePanel, LanguageStrip } from './LanguagePanel';
import { codeField, compareVersions, describeNames, DEVICES, errorText, isShared, mediaName } from './model';
import { takeOver, useNativeForm } from './native';
import { readValues, type BannerPage } from './parse';
import { Preview } from './Preview';
import styles from './page.module.scss';

type AppProps = { page: BannerPage; form: HTMLFormElement; onClassic: () => void };

const App = ({ page: opened, form, onClassic }: AppProps) => {
  const native = useNativeForm(form);
  const [page, setPage] = useState(opened);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<(Version & { names: string[] }) | null>(null);
  const [language, setLanguage] = useState(() => {
    const main = ['english', 'german'].find(
      item => opened.languages.includes(item) && opened.media[mediaName('desktop', item)],
    );
    return main ?? opened.languages[0];
  });

  /** Texts and code of every language below the preview. */
  const [all, setAll] = useState(false);
  const [shown, setShown] = useState<Shown>('both');
  const openLanguage = (item: string | null) => {
    setAll(item === null);
    if (item !== null) setLanguage(item);
  };

  const [showShared, setShowShared] = useState(false);

  const { changed, values, baseline } = native;
  // both: a field must not disappear while somebody types the same as in the other languages
  const sharedCode = DEVICES.filter(device =>
    [baseline, values].every(version => isShared(codeField(device), page.languages, version)),
  );
  const devices = devicesOf(shown).filter(device => showShared || !sharedCode.includes(device));
  const dirty = changed.length > 0;
  const embedKey = `[[banner_${page.id}]]`;

  const save = async (overwrite = false) => {
    if (saving || !dirty) return;
    // a field that still has the focus has not told the page's scripts about its change
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setSaving(true);
    try {
      const result = await saveBanner(form, page, native.baseline, overwrite);
      if (result.status === 'conflict') {
        setConflict(result);
        return;
      }
      setConflict(null);
      const { sent, unsaved, merged } = result;
      native.accept(result.values, sent, unsaved);
      setPage(result.page);
      if (merged.length > 0) toast.info(`Changed by somebody else meanwhile and kept: ${describeNames(merged)}.`);
      if (unsaved.length > 0) {
        const rest = changed.some(name => !unsaved.includes(name)) ? ' Everything else is saved.' : '';
        toast.error(`The server did not take: ${describeNames(unsaved)}.${rest}`, { duration: 15_000 });
        return;
      }
      toast.success('Saved');
    } catch (error) {
      toast.error(`Not saved. ${errorText(error)}`, { duration: 15_000 });
    } finally {
      setSaving(false);
    }
  };

  const useTheirs = () => {
    if (!conflict) return;
    const { updates } = compareVersions(native.baseline, conflict.values, readValues(form));
    const fields = [...conflict.names, ...updates].filter(name => name in conflict.values);
    takeOver(form, Object.fromEntries(fields.map(name => [name, conflict.values[name]])));
    native.rebase(conflict.values);
    setPage(conflict.page);
    setConflict(null);
  };

  const discard = () => {
    if (!window.confirm(`Discard your changes?\n\n${describeNames(changed)}`)) return;
    native.discard();
    setConflict(null);
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(embedKey);
      toast.success(`Copied ${embedKey}`);
    } catch {
      toast.error('Not copied: the browser did not allow it.');
    }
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

  useEffect(() => {
    if (!dirty && !saving) return;
    const onLeave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty, saving]);

  const banner = useMemo(() => ({ form, native, page, saving }), [form, native, page, saving]);

  return (
    <BannerContext.Provider value={banner}>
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
              Banner <span className={styles.id}>#{page.id}</span>
              {page.status && (
                <span className={clsx(styles.status, page.active && styles.statusActive)}>{page.status}</span>
              )}
            </h1>
            <Stamp stamp={page.statusStamp} />
          </div>
          <button
            type="button"
            className={base.button}
            title="Copies the key that puts this banner into a shop content page"
            onClick={() => void copyKey()}
          >
            <Icon icon="mdi:content-copy" width="14" height="14" />
            {embedKey}
          </button>
          <ThemeButton className={base.button} />
          <button type="button" className={base.button} disabled={saving} onClick={onClassic}>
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

        {conflict && (
          <div className={clsx(base.error, styles.conflict)} role="alert">
            <span>
              Not saved. Somebody else changed this after you opened the page: {describeNames(conflict.names)}.
            </span>
            <button type="button" className={base.button} disabled={saving} onClick={useTheirs}>
              Use the server version
            </button>
            <button type="button" className={base.button} disabled={saving} onClick={() => void save(true)}>
              Overwrite with mine
            </button>
          </div>
        )}

        <div className={styles.column}>
          <Preview language={language} onLanguage={openLanguage} />
          <section className={clsx(styles.card, styles.look)} aria-label="Look">
            <ColorField name="color" />
            <TextField name="size" />
            <ColorField name="desktop_carousel_background" />
            <ColorField name="mobile_carousel_background" />
          </section>
          <LanguageStrip
            language={all ? null : language}
            onLanguage={openLanguage}
            shown={shown}
            onShown={setShown}
            sharedCode={sharedCode}
            showShared={showShared}
            onShowShared={setShowShared}
          />
          {(all ? page.languages : [language]).map(item => (
            <LanguagePanel key={item} language={item} devices={devices} />
          ))}
        </div>

        {dirty && (
          <div className={clsx(base.bulkBar, styles.saveBar)} role="region" aria-label="Unsaved changes">
            <strong>Not saved:</strong>
            <span>{describeNames(changed)}</span>
            <button type="button" className={base.textButton} disabled={saving} onClick={discard}>
              Discard
            </button>
            <button type="button" className={base.primaryButton} disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        )}
      </div>
    </BannerContext.Provider>
  );
};

export default App;
