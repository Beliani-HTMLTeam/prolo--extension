import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { getPeriodProblem } from '@/entrypoints/timestamp_filter.content/filters';
import { errorText, formatDay } from '@/entrypoints/timestamp_filter.content/model';
import shared from '@/entrypoints/timestamp_filter.content/timestamps.module.scss';
import { getChanges, readField, type Application, type ApplyForm, type Change, type Entry, type Field } from './model';

type FormDialogProps = {
  title: string;
  submit: string;
  submitting: string;
  problem: string | null;
  canSubmit: boolean;
  /** Resolves when the change is on the server; throws with the reason it is not. */
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
};

export const FormDialog = ({
  title,
  submit,
  submitting,
  problem,
  canSubmit,
  onSubmit,
  onClose,
  children,
}: FormDialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => dialogRef.current?.showModal(), []);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || problem || !canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit();
      onClose();
    } catch (reason) {
      setError(errorText(reason));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={clsx(base.dialog, shared.dialog)}
      aria-label={title}
      onCancel={event => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <form onSubmit={event => void send(event)}>
        <header>
          <h2>{title}</h2>
          <button type="button" className={base.iconButton} aria-label="Close" disabled={saving} onClick={onClose}>
            <Icon icon="mdi:close" width="18" height="18" />
          </button>
        </header>
        <div className={base.dialogBody}>{children}</div>
        <footer>
          <p role={error || problem ? 'alert' : undefined} className={base.errorText}>
            {error ?? problem}
          </p>
          <button type="button" className={base.button} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={base.primaryButton} disabled={saving || !canSubmit || !!problem}>
            {saving ? submitting : submit}
          </button>
        </footer>
      </form>
    </dialog>
  );
};

type DaysProps = {
  from: string;
  to: string;
  disabled?: { from: boolean; to: boolean };
  onChange: (days: { from: string; to: string }) => void;
};

const Days = ({ from, to, disabled, onChange }: DaysProps) => (
  <div className={base.pair}>
    <label className={base.inputField}>
      <span className={base.fieldLabel}>First day</span>
      <input
        type="date"
        required
        value={from}
        disabled={disabled?.from}
        // an end before the start follows it: most absences are entered from the start
        onChange={({ target: { value } }) => onChange({ from: value, to: !to || to < value ? value : to })}
      />
    </label>
    <label className={base.inputField}>
      <span className={base.fieldLabel}>Last day</span>
      <input
        type="date"
        required
        value={to}
        min={from || undefined}
        disabled={disabled?.to}
        onChange={event => onChange({ from, to: event.target.value })}
      />
    </label>
  </div>
);

type ApplyDialogProps = {
  form: ApplyForm;
  onPickUser: (user: string) => void;
  onApply: (application: Application) => Promise<void>;
  onClose: () => void;
};

export const ApplyDialog = ({ form, onPickUser, onApply, onClose }: ApplyDialogProps) => {
  const [user, setUser] = useState(form.user);
  const [picked, setPicked] = useState(form.company);
  const [type, setType] = useState(form.types[0]?.value ?? '');
  const [days, setDays] = useState({ from: '', to: '' });
  // the companies follow the person
  const company = form.companies.some(({ value }) => value === picked) ? picked : form.company;
  const isFilled = !!user && !!type && !!days.from && !!days.to;

  return (
    <FormDialog
      title="Apply for an absence"
      submit="Apply"
      submitting="Applying…"
      problem={isFilled ? getPeriodProblem(days) : null}
      canSubmit={isFilled}
      onSubmit={() => onApply({ ...days, user, company, type })}
      onClose={onClose}
    >
      {form.users.length > 0 ? (
        <Picker
          label="Employee"
          field
          required
          placeholder="Choose"
          options={form.users}
          value={user ? [user] : []}
          onChange={([next = '']) => {
            setUser(next);
            onPickUser(next);
          }}
        />
      ) : (
        <p className={base.muted}>{form.person}</p>
      )}
      <Picker
        label="Type"
        field
        required
        options={form.types}
        value={type ? [type] : []}
        onChange={([next = '']) => setType(next)}
      />
      <Days {...days} onChange={setDays} />
      {form.companies.length > 1 && (
        <Picker
          label="Company"
          field
          required
          options={form.companies}
          value={company ? [company] : []}
          onChange={([next = '']) => setPicked(next)}
        />
      )}
      <p className={shared.hint}>This sends the application to the supervisors.</p>
    </FormDialog>
  );
};

type EditDialogProps = {
  entry: Entry;
  typeOptions: Option[];
  onSave: (entry: Entry, changes: Change[]) => Promise<void>;
  onClose: () => void;
};

export const EditDialog = ({ entry, typeOptions, onSave, onClose }: EditDialogProps) => {
  const { editable } = entry;
  const [values, setValues] = useState<Record<Field, string>>(() => ({
    from: entry.from,
    to: entry.to,
    type: readField(entry, 'type'),
    comment: entry.comment,
  }));
  const change = (next: Partial<Record<Field, string>>) => setValues(current => ({ ...current, ...next }));
  const changes = getChanges(entry, values);
  const hasDays = editable.from || editable.to;

  return (
    <FormDialog
      title={hasDays || editable.type ? 'Change absence' : 'Comment'}
      submit="Save"
      submitting="Saving…"
      problem={hasDays ? getPeriodProblem(values) : null}
      canSubmit={changes.length > 0}
      onSubmit={() => onSave(entry, changes)}
      onClose={onClose}
    >
      <p className={base.muted}>
        {entry.person} · {entry.type}
        <br />
        {formatDay(entry.from, true)} – {formatDay(entry.to, true)}
      </p>
      {editable.type && (
        <Picker
          label="Type"
          field
          required
          options={
            typeOptions.some(({ value }) => value === entry.typeId)
              ? typeOptions
              : [{ value: entry.typeId, label: entry.type }, ...typeOptions]
          }
          value={values.type ? [values.type] : []}
          onChange={([type = '']) => change({ type })}
        />
      )}
      {hasDays && (
        <Days
          from={values.from}
          to={values.to}
          disabled={{ from: !editable.from, to: !editable.to }}
          onChange={days => change(editable.to ? days : { from: days.from })}
        />
      )}
      {editable.comment && (
        <label className={base.inputField}>
          <span className={base.fieldLabel}>Comment</span>
          <textarea
            rows={4}
            autoFocus={!hasDays}
            value={values.comment}
            onChange={event => change({ comment: event.target.value })}
          />
        </label>
      )}
    </FormDialog>
  );
};
