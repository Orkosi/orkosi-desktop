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
  const peer = { state: 'waiting', device: 'Mobile', expiresAt: new Date(Date.now() + 90000).toISOString() };
  const seen = [];
  standIn.api.state.pairedPeer = (body) => {
    seen.push(body.op);
    if (body.op === 'start') return { data: { token: 'host-token', code: 'ABCD1234EFGH', expiresAt: peer.expiresAt } };
    assert.equal(body.token, 'host-token');
    if (body.op === 'approve') peer.state = 'connected';
    if (body.op === 'poll') return { data: peer };
    if (body.op === 'claim') return { data: { action: peer.request.action } };
    if (body.op === 'finish') {
      peer.text = body.text;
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
    await shell.click('text=Approve connection');
    await shell.waitForSelector('text=Last request');
    assert.match(peer.text, /fruit/);
    peer.request = { id: 'two', action: 'test' };
    await shell.waitForSelector('text=Run tests and share output');
    assert.equal(seen.filter((op) => op === 'claim').length, 1);
    await run.shot('pair-test');
    await shell.click('text=Decline');
    await shell.waitForSelector('text=Test request');
    assert.match(peer.text, /declined/);
    await shell.locator('.ok-place button:text-is("Disconnect")').click();
    await shell.waitForSelector('text=Create pairing code');
    for (let i = 0; i < 30 && !seen.includes('disconnect'); i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(seen.at(-1), 'disconnect');
    run.clean();
  } finally {
    await run.done();
  }
});
