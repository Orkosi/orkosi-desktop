'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { gateSteps } = require('./gate');

// Include uncommitted changes without staging them, even as loose objects in the person's repository.
async function checkTree(git, cwd) {
  const temp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'orkosi-check-'));
  try {
    const objects = (await git.run(['rev-parse', '--path-format=absolute', '--git-path', 'objects'], { cwd })).trim();
    const env = {
      GIT_INDEX_FILE: path.join(temp, 'index'),
      GIT_OBJECT_DIRECTORY: temp,
      GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
    };
    const run = (args) => git.run(['-c', 'core.hooksPath=' + temp, ...args], { cwd, env });
    await run(['read-tree', 'HEAD']);
    await run(['add', '-A']);
    return (await run(['write-tree'])).trim();
  } finally {
    await fs.promises.rm(temp, { recursive: true, force: true });
  }
}

function requiredScripts(text) {
  const entries = JSON.parse(text)?.orkosi?.ciMirror;
  if (entries == null) return [];
  return (Array.isArray(entries) ? entries : [entries]).map((s) => String(s).trim());
}

// A branch cannot silently drop required checks from the base. Never run a script from the push path.
async function checkedCommit(git, ws, run) {
  const read = async (...args) => (await git.run(args, { cwd: ws.dir })).trim();
  const head = await read('rev-parse', 'HEAD');
  const base = await read('merge-base', head, 'origin/' + ws.startFrom);
  const scripts = async (ref) => {
    if (!(await read('ls-tree', ref, '--', 'package.json'))) return [];
    return requiredScripts(await read('show', ref + ':package.json'));
  };
  const declared = await scripts(head);
  const required = await scripts(base);
  if (!required.length && !declared.length) return head;
  const checks = declared.map((name) => {
    const match = /^([\w.@/-]+):([\w:.-]+)$/.exec(name);
    if (!match || match[1].includes('..') || path.isAbsolute(match[1])) throw new Error('Invalid product check in package.json.');
    return { dir: match[1], script: match[2] };
  });
  const expected = gateSteps(ws.dir, checks);
  const items = run?.items.filter((i) => i.kind === 'check') || [];
  if (required.some((name) => !declared.includes(name)))
    throw new Error('Restore the required checks in package.json before handing back.');
  if (
    !run ||
    run.running ||
    run.stopped ||
    run.workspaceId !== ws.id ||
    run.items.some((i) => i.state !== 'passed') ||
    items.length !== expected.length ||
    expected.some((s, i) => items[i].dir !== s.dir || items[i].script !== s.script)
  ) {
    throw new Error('All required checks must pass before handing back. Run the checks again.');
  }
  if (!run.tree || run.tree !== (await read('rev-parse', head + '^{tree}'))) {
    throw new Error('The files changed or could not be verified. Run the checks again before handing back.');
  }
  return head;
}

module.exports = { checkTree, checkedCommit };
