/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findPlaceholders, OverlayParseError, overlayUrl, parseOverlayPage } from './overlay';

const fixture = readFileSync(join(import.meta.dir, 'fixtures', 'overlay-174.html'), 'utf8');

describe('overlayUrl', () => {
  test('dev with language', () => {
    expect(overlayUrl('dev', '174', '1', 'german')).toBe(
      'https://prolodev.prologistics.info/shop_front_overlay.php?id=174&shop_id=1&lang[]=german&edit=Get',
    );
  });
  test('prod without language', () => {
    expect(overlayUrl('prod', '174', '1')).toBe(
      'https://www.prologistics.info/shop_front_overlay.php?id=174&shop_id=1',
    );
  });
});

describe('parseOverlayPage', () => {
  const record = parseOverlayPage(fixture);

  test('settings', () => {
    expect(record.id).toBe('174');
    expect(record.shopId).toBe('1');
    expect(record.name).toBe('2024.05 Subscribe Pop Up Mobile');
    expect(record.type).toBe('subscription');
    expect(record.delaySeconds).toBe(120);
    expect(record.showplace).toBe('center');
    expect(record.cornerPauseSeconds).toBe(180);
    expect(record.languages).toEqual(['german', 'french', 'italian', 'english']);
  });

  test('variants of the loaded language', () => {
    expect(Object.keys(record.html)).toEqual(['german']);
    expect(record.html.german.html.startsWith('<style>')).toBe(true);
    expect(record.html.german.html).toContain('Newsletter abonnieren');
    expect(record.html.german.html_customer).toContain('Du bist schon angemeldet');
    expect(record.html.german.html_corner).toBe('');
    expect(record.html.german.html_corner_customer).toBe('');
  });

  test('textarea entities are decoded once', () => {
    const page = fixture.replace(/(name="html\[german\]"[^>]*>)[\s\S]*?(<\/textarea>)/, '$1&lt;div&gt;&amp;amp;$2');
    expect(parseOverlayPage(page).html.german.html).toBe('<div>&amp;');
  });

  test('page without the edit form (login page) throws', () => {
    const login = '<html><head><title>Login</title></head><body><form><input name="login"></form></body></html>';
    expect(() => parseOverlayPage(login)).toThrow(OverlayParseError);
    expect(() => parseOverlayPage(login)).toThrow(/not logged in/);
  });
});

describe('findPlaceholders', () => {
  test('unique tokens in order', () => {
    expect(findPlaceholders('<b>[[a]]</b>[[b_c]][[a]]')).toEqual(['[[a]]', '[[b_c]]']);
  });
  test('none', () => {
    expect(findPlaceholders('<p>{{Title}}</p>')).toEqual([]);
  });
});
