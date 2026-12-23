/**
 * api.js — Orkosi's API as the screens of the app ask it: a route by its path, answered with the body the server
 * wrote. The request is made by the app itself with the person's session (main/session.js); nothing here ever
 * holds a token, and no address other than the stage's own `/api` can be named.
 *
 *   api.get('/products')                      api.post('/tasks', { title })
 *   api.get('/tasks', { limit: 20 })          api.patch(`/tasks/${id}`, { status: 'cancelled' })
 *
 * A refusal rejects with the server's own words in `message`, and its `status` and `code`.
 *
 *   api.upload('/media', [{ field: 'file', file }])   a form with files
 *   api.file('/invoices/7/pdf')                       a file's bytes      api.save(…)  kept on this computer
 */
import { call } from '../desktop.js';

// (`more.headers`: only the person's yes to a price shown to them, `X-Orkosi-Price-Ack`, is passed on; see main/session.js)
const ask = (method, path, body, query, more) =>
  call('api:request', { method, path, body, query, slow: more?.slow === true, headers: more?.headers });

export const api = {
  /** @param {string} path @param {Record<string, unknown>} [query] */
  get: (path, query) => ask('GET', path, undefined, query),
  /** @param {string} path @param {unknown} [body] @param {Record<string, unknown>} [query] */
  // (`{ slow: true }` as the last word: a route that writes or draws before it answers is waited on for three minutes, not thirty seconds)
  post: (path, body = {}, query, more) => ask('POST', path, body, query, more),
  put: (path, body = {}, query, more) => ask('PUT', path, body, query, more),
  patch: (path, body = {}, query, more) => ask('PATCH', path, body, query, more),
  del: (path, query, body) => ask('DELETE', path, body, query),
  /**
   * A request that carries files, sent as a form: `api.upload('/media', [{ field: 'file', file }], { folder: 'x' })`.
   * A file is a `File` the person chose (`<input type="file">`, a drop), or `{ name, type, data }` with its bytes.
   * @param {string} path
   * @param {{ field?: string, file?: File, name?: string, type?: string, data?: Uint8Array|ArrayBuffer }[]} files
   * @param {Record<string, unknown>} [fields] the other fields of the form
   * @param {{ method?: string, query?: Record<string, unknown> }} [more]
   */
  upload: async (path, files, fields = {}, { method = 'POST', query } = {}) =>
    call('api:request', { method, path, body: fields, query, files: await Promise.all(files.map(fileOf)) }),
  /**
   * A request whose body is the file itself (the routes that take it so, not as a form): the kind of the file is
   * the request's content type. `api.sendBody('/creative/videos/inputs', file, { kind: 'clip', file_name: file.name })`
   * @param {string} path @param {File | { name?: string, type?: string, data: Uint8Array }} file
   * @param {Record<string, unknown>} [query] @param {{ method?: string }} [more]
   */
  sendBody: async (path, file, query, { method = 'POST' } = {}) =>
    call('api:request', { method, path, query, raw: await fileOf(file && typeof file.arrayBuffer === 'function' ? { file } : file) }),
  /**
   * A file behind the session, as bytes: `{ type, name, data }`. For a picture use `<Picture>`, which does this itself.
   * With `{ signed: true }` the route is one that answers where the file is (`{ url }`, an address of storage): the
   * app follows it. The same for `save`.
   * @param {string} path @param {Record<string, unknown>} [query]
   */
  file: (path, query, { signed = false } = {}) => call('api:file', { path, query, signed }),
  /**
   * A picture a route draws from what it is sent (a POST that answers the file, not JSON): `{ type, name, data }`.
   * `api.drawn('/media/studio/render', { variant, copy }, { format: 'png' })`
   * @param {string} path @param {unknown} [body] @param {Record<string, unknown>} [query]
   */
  drawn: (path, body = {}, query) => call('api:file', { method: 'POST', path, body, query }),
  /**
   * A file a route makes from files sent to it (a document turned into another): the form goes up, the file comes
   * back as `{ type, name, data }`. `api.made('/tools/run/pdf-to-word', [{ field: 'file', file }])`
   * @param {string} path @param {{ field?: string, file?: File }[]} files @param {Record<string, unknown>} [fields]
   */
  made: async (path, files, fields = {}, query) =>
    call('api:file', { method: 'POST', path, body: fields, query, files: await Promise.all(files.map(fileOf)) }),
  /**
   * A file sent to Orkosi's storage. Some routes do not take the file themselves: they answer the address (`url`)
   * the file is to be put at. This asks that route (a GET with `query`) and puts the file there; it answers what
   * the route said (the `key` the file has now). `api.sendFile('/customer-files/upload-url', { folder, fileName }, file)`
   * @param {string} path @param {Record<string, unknown>} query @param {File | { name: string, type?: string, data: Uint8Array }} file
   */
  sendFile: async (path, query, file) =>
    call('api:send-file', { path, query, file: await fileOf(file && typeof file.arrayBuffer === 'function' ? { file } : file) }),
  /**
   * A file of Orkosi kept on this computer (an export, an invoice): the person chooses where. Answers
   * `{ saved, path }`; `saved` is false when they closed the dialog.
   * @param {string} path @param {Record<string, unknown>} [query] @param {string} [name] the name offered
   */
  save: (path, query, name, { signed = false } = {}) => call('api:save', { path, query, name, signed }),
  /**
   * A public file of Orkosi's (a made picture or clip, by its https address) kept on this computer. It is read as
   * anyone may read it: the session is not sent there.
   * @param {string} address @param {string} [name] the name offered
   */
  saveFrom: (address, name) => call('api:save', { address, name }),
  /**
   * A file a route writes from what it is sent (a POST that answers the file: an export of an answer), kept on this
   * computer. `api.saveDrawn('/customer-apps/7/…/database/query/export', { sql }, { format: 'csv' }, 'answer.csv')`
   * @param {string} path @param {unknown} [body] @param {Record<string, unknown>} [query] @param {string} [name]
   */
  saveDrawn: (path, body = {}, query, name) => call('api:save', { method: 'POST', path, body, query, name }),
};

const fileOf = async (f) => {
  const file = f?.file;
  if (file && typeof file.arrayBuffer === 'function')
    return {
      field: f.field || 'file',
      name: f.name || file.name,
      type: f.type || file.type,
      data: new Uint8Array(await file.arrayBuffer()),
    };
  return { field: f?.field || 'file', name: f?.name, type: f?.type, data: f?.data };
};

/** One thing out of an answer: `{ data: {…} }` or the thing itself. */
export const itemOf = (body) => (body && typeof body === 'object' && !Array.isArray(body) && body.data !== undefined ? body.data : body);

/**
 * The list of an answer, wherever the route keeps it: the body itself, `data`, or one of the names given
 * (`listOf(body, 'products')`). Always an array.
 */
export function listOf(body, ...names) {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];
  for (const name of names) if (Array.isArray(body[name])) return body[name];
  if (Array.isArray(body.data)) return body.data;
  if (body.data && typeof body.data === 'object') {
    for (const name of names) if (Array.isArray(body.data[name])) return body.data[name];
    if (Array.isArray(body.data.items)) return body.data.items;
  }
  if (Array.isArray(body.items)) return body.items;
  return [];
}

/** How many there are in all, when the route says (a list is often one page of more). */
export const totalOf = (body) => {
  const n = body?.page?.total ?? body?.meta?.total ?? body?.total ?? body?.data?.total;
  return Number.isFinite(Number(n)) && n !== null && n !== undefined ? Number(n) : null;
};

/** A path segment written safely: `seg(product.slug)`. */
export const seg = (value) => encodeURIComponent(String(value ?? ''));
