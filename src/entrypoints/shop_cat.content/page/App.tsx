import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { getLanguageName } from '@/entrypoints/shop_catalogue.content/languages';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { countryConfigs } from '../utils/settings';
import { fetchFromCatalogue, fetchFromNativePage } from './api';
import { getCatalogueAddress } from './location';
import { findMissing, toColumn, toRows, type CategoryTexts, type Field, type Row } from './model';
import { takeCategory } from './preload';
import styles from './page.module.scss';

type AppProps = { id: number; onClassic: () => void };

const COLUMNS: readonly { field: Field; label: string }[] = [
  { field: 'title', label: 'Titles' },
  { field: 'link', label: 'Links' },
];

const App = ({ id, onClassic }: AppProps) => {
  const { texts, slow, error, reload } = useCategory(id);
  const rows = texts && toRows(texts);
  const name = texts && (texts.english.title || texts.polish.title);

  useEffect(() => {
    document.title = name ? `${name} · Shop category #${id}` : `Shop category #${id}`;
  }, [id, name]);

  const copy = async (field: Field, label: string) => {
    if (!rows) return;
    try {
      await navigator.clipboard.writeText(toColumn(rows, field));
    } catch {
      toast.error('Copying failed. Click the page and try again.');
      return;
    }
    const missing = findMissing(rows, field);
    if (missing.length > 0) toast.warning(`${label} copied, empty lines for ${missing.join(', ')}`);
    else toast.success(`${label} copied, ${rows.length} shops`);
  };

  return (
    <div className={clsx(base.page, styles.page)}>
      <header className={base.header}>
        <a className={clsx(base.button, styles.back)} href={getCatalogueAddress()}>
          <Icon icon="mdi:arrow-left" width="14" height="14" />
          Shop catalogue
        </a>
        <div className={base.heading}>
          <h1>{name || 'Shop category'}</h1>
          <p>#{id}</p>
        </div>
        {COLUMNS.map(({ field, label }) => (
          <button
            key={field}
            type="button"
            className={base.primaryButton}
            disabled={!rows}
            onClick={() => void copy(field, label)}
          >
            <Icon icon="mdi:content-copy" width="14" height="14" />
            Copy {label.toLowerCase()}
          </button>
        ))}
        <ThemeButton className={base.button} />
        <button type="button" className={base.button} onClick={onClassic}>
          Classic page
        </button>
      </header>

      {error ? (
        <p className={base.notice} role="alert">
          {error}{' '}
          <button type="button" className={base.textButton} onClick={reload}>
            Try again
          </button>
        </p>
      ) : (
        <>
          {slow && !rows && (
            <p className={styles.slow} role="status">
              Reading the classic page instead, this can take up to 10 seconds.
            </p>
          )}
          <Table rows={rows} />
        </>
      )}
    </div>
  );
};

const Table = ({ rows }: { rows: Row[] | null }) => (
  <table className={clsx(base.table, styles.table)} aria-busy={!rows}>
    <thead>
      <tr>
        <th scope="col">Shop</th>
        <th scope="col">Language</th>
        <th scope="col">Title</th>
        <th scope="col">Link</th>
      </tr>
    </thead>
    <tbody>
      {countryConfigs.map(({ slug, language }, index) => (
        <tr key={slug}>
          <td className={styles.shop}>{slug}</td>
          <td className={styles.language}>{getLanguageName(language)}</td>
          {COLUMNS.map(({ field }) => (
            <td key={field}>
              {!rows ? (
                <span className={styles.loading} />
              ) : (
                rows[index][field] || <em className={styles.missing}>Missing</em>
              )}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

type State = { texts: CategoryTexts | null; slow: boolean; error: string | null };
const LOADING: State = { texts: null, slow: false, error: null };

/** From the catalogue, else from the native page, which has every category. */
function useCategory(id: number) {
  const [state, setState] = useState(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const update = (part: Partial<State>) => {
      if (current) setState({ ...LOADING, ...part });
    };
    const load = async () => {
      update({});
      try {
        let texts = await (takeCategory(id) ?? fetchFromCatalogue(id)).catch(() => null);
        if (!texts) {
          update({ slow: true });
          texts = await fetchFromNativePage(id);
        }
        update(texts ? { texts } : { error: `Category #${id} does not exist or has no titles and links.` });
      } catch (error) {
        update({ error: errorText(error) });
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [id, attempt]);

  return { ...state, reload: useCallback(() => setAttempt(value => value + 1), []) };
}

export default App;
