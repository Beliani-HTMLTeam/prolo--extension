import { useState } from 'react';
import { Icon } from '@iconify/react';
import clsx from 'clsx';
import { toast } from 'sonner';
import base from '@/entrypoints/issue_list.content/list.module.scss';
import { useStored } from '@/entrypoints/start_page.content/hooks';
import { handleButtonBodyUpdate } from '../utils/handleButtonBodyUpdate';
import { addToFamily, newsletterUrl, removeFromFamily } from './api';
import { marketCode } from './FamilyStrip';
import { errorText, type FamilyMember, type Newsletter } from './model';
import { openIssueDialog, useNativeTable, type Mirror } from './native';
import styles from './page.module.scss';

type Tab = 'family' | 'sends' | 'tests' | 'issues' | 'reminders';

type RecordsProps = {
  newsletter: Newsletter;
  dirty: boolean;
  onBusy: (busy: boolean) => void;
  onUpdate: (newsletter: Newsletter) => void;
};

/** Everything that belongs to the newsletter but is not edited in it. */
export const Records = (props: RecordsProps) => {
  const { newsletter } = props;
  const [tab, setTab] = useStored<Tab>('newsEmail.tab', 'family');
  const issues = useNativeTable('issue_logs');
  const reminders = useNativeTable('alarms');

  const sendCount = newsletter.sends.rows.filter(row => row[0]?.span === 1).length;
  const tabs: { value: Tab; label: string; count: number }[] = [
    { value: 'family', label: 'Family', count: newsletter.family.length },
    { value: 'sends', label: 'Sendings', count: sendCount },
    { value: 'tests', label: 'Test emails', count: newsletter.emailLog.length },
    { value: 'issues', label: 'Issues', count: issues.rows.length },
    { value: 'reminders', label: 'Reminders', count: reminders.rows.length },
  ];

  return (
    <section className={styles.records}>
      <div className={styles.toolbar}>
        <div className={base.segments} role="group" aria-label="Records">
          {tabs.map(({ value, label, count }) => (
            <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>
              {label} <span className={styles.count}>{count}</span>
            </button>
          ))}
        </div>
        <span className={styles.grow} />
        {tab === 'issues' && (
          <button type="button" className={base.button} onClick={openIssueDialog}>
            <Icon icon="mdi:plus" width="15" height="15" /> Add to issue log
          </button>
        )}
      </div>

      {tab === 'family' && <Family key={newsletter.id} {...props} />}
      {tab === 'sends' && <Sends newsletter={newsletter} />}
      {tab === 'tests' && <TestEmails newsletter={newsletter} />}
      {tab === 'issues' && <NativeRows mirror={issues} empty="No issues are linked to this newsletter." />}
      {tab === 'reminders' && <NativeRows mirror={reminders} empty="No reminders are set for this newsletter." />}
    </section>
  );
};

const Family = ({ newsletter, dirty, onBusy, onUpdate }: RecordsProps) => {
  const { id, family } = newsletter;
  const [running, setRunning] = useState(false);
  const [newId, setNewId] = useState('');

  const run = async (action: () => Promise<void>) => {
    setRunning(true);
    onBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setRunning(false);
      onBusy(false);
    }
  };

  /** Same request as the "Copy body" button of the classic family table. */
  const copyBody = (member: FamilyMember) => {
    const body = document.querySelector<HTMLTextAreaElement>('td.rightSideBlock textarea[name="body"]')?.value ?? '';
    if (body.trim().length <= 10) {
      toast.error('The body of this newsletter is empty.');
      return;
    }
    if (!window.confirm(`Replace the body of ${member.id} (${marketCode(member)}) with the body of ${id}?`)) return;
    const shopContentId = member.shopContent && new URL(member.shopContent.href).searchParams.get('id');
    void run(async () => {
      await handleButtonBodyUpdate({ campaign_id: member.id, body, shop_content: shopContentId });
      toast.success(`Body sent to ${member.id}. Open it to check.`);
    });
  };

  const remove = (memberId: string) => {
    if (!window.confirm(`Remove ${memberId} from the family? The newsletter itself stays.`)) return;
    void run(async () => {
      onUpdate(await removeFromFamily(id, memberId));
      toast.success(`${memberId} removed from the family`);
    });
  };

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const memberId = newId.trim();
    if (!window.confirm(`Add newsletter ${memberId} to the family of ${id}?`)) return;
    void run(async () => {
      onUpdate(await addToFamily(id, memberId));
      setNewId('');
      toast.success(`${memberId} added to the family`);
    });
  };

  const copyId = (value: string) =>
    navigator.clipboard.writeText(value).then(
      () => toast.success(`${value} copied`),
      () => toast.error('The id could not be copied.'),
    );

  return (
    <>
      <div className={styles.toolbar}>
        <span className={styles.grow} />
        <form className={styles.group} onSubmit={add}>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Newsletter id to add"
            placeholder="Newsletter id"
            value={newId}
            onChange={event => setNewId(event.target.value)}
          />
          <button type="submit" className={base.button} disabled={!/^\d+$/.test(newId.trim()) || running}>
            Add to family
          </button>
        </form>
      </div>
      {family.length === 0 ? (
        <p className={base.empty}>This newsletter has no family.</p>
      ) : (
        <div className={base.tableWrap}>
          <table className={base.table}>
            <thead>
              <tr>
                <th>Newsletter</th>
                <th>Market</th>
                <th>Seller</th>
                <th>Language</th>
                <th>Shop content page</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {family.map(member => {
                const isCurrent = member.id === id;
                return (
                  <tr key={member.id} className={clsx(isCurrent && base.mine)}>
                    <td>
                      {isCurrent ? (
                        <strong>{member.id} (open)</strong>
                      ) : (
                        <a className={base.title} href={newsletterUrl(member.id)}>
                          {member.id}
                        </a>
                      )}
                    </td>
                    <td>{marketCode(member)}</td>
                    <td>{member.seller}</td>
                    <td>{member.lang}</td>
                    <td>
                      {member.shopContent ? (
                        <a href={member.shopContent.href} target="_blank" rel="noreferrer">
                          {member.shopContent.text}
                        </a>
                      ) : (
                        <span className={base.muted}>None</span>
                      )}
                    </td>
                    <td className={base.cellActions}>
                      <div>
                        <button
                          type="button"
                          className={base.iconButton}
                          title={`Copy id ${member.id}`}
                          aria-label={`Copy id ${member.id}`}
                          onClick={() => void copyId(member.id)}
                        >
                          <Icon icon="mdi:content-copy" width="14" height="14" />
                        </button>
                        {!isCurrent && (
                          <button
                            type="button"
                            className={clsx(base.textButton, base.rowAction)}
                            disabled={running}
                            title={`Copy the body of ${id} to ${member.id}`}
                            onClick={() => copyBody(member)}
                          >
                            Copy body
                          </button>
                        )}
                        <button
                          type="button"
                          className={clsx(base.textButton, base.rowAction)}
                          disabled={running || dirty}
                          title={dirty ? 'Save your changes first' : undefined}
                          onClick={() => remove(member.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

const Sends = ({ newsletter: { sends } }: { newsletter: Newsletter }) =>
  sends.rows.length === 0 ? (
    <p className={base.empty}>This newsletter was not sent to customers yet.</p>
  ) : (
    <div className={base.tableWrap}>
      <table className={clsx(base.table, styles.numbers)}>
        <thead>
          <tr>
            {sends.head.map((title, index) => (
              <th key={index}>{title === 'In proceses' ? 'In process' : title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sends.rows.map((row, index) => (
            <tr key={index} className={clsx(row[0]?.span > 1 && styles.total)}>
              {row.map(({ text, href, span }, cell) => (
                <td key={cell} colSpan={span}>
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer">
                      {text}
                    </a>
                  ) : (
                    text
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

const TestEmails = ({ newsletter: { emailLog } }: { newsletter: Newsletter }) =>
  emailLog.length === 0 ? (
    <p className={base.empty}>No test emails were sent yet.</p>
  ) : (
    <div className={base.tableWrap}>
      <table className={base.table}>
        <thead>
          <tr>
            <th>Date</th>
            <th>To</th>
            <th>From</th>
            <th>SMTP server</th>
          </tr>
        </thead>
        <tbody>
          {emailLog.map(({ date, to, from, server }, index) => (
            <tr key={index}>
              <td className={base.cellDate}>{date}</td>
              <td>{to}</td>
              <td>{from}</td>
              <td>{server}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

const NativeRows = ({ mirror: { head, rows }, empty }: { mirror: Mirror; empty: string }) =>
  rows.length === 0 ? (
    <p className={base.empty}>{empty}</p>
  ) : (
    <div className={base.tableWrap}>
      <table className={base.table}>
        <thead>
          <tr>
            {head.map((title, index) => (
              <th key={index}>{title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map(({ text, href, press }, cell) => (
                <td key={cell}>
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer">
                      {text || 'Open'}
                    </a>
                  ) : (
                    press.length === 0 && text
                  )}
                  {press.map(({ label, run }, button) => (
                    <button key={button} type="button" className={base.textButton} onClick={run}>
                      {label}
                    </button>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
