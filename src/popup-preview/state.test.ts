/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { OverlayRecord } from './overlay';
import { emptyState, fromRecord, type PreviewState, startPlan, toPayload } from './state';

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

describe('startPlan', () => {
  const q = { env: 'dev' as const, id: '174', shopId: '1', lang: 'german' };
  const stored = fromRecord(emptyState(), record, 'french');

  test('opened from Prolo (hash with an overlay) always loads fresh from Prolo', () => {
    const plan = startPlan({ ...q, id: '174', lang: 'french' }, stored);
    expect(plan.kind).toBe('load');
    expect(plan.state.overlayId).toBe('174');
    expect(plan.state.lang).toBe('french');
    expect(plan.state.record).toBeNull();
  });

  test('bare #popup-preview restores the last session', () => {
    const plan = startPlan(null, stored);
    expect(plan.kind).toBe('restore');
    expect(plan.state.code.html).toBe('fr main');
  });

  test('restore of an older stored shape is merged with the defaults', () => {
    const plan = startPlan(null, { overlayId: '9' } as unknown as PreviewState);
    expect(plan.state.overlayId).toBe('9');
    expect(plan.state.code).toEqual({ html: '', html_customer: '', html_corner: '', html_corner_customer: '' });
  });

  test('nothing stored', () => {
    expect(startPlan(null, null)).toEqual({ kind: 'restore', state: emptyState() });
  });
});

test('toPayload replaces shop phrases in every variant', () => {
  const s = emptyState({
    code: { html: 'a [[x]]', html_customer: 'b [[x]]', html_corner: 'c [[x]]', html_corner_customer: '' },
  });
  const p = toPayload(s, { x: 'X!' });
  expect([p.main, p.customer, p.corner]).toEqual(['a X!', 'b X!', 'c X!']);
});
