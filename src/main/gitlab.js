'use strict';

/**
 * gitlab.js — for a folder whose repository is on GitLab, what issues.js and pull-request.js are for one on GitHub:
 * its open issues and merge requests (places to start a branch from), the merge request of a branch with what its
 * pipeline says, a merge request opened from the app, and what its review still asks for.
 *
 * All of it is read with the person's own GitLab command-line tool (`glab`, their sign-in: the app holds no GitLab
 * token), mostly through `glab api`, which answers GitLab's own REST shapes on gitlab.com and on a GitLab a company
 * runs itself. The answers are given in the same shapes as the GitHub ones, so the window draws both alike.
 * The way glab is asked (the REST paths through `glab api`, the host named in GITLAB_HOST, the hosts read from
 * `glab auth status`) follows Orca's GitLab support (stablyai/orca, MIT: NOTICE.md); the code is this app's own.
 */

const { execFile } = require('node:child_process');
const { reviewMessage, checksMessage } = require('./pull-request');

const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const HOST = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::\d{1,5})?$/;
const PATH = /^[\w.-]+(?:\/[\w.-]+){1,8}$/;
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/**
 * The host and the project a git remote names. @param {string} remoteUrl
 * @returns {{ host: string, path: string } | null}
 */
function projectOf(remoteUrl) {
  const url = String(remoteUrl || '').trim();
  let host = null;
  let rest = null;
  const web = /^https?:\/\/(?:[^@/\s]+@)?([^/\s]+)\/(.+)$/i.exec(url);
  const ssh = /^ssh:\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/(.+)$/i.exec(url);
  const scp = /^(?:[^@/\s]+@)?([^/:\s]+):(?!\/\/)(.+)$/.exec(url);
  if (web) [, host, rest] = web;
  else if (ssh) [, host, rest] = ssh;
  else if (scp) [, host, rest] = scp;
  if (!host || !rest) return null;
  const path = rest
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');
  const name = host.toLowerCase();
  if (!HOST.test(name) || !PATH.test(path) || path.split('/').includes('..')) return null;
  return { host: name, path };
}

/** The hosts `glab auth status` names: the lines that start at the margin and are a host. @param {string} output */
function hostsOf(output) {
  const out = [];
  // the colours a terminal would draw are taken out first
  for (const raw of String(output || '').split(/\r?\n/)) {
    const line = raw.replace(COLOURS, '');
    if (!line || line !== line.trimStart()) continue;
    const name = line.trim().replace(/:$/, '').toLowerCase();
    if (HOST.test(name) && name.includes('.') && !out.includes(name)) out.push(name);
  }
  return out.slice(0, 20);
}

/** Whether a host is GitLab as far as its name says: gitlab.com, or a "gitlab" label in it. */
const looksLikeGitLab = (host) => /(^|\.)gitlab\.[a-z0-9.-]+$/.test(String(host).replace(/:\d+$/, ''));

/** The page that opens a merge request for a branch, when the remote's own name says GitLab (null otherwise). */
function mergeRequestUrl(remoteUrl, branch) {
  const project = projectOf(remoteUrl);
  if (!project || !looksLikeGitLab(project.host) || !branch || !BRANCH.test(branch)) return null;
  return `https://${project.host}/${project.path}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}`;
}

const oneLine = (text) =>
  String(text || '')
    .replace(/[\s\p{C}]+/gu, ' ') // one line, and nothing a terminal would read as a command of its own
    .trim();
const words = (text, max) =>
  String(text || '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, max);
const web = (value) => (/^https:\/\//.test(String(value)) ? String(value) : null);

/** GitLab's list of issues, in the few facts the app shows (the shape of issues.js). @param {any} list */
function labIssuesOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((i) => Number.isInteger(i?.iid) && i.iid > 0 && typeof i.title === 'string')
    .slice(0, 50)
    .map((i) => ({
      number: i.iid,
      title: i.title.slice(0, 300),
      labels: (Array.isArray(i.labels) ? i.labels : [])
        .map((l) => String(typeof l === 'string' ? l : l?.name || ''))
        .filter(Boolean)
        .slice(0, 6),
      url: web(i.web_url),
    }));
}

/** GitLab's list of merge requests, in the shape the app lists pull requests in. @param {any} list */
function labMergesOf(list) {
  return (Array.isArray(list) ? list : [])
    .filter((m) => Number.isInteger(m?.iid) && m.iid > 0 && typeof m.title === 'string')
    .filter((m) => BRANCH.test(String(m.source_branch || '')) && !String(m.source_branch).includes('..'))
    .slice(0, 50)
    .map((m) => ({
      number: m.iid,
      title: m.title.slice(0, 300),
      branch: String(m.source_branch),
      base: BRANCH.test(String(m.target_branch || '')) ? String(m.target_branch) : null,
      // its branch lives in somebody's copy of the project: GitLab keeps a copy of it under its own name
      cross: Number.isInteger(m.source_project_id) && Number.isInteger(m.target_project_id) && m.source_project_id !== m.target_project_id,
      draft: Boolean(m.draft || m.work_in_progress),
      by: String(m.author?.username || ''),
      url: web(m.web_url),
      gitlab: true,
      head: `merge-requests/${m.iid}/head`,
      sha: /^[0-9a-f]{40}$/i.test(String(m.sha || '')) ? String(m.sha).toLowerCase() : null, // the commit at its head: a trigger sees an update by it
    }));
}

// what a pipeline says, in the three words the app counts checks by
const PASSED = new Set(['success', 'skipped', 'manual']);
const FAILED = new Set(['failed', 'canceled']);

/**
 * One merge request as GitLab answers it, in the shape of a pull request's summary (pull-request.js).
 * @param {any} mr @param {string[]} [failing] the names of the jobs of its pipeline that failed
 */
function labSummaryOf(mr, failing = []) {
  const checks = { passed: 0, failed: 0, running: 0, total: 0 };
  const said = String((mr?.head_pipeline ?? mr?.pipeline)?.status || '').toLowerCase();
  if (said) {
    checks.total = 1;
    if (FAILED.has(said)) checks.failed = 1;
    else if (PASSED.has(said)) checks.passed = 1;
    else checks.running = 1; // created, pending, preparing, running, scheduled, waiting for a runner
  }
  const state = String(mr?.state || '').toLowerCase();
  return {
    available: true,
    found: true,
    gitlab: true,
    number: Number(mr?.iid) || null,
    title: String(mr?.title || ''),
    state:
      state === 'merged'
        ? 'MERGED'
        : state === 'closed' || state === 'locked'
          ? 'CLOSED'
          : mr?.draft || mr?.work_in_progress
            ? 'DRAFT'
            : 'OPEN',
    url: web(mr?.web_url),
    review: mr?.detailed_merge_status === 'requested_changes' ? 'CHANGES_REQUESTED' : null,
    checks,
    failing: checks.failed ? (failing.length ? failing.slice(0, 5) : ['the pipeline']) : [],
  };
}

/**
 * The discussions of a merge request, in the shape of a pull request's review: the threads on lines of the change,
 * and what was asked about the merge request as a whole (a thread that can be resolved and is not).
 * @param {any} list
 */
function labReviewOf(list) {
  const threads = [];
  const reviews = [];
  for (const d of Array.isArray(list) ? list : []) {
    const notes = (Array.isArray(d?.notes) ? d.notes : []).filter((n) => n && !n.system);
    const first = notes[0];
    if (!first || !first.resolvable) continue; // a plain comment asks for nothing that can be answered by a change
    const comments = notes
      .map((n) => ({
        by: String(n.author?.username || 'someone'),
        text: words(n.body, 4000),
        at: typeof n.created_at === 'string' ? n.created_at : null,
      }))
      .filter((c) => c.text);
    if (!comments.length) continue;
    const resolved = notes.every((n) => !n.resolvable || n.resolved);
    const at = first.position && typeof first.position === 'object' ? first.position : null;
    const file = at && typeof (at.new_path || at.old_path) === 'string' ? at.new_path || at.old_path : null;
    if (file) {
      const line = Number.isInteger(at.new_line) ? at.new_line : Number.isInteger(at.old_line) ? at.old_line : null;
      threads.push({ path: file, line, resolved, outdated: false, comments });
    } else if (!resolved) {
      reviews.push({ by: comments[0].by, state: 'CHANGES_REQUESTED', text: comments.map((c) => c.text).join('\n'), at: comments[0].at });
    }
  }
  return { threads, reviews };
}

/** The first message a coding tool gets in the folder of an issue of GitLab. */
const labIssueMessage = (issue) =>
  `Work on issue #${issue.number} of this repository (${oneLine(issue.title)}). Read it first with: glab issue view ${issue.number}. Commit your work on the current branch when it is done. Do not push.`;

/** The first message a coding tool gets in the folder of a merge request: to read it, not to change it. */
const labMergeMessage = (mr) =>
  `Review merge request !${mr.number} of this repository (${oneLine(mr.title)}). Read it first with: glab mr view ${mr.number} and glab mr diff ${mr.number}. Say what you find. Change nothing unless you are asked to.`;

/** What a coding tool is told about a merge request's review, and about its failed pipeline. */
const labReviewMessage = (mr, review) => reviewMessage(mr, review, 'merge request !');
const labChecksMessage = (mr) => checksMessage(mr, { what: 'merge request !', how: 'glab ci view, then glab ci trace for the job' });

/**
 * @param {{ find: () => Promise<string|null>, env: () => Promise<NodeJS.ProcessEnv>, run?: typeof execFile, now?: () => number }} deps
 *   `find`: where `glab` is on this computer (null: not installed)
 */
function createGitLab({ find, env, run = execFile, now = () => Date.now() }) {
  let known = { at: 0, hosts: [] };

  /** Runs glab for one host, never through a shell. Rejects with `signedOut` when glab has no sign-in for it. */
  async function glab(dir, host, args, timeout = 30000) {
    const file = await find();
    if (!file) throw Object.assign(new Error('GitLab’s command-line tool (glab) is not installed on this computer.'), { missing: true });
    const childEnv = {
      ...(await env()),
      NO_COLOR: '1',
      NO_PROMPT: '1',
      GLAB_CHECK_UPDATE: 'false',
      ...(host ? { GITLAB_HOST: host } : {}),
    };
    return new Promise((resolve, reject) => {
      run(file, args, { cwd: dir, env: childEnv, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (!err) return resolve({ out: String(stdout), err: String(stderr || '') });
        const said = `${stderr || ''}\n${stdout || ''}\n${err.message || ''}`;
        const signedOut = /401|unauthorized|not logged in|auth login|no token|authentication/i.test(said);
        if (signedOut) known = { at: 0, hosts: [] }; // asked again next time: the person may sign in at any moment
        const last = String(stderr || stdout || err.message || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .pop();
        return reject(
          Object.assign(
            new Error(
              signedOut ? `glab is not signed in to ${host || 'GitLab'} on this computer (glab auth login).` : last || 'GitLab refused.',
            ),
            {
              signedOut,
              said,
            },
          ),
        );
      });
    });
  }
  const at = (project) => `projects/${encodeURIComponent(project.path)}`;
  const api = async (dir, project, path) => JSON.parse((await glab(dir, project.host, ['api', `${at(project)}/${path}`])).out);
  /** A list the window shows: empty, with why, when it cannot be read. */
  const listed = async (name, read) => {
    if (!(await find())) return { available: false, gitlab: true, [name]: [] };
    try {
      return { available: true, gitlab: true, [name]: await read() };
    } catch (err) {
      return { available: true, gitlab: true, why: err.signedOut ? 'signed-out' : 'none', [name]: [] };
    }
  };

  return {
    /** The hosts glab is signed in to (asked at most every five minutes, or now when `fresh`); [] without glab. */
    async hosts(fresh = false) {
      if (!fresh && now() - known.at < 300000 && known.at) return known.hosts;
      let said;
      try {
        const got = await glab(process.cwd(), null, ['auth', 'status'], 10000);
        said = `${got.out}\n${got.err}`;
      } catch (err) {
        said = err.missing ? '' : String(err.said || ''); // it answers on the error side, and fails when one host does
      }
      known = { at: now(), hosts: hostsOf(said) };
      return known.hosts;
    },
    /** The GitLab project a git remote names, or null when the remote is no GitLab the person's glab or its name knows. */
    async project(remoteUrl) {
      const project = projectOf(remoteUrl);
      if (!project || /(^|\.)github\.com$/.test(project.host)) return null;
      if (looksLikeGitLab(project.host)) return project;
      return (await this.hosts()).includes(project.host) ? project : null;
    },
    /** The open issues of the project. @returns {Promise<{ available: boolean, why?: string, issues: any[] }>} */
    issues: (dir, project) =>
      listed('issues', async () => labIssuesOf(await api(dir, project, 'issues?state=opened&per_page=30&order_by=updated_at&sort=desc'))),
    /** Its open merge requests. @returns {Promise<{ available: boolean, why?: string, pulls: any[] }>} */
    merges: (dir, project) =>
      listed('pulls', async () =>
        labMergesOf(await api(dir, project, 'merge_requests?state=opened&per_page=30&order_by=updated_at&sort=desc')),
      ),
    /** The merge request of a branch, with what its pipeline says. The shape of pull-request.js `of`. */
    async of(dir, project, branch) {
      if (!(await find())) return { available: false, found: false, gitlab: true };
      if (!branch || !BRANCH.test(branch)) return { available: true, found: false, why: 'none', gitlab: true };
      try {
        const list = await api(
          dir,
          project,
          `merge_requests?source_branch=${encodeURIComponent(branch)}&order_by=updated_at&sort=desc&per_page=5`,
        );
        const all = (Array.isArray(list) ? list : []).filter((m) => Number.isInteger(m?.iid));
        const one = all.find((m) => m.state === 'opened') || all[0];
        if (!one) return { available: true, found: false, why: 'none', gitlab: true };
        // the list does not say what the pipeline says: the merge request itself does
        const mr = await api(dir, project, `merge_requests/${one.iid}`).catch(() => one);
        const pipeline = mr?.head_pipeline ?? mr?.pipeline;
        let failing = [];
        if (FAILED.has(String(pipeline?.status || '').toLowerCase()) && Number.isInteger(pipeline?.id)) {
          // Encode the brackets of GitLab’s array parameter, including when a Windows CLI
          // interprets literal brackets in its arguments as a wildcard.
          const query = new URLSearchParams({ 'scope[]': 'failed', per_page: '20' });
          const jobs = await api(dir, project, `pipelines/${pipeline.id}/jobs?${query}`).catch(() => []);
          failing = (Array.isArray(jobs) ? jobs : []).map((j) => oneLine(j?.name).slice(0, 80)).filter(Boolean);
        }
        return labSummaryOf(mr, [...new Set(failing)]);
      } catch (err) {
        return { available: true, found: false, why: err.signedOut ? 'signed-out' : 'none', gitlab: true };
      }
    },
    /**
     * Opens a merge request for a branch that was pushed.
     * @param {string} dir @param {{ host: string }} project
     * @param {{ branch: string, title: string, body?: string, draft?: boolean }} input @returns {Promise<string|null>} its address
     */
    async create(dir, project, { branch, title, body = '', draft = false }) {
      const subject = String(title || '').trim();
      if (!branch) throw new Error('This folder is not on a branch.');
      if (!subject) throw new Error('Give the merge request a title.');
      if (subject.length > 256) throw new Error('That title is too long.');
      const args = [
        'mr',
        'create',
        '--source-branch',
        branch,
        '--title',
        subject,
        '--description',
        String(body || '').slice(0, 60000),
        '--yes',
      ];
      let got;
      try {
        got = await glab(dir, project.host, draft ? [...args, '--draft'] : args, 60000);
      } catch (err) {
        if (
          /could not find any commits|no commits|not found on remote|source branch .* does not exist|must push/i.test(
            `${err.message} ${err.said || ''}`,
          )
        ) {
          throw new Error('Push the branch first: GitLab does not have it yet, or it has nothing new on it.', { cause: err });
        }
        throw err;
      }
      return `${got.out}\n${got.err}`.split(/\s+/).find((word) => /^https:\/\/.+\/-\/merge_requests\/\d+/.test(word)) || null;
    },
    /** What reviewers wrote on a merge request. @returns {Promise<{ threads: any[], reviews: any[] }>} empty when it cannot be read */
    async review(dir, project, number) {
      if (!Number.isInteger(number) || number <= 0) return { threads: [], reviews: [] };
      try {
        return labReviewOf(await api(dir, project, `merge_requests/${number}/discussions?per_page=100`));
      } catch {
        return { threads: [], reviews: [] };
      }
    },
  };
}

module.exports = {
  createGitLab,
  projectOf,
  hostsOf,
  looksLikeGitLab,
  mergeRequestUrl,
  labIssuesOf,
  labMergesOf,
  labSummaryOf,
  labReviewOf,
  labIssueMessage,
  labMergeMessage,
  labReviewMessage,
  labChecksMessage,
};
