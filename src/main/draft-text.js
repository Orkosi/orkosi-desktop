'use strict';

/**
 * draft-text.js — a commit message or a pull request drafted by the person's own coding tool, run once and without a
 * conversation: the change goes in on its standard input, the words come out, the program ends. It is the person's
 * program with its own sign-in: this app passes no key and reads none. The tool is started without its tools, hooks
 * and servers (agents.js, `draft`), because the change it reads is data and nothing in it should be acted on.
 *
 * What is asked is in draft-prompt.js. How the program is run (one at a time for a folder, a time limit, a limit of
 * what it may print, the whole group of its processes ended) follows Orca's src/main/text-generation/execution.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn: nodeSpawn } = require('node:child_process');
const { stripVTControlCharacters } = require('node:util');
const { agentById } = require('./agents');
const { envOf, notSignedIn } = require('./direct-chat');
const { DIFF_BUDGET, buildCommitMessagePrompt, buildPullRequestPrompt, commitMessageOf, pullRequestOf } = require('./draft-prompt');

const TIME_LIMIT = 90_000;
const MOST_OUTPUT = 4 * 1024 * 1024;
const MOST_NEW_FILE = 256 * 1024; // more of a new file than this is never read for a message
const DIFF = ['diff', '--patch', '--minimal', '--no-color', '--no-ext-diff', '--no-textconv'];
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'; // what a repository without a commit is compared with

/** The tool's own last words, short, with nothing that looks like a key in them. */
function wordsOf(stdout, stderr) {
  const said = stripVTControlCharacters(stderr.trim() ? stderr : stdout)
    .replace(/\b(?:sk|pk|rk)-[\w-]{12,}|\bgh[a-z]_\w{16,}|\bgithub_pat_\w{16,}|\bBearer\s+\S+/gi, '[hidden]')
    .replace(/(\w+:\/\/)[^\s/@]+@/g, '$1')
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const text = said.slice(-2).join(' ');
  return text.length > 240 ? `${text.slice(0, 240).trimEnd()}…` : text;
}

/** Why a run gave nothing, in words the person can act on. */
function whyNot(agent, { code, stdout, stderr }) {
  const all = `${stderr}\n${stdout}`;
  if (notSignedIn(all) || /401 unauthorized|not signed in|codex login/i.test(all))
    return `${agent.name} is not signed in on this computer. Open a terminal, run “${agent.bin}” and sign in; then try again.`;
  if (/unknown option|unexpected argument|unrecognized (?:option|argument)|argument '[^']*' is invalid/i.test(stderr))
    return `The ${agent.name} of this computer is too old to draft this. Update it, then try again.`;
  const words = wordsOf(stdout, stderr);
  if (code === 0) return `${agent.name} wrote nothing.${words ? ` It said: ${words}` : ''}`;
  return words ? `${agent.name} could not draft it: ${words}` : `${agent.name} stopped without an answer.`;
}

/** A new file as a change: the part of it that is read, never through a link. */
function newFilePatch(dir, name) {
  const head = `diff --git a/${name} b/${name}\nnew file\n--- /dev/null\n+++ b/${name}\n`;
  let fd;
  try {
    const file = path.join(dir, name);
    if (!fs.lstatSync(file).isFile()) return `${head}(not a regular file)\n`;
    fd = fs.openSync(file, 'r');
    const buffer = Buffer.alloc(MOST_NEW_FILE);
    const bytes = buffer.subarray(0, fs.readSync(fd, buffer, 0, MOST_NEW_FILE, 0));
    if (bytes.includes(0)) return `${head}(a binary file)\n`;
    const text = bytes.toString('utf8').replace(/\n$/, '');
    return `${head}${text ? text.replace(/^/gm, '+') : ''}\n`;
  } catch {
    return `${head}(could not be read)\n`;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * @param {{ workspaces: any, git: { run: Function, hasRef: Function }, env: () => Promise<NodeJS.ProcessEnv>,
 *   find: (bin: string) => Promise<string|null>, spawn?: typeof nodeSpawn, timeLimit?: number }} deps
 */
function createDrafts({ workspaces, git, env, find, spawn = nodeSpawn, timeLimit = TIME_LIMIT }) {
  const running = new Map(); // workspace → the draft being written: { stop(reason) }
  const isWindows = process.platform === 'win32';

  /** Ends the program and what it started. */
  function end(child) {
    if (!child.pid) return;
    try {
      if (isWindows)
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
      else process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL'); // it was no group of its own, or it has just ended
    }
  }

  /** One run of the program: what it printed, and how it ended. */
  function once(job, agent, file, args, input, cwd, childEnv) {
    return new Promise((resolve, reject) => {
      if (job.stopped) return reject(job.stopped);
      let child;
      try {
        child = spawn(file, args, { cwd, env: childEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: !isWindows });
      } catch (err) {
        return reject(new Error(`${agent.name} could not be started.`, { cause: err }));
      }
      const out = { stdout: [], stderr: [] };
      let size = 0;
      const fail = (err) => {
        job.end = null;
        end(child);
        reject(err);
      };
      job.end = fail;
      for (const name of ['stdout', 'stderr']) {
        child[name].on('data', (chunk) => {
          size += chunk.length;
          if (size > MOST_OUTPUT) fail(new Error(`${agent.name} printed too much. Try again.`));
          else out[name].push(chunk);
        });
      }
      child.on('error', () => fail(new Error(`${agent.name} could not be started.`)));
      child.on('close', (code) => {
        job.end = null;
        resolve({ code, stdout: Buffer.concat(out.stdout).toString('utf8'), stderr: Buffer.concat(out.stderr).toString('utf8') });
      });
      child.stdin.on('error', () => {}); // it ended before it read everything: how it ended says why
      child.stdin.end(input);
      return undefined;
    });
  }

  /** Runs the tool on a prompt and answers what it wrote. One draft at a time for a folder. */
  async function write(id, dir, agentId, makePrompt) {
    const agent = agentById(agentId);
    if (!agent?.draft) throw new Error('That coding tool cannot draft this.');
    cancel(id);
    const job = { stopped: null, end: null };
    job.stop = (err) => {
      job.stopped = err;
      job.end?.(err);
    };
    running.set(id, job);
    const timer = setTimeout(
      () =>
        job.stop(
          new Error(`${agent.name} took too long (more than ${Math.round(timeLimit / 1000)} seconds). Try again, or write it yourself.`),
        ),
      timeLimit,
    );
    try {
      const file = await find(agent.bin);
      if (!file) throw new Error(`${agent.name} is not installed on this computer.`);
      const childEnv = envOf(await env());
      delete childEnv.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS; // for a conversation (direct-chat.js), not for one answer
      const prompt = await makePrompt();
      const run = (args, input = '') => once(job, agent, file, args, input, dir, childEnv);
      const servers = agent.draft.serversOff ? await agent.draft.serversOff(run) : [];
      let ended = await run([...agent.draft.args(), ...servers], prompt);
      // a company's own list of servers does not go with the option that leaves servers out
      if (ended.code !== 0 && agent.draft.managed?.test(`${ended.stdout}\n${ended.stderr}`))
        ended = await run(agent.draft.args({ managed: true }), prompt);
      if (job.stopped) throw job.stopped;
      if (ended.code !== 0 || !ended.stdout.trim()) throw new Error(whyNot(agent, ended));
      return ended.stdout;
    } catch (err) {
      throw job.stopped || err;
    } finally {
      clearTimeout(timer);
      if (running.get(id) === job) running.delete(id);
    }
  }

  function cancel(id) {
    const job = running.get(id);
    if (!job) return false;
    running.delete(id);
    job.stop(Object.assign(new Error('Stopped.'), { code: 'CANCELLED' }));
    return true;
  }

  const folder = (id) => {
    const ws = workspaces.byId(id);
    if (!ws || ws.remote || !fs.existsSync(ws.dir)) throw new Error('This folder is not on this computer.');
    return ws;
  };

  /** The files of a commit to be, and what changed in them. @param {string} id @param {string[]|null} files the ticked ones */
  async function changesOf(id, files) {
    const ws = folder(id);
    const now = await workspaces.status(id);
    const changed = now.files.filter((f) => !f.committed);
    const chosen = files ? changed.filter((f) => files.includes(f.path)) : changed;
    if (!chosen.length) throw new Error('Choose at least one file first.');
    const fresh = chosen.filter((f) => f.status === '??');
    const known = chosen.filter((f) => f.status !== '??');
    let patch = '';
    if (known.length) {
      const base = (await git.hasRef(ws.dir, 'HEAD')) ? 'HEAD' : EMPTY_TREE;
      const names = known.length === changed.length ? [] : ['--', ...known.flatMap((f) => (f.from ? [f.from, f.path] : [f.path]))];
      patch = await git.run(['--literal-pathspecs', '-c', 'core.quotePath=false', ...DIFF, base, ...names], {
        cwd: ws.dir,
        allowFail: true,
      });
    }
    // a new file is in no commit and in no index: its change is its text (enough of them to fill what a tool reads)
    for (const f of fresh) {
      if (patch.length > DIFF_BUDGET * 4) break;
      patch += newFilePatch(ws.dir, f.path);
    }
    const summary = chosen.map((f) => `${f.status === '??' ? 'A' : f.status}\t${f.from ? `${f.from} -> ` : ''}${f.path}`).join('\n');
    return { branch: now.branch || null, summary, patch };
  }

  /** What the commits of the branch change, for a pull request. */
  async function branchOf(id) {
    const ws = folder(id);
    const read = (args) => git.run(['-c', 'core.quotePath=false', ...args], { cwd: ws.dir, allowFail: true });
    const base = await workspaces.baseOf(id);
    const from = base ? (await read(['merge-base', base, 'HEAD'])).trim() : '';
    if (!from) throw new Error('This branch has nothing to describe yet.');
    const range = `${from}..HEAD`;
    const [branch, commits, files, patch] = await Promise.all([
      read(['branch', '--show-current']),
      read(['log', '--no-show-signature', '--no-color', '--pretty=format:- %s', '--max-count=50', range]),
      read(['diff', '--name-status', range]),
      read([...DIFF, range]),
    ]);
    if (!commits.trim() && !patch.trim()) throw new Error('This branch has nothing to describe yet.');
    return { branch: branch.trim() || null, commits: commits.trim(), files: files.trim(), patch };
  }

  return {
    /** @param {{ id: string, agent: string, files?: string[]|null }} input @returns {Promise<{ message: string }>} */
    async commit({ id, agent, files = null }) {
      const { dir } = folder(id);
      const said = await write(id, dir, agent, async () => buildCommitMessagePrompt(await changesOf(id, files)));
      const message = commitMessageOf(said).slice(0, 5000);
      if (!message) throw new Error(`${agentById(agent).name} wrote nothing.`);
      return { message };
    },
    /** @param {{ id: string, agent: string, title?: string, body?: string, draft?: boolean, gitlab?: boolean }} input */
    async pull({ id, agent, title = '', body = '', draft = false, gitlab = false }) {
      const ws = folder(id);
      const said = await write(id, ws.dir, agent, async () =>
        buildPullRequestPrompt({ ...(await branchOf(id)), title, body, draft, gitlab, issue: ws.issue || null }),
      );
      try {
        const made = pullRequestOf(said, { title, body, draft });
        return { title: made.title.slice(0, 256), body: made.body.slice(0, 20000), draft: made.draft };
      } catch (err) {
        throw new Error(`${agentById(agent).name} did not answer in the form that was asked. Try again.`, { cause: err });
      }
    },
    cancel,
    stopAll: () => [...running.keys()].forEach(cancel),
  };
}

module.exports = { createDrafts, whyNot, newFilePatch, TIME_LIMIT };
