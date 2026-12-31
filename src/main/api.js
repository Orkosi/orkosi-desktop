'use strict';

/**
 * api.js — the Orkosi public API (`/api/v1/public`) as this app uses it: products, tasks, the three calls of a
 * task its owner builds (take, hand back, give back), a task's report and the answer to a task that waits. Every call carries the workspace key of the device sign-in.
 *
 * A refusal is thrown as an ApiError that keeps the server's own words (`message`) and its `code`: the words are
 * written for the person, so the window shows them as they are.
 */

class ApiError extends Error {
  /** @param {number} status @param {string} message @param {string|null} [code] */
  constructor(status, message, code) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code || null;
  }
}

/** The server answers `{ error: { code, message } }`, or the older `{ error: 'words', code }`. */
function readError(status, body) {
  const e = body && body.error;
  if (e && typeof e === 'object') return new ApiError(status, e.message || `Request failed (${status})`, e.code);
  if (typeof e === 'string') return new ApiError(status, e, body.code);
  if (body && typeof body.message === 'string') return new ApiError(status, body.message, body.code);
  return new ApiError(status, `Request failed (${status})`);
}

/**
 * @param {{ base: () => string, key: () => string|null, fetch?: typeof fetch, userAgent?: string }} opts
 */
function createApi({ base, key, fetch: fetchImpl = fetch, userAgent = 'orkosi-desktop' }) {
  async function request(method, path, body) {
    const token = key();
    if (!token) throw new ApiError(401, 'This computer is not connected to Orkosi yet.', 'NOT_CONNECTED');
    let res;
    try {
      res = await fetchImpl(`${base()}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          'User-Agent': userAgent,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      throw new ApiError(0, `Orkosi could not be reached (${err.cause?.code || err.message}).`, 'OFFLINE');
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON: an edge page */
    }
    if (!res.ok) throw readError(res.status, json);
    return json;
  }

  const data = (json) => (json && typeof json === 'object' && 'data' in json ? json.data : json);
  const query = (params) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    }
    const s = q.toString();
    return s ? `?${s}` : '';
  };
  const id = (value) => encodeURIComponent(String(value));

  return {
    listProducts: async () => data(await request('GET', `/products${query({ limit: 100 })}`)) || [],
    listTasks: async ({ product, status, limit = 100 } = {}) =>
      data(await request('GET', `/tasks${query({ product_slug: product, status, limit })}`)) || [],
    integrationStatus: async (taskId) => data(await request('GET', `/tasks/${id(taskId)}/integrations/status`)),
    integrationCall: async (taskId, body) => data(await request('POST', `/tasks/${id(taskId)}/integrations/call`, body)),
    getTask: async (taskId) => data(await request('GET', `/tasks/${id(taskId)}`)),
    /**
     * A new task of a product, through the one door every task is created by. A refusal comes back in the door's own
     * words (a very similar task is open, the workspace has no credits, the product has no repository).
     */
    createTask: async ({ product, title, description, here = false, tool }) =>
      data(
        await request('POST', '/tasks', {
          product_slug: String(product),
          title: String(title),
          description: String(description || ''),
          // Reserve on creation so a remote worker cannot claim the task before this computer opens it.
          ...(here ? { output_type: 'code', builder: 'own_tool', tool } : {}),
        }),
      ),
    /** The task's report as Orkosi wrote it: { title, status, pr_url, completed_at, markdown }. */
    report: async (taskId) => data(await request('GET', `/tasks/${id(taskId)}/report`)),
    /** The person's answer to a task that waits for them: { decision: approve | reject | answer, answer?, option_id?, note? }. */
    decide: async (taskId, body) => data(await request('POST', `/tasks/${id(taskId)}/decide`, body)),
    take: async (taskId, tool) => data(await request('POST', `/tasks/${id(taskId)}/take`, tool ? { tool } : {})),
    handBack: async (taskId, notes, desktop) =>
      data(await request('POST', `/tasks/${id(taskId)}/hand-back`, { ...(notes ? { notes } : {}), ...(desktop ? { desktop } : {}) })),
    giveBack: async (taskId) => data(await request('POST', `/tasks/${id(taskId)}/give-back`, {})),
  };
}

module.exports = { createApi, ApiError, readError };
