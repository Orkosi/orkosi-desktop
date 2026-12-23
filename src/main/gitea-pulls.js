'use strict';

/**
 * gitea-pulls.js — the pull requests a Gitea (or a Forgejo, as Codeberg is) has for the person, and what the checks
 * of one say, read with the token gitea.js keeps. gitea.js reads the issues; this file reads the rest, with the same
 * connection: where the Gitea is, and the token.
 *
 * Only reading: the app changes nothing in Gitea. The paths asked are Gitea's own API (`/api/v1`): the search of
 * issues of the kind "pulls" that the person created or is asked to review, a pull request for the commit at its
 * head, and the combined status of that commit (the path Orca's Gitea support reads too: stablyai/orca, MIT:
 * NOTICE.md). The code is this app's own. The search answers no branch names, so a pull request is named by its
 * number, and `head` says what to fetch for it (`pull/N/head`, a ref every Gitea serves).
 */

const REPO = /^(?!\.+\/)[\w.-]{1,100}\/(?!\.+$)[\w.-]{1,100}$/; // "owner/name", neither of them only dots
const SHA = /^[0-9a-f]{40}$/i;
const MOST = 40;

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, most);

/**
 * What Gitea answered to the two searches, in the few facts the app keeps: the shape issues.js lists GitHub pull
 * requests in, plus which repository, and whether the person wrote it or is asked to review it.
 * @param {{ created?: any, requested?: any }} found the answers: what the person created, what they are asked to review
 * @param {string} site
 */
function giteaPullsOf({ created, requested }, site) {
  const seen = new Map();
  const take = (list, as) => {
    for (const i of Array.isArray(list) ? list : []) {
      const repo = String(i?.repository?.full_name || '');
      if (!REPO.test(repo) || !Number.isInteger(i.number) || i.number < 1) continue;
      if (typeof i.title !== 'string' || !i.title.trim() || !i.pull_request || typeof i.pull_request !== 'object') continue;
      if (String(i.state || 'open') !== 'open' || i.pull_request.merged) continue;
      const key = `${repo}#${i.number}`;
      const known = seen.get(key);
      if (known) {
        known[as] = true;
        continue;
      }
      seen.set(key, {
        id: key,
        number: i.number,
        repo,
        title: oneLine(i.title, 300),
        branch: null, // the search does not say; `head` is what to fetch
        base: null,
        head: `pull/${i.number}/head`,
        draft: Boolean(i.pull_request.draft),
        by: oneLine(i.user?.login, 80),
        author: as === 'author',
        reviewer: as === 'reviewer',
        // (the address is built here, never taken from the answer)
        url: `${site}/${repo}/pulls/${i.number}`,
        from: 'Gitea',
        updated: typeof i.updated_at === 'string' ? i.updated_at : '',
      });
    }
  };
  take(created, 'author');
  take(requested, 'reviewer');
  return [...seen.values()]
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .slice(0, MOST)
    .map(({ updated: _updated, ...pull }) => pull);
}

const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const refOf = (name) => {
  const branch = String(name || '');
  return BRANCH.test(branch) && !branch.includes('..') ? branch : null;
};

/**
 * What Gitea answered about the pull requests of one repository (`/repos/{owner}/{name}/pulls`), in the few facts the
 * app keeps. Unlike the search, this answer names the branches, so a folder's branch can be matched to its pull request.
 * @param {any} list @param {string} site @param {string} repo as "owner/name"
 */
function giteaRepoPullsOf(list, site, repo) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((p) => {
      if (!Number.isInteger(p?.number) || p.number < 1 || typeof p.title !== 'string' || !p.title.trim()) return false;
      if (String(p.state || 'open') !== 'open' || p.merged || seen.has(p.number)) return false;
      seen.add(p.number);
      return true;
    })
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .slice(0, MOST)
    .map((p) => {
      const from = String(p.head?.repo?.full_name || repo);
      const sha = String(p.head?.sha || '');
      return {
        id: `${repo}#${p.number}`,
        number: p.number,
        repo,
        title: oneLine(p.title, 300),
        branch: refOf(p.head?.ref),
        base: refOf(p.base?.ref),
        sha: SHA.test(sha) ? sha.toLowerCase() : null,
        head: `pull/${p.number}/head`,
        cross: from !== repo, // its branch lives in somebody's copy of the repository
        draft: Boolean(p.draft),
        by: oneLine(p.user?.login, 80),
        // (the address is built here, never taken from the answer)
        url: `${site}/${repo}/pulls/${p.number}`,
        from: 'Gitea',
      };
    });
}

// what a commit status says, in the three words the app counts checks by
const STATE = { success: 'success', failure: 'failure', error: 'failure', warning: 'failure', pending: 'pending', skipped: 'neutral' };

/**
 * The combined status of the commit at a pull request's head, as the app counts checks (pull-request.js). The
 * combined word is counted here, not taken from the answer (a Gitea says "pending" for a commit with no status at
 * all). A status's `target_url` is taken only as a path of this repository on this Gitea (the job of an action, as
 * Gitea writes it); anything else leads to the commit's own page instead.
 * @param {any} body Gitea's answer @param {{ site: string, repo: string, number: number, sha: string }} of
 */
function giteaChecksOf(body, { site, repo, number, sha }) {
  const own = new RegExp(`^/${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[\\w./-]*$`);
  const checks = { passed: 0, failed: 0, running: 0, total: 0 };
  const failing = [];
  const statuses = [];
  for (const s of Array.isArray(body?.statuses) ? body.statuses : []) {
    const said = String(s?.status || s?.state || '').toLowerCase();
    if (!(said in STATE)) continue;
    const name = oneLine(s.context, 120) || 'check';
    const state = STATE[said];
    checks.total += 1;
    if (state === 'failure') {
      checks.failed += 1;
      if (failing.length < 5) failing.push(name);
    } else if (state === 'pending') checks.running += 1;
    else checks.passed += 1;
    const target = String(s.target_url || '');
    statuses.push({
      name,
      state,
      description: oneLine(s.description, 200),
      link: own.test(target) && !target.includes('..') ? `${site}${target}` : `${site}/${repo}/commit/${sha}`,
    });
  }
  const state = checks.failed ? 'failure' : checks.running ? 'pending' : checks.total ? 'success' : 'none';
  return { number, sha, url: `${site}/${repo}/pulls/${number}`, state, checks, failing, statuses: statuses.slice(0, 100) };
}

const isRedirect = (err) => /redirect/i.test(String(err?.cause?.message || err?.message || ''));
const notGitea = () => Object.assign(new Error('That address did not answer as a Gitea does.'), { code: 'GITEA_ERROR' });

/**
 * @param {{ site: () => string|null, token: () => string|null, fetch?: typeof fetch }} deps
 *   what gitea.js keeps of the connection: where the Gitea is, and the token
 */
function createGiteaPulls({ site, token, fetch: doFetch = globalThis.fetch }) {
  /** Asks Gitea, as gitea.js does. Throws in words the person can act on. */
  async function ask(path) {
    const at = { site: site(), token: token() };
    if (!at.site || !at.token) throw Object.assign(new Error('Gitea is not connected.'), { code: 'GITEA_NONE' });
    let res;
    try {
      res = await doFetch(`${at.site}${path}`, {
        headers: { Accept: 'application/json', Authorization: `token ${at.token}` },
        redirect: 'error', // a sign-in page somewhere else never gets the token
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      if (isRedirect(err)) {
        throw Object.assign(
          new Error('That Gitea sent us somewhere else instead of answering; the token did not follow. Check its address.'),
          {
            code: 'GITEA_ERROR',
          },
        );
      }
      throw Object.assign(new Error('That Gitea could not be reached. Check its address and the connection, then try again.'), {
        code: 'GITEA_OFFLINE',
      });
    }
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(
        new Error('Gitea does not accept this token. Make a new one that may read repositories and your user, and connect again.'),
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
      throw Object.assign(
        new Error(
          said
            ? `Gitea answered: ${said}`
            : res.status === 404
              ? 'That Gitea has no such pull request. Check the repository and the number.'
              : `Gitea answered with an error (${res.status}).`,
        ),
        { code: 'GITEA_ERROR' },
      );
    }
    return body;
  }

  return {
    /** The open pull requests the person created or is asked to review, in every repository of that Gitea. @returns {Promise<ReturnType<typeof giteaPullsOf>>} */
    async pulls() {
      const at = site();
      if (!at) throw Object.assign(new Error('Gitea is not connected.'), { code: 'GITEA_NONE' });
      const [created, requested] = await Promise.all([
        ask(`/api/v1/repos/issues/search?state=open&type=pulls&created=true&limit=${MOST}`),
        ask(`/api/v1/repos/issues/search?state=open&type=pulls&review_requested=true&limit=${MOST}`),
      ]);
      if (!Array.isArray(created) || !Array.isArray(requested)) throw notGitea();
      return giteaPullsOf({ created, requested }, at);
    },
    /**
     * The open pull requests of one repository (40 at most, the last touched first), with their branches. For a
     * folder whose repository is on that Gitea (ipc.js). @param {string} repo as "owner/name"
     * @returns {Promise<ReturnType<typeof giteaRepoPullsOf>>}
     */
    async pullsOf(repo) {
      const at = site();
      if (!at) throw Object.assign(new Error('Gitea is not connected.'), { code: 'GITEA_NONE' });
      const name = String(repo || '');
      if (!REPO.test(name)) throw new Error('That is not a repository of Gitea.');
      const found = await ask(`/api/v1/repos/${name}/pulls?state=open&sort=recentupdate&limit=${MOST}`);
      if (!Array.isArray(found)) throw notGitea();
      return giteaRepoPullsOf(found, at, name);
    },
    /**
     * What the checks of a pull request say: the statuses of the commit at its head.
     * @param {string} repo as "owner/name" @param {number} number @returns {Promise<ReturnType<typeof giteaChecksOf>>}
     */
    async checks(repo, number) {
      const at = site();
      if (!at) throw Object.assign(new Error('Gitea is not connected.'), { code: 'GITEA_NONE' });
      const name = String(repo || '');
      if (!REPO.test(name) || !Number.isInteger(number) || number < 1) throw new Error('That is not a pull request of Gitea.');
      const pull = await ask(`/api/v1/repos/${name}/pulls/${number}`);
      const sha = String(pull?.head?.sha || '').toLowerCase();
      if (!SHA.test(sha)) throw notGitea();
      const status = await ask(`/api/v1/repos/${name}/commits/${sha}/status`);
      if (!Array.isArray(status.statuses)) throw notGitea();
      return giteaChecksOf(status, { site: at, repo: name, number, sha });
    },
  };
}

module.exports = { createGiteaPulls, giteaPullsOf, giteaRepoPullsOf, giteaChecksOf };
