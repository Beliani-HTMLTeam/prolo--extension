import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import {
  extractEmailFromValue,
  getUserEmail,
  parseCustomerIdFromValue,
  searchCustomers,
  SEND_TO_USERS,
  type CustomerOption,
} from '../utils/sendTest';
import { sendTestEmail, sendTestSms } from './api';
import { errorText, type Newsletter } from './model';
import styles from './page.module.scss';

const MIN_QUERY = 2;

type SendTestCardProps = {
  newsletter: Newsletter;
  dirty: boolean;
  editorTouched: boolean;
  onBusy: (busy: boolean) => void;
  onUpdate: (newsletter: Newsletter) => void;
};

export const SendTestCard = ({ newsletter, dirty, editorTouched, onBusy, onUpdate }: SendTestCardProps) => {
  const { id } = newsletter;
  const [ownEmail] = useState(getUserEmail);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<CustomerOption[] | null>(null);
  const [shopId, setShopId] = useState('');
  const [phone, setPhone] = useState('');
  const [sendingTo, setSendingTo] = useState<string | null>(null);

  useEffect(() => {
    const text = query.trim();
    setFound(null);
    if (text.length < MIN_QUERY) return;
    let active = true;
    const timer = setTimeout(() => {
      searchCustomers(text).then(
        customers => active && setFound(customers),
        () => active && setFound([]),
      );
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const blocked = dirty || editorTouched || sendingTo !== null;

  const run = async (to: string, send: () => Promise<void>) => {
    setSendingTo(to);
    onBusy(true);
    try {
      await send();
    } catch (error) {
      toast.error(`Test to ${to} not confirmed. ${errorText(error)}`);
    } finally {
      setSendingTo(null);
      onBusy(false);
    }
  };

  const sendEmail = (email: string, findId: () => Promise<string>) =>
    run(email, async () => {
      const result = await sendTestEmail(id, await findId(), shopId);
      onUpdate(result.newsletter);
      if (result.logged) toast.success(`Test sent to ${email}`);
      else toast.warning(`Sent, but the email protocol has no entry for ${email} yet. Refresh in a moment.`);
    });

  const findOwnId = async () => {
    const email = (ownEmail ?? '').toLowerCase();
    const own = (await searchCustomers(email)).find(({ title }) => title.toLowerCase().includes(email));
    if (!own) throw new Error('No customer has your email address.');
    return own.id;
  };

  const confirmEmail = (email: string, customerId: string) => {
    if (window.confirm(`Send test newsletter ${id} to ${email}?`)) void sendEmail(email, async () => customerId);
  };

  return (
    <section className={styles.card}>
      <h2>Send test</h2>
      {dirty && <p className={base.muted}>Tests are sent from the saved newsletter. Save your changes first.</p>}
      {editorTouched && (
        <p className={base.muted}>The body was edited but not saved. Press “Update body” under the editor first.</p>
      )}
      <div className={styles.group}>
        {ownEmail && (
          <button
            type="button"
            className={base.button}
            disabled={blocked}
            title={`Send to ${ownEmail}`}
            onClick={() => void sendEmail(ownEmail, findOwnId)}
          >
            Send to me
          </button>
        )}
        <select
          className={styles.grow}
          aria-label="Send to a colleague"
          value=""
          disabled={blocked}
          onChange={event => {
            const { value } = event.target;
            if (value) confirmEmail(extractEmailFromValue(value), parseCustomerIdFromValue(value));
          }}
        >
          <option value="">Send to a colleague…</option>
          {Object.entries(SEND_TO_USERS).map(([group, users]) => (
            <optgroup key={group} label={group}>
              {Object.values(users).map(value => (
                <option key={value} value={value}>
                  {extractEmailFromValue(value)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <label className={base.inputField}>
        <span className={base.fieldLabel}>Another customer</span>
        <input
          type="search"
          autoComplete="off"
          placeholder="Name or email"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
      </label>
      {query.trim().length >= MIN_QUERY && (
        <div aria-live="polite">
          {found === null && <p className={base.muted}>Searching…</p>}
          {found?.length === 0 && <p className={base.muted}>No customer found</p>}
          {found && found.length > 0 && (
            <ul className={styles.results}>
              {found.map(({ id: customerId, title }) => (
                <li key={customerId}>
                  <button type="button" disabled={blocked} onClick={() => confirmEmail(title, customerId)}>
                    {title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {sendingTo && (
        <p className={base.muted} role="status">
          Sending to {sendingTo}…
        </p>
      )}

      <details className={styles.more}>
        <summary>Shop and SMS test</summary>
        <label className={base.inputField}>
          <span className={base.fieldLabel}>Send as shop</span>
          <select value={shopId} onChange={event => setShopId(event.target.value)}>
            <option value="">Default</option>
            {newsletter.options.testShops.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className={base.withButton}>
          <label className={`${base.inputField} ${styles.grow}`}>
            <span className={base.fieldLabel}>Test SMS to</span>
            <input
              type="tel"
              placeholder="Phone number"
              value={phone}
              onChange={event => setPhone(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={base.button}
            disabled={blocked || !phone.trim() || !newsletter.fields.smsBody.trim()}
            title={newsletter.fields.smsBody.trim() ? undefined : 'The newsletter has no SMS text'}
            onClick={() => {
              const number = phone.trim();
              if (!window.confirm(`Send the test SMS of newsletter ${id} to ${number}?`)) return;
              void run(number, async () => {
                onUpdate(await sendTestSms(id, number, shopId));
                toast.success(`Test SMS handed over for ${number}`);
              });
            }}
          >
            Send
          </button>
        </div>
      </details>
    </section>
  );
};
