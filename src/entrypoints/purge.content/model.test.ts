/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  addPaths,
  describeAnswer,
  findDomains,
  getProblem,
  isAnswerTo,
  parseEntries,
  parseLine,
  plural,
  readAnswer,
  readSaved,
  toFields,
  togglePath,
} from './model';

const NO_OPTIONS = { priority: false, force: false, immediate: false };

describe('addresses', () => {
  test('keeps paths and patterns as typed', () => {
    expect(parseLine(' /content/lp26-12-27 ')).toEqual({ path: '/content/lp26-12-27', domain: null });
    expect(parseLine('/content/lp26*')?.path).toBe('/content/lp26*');
    expect(parseLine('^/content')?.path).toBe('^/content');
    expect(parseLine('content/lp26-12-27')?.path).toBe('/content/lp26-12-27');
    expect(parseLine('   ')).toBeNull();
  });

  test('takes the path of a full address', () => {
    expect(parseLine('https://www.beliani.de/content/lp/?a=1#top')).toEqual({
      path: '/content/lp/?a=1',
      domain: 'beliani.de',
    });
    expect(parseLine('beliani.co.uk/content/lp')).toEqual({ path: '/content/lp', domain: 'beliani.co.uk' });
    expect(parseLine('https://www.beliani.ch')).toEqual({ path: '/', domain: 'beliani.ch' });
  });

  test('sends every path once and still knows all shops', () => {
    const text = 'https://www.beliani.de/content/lp\r\nhttps://www.beliani.at/content/lp\n\n/content/lp\n/other';
    expect(parseEntries(text).map(({ path }) => path)).toEqual(['/content/lp', '/other']);
    expect(findDomains(text)).toEqual(['beliani.de', 'beliani.at']);
  });

  test('adds and removes saved addresses', () => {
    expect(togglePath('', '/a')).toBe('/a');
    expect(togglePath('/a\n/b', '/a')).toBe('/b');
    expect(togglePath('/a\n', '/b')).toBe('/a\n/b');
    expect(togglePath('https://www.beliani.de/a\n/b', '/a')).toBe('/b');
    expect(addPaths('/a', ['/a', '/b'])).toBe('/a\n/b');
  });
});

describe('getProblem', () => {
  test('never lets an empty request through', () => {
    expect(getProblem([], ['beliani.ch'])).toContain('address');
    expect(getProblem(['/a'], [])).toContain('shop');
    expect(getProblem(['/a /b'], ['beliani.ch'])).toContain('/a /b');
    expect(getProblem(['/a'], ['beliani.ch'])).toBeNull();
  });
});

describe('toFields', () => {
  test('matches the native form', () => {
    expect(toFields({ kind: 'count', paths: ['/a', '/b'], options: NO_OPTIONS }, 'beliani.ch')).toEqual([
      ['domain', 'beliani.ch'],
      ['urls', '/a\n/b'],
      ['count', 'Get count'],
    ]);
    const all = { priority: true, force: true, immediate: true };
    expect(toFields({ kind: 'purge', paths: ['/a'], options: all }, 'beliani.de')).toEqual([
      ['domain', 'beliani.de'],
      ['prio', '1'],
      ['immediate', '1'],
      ['force', '1'],
      ['urls', '/a'],
      ['purge', 'Purge'],
    ]);
  });
});

describe('readAnswer', () => {
  test('reads the native answer', () => {
    const answer = readAnswer('Current url: /content/a\t\nCurrent url: /content/b\t\nResponse: 2');
    expect(answer).toEqual({ paths: ['/content/a', '/content/b'], response: '2' });
    expect(isAnswerTo(answer!, ['/content/b', '/content/a'])).toBe(true);
    expect(isAnswerTo(answer!, ['/content/a'])).toBe(false);
    expect(describeAnswer('count', answer)).toBe('2');
  });

  test('copes with other or missing answers', () => {
    expect(readAnswer(' \n')).toBeNull();
    expect(readAnswer('Queued')).toEqual({ paths: [], response: 'Queued' });
    expect(readAnswer('Current url: /a\t\nResponse: ')).toEqual({ paths: ['/a'], response: null });
    expect(describeAnswer('purge', null)).toBe('Accepted without an answer');
  });
});

test('readSaved ignores anything but addresses', () => {
  expect(readSaved('["/a","",3]')).toEqual(['/a']);
  expect(readSaved('{')).toEqual([]);
  expect(readSaved('{"a":1}')).toEqual([]);
  expect(readSaved(null)).toEqual([]);
});

test('plural', () => {
  expect([plural(1, 'address'), plural(2, 'address'), plural(21, 'shop')]).toEqual([
    '1 address',
    '2 addresses',
    '21 shops',
  ]);
});
