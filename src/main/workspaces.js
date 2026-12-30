'use strict';

/**
 * workspaces.js — a task built on this computer, from the moment the person takes it to the moment they hand it
 * back. It follows Orkosi's own path for a task its owner builds and adds nothing to it:
 *
 *   take        POST /tasks/:id/take      the task waits for its owner; the answer names the repository, the branch
 *                                         to start from and the one branch the person may push
 *   folder      one clone per product (`<root>/<repo>/repo`) and one git worktree per task (`<root>/<repo>/task-<id>`)
 *               on that branch, so several tasks of a product are built side by side
 *   brief       `.orkosi/TASK.md` in the folder: what the coding tool reads first, with the other files Orkosi's
 *               own builder is given (brief.js; none of them is ever committed)
 *   hand back   commit what is left, push the branch, POST /tasks/:id/hand-back: Orkosi's checks and review go on
 *
 * A workspace is a plain record kept in the settings; everything else is read from git and from Orkosi each time.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { checkedCommit } = require('./check-tree');
const { BRIEF_FILE, MANIFEST_FILE, briefParts, briefFiles, toldOf, declaredChecks, isBriefPath, briefOf } = require('./brief');
const { repositoryId, repositoryFolder, checkOrigin } = require('./task-repository');
const { pullRequestUrl } = require('./config');
const { mergeRequestUrl } = require('./gitlab');
const { projectOf, setupScriptOf, issueCommandOf, copyIncluded } = require('./setup');
const { messageOf, pullMessageOf } = require('./issues');
const { linearBriefOf, linearMessageOf, ISSUE_FILE } = require('./linear');
const { secretFilesOf } = require('./own-secrets');
const { gateSteps } = require('./gate');
const { systemPath } = require('./git');

const defaultRoot = (home = os.homedir()) => path.join(home, 'orkosi-workspaces');

// SSH and the terminal host can still hold their working directory on Windows
// for a moment after closing. Only remove an empty local placeholder, never its contents.
async function forgetRemotePlace(dir) {
  for (const delay of [0, 50, 100, 200, 400, 800, 1000]) {
    if (delay) await sleep(delay);
    try {
      await fs.promises.rmdir(dir);
      return;
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) return;
    }
  }
}

/** A folder name out of a repository name: nothing that could leave the root. */
const safeName = (value) =>
  String(value || '')
    .split('/')
    .pop()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80) || 'product';

/**
 * @param {{
 *   api: ReturnType<typeof import('./api').createApi>,
 *   git: ReturnType<typeof import('./git').createGit>,
 *   store: { get(key: string): any, set(patch: object): any },
 *   envId: () => string,
 * }} deps
 */
function createWorkspaces({ api, git, store, envId, scope = () => null }) {
  const answers = require('./local-answer').localAnswers(git);
  const root = () => store.get('workspaceRoot') || defaultRoot();
  const all = () => /** @type {any[]} */ (store.get('workspaces') || []);
  /** The tasks of the Orkosi in use, and the folders of this computer (which belong to no stage). */
  const mine = () => all().filter((w) => (w.kind === 'folder' || w.env === envId()) && (!w.scope || w.scope === scope()));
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
  const requireOwner = (ws) => {
    if (ws.scope && ws.scope !== scope()) throw new Error('Switch to the workspace that owns this task first.');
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
      await checkOrigin(git, repoDir, cloneUrl);
      await git.run(['fetch', 'origin', '--prune'], { cwd: repoDir, timeout: 300000 });
      return;
    }
    fs.mkdirSync(path.dirname(repoDir), { recursive: true });
    await git.run(['clone', '--', cloneUrl, repoDir], { timeout: 900000 });
    await checkOrigin(git, repoDir, cloneUrl);
  }

  /**
   * Writes what the coding tool is told (brief.js) into the task's folder, every file kept out of git. A file the
   * repository itself tracks is the product's own and is left alone; a file of an earlier take that the answer no
   * longer carries is removed (the manifest `.orkosi/brief.json` remembers what was written).
   * @returns {Promise<{ words: string, path: string }[]>} what was told, for the workspace's line (toldOf)
   */
  async function writeBrief(ws, taken) {
    const checks = gateSteps(ws.dir, declaredChecks(ws.dir)); // as Orkosi's builder runs them (gate.js)
    const wanted = briefFiles(taken, checks);
    const theirs = new Set(
      (await git.run(['ls-files', '-z', '--', ...wanted.map((f) => f.path)], { cwd: ws.dir, allowFail: true })).split('\0').filter(Boolean),
    );
    const tracked = (file) => theirs.has(file);
    const files = briefFiles(taken, checks, { tracked });
    const manifest = path.join(ws.dir, MANIFEST_FILE);
    let before = [];
    try {
      before = JSON.parse(fs.readFileSync(manifest, 'utf8')).files.filter((f) => typeof f === 'string');
    } catch {
      /* a first take, or nothing readable: nothing to remove */
    }
    for (const file of files) writeNote(ws.repoDir, path.join(ws.dir, file.path), file.text, ['.orkosi/', '.claude/skills/orkosi-*/']);
    const now = new Set(files.map((f) => f.path));
    for (const file of before) {
      if (now.has(file) || !isBriefPath(file) || tracked(file)) continue;
      fs.rmSync(path.join(ws.dir, file), { force: true });
      try {
        fs.rmdirSync(path.dirname(path.join(ws.dir, file))); // (a skill's folder, when nothing else is in it)
      } catch {
        /* .orkosi itself, or a folder that holds something of the repository's */
      }
    }
    writeNote(ws.repoDir, manifest, `${JSON.stringify({ files: [...now] }, null, 2)}\n`);
    // (a skill the repository has already stands in TASK.md, which says so)
    return toldOf(taken).map((told) => (tracked(told.path) ? { ...told, path: BRIEF_FILE } : told));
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

  /**
   * Keeps files out of every commit of a repository through its own exclude file (shared by its worktrees), never
   * .gitignore: nothing of the person's repository changes. Lines it has already are not written twice.
   * @param {string} repoDir @param {string[]} patterns
   */
  function excludeLines(repoDir, patterns) {
    const exclude = excludeOf(repoDir);
    const have = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
    const had = new Set(have.split('\n').map((line) => line.trim()));
    const fresh = patterns.map((p) => String(p).trim()).filter((p) => p && !had.has(p));
    if (!fresh.length) return;
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    fs.appendFileSync(exclude, `${have.endsWith('\n') || !have ? '' : '\n'}${fresh.join('\n')}\n`);
  }

  /**
   * A file the app writes for the coding tool into a folder of a repository, kept out of every commit. `patterns`:
   * the lines that keep it out.
   */
  function writeNote(repoDir, file, text, patterns = ['.orkosi/']) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    excludeLines(repoDir, patterns);
  }

  /**
   * Leaves files of a workspace out of its commits (the person's choice when a hand-back found files that look like
   * secrets): each by its exact path from the top of the folder, in the repository's local exclude file.
   * @param {string} id @param {string[]} files
   */
  function excludeFiles(id, files) {
    const ws = here(id);
    const names = (Array.isArray(files) ? files : [])
      .map((f) =>
        String(f || '')
          .replace(/\\/g, '/')
          .replace(/^\/+/, ''),
      )
      .filter((f) => f && !f.split('/').includes('..'));
    if (!names.length) throw new Error('Name the files to leave out.');
    excludeLines(
      ws.repoDir || ws.dir,
      names.map((f) => `/${f}`),
    );
    return names;
  }

  /**
   * Takes a task and makes its folder. Taking it again (a task sent back by the review) reuses the folder.
   * @param {{ taskId: number|string, agent: string, toolName?: string, productSlug?: string, onStep?: (words: string) => void }} a
   */
  async function open({ taskId, agent, toolName, productSlug, onStep = () => {} }) {
    onStep('Taking the task');
    const owner = scope();
    const taken = await api.take(taskId, toolName);
    if (owner !== scope()) throw new Error('The active workspace changed. Open this task again.');
    const repo = taken.repository || {};
    const b = taken.branches || {};
    if (!repo.clone_url || !b.push_to || !b.start_from) {
      throw new Error('Orkosi did not say which repository and branch this task is built on.');
    }
    const name = safeName(repo.full_name || productSlug);
    const id = `${envId()}:${taken.task_id ?? taskId}`;
    const previous = byId(id);
    // Keep an existing checkout in place on upgrade. A task may only resume
    // against the same remote it originally came from.
    if (previous && repositoryId(previous.cloneUrl) !== repositoryId(repo.clone_url))
      throw new Error('This task now points to a different repository. Keep your work and check the product repository before continuing.');
    const base = path.join(root(), envId(), repositoryFolder(name, repo.clone_url));
    const ws = {
      ...(previous || {}),
      id,
      kind: 'task',
      revision: crypto.randomUUID(),
      uiWork: briefParts(taken).lessons?.context || false,
      env: envId(),
      scope: owner,
      taskId: Number(taken.task_id ?? taskId),
      title: taken.task?.title || `Task ${taskId}`,
      product: taken.task?.product_slug || productSlug || previous?.product || null,
      repository: repo.full_name || name,
      cloneUrl: repo.clone_url,
      repoDir: previous?.repoDir || path.join(base, 'repo'),
      dir: previous?.dir || path.join(base, `task-${Number(taken.task_id ?? taskId)}`),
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
    await checkOrigin(git, ws.dir, ws.cloneUrl);
    // taken again after Orkosi sent it back: the tool goes on from what Orkosi kept of the first hand-back
    if (taken.again) await holdOrkosisCopy(ws, { quiet: true });
    ws.told = await writeBrief(ws, taken); // (what the tool was told, for the workspace's line: Told.jsx)
    await answers.take(ws, taken);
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
   * Would Orkosi's landing take this commit? The landing replays the commits of a task's branch onto the product's
   * dev one at a time (a plain rebase, `git rebase --committer-date-is-author-date dev`). It is rehearsed here, with
   * the same command, in a folder of its own that is removed again; nothing of the person's folder is touched.
   * @returns {Promise<boolean|null>} true: it replays and ends with the files the branch means (dev plus the work);
   *   false: it does not; null: the rehearsal could not be made on this computer (nothing is concluded from it)
   */
  async function lands(ws, commit) {
    const dev = `origin/${ws.startFrom || 'dev'}`;
    const repo = ws.repoDir;
    let meant;
    try {
      meant = (await git.run(['merge-tree', '--write-tree', dev, commit], { cwd: repo })).trim().split('\n')[0];
    } catch {
      return false; // (dev and the work changed the same lines)
    }
    const at = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-landing-'));
    try {
      try {
        await git.run(['worktree', 'add', '--detach', at, commit], { cwd: repo, timeout: 300000 });
      } catch {
        return null;
      }
      try {
        await git.run([...(await identityArgs(at)), 'rebase', '--committer-date-is-author-date', dev], { cwd: at, timeout: 300000 });
      } catch {
        await git.run(['rebase', '--abort'], { cwd: at, allowFail: true });
        return false;
      }
      return (await git.run(['rev-parse', 'HEAD^{tree}'], { cwd: at, allowFail: true })).trim() === meant;
    } finally {
      await git.run(['worktree', 'remove', '--force', at], { cwd: repo, allowFail: true });
      fs.rmSync(at, { recursive: true, force: true });
      await git.run(['worktree', 'prune'], { cwd: repo, allowFail: true });
    }
  }

  /**
   * A branch that holds Orkosi's copy and still would not land: it merged the copy the way the refusal of a
   * hand-back asks for ("Merge task/N into it"), so the landing replays the copy after the fix made on top of it.
   * The same commits replay cleanly when the copy comes first: an empty commit on one side of that merge, then the
   * branch merged into it, puts that side in front. Each side is tried and rehearsed; the first that lands is taken.
   * The branch only moves forward (the new commit holds everything it held), so nothing is replaced on the
   * repository. When none lands the branch is left as it is and Orkosi is the judge of it.
   * @returns {Promise<boolean>} true when the branch was put in an order that lands
   */
  async function inLandingOrder(ws, { onStep = () => {} } = {}) {
    const cwd = ws.dir;
    const dev = `origin/${ws.startFrom || 'dev'}`;
    if (!(await git.hasRef(cwd, `refs/remotes/origin/task/${ws.taskId}`))) return false; // (a first hand-back)
    if ((await git.run(['status', '--porcelain'], { cwd, allowFail: true })).trim()) return false;
    const head = (await git.run(['rev-parse', 'HEAD'], { cwd, allowFail: true })).trim();
    if (!head || (await lands(ws, head)) !== false) return false;
    onStep('Putting the work in the order Orkosi lands it');
    const sides = [
      ...new Set(
        (await git.run(['rev-list', '--merges', '--parents', '-n', '20', `${dev}..HEAD`], { cwd, allowFail: true }))
          .split('\n')
          .flatMap((line) => line.trim().split(' ').slice(1))
          .filter(Boolean),
      ),
    ].slice(0, 8);
    const who = await identityArgs(cwd);
    const tree = async (commit) => (await git.run(['rev-parse', `${commit}^{tree}`], { cwd })).trim();
    for (const side of sides) {
      try {
        const first = (
          await git.run([...who, 'commit-tree', await tree(side), '-p', side, '-m', `task ${ws.taskId}: what Orkosi kept comes first`], {
            cwd,
          })
        ).trim();
        const joined = (
          await git.run(
            [...who, 'commit-tree', await tree(head), '-p', first, '-p', head, '-m', `task ${ws.taskId}: in the order Orkosi lands it`],
            { cwd },
          )
        ).trim();
        if ((await lands(ws, joined)) === true) {
          await git.run(['merge', '--ff-only', joined], { cwd, timeout: 300000 });
          return true;
        }
      } catch {
        /* this side cannot be put in front: the next one */
      }
    }
    return false;
  }

  /**
   * Orkosi's own copy of a task that was handed back before lives on the branch task/<id> of the repository: the
   * landing replays the person's commits onto the product's dev, so that copy is a commit of its own (the same
   * work, another name). A later hand-back is only taken when the person's branch holds that copy, and it only
   * lands when the copy is replayed FIRST: a branch that merged the copy the usual way has it replayed last, over
   * the fix, where it conflicts with the very lines the fix changed (met on 23 December 2026).
   *
   * So the app joins the two itself, before the branch is sent, and rehearses the landing (`lands`) on what it made:
   *   1. a commit whose first parent is Orkosi's copy and whose second is the person's own head, holding the copy
   *      plus everything the person did since the last hand-back. The person's branch only moves forward;
   *   2. when that still does not replay (a third round: the branch carries the commits of two earlier rounds),
   *      the person's new work as ONE commit on Orkosi's copy. The branch is then another line than the one that
   *      was pushed, so the hand-back replaces the pushed one (`replaced`, sent with a lease on exactly that commit).
   * Nothing happens for a task handed back for the first time, or when the branch holds the copy already.
   * `quiet`: a join that cannot be made is left alone (uncommitted work, lines changed on both sides) instead of
   * refused; the hand-back comes back to it.
   * @returns {Promise<boolean>} true when Orkosi's copy was joined in
   */
  async function holdOrkosisCopy(ws, { quiet = false, onStep = () => {} } = {}) {
    const theirs = `task/${ws.taskId}`;
    const cwd = ws.dir;
    const start = ws.startFrom || 'dev';
    await git.run(
      ['fetch', 'origin', `+refs/heads/${theirs}:refs/remotes/origin/${theirs}`, `+refs/heads/${start}:refs/remotes/origin/${start}`],
      {
        cwd,
        allowFail: true,
        timeout: 300000,
      },
    );
    if (!(await git.hasRef(cwd, `refs/remotes/origin/${theirs}`))) return false;
    const missing = (await git.run(['rev-list', '--count', `HEAD..origin/${theirs}`], { cwd, allowFail: true })).trim();
    if (!missing || missing === '0') return false;
    const refuse = (words) => {
      if (quiet) return false;
      throw Object.assign(
        new Error(
          words ||
            `Orkosi's copy of this task (the branch ${theirs}) and your branch changed the same lines. Ask your coding tool to bring origin/${theirs} and this branch together, then hand the task back.`,
        ),
        { code: 'TASK_BRANCH_CONFLICT' },
      );
    };
    if ((await git.run(['status', '--porcelain'], { cwd, allowFail: true })).trim()) return refuse(); // (the hand-back commits first)
    onStep('Bringing in what Orkosi kept');
    const sha = async (ref) => (await git.run(['rev-parse', '--verify', '--quiet', ref], { cwd, allowFail: true })).trim();
    const [copy, head] = [await sha(`origin/${theirs}`), await sha('HEAD')];
    // where the person's new work begins: the commit of this branch with exactly the files of the copy (the copy is
    // the last hand-back as it was), or the commit that was handed back last, or where the two part
    const inHistory = async (commit) =>
      Boolean(commit) && (await git.run(['rev-list', '--count', `HEAD..${commit}`], { cwd, allowFail: true })).trim() === '0';
    const copyTree = await sha(`${copy}^{tree}`);
    const same = (await git.run(['log', '--format=%H %T', '-n', '500', 'HEAD'], { cwd, allowFail: true }))
      .split('\n')
      .map((line) => line.trim().split(' '))
      .find(([, tree]) => tree === copyTree);
    const handed = ws.commit && (await sha(`${ws.commit}^{commit}`)) && (await inHistory(ws.commit)) ? ws.commit : null;
    const from = (same && same[0]) || handed || (await git.run(['merge-base', copy, head], { cwd, allowFail: true })).trim();
    if (!copy || !head || !from) return refuse();
    // the files of the join: Orkosi's copy with what the person did since `from`. A change of the same lines on
    // both sides is the person's to settle
    let tree;
    try {
      // If the retained commit has exactly the files of an ancestor of HEAD, applying HEAD's changes to those
      // files is HEAD's tree. This also handles older Apple Git releases without merge-tree --merge-base.
      tree = same
        ? await sha(`${head}^{tree}`)
        : (await git.run(['merge-tree', '--write-tree', `--merge-base=${from}`, copy, head], { cwd })).trim().split('\n')[0];
    } catch {
      return refuse();
    }
    if (!/^[0-9a-f]{40,64}$/.test(tree)) return refuse();
    const who = await identityArgs(cwd);
    const commitOf = async (parents, message) =>
      (await git.run([...who, 'commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-m', message], { cwd })).trim();

    const joined = await commitOf([copy, head], `task ${ws.taskId}: goes on from what Orkosi kept of the last hand-back`);
    const forward = async () => {
      await git.run(['merge', '--ff-only', joined], { cwd, timeout: 300000 });
      return true;
    };
    const first = await lands(ws, joined);
    if (first !== false) return forward(); // (lands, or no rehearsal on this computer: the branch only moves forward)
    // the person's new work as one commit on Orkosi's copy, under the words of the commits it is made of
    const subjects = (await git.run(['log', '--no-merges', '--format=%s', `${from}..${head}`], { cwd, allowFail: true }))
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const message = [
      subjects[0] || `task ${ws.taskId}: what was asked`,
      ...(subjects.length > 1 ? ['', ...subjects.slice(1).map((s) => `- ${s}`)] : []),
    ].join('\n');
    const linear = await commitOf([copy], message);
    if ((await lands(ws, linear)) !== true) {
      const withDev = await git.run(['merge-tree', '--write-tree', `origin/${start}`, joined], { cwd }).then(
        () => true,
        () => false,
      );
      if (withDev) return forward(); // (no order found here that replays: Orkosi is the judge of it)
      return refuse(
        `What landed on the product since you started and your work on this task changed the same lines. Ask your coding tool to bring origin/${start} and this branch together, then hand the task back.`,
      );
    }
    await git.run(['reset', '--hard', linear], { cwd, timeout: 300000 });
    save({ ...byId(ws.id), replaced: head });
    return true;
  }

  /**
   * Commits what is left, pushes the branch and hands the task back to Orkosi's checks and review.
   * `allowSecrets`: the person said that the files that look like secrets belong in the work; without it the
   * hand-back stops before the commit and names them (`SECRET_FILES`, own-secrets.js).
   * @param {{ id: string, notes?: string, message?: string, checks?: () => any, allowSecrets?: boolean, onStep?: (words: string) => void }} a
   */
  async function handBack({ id, notes, message, checks, allowSecrets = false, onStep = () => {} }) {
    const ws = here(id);
    requireOwner(ws);
    if (ws.kind === 'folder') throw new Error('Only a task of an Orkosi product is handed back.');
    const now = await status(id);
    if (now.missing) throw new Error('The folder of this task is gone from this computer.');
    await checkOrigin(git, ws.dir, ws.cloneUrl);
    if (now.uncommitted > 0) {
      const secrets = allowSecrets ? [] : await secretFilesOf(ws.dir, git);
      if (secrets.length) {
        throw Object.assign(
          new Error(
            `${secrets.length === 1 ? 'A file that looks' : 'Files that look'} like a secret would go into the commit: ${secrets.map((s) => s.path).join(', ')}.`,
          ),
          { code: 'SECRET_FILES', details: { files: secrets } },
        );
      }
      onStep('Saving the changes');
      await git.run(['add', '-A'], { cwd: ws.dir });
      const subject = String(message || '').trim() || `task ${ws.taskId}: ${ws.title}`.slice(0, 200);
      await git.run([...(await identityArgs(ws.dir)), 'commit', '-m', subject], { cwd: ws.dir });
    }
    // a task that was handed back before: what Orkosi kept of it is merged in first (holdOrkosisCopy)
    await holdOrkosisCopy(ws, { onStep });
    // a branch that holds the copy in an order the landing cannot replay is put in one it can (inLandingOrder)
    await inLandingOrder(ws, { onStep });
    const after = await status(id);
    if (after.ahead === 0) throw new Error('There is nothing to hand back yet: this folder holds no change.');
    const checked = await checkedCommit(git, ws, checks?.());
    onStep('Sending the branch');
    // a branch the app made into another line (holdOrkosisCopy) replaces the one that was pushed, and only that one:
    // the lease names the commit it stands in for, so anything pushed meanwhile is never overwritten
    const replaced = byId(id)?.replaced || null;
    const pushed = (
      await git.run(['ls-remote', 'origin', `refs/heads/${ws.branch}`], { cwd: ws.dir, allowFail: true, timeout: 120000 })
    ).split(/\s/)[0];
    let lease = [];
    if (replaced && pushed) {
      // (what is on the repository is part of what the new line was made from: nothing of it is lost)
      const held = await git.run(['merge-base', '--is-ancestor', pushed, replaced], { cwd: ws.dir }).then(
        () => true,
        () => false,
      );
      if (held) lease = [`--force-with-lease=${ws.branch}:${pushed}`];
    }
    await checkOrigin(git, ws.dir, ws.cloneUrl);
    requireOwner(ws);
    if ((await git.run(['rev-parse', 'HEAD'], { cwd: ws.dir })).trim() !== checked)
      throw new Error('The branch changed. Run the checks again.');
    await git.run(['push', ...lease, 'origin', `${checked}:refs/heads/${ws.branch}`], { cwd: ws.dir, timeout: 300000 });
    // Pushing a pinned object instead of HEAD means git cannot infer the upstream with -u.
    await git.run(['branch', '--set-upstream-to', 'origin/' + ws.branch, ws.branch], { cwd: ws.dir, allowFail: true });
    onStep('Handing the task back');
    requireOwner(ws);
    const report = await answers.report(ws);
    requireOwner(ws);
    const answer = await api.handBack(
      ws.taskId,
      String(notes || '')
        .trim()
        .slice(0, 4000) || undefined,
      report,
    );
    answers.discard(id);
    save({ ...byId(id), state: 'handed_back', handedBackAt: new Date().toISOString(), commit: answer?.commit || null, replaced: null });
    return answer;
  }

  /** Lets Orkosi build the task instead. The folder stays until the person removes it. */
  async function giveBack(id) {
    const ws = must(id);
    requireOwner(ws);
    const answer = await api.giveBack(ws.taskId);
    answers.discard(id);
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
    if (ws.remote) await forgetRemotePlace(ws.dir);
    store.set({ workspaces: all().filter((w) => w.id !== id) });
  }

  function folderOwner(id, product) {
    const existing = byId(id);
    if (existing) {
      requireOwner(existing);
      if ((existing.product || '') !== (product || ''))
        throw new Error('This folder is already open. Switch to its product or Unassigned to use it.');
      return existing;
    }
    return product ? { product, scope: scope() } : {};
  }

  /**
   * A folder on another computer (remote.js): kept in the list like any folder, with a place of its own on this
   * computer that the app's terminals start in. Nothing of the other computer is copied here.
   * @param {{ host: string, dir: string, branch?: string|null, tools?: string[] }} a `dir`: from the top of that computer
   */
  function addRemote({ product, host, dir, branch = null, tools = [] }) {
    const id = `remote:${host}:${dir}`;
    // named by the folder and told apart by its whole path: /srv/site and ~/site of one computer are two places
    const mark = crypto.createHash('sha256').update(dir).digest('hex').slice(0, 8);
    const place = path.join(root(), 'remote', safeName(host), `${safeName(dir) === 'product' ? 'home' : safeName(dir)}-${mark}`);
    fs.mkdirSync(place, { recursive: true });
    return save({
      ...folderOwner(id, product),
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
  async function addFolder(dir, product, { newIdea = false } = {}) {
    const picked = path.resolve(String(dir || ''));
    if (!fs.existsSync(picked) || !fs.statSync(picked).isDirectory()) throw new Error('That folder does not exist.');
    const top = systemPath(await git.run(['rev-parse', '--show-toplevel'], { cwd: picked, allowFail: true }));
    const at = top || picked;
    // Never open the parent repository or replace a folder's existing conversation for a new idea.
    if (newIdea && (product || top || byId(folderId(at)) || fs.readdirSync(at).length))
      throw new Error('Choose a new empty folder outside an existing project.');
    return save({
      ...folderOwner(folderId(at), product),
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
      ...(from.product ? { product: from.product, scope: from.scope } : {}),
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
    answers,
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
    excludeFiles,
    commit,
    push,
    update,
    rememberSession,
    remember,
    setupOf,
    archiveOf,
  };
}

module.exports = { createWorkspaces, briefOf, declaredChecks, safeName, defaultRoot };
