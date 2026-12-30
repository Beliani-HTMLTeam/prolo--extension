import pLimit from 'p-limit';
import { config } from '@/config/prolo';
import { minifyBody } from './native';
import {
  cleanDraft,
  errorText,
  getConflicts,
  isSame,
  type Draft,
  type FieldKey,
  type Fields,
  type Newsletter,
} from './model';
import { findForm, parseNewsletter } from './parse';

/**
 * The page has no API: everything goes through its form. A full save sends every field of the form, so it always starts
 * from a fresh copy of the page (never from what this tab loaded earlier) and is read back afterwards, because the
 * server answers 200 in any case.
 */

const PAGE = `${window.location.origin}${config.paths.newsEmail}`;
export const newsletterUrl = (id: string) => `${PAGE}?id=${encodeURIComponent(id)}`;

type Loaded = { newsletter: Newsletter; doc: Document; form: HTMLFormElement };

async function load(id: string): Promise<Loaded> {
  const response = await fetch(newsletterUrl(id), { credentials: 'include', cache: 'no-store' });
  if (!response.ok) throw new Error(`The server answered ${response.status}. Try again.`);
  const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  const newsletter = parseNewsletter(doc);
  const form = findForm(doc);
  if (!newsletter || !form || newsletter.id !== id) {
    throw new Error('The newsletter could not be loaded. You may be logged out: open the page again.');
  }
  return { newsletter, doc, form };
}

export const fetchNewsletter = async (id: string): Promise<Newsletter> => (await load(id)).newsletter;

async function post(data: FormData, id: string): Promise<Response> {
  const response = await fetch(PAGE, {
    method: 'POST',
    body: data,
    credentials: 'include',
    referrer: newsletterUrl(id),
    referrerPolicy: 'strict-origin-when-cross-origin',
  });
  if (!response.ok) throw new Error(`The server answered ${response.status}. Try again.`);
  return response;
}

/** Same request as the "Update body" button of the other newsletter tools. */
async function postBody(id: string, body: string, shopContentId: string): Promise<void> {
  const data = new FormData();
  data.append('update_body', 'Update body');
  data.append('body', body);
  data.append('id', id);
  data.append('deleted_doc', '0');
  data.append('shop_content_id', shopContentId);
  await post(data, id);
}

const FORM_NAMES: Record<Exclude<FieldKey, 'smtpIds'>, string> = {
  seller: 'seller',
  subject: 'subject',
  body: 'body',
  shopContentId: 'shop_content_id',
  activateDate: 'activate_from_date',
  activateTime: 'activate_from_time',
  deactivateDate: 'deactivate_from_date',
  deactivateTime: 'deactivate_from_time',
  lang: 'lang',
  delay: 'delay',
  smsBody: 'sms_body',
  smsGate: 'sms_gate',
};

function buildForm(form: HTMLFormElement, button: string, draft: Draft = {}): FormData {
  const data = new FormData(form);
  for (const [key, value] of Object.entries(draft) as [FieldKey, Fields[FieldKey]][]) {
    if (key === 'smtpIds') {
      data.delete('smtp_id[]');
      for (const server of value as string[]) data.append('smtp_id[]', server);
    } else {
      data.set(FORM_NAMES[key], value as string);
    }
  }
  data.set(button, form.querySelector<HTMLInputElement>(`input[name="${button}"]`)?.value || '1');
  return data;
}

export type SaveResult =
  | { status: 'saved'; newsletter: Newsletter; unsaved: FieldKey[] }
  | { status: 'conflict'; newsletter: Newsletter; keys: FieldKey[] };

/** Saves the draft. `base` is the version the draft was made on; a conflict is reported before anything is sent. */
export async function saveNewsletter(base: Newsletter, draft: Draft, overwrite = false): Promise<SaveResult> {
  const { id } = base;
  const latest = await load(id);
  const conflicts = getConflicts(base.fields, latest.newsletter.fields, draft);
  if (conflicts.length > 0 && !overwrite) {
    return { status: 'conflict', newsletter: latest.newsletter, keys: conflicts };
  }

  const changes = cleanDraft(latest.newsletter.fields, draft);
  if (changes.body !== undefined) changes.body = minifyBody(changes.body);
  const { body, ...others } = changes;

  if (Object.keys(others).length > 0) await post(buildForm(latest.form, 'update', changes), id);
  if (body !== undefined) {
    await postBody(id, body, changes.shopContentId ?? latest.newsletter.fields.shopContentId);
  }

  const saved = await fetchNewsletter(id);
  const unsaved = (Object.keys(changes) as FieldKey[]).filter(key => !isSame(changes[key]!, saved.fields[key]));
  return { status: 'saved', newsletter: saved, unsaved };
}

export type SendResult = { newsletter: Newsletter; logged: boolean };

/** Sends the saved newsletter. The email protocol tells whether it went out. */
export async function sendTestEmail(id: string, customerId: string, shopId: string): Promise<SendResult> {
  const { form, newsletter: before } = await load(id);
  const data = buildForm(form, 'sendtest');
  data.set('test_customer_id', customerId);
  data.set('shop_id', shopId);
  await post(data, id);
  const newsletter = await fetchNewsletter(id);
  return { newsletter, logged: newsletter.emailLog.length > before.emailLog.length };
}

export async function sendTestSms(id: string, phone: string, shopId: string): Promise<Newsletter> {
  const { form } = await load(id);
  const data = buildForm(form, 'sendtest_sms');
  data.set('test_customer_phone', phone);
  data.set('shop_id', shopId);
  await post(data, id);
  return fetchNewsletter(id);
}

/** Buttons that create something. Returns the address to open when the server leads to another page. */
async function pressButton(id: string, button: string, extra: Record<string, string> = {}): Promise<string | null> {
  const { form } = await load(id);
  const data = buildForm(form, button);
  for (const [name, value] of Object.entries(extra)) data.set(name, value);
  const { redirected, url } = await post(data, id);
  if (!redirected) return null;
  const target = new URL(url);
  const isHere = target.pathname === config.paths.newsEmail && target.searchParams.get('id') === id;
  return isHere ? null : url;
}

export const createShopContent = (id: string) => pressButton(id, 'create_shop_content');
export const createFamily = (id: string, withShopContent: boolean) =>
  pressButton(id, 'add_newsletter_family', withShopContent ? { with_shop_content_pages: '1' } : {});

export async function removeFromFamily(id: string, memberId: string): Promise<Newsletter> {
  const { doc } = await load(id);
  const form = Array.from(doc.querySelectorAll<HTMLInputElement>('input[name="remove_newsletter_from_family"]'))
    .map(input => input.closest('form'))
    .find(item => item?.querySelector('a[href*="news_email.php?id="]')?.textContent?.trim() === memberId);
  if (!form) throw new Error(`${memberId} is not in this family any more. Refresh the page.`);
  await post(new FormData(form), id);
  const newsletter = await fetchNewsletter(id);
  if (newsletter.family.some(member => member.id === memberId)) throw new Error(`${memberId} was not removed.`);
  return newsletter;
}

export async function addToFamily(id: string, memberId: string): Promise<Newsletter> {
  const { doc } = await load(id);
  const form = doc.querySelector<HTMLInputElement>('input[name="newsletter_ids_to_family"]')?.closest('form');
  if (!form) throw new Error('This newsletter has no family to add to.');
  const data = new FormData(form);
  data.set('newsletter_ids_to_family', memberId);
  data.set('add_newsletter_to_family', '');
  await post(data, id);
  const newsletter = await fetchNewsletter(id);
  if (!newsletter.family.some(member => member.id === memberId)) throw new Error(`${memberId} was not added.`);
  return newsletter;
}

export type CopyResult = { id: string; error: string | null };

const copyLimit = pLimit(3);

/** Copies the body to other newsletters and reads each one back. */
export const copyBody = (body: string, ids: readonly string[], onDone: (result: CopyResult) => void) =>
  Promise.all(
    ids.map(id =>
      copyLimit(async () => {
        let error: string | null = null;
        try {
          const target = await fetchNewsletter(id);
          await postBody(id, body, target.fields.shopContentId);
          if (!isSame((await fetchNewsletter(id)).fields.body, body)) error = 'the body was not changed';
        } catch (reason) {
          error = errorText(reason);
        }
        const result = { id, error };
        onDone(result);
        return result;
      }),
    ),
  );
