'use strict';

/**
 * app-links.js — a link that opens the app on something: a task, a product (at one of its pages), a conversation
 * of the Orkosi chat, or a page of the left bar. The link only says where to look. It never runs anything, sends
 * nothing and changes no account: the window checks what it names against what the signed-in person can see
 * (renderer/src/app-links.js), asks before switching to another workspace, and keeps the link until the person
 * has signed in. `orkosi://auth/callback` (the browser sign-in) is another thing: browser-sign-in.js reads it first.
 *
 *   orkosi://task/501                       the task 501
 *   orkosi://product/harbor-cafe            the product, on its Home
 *   orkosi://product/harbor-cafe/brand      one of its pages, by the page's id in the left bar
 *   orkosi://conversation/<id>              a conversation of the Orkosi chat
 *   orkosi://page/plan                      a page of the left bar that is not about one product
 *   …?workspace=harbor                      any of them, for one workspace (its slug or its id)
 *   https://orkosi.com/open/task/501        the same path after /open/, as a web address a browser bounces from
 *
 * Anything else (another host, another shape, a sign-in in the address, a part that is not an id) is not a link
 * of the app and is left alone.
 */

const TASK_ID = /^\d{1,12}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const PAGE = /^[a-z0-9][a-z0-9-]{0,39}(?::[a-z0-9][a-z0-9-]{0,39})?$/;
const CONVERSATION = /^[A-Za-z0-9_-]{1,80}$/;
const WORKSPACE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const MOST_LENGTH = 2048;

/** Whether `u` is an address of one of `origins` (scheme and host; a port when the origin names one). */
const ofOrigin = (u, origins) =>
  origins.some((origin) => {
    try {
      const o = new URL(origin);
      return o.protocol === u.protocol && o.host.toLowerCase() === u.host.toLowerCase();
    } catch {
      return false;
    }
  });

/**
 * What a link of the app names, or null when `url` is not one.
 * @param {unknown} url
 * @param {{ scheme?: string, origins?: string[] }} [opts] `origins`: the web addresses whose `/open/…` path is a link too
 * @returns {{ kind: 'task', id: string, workspace: string|null }
 *   | { kind: 'product', slug: string, page: string|null, workspace: string|null }
 *   | { kind: 'conversation', id: string, workspace: string|null }
 *   | { kind: 'page', page: string, workspace: string|null }
 *   | null}
 */
function readAppLink(url, { scheme = 'orkosi', origins = [] } = {}) {
  if (typeof url !== 'string' || !url || url.length > MOST_LENGTH) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.username || u.password) return null;
  let parts;
  if (u.protocol === `${scheme}:`) {
    parts = [u.hostname, ...u.pathname.split('/')].filter(Boolean);
  } else if ((u.protocol === 'https:' || u.protocol === 'http:') && ofOrigin(u, origins)) {
    const path = u.pathname.split('/').filter(Boolean);
    if (path[0] !== 'open') return null;
    parts = path.slice(1);
  } else {
    return null;
  }
  const workspace = u.searchParams.has('workspace') ? u.searchParams.get('workspace') : null;
  if (workspace !== null && !WORKSPACE.test(workspace)) return null;
  const [kind, ...rest] = parts.map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return '\0';
    }
  });
  switch (String(kind || '').toLowerCase()) {
    case 'task':
      return rest.length === 1 && TASK_ID.test(rest[0]) ? { kind: 'task', id: rest[0], workspace } : null;
    case 'product':
      if (rest.length < 1 || rest.length > 2 || !SLUG.test(rest[0])) return null;
      if (rest.length === 2 && !PAGE.test(rest[1])) return null;
      return { kind: 'product', slug: rest[0], page: rest[1] || null, workspace };
    case 'conversation':
      return rest.length === 1 && CONVERSATION.test(rest[0]) ? { kind: 'conversation', id: rest[0], workspace } : null;
    case 'page':
      return rest.length === 1 && PAGE.test(rest[0]) ? { kind: 'page', page: rest[0], workspace } : null;
    default:
      return null;
  }
}

/** The one of `argv` that is a link of the app (the `orkosi://…` the system hands a new instance), or null. */
const linkIn = (argv, scheme = 'orkosi') =>
  (Array.isArray(argv) ? argv : []).find((arg) => typeof arg === 'string' && arg.toLowerCase().startsWith(`${scheme}://`)) || null;

module.exports = { readAppLink, linkIn };
