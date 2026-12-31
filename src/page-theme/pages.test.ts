/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { findRebuiltPage } from './pages';

const rootOf = (address: string) => findRebuiltPage(new URL(address, 'https://www.prologistics.info'))?.rootId ?? null;

describe('findRebuiltPage', () => {
  test('finds rebuilt pages', () => {
    expect(rootOf('/start.php')).toBe('prolo-start-page-root');
    expect(rootOf('/react/logs/issue_logs?board=13')).toBe('prolo-issue-list-root');
    expect(rootOf('/shop_banner.php?id=13579&shop_id=1')).toBe('prolo-shop-banner-root');
  });

  test('leaves native pages alone', () => {
    expect(rootOf('/react/logs/issue_logs/158661/')).toBeNull();
    expect(rootOf('/react/settings_page/shop_catalogue_settings/')).toBeNull();
    expect(rootOf('/shop_banner.php')).toBeNull();
    expect(rootOf('/shop_cat.php?id=1')).toBeNull();
    expect(rootOf('/shop_banners.php')).toBeNull();
  });

  test('knows a category that opens in the light page', () => {
    expect(rootOf('/react/settings_page/shop_catalogue_settings/#shop_cat?cat_id=12&shop_id=1')).toBe(
      'prolo-shop-cat-root',
    );
  });
});
