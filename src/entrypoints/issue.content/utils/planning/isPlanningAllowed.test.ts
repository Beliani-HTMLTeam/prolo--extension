/// <reference types="bun" />
import { expect, test } from 'bun:test';
import type { ChecklistTableRow } from '@/entrypoints/issue.content/lib/types';
import { hasPlannableNewsletter } from './hasPlannableNewsletter';
import { isPlanningAllowed } from './isPlanningAllowed';

const START = '2026.12.27';
const BEFORE = '2026.12.26';

const row = (shop: string, nsltId: string | null, nsltAccepted: 0 | 1) =>
  ({ shop, nsltId, nsltAId: null, nsltBId: null, columnStatuses: { nsltAccepted } }) as unknown as ChecklistTableRow;

test('HR is plannable only with a newsletter ID, other shops always', () => {
  expect(hasPlannableNewsletter(row('HR', '48000', 0), START)).toBe(true);
  expect(hasPlannableNewsletter({ ...row('HR', null, 0), nsltBId: '48001' }, START)).toBe(true);
  expect(hasPlannableNewsletter(row('HR', null, 0), START)).toBe(false);
  expect(hasPlannableNewsletter(row('DE', null, 0), START)).toBe(true);
});

test('HR is plannable from 27.12.2026 on, other shops on any date', () => {
  expect(hasPlannableNewsletter(row('HR', '48000', 1), BEFORE)).toBe(false);
  expect(hasPlannableNewsletter(row('HR', '48000', 1), '2027.01.03')).toBe(true);
  expect(hasPlannableNewsletter(row('DE', '47999', 1), BEFORE)).toBe(true);
});

test('Sunday planning waits for HR only when HR is plannable', () => {
  const de = row('DE', '47999', 1);
  expect(isPlanningAllowed('sunday', [de, row('HR', '48000', 0)], START)).toBe(false);
  expect(isPlanningAllowed('sunday', [de, row('HR', '48000', 1)], START)).toBe(true);
  expect(isPlanningAllowed('sunday', [de, row('HR', null, 0)], START)).toBe(true);
  expect(isPlanningAllowed('sunday', [de, row('HR', '48000', 0)], '2026.12.20')).toBe(true);
  expect(isPlanningAllowed('sunday', [de, row('SI', '48001', 0)], START)).toBe(true);
});
