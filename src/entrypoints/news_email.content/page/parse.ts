import type { Cell, DetailField, Fields, Link, Newsletter, Option } from './model';

/**
 * Reads the native page. It works on the live document and on a fetched one: only the values the server sent are read
 * (`defaultValue`, `selected` attributes), because the page's own editor rewrites the body field when it starts.
 */

const clean = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

export const findForm = (doc: Document): HTMLFormElement | null =>
  doc.querySelector<HTMLTextAreaElement>('td.rightSideBlock textarea[name="body"]')?.form ?? null;

/** Absolute path on this host; `getAttribute`, as a parsed document resolves links against another address. */
const hrefOf = (link: Element | null | undefined): string | null => {
  const href = link?.getAttribute('href');
  if (!href || /^\s*(javascript:|#)/i.test(href)) return null;
  try {
    return new URL(href, window.location.href).href;
  } catch {
    return null;
  }
};

const linkOf = (link: Element | null | undefined): Link | null => {
  const href = hrefOf(link);
  const text = clean(link?.textContent);
  return href && text ? { text, href } : null;
};

const find = <T extends Element>(form: HTMLFormElement, selector: string) => form.querySelector<T>(selector);

const readValue = (form: HTMLFormElement, name: string) =>
  find<HTMLInputElement | HTMLTextAreaElement>(form, `:is(input, textarea)[name="${name}"]`)?.defaultValue ?? '';

const readOptions = (select: HTMLSelectElement | null): Option[] =>
  Array.from(select?.options ?? [])
    .map(option => ({ value: option.value, label: clean(option.textContent) }))
    .filter(({ value, label }) => value !== '' && label !== '' && label !== '---');

const readSelected = (select: HTMLSelectElement | null): string[] =>
  Array.from(select?.options ?? [])
    .filter(option => option.defaultSelected && option.value !== '')
    .map(option => option.value);

function readFields(form: HTMLFormElement): Fields {
  const selected = (name: string) => readSelected(find(form, `select[name="${name}"]`))[0] ?? '';
  return {
    seller: selected('seller') || readValue(form, 'seller'),
    subject: readValue(form, 'subject'),
    shopContentId: selected('shop_content_id'),
    activateDate: readValue(form, 'activate_from_date'),
    activateTime: readValue(form, 'activate_from_time'),
    deactivateDate: readValue(form, 'deactivate_from_date'),
    deactivateTime: readValue(form, 'deactivate_from_time'),
    lang: selected('lang'),
    delay: readValue(form, 'delay'),
    smtpIds: readSelected(find(form, 'select[name="smtp_id[]"]')),
    smsBody: readValue(form, 'sms_body'),
    smsGate: selected('sms_gate'),
  };
}

const readDetails = (form: HTMLFormElement): DetailField[] =>
  Array.from(form.querySelectorAll<HTMLSelectElement>('select.shipping-details__select')).map(select => {
    const block = select.closest('.shipping-details__block');
    return {
      name: select.name,
      label: clean(block?.querySelector('.shipping-details__title')?.textContent) || 'Details',
      href: hrefOf(block?.querySelector('a.shipping-details__link')),
      value: readSelected(select),
      options: readOptions(select),
    };
  });

/** The table under a heading; null when another heading or nothing follows. */
function tableAfter(doc: Document, heading: string): HTMLTableElement | null {
  const title = Array.from(doc.querySelectorAll('td.rightSideBlock h3')).find(h3 =>
    clean(h3.textContent).startsWith(heading),
  );
  for (let next = title?.nextElementSibling; next && next.tagName !== 'H3'; next = next.nextElementSibling) {
    if (next.tagName === 'TABLE') return next as HTMLTableElement;
  }
  return null;
}

const readCell = (cell: HTMLTableCellElement): Cell => ({
  text: clean(cell.textContent),
  href: hrefOf(cell.querySelector('a')),
  span: cell.colSpan,
});

function readSends(doc: Document): Newsletter['sends'] {
  const [head, ...rows] = Array.from(tableAfter(doc, 'Newsmail history')?.rows ?? []);
  if (!head) return { head: [], rows: [] };
  // The last column has buttons that stop a sending or run it again for all customers: classic page only.
  const titles = Array.from(head.cells, cell => clean(cell.textContent)).filter(title => title !== 'Stop');
  return {
    head: titles,
    rows: rows.map(row => {
      const cells: Cell[] = [];
      let column = 0;
      for (const cell of Array.from(row.cells, readCell)) {
        if (column >= titles.length) break;
        cells.push(cell);
        column += cell.span;
      }
      return cells;
    }),
  };
}

const isBefore = (a: Node, b: Node | null) =>
  !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

export function parseNewsletter(doc: Document): Newsletter | null {
  const form = findForm(doc);
  const id = form ? readValue(form, 'id') : '';
  // the validation view (`&validate_message=1`, where a body with errors leads to) has a form with only the body
  if (!form || !id || !find(form, 'input[name="subject"]')) return null;

  const sellerSelect = find<HTMLSelectElement>(form, 'select[name="seller"]');
  const shopContent = find<HTMLSelectElement>(form, 'select[name="shop_content_id"]');
  const deactivateInput = find<HTMLInputElement>(form, 'input[name="deactivate_from_date"]');
  const createFamily = find<HTMLInputElement>(form, 'input[name="add_newsletter_family"]');

  // "… on <date>" next to the dates; "By …" under the body stays with the native editor
  const stamps = Array.from(form.querySelectorAll('a[href*="change_log.php"]'));
  const dateStamps = stamps.filter(link => !/^by\b/i.test(clean(link.textContent)));

  const docsLink = find<HTMLAnchorElement>(form, 'a[href*="load_docs.php"]');
  const docLinks = Array.from(docsLink?.closest('tr')?.querySelectorAll('a') ?? []).filter(link => link !== docsLink);

  const familyTable = tableAfter(doc, 'Newsletter family');
  const familyTitle = Array.from(doc.querySelectorAll('td.rightSideBlock h3')).find(h3 =>
    clean(h3.textContent).startsWith('Newsletter family'),
  );
  const copied = Array.from(doc.querySelectorAll('td.rightSideBlock > p')).find(p =>
    clean(p.textContent).startsWith('Copied from'),
  );
  const shopHref = hrefOf(find(form, 'a[href*="shop_content.php"]'));

  return {
    id,
    fields: readFields(form),
    sellerLocked: !!sellerSelect?.hasAttribute('disabled'),
    canCreateFamily: !!createFamily && !createFamily.hasAttribute('disabled'),
    copiedFrom: clean(copied?.querySelector('a')?.textContent) || null,
    serverMessage: clean(doc.querySelector('#errortext_div')?.textContent),
    shopId: shopHref ? (new URL(shopHref).searchParams.get('shop_id') ?? '') : '',
    activateBy: linkOf(dateStamps.find(link => isBefore(link, deactivateInput))),
    deactivateBy: linkOf(dateStamps.find(link => !isBefore(link, deactivateInput))),
    details: readDetails(form),
    documents: docLinks.map(linkOf).filter(link => link !== null),
    addDocumentHref: hrefOf(docsLink),
    options: {
      sellers: readOptions(sellerSelect),
      shopContent: Array.from(shopContent?.options ?? [])
        .filter(option => option.value !== '' && clean(option.textContent) !== '---')
        .map(option => ({
          value: option.value,
          label: clean(option.textContent),
          activateDate: option.dataset.activatedate ?? '',
          activateTime: option.dataset.activatetime ?? '',
          deactivateDate: option.dataset.deactivatedate ?? '',
          deactivateTime: option.dataset.deactivatetime ?? '',
        })),
      langs: readOptions(find(form, 'select[name="lang"]')),
      smtp: readOptions(find(form, 'select[name="smtp_id[]"]')),
      smsGates: readOptions(find(form, 'select[name="sms_gate"]')),
      testShops: readOptions(find(form, 'select[name="shop_id"]')),
    },
    emailLog: Array.from(tableAfter(doc, 'Manual email')?.rows ?? [])
      .filter(row => row.cells.length >= 4 && row.cells[0].tagName === 'TD')
      .map(({ cells }) => ({
        date: clean(cells[0].textContent),
        from: clean(cells[1].textContent),
        to: clean(cells[2].textContent),
        server: clean(cells[3].textContent),
      }))
      .filter(({ date }) => /^\d{4}-/.test(date))
      .reverse(),
    sends: readSends(doc),
    familyId: clean(familyTitle?.textContent).match(/#(\d+)/)?.[1] ?? null,
    family: Array.from(familyTable?.rows ?? []).flatMap(row => {
      const link = row.querySelector('a[href*="news_email.php?id="]');
      const memberId = clean(link?.textContent);
      if (!memberId) return [];
      return [
        {
          id: memberId,
          seller: clean(row.cells[1]?.textContent),
          lang: clean(row.cells[2]?.textContent),
          shopContent: linkOf(row.querySelector('a[href*="shop_content.php"]')),
        },
      ];
    }),
  };
}
