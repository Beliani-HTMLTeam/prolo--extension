/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
  compareVersions,
  describeNames,
  getChanged,
  getMissing,
  getUnsaved,
  isShared,
  labelOf,
  LANGUAGE_CODES,
  sortLanguages,
} from './model';
import { buildPreview, clampWidth, type PreviewInput } from './render';

const LANGUAGES = Object.keys(LANGUAGE_CODES);

describe('versions', () => {
  const opened = { url: 'a', ordering: '1', size: '2' };

  test('changes of a colleague clash only where the same field was changed here', () => {
    const latest = { url: 'b', ordering: '5', size: '2' };
    expect(compareVersions(opened, latest, { ...opened, url: 'c' })).toEqual({
      clashes: ['url'],
      updates: ['ordering'],
    });
    // both made the same change
    expect(compareVersions(opened, latest, { ...opened, url: 'b' })).toEqual({ clashes: [], updates: ['ordering'] });
  });

  test('line breaks are no change', () => {
    expect(getChanged({ html: '\r\na\r\nb' }, { html: 'a\nb' })).toEqual([]);
    expect(getUnsaved({ html: 'a\n' }, { html: 'a' })).toEqual([]);
    expect(getUnsaved({ html: 'a' }, { html: 'b' })).toEqual(['html']);
  });

  test('the ways the server writes "nothing", and orders it does not keep', () => {
    const sent = { ordering: '', deactivate_from_date: '', 'mobile_pic_delete[polish]': '1', url: '' };
    const stored = { ordering: '0', deactivate_from_date: '0000-00-00', 'mobile_pic_delete[polish]': '', url: 'x' };
    expect(getUnsaved(sent, stored)).toEqual(['url']);
  });
});

describe('labels', () => {
  test('languages of a field together', () => {
    expect(describeNames(['banner_text[polish]', 'banner_text[english]', 'shops[]', 'mobile_pic[german]'])).toBe(
      'Banner text (PL, UK), Shops, Image mobile (CHDE)',
    );
    expect(describeNames(LANGUAGES.map(item => `html[${item}]`))).toBe('HTML code desktop (19 languages)');
  });

  test('countdown of both devices', () => {
    expect(labelOf('countdown_position_top')).toBe('Countdown position top');
    expect(labelOf('mobile_color_countdown_text')).toBe('Countdown mobile text');
    expect(labelOf('mobile_pic_size[px][danish]')).toBe('SVG size mobile (DK)');
  });

  test('unknown languages stay behind the known ones', () => {
    expect(sortLanguages(['greek', 'polish', 'english'])).toEqual(['english', 'polish', 'greek']);
  });
});

describe('checks', () => {
  test('a value of all languages', () => {
    const values = {
      'html[english]': '\r\na',
      'html[polish]': 'a\n',
      'mobile_html[english]': 'a',
      'mobile_html[polish]': '',
    };
    expect(isShared('html', ['english', 'polish'], values)).toBe(true);
    expect(isShared('mobile_html', ['english', 'polish'], values)).toBe(false);
    expect(isShared('banner_text', ['english', 'polish'], values)).toBe(true);
  });

  test('only what other languages have is missing', () => {
    const values = { 'banner_text[english]': 'a', 'banner_text[polish]': ' ', 'html[english]': '', 'html[polish]': '' };
    const hasMedia = (name: string) => name === 'pic[english]';
    expect(getMissing('polish', ['english', 'polish'], values, hasMedia)).toEqual(['Banner text', 'Image desktop']);
    expect(getMissing('english', ['english', 'polish'], values, hasMedia)).toEqual([]);
  });
});

describe('preview', () => {
  const input: PreviewInput = {
    code: '<a href="[[banner_category_url]]"><p style="color:[[banner_text_color]]">[[banner_text]]</p><video autoplay muted><source src="{imageurl src=\'banner\' picid=$banner->id ext=$banner->ext}"></video></a>',
    text: 'Save $& now',
    textColor: '#fff',
    backgroundDesktop: '#eee',
    backgroundMobile: '#ddd',
    media: { url: 'https://x.test/a.mp4?a=1&b=2', kind: 'video' },
    play: true,
  };

  test('placeholders are filled', () => {
    const html = buildPreview(input)!;
    expect(html).toContain('<source src="https://x.test/a.mp4?a=1&amp;b=2">');
    expect(html).toContain('<p style="color:#fff">Save $& now</p>');
    expect(html).toContain('<video autoplay muted>');
    expect(buildPreview({ ...input, play: false })).toContain('<video muted>');
  });

  test('without code the image alone, without both nothing', () => {
    expect(buildPreview({ ...input, code: ' ', media: { url: 'a.png', kind: 'image' } })).toContain('<img src="a.png"');
    expect(buildPreview({ ...input, code: '', media: null })).toBeNull();
  });

  test('width', () => {
    expect([clampWidth(100), clampWidth(500.4), clampWidth(NaN), clampWidth(9999)]).toEqual([280, 500, 280, 3840]);
  });
});
