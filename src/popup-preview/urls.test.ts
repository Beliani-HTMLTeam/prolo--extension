/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { framePath, langPath, parsePreviewHash, previewUrl, shopBaseUrl } from './urls';

describe('langPath (prod: every language of every shop has a path, from the shops’ language menus 2026-12-01)', () => {
  test.each([
    ['german', 'de/'], // CH
    ['germanDE', 'dede/'], // DE, AT, FR, BE
    ['french', 'fr/'],
    ['italian', 'it/'],
    ['english', 'en/'],
    ['dutch', 'nl/'],
    ['spanish', 'es/'],
    ['polish', 'pl/'],
    ['portugal', 'pt/'],
    ['swedish', 'sv/'],
    ['Hungarian', 'hu/'],
    ['danish', 'da/'],
    ['czech', 'cs/'],
    ['slovak', 'sk/'],
    ['finnish', 'fi/'],
    ['norsk', 'no/'],
    ['romanian', 'ro/'],
    ['croatian', 'hr/'],
    ['slovene', 'si/'],
  ])('%s → %s', (lang, path) => {
    expect(langPath(lang)).toBe(path);
  });
  test('unknown language → shop default', () => {
    expect(langPath('klingon')).toBe('');
  });
});

describe('framePath', () => {
  test('prod: the language path', () => {
    expect(framePath('prod', 'polish')).toBe('pl/');
  });
  test('dev shop is CH only: its languages keep their path, others fall back to the start page', () => {
    expect(framePath('dev', 'french')).toBe('fr/');
    expect(framePath('dev', 'polish')).toBe('');
    expect(framePath('dev', 'germanDE')).toBe('de/');
  });
});

describe('shopBaseUrl', () => {
  test('prod', () => {
    expect(shopBaseUrl('prod', '12')).toBe('https://www.beliani.pl/');
    expect(shopBaseUrl('prod', '2')).toBe('https://www.beliani.co.uk/');
    expect(shopBaseUrl('prod', '1')).toBe('https://www.beliani.ch/');
  });
  test('dev', () => {
    expect(shopBaseUrl('dev', '1')).toBe('https://www.dev.beliani.net/');
  });
});

describe('previewUrl / parsePreviewHash', () => {
  const q = { env: 'dev' as const, id: '174', shopId: '1', lang: 'german' };

  test('round trip', () => {
    const url = new URL(previewUrl('https://www.dev.beliani.net/', q));
    // the editor opens on the shop's robots.txt: same origin as the frames, no shop page to stop
    expect(url.pathname).toBe('/robots.txt');
    expect(parsePreviewHash(url.hash)).toEqual(q);
  });
  test('not a preview hash', () => {
    expect(parsePreviewHash('#foo')).toBeNull();
    expect(parsePreviewHash('#popup-preview')).toBeNull();
    expect(parsePreviewHash('')).toBeNull();
  });
});
