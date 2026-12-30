import { useState } from 'react';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { FormDialog } from '@/entrypoints/vacation_sickness.content/dialogs';
import {
  getEducationChanges,
  toDraft,
  type Education,
  type EducationChange,
  type EducationDraft,
  type Employee,
} from './model';
import styles from './employees.module.scss';

type EducationDialogProps = {
  employee: Employee;
  educations: readonly Education[];
  today: string;
  onSave: (employee: Employee, changes: EducationChange[]) => Promise<void>;
  onClose: () => void;
};

export const EducationDialog = ({ employee, educations, today, onSave, onClose }: EducationDialogProps) => {
  const [before] = useState(() => toDraft(employee));
  const [draft, setDraft] = useState<EducationDraft>(before);
  const changes = getEducationChanges(before, draft);
  const isDateMissing = changes.some(change => 'date' in change && !change.date);

  return (
    <FormDialog
      title={`Educations of ${employee.name}`}
      submit="Save"
      submitting="Saving…"
      problem={isDateMissing ? 'Every new education needs a date.' : null}
      canSubmit={changes.length > 0}
      onSubmit={() => onSave(employee, changes)}
      onClose={onClose}
    >
      <ul className={styles.educationForm}>
        {educations.map(({ id, name }) => {
          const date = draft[id];
          return (
            <li key={id}>
              <label className={base.checkbox}>
                <input
                  type="checkbox"
                  checked={date !== undefined}
                  onChange={event =>
                    setDraft({ ...draft, [id]: event.target.checked ? (before[id] ?? today) : undefined })
                  }
                />
                {name}
              </label>
              {date !== undefined && (
                <input
                  type="date"
                  aria-label={`Date of ${name}`}
                  value={date}
                  onChange={event => setDraft({ ...draft, [id]: event.target.value })}
                />
              )}
            </li>
          );
        })}
      </ul>
    </FormDialog>
  );
};
