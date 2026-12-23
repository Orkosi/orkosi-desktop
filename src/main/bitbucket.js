'use strict';

/**
 * bitbucket.js — the pull requests Bitbucket Cloud has for the person, read with a sign-in of their own.
 *
 * The person gives the e-mail of their Atlassian account, an API token they made there (id.atlassian.com, Security,
 * API tokens; app passwords are deprecated and sign in the same way) and the workspace to look in. The token is kept
 * by the system's keychain (store.js), sent to api.bitbucket.org only, and never shown again.
 *
 * Only reading: the app changes nothing in Bitbucket. The paths asked (`/2.0/user`, the repositories of a workspace,
 * their pull requests filtered with Bitbucket's own query words, and the build statuses of a pull request) are the
 * same Bitbucket Cloud REST 2.0 paths Orca's Bitbucket support speaks (stablyai/orca, MIT: NOTICE.md); the code is
 * this app's own. Two things the API no longer offers:
 * - Issues. Atlassian removed Bitbucket's issue tracker in August 2026 (every `/issues` path answers 410,
 *   "CHANGE-3071 - Functionality has been deprecated"); the issues of a Bitbucket team live in Jira (jira.js).
 *   `issues()` says so in words instead of answering a list.
 * - A list of pull requests across repositories. `/2.0/pullrequests/{user}` is gone ("There is no API hosted at this
 *   URL"), so `pulls()` reads the repositories of the workspace, most recently touched first, and asks each of them
 *   (20 at most) for the open pull requests the person wrote or is asked to review. Bitbucket signs in a person, not
 *   a workspace: a workspace access token belongs to no one, so it is not taken.
 */

const { branchOf } = require('./issues');

const API = 'https://api.bitbucket.org';
const WEB = 'https://bitbucket.org';
const USER = /^[^\s:]{1,200}$/; // one word, and no colon: Basic auth would read it as the end of the name
const TOKEN = /^[\x21-\x7e]{8,400}$/; // one word of plain characters
const SLUG = /^[\w.-]{1,100}$/;
const REPO = /^(?!\.+\/)[\w.-]{1,100}\/(?!\.+$)[\w.-]{1,100}$/; // "owner/name", neither of them only dots
const UUID = /^\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}$/i;
const SHA = /^[0-9a-f]{7,40}$/i;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const MOST = 40; // pull requests listed, and repositories asked for them, at most
const REPOS = 20;
const PULL_FIELDS = [
  'values.id',
  'values.title',
  'values.state',
  'values.draft',
  'values.updated_on',
  'values.author.uuid',
  'values.author.display_name',
  'values.author.nickname',
  'values.reviewers.uuid',
  'values.source.branch.name',
  'values.source.commit.hash',
  'values.source.repository.full_name',
  'values.destination.branch.name',
  'values.destination.repository.full_name',
].join(',');

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, most);

/** A branch name for the work on a pull request: the repository's name, the number and the first words of the title. */
function bitbucketBranchOf(repo, id, title) {
  const of = String(repo)
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  // (a letter without its accent, not cut in two by it: issues.js's branchOf keeps the mark)
  const plain = String(title ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '');
  return branchOf({ number: id, title: plain }).replace(/^issue-/, `${of || 'pull'}-`);
}

/** The workspace a person typed: its slug, also out of a page of bitbucket.org pasted whole. Null for what is none. */
function bitbucketWorkspaceOf(text) {
  const typed = String(text ?? '').trim();
  const page = /^(?:https?:\/\/)?(?:www\.)?bitbucket\.org\/([^/?#\s]+)/i.exec(typed);
  const slug = (page ? page[1] : typed).toLowerCase();
  return SLUG.test(slug) && !slug.startsWith('.') ? slug : null;
}

// what a build status says, in the three words the app counts checks by
const PASSED = new Set(['SUCCESSFUL']);
const FAILED = new Set(['FAILED', 'STOPPED', 'ERROR']);
const RUNNING = new Set(['INPROGRESS', 'PENDING']);

/**
 * What Bitbucket answered about the pull requests of several repositories, in the few facts the app keeps: the
 * shape issues.js lists GitHub pull requests in, plus which repository, and whether the person wrote it or reviews it.
 * @param {any} list the `values` of every repository's answer, together @param {string} me the person's uuid
 */
function bitbucketPullsOf(list, me) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((p) => {
      const repo = String(p?.destination?.repository?.full_name || '');
      if (!REPO.test(repo) || !Number.isInteger(p.id) || p.id < 1) return false;
      if (typeof p.title !== 'string' || !p.title.trim() || String(p.state || 'OPEN').toUpperCase() !== 'OPEN') return false;
      if (seen.has(`${repo}#${p.id}`)) return false;
      seen.add(`${repo}#${p.id}`);
      return true;
    })
    .sort((a, b) => String(b.updated_on || '').localeCompare(String(a.updated_on || '')))
    .slice(0, MOST)
    .map((p) => {
      const repo = String(p.destination.repository.full_name);
      const branch = String(p.source?.branch?.name || '');
      const base = String(p.destination?.branch?.name || '');
      const from = String(p.source?.repository?.full_name || repo);
      const sha = String(p.source?.commit?.hash || '');
      return {
        id: `${repo}#${p.id}`,
        number: p.id,
        repo,
        title: oneLine(p.title, 300),
        branch: BRANCH.test(branch) && !branch.includes('..') ? branch : null,
        base: BRANCH.test(base) && !base.includes('..') ? base : null,
        sha: SHA.test(sha) ? sha.toLowerCase() : null,
        cross: from !== repo, // its branch lives in somebody's copy of the repository
        draft: Boolean(p.draft),
        by: oneLine(p.author?.display_name || p.author?.nickname, 80),
        author: String(p.author?.uuid || '') === me,
        reviewer: (Array.isArray(p.reviewers) ? p.reviewers : []).some((r) => String(r?.uuid || '') === me),
        // (the address is built here, never taken from the answer)
        url: `${WEB}/${repo}/pull-requests/${p.id}`,
        from: 'Bitbucket',
      };
    });
}

/**
 * The build statuses of a pull request, as the app counts checks (pull-request.js): each one named with what it
 * says, and a link that leads to the commit it is about on bitbucket.org (a status's own `url` is a page of the
 * build tool, anywhere: it is not passed through).
 * @param {any} body Bitbucket's answer @param {string} repo @param {number} id
 */
function bitbucketChecksOf(body, repo, id) {
  const checks = { passed: 0, failed: 0, running: 0, total: 0 };
  const failing = [];
  const statuses = [];
  for (const s of Array.isArray(body?.values) ? body.values : []) {
    const said = String(s?.state || '').toUpperCase();
    if (!said) continue;
    const name = oneLine(s.name || s.key, 120) || 'build';
    const state = FAILED.has(said) ? 'failure' : PASSED.has(said) ? 'success' : RUNNING.has(said) ? 'pending' : 'neutral';
    checks.total += 1;
    if (state === 'failure') {
      checks.failed += 1;
      if (failing.length < 5) failing.push(name);
    } else if (state === 'pending') checks.running += 1;
    else checks.passed += 1;
    const sha = String(s.commit?.hash || '');
    statuses.push({
      name,
      state,
      description: oneLine(s.description, 200),
      link: SHA.test(sha) ? `${WEB}/${repo}/commits/${sha.toLowerCase()}` : `${WEB}/${repo}/pull-requests/${id}`,
    });
  }
  const state = checks.failed ? 'failure' : checks.running ? 'pending' : checks.total ? 'success' : 'none';
  return { number: id, url: `${WEB}/${repo}/pull-requests/${id}`, state, checks, failing, statuses: statuses.slice(0, 100) };
}

const isRedirect = (err) => /redirect/i.test(String(err?.cause?.message || err?.message || ''));

/**
 * @param {{ email: () => string|null, token: () => string|null, workspace: () => string|null, fetch?: typeof fetch,
 *   api?: () => string }} deps
 *   what is kept of the connection: whose e-mail, the token, and the workspace to look in. `api`: where Bitbucket's
 *   API is; api.bitbucket.org unless a test run points it at a stand-in on this computer (ipc.js decides).
 */
function createBitbucket({ email, token, workspace, fetch: doFetch = globalThis.fetch, api = () => API }) {
  const kept = () => ({ email: email(), token: token(), workspace: workspace() });

  /** Asks Bitbucket; `using`: a connection that is not kept yet. Throws in words the person can act on. */
  async function ask(path, using = null) {
    const at = using || kept();
    if (!at.email || !at.token) throw Object.assign(new Error('Bitbucket is not connected.'), { code: 'BITBUCKET_NONE' });
    let res;
    try {
      res = await doFetch(`${api()}${path}`, {
        headers: { Accept: 'application/json', Authorization: `Basic ${Buffer.from(`${at.email}:${at.token}`).toString('base64')}` },
        redirect: 'error', // a sign-in page somewhere else never gets the token
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      if (isRedirect(err)) {
        throw Object.assign(
          new Error('Bitbucket sent us somewhere else instead of answering; the sign-in did not follow. Try again later.'),
          {
            code: 'BITBUCKET_ERROR',
          },
        );
      }
      throw Object.assign(new Error('Bitbucket could not be reached. Check the connection and try again.'), { code: 'BITBUCKET_OFFLINE' });
    }
    if (res.status === 401) {
      throw Object.assign(new Error('Bitbucket does not accept this sign-in. Check the e-mail, make a new API token and connect again.'), {
        code: 'BITBUCKET_KEY',
      });
    }
    if (res.status === 403) {
      throw Object.assign(
        new Error(
          'Bitbucket accepted the sign-in but this token may not read that. Make a token that may read your account, repositories and pull requests, and connect again.',
        ),
        { code: 'BITBUCKET_KEY' },
      );
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON: said below */
    }
    if (!res.ok || !body || typeof body !== 'object') {
      const said = oneLine(body?.error?.message, 200);
      throw Object.assign(
        new Error(
          said
            ? `Bitbucket answered: ${said}`
            : res.status === 404
              ? 'Bitbucket has nothing at that address. Check the workspace, the repository and the number.'
              : `Bitbucket answered with an error (${res.status}).`,
        ),
        { code: 'BITBUCKET_ERROR' },
      );
    }
    return body;
  }

  return {
    /** What a person typed, as a connection that can be tried; throws with the reason when it cannot be one. */
    read({ email: whose, token: secret, workspace: where }) {
      const mail = String(whose ?? '').trim();
      if (!USER.test(mail)) throw new Error('Give the e-mail of your Atlassian account.');
      const word = String(secret ?? '').trim();
      if (!TOKEN.test(word)) throw new Error('That is not a token of Bitbucket. Copy the whole API token and paste it here.');
      const slug = bitbucketWorkspaceOf(where);
      if (!slug) throw new Error('Give the workspace to look in, as it reads in its address: bitbucket.org/your-workspace.');
      return { email: mail, token: word, workspace: slug };
    },
    /**
     * Whose sign-in it is: the name Bitbucket has for the person, and their uuid (what the pull requests name them by).
     * @param {any} [using] a connection that is not kept yet
     */
    async who(using = null) {
      const me = await ask('/2.0/user', using);
      const uuid = String(me?.uuid || '');
      if (!UUID.test(uuid)) throw Object.assign(new Error('That did not answer as Bitbucket does.'), { code: 'BITBUCKET_ERROR' });
      return { name: oneLine(me.display_name || me.nickname || me.username, 80) || 'your account', uuid: uuid.toLowerCase() };
    },
    /** Bitbucket has no issues any more; said in words, so the window can point at Jira. */
    async issues() {
      throw Object.assign(
        new Error(
          'Bitbucket has no issue tracker any more (Atlassian removed it in August 2026). The issues of a Bitbucket team live in Jira: connect Jira.',
        ),
        { code: 'BITBUCKET_NO_ISSUES' },
      );
    },
    /**
     * The open pull requests the person wrote or is asked to review, in the repositories of the workspace most
     * recently touched (20 at most; Bitbucket has no list across repositories).
     * @returns {Promise<ReturnType<typeof bitbucketPullsOf>>}
     */
    async pulls() {
      const at = kept();
      if (!at.email || !at.token || !at.workspace)
        throw Object.assign(new Error('Bitbucket is not connected.'), { code: 'BITBUCKET_NONE' });
      const me = await this.who();
      const ws = encodeURIComponent(at.workspace);
      const repos = await ask(`/2.0/repositories/${ws}?role=member&sort=-updated_on&pagelen=${REPOS}&fields=values.slug`);
      if (!Array.isArray(repos.values))
        throw Object.assign(new Error('That did not answer as Bitbucket does.'), { code: 'BITBUCKET_ERROR' });
      const slugs = repos.values.map((r) => String(r?.slug || '')).filter((slug) => SLUG.test(slug));
      const mine = encodeURIComponent(`state="OPEN" AND (author.uuid="${me.uuid}" OR reviewers.uuid="${me.uuid}")`);
      const lists = await Promise.all(
        slugs
          .slice(0, REPOS)
          .map((slug) =>
            ask(
              `/2.0/repositories/${ws}/${encodeURIComponent(slug)}/pullrequests?q=${mine}&sort=-updated_on&pagelen=${MOST}&fields=${PULL_FIELDS}`,
            ),
          ),
      );
      return bitbucketPullsOf(
        lists.flatMap((l) => (Array.isArray(l?.values) ? l.values : [])),
        me.uuid,
      );
    },
    /**
     * The open pull requests of one repository (40 at most, the last touched first), each said to be the person's
     * own or one they review. For a folder whose repository is on bitbucket.org (ipc.js).
     * @param {string} repo as "workspace/slug" @returns {Promise<ReturnType<typeof bitbucketPullsOf>>}
     */
    async pullsOf(repo) {
      const name = String(repo || '');
      if (!REPO.test(name)) throw new Error('That is not a repository of Bitbucket.');
      const me = await this.who();
      const [owner, slug] = name.split('/');
      const found = await ask(
        `/2.0/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}/pullrequests?state=OPEN&sort=-updated_on&pagelen=${MOST}&fields=${PULL_FIELDS}`,
      );
      if (!Array.isArray(found.values))
        throw Object.assign(new Error('That did not answer as Bitbucket does.'), { code: 'BITBUCKET_ERROR' });
      return bitbucketPullsOf(found.values, me.uuid);
    },
    /**
     * The build statuses of a pull request. @param {string} repo as "workspace/slug" @param {number} id
     * @returns {Promise<ReturnType<typeof bitbucketChecksOf>>}
     */
    async checks(repo, id) {
      const name = String(repo || '');
      if (!REPO.test(name) || !Number.isInteger(id) || id < 1) throw new Error('That is not a pull request of Bitbucket.');
      const [owner, slug] = name.split('/');
      const found = await ask(
        `/2.0/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}/pullrequests/${id}/statuses?pagelen=100`,
      );
      if (!Array.isArray(found.values))
        throw Object.assign(new Error('That did not answer as Bitbucket does.'), { code: 'BITBUCKET_ERROR' });
      return bitbucketChecksOf(found, name, id);
    },
  };
}

module.exports = { createBitbucket, bitbucketWorkspaceOf, bitbucketPullsOf, bitbucketChecksOf, bitbucketBranchOf, API, WEB };
