import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, close, hostGone, removeFixture, root } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { signInFixture } from './orkosi-helper.mjs';

const session = '86dfe62a-6e9a-4277-9c44-cf23ed5d1152';
const fixture = (delay) => `
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {writeCursorStore} = require(${JSON.stringify(path.join(root, 'test/transcripts/make-stores.js'))});
const args = process.argv.slice(2);
if (!args.includes('--')) process.exit(0);
const cwd = process.cwd();
const log = path.join(__dirname,'turns.json');
const turns = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log)) : [];
turns.push({args,cwd,taskAccess:Boolean(process.env.ORKOSI_TASK_ACCESS),id:process.env.ORKOSI_TERMINAL_ID,branch:require('node:child_process').execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim(),at:Date.now()});
fs.writeFileSync(log, JSON.stringify(turns));
if (turns.length === 1) {
  for (const name of ['hours','menu','contact','home']) fs.writeFileSync(name+'.md','Cafe hours');
  process.exit(1);
}
// Fail after the old startup grace period, as a slow Windows launch can.
if (turns.length === 2) {
  setTimeout(() => process.exit(1), ${delay});
  return;
}
const dir = path.join(__dirname,'records','chats',crypto.createHash('md5').update(cwd).digest('hex'),'${session}');
const messages = turns.slice(2).flatMap(({args},index) => [
  {role:'user',content:'<user_query>'+args.at(-1)+'</user_query>'},
  {role:'assistant',id:'reply-'+index,content:[{type:'text',text:index ? 'Saturday hours added.' : 'The heading is ready.'}]}
]);
writeCursorStore(dir,{cwd,createdAtMs:turns[2].at,messages});
`;

test('one-shot Cursor restarts in the same task and then resumes its precise store', { timeout: 90000 }, () => checkRestart(0));
test('a delayed Cursor failure preserves the draft and allows exact resume after retry', { timeout: 90000 }, () => checkRestart(1100));

async function checkRestart(delay) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-ended-'));
  const bin = path.join(dir, 'bin');
  const userData = path.join(dir, 'profile');
  fs.mkdirSync(bin);
  fs.mkdirSync(userData);
  fs.writeFileSync(
    path.join(userData, 'settings.json'),
    JSON.stringify({ tab: 'build', folderChoices: { 'custom:501': { agent: 'cursor', model: 'auto' } } }),
  );
  fs.writeFileSync(path.join(dir, 'cursor.cjs'), fixture(delay));
  fs.writeFileSync(
    path.join(bin, 'cursor-agent'),
    `#!/bin/sh
case "$1" in
--help) echo "Usage: cursor-agent --continue --resume"; exit 0;;
--version) echo "cursor-agent 9.9.9"; exit 0;;
--list-models) echo "auto - Auto"; exit 0;;
esac
exec node "$(dirname "$0")/../cursor.cjs" "$@"
`,
    { mode: 0o755 },
  );
  const stand = await startStandIn({ dir });
  const { app, shell } = await launch({
    account: true,
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: stand.origin,
      ORKOSI_DESKTOP_TOOL_PATH: bin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_CURSOR_HOME: path.join(dir, 'records'),
    },
  });
  const turns = () => JSON.parse(fs.readFileSync(path.join(dir, 'turns.json')));
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    await shell.locator('.rail-scroll').evaluate((el) => {
      el.scrollTop = 0;
    });
    await shell.screenshot({ path: path.join(process.env.SHOTS, name + '.png'), scale: 'css' });
  };
  const chat = shell.locator('.chat:not([hidden])');
  const box = chat.locator('textarea.chat-input');
  const sent = () => shell.waitForFunction(() => document.querySelector('.chat-input')?.value === '');
  try {
    shell.setDefaultTimeout(12000);
    await signInFixture(shell);
    await shell.locator('.rail [data-task="501"] .task-take').click();
    await chat.getByText(/starts a new Cursor Agent conversation/).waitFor();
    assert.equal(await box.isEnabled(), true);
    assert.doesNotMatch(await chat.innerText(), /appears here once|session has ended/);
    const [ws, original] = await shell.evaluate(async () => [
      (await window.desktop.invoke('ws:list')).value[0],
      (await window.desktop.invoke('term:list')).value[0],
    ]);
    assert.equal(ws.product, 'harbor-cafe');
    assert.equal(ws.taskId, 501);
    assert.equal(original.running, false);
    const status = await shell.evaluate(async (id) => (await window.desktop.invoke('ws:status', id)).value, ws.id);
    assert.equal(status.files.length, 4);
    await chat.getByText('Hand back', { exact: true }).waitFor();
    await chat.locator('.ws-changes').filter({ hasText: '4' }).waitFor();
    await box.click();
    await box.pressSequentially('Add a heading');
    await box.press('Shift+Enter');
    await box.pressSequentially('Keep the hours');
    const message = 'Add a heading\nKeep the hours';
    assert.equal(await box.inputValue(), message);
    assert.equal(turns().length, 1);
    await shot('ended');
    await box.press('Enter');
    await shell.getByText(/The tool could not restart/).waitFor();
    assert.equal(await box.inputValue(), message);
    assert.equal(turns().length, 2);
    assert.deepEqual(turns()[1].args, ['--model', 'auto', '--', message]);
    assert.equal(await chat.locator('.chat-msg.is-pending').count(), 0);
    await shot('retry');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByText('The heading is ready.').waitFor();
    await sent();
    await chat.getByText(/resume this Cursor Agent conversation/).waitFor();
    const current = await shell.evaluate(async () => (await window.desktop.invoke('term:list')).value[0]);
    const request = {
      id: original.id,
      workspaceId: ws.id,
      product: ws.product,
      revision: ws.revision,
      startedAt: current.startedAt,
      text: 'Do not run',
      session,
    };
    for (const wrong of [{ product: 'quay-books' }, { revision: 'retaken' }, { session: 'unrelated' }, { startedAt: original.startedAt }]) {
      const result = await shell.evaluate((data) => window.desktop.invoke('chat:restart', data), { ...request, ...wrong });
      assert.equal(result.ok, false);
    }
    await box.pressSequentially('Add Saturday hours');
    await box.press('Enter');
    await box.press('Enter');
    await chat.getByText('Saturday hours added.').waitFor();
    await chat.getByText(/resume this Cursor Agent conversation/).waitFor();
    await sent();
    await chat.getByText('The heading is ready.').waitFor();
    await shell.getByText(/The tool could not restart/).waitFor({ state: 'hidden' });
    await shot('resumed');
    const calls = turns();
    assert.equal(calls.length, 4);
    for (const entry of calls) {
      assert.equal(entry.taskAccess, true, 'each launch receives access to the active task');
      assert.equal(entry.id, original.id);
      assert.equal(entry.branch, ws.branch);
      assert.equal(fs.realpathSync(entry.cwd), fs.realpathSync(ws.dir));
    }
    assert.deepEqual(calls[2].args, ['--model', 'auto', '--', message]);
    assert.deepEqual(calls[3].args, ['--model', 'auto', '--resume', session, '--', 'Add Saturday hours']);
    await shell.click('.rail button.nav-product');
    await shell.locator('.ok-menu-row').filter({ hasText: 'Quay Books' }).click();
    await shell.waitForSelector('.agent-group[data-name="Quay Books"]');
    assert.equal(await chat.count(), 0);
    assert.doesNotMatch(await shell.innerText('.nav-work'), /opening hours/);
    await shell.click('.rail button.nav-product');
    await shell.locator('.ok-menu-row').filter({ hasText: 'Harbor Cafe' }).click();
    await shell.locator('.ws-row[data-state]').filter({ hasText: 'harbor-cafe' }).first().click();
    await chat.getByText('Saturday hours added.').waitFor();
    await chat.getByText(/resume this Cursor Agent conversation/).waitFor();
    await chat.getByText('Hand back', { exact: true }).click();
    await shell.waitForSelector('.dialog');
    assert.equal(turns().length, 4);
  } finally {
    await close(app);
    await stand.close();
    assert.ok(await hostGone(userData));
    removeFixture(dir);
  }
}
