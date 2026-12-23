/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { EngineEvent, MasterMeta } from './engine/fetchSaList';
import {
  createState,
  dashboardReducer,
  masterStatus,
  selectFailures,
  selectInactive,
  selectOutputRows,
  selectProgress,
  selectRetryJobs,
  type DashboardState,
} from './model';
import type { ProductRaw } from './types';

const meta = (name: string, sellers: Array<[string, string]>, skipped: Array<[string, string]> = []): MasterMeta => ({
  name,
  description: { automatic_titles: { english: `${name} Bed` }, big_html: 'x'.repeat(100) },
  slaves: sellers.map(([id, username]) => ({ id, username })),
  skipped: skipped.map(([id, username]) => ({ id, username })),
});

const raw = (id: string, username: string, master: string, inactive = false, name = 'LYNN'): ProductRaw => ({
  id,
  article_name: name,
  shop_description: { automatic_titles: { english: `${name} Bed` } },
  saved_params: { username, master_sa: master, ShopPrice: '99.99', ShopHPrice: '149.99' },
  data: { id, username, master_sa: master, inactive: inactive ? '1' : '0' },
});

const ok = (masterId: string, slaveId: string, username: string, row: ProductRaw): EngineEvent => ({
  type: 'slave',
  masterId,
  slave: { id: slaveId, username },
  result: { ok: true, value: row, attempts: 1 },
});

const fail = (masterId: string, slaveId: string, username: string): EngineEvent => ({
  type: 'slave',
  masterId,
  slave: { id: slaveId, username },
  result: { ok: false, failure: { reason: 'http', status: 503, message: 'HTTP 503', attempts: 4 } },
});

const apply = (state: DashboardState, ...events: EngineEvent[]) => dashboardReducer(state, { type: 'engine', events });

const name = (id: string) => `SA ${id}`;

describe('dashboard model', () => {
  const base = createState(['1', '2', '3']);
  const run = dashboardReducer(base, {
    type: 'run-start',
    jobs: [0, 1, 2].map(i => ({ masterId: String(i + 1), index: i })),
  });

  const state = dashboardReducer(
    apply(
      run,
      {
        type: 'meta',
        masterId: '1',
        meta: meta(
          'LYNN',
          [
            ['1', 'Beliani'],
            ['11', 'Beliani UK'],
            ['12', 'Beliani FI'],
          ],
          [['13', 'FR_Design']],
        ),
      },
      { type: 'slave-start', masterId: '1', slaveIds: ['1', '11', '12'] },
      ok('1', '1', 'Beliani', raw('1', 'Beliani', '0')),
      ok('1', '11', 'Beliani UK', raw('11', 'Beliani UK', '1')),
      ok('1', '12', 'Beliani FI', raw('12', 'Beliani FI', '1', true)),
      { type: 'master-done', masterId: '1' },
      {
        type: 'meta',
        masterId: '2',
        meta: meta('SEUL', [
          ['2', 'Beliani'],
          ['21', 'Beliani UK'],
        ]),
      },
      ok('2', '2', 'Beliani', raw('2', 'Beliani', '0', true, 'SEUL')),
      fail('2', '21', 'Beliani UK'),
      {
        type: 'meta-failed',
        masterId: '3',
        kind: 'slaves',
        failure: { reason: 'timeout', message: 'timeout', attempts: 4 },
      },
    ),
    { type: 'run-end', at: 1000, kind: 'details' },
  );

  test('status per master', () => {
    expect(state.masters.map(masterStatus)).toEqual(['ok', 'failed', 'failed']);
  });

  test('cache keeps only automatic_titles of the description', () => {
    expect(state.masters[0].meta?.description).toEqual({ automatic_titles: { english: 'LYNN Bed' } });
  });

  test('progress counts masters, slaves, failures and skipped sellers', () => {
    expect(selectProgress(state)).toEqual({
      namesDone: 2,
      mastersDone: 3,
      mastersTotal: 3,
      slavesDone: 5,
      slavesTotal: 5,
      slavesTotalFinal: true,
      retrying: 0,
      failed: 2,
      skipped: 1,
    });
  });

  test('a full refetch (reset) keeps the names, drops the details', () => {
    const fresh = dashboardReducer(state, { type: 'reset', masterIds: ['1', '2', '3'] });
    expect(fresh.masters.map(master => master.name)).toEqual(state.masters.map(master => master.name));
    expect(fresh.masters.every(master => !master.meta && master.slaves.length === 0)).toBe(true);
    expect(fresh.fetchedAt).toBeUndefined();
  });

  test('output has only real rows, in list order, in products.json format', () => {
    const rows = selectOutputRows(state);
    expect(rows.map(row => row.data.id)).toEqual(['1', '11', '12', '2']);
    expect(rows.every(row => row.saved_params.username && row.data.id)).toBe(true);
    expect(rows[0].shop_description?.english.title).toBe('LYNN Bed');
    expect(rows[1].shop_description).toBeUndefined();
  });

  test('output says which rows are inactive', () => {
    expect(selectOutputRows(state).map(row => [row.data.id, row.data.inactive])).toEqual([
      ['1', false],
      ['11', false],
      ['12', true],
      ['2', true],
    ]);
  });

  test('failures list slave and master failures', () => {
    const failures = selectFailures(state, name);
    expect(failures.map(item => [item.masterId, item.kind, item.slaveId, item.message])).toEqual([
      ['2', 'slave', '21', 'HTTP 503'],
      ['3', 'slaves', undefined, 'timeout'],
    ]);
  });

  test('retry jobs: single slaves when meta is known, the whole master otherwise', () => {
    const jobs = selectRetryJobs(state);
    expect(jobs.map(job => [job.masterId, job.slaveIds])).toEqual([
      ['2', ['21']],
      ['3', undefined],
    ]);
    expect(jobs[0].meta?.name).toBe('SEUL');
    expect(selectRetryJobs(state, '3').map(job => job.masterId)).toEqual(['3']);
  });

  test('inactive: some countries vs everywhere, by own rows only', () => {
    const inactive = selectInactive(state, name);
    expect(inactive).toEqual([
      { masterId: '1', name: 'LYNN', everywhere: false, countries: ['FI'], notListed: [] },
      { masterId: '2', name: 'SEUL', everywhere: true, countries: ['Master'], notListed: ['FI', 'UK'] },
    ]);
  });

  test('an inactive old slave of another master does not make the product inactive', () => {
    const other = apply(
      createState(['5']),
      {
        type: 'meta',
        masterId: '5',
        meta: meta('NIMES', [
          ['50', 'Beliani UK'],
          ['5', 'Beliani'],
          ['51', 'Beliani UK'],
        ]),
      },
      ok('5', '50', 'Beliani UK', raw('50', 'Beliani UK', '999', true)),
      ok('5', '5', 'Beliani', raw('5', 'Beliani', '0')),
      ok('5', '51', 'Beliani UK', raw('51', 'Beliani UK', '5')),
    );
    expect(selectInactive(other, name)).toEqual([]);
    expect(other.masters[0].slaves[0].ownMaster).toBe(false);
  });

  test('a cancelled run leaves loading slaves as not fetched', () => {
    const cancelled = dashboardReducer(
      apply(
        createState(['7']),
        {
          type: 'meta',
          masterId: '7',
          meta: meta('VOSS', [
            ['7', 'Beliani'],
            ['71', 'Beliani UK'],
          ]),
        },
        { type: 'slave-start', masterId: '7', slaveIds: ['7', '71'] },
        ok('7', '7', 'Beliani', raw('7', 'Beliani', '0')),
      ),
      { type: 'run-end', at: 1, kind: 'details' },
    );
    expect(cancelled.masters[0].slaves.map(slave => slave.status)).toEqual(['ok', 'pending']);
    expect(masterStatus(cancelled.masters[0])).toBe('incomplete');
    expect(selectRetryJobs(cancelled)[0].slaveIds).toEqual(['71']);
  });
});
