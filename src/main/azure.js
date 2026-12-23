'use strict';

/**
 * azure.js — the work items and pull requests Azure DevOps has for the person, read with a token of their own.
 *
 * The person gives their organization (its name, or its address: https://dev.azure.com/acme, also the older
 * acme.visualstudio.com) and a personal access token they made there (User settings, Personal access tokens; reading
 * work items and code is enough). The token is kept by the system's keychain (store.js), sent to dev.azure.com only,
 * and never shown again. A work item is a place to start from, like an issue of Linear or Jira: a branch in a folder
 * of its own, and what the item says written into the folder for the coding tool (linear.js writes it).
 *
 * Only reading: the app changes nothing in Azure DevOps. The paths asked (`/_apis/connectionData` for who the token
 * is, the pull requests of a project with their statuses) are the ones Orca's Azure DevOps support speaks
 * (stablyai/orca, MIT: NOTICE.md); the work items are read the way Azure Boards documents (a WIQL query for the ids,
 * then the items by id), REST api-version 7.1. The code is this app's own. An Azure DevOps Server a company runs
 * itself is not read: only dev.azure.com (and the tests' stand-in on this computer).
 */

const { branchOf } = require('./issues');

const CLOUD = 'https://dev.azure.com';
const ORG = /^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/;
const TOKEN = /^[\x21-\x7e]{8,400}$/; // one word of plain characters
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{40}$/i;
// a project's or repository's name as Azure allows it: no path or shell characters, nothing a terminal would hide
const NAME = /^[^\\/:*?"<>|;#$*{},+=[\]\p{C}]{1,64}$/u;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const MOST = 40; // work items and pull requests listed at most
const PROJECTS = 20; // projects asked for pull requests at most (there is no list across projects)
// what is assigned to the person and not finished, the last touched first (the names of the finished states of the
// Basic, Agile, Scrum and CMMI processes; a process of one's own may name them otherwise)
const MINE =
  "SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] NOT IN ('Closed', 'Done', 'Removed', 'Completed') ORDER BY [System.ChangedDate] DESC";
const FIELDS = ['System.Id', 'System.Title', 'System.State', 'System.Description', 'System.TeamProject', 'System.WorkItemType'].join(',');

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, most);

/**
 * The organization a person typed, as the address the app keeps: `https://dev.azure.com/acme`. Null for what is no
 * such address. `local`: an address of this computer is taken too (the tests' stand-in).
 * @param {unknown} text @param {{ local?: boolean }} [opts]
 */
function azureSiteOf(text, { local = false } = {}) {
  const typed = String(text ?? '').trim();
  if (!typed) return null;
  if (ORG.test(typed)) return `${CLOUD}/${typed}`;
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split('/').filter(Boolean)[0] || '';
  const here = ['localhost', '127.0.0.1'].includes(host);
  if (here) return local && ORG.test(first) ? `${url.origin}/${first}` : null;
  if (url.protocol !== 'https:') return null;
  if (host === 'dev.azure.com') return ORG.test(first) ? `${CLOUD}/${first}` : null;
  const older = /^([a-z0-9][a-z0-9-]{0,49})\.visualstudio\.com$/.exec(host);
  return older ? `${CLOUD}/${older[1]}` : null;
}

/** The words of a description: Azure keeps it as HTML. @param {unknown} html */
function wordsOfHtml(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '- ')
    .replace(/<\/\s*li\s*>/gi, '\n')
    .replace(/<\/\s*(p|div|h[1-6]|tr|blockquote|pre|ul|ol|table)\s*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 20000);
}

/** A letter without its accent, not cut in two by it (what jira.js does; issues.js's branchOf keeps the mark). */
const plain = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '');

/** A branch name for a work item: `ab-` (Azure Boards' own shorthand), its id and the first words of its title. */
const azureBranchOf = (id, title) => branchOf({ number: id, title: plain(title) }).replace(/^issue-/, 'ab-');

/** What Azure answered about work items, in the few facts the app keeps (the shape of a Linear issue). */
function azureItemsOf(list, site) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((w) => {
      const f = w?.fields;
      if (!Number.isInteger(w?.id) || w.id < 1 || !f || typeof f !== 'object' || seen.has(w.id)) return false;
      if (typeof f['System.Title'] !== 'string' || !f['System.Title'].trim() || !NAME.test(String(f['System.TeamProject'] || '').trim()))
        return false;
      seen.add(w.id);
      return true;
    })
    .slice(0, MOST)
    .map((w) => {
      const title = oneLine(w.fields['System.Title'], 300);
      return {
        id: `AB#${w.id}`,
        title,
        // (the address is built here, never taken from the answer)
        url: `${site}/${encodeURIComponent(String(w.fields['System.TeamProject']).trim())}/_workitems/edit/${w.id}`,
        state: oneLine(w.fields['System.State'], 40) || null,
        description: wordsOfHtml(w.fields['System.Description']),
        from: 'Azure DevOps',
        branch: azureBranchOf(w.id, title),
      };
    });
}

const refOf = (name) => {
  const branch = String(name || '').replace(/^refs\/heads\//, '');
  return BRANCH.test(branch) && !branch.includes('..') ? branch : null;
};

/**
 * What Azure answered about the pull requests of several projects, in the few facts the app keeps: the shape
 * issues.js lists GitHub pull requests in, plus which project and repository, and whether the person wrote it or
 * reviews it. @param {any} list the `value` of every answer, together @param {string} me the person's id
 */
function azurePullsOf(list, me, site) {
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .filter((p) => {
      const repoId = String(p?.repository?.id || '');
      if (!Number.isInteger(p?.pullRequestId) || p.pullRequestId < 1 || !UUID.test(repoId)) return false;
      if (!NAME.test(String(p.repository.name || '')) || !NAME.test(String(p.repository.project?.name || ''))) return false;
      if (typeof p.title !== 'string' || !p.title.trim() || String(p.status || 'active') !== 'active') return false;
      if (seen.has(`${repoId}#${p.pullRequestId}`)) return false;
      seen.add(`${repoId}#${p.pullRequestId}`);
      return true;
    })
    .sort((a, b) => String(b.creationDate || '').localeCompare(String(a.creationDate || '')))
    .slice(0, MOST)
    .map((p) => {
      const project = String(p.repository.project.name);
      const repo = String(p.repository.name);
      const sha = String(p.lastMergeSourceCommit?.commitId || '');
      return {
        id: `${project}/${repo}#${p.pullRequestId}`,
        number: p.pullRequestId,
        project,
        repo: `${project}/${repo}`,
        repoId: p.repository.id.toLowerCase(),
        title: oneLine(p.title, 300),
        branch: refOf(p.sourceRefName),
        base: refOf(p.targetRefName),
        sha: SHA.test(sha) ? sha.toLowerCase() : null,
        cross: Boolean(p.forkSource), // its branch lives in somebody's copy of the repository
        draft: Boolean(p.isDraft),
        by: oneLine(p.createdBy?.displayName, 80),
        author: String(p.createdBy?.id || '').toLowerCase() === me,
        reviewer: (Array.isArray(p.reviewers) ? p.reviewers : []).some((r) => String(r?.id || '').toLowerCase() === me),
        // (the address is built here, never taken from the answer)
        url: `${site}/${encodeURIComponent(project)}/_git/${encodeURIComponent(repo)}/pullrequest/${p.pullRequestId}`,
        from: 'Azure DevOps',
      };
    });
}

// what a status says, in the three words the app counts checks by
const STATE = {
  succeeded: 'success',
  failed: 'failure',
  error: 'failure',
  pending: 'pending',
  notset: 'pending',
  notapplicable: 'neutral',
};

/**
 * The statuses of a pull request, as the app counts checks (pull-request.js). Azure keeps every status ever posted:
 * only the newest of each context counts. A status's `targetUrl` is a page of the build tool, anywhere: it is not
 * passed through; the link leads to the pull request on dev.azure.com.
 * @param {any} list @param {{ site: string, project: string, repoId: string, number: number }} of
 */
function azureChecksOf(list, { site, project, repoId, number }) {
  const latest = new Map();
  for (const s of Array.isArray(list) ? list : []) {
    const said = String(s?.state || '').toLowerCase();
    const name = oneLine(s?.context?.name, 120);
    if (!(said in STATE) || !name) continue;
    const key = `${oneLine(s.context?.genre, 60)}/${name}`;
    const known = latest.get(key);
    if (!known || (Number(s.id) || 0) >= (Number(known.id) || 0)) latest.set(key, s);
  }
  const url = `${site}/${encodeURIComponent(project)}/_git/${repoId}/pullrequest/${number}`;
  const checks = { passed: 0, failed: 0, running: 0, total: 0 };
  const failing = [];
  const statuses = [];
  for (const s of latest.values()) {
    const name = oneLine(s.context.name, 120);
    const state = STATE[String(s.state).toLowerCase()];
    checks.total += 1;
    if (state === 'failure') {
      checks.failed += 1;
      if (failing.length < 5) failing.push(name);
    } else if (state === 'pending') checks.running += 1;
    else checks.passed += 1;
    statuses.push({ name, state, description: oneLine(s.description, 200), link: url });
  }
  const state = checks.failed ? 'failure' : checks.running ? 'pending' : checks.total ? 'success' : 'none';
  return { number, url, state, checks, failing, statuses: statuses.slice(0, 100) };
}

const isRedirect = (err) => /redirect/i.test(String(err?.cause?.message || err?.message || ''));
const notAzure = () => Object.assign(new Error('That address did not answer as Azure DevOps does.'), { code: 'AZURE_ERROR' });
const badToken = () =>
  Object.assign(
    new Error(
      'Azure DevOps does not accept this token. Make a new personal access token that may read work items and code, and connect again.',
    ),
    {
      code: 'AZURE_KEY',
    },
  );

/**
 * @param {{ site: () => string|null, token: () => string|null, fetch?: typeof fetch }} deps
 *   what is kept of the connection: the organization's address (azureSiteOf), and the token
 */
function createAzure({ site, token, fetch: doFetch = globalThis.fetch }) {
  /** Asks Azure DevOps; `using`: a connection that is not kept yet. Throws in words the person can act on. */
  async function ask(path, using = null, json = null) {
    const at = using || { site: site(), token: token() };
    if (!at.site || !at.token) throw Object.assign(new Error('Azure DevOps is not connected.'), { code: 'AZURE_NONE' });
    let res;
    try {
      res = await doFetch(`${at.site}${path}`, {
        method: json ? 'POST' : 'GET',
        // a personal access token signs in as a password without a name
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${Buffer.from(`:${at.token}`).toString('base64')}`,
          ...(json ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(json ? { body: JSON.stringify(json) } : {}),
        redirect: 'error', // its sign-in page never gets the token
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      if (isRedirect(err)) {
        throw Object.assign(
          new Error(
            'Azure DevOps sent us to its sign-in page instead of answering; the token did not follow. Check the organization and the token, then try again.',
          ),
          { code: 'AZURE_KEY' },
        );
      }
      throw Object.assign(new Error('Azure DevOps could not be reached. Check the connection and try again.'), { code: 'AZURE_OFFLINE' });
    }
    // 203: Azure's way of answering a token it does not know, with a sign-in page
    if (res.status === 401 || res.status === 403 || res.status === 203) throw badToken();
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
            ? `Azure DevOps answered: ${said}`
            : res.status === 404
              ? 'Azure DevOps has no organization or project at that address. Check its name.'
              : `Azure DevOps answered with an error (${res.status}).`,
        ),
        { code: 'AZURE_ERROR' },
      );
    }
    return body;
  }

  return {
    /** What a person typed, as a connection that can be tried; throws with the reason when it cannot be one. */
    read({ organization, token: secret }, opts = {}) {
      const at = azureSiteOf(organization, opts);
      if (!at) throw new Error('Give your organization, as acme or https://dev.azure.com/acme.');
      const word = String(secret ?? '').trim();
      if (!TOKEN.test(word))
        throw new Error('That is not a token of Azure DevOps. Copy the whole personal access token and paste it here.');
      return { site: at, token: word };
    },
    /**
     * Whose token it is: the name Azure has for the person, and their id (what pull requests name them by).
     * @param {any} [using] a connection that is not kept yet
     */
    async who(using = null) {
      // (this path still wants "-preview" in 7.1; Orca negotiates the same)
      const me = (await ask('/_apis/connectionData?api-version=7.1-preview', using))?.authenticatedUser;
      if (!me || typeof me !== 'object' || !UUID.test(String(me.id || ''))) throw notAzure();
      // without a token Azure answers as "Anonymous" (public access) instead of refusing
      if (/PublicAccess/i.test(String(me.descriptor || '')) || /^Anonymous$/i.test(String(me.providerDisplayName || ''))) throw badToken();
      const name = oneLine(me.customDisplayName || me.providerDisplayName || me.properties?.Account?.$value, 80);
      return { name: name || 'your account', id: String(me.id).toLowerCase() };
    },
    /** The work items assigned to the person and not finished, in every project. @returns {Promise<ReturnType<typeof azureItemsOf>>} */
    async items() {
      const at = site();
      if (!at) throw Object.assign(new Error('Azure DevOps is not connected.'), { code: 'AZURE_NONE' });
      const found = await ask(`/_apis/wit/wiql?api-version=7.1&$top=${MOST}`, null, { query: MINE });
      if (!Array.isArray(found.workItems)) throw notAzure();
      const ids = found.workItems
        .map((w) => w?.id)
        .filter((n) => Number.isInteger(n) && n > 0)
        .slice(0, MOST);
      if (!ids.length) return [];
      const read = await ask(`/_apis/wit/workitems?ids=${ids.join(',')}&fields=${FIELDS}&api-version=7.1`);
      if (!Array.isArray(read.value)) throw notAzure();
      return azureItemsOf(read.value, at);
    },
    /**
     * The active pull requests the person created or is asked to review, in the organization's projects (20 at most;
     * Azure lists pull requests per project). @returns {Promise<ReturnType<typeof azurePullsOf>>}
     */
    async pulls() {
      const at = site();
      if (!at) throw Object.assign(new Error('Azure DevOps is not connected.'), { code: 'AZURE_NONE' });
      const me = await this.who();
      const projects = await ask(`/_apis/projects?api-version=7.1&$top=${PROJECTS}`);
      if (!Array.isArray(projects.value)) throw notAzure();
      const names = projects.value
        .map((p) => String(p?.name || '').trim())
        .filter((name) => NAME.test(name))
        .slice(0, PROJECTS);
      const lists = await Promise.all(
        names.flatMap((name) =>
          ['creatorId', 'reviewerId'].map((as) =>
            ask(
              `/${encodeURIComponent(name)}/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.${as}=${me.id}&$top=${MOST}&api-version=7.1`,
            ),
          ),
        ),
      );
      return azurePullsOf(
        lists.flatMap((l) => (Array.isArray(l?.value) ? l.value : [])),
        me.id,
        at,
      );
    },
    /**
     * The active pull requests of one repository (40 at most), each said to be the person's own or one they review.
     * For a folder whose repository is on dev.azure.com (ipc.js). @param {string} project @param {string} repo its name
     * @returns {Promise<ReturnType<typeof azurePullsOf>>}
     */
    async pullsOf(project, repo) {
      const at = site();
      if (!at) throw Object.assign(new Error('Azure DevOps is not connected.'), { code: 'AZURE_NONE' });
      const name = String(project || '').trim();
      const which = String(repo || '').trim();
      if (!NAME.test(name) || !NAME.test(which)) throw new Error('That is not a repository of Azure DevOps.');
      const me = await this.who();
      const found = await ask(
        `/${encodeURIComponent(name)}/_apis/git/repositories/${encodeURIComponent(which)}/pullrequests?searchCriteria.status=active&$top=${MOST}&api-version=7.1`,
      );
      if (!Array.isArray(found.value)) throw notAzure();
      return azurePullsOf(found.value, me.id, at);
    },
    /**
     * The statuses of a pull request: its own, or when it has none, those of the commit at its head.
     * @param {string} project @param {string} repoId the repository's id @param {number} number
     * @returns {Promise<ReturnType<typeof azureChecksOf>>}
     */
    async checks(project, repoId, number) {
      const at = site();
      if (!at) throw Object.assign(new Error('Azure DevOps is not connected.'), { code: 'AZURE_NONE' });
      const name = String(project || '').trim();
      const id = String(repoId || '').toLowerCase();
      if (!NAME.test(name) || !UUID.test(id) || !Number.isInteger(number) || number < 1)
        throw new Error('That is not a pull request of Azure DevOps.');
      const root = `/${encodeURIComponent(name)}/_apis/git/repositories/${id}`;
      const own = await ask(`${root}/pullRequests/${number}/statuses?api-version=7.1`);
      let statuses = Array.isArray(own) ? own : own.value;
      if (!Array.isArray(statuses)) throw notAzure();
      if (!statuses.length) {
        const pr = await ask(`${root}/pullRequests/${number}?api-version=7.1`);
        const sha = String(pr?.lastMergeSourceCommit?.commitId || '');
        if (SHA.test(sha)) {
          const of = await ask(`${root}/commits/${sha.toLowerCase()}/statuses?latestOnly=true&api-version=7.1`);
          statuses = Array.isArray(of) ? of : Array.isArray(of.value) ? of.value : [];
        }
      }
      return azureChecksOf(statuses, { site: at, project: name, repoId: id, number });
    },
  };
}

module.exports = { createAzure, azureSiteOf, wordsOfHtml, azureItemsOf, azurePullsOf, azureChecksOf, azureBranchOf, MINE, CLOUD };
