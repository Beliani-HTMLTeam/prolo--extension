import { config } from '@/config/prolo';
import {
  CHDE_SELLER,
  cleanDraft,
  errorText,
  FORM_NAMES,
  getConflicts,
  isSame,
  normalizeText,
  readStoredBody,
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
 *
 * The body belongs to the page's own editor. The form has to carry it, so it is sent back exactly as it is stored.
 */

const PAGE = `${window.location.origin}${config.paths.newsEmail}`;
export const newsletterUrl = (id: string) => `${PAGE}?id=${encodeURIComponent(id)}`;

type Loaded = { newsletter: Newsletter; doc: Document; form: HTMLFormElement; body: string };

async function load(id: string): Promise<Loaded> {
  const response = await fetch(newsletterUrl(id), { credentials: 'include', cache: 'no-store' });
  if (!response.ok) throw new Error(`The server answered ${response.status}. Try again.`);
  const html = await response.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const body = readStoredBody(html);
  const newsletter = parseNewsletter(doc);
  const form = findForm(doc);
  if (!newsletter || !form || body === null || newsletter.id !== id) {
    throw new Error('The newsletter could not be loaded. You may be logged out: open the page again.');
  }
  return { newsletter, doc, form, body };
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

function buildForm({ form, body }: Loaded, button: string, draft: Draft = {}): FormData {
  const data = new FormData(form);
  data.set('body', body);
  for (const [key, value] of Object.entries(draft) as [FieldKey, Fields[FieldKey]][]) {
    data.delete(FORM_NAMES[key]);
    for (const item of ([] as string[]).concat(value)) data.append(FORM_NAMES[key], item);
  }
  data.set(button, form.querySelector<HTMLInputElement>(`input[name="${button}"]`)?.value || '1');
  return data;
}

export type SaveResult =
  | { status: 'saved'; newsletter: Newsletter; unsaved: FieldKey[]; bodyChanged: boolean }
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
  if (Object.keys(changes).length > 0) await post(buildForm(latest, 'update', changes), id);

  const saved = await load(id);
  const { fields } = saved.newsletter;
  return {
    status: 'saved',
    newsletter: saved.newsletter,
    unsaved: (Object.keys(changes) as FieldKey[]).filter(key => !isSame(changes[key]!, fields[key])),
    bodyChanged: normalizeText(saved.body) !== normalizeText(latest.body),
  };
}

export type SendResult = { newsletter: Newsletter; logged: boolean };

/** Sends the saved newsletter. The email protocol tells whether it went out. */
export async function sendTestEmail(id: string, customerId: string, shopId: string): Promise<SendResult> {
  const before = await load(id);
  const data = buildForm(before, 'sendtest');
  data.set('test_customer_id', customerId);
  data.set('shop_id', shopId);
  await post(data, id);
  const newsletter = await fetchNewsletter(id);
  return { newsletter, logged: newsletter.emailLog.length > before.newsletter.emailLog.length };
}

export async function sendTestSms(id: string, phone: string, shopId: string): Promise<Newsletter> {
  const data = buildForm(await load(id), 'sendtest_sms');
  data.set('test_customer_phone', phone);
  data.set('shop_id', shopId);
  await post(data, id);
  return fetchNewsletter(id);
}

/** Buttons that create something. Returns the address to open when the server leads to another page. */
async function pressButton(id: string, button: string, extra: Record<string, string> = {}): Promise<string | null> {
  const data = buildForm(await load(id), button);
  for (const [name, value] of Object.entries(extra)) data.set(name, value);
  const { redirected, url } = await post(data, id);
  if (!redirected) return null;
  const target = new URL(url);
  const isHere = target.pathname === config.paths.newsEmail && target.searchParams.get('id') === id;
  return isHere ? null : url;
}

export const createShopContent = (id: string) => pressButton(id, 'create_shop_content');

export type FamilyResult = { newsletter: Newsletter; target: string | null };

/**
 * Creates a newsletter for every other market, with a shop content page each if asked for. A new newsletter has no
 * seller yet: it becomes the CHDE one. The server needs half a minute or more and a second try could create everything
 * twice, so also after an error the newsletter is read again to see whether the family is there.
 */
export async function createFamily(id: string, withShopContent: boolean): Promise<FamilyResult> {
  let before = await fetchNewsletter(id);
  if (!before.fields.seller) {
    const result = await saveNewsletter(before, { seller: CHDE_SELLER });
    if (result.newsletter.fields.seller !== CHDE_SELLER) {
      throw new Error(`The seller of ${id} could not be set to ${CHDE_SELLER}. No family was created.`);
    }
    before = result.newsletter;
  }
  if (!before.canCreateFamily) throw new Error(`Prologistics does not offer to create a family from ${id}.`);

  let target: string | null = null;
  let problem: string | null = null;
  try {
    target = await pressButton(id, 'add_newsletter_family', withShopContent ? { with_shop_content_pages: '1' } : {});
  } catch (error) {
    problem = errorText(error);
  }

  const checkFirst = `Open newsletter ${id} and check its family before you try again.`;
  let newsletter: Newsletter;
  try {
    newsletter = await fetchNewsletter(id);
  } catch {
    throw new Error(`The family was requested, but the result could not be loaded. ${checkFirst}`);
  }
  if (newsletter.family.length <= Math.max(before.family.length, 1)) {
    const reason = problem ?? (newsletter.serverMessage || 'Prologistics did not add any newsletters.');
    throw new Error(`${reason} ${checkFirst}`);
  }
  return { newsletter, target };
}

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
