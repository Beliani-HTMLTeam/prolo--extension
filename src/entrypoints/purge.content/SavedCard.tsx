import { useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { parseLine, plural } from './model';
import styles from './purge.module.scss';

/** Short lists need no search. */
const SEARCH_FROM = 8;

type SavedCardProps = {
  saved: readonly string[];
  /** Paths in the address field. */
  paths: ReadonlySet<string>;
  onToggle: (path: string) => void;
  onAdd: (paths: string[]) => void;
  onUpdate: (change: (current: string[]) => string[]) => void;
};

export const SavedCard = ({ saved, paths, onToggle, onAdd, onUpdate }: SavedCardProps) => {
  const [search, setSearch] = useState('');
  const needle = saved.length >= SEARCH_FROM ? search.trim().toLowerCase() : '';
  // newest first
  const shown = saved
    .map(address => ({ address, path: parseLine(address)?.path ?? address }))
    .filter(({ address }) => address.toLowerCase().includes(needle))
    .reverse();
  const missing = shown.filter(({ path }) => !paths.has(path));

  const remove = (address: string) => {
    onUpdate(current => current.filter(item => item !== address));
    toast(`Removed ${address}`, {
      action: {
        label: 'Undo',
        onClick: () => onUpdate(current => (current.includes(address) ? current : [...current, address])),
      },
    });
  };
  const clear = () => {
    if (window.confirm(`Remove all ${plural(saved.length, 'saved address')}?`)) onUpdate(() => []);
  };

  return (
    <section className={styles.card} aria-labelledby="prolo-purge-saved">
      <div className={styles.cardHead}>
        <h2 id="prolo-purge-saved">
          Saved addresses <span>{saved.length || ''}</span>
        </h2>
        <button
          type="button"
          className={base.textButton}
          disabled={missing.length === 0}
          onClick={() => onAdd(missing.map(({ path }) => path))}
        >
          {needle ? 'Add found' : 'Add all'}
        </button>
        <button type="button" className={base.textButton} disabled={saved.length === 0} onClick={clear}>
          Clear list
        </button>
      </div>

      {saved.length >= SEARCH_FROM && (
        <input
          type="search"
          placeholder="Search saved addresses"
          aria-label="Search saved addresses"
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
      )}
      {saved.length === 0 && (
        <p className={base.muted}>Nothing saved yet. Save the addresses you purge often to have them here.</p>
      )}
      {saved.length > 0 && shown.length === 0 && <p className={base.muted}>No saved address matches.</p>}
      {shown.length > 0 && (
        <ul className={styles.saved}>
          {shown.map(({ address, path }) => {
            const isAdded = paths.has(path);
            return (
              <li key={address} className={clsx(isAdded && styles.added)}>
                <button
                  type="button"
                  className={styles.savedAddress}
                  aria-pressed={isAdded}
                  title={isAdded ? 'Take out of the addresses' : 'Add to the addresses'}
                  onClick={() => onToggle(path)}
                >
                  <Icon icon={isAdded ? 'mdi:check' : 'mdi:plus'} width="15" height="15" />
                  <span>{address}</span>
                </button>
                <button
                  type="button"
                  className={base.iconButton}
                  aria-label={`Remove ${address} from the saved list`}
                  title="Remove from the saved list"
                  onClick={() => remove(address)}
                >
                  <Icon icon="mdi:close" width="14" height="14" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
