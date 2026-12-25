/**
 * api/index.mjs — the stand-in's side of Orkosi's own API (`/api/*`, asked with the person's session) for the
 * end-to-end runs of the app's screens. Each file beside this one holds the routes of one group of pages, in the
 * shapes the real server answers (read from the real routes; nothing is made up for a screen's convenience):
 *
 *   export const routes = {
 *     'GET /products/:id/domains': ({ params, query, state }) => ({ data: state.domains }),
 *     'POST /products/:id/domains': ({ body, state }) => { state.domains.push(…); return [201, { data: … }]; },
 *   };
 *   export const seed = () => ({ domains: [ … ] });   // optional: what `state` starts with (merged by name)
 *
 * A handler answers a body (status 200), `[status, body]`, or throws `refuse(status, code, message)`. `state` is
 * one object per run, shared by every file, so what one screen changes another can read.
 *
 * A request sent with `api.upload` arrives with its plain fields as `body` and `files`: a list of
 * `{ field, name, type, size, text() }`. A route that answers a file and not JSON (asked with `api.file`,
 * `api.save` or a `<Picture>`) returns `file('text/csv', 'contacts.csv', 'a,b\n1,2')`.
 *
 * A route that hands out a signed address of storage (asked with `api.sendFile`, or `api.file`/`api.save` with
 * `{ signed: true }`) answers `{ url: `${origin}/storage/${encodeURIComponent(key)}` }` (`origin` is given to the
 * handler): the stand-in keeps what is PUT there in `state.storage[key]` (`{ type, size, data }`) and serves it back.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** A refusal; `details` is what the real server puts beside its words (a limit of the plan: `[{ limit, figure, used, resets_at, action }]`). */
export const refuse = (status, code, message, details = null) => Object.assign(new Error(message), { status, code, details });

/** The answer of a route that sends a file: its kind, its name (or null) and its content (text or bytes). */
export const file = (type, name, data) => ({ __file: { type, name, data } });

/** `GET /products/:id/domains` → a matcher of method and path. */
function matcherOf(key) {
  const [method, pattern] = key.split(' ');
  const names = [];
  const source = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:([A-Za-z_]+)/g, (_m, name) => {
    names.push(name);
    return '([^/]+)';
  });
  const re = new RegExp(`^${source}/?$`);
  return (m, p) => {
    if (m !== method) return null;
    const found = re.exec(p);
    return found ? Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(found[i + 1])])) : null;
  };
}

/** A route's key with the names of its parts left out: two keys of one shape answer the same requests. */
const shapeOf = (key) => key.replace(/:[A-Za-z_]\w*/g, ':');

/** Every route of every file of this folder, and the state they start with. */
export async function loadApi() {
  const dir = import.meta.dirname;
  const table = [];
  const twice = [];
  const broken = [];
  const state = {};
  // (core.mjs first: what every page reads, the products and their apps, is answered there and nowhere else)
  const files = fs.readdirSync(dir).sort((a, b) => (b === 'core.mjs') - (a === 'core.mjs') || a.localeCompare(b));
  for (const file of files) {
    if (!file.endsWith('.mjs') || file === 'index.mjs') continue;
    // (a file that cannot be read just now, half written by whoever works on it, takes only its own routes with it)
    let mod;
    try {
      mod = await import(pathToFileURL(path.join(dir, file)).href);
    } catch (err) {
      broken.push(`${file}: ${String(err?.message || err).split('\n')[0]}`);
      continue;
    }
    Object.assign(state, mod.seed ? mod.seed() : {});
    for (const [key, handler] of Object.entries(mod.routes || {})) {
      // (a route two groups read is answered by the file that comes first by name; the other is listed, not used)
      // (the same route under another name for its parts, /a/:id and /a/:appId, is the same route)
      const first = table.find((row) => shapeOf(row.key) === shapeOf(key));
      // (…unless the first one says it only adds to the other's answer, which it then asks for itself)
      if (first && !first.handler.adds) twice.push(`${key} (${first.file}, ${file})`);
      else if (!first) table.push({ key, match: matcherOf(key), handler, file });
    }
  }
  // (a path with a fixed word wins over one with a name in the same place: /tasks/dashboard before /tasks/:id)
  table.sort((a, b) => (a.key.match(/:/g) || []).length - (b.key.match(/:/g) || []).length);
  return {
    state,
    twice,
    broken,
    /** @returns {{ status: number, body: any } | null} null when no file has the route */
    async answer(method, pathname, { query, body, files = [], origin = '' }) {
      for (const row of table) {
        const params = row.match(method, pathname);
        if (!params) continue;
        try {
          const out = await row.handler({ params, query, body, files, state, origin });
          return Array.isArray(out) ? { status: out[0], body: out[1] } : { status: 200, body: out };
        } catch (err) {
          if (!err.status) throw err;
          // (a door that refuses in its own flat body, `{ error: '<sentence>', code, … }`, answers it as it is)
          if (err.body) return { status: err.status, body: err.body };
          return {
            status: err.status,
            body: { error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } },
          };
        }
      }
      return null;
    },
  };
}
