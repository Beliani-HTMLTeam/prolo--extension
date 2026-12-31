/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  cleanDraft,
  getChangedKeys,
  getConflicts,
  getFamilyWarning,
  getFieldProblems,
  isSame,
  readStoredBody,
  withSeconds,
  type Fields,
} from './model';

const fields = (change: Partial<Fields> = {}): Fields => ({
  seller: 'Beliani UK',
  subject: 'Up to 50% OFF',
  shopContentId: '1',
  activateDate: '2026-12-28',
  activateTime: '00:00:00',
  deactivateDate: '2027-02-14',
  deactivateTime: '23:59:00',
  lang: 'english',
  delay: '0',
  smtpIds: ['4', '7'],
  smsBody: '',
  smsGate: '',
  ...change,
});

describe('changes', () => {
  test('line endings and the order of the servers are no change', () => {
    expect(isSame('a\r\nb\n', 'a\nb')).toBe(true);
    expect(isSame(['4', '7'], ['7', '4'])).toBe(true);
    expect(isSame(['4', '7'], ['4'])).toBe(false);
  });

  test('a field set back to its saved value leaves the draft', () => {
    const draft = { subject: 'New', smsBody: '\r\n', smtpIds: ['7', '4'] };
    expect(getChangedKeys(fields(), draft)).toEqual(['subject']);
    expect(cleanDraft(fields(), draft)).toEqual({ subject: 'New' });
  });

  test('an emptied field is a change', () => {
    expect(getChangedKeys(fields(), { subject: '', smtpIds: [] })).toEqual(['subject', 'smtpIds']);
  });

  test('only fields somebody else changed too are conflicts', () => {
    const latest = fields({ smsBody: 'theirs', delay: '5' });
    expect(getConflicts(fields(), latest, { smsBody: 'mine', subject: 'New' })).toEqual(['smsBody']);
    expect(getConflicts(fields(), latest, { smsBody: 'theirs' })).toEqual([]);
  });
});

describe('stored body', () => {
  test('is read letter for letter', () => {
    const body = '<!DOCTYPE html>\n<a href="/a?x=1&amp;y=2">&emsp;&zwnj;</a>';
    const html = `<textarea name="sms_body">sms</textarea><textarea rows="9" name="body">${body}</textarea><p></p>`;
    expect(readStoredBody(html)).toBe(body);
    expect(readStoredBody('<textarea name="body"></textarea>')).toBe('');
  });

  test('is missing on another page', () => expect(readStoredBody('<textarea name="sms_body"></textarea>')).toBeNull());
});

describe('field problems', () => {
  test('a normal newsletter has none', () => expect(getFieldProblems(fields())).toEqual([]));

  test('empty subject, wrong order of dates, wrong delay', () => {
    expect(getFieldProblems(fields({ subject: ' ', deactivateDate: '2026-12-01', delay: 'x' }))).toHaveLength(3);
  });

  test('a newsletter without dates is fine', () => {
    const empty = { activateDate: '', activateTime: '', deactivateDate: '', deactivateTime: '' };
    expect(getFieldProblems(fields(empty))).toEqual([]);
  });

  test('seconds are added back', () => {
    expect(withSeconds('07:30')).toBe('07:30:00');
    expect(withSeconds('23:59:10')).toBe('23:59:10');
  });
});

describe('new family', () => {
  const member = (id: string, page: string | null) => ({
    id,
    seller: 'Beliani',
    lang: 'german',
    shopContent: page ? { text: page, href: `https://example.test/${page}` } : null,
  });

  test('warns only when the pages asked for are missing', () => {
    expect(getFamilyWarning([member('1', null), member('2', null)], true)).toContain('without shop content pages');
    expect(getFamilyWarning([member('1', null), member('2', null)], false)).toBeNull();
    // some markets are never linked in the family table
    expect(getFamilyWarning([member('1', '10'), member('2', null)], true)).toBeNull();
  });
});
