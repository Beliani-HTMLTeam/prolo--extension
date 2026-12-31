/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { PlanningRow } from './api';
import {
  cleanupCutoff,
  defaultGroupDates,
  defaultPlanTime,
  extractSundaySubjects,
  groupByFamily,
  isFuturePlan,
  isStartable,
  nextSunday,
  selectCleanup,
  selectPacks,
  sharedPlan,
  toPlanValue,
} from './logic';
import { parseFamily, shopCode, type NewsletterInfo } from './families';
import { checkPack, parseApproved, parseQaSheet, qaSheetTab, qaSheetUrl } from './approval';

const row = (p: Partial<PlanningRow>): PlanningRow => ({
  id: 1,
  user_name: 'Kamil Kazaniecki',
  datetime: '2026-12-03 10:00:00',
  plan: null,
  started: null,
  spam_id: 1,
  subject: 'Regular subject',
  group_title: null,
  emails_added: 0,
  emails_success: 0,
  finished: true,
  inactive: false,
  ...p,
});

const info = (family: string, shop = ''): NewsletterInfo => ({ family, shop });

describe('toPlanValue', () => {
  test('07:00 by default', () => {
    expect(toPlanValue('2026-12-04')).toBe('2026-12-04 07:00');
    expect(toPlanValue(' 2026-12-04 ')).toBe('2026-12-04 07:00');
  });
  test('own time', () => {
    expect(toPlanValue('2026-12-04', '15:30')).toBe('2026-12-04 15:30');
    expect(toPlanValue('2026-12-04', '')).toBeNull();
    expect(toPlanValue('2026-12-04', '24:00')).toBeNull();
  });
  test('rejects invalid input', () => {
    expect(toPlanValue('04.12.2026')).toBeNull();
    expect(toPlanValue('')).toBeNull();
    expect(toPlanValue('2026-02-31')).toBeNull();
  });
});

describe('dates', () => {
  test('nextSunday is strictly after', () => {
    expect(nextSunday('2026-12-03')).toBe('2026-12-06'); // Thu → Sun
    expect(nextSunday('2026-12-06')).toBe('2026-12-13'); // Sun → next Sun
  });
  test('cleanup cutoff = 14 days back, rounded to Monday', () => {
    expect(cleanupCutoff(new Date(2026, 11, 3))).toBe('2026-11-16'); // 19 Nov (Thu) → Mon 16 Nov
    expect(cleanupCutoff(new Date(2026, 11, 20))).toBe('2026-11-30'); // 6 Dec (Sun) → Mon 30 Nov
  });
  test('sharedPlan: one future plan for all packs', () => {
    const now = '2026-12-03 10:15';
    const shared = (...plans: (string | null)[]) =>
      sharedPlan(
        plans.map(plan => row({ plan })),
        now,
      );
    expect(shared('2026-12-04 07:00', '2026-12-04 07:00')).toEqual({ date: '2026-12-04', time: '07:00' });
    expect(shared('2026-12-04 07:00', '2026-12-05 07:00')).toBeNull();
    expect(shared('2026-12-04 15:00')).toBeNull(); // later days are 07:00 only
    expect(shared('2026-12-03 15:00', '2026-12-03 15:00')).toEqual({ date: '2026-12-03', time: '15:00' });
    expect(shared('2026-12-03 10:15')).toBeNull(); // fresh pack, created this minute
    expect(shared('2026-12-03 07:00')).toBeNull(); // already past
    expect(shared(null)).toBeNull();
  });
  test('isFuturePlan: the current minute is past', () => {
    const now = '2026-12-28 10:15';
    expect(isFuturePlan('2026-12-28 10:14', now)).toBe(false);
    expect(isFuturePlan('2026-12-28 10:15', now)).toBe(false);
    expect(isFuturePlan('2026-12-28 10:16', now)).toBe(true);
    expect(isFuturePlan('2026-12-27 23:00', now)).toBe(false);
    expect(isFuturePlan(null, now)).toBe(false);
  });
  test('defaultPlanTime: empty only when 07:00 today is past', () => {
    expect(defaultPlanTime('2026-12-28', '2026-12-28 06:59')).toBe('07:00');
    expect(defaultPlanTime('2026-12-28', '2026-12-28 07:00')).toBe('');
    expect(defaultPlanTime('2026-12-29', '2026-12-28 10:15')).toBe('07:00');
  });
});

test('selectPacks: own, active, created that day', () => {
  const rows = [
    row({ id: 1 }),
    row({ id: 2, subject: 'Sunday one' }),
    row({ id: 3, user_name: 'Dmytro Krapyvianskyi' }),
    row({ id: 4, datetime: '2026-12-02 10:00:00' }),
    row({ id: 5, inactive: true }),
  ];
  expect(selectPacks(rows, { userName: 'Kamil Kazaniecki', createdOn: '2026-12-03' }).map(r => r.id)).toEqual([1, 2]);
});

describe('family grouping', () => {
  const sunday = new Set(['Weekly rewind into last week’s best campaigns']);
  const packs = [
    row({ id: 1, spam_id: 102 }),
    row({ id: 2, spam_id: 101 }),
    row({ id: 3, spam_id: 201, subject: '  Weekly rewind into last week’s   best campaigns ' }),
    row({ id: 4, spam_id: 302 }),
    row({ id: 5, spam_id: 401 }),
    row({ id: 6, spam_id: 999 }),
  ];
  // 101 (CHDE) / 102 → family 12, 201 → Sunday family 13, 302 (UK) → family 9 (its CHDE 300 has no pack),
  // 401 → no family, 999 → not looked up
  const families = new Map([
    [101, info('12', 'CHDE')],
    [102, info('12', 'PL')],
    [201, info('13', 'UK')],
    [300, info('9', 'CHDE')],
    [302, info('9', 'UK')],
    [401, info('')],
  ]);
  const groups = groupByFamily(packs, families, sunday);

  test('groups by family, ordered by family id, unresolved last', () => {
    expect(groups.map(g => [g.key, g.packs.map(r => r.id)])).toEqual([
      ['f9', [4]],
      ['f12', [1, 2]],
      ['f13', [3]],
      ['n401', [5]],
      ['?999', [6]],
    ]);
    expect(groups.map(g => g.sunday)).toEqual([false, false, true, false, false]);
    expect(groups.at(-1)?.pending).toBe(true);
  });

  test('title: CHDE newsletter when planned, else another planned one', () => {
    expect(groups.map(g => g.title)).toEqual([
      { newsletterId: 302, shop: 'UK' },
      { newsletterId: 101, shop: 'CHDE' },
      { newsletterId: 201, shop: 'UK' },
      { newsletterId: 401, shop: '' },
      { newsletterId: 999, shop: '' },
    ]);
  });

  test('default dates: regular families one day apart, Sunday family on Sunday', () => {
    expect(defaultGroupDates(groups, '2026-12-03')).toEqual({
      f9: '2026-12-04',
      f12: '2026-12-05',
      f13: '2026-12-06',
      n401: '2026-12-06',
    });
  });
});

test('parseFamily reads members with seller and language', () => {
  const html = `<table><tr><td><a href="/news_email.php?id=5">other table</a></td></tr></table>
    <h3>Newsletter family   #1251 </h3><table class="tablesorter">
    <thead><tr><th>ID</th><th>Seller name</th><th>Language</th><th>Shop content page</th></tr></thead><tbody>
    <tr><td><form><div><a href="/news_email.php?id=47989"><b>47989</b></a><button>(x)</button></div></form></td>
      <td>Beliani</td><td>german</td><td></td></tr>
    <tr><td><a href="/news_email.php?id=47993"><b>47993</b></a></td><td> Beliani BE </td><td>french</td><td></td></tr>
    <tr><td><a href="/news_email.php?id=48011"><b>48011</b></a></td><td>Beliani UK</td><td>english</td><td></td></tr>
    </tbody></table>
    <a href="/news_email.php?id=7">after</a>`;
  expect(parseFamily(html)).toEqual({
    familyId: '1251',
    members: [
      { id: 47989, seller: 'Beliani', language: 'german' },
      { id: 47993, seller: 'Beliani BE', language: 'french' },
      { id: 48011, seller: 'Beliani UK', language: 'english' },
    ],
  });
  expect(parseFamily('<p>no family</p>')).toEqual({ familyId: null, members: [] });
});

test('shopCode', () => {
  expect(shopCode('Beliani', 'german')).toBe('CHDE');
  expect(shopCode('Beliani', 'french')).toBe('CHFR');
  expect(shopCode('Beliani BE', 'dutch')).toBe('BENL');
  expect(shopCode('Beliani BE', 'french')).toBe('BEFR');
  expect(shopCode('Beliani AT', 'germanDE')).toBe('AT');
  expect(shopCode('Beliani SP', 'spanish')).toBe('SP');
  expect(shopCode('Other', 'german')).toBe('');
});

describe('approval check', () => {
  const sheet = parseQaSheet({
    cols: [
      { label: '', type: 'date' },
      { label: 'Day', type: 'string' },
      { label: 'Url', type: 'string' },
    ],
    rows: [
      { c: [null, { v: '2026' }, null] },
      {
        c: [
          { v: 'Date(2026,11,4)' },
          { v: 'Friday' },
          { v: 'https://www.prologistics.info/react/logs/issue_logs/546087' },
        ],
      },
      { c: [{ v: 'Date(2026,11,5)' }, { v: 'Saturday' }, null] },
      {
        c: [
          { v: 'Date(2026,11,6)' },
          { v: 'Sunday' },
          { v: 'https://www.prologistics.info/react/logs/issue_logs/563602' },
        ],
      },
    ],
  });

  test('parseQaSheet: 0-based gviz month, rows without link skipped', () => {
    expect([...sheet]).toEqual([
      ['2026-12-04', [546087]],
      ['2026-12-06', [563602]],
    ]);
  });

  test('parseQaSheet: 2027 tab ("ISSUE LINK"), banner rows without a date skipped', () => {
    const link = (id: number) => ({ v: `https://www.prologistics.info/react/logs/issue_logs/${id}` });
    const sheet2027 = parseQaSheet({
      cols: [
        { label: '', type: 'date' },
        { label: 'Day', type: 'string' },
        { label: 'ISSUE LINK', type: 'string' },
      ],
      rows: [
        { c: [{ v: 'Date(2027,0,1)' }, { v: 'Friday' }, link(573230)] },
        { c: [null, null, link(574895)] },
        { c: [{ v: 'Date(2027,0,2)' }, { v: 'Saturday' }, null] },
      ],
    });
    expect([...sheet2027]).toEqual([['2027-01-01', [573230]]]);
  });

  test('qaSheetTab: own tab from 2027-01-01', () => {
    expect(qaSheetTab('2026-12-31')).toBe('365433575');
    expect(qaSheetTab('2027-01-01')).toBe('319201934');
    expect(qaSheetUrl('2027-01-01')).toEndWith('/edit?gid=319201934#gid=319201934');
  });

  const approved = parseApproved([
    { title: 'LPs approved', checkpoints: [{ description: 'UK\thttps://x/shop_content.php?id=1', done: '1' }] },
    {
      title: 'Newsletter Testing approved',
      checkpoints: [
        { description: 'CHDE\thttps://www.prologistics.info/news_email.php?id=49953', done: '1' },
        { description: 'UK\thttps://www.prologistics.info/news_email.php?id=49975', done: '0' },
      ],
    },
    {
      title: 'Newsletter Testing approved group B',
      checkpoints: [{ description: 'PL\thttps://www.prologistics.info/news_email.php?id=49968', done: '1' }],
    },
  ]);

  test('parseApproved: only "Newsletter Testing approved…" checklists', () => {
    expect([...approved]).toEqual([
      [49953, true],
      [49975, false],
      [49968, true],
    ]);
  });

  const loaded = new Map<number, Map<number, boolean> | Error>([
    [546087, approved],
    [563602, new Error('HTTP 500')],
  ]);
  const check = (p: Partial<PlanningRow>) => checkPack(row(p), sheet, loaded);

  test('ok only when the newsletter is ticked in the issue of the pack date', () => {
    expect(check({ spam_id: 49953, plan: '2026-12-04 07:00' }).ok).toBe(true);
    expect(check({ spam_id: 49968, plan: '2026-12-04 07:00' }).ok).toBe(true);
  });
  test('planned ahead / other day → not ok', () => {
    const r = check({ spam_id: 49953, plan: '2026-12-07 07:00' });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('no issue in the QA sheet for 2026-12-07');
    expect(check({ spam_id: 49953, plan: '2026-12-05 07:00' }).ok).toBe(false); // day without link
  });
  test('not ticked, other newsletter, failed load, no plan → not ok', () => {
    expect(check({ spam_id: 49975, plan: '2026-12-04 07:00' }).reason).toContain('not ticked');
    expect(check({ spam_id: 11111, plan: '2026-12-04 07:00' }).reason).toContain('not in the approved checklist');
    expect(check({ spam_id: 49953, plan: '2026-12-06 07:00' }).reason).toContain('HTTP 500');
    expect(check({ spam_id: 49953, plan: null }).ok).toBe(false);
  });
});

test('isStartable never re-arms a sent row', () => {
  expect(isStartable(row({ finished: true }))).toBe(true);
  expect(isStartable(row({ finished: true, started: '2026-12-03 07:00:01' }))).toBe(false);
  expect(isStartable(row({ finished: false }))).toBe(false);
});

test('selectCleanup', () => {
  const rows = [
    row({ id: 1, datetime: '2026-11-16 23:00:00' }),
    row({ id: 2, datetime: '2026-11-17 00:00:00' }),
    row({ id: 3, datetime: '2026-11-01 00:00:00', inactive: true }),
  ];
  expect(selectCleanup(rows, '2026-11-16').map(r => r.id)).toEqual([1]);
});

test('extractSundaySubjects', () => {
  const cells = [
    ['Newsletter', 'Subject Line 1', 12],
    ['Get an exclusive look', '', 'Podsumowanie  najlepszych'],
    ...Array.from({ length: 10 }, () => ['row']),
  ];
  expect([...extractSundaySubjects(cells)]).toEqual(['Get an exclusive look', 'Podsumowanie najlepszych', 'row']);
});
