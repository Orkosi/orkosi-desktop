'use strict';

/**
 * pull-request.js — the pull request of a workspace's branch: what its checks and its reviewers say, read with the
 * person's own GitHub command-line tool (`gh`, their sign-in: the app holds no GitHub token), and a pull request
 * opened for a branch that has none. What a review asks for, or which checks failed, can be handed to the coding
 * tool at work in the folder as a message. Without `gh` the answer says so and the app offers GitHub's page instead.
 */

const { execFile } = require('node:child_process');

const FIELDS = 'number,title,state,url,isDraft,reviewDecision,statusCheckRollup';
const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);
const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);

/**
 * What `gh pr view --json` answered, in the few facts the app shows.
 * @param {any} pr
 */
function summaryOf(pr) {
  const checks = { passed: 0, failed: 0, running: 0, total: 0 };
  const failing = [];
  const failed = []; // the same checks, each with where its log is: a job of GitHub's own, or a page elsewhere
  for (const check of Array.isArray(pr?.statusCheckRollup) ? pr.statusCheckRollup : []) {
    // a check run says `conclusion` once it is complete; a commit status says `state`
    const result = String(check.conclusion || check.state || '').toUpperCase();
    const name = String(check.name || check.context || 'check');
    checks.total += 1;
    if (FAILED.has(result)) {
      checks.failed += 1;
      if (failing.length < 5) {
        failing.push(name);
        const page = String(check.detailsUrl || check.targetUrl || '');
        const job = /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/\d+\/job\/(\d+)/.exec(page);
        failed.push({ name, job: job ? job[1] : null, url: /^https:\/\//.test(page) ? page : null });
      }
    } else if (PASSED.has(result)) checks.passed += 1;
    else checks.running += 1; // queued, in progress, pending, expected
  }
  return {
    available: true,
    found: true,
    number: Number(pr.number) || null,
    title: String(pr.title || ''),
    state: pr.isDraft && pr.state === 'OPEN' ? 'DRAFT' : String(pr.state || 'OPEN'),
    url: /^https:\/\//.test(String(pr.url)) ? String(pr.url) : null,
    review: pr.reviewDecision || null,
    checks,
    failing,
    failed,
  };
}

/**
 * @param {{ find: () => Promise<string|null>, env: () => Promise<NodeJS.ProcessEnv>, run?: typeof execFile }} deps
 *   `find`: where `gh` is on this computer (null: not installed)
 */
function createPullRequests({ find, env, run = execFile }) {
  /**
   * @param {string} dir the workspace's folder @param {string} branch
   * @returns {Promise<any>} `{ available: false }` without gh; `{ available: true, found: false, why }` when there
   *   is none (or gh is not signed in); else the summary
   */
  async function of(dir, branch) {
    const gh = await find();
    if (!gh) return { available: false, found: false };
    if (!branch) return { available: true, found: false, why: 'none' };
    const childEnv = { ...(await env()), GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' };
    return new Promise((resolve) => {
      run(
        gh,
        ['pr', 'view', branch, '--json', FIELDS],
        { cwd: dir, env: childEnv, timeout: 20000, encoding: 'utf8', shell: process.platform === 'win32' },
        (err, stdout, stderr) => {
          if (err) {
            const said = String(stderr || '');
            const why = /auth login|not logged in|authentication/i.test(said) ? 'signed-out' : 'none';
            return resolve({ available: true, found: false, why });
          }
          try {
            return resolve(summaryOf(JSON.parse(String(stdout))));
          } catch {
            return resolve({ available: true, found: false, why: 'none' });
          }
        },
      );
    });
  }
  /** Runs gh with words of the person among its arguments: never through a shell. */
  async function gh(dir, args, timeout = 30000, maxBuffer = 8 * 1024 * 1024) {
    const file = await find();
    if (!file) throw new Error('GitHub’s command-line tool (gh) is not installed on this computer.');
    const childEnv = { ...(await env()), GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' };
    return new Promise((resolve, reject) => {
      run(file, args, { cwd: dir, env: childEnv, timeout, encoding: 'utf8', maxBuffer }, (err, stdout, stderr) => {
        if (!err) return resolve(String(stdout));
        const said = String(stderr || err.message || '').trim();
        if (/auth login|not logged in|authentication/i.test(said))
          return reject(new Error('gh is not signed in to GitHub on this computer (gh auth login).'));
        // (`said`: everything gh said, for a refusal it explains in several lines)
        return reject(Object.assign(new Error(said.split('\n').filter(Boolean).pop() || 'GitHub refused.'), { said }));
      });
    });
  }

  /**
   * Opens a pull request for a branch that was pushed.
   * @param {string} dir @param {{ branch: string, title: string, body?: string, draft?: boolean }} input
   * @returns {Promise<string|null>} its address
   */
  async function create(dir, { branch, title, body = '', draft = false }) {
    const subject = String(title || '').trim();
    if (!branch) throw new Error('This folder is not on a branch.');
    if (!subject) throw new Error('Give the pull request a title.');
    if (subject.length > 256) throw new Error('That title is too long.');
    const args = ['pr', 'create', '--head', branch, '--title', subject, '--body', String(body || '').slice(0, 60000)];
    let out;
    try {
      out = await gh(dir, draft ? [...args, '--draft'] : args, 60000);
    } catch (err) {
      if (/must first push|not found on remote|no commits between|head sha can.t be blank|head ref must be a branch/i.test(err.message)) {
        throw new Error('Push the branch first: GitHub does not have it yet, or it has nothing new on it.', { cause: err });
      }
      throw err;
    }
    return out.split(/\s+/).find((word) => /^https:\/\/github\.com\/.+\/pull\/\d+/.test(word)) || null;
  }

  /**
   * What reviewers wrote on a pull request: the threads on lines of the change, and the words of each review.
   * @param {string} dir @param {string|null} url the pull request's address
   * @returns {Promise<{ threads: any[], reviews: any[] }>} empty when it cannot be read
   */
  async function review(dir, url) {
    const at = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/.exec(String(url || ''));
    if (!at) return { threads: [], reviews: [] };
    try {
      const out = await gh(dir, [
        'api',
        'graphql',
        '-f',
        `query=${REVIEW_QUERY}`,
        '-f',
        `owner=${at[1]}`,
        '-f',
        `repo=${at[2]}`,
        '-F',
        `number=${at[3]}`,
      ]);
      return reviewOf(JSON.parse(out));
    } catch {
      return { threads: [], reviews: [] };
    }
  }
  return { of, create, review, gh };
}

const REVIEW_QUERY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 60) {
        nodes { isResolved isOutdated path line originalLine comments(first: 10) { nodes { databaseId author { login } body createdAt } } }
      }
      reviews(last: 20) { nodes { author { login } state body submittedAt } }
    }
  }
}`;

const words = (text, max) =>
  String(text || '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, max);

/**
 * GitHub's answer about a pull request's review, in the few facts the app shows.
 * @param {any} answer
 * @returns {{ threads: { path: string, line: number|null, resolved: boolean, outdated: boolean, comments: { by: string, text: string, at: string|null }[] }[],
 *   reviews: { by: string, state: string, text: string, at: string|null }[] }}
 */
function reviewOf(answer) {
  const pr = answer?.data?.repository?.pullRequest || {};
  const by = (node) => String(node?.author?.login || 'someone');
  const threads = [];
  for (const t of Array.isArray(pr.reviewThreads?.nodes) ? pr.reviewThreads.nodes : []) {
    const comments = (Array.isArray(t?.comments?.nodes) ? t.comments.nodes : [])
      .map((c) => ({ by: by(c), text: words(c?.body, 4000), at: typeof c?.createdAt === 'string' ? c.createdAt : null }))
      .filter((c) => c.text);
    if (!comments.length || typeof t.path !== 'string') continue;
    const line = Number.isInteger(t.line) ? t.line : Number.isInteger(t.originalLine) ? t.originalLine : null;
    const first = t.comments.nodes[0]?.databaseId; // the comment a reply is written to
    threads.push({
      path: t.path,
      line,
      resolved: Boolean(t.isResolved),
      outdated: Boolean(t.isOutdated),
      comments,
      ...(Number.isInteger(first) ? { comment: first } : {}),
    });
  }
  const reviews = (Array.isArray(pr.reviews?.nodes) ? pr.reviews.nodes : [])
    .map((r) => ({
      by: by(r),
      state: String(r?.state || ''),
      text: words(r?.body, 4000),
      at: typeof r?.submittedAt === 'string' ? r.submittedAt : null,
    }))
    .filter((r) => r.text);
  return { threads, reviews };
}

/** The threads of a review that still ask for something: not resolved, and about the change as it is now. */
const openThreads = (review) => (review?.threads || []).filter((t) => !t.resolved && !t.outdated);

/**
 * The message a coding tool gets about a pull request's review. Null when the review asks for nothing.
 * @param {{ number: number|null }} pr @param {{ threads: any[], reviews: any[] }} review
 * @param {string} [what] how its host names such a request and its number ("merge request !" on GitLab)
 */
function reviewMessage(pr, review, what = 'pull request #') {
  const open = openThreads(review);
  const asked = (review?.reviews || []).filter((r) => r.state === 'CHANGES_REQUESTED');
  if (!open.length && !asked.length) return null;
  const one = (text) => text.replace(/\s*\n\s*/g, ' ');
  const lines = [`The review of ${what}${pr.number} of this branch asks for changes:`];
  for (const r of asked) lines.push(`- ${r.by}: ${one(r.text)}`);
  for (const t of open) {
    const where = t.line ? `${t.path}, line ${t.line}` : t.path;
    lines.push(`- In ${where}: ${t.comments.map((c) => `${c.by}: ${one(c.text)}`).join(' / ')}`);
  }
  lines.push('Change the code to answer them. Commit your work on the current branch when it is done. Do not push.');
  return lines.join('\n');
}

/**
 * The message a coding tool gets about checks that failed on a pull request. Null when none did.
 * @param {any} pr @param {{ what?: string, how?: string }} [host] the words and the commands of another host (GitLab)
 */
function checksMessage(pr, { what = 'pull request #', how = null } = {}) {
  if (!pr?.failing?.length) return null;
  const names = pr.failing.join(', ');
  const read = how || `gh pr checks ${pr.number}, then gh run view --log-failed for the run`;
  return [
    `${pr.failing.length === 1 ? 'The check' : 'These checks'} ${names} failed on ${what}${pr.number} of this branch.`,
    `Read what ${pr.failing.length === 1 ? 'it says' : 'they say'} (${read}), find the cause and fix it.`,
    'Commit your work on the current branch when it is done. Do not push.',
  ].join(' ');
}

module.exports = { createPullRequests, summaryOf, reviewOf, openThreads, reviewMessage, checksMessage };
