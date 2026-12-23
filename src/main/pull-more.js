'use strict';

/**
 * pull-more.js — what else of a pull request on GitHub is done in the app, all with the person's own `gh`: the log
 * of a check that failed, a reply to a thread of its review, and the merge. A refusal is said in gh's own words.
 *
 * Which ways of merging a repository allows, and what stands in the way of a merge, are adapted from Orca
 * (https://github.com/stablyai/orca: src/shared/github/pull-requests/merge/pull-request-merge-methods.ts and
 * pull-request-merge-state.ts).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

const { readJobLog } = require('./check-log');

const PULL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/;
const METHODS = Object.freeze(['squash', 'merge', 'rebase']);
const LOOK =
  'number,title,state,url,isDraft,reviewDecision,statusCheckRollup,headRefName,headRefOid,baseRefName,mergeable,mergeStateStatus';

/** The repository and the number a pull request's address names. */
function placeOf(url) {
  const at = PULL.exec(String(url || ''));
  if (!at) throw new Error('This is done here for a pull request on GitHub only.');
  return { repo: `${at[1]}/${at[2]}`, number: Number(at[3]) };
}

/**
 * The ways of merging a repository allows, the person's usual one first.
 * @param {any} settings what `gh repo view --json` answered
 * @returns {string[]}
 */
function methodsOf(settings) {
  const allowed = {
    squash: settings?.squashMergeAllowed === true,
    merge: settings?.mergeCommitAllowed === true,
    rebase: settings?.rebaseMergeAllowed === true,
  };
  const usual = String(settings?.viewerDefaultMergeMethod || '').toLowerCase();
  return [...METHODS].sort((a, b) => Number(b === usual) - Number(a === usual)).filter((method) => allowed[method]);
}

/**
 * Why a pull request cannot be merged now, in words; null when nothing known stands in the way (GitHub still has
 * the last word).
 * @param {any} pr what `gh pr view --json` answered @param {{ failed: number, running: number }} checks
 */
function blockOf(pr, checks) {
  if (pr.state === 'MERGED') return 'It is merged already.';
  if (pr.state === 'CLOSED') return 'It is closed.';
  if (pr.isDraft) return 'It is still a draft.';
  if (checks.failed) return 'A check failed.';
  if (checks.running) return 'Its checks are still running.';
  if (pr.reviewDecision === 'REVIEW_REQUIRED') return 'It waits for a review.';
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'Its review asks for changes.';
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY') return 'It conflicts with the branch it goes into.';
  if (pr.mergeStateStatus === 'BEHIND') return 'Its branch is behind the one it goes into: bring it up to date first.';
  if (pr.mergeStateStatus === 'BLOCKED') return 'The rules of the repository do not allow it yet.';
  return null;
}

/**
 * @param {{ gh: (dir: string, args: string[], timeout?: number, maxBuffer?: number) => Promise<string>,
 *   summaryOf: (pr: any) => any }} deps `gh` and `summaryOf` of pull-request.js
 */
function createPullMore({ gh, summaryOf }) {
  // gh explains some refusals in several lines: here all of them are shown, not only the last
  const ask = async (...args) => {
    try {
      return await gh(...args);
    } catch (err) {
      const said = String(err?.said || '').trim();
      throw said ? new Error(said.slice(0, 1200), { cause: err }) : err;
    }
  };

  /** The log of the job of a failed check. @param {string} dir @param {string} url @param {string} job its number */
  async function log(dir, url, job) {
    const { repo } = placeOf(url);
    if (!/^\d+$/.test(String(job))) throw new Error('That check has no log here.');
    let raw;
    try {
      raw = await ask(dir, ['run', 'view', '--job', String(job), '--log-failed', '--repo', repo], 90000, 64 * 1024 * 1024);
    } catch (err) {
      if (/maxBuffer/.test(err.message)) throw new Error('That log is too long to read here. Open it on GitHub.', { cause: err });
      throw err;
    }
    const read = readJobLog(raw);
    if (!read.text.trim()) throw new Error('GitHub gave no log for that check.');
    return read;
  }

  /** A reply to a thread of the review. @param {string} dir @param {string} url @param {number} comment its first comment @param {string} text */
  async function reply(dir, url, comment, text) {
    const { repo, number } = placeOf(url);
    const words = String(text || '').trim();
    if (!words) throw new Error('Write the reply first.');
    if (words.length > 60000) throw new Error('That reply is too long.');
    if (!Number.isInteger(comment)) throw new Error('That thread cannot be answered from here.');
    await ask(dir, ['api', '-X', 'POST', `repos/${repo}/pulls/${number}/comments/${comment}/replies`, '--raw-field', `body=${words}`]);
  }

  /** What the person is asked before a merge: the branches, the ways it can be done, what stands in the way. */
  async function look(dir, url) {
    const { repo } = placeOf(url);
    const [pull, settings] = await Promise.all([
      ask(dir, ['pr', 'view', url, '--json', LOOK]),
      ask(dir, ['repo', 'view', repo, '--json', 'squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,viewerDefaultMergeMethod']),
    ]);
    const pr = JSON.parse(pull);
    const { checks } = summaryOf(pr);
    return {
      number: pr.number,
      title: String(pr.title || ''),
      branch: String(pr.headRefName || ''),
      into: String(pr.baseRefName || ''),
      sha: String(pr.headRefOid || ''),
      checks,
      methods: methodsOf(JSON.parse(settings)),
      blocked: blockOf(pr, checks),
    };
  }

  /**
   * Merges it, at the commit the person was shown and in a way the repository allows.
   * @param {string} dir @param {string} url @param {{ method: string, sha: string }} chosen
   */
  async function merge(dir, url, { method, sha }) {
    const now = await look(dir, url);
    if (now.blocked) throw new Error(now.blocked);
    if (!now.methods.includes(method)) throw new Error('The repository does not allow merging that way.');
    if (!sha || now.sha !== sha) throw new Error('The branch has newer commits on GitHub since you looked. Look again before you merge.');
    await ask(dir, ['pr', 'merge', url, `--${method}`, '--match-head-commit', sha], 60000);
  }

  return { log, reply, look, merge };
}

module.exports = { createPullMore, methodsOf, blockOf, placeOf };
