/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { isOverlayRequest, type PreviewPayload, rewriteCollectBlocks } from './rewrite';

const payload: PreviewPayload = {
  type: 'subscription',
  showplace: 'centralcorner',
  main: '<div>main</div>',
  customer: '<div>customer</div>',
  corner: '<div>corner</div>',
  cornerDelaySeconds: 180,
};

describe('isOverlayRequest', () => {
  test('collect_blocks with show_front_overlay', () => {
    expect(
      isOverlayRequest('/js_backend_shop.php', {
        fn: 'collect_blocks',
        functions: ['alerttext', 'show_front_overlay'],
      }),
    ).toBe(true);
  });
  test('collect_blocks without show_front_overlay', () => {
    expect(isOverlayRequest('/js_backend_shop.php', { fn: 'collect_blocks', functions: ['header_block'] })).toBe(false);
  });
  test('other fn, other url, string data', () => {
    expect(isOverlayRequest('/js_backend_shop.php', { fn: 'add_offer_reminder' })).toBe(false);
    expect(isOverlayRequest('/other.php', { fn: 'collect_blocks', functions: ['show_front_overlay'] })).toBe(false);
    expect(isOverlayRequest('/js_backend_shop.php', 'fn=collect_blocks')).toBe(false);
  });
});

describe('rewriteCollectBlocks', () => {
  test('subscription payload', () => {
    const input = { res: { ajax_prices: 1, show_front_overlay_general: 'x', show_front_overlay_general_delay: 5 } };
    const out = rewriteCollectBlocks(input, payload);
    expect(out.res).toEqual({
      ajax_prices: 1,
      show_front_overlay_subscription: '<div>main</div>',
      show_front_overlay_subscription_delay: 0,
      show_front_overlay_subscription_showplace: 'centralcorner',
      show_front_overlay_subscription_corner: '<div>corner</div>',
      show_front_overlay_subscription_corner_delay: 180,
      show_front_overlay_html_customer: '<div>customer</div>',
    } as any);
    expect(input.res.show_front_overlay_general).toBe('x');
  });

  test('general payload replaces subscription keys', () => {
    const out = rewriteCollectBlocks(
      { res: { show_front_overlay_subscription: 'old', show_front_overlay_html_customer: 'old' } },
      { ...payload, type: 'general', showplace: 'center' },
    );
    expect(out.res).toEqual({
      show_front_overlay_general: '<div>main</div>',
      show_front_overlay_general_delay: 0,
      show_front_overlay_general_showplace: 'center',
      show_front_overlay_general_corner: '<div>corner</div>',
      show_front_overlay_general_corner_delay: 180,
      show_front_overlay_html_customer: '<div>customer</div>',
    } as any);
  });

  test('empty corner and customer leave no keys', () => {
    const out = rewriteCollectBlocks({ res: {} }, { ...payload, corner: '', customer: '' }) as any;
    expect(Object.keys(out.res).sort()).toEqual([
      'show_front_overlay_subscription',
      'show_front_overlay_subscription_delay',
      'show_front_overlay_subscription_showplace',
    ]);
  });

  test('missing res is created', () => {
    const out = rewriteCollectBlocks({}, payload) as any;
    expect(out.res.show_front_overlay_subscription).toBe('<div>main</div>');
  });

  test('non-object response is returned as is', () => {
    expect(rewriteCollectBlocks('text', payload)).toBe('text');
    expect(rewriteCollectBlocks(null, payload)).toBe(null);
  });
});
