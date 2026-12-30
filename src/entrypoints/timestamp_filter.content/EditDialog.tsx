import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import type { Option } from '@/entrypoints/issue_list.content/options';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import { errorText, formatDay, formatDuration, parseDuration, type EventItem, type Stamp } from './model';
import type { Edit } from './StampTable';
import styles from './timestamps.module.scss';

export type Change =
  | { kind: 'time'; value: string }
  | { kind: 'comment'; value: string }
  | { kind: 'event'; value: string }
  | { kind: 'eventTime'; value: string };

type EditDialogProps = {
  edit: Edit;
  needsRequest: boolean;
  eventOptions: Option[];
  /** Resolves when the change is on the server; throws with the reason it is not. */
  onSave: (edit: Edit, change: Change) => Promise<void>;
  onClose: () => void;
};

const TITLES = { comment: 'Comment', event: 'Event' };

export const EditDialog = ({ edit, needsRequest, eventOptions, onSave, onClose }: EditDialogProps) => {
  const { stamp } = edit;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => dialogRef.current?.showModal(), []);

  const isRequest = edit.kind === 'time' && needsRequest;
  const initial = getInitial(edit);
  const [value, setValue] = useState(initial);
  const [eventTime, setEventTime] = useState(() => readEventTime(edit));

  const change = getChange(edit, value, initial, eventTime);
  const problem = edit.kind === 'time' ? getTimeProblem(edit.field, stamp, value) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!change || problem || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(edit, change);
      onClose();
    } catch (reason) {
      setError(errorText(reason));
      setSaving(false);
    }
  };

  const title = edit.kind === 'time' ? (edit.field === 'time_from' ? 'Start time' : 'End time') : TITLES[edit.kind];
  const supervisors = [...new Set([stamp.supervisors.direct, stamp.supervisors.main])].filter(Boolean).join(', ');

  return (
    <dialog
      ref={dialogRef}
      className={clsx(base.dialog, styles.dialog)}
      aria-label={title}
      onCancel={event => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <form onSubmit={event => void submit(event)}>
        <header>
          <h2>{title}</h2>
          <button type="button" className={base.iconButton} aria-label="Close" disabled={saving} onClick={onClose}>
            <Icon icon="mdi:close" width="18" height="18" />
          </button>
        </header>

        <div className={base.dialogBody}>
          <p className={base.muted}>
            {stamp.weekday}, {formatDay(stamp.from.date, true)} · {stamp.person}
            <br />
            {stamp.from.time} – {stamp.to.time || 'still open'}
          </p>

          {edit.kind === 'time' && (
            <label className={base.inputField}>
              <span className={base.fieldLabel}>New time</span>
              <input
                type="time"
                step={1}
                autoFocus
                required
                value={value}
                onChange={event => setValue(event.target.value)}
              />
            </label>
          )}
          {edit.kind === 'comment' && (
            <label className={base.inputField}>
              <span className={base.fieldLabel}>Comment</span>
              <textarea rows={4} autoFocus value={value} onChange={event => setValue(event.target.value)} />
            </label>
          )}
          {edit.kind === 'event' && (
            <>
              <Picker
                label="Event"
                field
                placeholder="No event"
                disabled={!edit.event.canEdit}
                options={
                  edit.event.value && !eventOptions.some(option => option.value === edit.event.value)
                    ? [{ value: edit.event.value, label: edit.event.label }, ...eventOptions]
                    : eventOptions
                }
                value={value ? [value] : []}
                onChange={([next = '']) => setValue(next)}
              />
              {edit.event.canEditTime && value === initial ? (
                <EventTime value={eventTime} onChange={setEventTime} />
              ) : (
                value !== initial && <p className={base.muted}>The time comes with the event, save it first.</p>
              )}
            </>
          )}

          {isRequest && (
            <p className={styles.hint}>
              This does not change the time yet: it sends a request to your supervisor
              {supervisors && ` (${supervisors})`}.
            </p>
          )}
        </div>

        <footer>
          <p role={error || problem ? 'alert' : undefined} className={base.errorText}>
            {error ?? problem}
          </p>
          <button type="button" className={base.button} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={base.primaryButton} disabled={saving || !change || !!problem}>
            {isRequest ? (saving ? 'Sending…' : 'Send request') : saving ? 'Saving…' : 'Save'}
          </button>
        </footer>
      </form>
    </dialog>
  );
};

function getInitial(edit: Edit): string {
  if (edit.kind === 'time') return (edit.field === 'time_from' ? edit.stamp.from : edit.stamp.to).time;
  return edit.kind === 'comment' ? edit.stamp.comment : edit.event.value;
}

type SignedTime = { sign: '+' | '-'; time: string };

const readEventTime = (edit: Edit): SignedTime => toSignedTime(edit.kind === 'event' ? edit.event : null);
const toSignedTime = (event: EventItem | null): SignedTime => ({
  sign: event?.time.startsWith('-') ? '-' : '+',
  time: event?.time.replace(/^[+-]/, '') || '00:00:00',
});

/** `08:00` → `08:00:00`: the browser leaves out zero seconds. */
const withSeconds = (time: string) => (/^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time);

/** null when there is nothing to save. */
function getChange(edit: Edit, value: string, initial: string, eventTime: SignedTime): Change | null {
  if (edit.kind === 'time') {
    const time = withSeconds(value);
    return time && time !== initial ? { kind: 'time', value: time } : null;
  }
  if (value.trim() !== initial.trim()) return { kind: edit.kind, value: value.trim() };
  if (edit.kind !== 'event' || !edit.event.canEditTime) return null;
  const seconds = parseDuration(eventTime.time);
  const before = parseDuration(edit.event.time);
  const next = seconds === null ? null : eventTime.sign === '-' ? -seconds : seconds;
  if (seconds === null || next === before) return null;
  return { kind: 'eventTime', value: eventTime.sign + formatDuration(seconds) };
}

/** Only for stamps within one day: a night shift ends on the next one. */
function getTimeProblem(field: 'time_from' | 'time_to', { from, to }: Stamp, value: string): string | null {
  if (!value || !from.time || !to.time || from.date !== to.date) return null;
  const time = withSeconds(value);
  const [start, end] = field === 'time_from' ? [time, to.time] : [from.time, time];
  return start < end ? null : 'The start must be before the end.';
}

const EventTime = ({ value, onChange }: { value: SignedTime; onChange: (value: SignedTime) => void }) => (
  <div className={styles.eventTime}>
    <select
      aria-label="Add or deduct"
      value={value.sign}
      onChange={event => onChange({ ...value, sign: event.target.value === '-' ? '-' : '+' })}
    >
      <option value="+">Add</option>
      <option value="-">Deduct</option>
    </select>
    <input
      type="text"
      inputMode="numeric"
      aria-label="Time of the event, hours, minutes and seconds"
      placeholder="00:15:00"
      pattern="\d+:[0-5]\d(:[0-5]\d)?"
      value={value.time}
      onChange={event => onChange({ ...value, time: event.target.value })}
    />
  </div>
);
