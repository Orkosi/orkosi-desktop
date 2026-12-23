'use strict';

/**
 * linear.js — the issues Linear has for the person, read with a key of their own.
 *
 * The person makes a personal API key in Linear (Settings → Security & access) and gives it to the app once. It is
 * kept by the system's keychain (store.js), sent to Linear's own address only, and never shown again. An issue is
 * a place to start from, like one of GitHub: a branch in a folder of its own, under the name Linear itself gives
 * that branch, and the coding tool told which issue it is there for. What the issue says is written into the
 * folder (`.orkosi/ISSUE.md`, kept out of every commit) because the tool has no way to read Linear itself.
 *
 * Only reading: the app changes nothing in Linear.
 */

const ENDPOINT = 'https://api.linear.app/graphql';
const ISSUE_FILE = '.orkosi/ISSUE.md';
const KEY = /^[\x21-\x7e]{20,200}$/; // one word of plain characters
const ID = /^[A-Z][A-Z0-9]{0,9}-[0-9]{1,7}$/;
const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;

const WHO = '{ viewer { name } }';
// what is assigned to the person and neither finished nor cancelled, the last touched first
const ISSUES = `{ viewer { assignedIssues(first: 40, orderBy: updatedAt, filter: { state: { type: { nin: ["completed", "canceled"] } } }) { nodes { identifier title url branchName description state { name } } } } }`;

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ') // one line, and nothing a terminal would read as a command of its own
    .trim()
    .slice(0, most);

/** A branch name for an issue: Linear's own when it is one this app can make, else the issue's id and first words. */
function linearBranchOf(issue) {
  const own = String(issue?.branchName || '');
  if (BRANCH.test(own) && !own.includes('..')) return own;
  const words = String(issue?.title || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `${String(issue.identifier).toLowerCase()}${words ? `-${words}` : ''}`;
}

/** What Linear answered, in the few facts the app keeps. @param {any} nodes */
function linearIssuesOf(nodes) {
  return (Array.isArray(nodes) ? nodes : [])
    .filter((i) => ID.test(String(i?.identifier || '')) && typeof i.title === 'string' && i.title.trim())
    .slice(0, 40)
    .map((i) => ({
      id: String(i.identifier),
      title: oneLine(i.title, 300),
      url: /^https:\/\/linear\.app\//.test(String(i.url)) ? String(i.url) : null,
      state: oneLine(i.state?.name, 40) || null,
      branch: linearBranchOf(i),
      description: typeof i.description === 'string' ? i.description.slice(0, 20000) : '',
    }));
}

/**
 * The first message a coding tool gets in the folder of a Linear issue: one line, whatever the issue says.
 * (`from`: an issue of another tracker read the same way, as jira.js does, is said to be of that one.)
 */
const linearMessageOf = (issue) =>
  `Work on ${issue.from || 'Linear'} issue ${issue.id} (${oneLine(issue.title, 300)}). Read ${ISSUE_FILE} first: it has what the issue says. Commit your work on the current branch when it is done. Do not push.`;

/** What is written into the folder for the tool to read. */
function linearBriefOf(issue) {
  return [
    `# ${issue.id}: ${issue.title}`,
    '',
    ...(issue.url ? [`${issue.from || 'Linear'}: ${issue.url}`] : []),
    ...(issue.state ? [`State: ${issue.state}`] : []),
    '',
    '## What the issue says',
    '',
    issue.description.trim() || 'The issue has a title only.',
    '',
    '## Rules',
    '',
    '- Work in this folder, on the branch that is checked out.',
    '- Commit when the work is done. Do not push: the person does that from the Orkosi app.',
    '',
  ].join('\n');
}

/**
 * @param {{ key: () => string|null, fetch?: typeof fetch, endpoint?: () => string }} deps
 */
function createLinear({ key, fetch: doFetch = globalThis.fetch, endpoint = () => ENDPOINT }) {
  /** Asks Linear; `with`: a key that is not kept yet. Throws in words the person can act on. */
  async function ask(query, using = null) {
    const secret = using || key();
    if (!secret) throw Object.assign(new Error('Linear is not connected.'), { code: 'LINEAR_NONE' });
    let res;
    try {
      res = await doFetch(endpoint(), {
        method: 'POST',
        // a personal key goes as it is, without "Bearer" (Linear's own rule for these keys)
        headers: { 'Content-Type': 'application/json', Authorization: secret },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw Object.assign(new Error('Linear could not be reached. Check the connection and try again.'), { code: 'LINEAR_OFFLINE' });
    }
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error('Linear does not accept this key. Make a new one in Linear and connect again.'), {
        code: 'LINEAR_KEY',
      });
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON: said below */
    }
    if (!res.ok || !body?.data) {
      const said = oneLine(body?.errors?.[0]?.message, 200);
      // Linear answers a wrong key with an error in the body as well
      if (/authentication|api key|unauthor/i.test(said)) {
        throw Object.assign(new Error('Linear does not accept this key. Make a new one in Linear and connect again.'), {
          code: 'LINEAR_KEY',
        });
      }
      throw Object.assign(new Error(said ? `Linear answered: ${said}` : `Linear answered with an error (${res.status}).`), {
        code: 'LINEAR_ERROR',
      });
    }
    return body.data;
  }

  return {
    /** Whether a text can be a key at all. */
    looksLikeKey: (text) => KEY.test(String(text || '').trim()),
    /** Whose key it is: the name Linear has for the person. @param {string} [using] a key that is not kept yet */
    async who(using) {
      const data = await ask(WHO, using ? String(using).trim() : null);
      return { name: oneLine(data?.viewer?.name, 80) || 'your account' };
    },
    /** @returns {Promise<ReturnType<typeof linearIssuesOf>>} */
    async issues() {
      const data = await ask(ISSUES);
      return linearIssuesOf(data?.viewer?.assignedIssues?.nodes);
    },
  };
}

module.exports = { createLinear, linearIssuesOf, linearBranchOf, linearMessageOf, linearBriefOf, ENDPOINT, ISSUE_FILE };
