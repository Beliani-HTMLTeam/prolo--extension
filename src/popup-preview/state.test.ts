/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { OverlayRecord } from './overlay';
import { emptyState, fromRecord, toPayload } from './state';

const record: OverlayRecord = {
  id: '174',
  shopId: '1',
  name: 'Test',
  type: 'general',
  delaySeconds: 120,
  showplace: 'centralcorner',
  cornerPauseSeconds: 60,
  languages: ['german', 'french'],
  html: {
    french: { html: 'fr main', html_customer: 'fr cust', html_corner: 'fr corner', html_corner_customer: '' },
  },
};

describe('toPayload', () => {
  test('without a record', () => {
    const s = emptyState({ code: { html: 'a', html_customer: 'b', html_corner: 'c', html_corner_customer: 'd' } });
    expect(toPayload(s)).toEqual({
      type: 'subscription',
      showplace: 'center',
      main: 'a',
      customer: 'b',
      corner: 'c',
      cornerDelaySeconds: 180,
    });
  });

  test('with a record', () => {
    const s = fromRecord(emptyState(), record, 'french');
    expect(toPayload(s)).toEqual({
      type: 'general',
      showplace: 'centralcorner',
      main: 'fr main',
      customer: 'fr cust',
      corner: 'fr corner',
      cornerDelaySeconds: 60,
    });
  });
});

test('customer preview sends the corner code for customers', () => {
  const s = emptyState({
    customer: true,
    code: { html: 'a', html_customer: 'b', html_corner: 'c', html_corner_customer: 'd' },
  });
  expect(toPayload(s).corner).toBe('d');
});

describe('fromRecord', () => {
  test('copies the language code and settings', () => {
    const s = fromRecord(emptyState({ activeVariant: 'html_corner' }), record, 'french');
    expect(s.code.html_customer).toBe('fr cust');
    expect(s.lang).toBe('french');
    expect(s.overlayId).toBe('174');
    expect(s.shopId).toBe('1');
    expect(s.record).toBe(record);
    expect(s.activeVariant).toBe('html_corner');
  });

  test('language not loaded falls back to the first loaded one', () => {
    const s = fromRecord(emptyState(), record, 'italian');
    expect(s.lang).toBe('french');
    expect(s.code.html).toBe('fr main');
  });
});
