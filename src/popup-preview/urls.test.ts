/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { langPath, parsePreviewHash, previewUrl, shopBaseUrl } from './urls';

describe('langPath', () => {
  test('languages with a path', () => {
    expect(langPath('german')).toBe('de/');
    expect(langPath('french')).toBe('fr/');
    expect(langPath('italian')).toBe('it/');
    expect(langPath('english')).toBe('en/');
  });
  test('main language of a shop has no path', () => {
    expect(langPath('polish')).toBe('');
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
