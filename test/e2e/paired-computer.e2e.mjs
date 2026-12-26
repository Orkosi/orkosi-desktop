import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { signedIn } from './orkosi-helper.mjs';

test('Security shares only the chosen local folder and requires approval before a test can run', async () => {
  const run = await signedIn({ name: 'pair' });
  const { shell, app, dir, standIn } = run;
  const repo = path.join(dir, 'orchard');
  fs.mkdirSync(repo);
  execFileSync('git', ['init', '-q', '-b', 'fruit'], { cwd: repo });
  const pidFile = path.join(repo, 'test.pid');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'orchard', scripts: { test: 'node pulse.js' } }));
  fs.writeFileSync(
    path.join(repo, 'pulse.js'),
    "const fs=require('node:fs');fs.writeFileSync('pending.pid',String(process.pid));fs.renameSync('pending.pid','test.pid');setTimeout(()=>{},25000);",
  );
  const peer = { state: 'waiting', device: 'Mobile', expiresAt: new Date(Date.now() + 90000).toISOString() };
  const seen = [];
  // Delay one background status reply while a user clicks exactly once. Permit
  // local Stop to complete before the network recovers.
  let nextPoll;
  async function duringPoll(label, check) {
    const gate = Promise.withResolvers();
    const held = Promise.withResolvers();
    nextPoll = () => {
      held.resolve();
      return gate.promise;
    };
    const timer = setTimeout(() => held.reject(new Error('Missing poll')), 10000);
    try {
      await held.promise;
      await shell.getByRole('button', { name: label, exact: true }).click({ timeout: 2000 });
      await check?.();
    } finally {
      clearTimeout(timer);
      gate.resolve();
    }
  }
  standIn.api.state.pairedPeer = async (body) => {
    if (body.op === 'poll' && nextPoll) {
      const hold = nextPoll;
      nextPoll = null;
      await hold();
    }
    seen.push(body.op);
    if (body.op === 'start') return { data: { token: 'host-token', code: 'ABCD1234EFGH', expiresAt: peer.expiresAt } };
    assert.equal(body.token, 'host-token');
    if (body.op === 'disconnect' && seen.filter((op) => op === 'disconnect').length === 1) return [503, { error: { message: 'Offline' } }];
    if (body.op === 'approve') peer.state = 'connected';
    if (body.op === 'poll') return { data: peer };
    if (body.op === 'claim') {
      const { action, chat, text } = peer.request;
      return { data: { action, ...(chat ? { chat } : {}), ...(text !== undefined ? { text } : {}) } };
    }
    if (body.op === 'finish') {
      peer.text = body.text;
      peer.chats = body.chats;
      peer.request = null;
    }
    return { data: { ok: true } };
  };
  try {
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    const ws = await shell.evaluate(() => window.desktop.invoke('ws:add-folder'));
    assert.equal(ws.ok, true);
    await run.open('g-settings', 'settings:security');
    await shell.selectOption('[aria-label="Local Git folder"]', ws.value.id);
    await shell.click('text=Create pairing code');
    await shell.waitForSelector('text=ABCD 1234 EFGH');
    peer.state = 'pending';
    await shell.waitForSelector('text=Approve connection');
    await run.shot('pair-approval');
    assert.doesNotMatch(await shell.innerText('.ok-place'), /ABCD 1234 EFGH|host-token/);
    peer.request = { id: 'one', action: 'status' };
    await duringPoll('Approve connection');
    await shell.waitForSelector('text=Last request');
    assert.match(peer.text, /fruit/);
    // the conversations of the folder: none is open here, so none waits; an answer is refused while the switch is
    // off (as it is by default), and once the person turns it on only a conversation of the folder could take one
    const answered = async (words) => {
      for (let i = 0; i < 100 && !(peer.text || '').includes(words); i++) await new Promise((r) => setTimeout(r, 100));
      assert.match(peer.text, new RegExp(words));
    };
    const allow = shell.getByRole('switch', { name: 'Allow answers from paired devices' });
    assert.equal(await allow.isChecked(), false);
    peer.request = { id: 'list', action: 'chats.list' };
    await answered('No conversation waits for you');
    assert.deepEqual(peer.chats, []);
    await shell.waitForSelector('text=Waiting conversations');
    peer.request = { id: 'off', action: 'chat.reply', chat: 'chat-1', text: 'Blue, please.' };
    await answered('off on the computer');
    // (the switch is drawn by its track; the person taps its words)
    await shell.getByText('Allow answers from paired devices', { exact: true }).click();
    await shell.waitForFunction(() => document.querySelector('[role="switch"]')?.checked === true, null, { timeout: 5000 });
    assert.equal(await allow.isChecked(), true);
    peer.request = { id: 'on', action: 'chat.reply', chat: 'chat-1', text: 'Blue, please.' };
    await answered('not on the shared folder');
    await run.shot('pair-answers');
    peer.request = { id: 'two', action: 'test' };
    await shell.waitForSelector('text=Run tests and share output');
    assert.equal(seen.filter((op) => op === 'claim').length, 4);
    await run.shot('pair-test');
    await duringPoll('Decline');
    await shell.waitForSelector('text=Test request');
    assert.match(peer.text, /declined/);
    assert(!fs.existsSync(pidFile), 'a declined test must never run');
    peer.request = { id: 'three', action: 'test' };
    await shell.waitForSelector('text=Run tests and share output');
    await duringPoll('Run tests and share output');
    const stop = shell.getByRole('button', { name: 'Stop tests', exact: true });
    await stop.waitFor({ timeout: 10000 });
    for (let i = 0; i < 100 && !fs.existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50));
    assert(fs.existsSync(pidFile), 'project test began');
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    assert(pid > 0);
    process.kill(pid, 0);
    await duringPoll('Stop tests', async () => {
      await shell.waitForFunction(
        () =>
          !document.querySelector('.pair-path') ||
          (!document.querySelector('.ok-place').innerText.includes('Stopping tests') &&
            !document.querySelector('.ok-place').innerText.includes('Stop tests')),
        null,
        { timeout: 4500 },
      );
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
      assert.equal(await shell.locator('.pair-path').count(), 1);
    });
    assert.equal(seen.filter((op) => op === 'approve').length, 1);
    assert.equal(seen.filter((op) => op === 'claim').length, 6);
    await shell.locator('.ok-place button:text-is("Disconnect")').click();
    await shell.waitForSelector('text=Create pairing code');
    for (let i = 0; i < 30 && !seen.includes('disconnect'); i++) await new Promise((r) => setTimeout(r, 50));
    await shell.waitForSelector('button:enabled:text-is("Create pairing code")');
    assert.equal(seen.at(-1), 'disconnect');
    assert.equal(seen.filter((op) => op === 'disconnect').length, 2);
    run.clean();
  } finally {
    await run.done();
  }
});
