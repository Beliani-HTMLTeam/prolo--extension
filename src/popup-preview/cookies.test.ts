/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { readCookies, restoreCookieStrings } from './cookies';

describe('readCookies', () => {
  test('picks the named cookies, missing ones are null', () => {
    expect(
      readCookies('a=1; off_mobile=0; shop_show_overlay=%7B%7D', ['off_mobile', 'shop_show_overlay', 'x']),
    ).toEqual({
      off_mobile: '0',
      shop_show_overlay: '%7B%7D',
      x: null,
    });
  });
});

describe('restoreCookieStrings', () => {
  test('re-sets present values and deletes the ones that did not exist', () => {
    expect(restoreCookieStrings({ off_mobile: '0', newsletter_user_subscribed: null })).toEqual([
      'off_mobile=0; path=/',
      'newsletter_user_subscribed=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/',
    ]);
  });
});
