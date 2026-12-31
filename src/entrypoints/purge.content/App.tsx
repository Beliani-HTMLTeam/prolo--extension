import { useEffect, useState, type KeyboardEvent } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { ThemeButton } from '@/page-theme/ThemeButton';
import { useRun, useSaved } from './hooks';
import {
  addPaths,
  countRows,
  findDomains,
  getProblem,
  parseEntries,
  parseLine,
  plural,
  togglePath,
  type Job,
  type Kind,
  type Row,
} from './model';
import { offersImmediate, readOpenedText, readShops } from './native';
import { Results } from './Results';
import { SavedCard } from './SavedCard';
import styles from './purge.module.scss';

type AppProps = { onClassic: () => void };

const App = ({ onClassic }: AppProps) => {
  const [shops] = useState(readShops);
  const [text, setText] = useState(readOpenedText);
  const [storedShops, setPicked] = useStored<string[]>('purge.shops', shops);
  const [priority, setPriority] = useStored('purge.priority', true);
  const [force, setForce] = useState(false);
  const [immediate, setImmediate] = useState(false);
  const [canImmediate, setCanImmediate] = useState(false);
  const { saved, update: updateSaved } = useSaved();
  const { run, running, stopping, start, stop } = useRun();

  useEffect(() => setCanImmediate(offersImmediate(priority)), [priority]);

  // in the order of the native list, without shops that are gone
  const picked = shops.filter(shop => storedShops.includes(shop));
  const paths = parseEntries(text).map(({ path }) => path);
  const problem = getProblem(paths, picked);

  const domains = findDomains(text);
  const addressShops = shops.filter(shop => domains.includes(shop));
  const foreign = domains.filter(domain => !shops.includes(domain));
  const canPickAddressShops = addressShops.length > 0 && addressShops.join() !== picked.join();

  const savedPaths = new Set(saved.map(address => parseLine(address)?.path));
  const unsaved = paths.filter(path => !savedPaths.has(path));

  const send = async (job: Job, targets: string[], earlier?: Row[]) => {
    const rows = await start(job, targets, earlier);
    if (!rows) return;
    const failed = countRows(rows, 'failed');
    const stopped = countRows(rows, 'stopped');
    const what = job.kind === 'purge' ? 'Purge' : 'Count';
    if (failed > 0) toast.error(`${what} failed in ${failed} of ${plural(rows.length, 'shop')}`);
    else if (stopped > 0) toast.warning(`${what} stopped, ${plural(stopped, 'shop')} not sent`);
    else toast.success(`${what} sent to ${plural(rows.length, 'shop')}`);
  };
  const submit = (kind: Kind) => {
    if (problem || running) return;
    void send({ kind, paths, options: { priority, force, immediate: immediate && canImmediate } }, picked);
  };

  const toggleShop = (shop: string) =>
    setPicked(picked.includes(shop) ? picked.filter(item => item !== shop) : [...picked, shop]);

  const save = () => {
    updateSaved(current => [...current, ...unsaved.filter(path => !current.includes(path))]);
    toast.success(`Saved ${plural(unsaved.length, 'address')}`);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    submit('purge');
  };

  return (
    <div className={clsx(base.page, styles.page)}>
      <header className={base.header}>
        <div className={base.heading}>
          <h1>Purge pages</h1>
          <p>Clears the shop cache, so visitors get the current version of a page</p>
        </div>
        <ThemeButton className={base.button} />
        <button type="button" className={base.button} disabled={running} onClick={onClassic}>
          Classic page
        </button>
      </header>

      <div className={styles.columns}>
        <section className={styles.card} aria-labelledby="prolo-purge-addresses">
          <div className={styles.cardHead}>
            <h2 id="prolo-purge-addresses">
              Addresses <span>{paths.length || ''}</span>
            </h2>
            <button type="button" className={base.textButton} disabled={unsaved.length === 0} onClick={save}>
              Save to list
            </button>
            <button type="button" className={base.textButton} disabled={!text} onClick={() => setText('')}>
              Clear
            </button>
          </div>
          <textarea
            className={styles.addresses}
            aria-labelledby="prolo-purge-addresses"
            aria-describedby="prolo-purge-hint"
            placeholder={'/content/lp26-12-27\nhttps://www.beliani.ch/content/lp26-12-27'}
            spellCheck={false}
            value={text}
            onChange={event => setText(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <p id="prolo-purge-hint" className={base.muted}>
            One per line: a path, or a full address of which only the path is sent.
          </p>
          {canPickAddressShops && (
            <p className={styles.hint}>
              <span>
                The full addresses are from{' '}
                {addressShops.length > 3 ? plural(addressShops.length, 'shop') : addressShops.join(', ')}.
              </span>
              <button type="button" className={base.textButton} onClick={() => setPicked(addressShops)}>
                Pick only {addressShops.length === 1 ? 'this shop' : 'these shops'}
              </button>
            </p>
          )}
          {foreign.length > 0 && (
            <p className={base.notice} role="alert">
              Not one of our shops: {foreign.join(', ')}. The path would be purged in the picked shops.
            </p>
          )}
        </section>

        <SavedCard
          saved={saved}
          paths={new Set(paths)}
          onToggle={path => setText(current => togglePath(current, path))}
          onAdd={added => setText(current => addPaths(current, added))}
          onUpdate={updateSaved}
        />
      </div>

      <section className={clsx(styles.card, styles.shopsCard)} aria-labelledby="prolo-purge-shops">
        <div className={styles.cardHead}>
          <h2 id="prolo-purge-shops">
            Shops{' '}
            <span>
              {picked.length} of {shops.length}
            </span>
          </h2>
          <button
            type="button"
            className={base.textButton}
            disabled={picked.length === shops.length}
            onClick={() => setPicked(shops)}
          >
            All
          </button>
          <button
            type="button"
            className={base.textButton}
            disabled={picked.length === 0}
            onClick={() => setPicked([])}
          >
            None
          </button>
        </div>
        <div className={styles.shops} role="group" aria-labelledby="prolo-purge-shops">
          {shops.map(shop => (
            <button key={shop} type="button" aria-pressed={picked.includes(shop)} onClick={() => toggleShop(shop)}>
              {shop}
            </button>
          ))}
        </div>
      </section>

      <div className={styles.actions}>
        <label className={base.checkbox}>
          <input type="checkbox" checked={priority} onChange={event => setPriority(event.target.checked)} />
          Priority
        </label>
        {canImmediate && (
          <label className={base.checkbox}>
            <input type="checkbox" checked={immediate} onChange={event => setImmediate(event.target.checked)} />
            Immediate
          </label>
        )}
        <label className={base.checkbox}>
          <input type="checkbox" checked={force} onChange={event => setForce(event.target.checked)} />
          Include addresses that are not generated yet
        </label>
        <p className={base.muted} aria-live="polite">
          {!running && problem}
        </p>
        <button type="button" className={base.button} disabled={!!problem || running} onClick={() => submit('count')}>
          Get count
        </button>
        <button
          type="button"
          className={base.primaryButton}
          disabled={!!problem || running}
          title="Ctrl + Enter in the address field"
          onClick={() => submit('purge')}
        >
          <Icon
            icon={running ? 'mdi:loading' : 'mdi:broom'}
            width="15"
            height="15"
            className={clsx(running && base.spin)}
          />
          {running
            ? 'Sending…'
            : problem
              ? 'Purge'
              : `Purge ${plural(paths.length, 'address')} in ${plural(picked.length, 'shop')}`}
        </button>
      </div>

      {run && (
        <Results
          run={run}
          running={running}
          stopping={stopping}
          onStop={stop}
          onRetry={targets => void send(run.job, targets, run.rows)}
        />
      )}
    </div>
  );
};

export default App;
