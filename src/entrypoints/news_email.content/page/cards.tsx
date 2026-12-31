import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Picker } from '@/entrypoints/issue_list.content/Picker';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { config } from '@/config/prolo';
import { createFamily, createShopContent } from './api';
import {
  CHDE_SELLER,
  errorText,
  getFamilyWarning,
  withSeconds,
  type DetailField,
  type Draft,
  type Fields,
  type Link,
  type Newsletter,
} from './model';
import { changeReminder, copyDetailsToFamily, getReminder, saveDetail } from './native';
import styles from './page.module.scss';

const Stamp = ({ stamp }: { stamp: Link | null }) =>
  stamp && (
    <a className={styles.stamp} href={stamp.href} target="_blank" rel="noreferrer" title="Open the change log">
      {stamp.text}
    </a>
  );

type UpdateProps = { onBusy: (busy: boolean) => void; onUpdate: (newsletter: Newsletter) => void };

/** Saves by itself, like the native field, a moment after the last pick. */
const DetailPicker = ({ id, field, onBusy, onUpdate }: { id: string; field: DetailField } & UpdateProps) => {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const save = async (value: string[]) => {
    setSaving(true);
    try {
      onUpdate(await saveDetail(id, field.name, value));
      toast.success(`${field.label} saved`);
    } catch (error) {
      toast.error(`${field.label}: ${errorText(error)}`);
    } finally {
      setPicked(null);
      setSaving(false);
      onBusy(false);
    }
  };

  const value = picked ?? field.value;
  return (
    <div>
      <Picker
        label={saving ? `${field.label} (saving…)` : field.label}
        field
        multi
        placeholder="None"
        disabled={saving}
        options={field.options}
        value={value}
        onChange={next => {
          setPicked(next);
          onBusy(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void save(next), 1200);
        }}
      />
      {value.length > 1 && (
        <div className={base.tags}>
          {value.map(item => (
            <span key={item} className={base.moreTags}>
              {field.options.find(option => option.value === item)?.label ?? item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

type DetailsCardProps = {
  newsletter: Newsletter;
  fields: Fields;
  dirty: boolean;
  onChange: (draft: Draft) => void;
} & UpdateProps;

export const DetailsCard = ({ newsletter, fields, dirty, onChange, onBusy, onUpdate }: DetailsCardProps) => {
  const [creating, setCreating] = useState(false);
  const [withPages, setWithPages] = useState(false);
  const { id, options, details, family } = newsletter;

  const pickShopContent = ([value = '']: string[]) => {
    const page = options.shopContent.find(option => option.value === value);
    // like the native page: the dates are those of the picked page
    onChange({
      shopContentId: value,
      activateDate: page?.activateDate ?? '',
      activateTime: page?.activateTime ?? '',
      deactivateDate: page?.deactivateDate ?? '',
      deactivateTime: page?.deactivateTime ?? '',
    });
  };

  const create = async (question: string, run: () => Promise<string | null>) => {
    if (!window.confirm(question)) return;
    setCreating(true);
    onBusy(true);
    try {
      const target = await run();
      onBusy(false);
      // the new pages change most of this page; after `onBusy` is rendered, so that the browser does not ask
      setTimeout(() => (target ? window.location.assign(target) : window.location.reload()), 50);
    } catch (error) {
      toast.error(errorText(error));
      setCreating(false);
      onBusy(false);
    }
  };

  const createWholeFamily = async () => {
    const { newsletter: created, target } = await createFamily(id, withPages);
    const warning = getFamilyWarning(created.family, withPages);
    // the page is loaded again right after: a toast would be gone
    if (warning) window.alert(warning);
    return target;
  };
  const familyQuestion = [
    `Create the newsletter family of ${id}${withPages ? ' with shop content pages' : ''}?`,
    'This adds a newsletter for every other market and can take a minute.',
    !newsletter.fields.seller && `The seller of ${id} is set to ${CHDE_SELLER} (CHDE).`,
    family.length > 1 && `It already has a family of ${family.length} newsletters.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const shopContentHref = `${config.paths.shopContent}?id=${fields.shopContentId}&shop_id=${newsletter.shopId}`;
  const saveFirst = dirty ? 'Save your changes first' : undefined;
  const dates = [
    { label: 'Active from', date: 'activateDate', time: 'activateTime', stamp: newsletter.activateBy },
    { label: 'Active until', date: 'deactivateDate', time: 'deactivateTime', stamp: newsletter.deactivateBy },
  ] as const;

  return (
    <section className={styles.card}>
      <h2>Details</h2>
      {!newsletter.sellerLocked && (
        <Picker
          label="Seller"
          field
          placeholder="Choose a seller"
          options={options.sellers}
          value={fields.seller ? [fields.seller] : []}
          onChange={([seller = '']) => onChange({ seller })}
        />
      )}
      {details.map(field => (
        <DetailPicker key={field.name} id={id} field={field} onBusy={onBusy} onUpdate={onUpdate} />
      ))}
      {details.length > 0 && family.length > 1 && (
        <button
          type="button"
          className={base.textButton}
          onClick={() => {
            const question = `Copy the ${details.map(({ label }) => label).join(', ')} of ${id} to the whole family?`;
            if (window.confirm(`${question}\n\nThe values of the other newsletters are replaced.`)) {
              if (!copyDetailsToFamily()) toast.error('The button is not on the page any more. Reload it.');
            }
          }}
        >
          Copy to the family
        </button>
      )}

      <div className={base.withButton}>
        <Picker
          label="Shop content page"
          field
          placeholder="None"
          options={options.shopContent}
          value={fields.shopContentId ? [fields.shopContentId] : []}
          onChange={pickShopContent}
        />
        {fields.shopContentId ? (
          <a className={base.button} href={shopContentHref} target="_blank" rel="noreferrer">
            Open
          </a>
        ) : (
          <button
            type="button"
            className={base.button}
            disabled={creating || dirty}
            title={saveFirst}
            onClick={() =>
              void create(`Create a new shop content page for newsletter ${id}?`, () => createShopContent(id))
            }
          >
            Create
          </button>
        )}
      </div>

      {fields.shopContentId &&
        dates.map(({ label, date, time, stamp }) => (
          <fieldset key={date} className={styles.moment}>
            <legend className={base.fieldLabel}>{label}</legend>
            <input
              type="date"
              aria-label={`${label}: date`}
              value={fields[date]}
              onChange={event => onChange({ [date]: event.target.value })}
            />
            <input
              type="time"
              step="1"
              aria-label={`${label}: time`}
              value={fields[time]}
              onChange={event => onChange({ [time]: withSeconds(event.target.value) })}
            />
            <Stamp stamp={stamp} />
          </fieldset>
        ))}

      <label className={base.inputField}>
        <span className={base.fieldLabel}>Language</span>
        <select value={fields.lang} onChange={event => onChange({ lang: event.target.value })}>
          <option value="">---</option>
          {options.langs.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      {newsletter.canCreateFamily && (
        <div className={styles.group}>
          <span className={base.fieldLabel}>Newsletter family</span>
          <label className={base.checkbox}>
            <input
              type="checkbox"
              checked={withPages}
              disabled={creating}
              onChange={event => setWithPages(event.target.checked)}
            />
            With shop content pages
          </label>
          <button
            type="button"
            className={base.button}
            disabled={creating || dirty}
            title={saveFirst}
            onClick={() => void create(familyQuestion, createWholeFamily)}
          >
            {creating ? 'Creating…' : 'Create newsletter family'}
          </button>
          {dirty ? (
            <p className={base.muted}>Save your changes first.</p>
          ) : (
            !newsletter.fields.seller && (
              <p className={base.muted}>Without a seller, this newsletter becomes the CHDE one ({CHDE_SELLER}).</p>
            )
          )}
        </div>
      )}
    </section>
  );
};

type DeliveryCardProps = { newsletter: Newsletter; fields: Fields; onChange: (draft: Draft) => void };

export const DeliveryCard = ({ newsletter, fields, onChange }: DeliveryCardProps) => (
  <section className={styles.card}>
    <h2>Delivery</h2>
    <div>
      <Picker
        label="SMTP servers"
        field
        multi
        placeholder="None"
        options={newsletter.options.smtp}
        value={fields.smtpIds}
        onChange={smtpIds => onChange({ smtpIds })}
      />
      {fields.smtpIds.length > 1 && (
        <div className={base.tags}>
          {fields.smtpIds.map(server => (
            <span key={server} className={base.moreTags}>
              {newsletter.options.smtp.find(({ value }) => value === server)?.label ?? server}
            </span>
          ))}
        </div>
      )}
    </div>
    <label className={base.inputField}>
      <span className={base.fieldLabel}>Delay</span>
      <input
        type="text"
        inputMode="numeric"
        value={fields.delay}
        onChange={event => onChange({ delay: event.target.value })}
      />
    </label>
    <details className={styles.more} open={!!(newsletter.fields.smsBody || newsletter.fields.smsGate) || undefined}>
      <summary>SMS</summary>
      <label className={base.inputField}>
        <span className={base.fieldLabel}>Text</span>
        <textarea rows={3} value={fields.smsBody} onChange={event => onChange({ smsBody: event.target.value })} />
      </label>
      <p className={base.counter}>{[...fields.smsBody].length} characters</p>
      <label className={base.inputField}>
        <span className={base.fieldLabel}>Gateway</span>
        <select value={fields.smsGate} onChange={event => onChange({ smsGate: event.target.value })}>
          <option value="">---</option>
          {newsletter.options.smsGates.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </details>
  </section>
);

export const DocumentsCard = ({ newsletter: { documents, addDocumentHref } }: { newsletter: Newsletter }) =>
  addDocumentHref && (
    <section className={styles.card}>
      <div className={styles.toolbar}>
        <h2 className={styles.grow}>Documents</h2>
        <a className={base.textButton} href={addDocumentHref} target="_blank" rel="noreferrer">
          Add
        </a>
      </div>
      {documents.length > 0 ? (
        <ul className={styles.list}>
          {documents.map(({ text, href }) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noreferrer">
                {text}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className={base.muted}>None</p>
      )}
    </section>
  );

export const ReminderCard = () => {
  const [initial] = useState(getReminder);
  const [status, setStatus] = useState(initial.status);
  const [date, setDate] = useState(initial.date);
  const [comment, setComment] = useState(initial.comment);
  const [busy, setBusy] = useState(false);
  if (!initial.available) return null;

  const isOff = /^off$/i.test(status) || status === '';
  const run = async (next: { date: string; comment: string } | null) => {
    setBusy(true);
    try {
      const after = await changeReminder(next);
      setStatus(after);
      const worked = next ? !/^off$/i.test(after) && after !== '' : /^off$/i.test(after) || after === '';
      if (worked) toast.success(next ? 'Reminder set' : 'Reminder removed');
      else toast.error('The page did not confirm the reminder. Check it on the classic page.');
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.card}>
      <details className={styles.more} open={!isOff || undefined}>
        <summary>Reminder{isOff ? '' : `: ${status}`}</summary>
        <label className={base.inputField}>
          <span className={base.fieldLabel}>Remind me on</span>
          <input type="date" value={date} onChange={event => setDate(event.target.value)} />
        </label>
        <label className={base.inputField}>
          <span className={base.fieldLabel}>Comment</span>
          <textarea rows={2} value={comment} onChange={event => setComment(event.target.value)} />
        </label>
        <div className={styles.group}>
          <button
            type="button"
            className={base.button}
            disabled={busy || !date}
            title={date ? undefined : 'Choose a date first'}
            onClick={() => void run({ date, comment })}
          >
            Set reminder
          </button>
          {!isOff && (
            <button type="button" className={base.textButton} disabled={busy} onClick={() => void run(null)}>
              Remove
            </button>
          )}
        </div>
      </details>
    </section>
  );
};
