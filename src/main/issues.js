'use strict';

/**
 * issues.js — the open issues of a folder's repository on GitHub, read with the person's own GitHub command-line
 * tool (`gh`, their sign-in: the app holds no GitHub token). An issue is a place to start from: a branch in a folder
 * of its own, and the coding tool told which issue it is there for.
 */

const { execFile } = require('node:child_process');

const FIELDS = 'number,title,labels,url,updatedAt';

/** What `gh issue list --json` answered, in the few facts the app shows. @param {any} list */
function issuesOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((i) => Number.isInteger(i?.number) && i.number > 0 && typeof i.title === 'string')
    .slice(0, 50)
    .map((i) => ({
      number: i.number,
      title: i.title.slice(0, 300),
      labels: (Array.isArray(i.labels) ? i.labels : [])
        .map((l) => String(l?.name || ''))
        .filter(Boolean)
        .slice(0, 6),
      url: /^https:\/\//.test(String(i.url)) ? String(i.url) : null,
    }));
}

/** A branch name for the work on an issue: its number and the first words of its title. */
function branchOf(issue) {
  const words = String(issue?.title || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `issue-${issue.number}${words ? `-${words}` : ''}`;
}

/** The first message a coding tool gets in the folder of an issue: one line, whatever the title says. */
function messageOf(issue) {
  const title = String(issue.title || '')
    .replace(/[\s\p{C}]+/gu, ' ') // one line, and nothing a terminal would read as a command of its own
    .trim();
  return `Work on issue #${issue.number} of this repository (${title}). Read it first with: gh issue view ${issue.number}. Commit your work on the current branch when it is done. Do not push.`;
}

const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const PULL_FIELDS = 'number,title,headRefName,baseRefName,isCrossRepository,isDraft,url,author,headRefOid';

/** What `gh pr list --json` answered, in the few facts the app shows. @param {any} list */
function pullsOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((p) => Number.isInteger(p?.number) && p.number > 0 && typeof p.title === 'string')
    .filter((p) => BRANCH.test(String(p.headRefName || '')) && !String(p.headRefName).includes('..'))
    .slice(0, 50)
    .map((p) => ({
      number: p.number,
      title: p.title.slice(0, 300),
      branch: String(p.headRefName),
      base: BRANCH.test(String(p.baseRefName || '')) ? String(p.baseRefName) : null,
      cross: Boolean(p.isCrossRepository), // its branch lives in somebody's copy of the repository
      draft: Boolean(p.isDraft),
      by: String(p.author?.login || ''),
      url: /^https:\/\//.test(String(p.url)) ? String(p.url) : null,
      sha: /^[0-9a-f]{40}$/i.test(String(p.headRefOid || '')) ? String(p.headRefOid).toLowerCase() : null, // the commit at its head: a trigger sees an update by it
    }));
}

/** The first message a coding tool gets in the folder of a pull request: to read it, not to change it. */
function pullMessageOf(pull) {
  const title = String(pull.title || '')
    .replace(/[\s\p{C}]+/gu, ' ') // one line, and nothing a terminal would read as a command of its own
    .trim();
  return `Review pull request #${pull.number} of this repository (${title}). Read it first with: gh pr view ${pull.number} and gh pr diff ${pull.number}. Say what you find. Change nothing unless you are asked to.`;
}

/**
 * @param {{ find: () => Promise<string|null>, env: () => Promise<NodeJS.ProcessEnv>, run?: typeof execFile }} deps
 *   `find`: where `gh` is on this computer (null: not installed)
 */
function createIssues({ find, env, run = execFile }) {
  /**
   * @param {string} dir a folder of the repository
   * @returns {Promise<{ available: boolean, why?: string, issues: any[] }>}
   */
  async function list(dir) {
    const gh = await find();
    if (!gh) return { available: false, issues: [] };
    const childEnv = { ...(await env()), GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' };
    return new Promise((resolve) => {
      run(
        gh,
        ['issue', 'list', '--state', 'open', '--limit', '30', '--json', FIELDS],
        { cwd: dir, env: childEnv, timeout: 20000, encoding: 'utf8', shell: process.platform === 'win32' },
        (err, stdout, stderr) => {
          if (err) {
            const why = /auth login|not logged in|authentication/i.test(String(stderr || '')) ? 'signed-out' : 'none';
            return resolve({ available: true, why, issues: [] });
          }
          try {
            return resolve({ available: true, issues: issuesOf(JSON.parse(String(stdout))) });
          } catch {
            return resolve({ available: true, why: 'none', issues: [] });
          }
        },
      );
    });
  }
  /**
   * The open pull requests of the repository.
   * @param {string} dir a folder of the repository
   * @returns {Promise<{ available: boolean, why?: string, pulls: any[] }>}
   */
  async function pulls(dir) {
    const gh = await find();
    if (!gh) return { available: false, pulls: [] };
    const childEnv = { ...(await env()), GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' };
    return new Promise((resolve) => {
      run(
        gh,
        ['pr', 'list', '--state', 'open', '--limit', '30', '--json', PULL_FIELDS],
        { cwd: dir, env: childEnv, timeout: 20000, encoding: 'utf8', shell: process.platform === 'win32' },
        (err, stdout, stderr) => {
          if (err) {
            const why = /auth login|not logged in|authentication/i.test(String(stderr || '')) ? 'signed-out' : 'none';
            return resolve({ available: true, why, pulls: [] });
          }
          try {
            return resolve({ available: true, pulls: pullsOf(JSON.parse(String(stdout))) });
          } catch {
            return resolve({ available: true, why: 'none', pulls: [] });
          }
        },
      );
    });
  }
  return { list, pulls };
}

module.exports = { createIssues, issuesOf, pullsOf, branchOf, messageOf, pullMessageOf };
