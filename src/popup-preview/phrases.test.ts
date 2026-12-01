/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { phraseKey, phrasesFromList, phrasesUrl, replacePlaceholders } from './phrases';

describe('phraseKey', () => {
  test('master text in snake case', () => {
    expect(phraseKey('Subscribe with partners')).toBe('subscribe_with_partners');
    expect(phraseKey('  Login with  partners ')).toBe('login_with_partners');
    expect(phraseKey("Don't show")).toBe('dont_show');
  });
});

describe('phrasesUrl', () => {
  test('translate_shop list for one language', () => {
    expect(phrasesUrl('dev', 'german')).toBe(
      'https://prolodev.prologistics.info/api/rest/translation/list?table=translate_shop&languages[]=german',
    );
  });
});

describe('phrasesFromList', () => {
  const list = {
    success: true,
    result: {
      languages: [],
      rows: [
        {
          id: 716,
          cells: { master: { value: 'Subscribe with partners' }, german: { value: 'Anmelden mit Partner:' } },
        },
        { id: 398, cells: { master: { value: 'Login with partners' }, german: { value: '' } } },
        { id: 1, cells: { master: { value: 'Cart' } } },
      ],
    },
  };

  test('key → text in the language, master text when the language has none', () => {
    expect(phrasesFromList(list, 'german')).toEqual({
      subscribe_with_partners: 'Anmelden mit Partner:',
      login_with_partners: 'Login with partners',
      cart: 'Cart',
    });
  });

  test('unexpected shape → empty', () => {
    expect(phrasesFromList({ success: false }, 'german')).toEqual({});
  });
});

describe('replacePlaceholders', () => {
  test('known keys replaced, unknown left as they are', () => {
    expect(
      replacePlaceholders('<b>[[subscribe_with_partners]]</b> [[nope]]', {
        subscribe_with_partners: 'Anmelden mit Partner:',
      }),
    ).toBe('<b>Anmelden mit Partner:</b> [[nope]]');
  });
  test('no phrases → unchanged', () => {
    expect(replacePlaceholders('[[a]]', {})).toBe('[[a]]');
  });
});

test('two masters with the same key: the first row (lowest id) wins', () => {
  const list = {
    result: {
      rows: [
        { id: 16, cells: { master: { value: 'Login' }, polish: { value: 'Zaloguj' } } },
        { id: 84, cells: { master: { value: 'Login' }, polish: { value: 'Logowanie' } } },
      ],
    },
  };
  expect(phrasesFromList(list, 'polish').login).toBe('Zaloguj');
});
