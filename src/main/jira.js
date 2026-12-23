'use strict';

/**
 * jira.js — the issues Jira has for the person, read with a token of their own.
 *
 * The person gives the address of their Jira, their e-mail and an API token they made in their Atlassian account
 * (for a Jira a company runs itself: a personal access token, and no e-mail). The token is kept by the system's
 * keychain (store.js), sent to that Jira only, and never shown again. An issue is a place to start from, like one
 * of Linear: a branch in a folder of its own, and what the issue says written into the folder for the coding tool
 * (linear.js writes it), because the tool has no way to read Jira itself.
 *
 * Only reading: the app changes nothing in Jira. The paths asked (the issues assigned to the person and not done,
 * `/rest/api/3/search/jql` on Atlassian's cloud and `/rest/api/2/search` on a Jira of one's own) follow Orca's
 * Jira support (stablyai/orca, MIT: NOTICE.md); the code is this app's own.
 */

const KEY = /^[A-Z][A-Z0-9_]{0,19}-[0-9]{1,9}$/;
const TOKEN = /^[\x21-\x7e]{8,400}$/; // one word of plain characters
const EMAIL = /^[^\s@]{1,80}@[^\s@]{1,120}$/;
// what is assigned to the person and not done, the last touched first
const MINE = 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC';

const oneLine = (text, most) =>
  String(text ?? '')
    .replace(/[\s\p{C}]+/gu, ' ')
    .trim()
    .slice(0, most);

/**
 * The address of a Jira as the app keeps it: its origin, and the path it lives under when it has one. Null for
 * what is no such address. `local`: an address of this computer is taken too (the tests' stand-in).
 * @param {unknown} text @param {{ local?: boolean }} [opts]
 */
function siteOf(text, { local = false } = {}) {
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(String(text).trim()) ? String(text).trim() : `https://${String(text).trim()}`);
  } catch {
    return null;
  }
  const here = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.username || url.password) return null;
  if (url.protocol !== 'https:' && !(local && here && url.protocol === 'http:')) return null;
  if (!here && !url.hostname.includes('.')) return null;
  // (a page of the site pasted whole: only where the Jira itself lives is kept; Atlassian's own cloud lives at the top)
  const under = /\.atlassian\.net$/i.test(url.hostname)
    ? ''
    : url.pathname.replace(/\/(browse|secure|projects|rest|issues|plugins|login\.jsp)(\/.*)?$/, '').replace(/\/+$/, '');
  return `${url.origin}${/^(\/[\w.-]+){0,3}$/.test(under) ? under : ''}`;
}

/** Whether a site is Atlassian's own cloud: it reads the newer paths and signs in with e-mail and token. */
const isCloud = (site) => /\.atlassian\.net$/i.test(new URL(site).hostname);

/**
 * The words of a description. Atlassian's cloud answers a tree of nodes; a Jira of one's own answers plain text.
 * @param {any} node @returns {string}
 */
function wordsOf(node) {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const inner = () => (Array.isArray(node.content) ? node.content.map(wordsOf).join('') : '');
  switch (node.type) {
    case 'text':
      return typeof node.text === 'string' ? node.text : '';
    case 'hardBreak':
      return '\n';
    case 'mention':
    case 'emoji':
    case 'status':
    case 'date':
      return typeof node.attrs?.text === 'string' ? node.attrs.text : '';
    case 'inlineCard':
    case 'blockCard':
      return typeof node.attrs?.url === 'string' ? node.attrs.url : '';
    case 'paragraph':
    case 'heading':
      return `${inner()}\n\n`;
    case 'codeBlock':
      return `\n${inner()}\n\n`;
    case 'listItem':
    case 'taskItem':
      return `- ${inner().trim()}\n`;
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return `${inner()}\n`;
    case 'tableRow':
      return `${inner().trim()}\n`;
    case 'tableCell':
    case 'tableHeader':
      return `${inner().trim()} | `;
    default:
      return inner();
  }
}

/** A branch name for an issue: its key and the first words of its title. */
function jiraBranchOf(issue) {
  const words = String(issue?.title || '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '') // a letter without its accent, not cut in two by it
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `${String(issue.id).toLowerCase().replace(/_/g, '-')}${words ? `-${words}` : ''}`;
}

/** What Jira answered, in the few facts the app keeps (the shape of a Linear issue, said to be of Jira). */
function jiraIssuesOf(issues, site) {
  return (Array.isArray(issues) ? issues : [])
    .filter((i) => KEY.test(String(i?.key || '')) && typeof i.fields?.summary === 'string' && i.fields.summary.trim())
    .slice(0, 40)
    .map((i) => {
      const issue = {
        id: String(i.key),
        title: oneLine(i.fields.summary, 300),
        url: `${site}/browse/${i.key}`,
        state: oneLine(i.fields.status?.name, 40) || null,
        description: wordsOf(i.fields.description)
          .replace(/\n{3,}/g, '\n\n')
          .trim()
          .slice(0, 20000),
        from: 'Jira',
      };
      return { ...issue, branch: jiraBranchOf(issue) };
    });
}

/**
 * @param {{ site: () => string|null, email: () => string|null, token: () => string|null, fetch?: typeof fetch }} deps
 *   what is kept of the connection: where the Jira is, whose e-mail (none on a Jira of one's own), and the token
 */
function createJira({ site, email, token, fetch: doFetch = globalThis.fetch }) {
  /** Asks Jira; `using`: a connection that is not kept yet. Throws in words the person can act on. */
  async function ask(path, using = null) {
    const at = using || { site: site(), email: email(), token: token() };
    if (!at.site || !at.token) throw Object.assign(new Error('Jira is not connected.'), { code: 'JIRA_NONE' });
    // e-mail and token together on Atlassian's cloud; the token alone on a Jira of one's own
    const sign = at.email ? `Basic ${Buffer.from(`${at.email}:${at.token}`).toString('base64')}` : `Bearer ${at.token}`;
    let res;
    try {
      res = await doFetch(`${at.site}${path}`, {
        headers: { Accept: 'application/json', Authorization: sign },
        redirect: 'error', // a sign-in page somewhere else never gets the token
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw Object.assign(new Error('That Jira could not be reached. Check its address and the connection, then try again.'), {
        code: 'JIRA_OFFLINE',
      });
    }
    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error('Jira does not accept this sign-in. Check the e-mail, make a new token and connect again.'), {
        code: 'JIRA_KEY',
      });
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON: said below */
    }
    if (!res.ok || !body || typeof body !== 'object') {
      const said = oneLine(body?.errorMessages?.[0] || body?.message, 200);
      throw Object.assign(new Error(said ? `Jira answered: ${said}` : `Jira answered with an error (${res.status}).`), {
        code: 'JIRA_ERROR',
      });
    }
    return body;
  }
  const api = (at) => (isCloud(at) ? '/rest/api/3' : '/rest/api/2');

  return {
    /** What a person typed, as a connection that can be tried: null when it cannot be one, with the reason. */
    read({ site: where, email: whose, token: secret }, opts = {}) {
      const at = siteOf(where, opts);
      if (!at) throw new Error('Give the address of your Jira, as https://your-team.atlassian.net.');
      const mail = String(whose ?? '').trim();
      if (mail && !EMAIL.test(mail)) throw new Error('That is not an e-mail address.');
      if (!mail && isCloud(at)) throw new Error('Atlassian signs in with your e-mail and a token: give both.');
      const word = String(secret ?? '').trim();
      if (!TOKEN.test(word)) throw new Error('That is not a token of Jira. Copy the whole token and paste it here.');
      return { site: at, email: mail || null, token: word };
    },
    /** Whose sign-in it is: the name Jira has for the person. @param {any} [using] a connection that is not kept yet */
    async who(using = null) {
      const at = using || { site: site(), email: email(), token: token() };
      const me = await ask(`${api(at.site || 'https://x.invalid')}/myself`, using);
      return { name: oneLine(me?.displayName || me?.name || me?.emailAddress, 80) || 'your account' };
    },
    /** @returns {Promise<ReturnType<typeof jiraIssuesOf>>} */
    async issues() {
      const at = site();
      if (!at) throw Object.assign(new Error('Jira is not connected.'), { code: 'JIRA_NONE' });
      const query = `jql=${encodeURIComponent(MINE)}&fields=summary,status,description&maxResults=40`;
      const found = await ask(isCloud(at) ? `/rest/api/3/search/jql?${query}` : `/rest/api/2/search?${query}`);
      return jiraIssuesOf(found.issues, at);
    },
  };
}

module.exports = { createJira, siteOf, wordsOf, jiraIssuesOf, jiraBranchOf, MINE };
