import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useBanner } from './context';
import { DeviceChoice, type Shown } from './DeviceChoice';
import { AreaField } from './fields';
import {
  codeField,
  codeOf,
  DEVICES,
  fieldName,
  getMissing,
  LANGUAGE_FIELDS,
  plural,
  type Device,
  type LanguageField,
} from './model';
import styles from './page.module.scss';

type LanguageProps = { language: string };

type LanguageStripProps = {
  /** `null`: all languages. */
  language: string | null;
  onLanguage: (language: string | null) => void;
  shown: Shown;
  onShown: (shown: Shown) => void;
  /** Versions with the same code in all languages: hidden, only the translations are left. */
  sharedCode: readonly Device[];
  showShared: boolean;
  onShowShared: (show: boolean) => void;
};

export const LanguageStrip = ({
  language,
  onLanguage,
  shown,
  onShown,
  sharedCode,
  showShared,
  onShowShared,
}: LanguageStripProps) => {
  const { native, page } = useBanner();
  const hasMedia = (name: string) => !!page.media[name];
  return (
    <div className={styles.bar}>
      <div className={styles.strip} role="group" aria-label="Language">
        <button type="button" aria-pressed={language === null} onClick={() => onLanguage(null)}>
          All
        </button>
        {page.languages.map(item => {
          const missing = getMissing(item, page.languages, native.values, hasMedia);
          const edited = native.changed.some(name => name.endsWith(`[${item}]`));
          const notes = [item, edited && 'edited', missing.length > 0 && `missing: ${missing.join(', ')}`];
          return (
            <button
              key={item}
              type="button"
              aria-pressed={item === language}
              title={notes.filter(Boolean).join('\n')}
              onClick={() => onLanguage(item)}
            >
              {codeOf(item)}
              {edited && <i className={styles.dotEdited} aria-label="edited" />}
              {missing.length > 0 && <i className={styles.dotMissing} aria-label="something is missing" />}
            </button>
          );
        })}
      </div>
      {(showShared || sharedCode.length < DEVICES.length) && (
        <DeviceChoice label="HTML code" value={shown} onChange={onShown} />
      )}
      {sharedCode.length > 0 && (
        <button
          type="button"
          className={base.textButton}
          title="The same in all languages"
          onClick={() => onShowShared(!showShared)}
        >
          {showShared ? 'Hide' : 'Show'} shared HTML code
        </button>
      )}
    </div>
  );
};

/** Puts the text of one language into all of them. */
const CopyToAll = ({ field, language }: LanguageProps & { field: LanguageField }) => {
  const { native, page, saving } = useBanner();
  const value = native.values[fieldName(field, language)] ?? '';
  const others = page.languages.filter(item => {
    const name = fieldName(field, item);
    return name in native.values && native.values[name] !== value;
  });
  if (others.length === 0 && !value.trim()) return null;
  if (others.length === 0) return <span className={base.muted}>Same in all languages</span>;

  const copy = () => {
    const filled = others.filter(item => native.values[fieldName(field, item)].trim());
    const question = `Replace "${LANGUAGE_FIELDS[field]}" of ${filled.map(codeOf).join(', ')} with the one of ${codeOf(language)}?`;
    if (filled.length > 0 && !window.confirm(question)) return;
    for (const item of others) {
      native.change(fieldName(field, item), value);
      native.commit(fieldName(field, item));
    }
    toast.success(`Copied to ${plural(others.length, 'language')}. Not saved yet.`);
  };
  return (
    <button type="button" className={base.textButton} disabled={saving || !value.trim()} onClick={copy}>
      Copy to all languages
    </button>
  );
};

export const LanguagePanel = ({ language, devices }: LanguageProps & { devices: readonly Device[] }) => (
  <section className={styles.card} aria-label={`Language ${codeOf(language)}`}>
    <h2>
      {codeOf(language)} <span className={styles.id}>{language}</span>
    </h2>
    <div>
      <AreaField name={fieldName('banner_text', language)} label="Banner text" rows={2} />
      <CopyToAll field="banner_text" language={language} />
    </div>
    {devices.map(device => (
      <div key={device}>
        <AreaField
          name={fieldName(codeField(device), language)}
          label={LANGUAGE_FIELDS[codeField(device)]}
          rows={9}
          code
        />
        <CopyToAll field={codeField(device)} language={language} />
      </div>
    ))}
  </section>
);
