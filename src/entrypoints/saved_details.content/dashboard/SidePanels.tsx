import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import type { FailureItem, InactiveItem } from '../model';
import styles from './dashboard.module.scss';

const KIND_LABEL: Record<FailureItem['kind'], string> = {
  name: 'name',
  slaves: 'slave list',
  description: 'description',
  slave: 'slave',
  'not-fetched': 'not fetched',
};

type InactivePanelProps = {
  items: InactiveItem[];
  onSelect: (masterId: string) => void;
};

export const InactivePanel = ({ items, onSelect }: InactivePanelProps) => {
  const [showNotListed, setShowNotListed] = useState(false);

  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <h2>
          <Icon icon="mdi:eye-off-outline" />
          Inactive
          <span className={clsx(styles.count, items.length > 0 && styles.countWarn)}>{items.length}</span>
        </h2>
        <label className={styles.toggleLabel} title="Markets other products of this list have, but this one does not">
          <input type="checkbox" checked={showNotListed} onChange={event => setShowNotListed(event.target.checked)} />
          not listed
        </label>
      </div>

      {items.length === 0 ? (
        <div className={styles.empty}>No inactive products.</div>
      ) : (
        <ul className={styles.list}>
          {items.map(item => (
            <li key={item.masterId} className={styles.listItem}>
              <div className={styles.listItemHead}>
                <button type="button" className={styles.linkButton} onClick={() => onSelect(item.masterId)}>
                  <strong>{item.name}</strong>
                  <span className={styles.muted}>{item.masterId}</span>
                </button>
                {item.everywhere && (
                  <span className={clsx(styles.chip, styles['chip-inactive'])}>inactive everywhere</span>
                )}
              </div>
              {!item.everywhere && (
                <div className={styles.chips}>
                  <span className={styles.muted}>inactive:</span>
                  {item.countries.map(country => (
                    <span key={country} className={styles.countryChip}>
                      {country}
                    </span>
                  ))}
                </div>
              )}
              {showNotListed && item.notListed.length > 0 && (
                <div className={styles.chips}>
                  <span className={styles.muted}>not listed:</span>
                  {item.notListed.map(country => (
                    <span key={country} className={clsx(styles.countryChip, styles.countryChipMuted)}>
                      {country}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

type FailedPanelProps = {
  items: FailureItem[];
  running: boolean;
  onRetry: (masterId?: string) => void;
  onSelect: (masterId: string) => void;
};

export const FailedPanel = ({ items, running, onRetry, onSelect }: FailedPanelProps) => {
  const groups = useMemo(() => {
    const byMaster = new Map<string, FailureItem[]>();
    for (const item of items) byMaster.set(item.masterId, [...(byMaster.get(item.masterId) ?? []), item]);
    return [...byMaster.values()];
  }, [items]);

  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <h2>
          <Icon icon="mdi:alert-outline" />
          Failed
          <span className={clsx(styles.count, items.length > 0 && styles.countFail)}>{items.length}</span>
        </h2>
        {items.length > 0 && (
          <button type="button" className={styles.linkButton} disabled={running} onClick={() => onRetry()}>
            <Icon icon="mdi:reload" width="12" height="12" />
            Retry all
          </button>
        )}
      </div>

      {groups.length === 0 ? (
        <div className={styles.empty}>Nothing failed.</div>
      ) : (
        <ul className={styles.list}>
          {groups.map(group => {
            const head = group[0];
            return (
              <li key={head.masterId} className={styles.listItem}>
                <div className={styles.listItemHead}>
                  <button type="button" className={styles.linkButton} onClick={() => onSelect(head.masterId)}>
                    <strong>{head.name}</strong>
                    <span className={styles.muted}>{head.masterId}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    disabled={running}
                    title="Retry this product"
                    onClick={() => onRetry(head.masterId)}
                  >
                    <Icon icon="mdi:reload" width="14" height="14" />
                  </button>
                </div>
                {group.map(item => (
                  <div key={`${item.kind}:${item.slaveId ?? ''}`} className={styles.failLine}>
                    <b>{item.seller ? `${item.seller} (${item.slaveId})` : KIND_LABEL[item.kind]}</b>
                    <span>
                      {item.message}
                      {item.attempts && item.attempts > 1 ? ` after ${item.attempts} tries` : ''}
                    </span>
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
