import type { IssueListResponse } from '@/entrypoints/issue.content/lib/types';
import { readPageMasters } from '@/entrypoints/saved_details.content/pageData';
import type { SaListItem } from './protocol';

const SA_FIELD_NAME = /^sa details link/i;
const SA_LIST_PATH = '/saved_details.php';
const NAME_CELL = 3;

// the field is typed by hand, so only a link to our own SA list page is accepted
export function findSaListUrl(response: IssueListResponse, origin: string): string | null {
  const fields = Object.values(response.issue_list?.[0]?.additional_fields ?? {}).flat();
  const value = fields.find(field => SA_FIELD_NAME.test(field.name.trim()))?.value;
  const link = typeof value === 'string' ? value.match(/https?:\/\/\S+/)?.[0] : undefined;
  if (!link || !URL.canParse(link)) return null;

  const url = new URL(link);
  return url.origin === origin && url.pathname === SA_LIST_PATH ? url.href : null;
}

export function readSaList(html: string): SaListItem[] {
  const page = new DOMParser().parseFromString(html, 'text/html');

  return readPageMasters(page).map(({ id, packshot, colorImage }) => ({
    id,
    name: page.querySelector<HTMLTableRowElement>(`tr[id="row-${id}"]`)?.cells[NAME_CELL]?.textContent?.trim() ?? '',
    picture: packshot ?? colorImage,
  }));
}
