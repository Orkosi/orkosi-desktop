'use strict';

/**
 * gitea.js — the issues a Gitea has for the person (Forgejo and Codeberg speak the same words), read with a token
 * of their own.
 *
 * The person gives the address of their Gitea and an access token they made in their account there (Settings,
 * Applications; reading issues and the user is enough). The token is kept on this computer, encrypted by the
 * system's keychain (store.js), sent to that Gitea only, and never shown again. An issue is a place to start from,
 * like one of Linear or Jira: a branch in a folder of its own, and what the issue says written into the folder for
 * the coding tool (linear.js writes it), because the tool has no way to read Gitea itself.
 *
 * Only reading: the app changes nothing in Gitea. The paths asked (`/api/v1/user`, and the open issues assigned to
 * the person in `/api/v1/repos/issues/search`) are Gitea's own API, the one Orca's Gitea support speaks too
 * (stablyai/orca, MIT: NOTICE.md); the code is this app's own. Pull requests and checks of a Gitea are read with the
 * same connection by gitea-pulls.js.
 */

const { branchOf } = require('./issues');

/**
 * A branch name for an issue: the owner and the name of its repository, its number and the first words of its
 * title. The list spans every repository of the Gitea, so the number alone would give two issues one branch, and
 * so would the repository's name alone (a fork has its parent's).
 */
function giteaBranchOf(repo, number, title) {
  const of = String(repo)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return branchOf({ number, title }).replace(/^issue-/, `${of || 'issue'}-`);
}

const TOKEN = /^[\x21-\x7e]{8,400}$/; // one word of plain characters
const REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, most);

/**
 * The address of a Gitea as the app keeps it: its origin (a page of it pasted whole is cut to that). Null for what
 * is no such address. `local`: an address of this computer is taken too (the tests' stand-in).
 * @param {unknown} text @param {{ local?: boolean }} [opts]
 */
function giteaSiteOf(text, { local = false } = {}) {
  const typed = String(text ?? '').trim();
  if (!typed) return null;
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return null;
  }
  const here = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.username || url.password) return null;
  if (url.protocol !== 'https:' && !(local && here && url.protocol === 'http:')) return null;
  if (!here && !url.hostname.includes('.')) return null;
  return url.origin;
}

/** What Gitea answered, in the few facts the app keeps (the shape of a Linear issue, said to be of Gitea). */
function giteaIssuesOf(issues, site) {
  const seen = new Set();
  return (Array.isArray(issues) ? issues : [])
    .filter((i) => {
      const repo = String(i?.repository?.full_name || '');
      if (!REPO.test(repo) || !Number.isInteger(i.number) || i.number < 1) return false;
      if (typeof i.title !== 'string' || !i.title.trim() || i.pull_request) return false;
      if (seen.has(`${repo}#${i.number}`)) return false;
      seen.add(`${repo}#${i.number}`);
      return true;
    })
    .slice(0, 40)
    .map((i) => {
      const repo = String(i.repository.full_name);
      const title = oneLine(i.title, 300);
      return {
        id: `${repo}#${i.number}`,
        title,
        // (the address is built here, never taken from the answer: what is written into the folder leads to that Gitea)
        url: `${site}/${repo}/issues/${i.number}`,
        state: null,
        description: String(typeof i.body === 'string' ? i.body : '')
          .replace(/\r\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
          .slice(0, 20000),
        from: 'Gitea',
        branch: giteaBranchOf(repo, i.number, title),
      };
    });
}

/**
 * @param {{ site: () => string|null, token: () => string|null, fetch?: typeof fetch }} deps
 *   what is kept of the connection: where the Gitea is, and the token
 */
function createGitea({ site, token, fetch: doFetch = globalThis.fetch }) {
  /** Asks Gitea; `using`: a connection that is not kept yet. Throws in words the person can act on. */
  async function ask(path, using = null) {
    const at = using || { site: site(), token: token() };
    if (!at.site || !at.token) throw Object.assign(new Error('Gitea is not connected.'), { code: 'GITEA_NONE' });
    let res;
    try {
      res = await doFetch(`${at.site}${path}`, {
        headers: { Accept: 'application/json', Authorization: `token ${at.token}` },
        redirect: 'error', // a sign-in page somewhere else never gets the token
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw Object.assign(new Error('That Gitea could not be reached. Check its address and the connection, then try again.'), {
        code: 'GITEA_OFFLINE',
      });
    }
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(
        new Error('Gitea does not accept this token. Make a new one that may read issues and your user, and connect again.'),
        { code: 'GITEA_KEY' },
      );
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON: said below */
    }
    if (!res.ok || !body || typeof body !== 'object') {
      const said = oneLine(body?.message, 200);
      throw Object.assign(new Error(said ? `Gitea answered: ${said}` : `Gitea answered with an error (${res.status}).`), {
        code: 'GITEA_ERROR',
      });
    }
    return body;
  }

  return {
    /** What a person typed, as a connection that can be tried; throws with the reason when it cannot be one. */
    read({ site: where, token: secret }, opts = {}) {
      const at = giteaSiteOf(where, opts);
      if (!at) throw new Error('Give the address of your Gitea, as https://codeberg.org.');
      const word = String(secret ?? '').trim();
      if (!TOKEN.test(word)) throw new Error('That is not a token of Gitea. Copy the whole token and paste it here.');
      return { site: at, token: word };
    },
    /** Whose token it is: the name Gitea has for the person. @param {any} [using] a connection that is not kept yet */
    async who(using = null) {
      const me = await ask('/api/v1/user', using);
      const name = oneLine(me?.full_name || me?.login, 80);
      if (!name) throw Object.assign(new Error('That address did not answer as a Gitea does.'), { code: 'GITEA_ERROR' });
      return { name };
    },
    /** The open issues assigned to the person, in every repository of that Gitea. @returns {Promise<ReturnType<typeof giteaIssuesOf>>} */
    async issues() {
      const at = site();
      if (!at) throw Object.assign(new Error('Gitea is not connected.'), { code: 'GITEA_NONE' });
      const found = await ask('/api/v1/repos/issues/search?state=open&type=issues&assigned=true&limit=40');
      if (!Array.isArray(found)) throw Object.assign(new Error('That address did not answer as a Gitea does.'), { code: 'GITEA_ERROR' });
      return giteaIssuesOf(found, at);
    },
  };
}

module.exports = { createGitea, giteaSiteOf, giteaIssuesOf, giteaBranchOf };
