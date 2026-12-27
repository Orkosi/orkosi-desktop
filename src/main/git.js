'use strict';

/**
 * git.js — the person's own git, run by this app. Their credentials stay theirs: git asks whatever credential
 * helper the computer has, and when it has none the app says so in words instead of hanging on a prompt nobody sees.
 */

const { execFile } = require('node:child_process');
const path = require('node:path');

class GitError extends Error {
  /** @param {string} message @param {string} code @param {string} [detail] */
  constructor(message, code, detail) {
    super(message);
    this.name = 'GitError';
    this.code = code;
    this.detail = detail || '';
  }
}

const AUTH =
  /authentication failed|could not read username|permission to .* denied|permission denied|repository not found|terminal prompts disabled|403|invalid credentials/i;

/** Git's own last words turned into the reason a person can act on. */
function explain(stderr, args) {
  const text = String(stderr || '').trim();
  const last = text.split('\n').filter(Boolean).slice(-3).join(' ');
  if (AUTH.test(text)) {
    const pushing = args[0] === 'push';
    return new GitError(
      pushing
        ? 'GitHub refused the push. Building with your own tool must be switched on for this product (Orkosi, the Code page), and git on this computer must be signed in to the GitHub account you connected to Orkosi.'
        : 'GitHub did not let this computer read the repository. Sign git in to the GitHub account you connected to Orkosi (for example with "gh auth login"), then try again.',
      'GIT_AUTH',
      last,
    );
  }
  if (/could not resolve host|network is unreachable|timed out|connection refused/i.test(text)) {
    return new GitError('GitHub could not be reached. Check the connection and try again.', 'GIT_OFFLINE', last);
  }
  return new GitError(last || 'git failed.', 'GIT_FAILED', last);
}

/**
 * @param {{ env: () => Promise<NodeJS.ProcessEnv>, bin?: string }} opts
 */
function createGit({ env, bin = 'git' }) {
  /**
   * @param {string[]} args
   * @param {{ cwd?: string, timeout?: number, allowFail?: boolean, env?: Record<string, string> }} [opts]
   *   `env`: a few variables of this one run (a temporary index for a snapshot, an identity of the app's own)
   * @returns {Promise<string>} stdout
   */
  async function run(args, { cwd, timeout = 120000, allowFail = false, env: extra = {} } = {}) {
    const childEnv = { ...(await env()), GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'auto', LC_ALL: 'C', ...extra };
    // A background status refresh should never take the index lock while the person's tool commits.
    if (args[0] === 'status') childEnv.GIT_OPTIONAL_LOCKS = '0';
    return new Promise((resolve, reject) => {
      execFile(bin, args, { cwd, timeout, env: childEnv, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (!err) return resolve(String(stdout));
        if (allowFail) return resolve('');
        if (/** @type {any} */ (err).code === 'ENOENT') {
          return reject(new GitError('git is not installed on this computer.', 'GIT_MISSING'));
        }
        reject(explain(stderr || err.message, args));
      });
    });
  }

  return {
    run,
    version: async () => (await run(['--version'], { allowFail: true, timeout: 8000 })).trim() || null,
    /** True when a ref exists in the repository. */
    hasRef: async (cwd, ref) => Boolean((await run(['rev-parse', '--verify', '--quiet', ref], { cwd, allowFail: true })).trim()),
  };
}

/**
 * A path git printed (`rev-parse --show-toplevel`, `%(worktreepath)`), in the form of this system: git writes every
 * path with forward slashes, Windows included, and the app compares, shows and hands on paths in the system's own.
 * @param {string} printed
 * @returns {string}
 */
function systemPath(printed) {
  const text = String(printed || '').trim();
  return text ? path.normalize(text) : text;
}

module.exports = { createGit, GitError, explain, systemPath };
