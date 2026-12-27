// A deterministic tool builds a working site from the task, then acts on a second message.
// The server stays on the same origin across an Electron restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { repositoryFolder } from '../../src/main/task-repository.js';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { signInFixture } from './orkosi-helper.mjs';

const tool = `#!/bin/sh
set -e
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
if [ "$1" = "--help" ]; then printf 'Usage: claude [options]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  --settings <f>  settings\\n  --strict-mcp-config  strict\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n'; exit 0; fi
grep -q 'Build an issue tracker' .orkosi/TASK.md
for arg in "$@"; do case "$arg" in *mcp-*.json) grep -q orkosi "$arg" && echo 'MCP configured';; esac; done
cat > tracker.html <<'HTML'
<!doctype html><title>Issues</title><h1>Issues</h1>
<form><input aria-label="Issue" required><button>Add</button></form><ul></ul>
<script>
const issues = JSON.parse(localStorage.issues || '[]');
const input = document.querySelector('input');
document.querySelector('form').onsubmit = event => {
  event.preventDefault();
  issues.push({ title: input.value, closed: false });
  input.value = '';
  render();
};
function render() {
  const list = document.querySelector('ul');
  list.replaceChildren();
  for (const issue of issues) {
    const row = document.createElement('li');
    const toggle = document.createElement('button');
    toggle.textContent = issue.closed ? 'Reopen' : 'Close';
    toggle.onclick = () => { issue.closed = !issue.closed; render(); };
    row.append(issue.title, toggle);
    list.append(row);
  }
  localStorage.issues = JSON.stringify(issues);
}
render();
</script>
HTML
commit() {
  git add tracker.html
  git -c user.name=Tool -c user.email=tool@example.test commit -q -m "$1"
}
commit 'Build issue tracker'
echo 'TRACKER READY'
read -r request
[ "$request" = 'Rename to Team issues' ]
sed 's/<h1>Issues/<h1>Team issues/' tracker.html > edited
mv edited tracker.html
commit 'Rename heading'
echo 'HEADING UPDATED'
`;

const serve = `const server = require('node:http').createServer((req, res) => {
  res.setHeader('content-type','text/html');
  res.end(require('node:fs').readFileSync('tracker.html'));
});
server.listen(0,'127.0.0.1',() => console.log(server.address().port));`;

test(
  'new product, local build, iterative edit, preview data after restart and hand-back',
  { skip: process.platform === 'win32', timeout: 120000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-tracker-')));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), tool, { mode: 0o755 });
    const stand = await startStandIn({ dir });
    const workspaces = path.join(dir, 'workspaces');
    const fixture = {
      userData: path.join(dir, 'profile'),
      account: true,
      env: { ORKOSI_DESKTOP_ORIGIN: stand.origin, ORKOSI_DESKTOP_WORKSPACES: workspaces, ORKOSI_DESKTOP_TOOL_PATH: bin },
    };
    let run = await launch(fixture);
    let site;
    const open = async () => {
      await run.shell.click('.side-tabs [role=tab]:has-text("Ports")');
      const opened = run.app.waitForEvent('window');
      await run.shell.click('.port-open');
      return opened;
    };
    const row = '.rail .ws-row:has-text("Build an issue tracker")';
    try {
      const { shell } = run;
      await signInFixture(shell);
      await shell.waitForSelector('.rail .task-line');
      await shell.click('.rail .nav-product');
      await shell.click('.ok-menu [role=menuitem]:has-text("New product")');
      await shell.getByRole('button', { name: /Describe it in one sentence/ }).click();
      await shell.getByLabel('In your own words').fill('Build an issue tracker for a small team to log and close bugs.');
      await shell.getByRole('button', { name: 'Continue', exact: true }).click();
      await shell.getByLabel('Name', { exact: true }).fill('Tracker');
      await shell.getByLabel('Description').fill('Create, close and reopen issues in a shared list.');
      await shell.getByRole('button', { name: 'Start building', exact: true }).click();
      await shell.locator('.dialog').getByRole('button', { name: 'Start building', exact: true }).click();
      await shell.getByText('Tracker is being set up.').first().waitFor();
      await shell.click('.rail .nav-product');
      await shell.click('.ok-menu [role=menuitemradio]:has-text("Tracker")');
      await shell.waitForSelector('.rail .nav-product:has-text("Tracker")');
      await shell.click('.rail .nav-actions >> text=New task');
      await shell.fill('[aria-label="Title of the task"]', 'Build an issue tracker');
      await shell.check('[aria-label="New task"] input[type=radio][value=here]');
      await shell.click('[aria-label="New task"] button:has-text("Create and build here")');
      await shell.waitForSelector(row);
      const task = stand.tasks.at(-1);
      assert.equal(task.product_slug, 'tracker');
      const folder = path.join(workspaces, 'custom', repositoryFolder('harbor-cafe', stand.bare), 'task-' + task.id);
      await shell.waitForFunction(() => window.orkosiScreens().some((t) => t.includes('TRACKER READY') && t.includes('MCP configured')));
      site = spawn(process.execPath, ['-e', serve], { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] });
      await once(site.stdout, 'data');
      let preview = await open();
      await preview.fill('input', 'Broken filter');
      await preview.click('button:text("Add")');
      await preview.click('button:text("Close")');
      await preview.waitForSelector('li:has-text("Broken filter") button:text("Reopen")');
      await shell.bringToFront();
      await shell.click('.term-pane:not([hidden]) .term-host');
      await shell.keyboard.type('Rename to Team issues\n');
      await shell.waitForFunction(() => window.orkosiScreens().some((t) => t.includes('HEADING UPDATED')));
      await preview.reload();
      await preview.waitForSelector('h1:text("Team issues")');
      await preview.close();
      await close(run.app);
      run = await launch(fixture);
      await run.shell.click(row);
      preview = await open();
      await preview.waitForSelector('li:has-text("Broken filter") button:text("Reopen")');
      await preview.click('button:text("Reopen")');
      await preview.waitForSelector('li button:text("Close")');
      await preview.close();
      await run.shell.click('.ws .ws-actions >> text=Hand back');
      await run.shell.fill('.dialog textarea', 'Added issue tracking and updated the heading.');
      await run.shell.click('.dialog >> text=Hand back');
      await run.shell.waitForSelector('.ws .chip-ok');
      assert.match(
        execFileSync('git', ['show', 'refs/heads/own/task-' + task.id + ':tracker.html'], { cwd: stand.bare, encoding: 'utf8' }),
        /<h1>Team issues/,
      );
    } finally {
      if (site?.pid && site.exitCode === null) site.kill();
      await close(run.app);
      await stand.close();
      removeFixture(dir);
    }
  },
);
