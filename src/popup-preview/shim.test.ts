/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { createPayloadGate, frameRole, isTrackerScript, isTrackingRequest } from './shim';

describe('frameRole', () => {
  test('from the hash of the first load', () => {
    expect(frameRole('#pp-frame=mobile', '', true)).toBe('mobile');
  });
  test('from window.name after a navigation inside the frame', () => {
    expect(frameRole('', 'pp-frame-desktop', true)).toBe('desktop');
  });
  test('top-level page is never a preview frame', () => {
    expect(frameRole('#pp-frame=mobile', '', false)).toBeNull();
  });
  test('unknown or missing role', () => {
    expect(frameRole('#pp-frame=x', '', true)).toBeNull();
    expect(frameRole('', '', true)).toBeNull();
    expect(frameRole('', 'some-other-name', true)).toBeNull();
  });
});

describe('createPayloadGate', () => {
  test('wait before set resolves with the later value', async () => {
    const gate = createPayloadGate<number>();
    const waiting = gate.wait();
    gate.set(1);
    expect(await waiting).toBe(1);
  });
  test('last set wins for later waits', async () => {
    const gate = createPayloadGate<number>();
    gate.set(1);
    gate.set(2);
    expect(await gate.wait()).toBe(2);
  });
});

describe('isTrackingRequest', () => {
  test("the shop's RUM beacon", () => {
    expect(isTrackingRequest('/rum_collect.php')).toBe(true);
    expect(isTrackingRequest('https://www.beliani.pl/rum_collect.php?x=1')).toBe(true);
  });
  test('shop requests pass', () => {
    expect(isTrackingRequest('/js_backend_shop.php')).toBe(false);
    expect(isTrackingRequest('https://pictureserver.net/pic.jpg')).toBe(false);
  });
});

describe('isTrackerScript (scripts kept out of preview frames)', () => {
  test.each([
    'https://www.googletagmanager.com/gtm.js?id=GTM-PNK3FP',
    'https://www.beliani.pl/sumj/geUW_CxXrHn547qP5iwHQvca36WMZ4b26uDLTjnd_hcn8BPgecMj',
    'https://www.redditstatic.com/ads/pixel.js',
    'https://bzrcdn.openai.com/sdk/oaiq.min.js',
    'https://connect.facebook.net/en_US/fbevents.js',
    'https://www.beliani.pl/7dgiuakb/sdk.js',
    'https://www.clarity.ms/tag/abc',
    'https://analytics.tiktok.com/i18n/pixel/events.js',
    'https://s.pinimg.com/ct/core.js',
    'https://bat.bing.com/bat.js',
    'https://cdn-eu.pagesense.io/js/x.js',
  ])('blocks %s', src => {
    expect(isTrackerScript(src, '')).toBe(true);
  });

  test('blocks an inline loader of the Google tag gateway', () => {
    const text =
      "(function(w,d,s,l,i){w[l]=w[l]||[];function g(){w[l].push(arguments)};g('set','developer_id.dY2E1Nz',true);" +
      "var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='/sumj/abc';f.parentNode.insertBefore(j,f)})(window,document,'script','dataLayer')";
    expect(isTrackerScript('', text)).toBe(true);
  });

  test.each([
    'https://pictureserver.net/js/bundlesJS/desktop/homepage/homepage.js?v=4460',
    'https://app.chaport.com/javascripts/insert.js',
    'https://www.gstatic.com/recaptcha/releases/x/recaptcha__en.js',
    'https://www.beliani.pl/7dgiuakb/init.js',
  ])('keeps %s', src => {
    expect(isTrackerScript(src, '')).toBe(false);
  });

  test('keeps ordinary inline scripts, also ones that push to dataLayer', () => {
    expect(isTrackerScript('', "$('#overlay-layer').remove(); window.dataLayer = window.dataLayer || [];")).toBe(false);
  });
});
