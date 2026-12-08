/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { fetchJson, SessionExpiredError, type FetchImpl } from './fetchJson';
import { startFetchRun, type EngineEvent, type MasterJob, type MasterMeta } from './fetchSaList';
import { CancelledError, RequestQueue } from './requestQueue';
import { isBelianiSeller, isOurCountry, isOurSeller, sellerCountry } from './sellers';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });

const fastQueue = () => new RequestQueue({ concurrency: 4, ratePerSecond: 10_000, basePauseMs: 1 });
const fast = { timeoutMs: 200, baseDelayMs: 1 };

describe('sellers', () => {
  test('Beliani and Beliani <CODE> only', () => {
    expect(isBelianiSeller('Beliani')).toBe(true);
    expect(isBelianiSeller(' Beliani UK ')).toBe(true);
    expect(isBelianiSeller('Beliani.UK')).toBe(true);
    expect(isBelianiSeller('Beliani USA')).toBe(true);
    for (const other of ['FR_Design', 'Design_UK', 'Avandeo', 'Ricardo', 'Allegro PL', 'Beliani uk', 'Belianis', '']) {
      expect(isBelianiSeller(other)).toBe(false);
    }
  });

  test('our shops only: master + the constructor sellers', () => {
    expect(isOurSeller('Beliani')).toBe(true);
    expect(isOurSeller('Beliani.SI')).toBe(true);
    expect(isOurSeller('Beliani BE')).toBe(true);
    for (const other of ['Beliani IE', 'Beliani USA', 'Beliani LU', 'Beliani CA', 'FR_Design', 'Avandeo', '']) {
      expect(isOurSeller(other)).toBe(false);
    }
    expect(isOurCountry('Master')).toBe(true);
    expect(isOurCountry('HR')).toBe(true);
    expect(isOurCountry('IE')).toBe(false);
  });

  test('country from the username suffix, unknown shown as is', () => {
    expect(sellerCountry('Beliani UK')).toBe('UK');
    expect(sellerCountry('Beliani')).toBe('Master');
    expect(sellerCountry('Beliani XYZ')).toBe('XYZ');
    expect(sellerCountry('FR_Design')).toBe('FR_Design');
  });
});

describe('RequestQueue', () => {
  test('never runs more than the concurrency limit, lower priority first', async () => {
    const queue = new RequestQueue({ concurrency: 2, ratePerSecond: 10_000 });
    let active = 0;
    let maxActive = 0;
    const order: number[] = [];
    const task = (n: number) => async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      order.push(n);
      await new Promise(resolve => setTimeout(resolve, 5));
      active--;
    };

    // 0 and 1 start right away, the rest waits and is sorted by priority
    await Promise.all([5, 4, 3, 2, 1, 0].map(n => queue.run(n, task(n))));
    expect(maxActive).toBe(2);
    expect(order.slice(2)).toEqual([0, 1, 2, 3]);
  });

  test('cancel rejects queued tasks and aborts in-flight ones', async () => {
    const queue = new RequestQueue({ concurrency: 1, ratePerSecond: 10_000 });
    let aborted = false;
    const first = queue.run(
      0,
      signal =>
        new Promise<void>(resolve => {
          signal.addEventListener('abort', () => {
            aborted = true;
            resolve();
          });
        }),
    );
    const second = queue.run(0, async () => 'never');
    queue.cancel();
    await first;
    expect(aborted).toBe(true);
    await expect(second).rejects.toBeInstanceOf(CancelledError);
    await expect(queue.run(0, async () => 1)).rejects.toBeInstanceOf(CancelledError);
  });

  test('overload halves concurrency once per pause window and pauses the queue', () => {
    const queue = new RequestQueue({ concurrency: 8, ratePerSecond: 10_000, basePauseMs: 50 });
    queue.reportOverload();
    queue.reportOverload();
    expect(queue.stats.concurrency).toBe(4);
    expect(queue.stats.paused).toBe(true);
    queue.cancel();
  });
});

describe('fetchJson', () => {
  test('retries 5xx and returns the value', async () => {
    const answers = [json({}, 503), json({}, 500), json({ sa: { article_name: 'NIMES' } })];
    const fetchImpl: FetchImpl = async () => answers.shift()!;
    const retries: number[] = [];
    const result = await fetchJson('x', {
      queue: fastQueue(),
      priority: 0,
      pick: (body: any) => body.sa.article_name,
      fetchImpl,
      onRetry: info => retries.push(info.attempt),
      ...fast,
    });
    expect(result).toEqual({ ok: true, value: 'NIMES', attempts: 3 });
    expect(retries).toEqual([1, 2]);
  });

  test('gives up after 3 retries with the last failure', async () => {
    let calls = 0;
    const result = await fetchJson('x', {
      queue: fastQueue(),
      priority: 0,
      pick: body => body,
      fetchImpl: async () => {
        calls++;
        return json({}, 500);
      },
      ...fast,
    });
    expect(calls).toBe(4);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure).toMatchObject({ reason: 'http', status: 500, attempts: 4 });
  });

  test('does not retry other 4xx', async () => {
    let calls = 0;
    const result = await fetchJson('x', {
      queue: fastQueue(),
      priority: 0,
      pick: body => body,
      fetchImpl: async () => {
        calls++;
        return json({}, 404);
      },
      ...fast,
    });
    expect(calls).toBe(1);
    expect(result.ok).toBe(false);
  });

  test('retries invalid JSON, stops the run on a login page', async () => {
    const answers = [html('<b>Fatal error</b>'), json({ ok: 1 })];
    const result = await fetchJson('x', {
      queue: fastQueue(),
      priority: 0,
      pick: body => body,
      fetchImpl: async () => answers.shift()!,
      ...fast,
    });
    expect(result).toMatchObject({ ok: true, attempts: 2 });

    await expect(
      fetchJson('x', {
        queue: fastQueue(),
        priority: 0,
        pick: body => body,
        fetchImpl: async () => html('<form><input type="password" name="pass"></form>'),
        ...fast,
      }),
    ).rejects.toBeInstanceOf(SessionExpiredError);
  });

  test('times out a hanging request', async () => {
    const result = await fetchJson('x', {
      queue: fastQueue(),
      priority: 0,
      pick: body => body,
      maxRetries: 0,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      timeoutMs: 20,
      baseDelayMs: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure.reason).toBe('timeout');
  });
});

describe('startFetchRun', () => {
  const slave = (id: string, username: string) => ({
    sa: { id, data: { id, username, master_sa: '100', inactive: '0' }, saved_params: { username, ShopPrice: '10' } },
  });

  const server =
    (overrides: Record<string, () => Response> = {}): FetchImpl =>
    async url => {
      const override = Object.entries(overrides).find(([part]) => url.includes(part));
      if (override) return override[1]();
      if (url.includes('block=article_name')) return json({ sa: { article_name: 'LYNN' } });
      if (url.includes('block=ShopDesription')) return json({ sa: { automatic_titles: { english: 'LYNN Bed' } } });
      if (url.includes('getList')) {
        return json({
          saCollection: {
            list: [
              { id: '100', username: 'Beliani' },
              { id: '101', username: 'Beliani UK' },
              { id: '102', username: 'FR_Design' },
              { id: '103', username: 'Beliani FI' },
              { id: '104', username: 'Beliani USA' },
            ],
          },
        });
      }
      const id = /id=(\d+)/.exec(url)![1];
      const users: Record<string, string> = { '100': 'Beliani', '101': 'Beliani UK', '103': 'Beliani FI' };
      if (!users[id]) return json({}, 500);
      return json(slave(id, users[id]));
    };

  const run = async (
    fetchImpl: FetchImpl,
    jobs: MasterJob[] = [{ masterId: '100', index: 0 }],
    extra: { namesOnly?: boolean } = {},
  ) => {
    const events: EngineEvent[] = [];
    const fetchRun = startFetchRun(jobs, {
      fetchImpl,
      origin: 'https://x',
      ratePerSecond: 10_000,
      basePauseMs: 1,
      onEvent: event => events.push(event),
      ...fast,
      ...extra,
    });
    const outcome = await fetchRun.promise;
    return { outcome, events };
  };

  test('skips other sellers and attaches name + description to every row', async () => {
    const { outcome, events } = await run(server());
    expect(outcome).toBe('done');

    const meta = events.find(event => event.type === 'meta');
    expect(meta?.type === 'meta' && meta.meta.skipped.map(s => s.username)).toEqual(['FR_Design', 'Beliani USA']);

    const rows = events.flatMap(event => (event.type === 'slave' && event.result.ok ? [event.result.value] : []));
    expect(rows.map(row => row.data?.id).sort()).toEqual(['100', '101', '103']);
    expect(rows.every(row => row.article_name === 'LYNN')).toBe(true);
    expect(rows[0].shop_description.automatic_titles.english).toBe('LYNN Bed');
    expect(events.at(-1)).toEqual({ type: 'master-done', masterId: '100' });
  });

  test('a failed slave is a failure, never a product', async () => {
    const { events } = await run(server({ 'id=103&block=buttons': () => json({}, 500) }));
    const failed = events.filter(event => event.type === 'slave' && !event.result.ok);
    expect(failed).toHaveLength(1);
    expect(failed[0].type === 'slave' && failed[0].slave.id).toBe('103');
    expect(events.filter(event => event.type === 'retry')).toHaveLength(3);
  });

  test('a slave answer without username is a failure (validation)', async () => {
    const { events } = await run(server({ 'id=101&block=buttons': () => json({ sa: { data: { id: '101' } } }) }));
    const failed = events.find(event => event.type === 'slave' && !event.result.ok);
    expect(failed?.type === 'slave' && !failed.result.ok && failed.result.failure.reason).toBe('bad-shape');
  });

  test('a failed slave list fails the master without fetching slaves', async () => {
    const { events } = await run(server({ getList: () => json({}, 404) }));
    expect(events).toEqual([expect.objectContaining({ type: 'meta-failed', masterId: '100', kind: 'slaves' })]);
  });

  test('retry with known meta fetches only the given slaves', async () => {
    const urls: string[] = [];
    const base = server();
    const meta: MasterMeta = {
      name: 'LYNN',
      description: { automatic_titles: {} },
      slaves: [
        { id: '100', username: 'Beliani' },
        { id: '103', username: 'Beliani FI' },
      ],
      skipped: [],
    };
    const { events } = await run(
      async (url, init) => {
        urls.push(url);
        return base(url, init);
      },
      [{ masterId: '100', index: 0, meta, slaveIds: ['103'] } as any],
    );
    expect(urls).toEqual(['https://x/api/condensedSA/getSlave/?id=103&block=buttons']);
    expect(events.filter(event => event.type === 'slave')).toHaveLength(1);
  });

  test('names-only run asks only for the names', async () => {
    const urls: string[] = [];
    const base = server();
    const { outcome, events } = await run(
      async (url, init) => {
        urls.push(url);
        return base(url, init);
      },
      [{ masterId: '100', index: 0 }],
      { namesOnly: true },
    );
    expect(outcome).toBe('done');
    expect(urls.every(url => url.includes('block=article_name'))).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0].type === 'name' && events[0].result.ok && events[0].result.value).toBe('LYNN');
  });

  test('a known name is not requested again', async () => {
    const urls: string[] = [];
    const base = server();
    await run(
      async (url, init) => {
        urls.push(url);
        return base(url, init);
      },
      [{ masterId: '100', index: 0, name: 'LYNN' }],
    );
    expect(urls.some(url => url.includes('block=article_name'))).toBe(false);
  });

  test('a login page stops the whole run', async () => {
    const { outcome } = await run(server({ 'block=buttons': () => html('<input type="password">') }), [
      { masterId: '100', index: 0 },
      { masterId: '200', index: 1 },
    ]);
    expect(outcome).toBe('session-expired');
  });
});
