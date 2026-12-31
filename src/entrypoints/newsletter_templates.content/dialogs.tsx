import { useState } from 'react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { FormDialog } from '@/entrypoints/vacation_sickness.content/dialogs';
import { plural, SUBJECT_MAX_LENGTH, type Newsletter } from './model';
import styles from './templates.module.scss';

type MoveDialogProps = {
  newsletters: readonly Newsletter[];
  active: boolean;
  onMove: () => Promise<void>;
  onClose: () => void;
};

export const MoveDialog = ({ newsletters, active, onMove, onClose }: MoveDialogProps) => {
  const target = active ? 'active' : 'inactive';
  return (
    <FormDialog
      title={`Move ${plural(newsletters.length)} to ${target}?`}
      submit={`Move to ${target}`}
      submitting="Moving…"
      problem={null}
      canSubmit
      onSubmit={onMove}
      onClose={onClose}
    >
      <ul className={styles.moveList}>
        {newsletters.map(({ id, seller, subject }) => (
          <li key={id}>
            <span className={base.cellId}>{id}</span>
            <span>{seller || '–'}</span>
            <span>{subject || <span className={base.muted}>No subject</span>}</span>
          </li>
        ))}
      </ul>
    </FormDialog>
  );
};

/** `family` is null for a single newsletter. */
export type NewNewsletter = { subject: string; family: { withShopContent: boolean } | null };
type NewDialogProps = { onCreate: (newsletter: NewNewsletter) => Promise<void>; onClose: () => void };

export const NewDialog = ({ onCreate, onClose }: NewDialogProps) => {
  const [subject, setSubject] = useState('');
  const [withFamily, setWithFamily] = useState(false);
  const [withShopContent, setWithShopContent] = useState(false);
  return (
    <FormDialog
      title="New newsletter"
      submit={withFamily ? 'Create family' : 'Create'}
      submitting={withFamily ? 'Creating the family…' : 'Creating…'}
      problem={null}
      canSubmit={subject.trim() !== ''}
      onSubmit={() => onCreate({ subject: subject.trim(), family: withFamily ? { withShopContent } : null })}
      onClose={onClose}
    >
      <label className={base.inputField}>
        <span className={base.fieldLabel}>Subject</span>
        <input
          type="text"
          autoFocus
          autoComplete="off"
          maxLength={SUBJECT_MAX_LENGTH}
          value={subject}
          onChange={event => setSubject(event.target.value)}
        />
        <span className={base.counter}>
          {subject.length} / {SUBJECT_MAX_LENGTH}
        </span>
      </label>
      <div>
        <label className={base.checkbox}>
          <input type="checkbox" checked={withFamily} onChange={event => setWithFamily(event.target.checked)} />
          Create the full family from it (CHDE)
        </label>
        <label className={clsx(base.checkbox, styles.nested)}>
          <input
            type="checkbox"
            disabled={!withFamily}
            checked={withFamily && withShopContent}
            onChange={event => setWithShopContent(event.target.checked)}
          />
          With shop content pages
        </label>
      </div>
      <p className={base.muted}>
        {withFamily
          ? 'This newsletter becomes the CHDE one and every other market gets its own. That can take a minute.'
          : 'The seller and everything else are set on the page of the newsletter.'}
      </p>
    </FormDialog>
  );
};
