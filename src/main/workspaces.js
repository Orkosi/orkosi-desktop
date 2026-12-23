'use strict';

/**
 * workspaces.js — a task built on this computer, from the moment the person takes it to the moment they hand it
 * back. It follows Orkosi's own path for a task its owner builds and adds nothing to it:
 *
 *   take        POST /tasks/:id/take      the task waits for its owner; the answer names the repository, the branch
 *                                         to start from and the one branch the person may push
 *   folder      one clone per product (`<root>/<repo>/repo`) and one git worktree per task (`<root>/<repo>/task-<id>`)
 *               on that branch, so several tasks of a product are built side by side
 *   brief       `.orkosi/TASK.md` in the folder: what the coding tool reads first (never committed)
 *   hand back   commit what is left, push the branch, POST /tasks/:id/hand-back: Orkosi's checks and review go on
 *
 * A workspace is a plain record kept in the settings; everything else is read from git and from Orkosi each time.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BRIEF_FILE } = require('./agents');
const { pullRequestUrl } = require('./config');
const { mergeRequestUrl } = require('./gitlab');
const { projectOf, setupScriptOf, issueCommandOf, copyIncluded } = require('./setup');
const { messageOf, pullMessageOf } = require('./issues');
const { linearBriefOf, linearMessageOf, ISSUE_FILE } = require('./linear');

const defaultRoot = (home = os.homedir()) => path.join(home, 'orkosi-workspaces');

/** A folder name out of a repository name: nothing that could leave the root. */
const safeName = (value) =>
  String(value || '')
    .split('/')
    .pop()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80) || 'product';

const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const lines = (items) =>
  list(items)
    .map((item) => (typeof item === 'string' ? item : item?.text || item?.title || item?.label || JSON.stringify(item)))
    .filter(Boolean)
    .map((text) => `- ${String(text).trim()}`)
    .join('\n');

/**
 * The brief the coding tool reads: Orkosi's own words of the take answer, in one file.
 * @param {any} taken the answer of POST /tasks/:id/take
 */
function briefOf(taken) {
  const task = taken.task || {};
  const b = taken.branches || {};
  const part = (title, body) => (body && String(body).trim() ? `## ${title}\n\n${String(body).trim()}\n` : '');
  const checks = taken.checks && typeof taken.checks === 'object' ? taken.checks : null;
  const never = list(b.never_push_to).join(', ');
  return [
    `# Task ${task.id ?? taken.task_id}: ${task.title || 'Untitled task'}`,
    '',
    "You are building this task of an Orkosi product on its owner's computer. This folder is the product's repository, on the branch the work goes back on.",
    '',
    part('What to build', task.description),
    part('Done when', typeof task.acceptance === 'string' ? task.acceptance : lines(task.acceptance)),
    part('Checklist', lines(task.checklist)),
    part('Sent back because', typeof task.sent_back_because === 'string' ? task.sent_back_because : lines(task.sent_back_because)),
    part(
      'Branches',
      [
        `- You are on \`${b.push_to}\`, started from \`${b.start_from}\`. Commit here.`,
        never ? `- Never push to: ${never}.` : '',
        '- Do not push at all: the person hands the branch back from the Orkosi app when the work is ready.',
      ]
        .filter(Boolean)
        .join('\n'),
    ),
    part('Rules of this repository', lines(taken.rules)),
    part(
      'Checks Orkosi runs after the hand back',
      checks
        ? `${checks.words || 'Run these before you say the work is done:'}\n\n${lines(checks.commands || checks.run || checks.list)}`
        : '',
    ),
    part(
      'When you are done',
      'Commit everything on this branch with a message that says what changed, then tell the person in one short paragraph what you built and how you checked it.',
    ),
  ]
    .filter((s) => s !== '')
    .join('\n');
}

/**
 * @param {{
 *   api: ReturnType<typeof import('./api').createApi>,
 *   git: ReturnType<typeof import('./git').createGit>,
 *   store: { get(key: string): any, set(patch: object): any },
 *   envId: () => string,
 * }} deps
 */
function createWorkspaces({ api, git, store, envId }) {
  const root = () => store.get('workspaceRoot') || defaultRoot();
  const all = () => /** @type {any[]} */ (store.get('workspaces') || []);
  /** The tasks of the Orkosi in use, and the folders of this computer (which belong to no stage). */
  const mine = () => all().filter((w) => w.kind === 'folder' || w.env === envId());
  /**
   * What a workspace's changes are measured against: the branch a task starts from, where a branch folder started,
   * and for a folder of the person's own the branch it follows on its remote (so "commits" are the ones not sent yet).
   */
  const baseOf = async (ws) => {
    if (ws.kind !== 'folder') return `origin/${ws.startFrom}`;
    if (ws.baseRef) return ws.baseRef;
    if (!ws.repoDir) return null;
    return (
      (await git.run(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], { cwd: ws.dir, allowFail: true })).trim() || null
    );
  };
  const byId = (id) => all().find((w) => w.id === id) || null;
  const save = (ws) => {
    store.set({ workspaces: [...all().filter((w) => w.id !== ws.id), ws] });
    return ws;
  };
  const must = (id) => {
    const ws = byId(id);
    if (!ws) throw new Error('This workspace is no longer on this computer.');
    return ws;
  };
  /** One whose folder is on this computer: git is never run here for a folder that is on another (remote.js). */
  const here = (id) => {
    const ws = must(id);
    if (ws.remote) throw new Error(`This folder is on ${ws.remote.host}: work on it in a terminal there.`);
    return ws;
  };

  /** The clone of a product, made once and brought up to date on every open. */
  async function ensureClone(repoDir, cloneUrl) {
    if (fs.existsSync(path.join(repoDir, '.git'))) {
      await git.run(['fetch', 'origin', '--prune'], { cwd: repoDir, timeout: 300000 });
      return;
    }
    fs.mkdirSync(path.dirname(repoDir), { recursive: true });
    await git.run(['clone', cloneUrl, repoDir], { timeout: 900000 });
  }

  function writeBrief(ws, taken) {
    writeNote(ws.repoDir, path.join(ws.dir, BRIEF_FILE), briefOf(taken));
  }

  /**
   * The exclude file of a repository. In a folder that is itself a branch folder of another, or a repository kept
   * inside another, ".git" is a file that says where the real one is; the exclude file is with the real one.
   */
  function excludeOf(repoDir) {
    const dotGit = path.join(repoDir, '.git');
    try {
      if (fs.statSync(dotGit).isFile()) {
        const said = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'));
        if (said) {
          const gitDir = path.resolve(repoDir, said[1].trim());
          let shared = gitDir;
          try {
            shared = path.resolve(gitDir, fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim());
          } catch {
            // no "commondir": a repository kept inside another has its own exclude file
          }
          return path.join(shared, 'info', 'exclude');
        }
      }
    } catch {
      // no ".git" at all: the plain place is as good as any
    }
    return path.join(dotGit, 'info', 'exclude');
  }

  /** A file the app writes for the coding tool into a folder of a repository, kept out of every commit. */
  function writeNote(repoDir, file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    // through the repository's own exclude file (shared by its worktrees), never .gitignore
    const exclude = excludeOf(repoDir);
    const have = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
    if (!/^\.orkosi\/$/m.test(have)) {
      fs.mkdirSync(path.dirname(exclude), { recursive: true });
      fs.appendFileSync(exclude, `${have.endsWith('\n') || !have ? '' : '\n'}.orkosi/\n`);
    }
  }

  /**
   * Takes a task and makes its folder. Taking it again (a task sent back by the review) reuses the folder.
   * @param {{ taskId: number|string, agent: string, toolName?: string, productSlug?: string, onStep?: (words: string) => void }} a
   */
  async function open({ taskId, agent, toolName, productSlug, onStep = () => {} }) {
    onStep('Taking the task');
    const taken = await api.take(taskId, toolName);
    const repo = taken.repository || {};
    const b = taken.branches || {};
    if (!repo.clone_url || !b.push_to || !b.start_from) {
      throw new Error('Orkosi did not say which repository and branch this task is built on.');
    }
    const name = safeName(repo.full_name || productSlug);
    const id = `${envId()}:${taken.task_id ?? taskId}`;
    const ws = {
      ...(byId(id) || {}),
      id,
      kind: 'task',
      env: envId(),
      taskId: Number(taken.task_id ?? taskId),
      title: taken.task?.title || `Task ${taskId}`,
      product: productSlug || name,
      repository: repo.full_name || name,
      cloneUrl: repo.clone_url,
      repoDir: path.join(root(), envId(), name, 'repo'),
      dir: path.join(root(), envId(), name, `task-${Number(taken.task_id ?? taskId)}`),
      branch: b.push_to,
      startFrom: b.start_from,
      agent,
      state: 'building',
      openedAt: byId(id)?.openedAt || new Date().toISOString(),
      handedBackAt: null,
      orkosiStatus: null, // what Orkosi said about the task after a hand back (task-watch.js)
    };

    onStep(fs.existsSync(path.join(ws.repoDir, '.git')) ? 'Getting the latest code' : 'Downloading the code');
    await ensureClone(ws.repoDir, ws.cloneUrl);

    if (!fs.existsSync(path.join(ws.dir, '.git'))) {
      onStep('Making the task folder');
      await git.run(['worktree', 'prune'], { cwd: ws.repoDir, allowFail: true });
      const pushed = await git.hasRef(ws.repoDir, `refs/remotes/origin/${ws.branch}`);
      const from = pushed ? `origin/${ws.branch}` : `origin/${ws.startFrom}`;
      await git.run(['worktree', 'add', '-B', ws.branch, ws.dir, from], { cwd: ws.repoDir, timeout: 300000 });
    }
    writeBrief(ws, taken);
    return { workspace: save(ws), again: Boolean(taken.again) };
  }

  /**
   * The files of a folder that are in no commit yet. Read with NUL between the entries, so a name with a space, an
   * accent or an arrow in it is the name itself; a renamed file also says what it was called (`from`).
   */
  async function uncommittedOf(dir) {
    const raw = await git.run(['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: dir, allowFail: true });
    const parts = raw.split('\0');
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      const entry = parts[i];
      if (entry.length < 4) continue;
      const st = entry.slice(0, 2);
      const from = st[0] === 'R' || st[0] === 'C' ? parts[(i += 1)] || null : null;
      out.push({ status: st.trim() || '?', path: entry.slice(3), ...(from ? { from } : {}), committed: false });
    }
    return out;
  }

  /** What changed in a workspace: files not committed yet, and commits the base does not have. */
  async function status(id) {
    const ws = must(id);
    // a folder on another computer has only a stand-in here: what changed is asked of that computer (remote.js)
    if (ws.remote) return { remote: true, files: [], ahead: 0, commits: [] };
    if (!fs.existsSync(ws.dir)) return { missing: true, files: [], ahead: 0, commits: [] };
    const base = await baseOf(ws);
    const uncommitted = await uncommittedOf(ws.dir);
    const named = base ? await git.run(['diff', '--name-status', `${base}...HEAD`], { cwd: ws.dir, allowFail: true }) : '';
    const committed = named
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [st, ...rest] = line.split('\t');
        return { status: st[0], path: rest[rest.length - 1], committed: true };
      });
    const log = base ? await git.run(['log', '--format=%h%x09%s', `${base}..HEAD`, '-n', '50'], { cwd: ws.dir, allowFail: true }) : '';
    const branch = (await git.run(['branch', '--show-current'], { cwd: ws.dir, allowFail: true })).trim();
    const commits = log
      .split('\n')
      .filter(Boolean)
      .map((line) => ({ hash: line.split('\t')[0], subject: line.split('\t').slice(1).join('\t') }));
    const seen = new Set(uncommitted.map((f) => f.path));
    return {
      missing: false,
      files: [...uncommitted, ...committed.filter((f) => !seen.has(f.path))],
      uncommitted: uncommitted.length,
      ahead: commits.length,
      commits,
      branch,
      setup: Boolean(setupScriptOf(ws.dir)),
    };
  }

  async function identityArgs(cwd) {
    const email = (await git.run(['config', 'user.email'], { cwd, allowFail: true })).trim();
    if (email) return [];
    const user = os.userInfo().username || 'owner';
    return ['-c', `user.name=${user}`, '-c', `user.email=${user}@users.noreply.orkosi.com`];
  }

  /**
   * Commits what is left, pushes the branch and hands the task back to Orkosi's checks and review.
   * @param {{ id: string, notes?: string, message?: string, onStep?: (words: string) => void }} a
   */
  async function handBack({ id, notes, message, onStep = () => {} }) {
    const ws = here(id);
    if (ws.kind === 'folder') throw new Error('Only a task of an Orkosi product is handed back.');
    const now = await status(id);
    if (now.missing) throw new Error('The folder of this task is gone from this computer.');
    if (now.uncommitted > 0) {
      onStep('Saving the changes');
      await git.run(['add', '-A'], { cwd: ws.dir });
      const subject = String(message || '').trim() || `task ${ws.taskId}: ${ws.title}`.slice(0, 200);
      await git.run([...(await identityArgs(ws.dir)), 'commit', '-m', subject], { cwd: ws.dir });
    }
    const after = await status(id);
    if (after.ahead === 0) throw new Error('There is nothing to hand back yet: this folder holds no change.');
    onStep('Sending the branch');
    await git.run(['push', '-u', 'origin', `HEAD:refs/heads/${ws.branch}`], { cwd: ws.dir, timeout: 300000 });
    onStep('Handing the task back');
    const answer = await api.handBack(
      ws.taskId,
      String(notes || '')
        .trim()
        .slice(0, 4000) || undefined,
    );
    save({ ...ws, state: 'handed_back', handedBackAt: new Date().toISOString(), commit: answer?.commit || null });
    return answer;
  }

  /** Lets Orkosi build the task instead. The folder stays until the person removes it. */
  async function giveBack(id) {
    const ws = must(id);
    const answer = await api.giveBack(ws.taskId);
    save({ ...ws, state: 'given_back' });
    return answer;
  }

  /**
   * Removes the folder of a workspace. Work that was never handed back is kept unless `force` says otherwise.
   * `dry`: nothing is removed, the call only refuses when the removal would be refused.
   */
  async function remove(id, { force = false, dry = false } = {}) {
    const ws = must(id);
    const ours = ws.kind !== 'folder' || ws.worktree === true; // a folder the person added is only forgotten
    if (ours && fs.existsSync(ws.dir)) {
      const now = await status(id);
      const unsent = ws.kind === 'folder' ? now.uncommitted > 0 : ws.state === 'building' && (now.uncommitted > 0 || now.ahead > 0);
      if (!force && unsent) {
        throw Object.assign(new Error('This folder holds work that was not saved elsewhere.'), { code: 'UNSAVED_WORK' });
      }
      if (dry) return; // only asked whether it would go
      await git.run(['worktree', 'remove', ...(force ? ['--force'] : []), ws.dir], { cwd: ws.repoDir });
    }
    if (dry) return;
    if (ours && ws.repoDir) await git.run(['worktree', 'prune'], { cwd: ws.repoDir, allowFail: true });
    if (ws.remote) {
      // its place on this computer holds nothing of the person's: it goes when it is empty, and stays otherwise
      try {
        fs.rmdirSync(ws.dir);
      } catch {
        /* not empty, or gone already */
      }
    }
    store.set({ workspaces: all().filter((w) => w.id !== id) });
  }

  /**
   * A folder on another computer (remote.js): kept in the list like any folder, with a place of its own on this
   * computer that the app's terminals start in. Nothing of the other computer is copied here.
   * @param {{ host: string, dir: string, branch?: string|null, tools?: string[] }} a `dir`: from the top of that computer
   */
  function addRemote({ host, dir, branch = null, tools = [] }) {
    const id = `remote:${host}:${dir}`;
    // named by the folder and told apart by its whole path: /srv/site and ~/site of one computer are two places
    const mark = crypto.createHash('sha256').update(dir).digest('hex').slice(0, 8);
    const place = path.join(root(), 'remote', safeName(host), `${safeName(dir) === 'product' ? 'home' : safeName(dir)}-${mark}`);
    fs.mkdirSync(place, { recursive: true });
    return save({
      ...(byId(id) || {}),
      id,
      kind: 'folder',
      title: `${path.posix.basename(dir) || dir} on ${host}`,
      dir: place,
      repoDir: null,
      worktree: false,
      baseRef: null,
      remote: { host, dir, branch: branch || null, tools: [...tools] },
      state: 'local',
      openedAt: byId(id)?.openedAt || new Date().toISOString(),
    });
  }

  // ── any folder of this computer (no Orkosi task): the same terminals and tools, for any project ───────────────
  const folderId = (dir) => `folder:${dir}`;

  /** Adds a folder the person picked. A git repository is opened at its top folder. */
  async function addFolder(dir) {
    const picked = path.resolve(String(dir || ''));
    if (!fs.existsSync(picked) || !fs.statSync(picked).isDirectory()) throw new Error('That folder does not exist.');
    const top = (await git.run(['rev-parse', '--show-toplevel'], { cwd: picked, allowFail: true })).trim();
    const at = top || picked;
    return save({
      ...(byId(folderId(at)) || {}),
      id: folderId(at),
      kind: 'folder',
      title: path.basename(at),
      dir: at,
      repoDir: top || null,
      worktree: false,
      baseRef: null,
      state: 'local',
      openedAt: byId(folderId(at))?.openedAt || new Date().toISOString(),
    });
  }

  /**
   * A second working copy of a repository on a new branch (a git worktree), so two pieces of work never share a
   * folder. `base` is where the branch starts: a branch or commit, by default where the repository is now.
   * A branch that exists already (here or on the remote) is opened as it is; `pull` opens the branch of a pull
   * request (`{ number, title, branch, base, cross, url }`, as GitHub lists it).
   * @param {{ fromId: string, branch?: string, base?: string, issue?: any, pull?: any, linear?: any }} a
   *   `linear`: the Linear issue the branch is for (linear.js): what it says is written into the folder for the tool
   */
  async function addWorktree({ fromId, branch, base, issue = null, pull = null, linear = null, startedBy = null }) {
    const from = here(fromId);
    if (!from.repoDir) throw new Error('This folder is not a git repository, so it has no branches to work on.');
    const repo = from.repoDir;
    const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
    // a pull request: its own branch when that lives in this repository, else GitHub's copy of it under a name of ours
    const name = pull ? (pull.cross ? `pr-${pull.number}` : String(pull.branch || '')) : String(branch || '').trim();
    if (!BRANCH.test(name) || name.includes('..')) {
      throw new Error('A branch name uses letters, numbers, dots, dashes and slashes.');
    }
    const dir = path.join(root(), 'local', safeName(path.basename(repo)), safeName(name.replace(/\//g, '-')));
    if (fs.existsSync(dir)) throw new Error('A folder for that branch already exists.');
    if (pull) {
      // what GitHub has of it is fetched beside the person's branches, never over one: a branch of that name which
      // is here already (the pull request opened before, and worked on) keeps every commit it has
      // (GitHub keeps one from somebody's copy of the repository under pull/N/head, GitLab under merge-requests/N/head)
      const theirs = /^merge-requests\/\d+\/head$/.test(String(pull.head || '')) ? pull.head : `pull/${pull.number}/head`;
      const what = `+${pull.cross ? theirs : name}:refs/remotes/origin/${name}`;
      // with the branch it goes into, as the repository has it now: what the pull request changes is measured from there
      const into = pull.base && BRANCH.test(pull.base) ? [`+${pull.base}:refs/remotes/origin/${pull.base}`] : [];
      try {
        await git.run(['fetch', '--quiet', 'origin', what, ...into], { cwd: repo, timeout: 300000 });
      } catch (err) {
        if (/couldn't find remote ref/i.test(`${err.message} ${err.detail || ''}`)) {
          throw new Error('The branch of that pull request is no longer on the repository.', { cause: err });
        }
        throw err;
      }
    }
    const local = await git.hasRef(repo, `refs/heads/${name}`);
    const remote = !local && (await git.hasRef(repo, `refs/remotes/origin/${name}`));
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    let baseRef;
    if (local || remote) {
      // a branch that exists already (here, or on the repository it came from) is opened as it is, never started anew
      try {
        if (pull && local) {
          // the person's own copy of the pull request's branch: brought up to the pull request when it is only
          // behind, left as it is when it is ahead, and never opened as if it were the pull request when it is neither
          const [mine, theirs] = await Promise.all(
            [name, `origin/${name}`].map(async (ref) =>
              (await git.run(['rev-parse', '--verify', `${ref}^{commit}`], { cwd: repo })).trim(),
            ),
          );
          const shared = (await git.run(['merge-base', mine, theirs], { cwd: repo, allowFail: true })).trim();
          if (mine !== theirs && shared === mine) await git.run(['branch', '-f', name, theirs], { cwd: repo });
          else if (mine !== theirs && shared !== theirs) {
            throw new Error(
              `Your own branch ${name} and the pull request have gone different ways. Bring them together first, or remove your own branch.`,
            );
          }
        }
        // GitHub's copy of a pull request from somebody's repository is no branch one can send to: nothing is followed
        const args = local ? [dir, name] : [pull?.cross ? '--no-track' : '--track', '-b', name, dir, `origin/${name}`];
        await git.run(['worktree', 'add', ...args], { cwd: repo, timeout: 300000 });
      } catch (err) {
        if (/already (checked out|used by worktree)|used by worktree at/i.test(`${err.message} ${err.detail || ''}`)) {
          throw new Error('That branch is already open in another folder.', { cause: err });
        }
        throw err;
      }
      // its changes are measured from where it left the line of work it goes back into
      const into = pull?.base && BRANCH.test(pull.base) ? `origin/${pull.base}` : 'HEAD';
      baseRef =
        (await git.run(['merge-base', name, into], { cwd: repo, allowFail: true })).trim() ||
        (await git.run(['rev-parse', '--verify', `${name}^{commit}`], { cwd: repo })).trim();
    } else {
      const start = String(base || '').trim() || 'HEAD';
      baseRef = (await git.run(['rev-parse', '--verify', `${start}^{commit}`], { cwd: repo })).trim();
      await git.run(['worktree', 'add', '-b', name, dir, baseRef], { cwd: repo, timeout: 300000 });
    }
    copyIncluded(from.repoDir, dir); // the untracked files the project says a new folder needs (.worktreeinclude)
    if (linear) writeNote(from.repoDir, path.join(dir, ISSUE_FILE), linearBriefOf(linear));
    return save({
      id: folderId(dir),
      kind: 'folder',
      title: `${path.basename(from.repoDir)} · ${name}`,
      dir,
      repoDir: from.repoDir,
      worktree: true,
      // made by a coding tool at work in another folder (orchestrate.js): which one, so the list can say so
      ...(startedBy ? { startedBy } : {}),
      baseRef,
      branch: name,
      state: 'local',
      openedAt: new Date().toISOString(),
      // the issue this branch is for, when it was started from one: what the coding tool is told first
      // (the project's own words for it when its orca.yaml has them, else the app's)
      ...(issue
        ? {
            issue: { number: issue.number, title: issue.title, url: issue.url || null },
            firstMessage: issueCommandOf(from.repoDir, issue) || issue.message || messageOf(issue),
          }
        : {}),
      ...(linear
        ? {
            // (`from`: the tracker it is of, when that is not Linear)
            linear: { id: linear.id, title: linear.title, url: linear.url || null, ...(linear.from ? { from: linear.from } : {}) },
            firstMessage: linearMessageOf(linear),
          }
        : {}),
      // the pull request this folder was opened for: the tool started there is asked to read it
      ...(pull
        ? {
            pull: { number: pull.number, title: pull.title, url: pull.url || null, ...(pull.gitlab ? { gitlab: true } : {}) },
            firstMessage: pull.message || pullMessageOf(pull),
          }
        : {}),
    });
  }

  /**
   * Saves what changed in the folder as one commit: everything, or only the files named (`files`: paths as the
   * list of changes shows them). The others stay as they are, changed and uncommitted.
   */
  async function commit({ id, message, files = null }) {
    const ws = here(id);
    const subject = String(message || '').trim();
    if (!subject) throw new Error('Say in a few words what changed.');
    if (Array.isArray(files)) {
      const changed = await uncommittedOf(ws.dir);
      const wanted = changed.filter((f) => files.includes(f.path));
      if (!wanted.length) throw new Error('Choose at least one file to save.');
      if (wanted.length < changed.length) {
        // only the chosen ones: whatever was marked for the next commit before is unmarked first (nothing is lost,
        // the files themselves are not touched); a renamed file takes the name it had along
        const names = wanted.flatMap((f) => (f.from ? [f.from, f.path] : [f.path]));
        await git.run(['reset', '-q'], { cwd: ws.dir, allowFail: true });
        await git.run(['add', '-A', '--', ...names], { cwd: ws.dir });
        await git.run([...(await identityArgs(ws.dir)), 'commit', '-m', subject], { cwd: ws.dir });
        return status(id);
      }
    }
    await git.run(['add', '-A'], { cwd: ws.dir });
    await git.run([...(await identityArgs(ws.dir)), 'commit', '-m', subject], { cwd: ws.dir });
    return status(id);
  }

  /**
   * Brings the branch up to date with the same branch of the repository it came from, when that only means moving
   * forward. A branch that has commits of its own and is behind as well is left alone, with the reason in words:
   * bringing two lines of work together is for the person or their coding tool, never done silently.
   * @returns {Promise<{ moved: number } & Record<string, any>>} how many commits came in, with the status
   */
  async function update(id) {
    const ws = here(id);
    const branch = (await git.run(['branch', '--show-current'], { cwd: ws.dir })).trim();
    if (!branch) throw new Error('This folder is not on a branch.');
    await git.run(['fetch', '--quiet', 'origin', branch], { cwd: ws.dir, timeout: 300000 });
    const count = async (range) => Number((await git.run(['rev-list', '--count', range], { cwd: ws.dir, allowFail: true })).trim()) || 0;
    const behind = await count('HEAD..FETCH_HEAD');
    if (!behind) return { ...(await status(id)), moved: 0 };
    if (await count('FETCH_HEAD..HEAD')) {
      throw new Error(
        `The repository has ${behind} newer ${behind === 1 ? 'commit' : 'commits'} and this folder has commits of its own. Ask your coding tool to bring the two together (git pull), or do it in a terminal.`,
      );
    }
    try {
      await git.run(['merge', '--ff-only', 'FETCH_HEAD'], { cwd: ws.dir });
    } catch {
      throw new Error('A file changed here is also changed in the newer commits. Save or take back your changes first, then try again.');
    }
    return { ...(await status(id)), moved: behind };
  }

  /** Sends the current branch to the repository it was cloned from. */
  async function push(id) {
    const ws = here(id);
    const branch = (await git.run(['branch', '--show-current'], { cwd: ws.dir })).trim();
    if (!branch) throw new Error('This folder is not on a branch.');
    await git.run(['push', '-u', 'origin', `HEAD:refs/heads/${branch}`], { cwd: ws.dir, timeout: 300000 });
    const remote = await git.run(['remote', 'get-url', '--push', 'origin'], { cwd: ws.dir, allowFail: true });
    return { ...(await status(id)), pullRequestUrl: pullRequestUrl(remote, branch) || mergeRequestUrl(remote, branch) };
  }

  /** What a script of a workspace's project is run with. */
  const scriptEnv = (ws) => ({
    ORCA_ROOT_PATH: ws.repoDir || ws.dir,
    ORCA_WORKTREE_PATH: ws.dir,
    ORCA_WORKSPACE_NAME: ws.title || path.basename(ws.dir),
  });

  /** The setup script of a workspace's project and what it is run with, or null. */
  function setupOf(id) {
    const ws = must(id);
    if (ws.remote) return null; // its project files are on the other computer
    const script = setupScriptOf(ws.dir);
    return script ? { script, env: scriptEnv(ws) } : null;
  }

  /**
   * The script the project wants run before one of its folders is removed, or null. Only a folder this app made
   * (a task's, a branch's) is ever removed from the disk, so only such a folder has one.
   */
  function archiveOf(id) {
    const ws = must(id);
    if (ws.remote) return null;
    const ours = ws.kind !== 'folder' || ws.worktree === true;
    const script = ours && fs.existsSync(ws.dir) ? projectOf(ws.dir).archive : null;
    return script ? { script, dir: ws.dir, env: scriptEnv(ws) } : null;
  }

  /** Notes a few facts on a workspace that is still there (what Orkosi said about its task, for one). */
  function remember(id, patch) {
    const ws = byId(id);
    if (ws) save({ ...ws, ...patch });
  }

  /** Remembers the conversation a coding tool had in a workspace, so it can be continued later. */
  function rememberSession(id, agent, sessionId, account = null) {
    const ws = byId(id);
    if (!ws || !agent || !sessionId) return;
    // (with the account of the tool it was had in: another account does not know that conversation)
    save({
      ...ws,
      sessions: { ...(ws.sessions || {}), [agent]: sessionId },
      sessionAccounts: { ...(ws.sessionAccounts || {}), [agent]: account || '' },
    });
  }

  /**
   * A note the person keeps on a folder (what it is for, what is left to do): one line, shown in the list and on
   * the board. Empty words take it away. @param {string} id @param {unknown} text
   */
  function setNote(id, text) {
    const ws = byId(id);
    if (!ws) throw new Error('That folder is no longer in the list.');
    const note = String(text ?? '')
      .replace(/[\s\p{C}]+/gu, ' ')
      .trim()
      .slice(0, 300);
    const next = { ...ws, note };
    if (!note) delete next.note;
    return save(next);
  }

  /** No notices from this folder, or notices again. @param {string} id @param {boolean} muted */
  function setMuted(id, muted) {
    const next = { ...must(id), muted: true };
    if (!muted) delete next.muted;
    return save(next);
  }

  /** A session started in a folder: the lists show the work by the day it was last used. @param {string} id */
  function used(id) {
    const ws = byId(id);
    if (ws) save({ ...ws, usedAt: new Date().toISOString() });
  }

  return {
    root,
    list: mine,
    byId,
    setNote,
    setMuted,
    used,
    baseOf: (id) => baseOf(here(id)),
    open,
    status,
    handBack,
    giveBack,
    remove,
    addFolder,
    addRemote,
    addWorktree,
    commit,
    push,
    update,
    rememberSession,
    remember,
    setupOf,
    archiveOf,
  };
}

module.exports = { createWorkspaces, briefOf, safeName, defaultRoot };
