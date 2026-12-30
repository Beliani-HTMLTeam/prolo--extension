/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  cleanDraft,
  getChangedKeys,
  getConflicts,
  getFieldProblems,
  getForeignShops,
  getPasteProblem,
  getShopDomain,
  isSame,
  withSeconds,
  type Fields,
} from './model';

const fields = (change: Partial<Fields> = {}): Fields => ({
  seller: 'Beliani UK',
  subject: 'Up to 50% OFF',
  body: '<!DOCTYPE html>\n<p>Hi</p>',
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
    const draft = { subject: 'New', body: '<!DOCTYPE html>\r\n<p>Hi</p>', smtpIds: ['7', '4'] };
    expect(getChangedKeys(fields(), draft)).toEqual(['subject']);
    expect(cleanDraft(fields(), draft)).toEqual({ subject: 'New' });
  });

  test('an emptied field is a change', () => {
    expect(getChangedKeys(fields(), { subject: '', smtpIds: [] })).toEqual(['subject', 'smtpIds']);
  });

  test('only fields somebody else changed too are conflicts', () => {
    const latest = fields({ body: 'theirs', delay: '5' });
    expect(getConflicts(fields(), latest, { body: 'mine', subject: 'New' })).toEqual(['body']);
    expect(getConflicts(fields(), latest, { body: 'theirs' })).toEqual([]);
  });
});

describe('market check', () => {
  test('domain of a seller', () => {
    expect(['Beliani UK', 'Beliani', 'Beliani SP', 'Beliani BE'].map(getShopDomain)).toEqual(['uk', 'ch', 'es', 'be']);
  });

  test('finds links to other shops only', () => {
    const hrefs = [
      'https://www.beliani.co.uk/a',
      'https://www.beliani.de/b',
      'https://www.beliani.de/c',
      'https://instagram.com/beliani',
      '[[newsunassignurl]]',
    ];
    expect(getForeignShops(hrefs, 'uk')).toEqual(['www.beliani.de']);
  });

  test('paste', () => {
    const html = '<!DOCTYPE html><html></html>';
    expect(getPasteProblem(html, 'https://www.beliani.co.uk/x', 'Beliani UK')).toBeNull();
    expect(getPasteProblem(html, 'https://www.beliani.de/x', 'Beliani UK')).toContain('.de');
    expect(getPasteProblem('hello', 'https://www.beliani.co.uk/x', 'Beliani UK')).toContain('DOCTYPE');
    expect(getPasteProblem(html, null, 'Beliani UK')).toContain('no shop link');
  });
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
