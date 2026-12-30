/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { readTexts } from '@/entrypoints/shop_catalogue.content/model';
import rules from '../../../../public/rules/shop_cat.json';
import { languages } from '../utils/settings';
import { getCatalogueAddress, readCategoryId, readShellAddress, toNativeAddress, toPageAddress } from './location';
import { findMissing, pickCategory, toCategoryTexts, toColumn, toRows } from './model';

const HOST = 'https://www.prologistics.info';
const at = (address: string) => new URL(address, HOST);

/** What the browser does with the rule. */
function redirect(address: string): string {
  const [{ action, condition }] = rules;
  const match = new RegExp(condition.regexFilter, 'i').exec(at(address).href);
  if (!match) return at(address).href;
  return action.redirect.regexSubstitution.replace(/\\(\d)/g, (_, group) => match[Number(group)]);
}

describe('light page', () => {
  test.each([
    '/shop_cat.php?id=0&cat_id=1685&shop_id=1',
    '/shop_cat.php?cat_id=1685',
    '/shop_cat.php?shop_id=2&cat_id=7&id=',
  ])('opens %s and gives its address back', address => {
    const shell = redirect(address);
    expect(shell).not.toContain('shop_cat.php');
    expect(readShellAddress(at(shell))).toBe(address);
  });

  test.each([
    '/shop_cat.php',
    '/shop_cat.php?id=0&parent_id=5&shop_id=1',
    '/shop_cat.php?id=0&cat_id=0&shop_id=1',
    '/shop_cat.php?id=0&cat_id=1685&shop_id=1&lang[]=polish',
    toNativeAddress('/shop_cat.php?id=0&cat_id=1685&shop_id=1'),
    '/shop_cats.php?cat_id=1685',
  ])('leaves %s alone', address => expect(redirect(address)).toBe(at(address).href));

  test('is not the settings page itself', () => {
    expect(readShellAddress(at('/react/settings_page/shop_catalogue_settings/'))).toBeNull();
  });

  test('the way back drops the native mark', () => {
    const address = '/shop_cat.php?id=0&cat_id=1685&shop_id=1';
    expect(toPageAddress(toNativeAddress(address))).toBe(address);
  });
});

test('category of the address', () => {
  expect(readCategoryId(at('/shop_cat.php?id=0&cat_id=1685&shop_id=1'))).toBe(1685);
  expect(readCategoryId(at('/shop_cat.php?id=0&parent_id=1685'))).toBeNull();
  expect(readCategoryId(at('/shop_cat.php?cat_id=0'))).toBeNull();
  expect(readCategoryId(at('/purge.php?cat_id=1685'))).toBeNull();
});

test('way back to the catalogue of the shop', () => {
  const path = '/react/settings_page/shop_catalogue/';
  expect(getCatalogueAddress(at('/shop_cat.php?id=0&cat_id=1685&shop_id=1'))).toBe(
    `${path}?shop_id=1&status=active&lang%5B%5D=english&only_lang4pics=1`,
  );
  expect(getCatalogueAddress(at('/shop_cat.php?cat_id=1685&shop_id=3'))).toBe(
    `${path}?shop_id=3&status=active&only_lang4pics=1`,
  );
});

describe('texts', () => {
  const answer = Object.fromEntries(
    languages.map(language => [language, { 1685: { name: `${language} name`, alias: `${language}-link` } }]),
  );

  test('one line per shop, in the order of the sheet', () => {
    const rows = toRows(pickCategory(readTexts(answer, languages), 1685)!);
    expect(rows).toHaveLength(24);
    const links = toColumn(rows, 'link').split('\n');
    expect(links.slice(0, 5)).toEqual(['english-link', 'polish-link', 'germanDE-link', 'germanDE-link', 'german-link']);
    expect(links[17]).toBe('Hungarian-link');
    expect(toColumn(rows, 'title').split('\n').at(-1)).toBe('croatian name');
    expect(findMissing(rows, 'link')).toEqual([]);
  });

  test('a category the catalogue does not have', () => {
    expect(pickCategory(readTexts(answer, languages), 1)).toBeNull();
  });

  test('a missing text and a line break keep the other shops in place', () => {
    const texts = toCategoryTexts(language =>
      language === 'french' ? undefined : { title: 'Two\nlines', link: 'link' },
    );
    const rows = toRows(texts!);
    expect(toColumn(rows, 'title').split('\n')).toHaveLength(24);
    expect(findMissing(rows, 'title')).toEqual(['FR', 'CHFR', 'BEFR']);
  });
});
