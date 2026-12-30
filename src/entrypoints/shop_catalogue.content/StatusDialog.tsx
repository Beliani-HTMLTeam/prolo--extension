import { useEffect, useState } from 'react';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { errorText } from '@/entrypoints/timestamp_filter.content/model';
import { FormDialog } from '@/entrypoints/vacation_sickness.content/dialogs';
import { saveStatus } from './api';
import { plural, type StatusPlan } from './model';
import styles from './catalogue.module.scss';

type StatusDialogProps = {
  shopId: number;
  ids: readonly number[];
  active: boolean;
  nameOf: (id: number) => string;
  onSave: () => Promise<void>;
  onClose: () => void;
};

/** Asks the server first what would change: categories that take content follow their source, some are refused. */
export const StatusDialog = ({ shopId, ids, active, nameOf, onSave, onClose }: StatusDialogProps) => {
  const [plan, setPlan] = useState<StatusPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const word = active ? 'active' : 'inactive';

  useEffect(() => {
    let isCurrent = true;
    saveStatus(shopId, ids, active, true).then(
      next => isCurrent && setPlan(next),
      reason => isCurrent && setError(errorText(reason)),
    );
    return () => {
      isCurrent = false;
    };
  }, [shopId, ids, active]);

  const changing = [...new Set(plan?.rows.map(({ id }) => id))];
  const skipped = plan?.skipped.filter(id => !changing.includes(id)) ?? [];
  const refused = Object.entries(plan?.refused ?? {});
  const label = (id: number) => `${nameOf(id)} (#${id})`;

  return (
    <FormDialog
      title={
        ids.length === 1
          ? `Set ${nameOf(ids[0])} ${word}`
          : `Set ${plural(ids.length, 'category', 'categories')} ${word}`
      }
      submit={changing.length > 0 ? `Set ${changing.length} ${word}` : `Set ${word}`}
      submitting="Saving…"
      problem={error}
      canSubmit={changing.length > 0}
      onSubmit={onSave}
      onClose={onClose}
    >
      {!plan && !error && <p className={base.muted}>Checking what would change…</p>}
      {plan && (
        <div className={styles.plan}>
          {changing.length === 0 ? (
            <p>No category would become {word}.</p>
          ) : (
            <>
              <p>
                {plural(changing.length, 'category', 'categories')} will become {word}:
              </p>
              <ul>
                {changing.map(id => (
                  <li key={id}>
                    {label(id)}
                    {!ids.includes(id) && <span className={base.muted}> takes its content from a picked one</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {refused.length > 0 && (
            <>
              <p>Not changed:</p>
              <ul>
                {refused.map(([id, reasons]) => (
                  <li key={id}>
                    {label(Number(id))}: <span className={base.errorText}>{reasons.join(' ')}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {skipped.length > 0 && (
            <>
              <p>Skipped, their status follows the category they take content from:</p>
              <ul>
                {skipped.map(id => (
                  <li key={id}>{label(id)}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </FormDialog>
  );
};
