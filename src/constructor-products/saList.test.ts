/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { IssueListResponse } from '@/entrypoints/issue.content/lib/types';
import { findSaListUrl } from './saList';

const ORIGIN = 'https://www.prologistics.info';
const LIST_URL = `${ORIGIN}/saved_details.php?filter_id=abc`;

const issueWith = (value: string | null, name = 'SA Details link ') =>
  ({
    issue_list: [{ id: '1', issue: '', additional_fields: { 'Newsletter production': [{ name, value }] } }],
  }) as unknown as IssueListResponse;

describe('SA list link of an issue', () => {
  test('reads the link, also with text around it', () => {
    expect(findSaListUrl(issueWith(LIST_URL), ORIGIN)).toBe(LIST_URL);
    expect(findSaListUrl(issueWith(`new: ${LIST_URL} ok`), ORIGIN)).toBe(LIST_URL);
  });

  test('no link, another field, another site or another page', () => {
    expect(findSaListUrl(issueWith(null), ORIGIN)).toBeNull();
    expect(findSaListUrl(issueWith(LIST_URL, 'Campaign dropbox'), ORIGIN)).toBeNull();
    expect(findSaListUrl(issueWith('https://example.com/saved_details.php?filter_id=abc'), ORIGIN)).toBeNull();
    expect(findSaListUrl(issueWith(`${ORIGIN}/purge.php`), ORIGIN)).toBeNull();
    expect(findSaListUrl({ issue_list: [] }, ORIGIN)).toBeNull();
  });
});
