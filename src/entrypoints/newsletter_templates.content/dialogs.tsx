import { useState } from 'react';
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

type NewDialogProps = { onCreate: (subject: string) => Promise<void>; onClose: () => void };

export const NewDialog = ({ onCreate, onClose }: NewDialogProps) => {
  const [subject, setSubject] = useState('');
  return (
    <FormDialog
      title="New newsletter"
      submit="Create"
      submitting="Creating…"
      problem={null}
      canSubmit={subject.trim() !== ''}
      onSubmit={() => onCreate(subject.trim())}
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
      <p className={base.muted}>The seller and everything else are set on the page of the newsletter.</p>
    </FormDialog>
  );
};
