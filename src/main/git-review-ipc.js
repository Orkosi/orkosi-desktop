'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createBranches } = require('./branches');
const { createHistory } = require('./history');
const { createCheckpoints } = require('./checkpoints');
const { createStash } = require('./stash');
const { createHunks } = require('./hunks');

function registerGitReview({ handle, git, workspaces, files, store, direct, terminals }) {
  const branches = createBranches({ git }),
    history = createHistory({ git }),
    points = createCheckpoints({ git }),
    stash = createStash({ git }),
    hunks = createHunks({ git });
  const pending = new Map();
  const automatic = (id) => Boolean(store.get('automaticCheckpoints')?.[id]);
  // All changes to the same working tree are serialized, including captures for queued messages.
  function run(id, fn) {
    const ws = workspaces.byId(id);
    if (!ws?.repoDir || ws.remote) throw new Error('Open a local Git repository first.');
    const dir = ws.dir;
    const job = (pending.get(dir) || Promise.resolve()).then(async () => {
      const top = (await git.run(['rev-parse', '--show-toplevel'], { cwd: dir })).trim();
      if (fs.realpathSync(top) !== fs.realpathSync(dir)) throw new Error('The folder is no longer the top of this repository.');
      return fn(dir, ws);
    });
    const done = () => {
      if (pending.get(dir) === tail) pending.delete(dir);
    };
    const tail = job.then(done, done);
    pending.set(dir, tail);
    return job;
  }
  async function seriesOf(dir) {
    const branch =
      (await git.run(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, allowFail: true })).trim() ||
      (await git.run(['branch', '--show-current'], { cwd: dir })).trim();
    const ref = branch === 'HEAD' ? await git.run(['rev-parse', 'HEAD'], { cwd: dir }) : branch;
    return 'branch-' + createHash('sha256').update(ref).digest('hex').slice(0, 32);
  }
  handle('git:review', ({ id, op, key, name, path, block, skip }) =>
    run(id, async (dir, ws) => {
      switch (op) {
        case 'branches':
          return branches.list(dir);
        case 'create':
        case 'switch':
          if (ws.kind !== 'folder' || ws.worktree) throw new Error('This folder belongs to a specific branch.');
          return branches.switchTo(dir, { name, create: op === 'create' });
        case 'history':
          return history.log(dir, { skip, limit: 30 });
        case 'commit':
          return history.commit(dir, key);
        case 'aside':
          return stash.list(dir);
        case 'put':
          return stash.push(dir, name);
        case 'bring':
          return stash.apply(dir, key);
        case 'inspect':
          return stash.show(dir, key);
        case 'checkpoints':
          return { ...(await points.list(dir, await seriesOf(dir))), automatic: automatic(id) };
        case 'automatic':
          store.set({ automaticCheckpoints: { ...store.get('automaticCheckpoints'), [id]: key === true } });
          return true;
        case 'capture':
          return points.capture(dir, { series: await seriesOf(dir), message: name || 'Manual checkpoint', kind: 'manual' });
        case 'restore':
          return points.restore(dir, { series: await seriesOf(dir), commit: key });
        case 'compare':
          return points.diff(dir, key);
        case 'changes':
          return { files: (await workspaces.status(id)).files.filter((f) => !f.committed), undo: hunks.undoable(dir) };
        case 'undo': {
          const last = hunks.undoable(dir);
          if (!last || last.path !== path) throw new Error('The last discarded change has changed.');
          files.place(id, path);
          return hunks.undo(dir);
        }
        case 'blocks':
        case 'keep':
        case 'discard':
        case 'unstage': {
          const { rel } = files.place(id, path);
          if (op === 'blocks') return hunks.fileHunks(dir, rel);
          if (op === 'unstage') return hunks.unkeep(dir, rel);
          if (!block) throw new Error('Choose a block of changed lines.');
          return op === 'keep' ? hunks.keep(dir, rel, block) : hunks.discard(dir, rel, block);
        }
        default:
          throw new Error('Unknown Git action.');
      }
    }),
  );
  return async (terminal) => {
    const id = (direct.get(terminal) || terminals.list().find((t) => t.id === terminal))?.workspaceId;
    if (id && automatic(id))
      await run(id, async (dir) => points.capture(dir, { series: await seriesOf(dir), message: 'Before a chat message' }));
  };
}
module.exports = { registerGitReview };
