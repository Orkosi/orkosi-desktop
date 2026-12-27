'use strict';

// Standalone dev ASAR entry. Never included in the distributable Desktop app.
const { app, BrowserWindow, session } = require('electron');
const process = require('node:process');
const console = require('node:console');
const { setImmediate } = require('node:timers/promises');
const { DatabaseSync } = require('node:sqlite');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const { isolatedPreflight } = require('./src/main/local-isolation');
const { buildLedger } = require('./src/main/build-ledger');
const { offlineBuild } = require('./src/main/offline-build');

assert.ok(app.getAppPath().endsWith('/app.asar'));
assert.equal(process.platform, 'darwin');
assert.equal(app.commandLine.hasSwitch('no-sandbox'), false);
assert.equal(app.commandLine.hasSwitch('disable-renderer-sandbox'), false);
const stage = (name) => console.log('STAGE', name, Math.round(process.uptime() * 1000));
stage('entry');
app.enableSandbox();
app.on('web-contents-created', (_, page) => {
  for (const event of ['did-start-loading', 'dom-ready', 'did-finish-load', 'did-fail-load', 'render-process-gone'])
    page.once(event, () => stage(event));
});
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    stage('ready');
    // Let the native ready callback return before creating the first isolated window.
    await setImmediate();
    const dir = process.cwd();
    const db = new DatabaseSync(path.join(dir, 'build.db'));
    try {
      const lease = buildLedger(db)('demo');
      let count = 0;
      const inspect = (pid) => {
        stage('inspect');
        count++;
        const canaries = ['project/index.html', 'sibling', 'sibling/canary', 'project/link', 'private/history', 'private/mcp'].map((p) =>
          path.join(dir, p),
        );
        return (
          execFileSync('/usr/bin/python3', [path.join(dir, 'check.py'), String(pid), ...canaries], { encoding: 'utf8' }).trim() ===
          'verified'
        );
      };
      const resume = process.argv.includes('--resume-test');
      const input = (resume ? 'Updated ' : '') + 'Hello 👩🏽‍💻 <script>demo</script>';
      async function build(operation, verify = inspect) {
        stage(operation);
        const snapshot = await isolatedPreflight({
          entries: [{ kind: 'file', path: 'index.html', text: input }],
          request: {
            tool: { id: 'codex', path: '/synthetic/fake' },
            model: 'synthetic',
            mode: 'local',
            provider: 'openai',
            fallback: false,
            envNames: ['PATH'],
          },
          run: async () => ({ code: 0, stdout: 'Logged in using ChatGPT' }),
          verify: (route, status) => ({
            ...route,
            ...status,
            plan: 'pro',
            billing: 'included',
            paidUsageDisabled: true,
            overridesDisabled: true,
            stopAtLimit: true,
            expiresAt: Date.now() + 10000,
          }),
        });
        try {
          return await offlineBuild({ BrowserWindow, session, lease, operation, snapshot, inspect: verify });
        } finally {
          assert.throws(() => snapshot.access({ op: 'read', path: 'index.html' }));
        }
      }
      if (resume) {
        assert.match(db.prepare("SELECT output FROM build_claims WHERE operation='initial'").get().output, /Hello/);
        await assert.rejects(build('initial'), /replay/);
        await assert.rejects(build('unverified'), /replay/);
        assert.equal(count, 0);
      } else
        await assert.rejects(
          build('unverified', () => ({ allowed: true })),
          /unverified/,
        );
      const operation = resume ? 'resume' : 'initial';
      const expected = '<!doctype html><h1>' + (resume ? 'Updated ' : '') + 'Hello 👩🏽‍💻 &lt;script&gt;demo&lt;/script&gt;</h1>';
      assert.equal(await build(operation), expected);
      assert.equal(db.prepare('SELECT output FROM build_claims WHERE operation=?').get(operation).output, expected);
      await assert.rejects(build(operation), /replay/);
      await assert.rejects(
        build('revoke-' + operation, (pid) => {
          inspect(pid);
          lease.close();
          return true;
        }),
        /revoked/,
      );
      assert.equal(db.prepare('SELECT output FROM build_claims WHERE operation=?').get('revoke-' + operation).output, null);
      await assert.rejects(build('after'), /revoked/);
      assert.equal(count, 2);
      console.log('PASS', operation, 'isolated synthetic build, OS checks, replay, revocation');
    } finally {
      db.close();
    }
  })
  .then(
    () => app.exit(0),
    (err) => {
      console.error(err);
      app.exit(1);
    },
  );
