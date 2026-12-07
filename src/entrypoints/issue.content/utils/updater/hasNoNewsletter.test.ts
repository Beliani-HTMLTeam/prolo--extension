/// <reference types="bun" />
import { expect, test } from 'bun:test';
import { hasNoNewsletter } from './newsletterAvailability';

test('HR has a newsletter from 27.12.2026', () => {
  expect(hasNoNewsletter('HR', new Date(2026, 11, 20))).toBe(true);
  expect(hasNoNewsletter('HR', new Date(2026, 11, 26, 23, 59))).toBe(true);
  expect(hasNoNewsletter('HR', new Date(2026, 11, 27))).toBe(false);
  expect(hasNoNewsletter('hr', new Date(2027, 0, 3))).toBe(false);
});

test('SI / CHIT never have a newsletter, other shops always do', () => {
  expect(hasNoNewsletter('SI', new Date(2027, 0, 3))).toBe(true);
  expect(hasNoNewsletter('CHIT', new Date(2027, 0, 3))).toBe(true);
  expect(hasNoNewsletter('DE', new Date(2026, 0, 1))).toBe(false);
});
