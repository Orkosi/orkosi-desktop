'use strict';

/**
 * remote.test.js — a folder on another computer, without Electron and without another computer: what `ssh` is asked
 * to run there, in words no folder name or message can break out of, and the same run for real through a stand-in
 * `ssh` that takes this computer for the other one.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');

const {
  createRemote,
  fileOf,
  hostsOf,
  cleanDir,
  cleanFile,
  changesOf,
  portsOf,
  cdTo,
  shellLine,
  toolLine,
  commandLine,
  forSh,
  quoteAny,
  quote,
  HOST,
} = require('../src/main/remote');
const { createStore } = require('../src/main/store');
const { createGit } = require('../src/main/git');
const { createWorkspaces } = require('../src/main/workspaces');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-remote-')));

// the "other computer" is this one with its home moved: options and the host are dropped, the rest is run by sh
// as sshd does, what is asked is read by the person's login shell there (`login`: /bin/sh unless a test says another)
const FAKE_SSH = (home, log, login = '/bin/sh') => `#!/bin/sh
batch=
while [ $# -gt 0 ]; do case "$1" in -o) [ "$2" = "BatchMode=yes" ] && batch=1; shift 2;; -t) shift;; *) break;; esac; done
host="$1"; shift
echo "$host" >> "${log}"
if [ "$host" = "locked" ]; then echo "locked: Permission denied (publickey)." >&2; exit 255; fi
export HOME="${home}" SHELL="${login}" PATH="${home}/bin:/usr/bin:/bin"
echo "Welcome to $host"
exec "${login}" -c "$*"
`;

test('what the other computer is asked: names and folders that cannot be read as anything else', () => {
  assert.deepEqual(
    hostsOf(
      'Host dev\n  HostName 10.0.0.4\nhost  build-1  build-2\nHost *\n  User me\nHost *.internal !bad\nHost -oProxyCommand=x\nHost dev\n',
    ),
    ['dev', 'build-1', 'build-2'],
  );
  for (const ok of ['dev', 'me@build-1.example.test', 'deploy_user@10.0.0.4']) assert.equal(HOST.test(ok), true, ok);
  for (const bad of ['-oProxyCommand=x', 'a b', 'me@', '@host', 'host;rm', 'a@b@c', '']) assert.equal(HOST.test(bad), false, bad);
  assert.equal(cleanDir(' /srv/my site/ '), '/srv/my site');
  assert.equal(cleanDir('~'), '~');
  assert.equal(cleanDir('~/code/site'), '~/code/site');
  for (const bad of ['site', '../x', '', '/a\nb', '~other/x', `/${'x'.repeat(400)}`]) assert.equal(cleanDir(bad), null, bad);
  assert.equal(cdTo('~'), 'cd');
  assert.equal(cdTo("~/it's here"), `cd ~/'it'\\''s here'`);
  assert.equal(cdTo('/srv/$(reboot)'), `cd '/srv/$(reboot)'`);
  assert.equal(shellLine('/srv/site'), `cd '/srv/site' && exec "\${SHELL:-/bin/sh}" -l`);
  // a tool is started by the person's own shell there, in that shell's words; its name and arguments are whole words
  const tool = toolLine('/srv/site', 'claude', ['--', "Don't `stop`; $HOME"]);
  const words = `'claude' '--' 'Don'\\''t \`stop\`; $HOME'`;
  assert.equal(
    tool,
    `cd '/srv/site' && { s="\${SHELL:-/bin/sh}"; case "\${s##*/}" in fish) exec "$s" -lic 'exec $argv' ${words};; ` +
      `sh|bash|zsh|dash|ksh|ash) exec "$s" -lic 'exec "$@"' orkosi ${words};; *) exec /bin/sh -lc 'exec "$@"' orkosi ${words};; esac; }`,
  );
  assert.match(
    commandLine('~/site', "npm run dev -- --name 'x'"),
    /^cd ~\/'site' && \{ .*"\$s" -lic 'npm run dev -- --name '\\''x'\\'''.*; exec "\$s" -l; \}$/,
  );
  assert.equal(quote(''), `''`);
  // what is asked travels as one argument of sh, in words fish and csh read as sh does: nothing but plain text in quotes
  assert.equal(quoteAny("a'b\\c"), `'a'\\''b'\\\\'c'`);
  assert.equal(quoteAny(''), `''`);
  assert.equal(forSh("cd '/srv/site' && pwd"), `sh -c 'cd '\\''/srv/site'\\'' && pwd'`);
});

// (the stand-in ssh is a POSIX shell script that plays the other computer: on Windows there is no sh to run it)
const needsSh = { skip: process.platform === 'win32' && 'the stand-in ssh is a POSIX shell script, which Windows cannot run' };

test(
  'the same for real, through a stand-in ssh: the folder is found, the tools there, and what a terminal would run',
  needsSh,
  async () => {
    const dir = tmp();
    const home = path.join(dir, 'their-home');
    const log = path.join(dir, 'ssh.log');
    const site = path.join(home, 'code', "ana's site");
    fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
    fs.mkdirSync(site, { recursive: true });
    execFileSync('git', ['init', '-q', '-b', 'trunk'], { cwd: site });
    fs.writeFileSync(path.join(home, 'bin', 'claude'), '#!/bin/sh\necho "REMOTE TOOL in $(pwd) got $# arguments: $*"\n', { mode: 0o755 });
    const ssh = path.join(dir, 'ssh');
    fs.writeFileSync(ssh, FAKE_SSH(home, log), { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'config'), 'Host dev\n  HostName 10.0.0.4\n');
    const remote = createRemote({
      find: async () => ssh,
      env: async () => ({ PATH: '/usr/bin:/bin' }),
      config: () => path.join(dir, 'config'),
    });

    assert.deepEqual(remote.hosts(), ['dev']);
    // found from the home there, named from the top; what the login prints first is not taken for the answer
    assert.deepEqual(await remote.check('dev', "~/code/ana's site/"), { host: 'dev', dir: site, branch: 'trunk' });
    assert.deepEqual(await remote.check('me@dev', '~'), { host: 'me@dev', dir: home, branch: null });
    await assert.rejects(remote.check('dev', '~/nowhere'), /That folder is not on dev/);
    await assert.rejects(
      remote.check('locked', '~'),
      /ssh could not reach locked without asking for something \(locked: Permission denied \(publickey\)\.\)/,
    );
    await assert.rejects(remote.check('-oProxyCommand=touch /tmp/x', '~'), /Name the other computer/);
    await assert.rejects(remote.check('dev', 'relative/folder'), /Name the folder/);
    // which tools the person's shell there finds; a name that is no program name is never asked about
    assert.deepEqual(await remote.tools('dev', ['codex', 'claude', 'x; touch /tmp/never', 'gemini']), ['claude']);
    assert.deepEqual(await remote.tools('locked', ['claude']), []);

    // what a terminal runs: started here without a terminal, the tool still starts in the folder with its arguments whole
    const tool = await remote.tool('dev', site, 'claude', ['--', "Don't `stop`; $HOME"]);
    assert.deepEqual(tool.args.slice(0, 2), ['-t', 'dev']);
    const said = execFileSync(tool.file, tool.args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    assert.match(
      said,
      new RegExp(`REMOTE TOOL in ${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} got 2 arguments: -- Don't \`stop\`; \\$HOME`),
    );
    assert.equal((await remote.shell('dev', '~')).args[2], `sh -c 'cd && exec "\${SHELL:-/bin/sh}" -l'`);
    // a command the person kept is read by their own shell there, in the folder (the shell that stays open after it
    // ends at once here: nothing is typed into it)
    const kept = await remote.command('dev', site, `echo "KEPT in $(pwd) with it's \\ whole"`);
    assert.match(
      execFileSync(kept.file, kept.args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
      new RegExp(`KEPT in ${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} with it's \\\\ whole`),
    );
    await assert.rejects(remote.command('dev', site, 'one\ntwo'), /not a command of one line/);
    // a port of that computer brought here: ssh carries it and runs nothing there; it is reached on this computer only
    assert.deepEqual((await remote.forward('me@dev', 3000, 53211)).args, [
      '-N',
      '-o',
      'ExitOnForwardFailure=yes',
      '-L',
      '127.0.0.1:53211:127.0.0.1:3000',
      'me@dev',
    ]);
    await assert.rejects(remote.forward('-oProxyCommand=x', 3000, 53211), /Name the other computer/);
    for (const bad of [0, 70000, 3000.5, Number.NaN, '3000; rm'])
      await assert.rejects(remote.forward('dev', bad, 53211), /A port is a number/);
    await assert.rejects(remote.forward('dev', 3000, 0), /No free port/);
    await assert.rejects(remote.tool('dev', site, 'rm -rf'), /not the name of a program/);
    assert.deepEqual([...new Set(fs.readFileSync(log, 'utf8').trim().split('\n'))], ['dev', 'me@dev', 'locked']);
    const none = createRemote({ find: async () => null, env: async () => ({}) });
    await assert.rejects(none.check('dev', '~'), /ssh is not installed/);

    // kept among the folders of the app: named by its computer, with a place of its own here that holds nothing
    const store = createStore({ dir: path.join(dir, 'profile') });
    store.set({ workspaceRoot: path.join(dir, 'workspaces') });
    const workspaces = createWorkspaces({ api: {}, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
    const made = workspaces.addRemote({ host: 'dev', dir: site, branch: 'trunk', tools: ['claude'] });
    assert.equal(made.title, "ana's site on dev");
    assert.deepEqual(made.remote, { host: 'dev', dir: site, branch: 'trunk', tools: ['claude'] });
    assert.deepEqual([made.kind, made.repoDir, fs.readdirSync(made.dir)], ['folder', null, []]);
    assert.equal(workspaces.addRemote({ host: 'dev', dir: site, branch: 'main', tools: [] }).id, made.id, 'the same folder is one entry');
    assert.equal(workspaces.list().length, 1);
    await workspaces.remove(made.id);
    assert.deepEqual([workspaces.list().length, fs.existsSync(made.dir)], [0, false]);
    assert.equal(fs.existsSync(site), true, 'nothing on the other computer is touched');
  },
);

test('what changed there: git’s short words read into a list, and only a file of the folder can be asked for', () => {
  assert.equal(changesOf('Welcome\n'), null, 'no answer is not an empty answer');
  assert.deepEqual(changesOf('Welcome to dev\norkosi-changes:\n'), {
    repo: false,
    branch: null,
    ahead: 0,
    behind: 0,
    more: false,
    files: [],
  });
  const read = changesOf(
    [
      'orkosi-changes: said by a login script, before the real answer',
      'orkosi-changes:',
      '## feat/hours...origin/feat/hours [ahead 2, behind 1]',
      ' M src/app.js',
      'A  "new file.txt"',
      'R  old.md -> "docs/the \\"new\\" one.md"',
      ' D gone.css',
      'UU both.js',
      '?? notes/todo.txt',
      '?? "tab\\there.txt"',
      '',
    ].join('\n'),
  );
  assert.deepEqual([read.repo, read.branch, read.ahead, read.behind, read.more], [true, 'feat/hours', 2, 1, false]);
  assert.deepEqual(
    read.files.map((f) => [f.status, f.path, f.fresh, f.shown]),
    [
      ['M', 'src/app.js', false, true],
      ['A', 'new file.txt', false, true],
      ['R', 'docs/the "new" one.md', false, true],
      ['D', 'gone.css', false, true],
      ['U', 'both.js', false, true],
      ['?', 'notes/todo.txt', true, true],
      ['?', 'tabhere.txt', true, false], // a name with a tab in it is listed (without the tab), never asked for
    ],
  );
  assert.equal(changesOf('orkosi-changes:\n## No commits yet on trunk\n').branch, 'trunk');
  assert.equal(changesOf('orkosi-changes:\n## HEAD (no branch)\n').branch, null);
  const many = changesOf(`orkosi-changes:\n## main\n${Array.from({ length: 401 }, (_, n) => `?? f${n}.txt`).join('\n')}\n`);
  assert.deepEqual([many.files.length, many.more], [400, true]);
  assert.equal(cleanFile("it's here/a b.txt"), "it's here/a b.txt");
  for (const bad of ['/etc/passwd', '../other/x', 'a/../../x', '', 'a\nb', 'x'.repeat(401)]) assert.equal(cleanFile(bad), null, bad);
});

test('the same for real: what changed in a repository there, and the change of one file, new or known', needsSh, async () => {
  const dir = tmp();
  const home = path.join(dir, 'their-home');
  const site = path.join(home, 'code', "ana's site");
  fs.mkdirSync(site, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: site, encoding: 'utf8' });
  git('init', '-q', '-b', 'trunk');
  git('config', 'user.email', 'ana@example.test');
  git('config', 'user.name', 'Ana');
  fs.writeFileSync(path.join(site, 'index.html'), '<h1>Open</h1>\n<p>9 to 5</p>\n');
  fs.writeFileSync(path.join(site, 'old.css'), 'h1 { color: red }\n');
  const ssh = path.join(dir, 'ssh');
  fs.writeFileSync(ssh, FAKE_SSH(home, path.join(dir, 'ssh.log')), { mode: 0o755 });
  const remote = createRemote({ find: async () => ssh, env: async () => ({ PATH: process.env.PATH }) });

  // before a first commit: what is staged can be read already
  git('add', 'index.html');
  const first = await remote.changes('dev', site);
  assert.deepEqual([first.repo, first.branch], [true, 'trunk']);
  assert.deepEqual(first.files.map((f) => [f.status, f.path]).sort(), [
    ['?', 'old.css'],
    ['A', 'index.html'],
  ]);
  assert.match((await remote.diff('dev', site, 'index.html', false)).text, /\+<p>9 to 5<\/p>/);

  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  assert.deepEqual((await remote.changes('dev', site)).files, []);
  fs.writeFileSync(path.join(site, 'index.html'), '<h1>Open</h1>\n<p>9 to 6</p>\n');
  fs.rmSync(path.join(site, 'old.css'));
  fs.writeFileSync(path.join(site, "it's new.txt"), 'one\ntwo\n');
  const read = await remote.changes('dev', site);
  assert.deepEqual(read.files.map((f) => [f.status, f.path, f.fresh]).sort(), [
    ['?', "it's new.txt", true],
    ['D', 'old.css', false],
    ['M', 'index.html', false],
  ]);
  const changed = await remote.diff('dev', site, 'index.html', false);
  assert.match(changed.text, /^diff --git a\/index\.html b\/index\.html/);
  assert.match(changed.text, /-<p>9 to 5<\/p>\n\+<p>9 to 6<\/p>/);
  assert.equal(changed.cut, false);
  assert.match((await remote.diff('dev', site, 'old.css', false)).text, /deleted file[\s\S]*-h1 \{ color: red \}/);
  // a file git does not know yet is shown whole; its name travels as one word whatever it holds
  assert.match((await remote.diff('dev', site, "it's new.txt", true)).text, /new file[\s\S]*\+one\n\+two/);
  assert.equal((await remote.diff('dev', site, 'index.html; touch never', false)).text, '');
  assert.equal(fs.existsSync(path.join(site, 'never')), false);
  await assert.rejects(remote.diff('dev', site, '../../etc/passwd', true), /not a file of the folder/);
  await assert.rejects(remote.diff('dev', site, '/etc/passwd', true), /not a file of the folder/);
  // a long change is cut, and says so
  fs.writeFileSync(path.join(site, 'big.txt'), `${'a line of some length, again and again\n'.repeat(12000)}`);
  await remote.changes('dev', site);
  const big = await remote.diff('dev', site, 'big.txt', true);
  assert.equal(big.cut, true);
  assert.ok(big.text.length <= 300000);
  // a folder that is no repository says so instead of failing
  assert.equal((await remote.changes('dev', home)).repo, false);
  await assert.rejects(remote.changes('locked', site), /ssh could not reach locked/);
  assert.equal(git('status', '--porcelain').includes('never'), false);
});

test('the ports that listen there: read from what Linux or macOS says, and only those of the folder', () => {
  // Linux: ss names the program and its pid, /proc says where it runs
  const linux = [
    'Welcome to dev',
    'orkosi-ports:',
    '/srv/site',
    'ss',
    'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=41,fd=20))',
    'LISTEN 0 511 *:3000 *:* users:(("next-server",pid=42,fd=21))',
    'LISTEN 0 128 0.0.0.0:22 0.0.0.0:*',
    'LISTEN 0 511 127.0.0.1:8080 0.0.0.0:* users:(("python3",pid=43,fd=3))',
    'LISTEN 0 511 127.0.0.1:9000 0.0.0.0:* users:(("node",pid=44,fd=3))',
    'LISTEN 0 511 127.0.0.1:4000 0.0.0.0:* users:(("MainThread",pid=45,fd=3))',
    'LISTEN 0 511 127.0.0.1:4001 0.0.0.0:* users:(("MainThread",pid=46,fd=3))',
    'orkosi-folders:',
    '41 /srv/site',
    'file 41 /usr/bin/node',
    '42 /srv/site/web',
    'file 42 /usr/bin/node',
    '43 /srv/site-2',
    'file 43 /usr/bin/python3.12',
    '44 ',
    'file 44 ',
    '45 /srv/site/api',
    'file 45 /home/ana/.nvm/versions/node/v24.11.1/bin/node',
    '46 /srv/site/jobs',
    'file 46 ',
    '',
  ].join('\n');
  // (a listener Linux only calls "MainThread" is named by its own file; one whose file cannot be read keeps the name)
  assert.deepEqual(portsOf(linux), [
    { port: 3000, command: 'next-server' },
    { port: 4000, command: 'node' },
    { port: 4001, command: 'MainThread' },
    { port: 5173, command: 'node' },
  ]);
  // macOS: lsof says both
  const mac = [
    'orkosi-ports:',
    '/Users/ana/site',
    'lsof',
    'p77',
    'cnode',
    'n127.0.0.1:4321',
    'p78',
    'cruby',
    'n*:4567',
    'orkosi-folders:',
    'p77',
    'fcwd',
    'n/Users/ana/site',
    'p78',
    'fcwd',
    'n/Users/ana',
  ].join('\n');
  assert.deepEqual(portsOf(mac), [{ port: 4321, command: 'node' }]);
  // a computer with neither tool, and one that answered something else
  assert.deepEqual(portsOf('orkosi-ports:\n/srv/site\nnone\norkosi-folders:\n'), []);
  assert.equal(portsOf('Welcome to dev\n'), null);
  assert.equal(portsOf('orkosi-ports:\nnot a folder\nss\norkosi-folders:\n'), null);
});

test(
  'the same for real: a program that listens in the folder there is found, one that runs elsewhere is not',
  { skip: process.platform === 'win32' },
  async () => {
    const dir = tmp();
    const home = path.join(dir, 'their-home');
    const site = path.join(home, 'code', "ana's site");
    const other = path.join(home, 'other');
    fs.mkdirSync(path.join(site, 'web'), { recursive: true });
    fs.mkdirSync(other, { recursive: true });
    const ssh = path.join(dir, 'ssh');
    fs.writeFileSync(ssh, FAKE_SSH(home, path.join(dir, 'ssh.log')), { mode: 0o755 });
    const remote = createRemote({ find: async () => ssh, env: async () => ({ PATH: process.env.PATH }) });
    assert.deepEqual(await remote.ports('dev', site), []);
    const serve = `const s = require('http').createServer((q, r) => r.end('ok')); s.listen(0, '127.0.0.1', () => console.log(s.address().port));`;
    const programs = [path.join(site, 'web'), other].map((cwd) =>
      spawn(process.execPath, ['-e', serve], { cwd, stdio: ['ignore', 'pipe', 'inherit'] }),
    );
    try {
      const [mine, theirs] = await Promise.all(programs.map(async (p) => Number(String((await once(p.stdout, 'data'))[0]).trim())));
      const found = await remote.ports('dev', site);
      assert.deepEqual(found, [{ port: mine, command: found[0]?.command }]);
      assert.match(found[0].command, /node/i);
      assert.equal(
        found.some((p) => p.port === theirs),
        false,
      );
      await assert.rejects(remote.ports('locked', site), /ssh could not reach locked/);
    } finally {
      for (const p of programs) p.kill();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

test(
  'the files there: listed, read and saved through ssh, and never one outside the folder',
  { skip: process.platform === 'win32' },
  async () => {
    const dir = tmp();
    const home = path.join(dir, 'their-home');
    const site = path.join(home, 'code', "ana's site");
    fs.mkdirSync(path.join(site, 'pages'), { recursive: true });
    const git = (...args) => execFileSync('git', args, { cwd: site, encoding: 'utf8' });
    git('init', '-q', '-b', 'trunk');
    git('config', 'user.email', 'ana@example.test');
    git('config', 'user.name', 'Ana');
    fs.writeFileSync(path.join(site, '.gitignore'), 'node_modules/\n');
    fs.writeFileSync(path.join(site, 'index.html'), '<h1>Open</h1>\n<p>9 to 5</p>\n');
    fs.writeFileSync(path.join(site, 'pages', 'hours page.md'), 'Mon to Fri\n');
    fs.writeFileSync(path.join(site, 'run.sh'), '#!/bin/sh\necho hi\n', { mode: 0o755 });
    fs.writeFileSync(path.join(site, 'was-big.txt'), 'y'.repeat(600 * 1024));
    git('add', '-A');
    git('commit', '-q', '-m', 'first');
    fs.writeFileSync(path.join(site, 'was-big.txt'), 'small now\n');
    fs.writeFileSync(path.join(site, 'index.html'), '<h1>Open</h1>\n<p>9 to 6 — às nove</p>\n');
    fs.writeFileSync(path.join(site, 'new.txt'), 'new\n');
    fs.writeFileSync(path.join(site, '-rf'), 'a name that starts like an option\n');
    fs.mkdirSync(path.join(site, 'node_modules', 'x'), { recursive: true });
    fs.writeFileSync(path.join(site, 'node_modules', 'x', 'index.js'), 'ignored\n');
    fs.writeFileSync(path.join(site, 'logo.bin'), Buffer.from([1, 0, 2, 0, 3]));
    fs.writeFileSync(path.join(site, 'big.txt'), 'x'.repeat(600 * 1024));
    // a link that leads out of the folder, to a file and to a folder
    fs.writeFileSync(path.join(home, 'secret.txt'), 'not of the folder\n');
    fs.symlinkSync(path.join(home, 'secret.txt'), path.join(site, 'link.txt'));
    fs.symlinkSync(home, path.join(site, 'out'));
    const ssh = path.join(dir, 'ssh');
    fs.writeFileSync(ssh, FAKE_SSH(home, path.join(dir, 'ssh.log')), { mode: 0o755 });
    const remote = createRemote({ find: async () => ssh, env: async () => ({ PATH: process.env.PATH }) });

    // listed: what git knows and what is new, never what the project ignores
    const listed = await remote.files('dev', site);
    assert.deepEqual(listed, {
      files: [
        '-rf',
        '.gitignore',
        'big.txt',
        'index.html',
        'link.txt',
        'logo.bin',
        'new.txt',
        'out',
        'pages/hours page.md',
        'run.sh',
        'was-big.txt',
      ].sort(),
      more: false,
    });

    // read: as it is now, and as the last commit has it
    assert.deepEqual(await remote.read('dev', site, 'index.html'), {
      path: 'index.html',
      text: '<h1>Open</h1>\n<p>9 to 6 — às nove</p>\n',
      base: '<h1>Open</h1>\n<p>9 to 5</p>\n',
      missing: false,
      binary: false,
      tooLarge: false,
      uncommitted: true, // it differs from its last commit: the change can be taken back
    });
    assert.deepEqual(
      [await remote.read('dev', site, 'new.txt'), await remote.read('dev', site, 'pages/hours page.md')].map((f) => [f.text, f.base]),
      [
        ['new\n', null],
        ['Mon to Fri\n', 'Mon to Fri\n'],
      ],
    );
    assert.equal((await remote.read('dev', site, '-rf')).text, 'a name that starts like an option\n');
    assert.deepEqual(
      [
        await remote.read('dev', site, 'logo.bin'),
        await remote.read('dev', site, 'big.txt'),
        await remote.read('dev', site, 'gone.txt'),
      ].map((f) => [f.text, f.binary, f.tooLarge, f.missing]),
      [
        [null, true, false, false],
        [null, false, true, false],
        [null, false, false, true],
      ],
    );
    // never one outside the folder, by a name or by a link, and never git's own
    await assert.rejects(remote.read('dev', site, '../secret.txt'), /not a file of the folder/);
    await assert.rejects(remote.read('dev', site, '/etc/hosts'), /not a file of the folder/);
    await assert.rejects(remote.read('dev', site, '.git/config'), /not a file of the folder/);
    await assert.rejects(remote.read('dev', site, 'link.txt'), /That is not a file/);
    await assert.rejects(remote.read('dev', site, 'out/secret.txt'), /That is not a file/);
    await assert.rejects(remote.read('dev', site, 'pages'), /That is not a file/);
    // nor git's own through a link that has another name
    fs.symlinkSync(path.join(site, '.git'), path.join(site, 'inner'));
    await assert.rejects(remote.read('dev', site, 'inner/config'), /That is not a file/);
    await assert.rejects(remote.write('dev', site, 'inner/config', 'x'), /no longer there/);
    assert.doesNotMatch(fs.readFileSync(path.join(site, '.git', 'config'), 'utf8'), /^x$/);
    // a committed copy too large to bring here: the file is not called a new one, its change is just not drawn
    const wasBig = await remote.read('dev', site, 'was-big.txt');
    assert.deepEqual([wasBig.text, wasBig.base, wasBig.baseCut, wasBig.tooLarge], ['small now\n', null, true, false]);
    // bytes that did not arrive are never shown as a file with nothing in it (a save would write that back)
    fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(home, 'bin', 'base64'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await assert.rejects(remote.read('dev', site, 'index.html'), /dev did not show that file/);
    fs.rmSync(path.join(home, 'bin', 'base64'));
    assert.equal(fileOf('orkosi-file:\nfile\norkosi-part:now\norkosi-part:end\n').size, null);

    // saved in place: the text is the file's, to the byte, and the file keeps its permissions
    const text = '#!/bin/sh\necho "it\'s $HOME" `date`\n\\ é\n';
    const original = (await remote.read('dev', site, 'run.sh')).text;
    assert.deepEqual(await remote.write('dev', site, 'run.sh', text, original), { path: 'run.sh', saved: true });
    assert.equal(fs.readFileSync(path.join(site, 'run.sh'), 'utf8'), text);
    assert.equal(fs.statSync(path.join(site, 'run.sh')).mode & 0o777, 0o755);
    await assert.rejects(remote.write('dev', site, 'run.sh', 'stale edit', original), { code: 'FILE_CONFLICT' });
    await assert.rejects(remote.write('dev', site, 'run.sh', 'no snapshot'), { code: 'FILE_CONFLICT' });
    assert.equal(fs.readFileSync(path.join(site, 'run.sh'), 'utf8'), text);
    // An unavailable splitting utility cannot truncate the destination.
    fs.writeFileSync(path.join(home, 'bin', 'tail'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await assert.rejects(remote.write('dev', site, 'run.sh', 'not written', text), /did not save/);
    fs.rmSync(path.join(home, 'bin', 'tail'));
    assert.equal(fs.readFileSync(path.join(site, 'run.sh'), 'utf8'), text);
    const hours = 'pages/hours page.md';
    await remote.write('dev', site, hours, '', (await remote.read('dev', site, hours)).text);
    await remote.write('dev', site, hours, 'à bientôt', '');
    await remote.write('dev', site, hours, '', 'à bientôt');
    assert.equal(fs.readFileSync(path.join(site, 'pages', 'hours page.md'), 'utf8'), '');
    // only a file that is there, and never through a link out of the folder
    await assert.rejects(remote.write('dev', site, 'gone.txt', 'x'), /no longer there/);
    await assert.rejects(remote.write('dev', site, 'link.txt', 'x'), /no longer there/);
    await assert.rejects(remote.write('dev', site, 'out/secret.txt', 'x'), /no longer there/);
    await assert.rejects(remote.write('dev', site, '.git/config', 'x'), /not a file of the folder/);
    await assert.rejects(remote.write('dev', site, 'new.txt', 'x'.repeat(600 * 1024)), /too large/);
    assert.equal(fs.readFileSync(path.join(home, 'secret.txt'), 'utf8'), 'not of the folder\n');
    assert.equal(fs.existsSync(path.join(site, 'gone.txt')), false);
    await assert.rejects(remote.files('locked', site), /ssh could not reach locked/);
    // a connection that drops half way through a save leaves the file there as it was
    const cut = path.join(dir, 'ssh-cut');
    fs.writeFileSync(cut, FAKE_SSH(home, path.join(dir, 'ssh.log')).replace('exec "/bin/sh" -c "$*"', 'head -c 5 | "/bin/sh" -c "$*"'), {
      mode: 0o755,
    });
    assert.match(fs.readFileSync(cut, 'utf8'), /head -c 5 \|/);
    const dropped = createRemote({ find: async () => cut, env: async () => ({ PATH: process.env.PATH }) });
    await assert.rejects(
      dropped.write('dev', site, 'run.sh', 'only the first five bytes of this arrive\n', text),
      /Not all of the file reached dev, so it is there as it was/,
    );
    assert.equal(fs.readFileSync(path.join(site, 'run.sh'), 'utf8'), text);
    // a folder that is no longer there: a file of the same name in the home folder is never the one written or shown
    fs.writeFileSync(path.join(home, 'run.sh'), 'the one of the home folder\n');
    await assert.rejects(remote.write('dev', path.join(home, 'code', 'moved away'), 'run.sh', 'x'), /no longer there/);
    await assert.rejects(remote.read('dev', path.join(home, 'code', 'moved away'), 'run.sh'), /did not show that file/);
    assert.equal(fs.readFileSync(path.join(home, 'run.sh'), 'utf8'), 'the one of the home folder\n');

    // words looked for there: in what git knows and what is new, either case, never in what the project ignores
    assert.deepEqual(await remote.search('dev', site, 'ÀS NOVE'.toLowerCase()), [
      { path: 'index.html', line: 2, text: '<p>9 to 6 — às nove</p>' },
    ]);
    assert.deepEqual(
      (await remote.search('dev', site, 'NEW')).map((f) => `${f.path}:${f.line}`),
      ['new.txt:1'],
    );
    assert.deepEqual(await remote.search('dev', site, 'ignored'), []);
    assert.deepEqual(await remote.search('dev', site, "it's $HOME"), [{ path: 'run.sh', line: 2, text: 'echo "it\'s $HOME" `date`' }]);
    assert.deepEqual(await remote.search('dev', site, 'x'), [], 'one letter is not looked for');
    assert.deepEqual(await remote.search('dev', site, 'starts like an option'), [
      { path: '-rf', line: 1, text: 'a name that starts like an option' },
    ]);
    await assert.rejects(remote.search('locked', site, 'open'), /ssh could not reach locked/);

    // a change taken back there: a file of the last commit returns to it, a new one is removed, nothing else moves
    assert.deepEqual(await remote.discard('dev', site, 'index.html'), { path: 'index.html', discarded: true });
    assert.equal(fs.readFileSync(path.join(site, 'index.html'), 'utf8'), '<h1>Open</h1>\n<p>9 to 5</p>\n');
    assert.equal((await remote.read('dev', site, 'index.html')).uncommitted, false);
    assert.deepEqual(await remote.discard('dev', site, 'index.html'), { path: 'index.html', discarded: false });
    assert.deepEqual(await remote.discard('dev', site, 'new.txt'), { path: 'new.txt', discarded: true });
    assert.equal(fs.existsSync(path.join(site, 'new.txt')), false);
    assert.deepEqual(await remote.discard('dev', site, '-rf'), { path: '-rf', discarded: true });
    assert.equal(fs.existsSync(path.join(site, '-rf')), false);
    git('add', 'run.sh'); // (a change already staged is taken back too)
    assert.deepEqual(await remote.discard('dev', site, 'run.sh'), { path: 'run.sh', discarded: true });
    assert.equal(fs.readFileSync(path.join(site, 'run.sh'), 'utf8'), '#!/bin/sh\necho hi\n');
    assert.equal(git('status', '--porcelain', '--', 'run.sh'), '');
    await assert.rejects(remote.discard('dev', site, 'out/secret.txt'), /not a file of the folder/);
    await assert.rejects(remote.discard('dev', site, '../secret.txt'), /not a file of the folder/);
    await assert.rejects(remote.discard('dev', site, '.git/config'), /not a file of the folder/);
    assert.equal(fs.readFileSync(path.join(home, 'secret.txt'), 'utf8'), 'not of the folder\n');
    assert.equal(fs.existsSync(path.join(site, 'pages', 'hours page.md')), true);

    // a folder that is no repository: every file of it, and none of git's own
    const plain = path.join(home, 'notes');
    fs.mkdirSync(path.join(plain, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(plain, 'a.txt'), 'a\n');
    fs.writeFileSync(path.join(plain, 'sub', 'b.txt'), 'b\n');
    assert.deepEqual((await remote.files('dev', plain)).files, ['a.txt', 'sub/b.txt']);
    assert.deepEqual(
      [(await remote.read('dev', plain, 'sub/b.txt')).text, (await remote.read('dev', plain, 'sub/b.txt')).base],
      ['b\n', null],
    );
    assert.deepEqual(await remote.search('dev', plain, 'b'.repeat(1) + '\n'), []);
    fs.writeFileSync(path.join(plain, 'sub', 'b.txt'), 'bread and butter\n');
    assert.deepEqual(await remote.search('dev', plain, 'BUTTER'), [{ path: 'sub/b.txt', line: 1, text: 'bread and butter' }]);
    await assert.rejects(remote.discard('dev', plain, 'a.txt'), /no history to return to/);
    assert.equal(fs.existsSync(path.join(plain, 'a.txt')), true);
    fs.rmSync(dir, { recursive: true, force: true });
  },
);

test('a login shell there that is not a POSIX one still only has to start sh; fish starts a tool in its own words', needsSh, async () => {
  const dir = tmp();
  const home = path.join(dir, 'their-home');
  const site = path.join(home, 'code', "ana's site");
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.mkdirSync(site, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'trunk'], { cwd: site });
  fs.writeFileSync(path.join(site, 'new.txt'), 'one\n');
  fs.writeFileSync(path.join(home, 'bin', 'claude'), '#!/bin/sh\necho "REMOTE TOOL in $(pwd) got $# arguments: $*"\n', { mode: 0o755 });
  const message = "Don't `stop`; $HOME \\ done";

  // tcsh reads `${SHELL:-x}`, `{ …; }` and `"$@"` as errors: it is only ever given `sh -c '…'`
  const tcsh = ['/bin/tcsh', '/usr/bin/tcsh', '/bin/csh'].find((file) => fs.existsSync(file));
  if (tcsh) {
    const ssh = path.join(dir, 'ssh-tcsh');
    fs.writeFileSync(ssh, FAKE_SSH(home, path.join(dir, 'ssh.log'), tcsh), { mode: 0o755 });
    const remote = createRemote({ find: async () => ssh, env: async () => ({ PATH: process.env.PATH }) });
    assert.deepEqual(await remote.check('dev', "~/code/ana's site"), { host: 'dev', dir: site, branch: 'trunk' });
    assert.deepEqual(await remote.tools('dev', ['codex', 'claude']), ['claude']);
    assert.deepEqual(
      (await remote.changes('dev', site)).files.map((f) => f.path),
      ['new.txt'],
    );
    assert.match((await remote.diff('dev', site, 'new.txt', true)).text, /\+one/);
    const tool = await remote.tool('dev', site, 'claude', ['--', message]);
    const said = execFileSync(tool.file, tool.args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    assert.ok(said.includes(`REMOTE TOOL in ${site} got 2 arguments: -- ${message}`), said);
  }

  // fish (a stand-in that says what it was given): asked with "$argv", its own word for the arguments
  const fish = path.join(home, 'bin', 'fish');
  fs.writeFileSync(fish, '#!/bin/sh\nfor a in "$@"; do echo "FISH<$a>"; done\n', { mode: 0o755 });
  const ssh = path.join(dir, 'ssh-fish');
  // sshd would have fish read `sh -c '…'`; here sh reads it, with fish named as the person's shell
  fs.writeFileSync(ssh, FAKE_SSH(home, path.join(dir, 'ssh.log')).replace('SHELL="/bin/sh"', `SHELL="${fish}"`), { mode: 0o755 });
  const remote = createRemote({ find: async () => ssh, env: async () => ({ PATH: process.env.PATH }) });
  const tool = await remote.tool('dev', site, 'claude', ['--', message]);
  assert.deepEqual(
    execFileSync(tool.file, tool.args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n')
      .filter((l) => l.startsWith('FISH')),
    ['FISH<-lic>', 'FISH<exec $argv>', 'FISH<claude>', 'FISH<-->', `FISH<${message}>`],
  );
});

test('a folder on another computer never has git run for it here, and two of one name are two places', async () => {
  const dir = tmp();
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  // the worst case: the place the app keeps its folders in is inside a repository of the person
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'theirs.txt'), 'not the app’s to list\n');
  const workspaces = createWorkspaces({ api: {}, git: createGit({ env: async () => process.env }), store, envId: () => 'dev' });
  const one = workspaces.addRemote({ host: 'dev', dir: '/srv/site', branch: 'main', tools: [] });
  const two = workspaces.addRemote({ host: 'dev', dir: '/home/ana/site', branch: 'main', tools: [] });
  assert.notEqual(one.dir, two.dir);
  assert.deepEqual(await workspaces.status(one.id), { remote: true, files: [], ahead: 0, commits: [] });
  for (const refused of [
    () => workspaces.commit({ id: one.id, message: 'x' }),
    () => workspaces.push(one.id),
    () => workspaces.update(one.id),
    () => workspaces.addWorktree({ fromId: one.id, branch: 'feat/x' }),
  ]) {
    await assert.rejects(async () => refused(), /This folder is on dev: work on it in a terminal there\./);
  }
  await workspaces.remove(one.id);
  assert.deepEqual([fs.existsSync(one.dir), fs.existsSync(two.dir)], [false, true], 'removing one leaves the other its place');
});

test('forgetting an SSH folder retries a closing terminal but leaves a nonempty local folder alone', async (t) => {
  const dir = tmp();
  const store = createStore({ dir: path.join(dir, 'profile') });
  store.set({ workspaceRoot: path.join(dir, 'workspaces') });
  const workspaces = createWorkspaces({ api: {}, git: {}, store, envId: () => 'dev' });
  const empty = workspaces.addRemote({ host: 'dev', dir: '/srv/empty' });
  const kept = workspaces.addRemote({ host: 'dev', dir: '/srv/kept' });
  const note = path.join(kept.dir, 'notes.txt');
  fs.writeFileSync(note, 'unfinished');
  const rmdir = fs.promises.rmdir.bind(fs.promises);
  let attempts = 0;
  t.mock.method(fs.promises, 'rmdir', async (folder) => {
    if (folder === empty.dir && ++attempts === 1) throw Object.assign(new Error('still closing'), { code: 'EPERM' });
    return rmdir(folder);
  });
  await workspaces.remove(empty.id, { dry: true });
  assert.equal(attempts, 0);
  await workspaces.remove(empty.id);
  assert.equal(attempts, 2);
  assert.equal(fs.existsSync(empty.dir), false);
  await workspaces.remove(kept.id);
  assert.equal(fs.readFileSync(note, 'utf8'), 'unfinished');
  assert.equal(workspaces.list().length, 0);
});
