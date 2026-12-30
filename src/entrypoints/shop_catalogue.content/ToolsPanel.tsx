import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import {
  fetchExport,
  fetchExportSettings,
  fetchImportSettings,
  previewImport,
  recacheMenus,
  recount,
  runImport,
} from './api';
import { getLanguageName } from './languages';
import { plural, type ImportChange, type Language, type Setting } from './model';
import styles from './catalogue.module.scss';

const FILE_TYPES = ['.csv', '.xls', '.xlsx'];

type ToolsPanelProps = {
  shopId: number;
  languages: readonly string[];
  allLanguages: readonly Language[];
  /** Selected categories, or all that are listed. */
  ids: readonly number[];
  hasSelection: boolean;
  getColumns: (languages: readonly string[]) => string[];
  nameOf: (id: number) => string;
  onFind: (id: number) => void;
  onImported: () => void;
  onRecounted: () => void;
};

export const ToolsPanel = ({
  shopId,
  languages,
  allLanguages,
  ids,
  hasSelection,
  getColumns,
  nameOf,
  onFind,
  onImported,
  onRecounted,
}: ToolsPanelProps) => (
  <section className={styles.tools} aria-label="Tools">
    <ExportCard
      // the choice belongs to the languages of the table
      key={`${shopId}|${languages.join()}`}
      {...{ shopId, languages, allLanguages, ids, hasSelection, getColumns }}
    />
    <ImportCard key={shopId} {...{ nameOf, onFind, onImported }} />
    <CacheCard {...{ shopId, onRecounted }} language={languages[0]} />
  </section>
);

/** Settings of the export or the import; one that is alone is picked. */
function useSettings(load: () => Promise<Setting[]>) {
  const [settings, setSettings] = useState<Setting[]>();
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState('');
  useEffect(() => {
    load().then(setSettings, reason => setError(errorText(reason)));
  }, [load]);
  const value = picked || (settings?.length === 1 ? String(settings[0].id) : '');
  const picker = error ? (
    <p className={base.errorText}>The settings could not be loaded. {error}</p>
  ) : (
    <Picker
      label="Setting"
      field
      required
      placeholder="Choose"
      options={settings?.map(({ id, title }) => ({ value: String(id), label: title }))}
      value={value ? [value] : []}
      onChange={([next = '']) => setPicked(next)}
    />
  );
  return { settingId: Number(value), picker };
}

type ExportCardProps = Pick<
  ToolsPanelProps,
  'shopId' | 'languages' | 'allLanguages' | 'ids' | 'hasSelection' | 'getColumns'
>;

const ExportCard = ({ shopId, languages, allLanguages, ids, hasSelection, getColumns }: ExportCardProps) => {
  const { settingId, picker } = useSettings(fetchExportSettings);
  const [picked, setPicked] = useState<readonly string[]>(languages);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      // in the order of the shop
      const codes = allLanguages.map(({ code }) => code).filter(code => picked.includes(code));
      const { file, name } = await fetchExport({ settingId, shopId, ids, columns: getColumns(codes) });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.tool}>
      <h2>Export</h2>
      {picker}
      <Picker
        label="Languages"
        field
        multi
        required
        options={allLanguages.map(({ code }) => ({ value: code, label: getLanguageName(code) }))}
        value={picked}
        onChange={next => next.length > 0 && setPicked(next)}
      />
      <button
        type="button"
        className={base.button}
        disabled={busy || !settingId || ids.length === 0}
        onClick={() => void start()}
      >
        {busy
          ? 'Exporting…'
          : `Export ${plural(ids.length, hasSelection ? 'selected category' : 'listed category', hasSelection ? 'selected categories' : 'listed categories')}`}
      </button>
      <p className={base.muted}>With the columns shown in the table</p>
    </div>
  );
};

type ImportCardProps = Pick<ToolsPanelProps, 'nameOf' | 'onFind' | 'onImported'>;

const ImportCard = ({ nameOf, onFind, onImported }: ImportCardProps) => {
  const { settingId, picker } = useSettings(fetchImportSettings);
  const [file, setFile] = useState<File | null>(null);
  const [changes, setChanges] = useState<ImportChange[] | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // the preview belongs to one file and one setting
  useEffect(() => setChanges(null), [settingId, file]);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }, []);

  const pick = (next: File | null) => {
    const problem =
      next && !FILE_TYPES.some(type => next.name.toLowerCase().endsWith(type))
        ? 'Choose a .csv, .xls or .xlsx file.'
        : next?.size === 0
          ? 'The file is empty.'
          : null;
    if (problem) toast.error(problem);
    setFile(problem ? null : next);
    if (problem && inputRef.current) inputRef.current.value = '';
  };

  const check = () =>
    run(async () => {
      if (file) setChanges(await previewImport(settingId, file));
    });

  const start = () =>
    run(async () => {
      if (!file) return;
      try {
        const failed = await runImport(settingId, file);
        if (failed.length > 0) toast.warning(`Imported, except the categories ${failed.join(', ')}`);
        else toast.success('Import completed');
        setFile(null);
        if (inputRef.current) inputRef.current.value = '';
      } finally {
        // also after an error: a part may be imported
        onImported();
      }
    });

  return (
    <div className={styles.tool}>
      <h2>Import</h2>
      {picker}
      <label className={base.inputField}>
        <span className={base.fieldLabel}>File</span>
        <input
          ref={inputRef}
          type="file"
          className={styles.file}
          accept={FILE_TYPES.join()}
          disabled={busy}
          onChange={event => pick(event.target.files?.[0] ?? null)}
        />
      </label>
      {changes && changes.length > 0 ? (
        <button type="button" className={base.primaryButton} disabled={busy} onClick={() => void start()}>
          {busy ? 'Importing…' : `Import ${plural(changes.length, 'change')}`}
        </button>
      ) : (
        <button
          type="button"
          className={base.button}
          disabled={busy || !settingId || !file}
          onClick={() => void check()}
        >
          {busy ? 'Checking…' : 'Check the file'}
        </button>
      )}
      {changes?.length === 0 && <p className={base.muted}>The file is the same as the current data.</p>}
      {changes && changes.length > 0 && (
        <ul className={styles.importChanges}>
          {changes.map(({ id, field, before, after }) => (
            <li key={`${id}|${field}`}>
              <button type="button" className={base.textButton} title="Show in the table" onClick={() => onFind(id)}>
                #{id}
              </button>{' '}
              {nameOf(id)}, {field.replaceAll('_', ' ')}: <del>{before || 'empty'}</del> → <ins>{after || 'empty'}</ins>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

type CacheCardProps = { shopId: number; language: string | undefined; onRecounted: () => void };

const CacheCard = ({ shopId, language, onRecounted }: CacheCardProps) => {
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.tool}>
      <h2>Cache and files</h2>
      <button
        type="button"
        className={base.button}
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await recount(shopId);
            onRecounted();
          }, 'The saved auctions of all categories are being counted')
        }
      >
        <Icon icon="mdi:refresh" width="15" height="15" />
        Count SA of all categories
      </button>
      <button
        type="button"
        className={base.button}
        disabled={busy}
        onClick={() => void run(() => recacheMenus(shopId), 'The cache of the block menus is cleared')}
      >
        <Icon icon="mdi:broom" width="15" height="15" />
        Recache block menus
      </button>
      <a
        className={clsx(base.button, styles.linkButton)}
        href={`/shop_cats.php?shop_id=${shopId}&csv=1${language ? `&lang[]=${encodeURIComponent(language)}` : ''}`}
      >
        <Icon icon="mdi:download" width="15" height="15" />
        CSV of the shop{language ? `, ${getLanguageName(language)}` : ''}
      </a>
    </div>
  );
};
