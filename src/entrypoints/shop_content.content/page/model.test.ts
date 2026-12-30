/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  getChanged,
  getLanguages,
  getProblems,
  isTracked,
  labelOf,
  parseFieldName,
  toDateInput,
  withSeconds,
} from './model';

describe('field names', () => {
  test('language fields', () => {
    expect(parseFieldName('alias[romanian]')).toEqual({ field: 'alias', language: 'romanian' });
    expect(parseFieldName('ask4email_popuptext[germanDE]')?.language).toBe('germanDE');
    expect(parseFieldName('shops[]')).toBeNull();
    expect(labelOf('title[french]')).toBe('Title tag (french)');
  });

  test('the code, the comment and the title prefix are not ours', () => {
    for (const name of ['html[romanian]', 'newcomment', 'title_prefix[romanian]', 'responsible_uname']) {
      expect(isTracked(name)).toBe(false);
    }
    expect(isTracked('shops[]')).toBe(true);
  });

  test('languages keep the order of the page', () => {
    expect(getLanguages(['name', 'title_menu[german]', 'title_menu[french]', 'alias[german]'])).toEqual([
      'german',
      'french',
    ]);
  });
});

describe('changes', () => {
  test('ignores line ends and names only one side has', () => {
    expect(getChanged({ name: 'a\r\nb', tpl: '' }, { name: 'a\nb', ordering: '1' })).toEqual([]);
    expect(getChanged({ name: 'a', tpl: '' }, { name: 'b', tpl: '' })).toEqual(['name']);
  });
});

describe('dates', () => {
  test('inputs', () => {
    expect(toDateInput('2026-12-28')).toBe('2026-12-28');
    expect(toDateInput('0000-00-00')).toBe('');
    expect(withSeconds('07:00')).toBe('07:00:00');
    expect(withSeconds('23:59:30')).toBe('23:59:30');
    expect(withSeconds('')).toBe('');
  });

  test('the end must be after the start', () => {
    const dates = {
      name: 'lp27-01-01',
      activate_from_date: '2026-12-28',
      activate_from_time: '00:00:00',
      deactivate_from_date: '2027-02-07',
      deactivate_from_time: '23:59:00',
    };
    expect(getProblems(dates)).toEqual([]);
    expect(getProblems({ ...dates, deactivate_from_date: '2026-12-01' })).toHaveLength(1);
    expect(getProblems({ ...dates, deactivate_from_date: '0000-00-00' })).toEqual([]);
    expect(getProblems({ ...dates, name: ' ' })).toHaveLength(1);
  });
});
