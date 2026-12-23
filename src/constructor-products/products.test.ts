/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { EngineEvent } from '@/entrypoints/saved_details.content/engine/fetchSaList';
import { parseProductIds } from './protocol';
import { toProductsResult } from './result';

const slaveEvent = (masterId: string, id: string, username: string, masterSa: string, inactive = '0'): EngineEvent => ({
  type: 'slave',
  masterId,
  slave: { id, username },
  result: {
    ok: true,
    attempts: 1,
    value: {
      id,
      article_name: 'LYNN',
      saved_params: { username, master_sa: masterSa, ShopPrice: '9.99' },
      data: { id, username, master_sa: masterSa, inactive },
    },
  },
});

const metaEvent = (masterId: string, slaves: Array<[string, string]>): EngineEvent => ({
  type: 'meta',
  masterId,
  meta: { name: 'LYNN', description: {}, skipped: [], slaves: slaves.map(([id, username]) => ({ id, username })) },
});

describe('constructor products', () => {
  test('ids: only digits, no duplicates', () => {
    expect(parseProductIds([12, '12', '13', '1&x=2', null])).toEqual(['12', '13']);
    expect(parseProductIds('12')).toEqual([]);
  });

  test('rows are grouped per product, without rows of another master', () => {
    const { products, failed } = toProductsResult(
      ['1', '2'],
      [
        metaEvent('1', [
          ['1', 'Beliani'],
          ['11', 'Beliani UK'],
          ['12', 'Beliani UK'],
        ]),
        slaveEvent('1', '1', 'Beliani', ''),
        slaveEvent('1', '11', 'Beliani UK', '999'),
        slaveEvent('1', '12', 'Beliani UK', '1', '1'),
        metaEvent('2', [['2', 'Beliani']]),
        slaveEvent('2', '2', 'Beliani', ''),
      ],
    );
    expect(products.map(({ id, rows }) => [id, rows.map(row => [row.id, row.data.inactive])])).toEqual([
      [
        '1',
        [
          ['1', false],
          ['12', true],
        ],
      ],
      ['2', [['2', false]]],
    ]);
    expect(failed).toEqual([]);
  });

  test('a product with a failed request is reported once and keeps its good rows', () => {
    const failure = { reason: 'http', status: 503, message: 'HTTP 503', attempts: 4 } as const;
    const { products, failed } = toProductsResult(
      ['1', '2'],
      [
        metaEvent('1', [
          ['1', 'Beliani'],
          ['11', 'Beliani UK'],
        ]),
        slaveEvent('1', '1', 'Beliani', ''),
        { type: 'slave', masterId: '1', slave: { id: '11', username: 'Beliani UK' }, result: { ok: false, failure } },
        { type: 'meta-failed', masterId: '2', kind: 'slaves', failure },
      ],
    );
    expect(products.map(({ rows }) => rows.length)).toEqual([1, 0]);
    expect(failed).toEqual([
      { id: '1', message: 'Beliani UK: HTTP 503' },
      { id: '2', message: 'HTTP 503' },
    ]);
  });
});
