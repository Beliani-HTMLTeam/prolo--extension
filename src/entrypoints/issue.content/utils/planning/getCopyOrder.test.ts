/// <reference types="bun" />
import { expect, test } from 'bun:test';
import type { PlanningResult } from '../../types/Planning';
import { getCopyOrder } from './getCopyOrder';
import { formatResultsForClipboard } from './resultHelpers';

const BEFORE_HR = 'CHDE CHFR AT BENL BEFR CZ DE DK FI FR HU IT NL NO PL PT RO SE SK SP UK'.split(' ');
const HR_LAST = [...BEFORE_HR, 'HR'];
const HR_AFTER_FR = 'CHDE CHFR AT BENL BEFR CZ DE DK FI FR HR HU IT NL NO PL PT RO SE SK SP UK'.split(' ');

const result = (slug: string, customers: number) => ({ slug, type: 'A', customers }) as unknown as PlanningResult;

test('HR has no row before 27.12, is last until 31.12 and follows FR from 01.01', () => {
  expect(getCopyOrder('2026.12.26')).toEqual(BEFORE_HR);
  expect(getCopyOrder('2026.12.27')).toEqual(HR_LAST);
  expect(getCopyOrder('2026.12.31')).toEqual(HR_LAST);
  expect(getCopyOrder('2027.01.01')).toEqual(HR_AFTER_FR);
});

test('every count lands on the row of its shop, whatever order the results come in', () => {
  for (const date of ['2026.12.27', '2027.01.01']) {
    const order = getCopyOrder(date);
    const results = HR_AFTER_FR.map((slug, i) => result(slug, i + 1)).reverse();
    const lines = formatResultsForClipboard(results, order).split('\n');
    expect(lines).toEqual(order.map(slug => String(HR_AFTER_FR.indexOf(slug) + 1)));
  }
});

test('shops without a result keep an empty row', () => {
  const order = getCopyOrder('2027.01.01');
  const results = HR_AFTER_FR.filter(slug => slug !== 'HR' && slug !== 'CZ').map(slug => result(slug, 5));
  const lines = formatResultsForClipboard(results, order).split('\n');
  expect(lines).toEqual(order.map(slug => (slug === 'HR' || slug === 'CZ' ? '' : '5')));
});
