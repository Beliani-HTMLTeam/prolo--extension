/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { COLUMNS, getExportColumns, getPresetColumns, getPresetLanguages } from './columns';
import { guessLanguages, hasMainLanguage, parseSearch, resolveLanguages, toSearch } from './filters';
import { getLanguageName, getShortName } from './languages';
import {
  applyText,
  buildTree,
  getChecks,
  getTextSource,
  getUnchanged,
  hideCollapsed,
  mergeCategories,
  nextSort,
  readCategory,
  readFailedImports,
  readImportPreview,
  readOptions,
  readPresets,
  readStatusPlan,
  readTexts,
  searchRows,
  sortRows,
  toOneLine,
  type Category,
} from './model';

const SEARCH = '?shop_id=1&status=active&lang%5B%5D=english&lang%5B%5D=polish&only_lang4pics=1';

const raw = (id: number, more: Record<string, unknown> = {}) => ({
  id: String(id),
  parent_id: '0',
  level: 0,
  is_group: '0',
  hidden: '0',
  ordering: '0',
  content_from_cat_id: null,
  taken_by: [],
  automatic_assignation: '1',
  offercount_new: '3',
  offercount_old: '2',
  recache_in_progress: '0',
  ...more,
});
const category = (id: number, more: Partial<Category> = {}): Category => ({ ...readCategory(raw(id)), ...more });
const idsOf = (rows: { category: Category }[]) => rows.map(row => row.category.id);
const LIMITS = { title: 60 };

describe('address', () => {
  test('is read and written in the native format', () => {
    const query = parseSearch(SEARCH);
    expect(query).toEqual({
      shopId: 1,
      status: 'active',
      languages: ['english', 'polish'],
      onlyMainIcon: true,
      text: '',
    });
    expect(toSearch(query)).toBe(SEARCH);
  });

  test('without filters opens the active categories of the first shop', () => {
    const query = parseSearch('');
    expect(query).toMatchObject({ shopId: 1, status: 'active', languages: null, onlyMainIcon: true });
    expect(guessLanguages(query)).toEqual(['english', 'polish']);
    expect(guessLanguages({ ...query, shopId: 3 })).toBeNull();
  });

  test('ignores wrong values', () => {
    expect(parseSearch('?shop_id=x&status=gone&only_lang4pics=0')).toMatchObject({
      shopId: 1,
      status: 'active',
      onlyMainIcon: false,
    });
  });
});

describe('languages', () => {
  const languages = [
    { code: 'german', additional: false },
    { code: 'french', additional: false },
    { code: 'italian', additional: false },
    { code: 'english', additional: false },
    { code: 'polish', additional: true },
  ];

  test('come from the address, the saved ones, or are English and Polish', () => {
    expect(resolveLanguages(['polish', 'french'], { languages, savedLanguages: ['german'] })).toEqual([
      'french',
      'polish',
    ]);
    expect(resolveLanguages(null, { languages, savedLanguages: ['german'] })).toEqual(['german']);
    expect(resolveLanguages(['unknown'], { languages, savedLanguages: [] })).toEqual(['english', 'polish']);
    expect(resolveLanguages(null, { languages: languages.slice(0, 4), savedLanguages: [] })).toEqual([
      'german',
      'french',
      'italian',
    ]);
  });

  test('are only saved with a main one', () => {
    expect(hasMainLanguage(['polish'], languages)).toBe(false);
    expect(hasMainLanguage(['polish', 'english'], languages)).toBe(true);
  });

  test('have names', () => {
    expect([getShortName('polish'), getShortName('germanDE'), getLanguageName('germanDE')]).toEqual([
      'PL',
      'DEDE',
      'German DE',
    ]);
  });
});

describe('answers', () => {
  test('category', () => {
    expect(readCategory(raw(5, { hidden: '1' }))).toMatchObject({
      id: 5,
      textOwnerId: 5,
      isActive: false,
      contentFromId: null,
      offers: 3,
      hasOffers: true,
    });
    expect(readCategory(raw(5, { automatic_assignation: '0' })).offers).toBe(2);
    expect(readCategory(raw(5, { is_group: '1' })).offers).toBe(5);
  });

  test('options without anything', () => {
    expect(readOptions(null)).toMatchObject({ shops: [], languages: [], savedLanguages: [], limits: { title: 0 } });
  });

  test('texts, a language without any is loaded too', () => {
    const texts = readTexts({ English: { 7: { name: 'Sofas', title: null } } }, ['english', 'polish']);
    expect(texts.english?.[7]).toMatchObject({ name: 'Sofas', title: '', alias: '' });
    expect(texts.polish).toEqual({});
  });

  test('import', () => {
    expect(
      readImportPreview([{ category_id: '7', changes: { title: { old: null, new: 'Sofas' } } }, { category_id: 8 }]),
    ).toEqual([{ id: 7, field: 'title', before: '', after: 'Sofas' }]);
    expect(
      readFailedImports([
        { category_id: 7, success: true },
        { category_id: 8, success: false },
      ]),
    ).toEqual([8]);
  });
});

describe('tree', () => {
  const categories = [
    category(1, { ordering: 2 }),
    category(2, { ordering: 1 }),
    category(3, { parentId: 1, ordering: 2 }),
    category(4, { parentId: 1, ordering: 1 }),
    category(5, { parentId: 4 }),
    category(6, { parentId: 99, ordering: 3 }),
  ];
  const tree = buildTree(categories);

  test('has every category once, children under their parent', () => {
    expect(idsOf(tree)).toEqual([2, 1, 4, 5, 3, 6]);
    expect(tree[3].path.map(({ id }) => id)).toEqual([1, 4]);
    expect(tree[1].children).toBe(2);
  });

  test('hides everything below a collapsed category', () => {
    expect(idsOf(hideCollapsed(tree, new Set([1])))).toEqual([2, 1, 6]);
  });

  test('groups and categories keep separate orders', () => {
    const mixed = [
      category(1, { isGroup: true, ordering: 2 }),
      category(2, { ordering: 9 }),
      category(3, { isGroup: true, ordering: 1 }),
      category(4, { ordering: 8 }),
    ];
    expect(idsOf(buildTree(mixed))).toEqual([3, 4, 1, 2]);
  });
});

describe('texts', () => {
  const texts = readTexts(
    {
      english: {
        1: { name: 'Corner sofas', title: 'T', alias: 'a', category_url: null },
        2: { name: 'Beds', title: 'x'.repeat(61), alias: '', category_url: null },
      },
      polish: { 1: { name: 'Narożniki', title: 'T', alias: 'a', category_url: null } },
    },
    ['english', 'polish'],
  );
  const taker = category(2, { contentFromId: 1 });

  test('taken ones are changed at their source', () => {
    expect(getTextSource(taker, 'title')).toBe(1);
    expect(getTextSource(taker, 'name')).toBeNull();
    expect(getTextSource(category(2, { textOwnerId: 9 }), 'name')).toBe(9);
  });

  test('a saved text is shown wherever it is used', () => {
    const next = applyText(texts, [category(1), taker], {
      id: 1,
      language: 'english',
      field: 'title',
      value: 'New',
      urls: { 2: 'https://shop/b' },
    });
    expect(next.english?.[1].title).toBe('New');
    expect(next.english?.[2]).toMatchObject({ title: 'New', categoryUrl: 'https://shop/b' });
    expect(next.polish).toBe(texts.polish);
    expect(texts.english?.[1].title).toBe('T');
  });

  test('checks look at the shown languages only', () => {
    expect(getChecks(category(1), texts, ['english', 'polish'], LIMITS)).toEqual([]);
    expect(getChecks(category(2), texts, ['english'], LIMITS)).toEqual(['missing', 'title']);
    expect(getChecks(category(3, { hasOffers: false }), {}, ['english'], LIMITS)).toEqual(['noOffers']);
    expect(getChecks(taker, {}, [], LIMITS)).toEqual(['taken']);
  });

  test('search takes the ID and words of any shown language', () => {
    const rows = buildTree([category(1), category(2)]);
    expect(idsOf(searchRows(rows, 'NAROŻ', texts, ['english', 'polish']))).toEqual([1]);
    expect(idsOf(searchRows(rows, 'naroż', texts, ['english']))).toEqual([]);
    expect(idsOf(searchRows(rows, 'sofas corner', texts, ['english']))).toEqual([1]);
    expect(idsOf(searchRows(rows, '2', texts, ['english']))).toEqual([2]);
  });

  test('are kept on one line', () => {
    expect(toOneLine('a \n\n  b\r\nc')).toBe('a b c');
  });
});

test('sorting goes up, down and back, empty values last', () => {
  const rows = buildTree([category(1), category(2), category(3)]);
  const values: Record<number, number | null> = { 1: 5, 2: null, 3: 1 };
  const valueOf = ({ category: { id } }: { category: Category }) => values[id];
  const up = nextSort(null, 'order');
  const down = nextSort(up, 'order');
  expect(idsOf(sortRows(rows, up, valueOf))).toEqual([3, 1, 2]);
  expect(idsOf(sortRows(rows, down, valueOf))).toEqual([1, 3, 2]);
  expect(nextSort(down, 'order')).toBeNull();
});

test('status: tells which categories the server did not switch', () => {
  const plan = readStatusPlan({ rows: [raw(1), raw(2, { hidden: '1' })], refused: { 3: 'No SA' }, skipped: ['4'] });
  expect(plan.refused).toEqual({ 3: ['No SA'] });
  expect(getUnchanged([1, 2, 3, 4], true, plan)).toEqual([2, 3, 4]);
});

test('a change keeps the place of the category in the tree', () => {
  const [merged] = mergeCategories([category(1, { parentId: 9, level: 2 })], [category(1, { isActive: false })]);
  expect(merged).toMatchObject({ parentId: 9, level: 2, isActive: false });
});

describe('columns', () => {
  test('leave out what only the classic page shows', () => {
    expect(COLUMNS.map(({ key }) => key)).toEqual(['status', 'name', 'title', 'alias', 'categoryUrl', 'offers']);
  });

  test('presets of the native page', () => {
    const [preset] = readPresets([
      {
        id: 1,
        name: 'SEO',
        inactive: 0,
        column_value: [{ value: 'main_ordering' }, { value: 'title_tag_english' }, { value: 'alt_tag_polish' }],
      },
    ]);
    expect(getPresetColumns(preset)).toEqual(['status', 'title']);
    const languages = ['german', 'english', 'polish'].map(code => ({ code, additional: false }));
    // only languages of texts that are shown
    expect(getPresetLanguages(preset, languages)).toEqual(['english']);
  });

  test('export uses the native names', () => {
    const visible = COLUMNS.filter(({ key }) => ['name', 'title', 'offers'].includes(key));
    expect(getExportColumns(visible, ['english', 'polish'])).toEqual([
      'Status & Export',
      'ID',
      'Action',
      'Left Navigation Name English',
      'Title Tag English',
      'Left Navigation Name Polish',
      'Title Tag Polish',
    ]);
  });
});
