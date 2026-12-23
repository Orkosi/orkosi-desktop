'use strict';

/**
 * source-control-ipc.js — what the window may ask about drafted words (draft-text.js) and about the rest of a pull
 * request on GitHub (pull-more.js). The window names a folder, a check or a thread; which pull request that is, and
 * whether the check or the thread is on it, is looked up here.
 */

const { createDrafts } = require('./draft-text');
const { createPullMore } = require('./pull-more');
const { summaryOf } = require('./pull-request');
const { logMessage } = require('./check-log');

/**
 * @param {{ handle: Function, workspaces: any, git: any, env: () => Promise<NodeJS.ProcessEnv>,
 *   find: (bin: string) => Promise<string|null>, gh: Function, pullOf: (id: string) => Promise<any>,
 *   shown: (pr: any) => any }} deps `gh` of pull-request.js; `pullOf` and `shown` of ipc.js
 */
function registerSourceControlIpc({ handle, workspaces, git, env, find, gh, pullOf, shown }) {
  const drafts = createDrafts({ workspaces, git, env, find });
  const more = createPullMore({ gh, summaryOf });
  const logs = new Map(); // workspace → the log it was shown last: { job, name, number, text }

  /** The open pull request of a folder's branch, on GitHub. */
  const openPull = async (id) => {
    const pr = await pullOf(id);
    if (!pr.github) throw new Error('This is done here for a repository of GitHub only.');
    if (!pr.found)
      throw new Error(
        pr.why === 'signed-out' ? 'gh is not signed in to GitHub on this computer (gh auth login).' : 'This branch has no pull request.',
      );
    if (!pr.url) throw new Error('GitHub did not say where this pull request is.');
    return { pr, dir: workspaces.byId(id).dir };
  };

  handle('draft:commit', (input) =>
    drafts.commit({
      id: String(input?.id),
      agent: String(input?.agent),
      files: Array.isArray(input?.files) ? input.files.map(String) : null,
    }),
  );
  handle('draft:pull', (input) =>
    drafts.pull({
      id: String(input?.id),
      agent: String(input?.agent),
      title: String(input?.title || '').slice(0, 256),
      body: String(input?.body || '').slice(0, 20000),
      draft: Boolean(input?.draft),
      gitlab: Boolean(input?.gitlab),
    }),
  );
  handle('draft:cancel', (id) => drafts.cancel(String(id)));

  handle('pull:log', async (input) => {
    const { pr, dir } = await openPull(input?.id);
    const check = (pr.failed || []).find((c) => c.job && c.job === String(input?.job));
    if (!check) throw new Error('That check no longer fails.');
    const read = await more.log(dir, pr.url, check.job);
    logs.set(input.id, { job: check.job, name: check.name, number: pr.number, text: read.text });
    return { ...read, name: check.name };
  });
  handle('pull:reply', async (input) => {
    const { pr, dir } = await openPull(input?.id);
    const thread = (pr.threads || []).find((t) => t.comment && t.comment === input?.comment);
    if (!thread) throw new Error('That thread is no longer open.');
    await more.reply(dir, pr.url, thread.comment, input.text);
    return true;
  });
  handle('pull:merge-look', async (id) => {
    const { pr, dir } = await openPull(id);
    const now = await more.look(dir, pr.url);
    const here = (await git.run(['rev-parse', 'HEAD'], { cwd: dir, allowFail: true })).trim();
    return { ...now, behind: Boolean(here && now.sha && here !== now.sha) };
  });
  handle('pull:merge', async (input) => {
    const { pr, dir } = await openPull(input?.id);
    await more.merge(dir, pr.url, { method: String(input?.method), sha: String(input?.sha || '') });
    return shown(await pullOf(input.id));
  });

  return {
    /** The message with the log the person was shown, for the coding tool. Null when it was not read here. */
    logMessageOf(id, job) {
      const log = logs.get(id);
      return log && log.job === String(job) ? logMessage(log, log.name, log.text) : null;
    },
    stop: drafts.stopAll,
  };
}

module.exports = { registerSourceControlIpc };
