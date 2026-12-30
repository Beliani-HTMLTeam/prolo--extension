import type { Status } from './filters';
import {
  API_FIELDS,
  readCategories,
  readErrors,
  readFailedImports,
  readImportPreview,
  readOptions,
  readPresets,
  readSettings,
  readStatusPlan,
  readTexts,
  type Category,
  type ImportChange,
  type Options,
  type OrderingChange,
  type Preset,
  type RowErrors,
  type Setting,
  type StatusPlan,
  type TextField,
  type TextsByLanguage,
} from './model';

const READ_TIMEOUT_MS = 45_000;
const RETRY_DELAY_MS = 800;

type Answer = { success?: boolean; error?: unknown; data?: unknown } & Record<string, unknown>;

/** The server did not answer or was overloaded: worth another try, unlike an answer it gave on purpose. */
class UnavailableError extends Error {}

async function request(path: string, init?: RequestInit): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(`${window.location.origin}/api/${path}`, { credentials: 'same-origin', ...init });
  } catch (error) {
    if (init?.signal?.aborted && (init.signal.reason as Error | undefined)?.name !== 'TimeoutError') throw error;
    throw new UnavailableError('Prologistics did not answer. Check your connection and try again.');
  }
  const body = await response.text();
  let answer: Answer | null = null;
  try {
    answer = JSON.parse(body) as Answer | null;
  } catch {
    // handled below: an error page or the login form
  }
  if (response.status >= 500) {
    throw new UnavailableError(`Prologistics answered with an error (HTTP ${response.status}).`);
  }
  if (!answer) throw new Error('The answer could not be read. Your session may have expired, reload the page.');
  if (!response.ok || answer.success === false) {
    throw new Error(
      answer.error ? String(answer.error) : `Prologistics refused the request (HTTP ${response.status}).`,
    );
  }
  return answer;
}

/** Reads are safe to repeat, so a hiccup is not shown. Writes are sent only once. */
async function read(path: string, init?: RequestInit): Promise<Answer> {
  const attempt = () => {
    const timeout = AbortSignal.timeout(READ_TIMEOUT_MS);
    return request(path, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof UnavailableError) || init?.signal?.aborted) throw error;
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    return attempt();
  }
}

const asJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const send = async (action: string, body: unknown) =>
  ((await request(`shopCatalogue/${action}/`, asJson(body))).data ?? {}) as Record<string, unknown>;

export const fetchOptions = async (shopId: number, signal?: AbortSignal): Promise<Options> =>
  readOptions((await read(`shopCatalogue/options/?shop_id=${shopId}`, { signal })).data);

export async function fetchCategories(shopId: number, status: Status, signal?: AbortSignal): Promise<Category[]> {
  const { data } = await read('shopCatalogue/list/', { ...asJson({ shop_id: shopId, status }), signal });
  if (!data) throw new Error('The categories could not be loaded.');
  return readCategories((data as Record<string, unknown>).rows);
}

/** Texts of all categories of the shop, whatever their status; the server cannot be asked for some of them. */
export async function fetchTexts(
  shopId: number,
  languages: readonly string[],
  { fields, icons = false, signal }: { fields?: readonly TextField[]; icons?: boolean; signal?: AbortSignal } = {},
): Promise<TextsByLanguage> {
  const params = new URLSearchParams({ shop_id: String(shopId) });
  for (const language of languages) params.append('languages[]', language);
  for (const field of fields?.map(name => API_FIELDS[name]) ?? Object.values(API_FIELDS)) {
    params.append('fields[]', field);
  }
  if (icons) for (const field of ['icon_white', 'icon_colour']) params.append('fields[]', field);
  const { data } = await read(`shopCatalogue/translations/?${params}`, { signal });
  if (!data) throw new Error('The texts could not be loaded.');
  return readTexts(data, languages);
}

export const saveLanguages = (shopId: number, languages: readonly string[]) =>
  send('saveLanguages', { shop_id: shopId, languages });

/** The text as the server stored it, and the addresses of the shop that changed with it. */
export async function saveText(shopId: number, id: number, language: string, field: TextField, value: string) {
  const data = await send('saveTranslation', { shop_id: shopId, id, language, field: API_FIELDS[field], value });
  const urls = Object.entries((data.category_urls ?? {}) as Record<string, unknown>);
  return {
    value: data.value === null || data.value === undefined ? '' : String(data.value),
    urls: Object.fromEntries(urls.map(([key, url]) => [Number(key), String(url ?? '')])),
  };
}

type Saved = { rows: Category[]; errors: RowErrors };

const saveRows = async (shopId: number, rows: readonly object[]): Promise<Saved> => {
  const data = await send('save', { shop_id: shopId, rows });
  return { rows: readCategories(data.rows), errors: readErrors(data.errors) };
};

export const saveOrderings = (shopId: number, rows: readonly OrderingChange[]) => saveRows(shopId, rows);

export const saveIconInactive = (shopId: number, ids: readonly number[], inactive: boolean) =>
  saveRows(
    shopId,
    ids.map(id => ({ id, icon_inactive: inactive })),
  );

/** With `preview` nothing changes: the server only tells what would. */
export const saveStatus = async (
  shopId: number,
  ids: readonly number[],
  active: boolean,
  preview: boolean,
): Promise<StatusPlan> => readStatusPlan(await send('setStatusSelected', { shop_id: shopId, ids, active, preview }));

/** Counts the saved auctions of one category, or of all. */
export const recount = (shopId: number, id?: number) => send('recount', { shop_id: shopId, id });

export const recacheMenus = (shopId: number) => send('recache', { shop_id: shopId, target: 'getBlock' });

export const fetchPresets = async (): Promise<Preset[]> =>
  readPresets((await read('shopCatalogueSetting/list/')).items);

export const fetchExportSettings = async (): Promise<Setting[]> =>
  readSettings((await read('mappingSettings/all?type_setting=shop_catalogue_export')).data, 'setting_id');

export const fetchImportSettings = async (): Promise<Setting[]> =>
  readSettings((await read('shopCatalogueImport/settings')).data, 'id');

type Export = { settingId: number; shopId: number; ids: readonly number[]; columns: readonly string[] };

export async function fetchExport({ settingId, shopId, ids, columns }: Export): Promise<{ file: Blob; name: string }> {
  const body = new FormData();
  body.append('type_setting', 'shop_catalogue_export');
  body.append('id', String(settingId));
  body.append('shop_id', String(shopId));
  for (const id of ids) body.append('shop_catalogue[]', String(id));
  for (const column of columns) body.append('columns[]', column);
  const response = await fetch(`${window.location.origin}/api/mappingSettings/procedure/export`, {
    method: 'POST',
    body,
    credentials: 'same-origin',
  });
  const file = await response.blob();
  const type = (response.headers.get('Content-Type') ?? file.type).toLowerCase();
  // errors come as a page or as JSON
  if (!response.ok || file.size === 0 || /json|html/.test(type)) throw new Error('The export failed.');
  const name = /filename="?([^";]+)/i.exec(response.headers.get('Content-Disposition') ?? '')?.[1].trim();
  return { file, name: name || `shop_catalogue_export.${type.includes('csv') ? 'csv' : 'xlsx'}` };
}

const toImportForm = (settingId: number, file: File) => {
  const body = new FormData();
  body.append('setting_id', String(settingId));
  body.append('import_file', file);
  return body;
};

export const previewImport = async (settingId: number, file: File): Promise<ImportChange[]> =>
  readImportPreview(
    (await request('shopCatalogueImport/preview', { method: 'POST', body: toImportForm(settingId, file) })).preview,
  );

/** Categories that were not imported. */
export const runImport = async (settingId: number, file: File): Promise<number[]> =>
  readFailedImports(
    (await request('shopCatalogueImport/import', { method: 'POST', body: toImportForm(settingId, file) })).rows,
  );
