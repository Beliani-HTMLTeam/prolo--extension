import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { createIssue, fetchTagsWithRequiredFields } from './api';
import { useBoardColumns, type CoreOptions } from './hooks';
import { Picker } from './Picker';
import styles from './list.module.scss';

/** `issue_subject_signs_limit` of the server settings. */
const SUBJECT_LIMIT = 300;

type NewIssueDialogProps = {
  core: CoreOptions;
  username: string;
  boardId: string;
  onClose: () => void;
  /** `id` is null when the issue was added but its number could not be read. */
  onCreated: (id: string | null) => void;
  onClassic: () => void;
};

export const NewIssueDialog = ({ core, username, boardId, onClose, onCreated, onClassic }: NewIssueDialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [subject, setSubject] = useState('');
  const [solver, setSolver] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [board, setBoard] = useState<string[]>(boardId ? [boardId] : []);
  const [column, setColumn] = useState<string[]>([]);
  const [specialTags, setSpecialTags] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const columns = useBoardColumns(board[0]);

  useEffect(() => {
    dialogRef.current?.showModal();
    // without this list the server still checks the fields itself
    fetchTagsWithRequiredFields().then(setSpecialTags, () => undefined);
  }, []);

  const needsClassic = tags.filter(id => specialTags.has(id));
  const missing = [
    !subject.trim() && 'a subject',
    solver.length === 0 && 'a solving user',
    tags.length === 0 && 'a tag',
    board.length > 0 && column.length === 0 && 'a column',
  ].filter(Boolean);
  const canSave = missing.length === 0 && needsClassic.length === 0 && !saving;

  const requestClose = () => {
    if (saving) return;
    if (subject.trim() && !window.confirm('Close and discard the new issue?')) return;
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const id = await createIssue(
        {
          subject: subject.trim(),
          solver: solver[0],
          departmentId: core.users.find(user => user.value === solver[0])?.departmentId ?? '',
          tagIds: tags,
          boardId: board[0] ?? '',
          columnId: column[0] ?? '',
        },
        username,
      );
      onCreated(id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label="New issue"
      onCancel={event => {
        event.preventDefault();
        requestClose();
      }}
    >
      <form onSubmit={event => void submit(event)}>
        <header>
          <h2>New issue</h2>
          <button type="button" className={styles.iconButton} aria-label="Close" onClick={requestClose}>
            <Icon icon="mdi:close" width="18" height="18" />
          </button>
        </header>

        <div className={styles.dialogBody}>
          <label className={styles.inputField}>
            <span className={styles.fieldLabel}>
              Subject <span aria-hidden="true">*</span>
            </span>
            <textarea
              rows={3}
              autoFocus
              required
              maxLength={SUBJECT_LIMIT}
              value={subject}
              onChange={event => setSubject(event.target.value)}
            />
            <span className={styles.counter}>
              {subject.length}/{SUBJECT_LIMIT}
            </span>
          </label>

          <div className={styles.withButton}>
            <Picker
              label="Solving user"
              field
              required
              placeholder="Choose a person"
              options={core.users}
              value={solver}
              onChange={setSolver}
            />
            <button type="button" className={styles.button} onClick={() => setSolver([username])}>
              Me
            </button>
          </div>

          <Picker
            label="Tags"
            field
            multi
            required
            placeholder="Choose at least one tag"
            options={core.tags}
            value={tags}
            onChange={setTags}
          />
          {needsClassic.length > 0 && (
            <p className={styles.notice}>
              {needsClassic.map(id => core.tags.find(({ value }) => value === id)?.label ?? id).join(', ')} has
              mandatory extra fields.{' '}
              <button type="button" className={styles.textButton} onClick={onClassic}>
                Add it on the classic page
              </button>
            </p>
          )}

          <div className={styles.pair}>
            <Picker
              label="Board"
              field
              placeholder="No board"
              options={core.boards}
              value={board}
              onChange={value => {
                setBoard(value);
                setColumn([]);
              }}
            />
            <Picker
              label="Column"
              field
              placeholder={board.length > 0 ? 'Choose a column' : 'Choose a board first'}
              disabled={board.length === 0}
              options={columns?.map(({ id, name }) => ({ value: id, label: name }))}
              value={column}
              onChange={setColumn}
            />
          </div>
        </div>

        <footer>
          <p role={error ? 'alert' : undefined} className={error ? styles.errorText : styles.muted}>
            {error ?? (missing.length > 0 ? `Add ${missing.join(', ')}.` : '')}
          </p>
          <button type="button" className={styles.button} disabled={saving} onClick={requestClose}>
            Cancel
          </button>
          <button type="submit" className={styles.primaryButton} disabled={!canSave}>
            {saving ? 'Adding…' : 'Add issue'}
          </button>
        </footer>
      </form>
    </dialog>
  );
};
