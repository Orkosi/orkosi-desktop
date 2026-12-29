'use strict';

/**
 * own-checks-secrets.test.js — nothing secret is swept into the hand-back's commit (own-secrets.js): the names that
 * look like secrets, what git would and would not take in a real repository (ignored files, an .env.example), the
 * hand-back that stops and names them, "leave them out" through the repository's local exclude file, and the yes
 * that keeps them in the work.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { SECRET_FILES, secretLike, secretFilesOf } = require('../src/main/own-secrets');
const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-secrets-')));
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const AS = ['-c', 'user.name=Owner', '-c', 'user.email=owner@example.test'];
const write = (dir, file, text = 'x') => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};

test('the names that look like secrets, and the ones that do not', () => {
  assert.equal(SECRET_FILES.length, 6, 'one list');
  const like = (file, text = '') => secretLike(file, () => text);
  assert.equal(like('.env'), 'an environment file');
  assert.equal(like('.env.local'), 'an environment file');
  assert.equal(like('backend/.env.production'), 'an environment file');
  assert.equal(like('.env.example'), null);
  assert.equal(like('.env.sample'), null);
  assert.equal(like('.env.template'), null);
  assert.equal(like('.env.local.example'), null);
  assert.equal(like('environment.js'), null);
  assert.equal(like('certs/server.pem'), 'a certificate or a key');
  assert.equal(like('private.key'), 'a certificate or a key');
  assert.equal(like('store.p12'), 'a certificate or a key');
  assert.equal(like('store.pfx'), 'a certificate or a key');
  assert.equal(like('release.keystore'), 'a certificate or a key');
  assert.equal(like('keyboard.js'), null);
  assert.equal(like('id_rsa'), 'an ssh key');
  assert.equal(like('.ssh/id_ed25519'), 'an ssh key');
  assert.equal(like('id_rsa_work'), 'an ssh key');
  assert.equal(like('id_rsa.pub'), null, 'a public key is public');
  assert.equal(like('nested/CREDENTIALS'), 'a credentials file');
  assert.equal(like('credentials.json'), 'a credentials file');
  assert.equal(like('credentials-prod.json'), 'a credentials file');
  assert.equal(like('service-account-42.json'), 'a credentials file');
  assert.equal(like('credentials.md'), null);
  assert.equal(like('.netrc'), 'a .netrc with sign-ins');
  assert.equal(like('_netrc'), 'a .netrc with sign-ins');
  assert.equal(like('.npmrc', 'registry=https://registry.npmjs.org/\n'), null);
  assert.equal(like('.npmrc', '//registry.npmjs.org/:_authToken=npm_abc\n'), 'an .npmrc with a token');
  assert.equal(like('.npmrc', '_auth=YWJj\n'), 'an .npmrc with a token');
  assert.equal(like('tools/.npmrc', '//x/:_password=abc\n'), 'an .npmrc with a token');
  assert.equal(secretLike('.npmrc'), null, 'no text to read: a name alone does not tell');
  assert.equal(like(''), null);
  assert.equal(like('README.md'), null);
});

/** A repository with a first commit, a .gitignore and the app's workspaces over a product that clones from it. */
function repository() {
  const dir = tmp();
  const seed = path.join(dir, 'seed');
  fs.mkdirSync(seed);
  sh(seed, 'init', '-q', '-b', 'dev');
  write(seed, 'app.js', 'export const name = "Harbor Cafe";\n');
  write(seed, '.gitignore', 'ignored/\n*.log\n');
  write(seed, '.env.production', 'NAME=tracked\n'); // (a secret that is in a commit already)
  sh(seed, 'add', '-A');
  sh(seed, ...AS, 'commit', '-q', '-m', 'first version');
  const bare = path.join(dir, 'product.git');
  sh(dir, 'clone', '-q', '--bare', seed, bare);
  return { dir, seed, bare };
}

test('what git would take that looks like a secret, in a real repository: ignored files and examples are not listed', async () => {
  const { seed } = repository();
  const git = createGit({ env: async () => process.env });
  write(seed, '.env', 'KEY=1\n');
  write(seed, 'backend/.env.local', 'KEY=2\n');
  write(seed, '.env.example', 'KEY=\n');
  write(seed, 'certs/server.pem', '-----BEGIN-----\n');
  write(seed, 'id_rsa');
  write(seed, 'id_rsa.pub');
  write(seed, 'config/credentials-prod.json', '{}');
  write(seed, '.npmrc', '//registry.npmjs.org/:_authToken=npm_abc\n');
  write(seed, 'tools/.npmrc', 'registry=https://registry.npmjs.org/\n');
  write(seed, '.netrc', 'machine x login y password z\n');
  write(seed, 'ignored/.env', 'KEY=3\n'); // ignored by .gitignore: never committed
  write(seed, 'debug.log', 'x');
  write(seed, 'hours.md', '# Hours\n');
  write(seed, '.env.production', 'NAME=changed\n'); // tracked and changed: its change would be committed
  fs.rmSync(path.join(seed, 'app.js')); // a file that goes away carries nothing
  const found = await secretFilesOf(seed, git);
  assert.deepEqual(found.map((f) => f.path).sort(), [
    '.env',
    '.env.production',
    '.netrc',
    '.npmrc',
    'backend/.env.local',
    'certs/server.pem',
    'config/credentials-prod.json',
    'id_rsa',
  ]);
  assert.equal(found.find((f) => f.path === '.npmrc').words, 'an .npmrc with a token');
  assert.equal(found.find((f) => f.path === '.env.production').words, 'an environment file');
  // a renamed file is read by its new name
  sh(seed, 'add', '-A');
  sh(seed, ...AS, 'commit', '-q', '-m', 'everything');
  sh(seed, 'mv', 'hours.md', 'opening.env');
  assert.deepEqual(await secretFilesOf(seed, git), []);
  sh(seed, 'mv', 'opening.env', '.env.staging');
  assert.deepEqual(
    (await secretFilesOf(seed, git)).map((f) => f.path),
    ['.env.staging'],
  );
});

test('the hand-back stops before the commit and names the files; left out, they never reach the repository; or they go with a yes', async () => {
  const { dir, bare } = repository();
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  let notes = null;
  const api = {
    take: async () => ({
      task_id: 9,
      task: { id: 9, title: 'Opening hours' },
      repository: { full_name: 'Orkosi/product', clone_url: bare },
      branches: { start_from: 'dev', push_to: 'own/task-9', never_push_to: ['dev', 'main'] },
    }),
    handBack: async (_id, text) => ((notes = text), { commit: sh(bare, 'rev-parse', 'refs/heads/own/task-9') }),
  };
  const workspaces = createWorkspaces({ api, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
  const { workspace } = await workspaces.open({ taskId: 9, agent: 'claude', productSlug: 'product' });
  const folder = workspace.dir;
  write(folder, 'hours.md', '# Hours\n');
  write(folder, '.env', 'KEY=1\n');
  write(folder, 'certs/server.pem', 'x');
  write(folder, '.env.example', 'KEY=\n');

  // stopped, with the files and what each looks like, and nothing committed
  await assert.rejects(workspaces.handBack({ id: workspace.id, notes: 'Done.' }), (err) => {
    assert.equal(err.code, 'SECRET_FILES');
    assert.match(err.message, /Files that look like a secret would go into the commit: \.env, certs\/server\.pem\./);
    assert.deepEqual(err.details, {
      files: [
        { path: '.env', words: 'an environment file' },
        { path: 'certs/server.pem', words: 'a certificate or a key' },
      ],
    });
    return true;
  });
  assert.equal(sh(folder, 'rev-list', '--count', 'origin/dev..HEAD'), '0', 'nothing was committed');
  assert.equal(notes, null);

  // "Leave them out": the repository's local exclude file, shared by the task folders, never .gitignore
  assert.deepEqual(workspaces.excludeFiles(workspace.id, ['.env', 'certs/server.pem']), ['.env', 'certs/server.pem']);
  const exclude = fs.readFileSync(path.join(workspace.repoDir, '.git', 'info', 'exclude'), 'utf8');
  assert.match(exclude, /^\/\.env$/m);
  assert.match(exclude, /^\/certs\/server\.pem$/m);
  assert.match(exclude, /^\.orkosi\/$/m, 'the brief’s line is still there');
  workspaces.excludeFiles(workspace.id, ['.env']);
  assert.equal(
    fs.readFileSync(path.join(workspace.repoDir, '.git', 'info', 'exclude'), 'utf8').match(/^\/\.env$/gm).length,
    1,
    'written once',
  );
  assert.equal(fs.existsSync(path.join(folder, '.gitignore')), true);
  assert.doesNotMatch(fs.readFileSync(path.join(folder, '.gitignore'), 'utf8'), /\.env$|pem/m);
  assert.throws(() => workspaces.excludeFiles(workspace.id, ['../outside']), /Name the files/);
  assert.throws(() => workspaces.excludeFiles(workspace.id, []), /Name the files/);

  await workspaces.handBack({ id: workspace.id, notes: 'Done.' });
  assert.equal(notes, 'Done.');
  const files = sh(bare, 'ls-tree', '-r', '--name-only', 'refs/heads/own/task-9').split('\n');
  assert.ok(files.includes('hours.md'));
  assert.ok(files.includes('.env.example'), 'an example goes in');
  assert.ok(!files.includes('.env') && !files.includes('certs/server.pem'), 'the secrets were left out of what was pushed');
  assert.ok(fs.existsSync(path.join(folder, '.env')), 'and stay on this computer');

  // the yes: the files belong in the work
  write(folder, 'id_ed25519', 'not really');
  write(folder, 'hours.md', '# Hours\n\nMonday\n');
  await assert.rejects(
    workspaces.handBack({ id: workspace.id }),
    (err) => err.code === 'SECRET_FILES' && err.details.files[0].path === 'id_ed25519',
  );
  await workspaces.handBack({ id: workspace.id, allowSecrets: true });
  assert.ok(sh(bare, 'ls-tree', '-r', '--name-only', 'refs/heads/own/task-9').split('\n').includes('id_ed25519'));
});

test('a failed Git status cannot silently approve a hand-back', async () => {
  const git = {
    run: async (_args, options) => {
      if (options.allowFail) return '';
      throw new Error('status unavailable');
    },
  };
  await assert.rejects(secretFilesOf('fixture', git), /status unavailable/);
});
