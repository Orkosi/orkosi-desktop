import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { signedIn } from './orkosi-helper.mjs';
import { writeDirectTool } from './direct-tool.mjs';

test('Security shares only the chosen local folder and requires approval before a test can run', async () => {
  // the coding tool of this run is the stand-in Claude Code (direct-tool.mjs): a conversation of it on the shared
  // folder is what a paired device may list, read and answer
  const run = await signedIn({
    name: 'pair',
    opens: 'chat',
    env: (home) => {
      const bin = path.join(home, 'bin');
      writeDirectTool(bin);
      return {
        // (the folder of this Node too: the folder's test script runs on this path, and it is `npm test`)
        ORKOSI_DESKTOP_TOOL_PATH: [bin, path.dirname(process.execPath), '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(
          path.delimiter,
        ),
        ORKOSI_DESKTOP_CLAUDE_HOME: path.join(home, 'claude-home'),
      };
    },
  });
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
    // the folder is opened in Build the way a person opens one (the system's folder window answers it), and a
    // conversation of the coding tool is started on it, as a chat of the app, and waits for the person's next word
    const chat = '.chat.is-direct:not([hidden])';
    const said = (kind) => shell.$$eval(`${chat} .chat-msg.is-${kind}:not(.is-live)`, (els) => els.map((el) => el.textContent.trim()));
    await shell.click('button[aria-label="Build"]');
    await shell.click('.rail button[aria-label="Open a folder"]');
    await shell.waitForFunction(() => document.querySelector('.ws .bar-title')?.textContent === 'orchard');
    const folders = await shell.evaluate(() => window.desktop.invoke('pair:control', { op: 'folders' }));
    assert.equal(folders.ok, true);
    const ws = { value: folders.value.find((row) => path.basename(row.dir) === 'orchard') };
    assert.ok(ws.value, 'the folder is one Security can share');
    await shell.click('button:has-text("Start Claude Code")');
    await shell.waitForSelector(`${chat} .chat-hello`);
    await shell.fill(`${chat} .chat-input`, 'Add the opening hours');
    await shell.press(`${chat} .chat-input`, 'Enter');
    await shell.waitForSelector(`${chat} .chat-msg.is-assistant:not(.is-live):has-text("You said: Add the opening hours")`, {
      timeout: 20000,
    });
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
    // the conversations of the folder: the one open here waits, with the tool's last words as its question; it can
    // be read; an answer is refused while the switch is off (as it is by default); once the person turns it on,
    // only a conversation of the folder takes one, and never more words than the relay takes
    let asks = 0;
    const ask = async (request, words) => {
      asks += 1;
      peer.text = '';
      peer.request = { id: `ask-${asks}`, ...request };
      for (let i = 0; i < 100 && !peer.text.includes(words); i++) await new Promise((r) => setTimeout(r, 100));
      assert.match(peer.text, new RegExp(words));
    };
    const claims = () => seen.filter((op) => op === 'claim').length;
    const allow = shell.getByRole('switch', { name: 'Allow answers from paired devices' });
    assert.equal(await allow.isChecked(), false);
    await ask({ action: 'chats.list' }, '1 conversation waits for you');
    assert.equal(peer.chats.length, 1);
    assert.equal(peer.chats[0].question, 'You said: Add the opening hours');
    assert.equal(peer.chats[0].waits, 'answer');
    const open = peer.chats[0].id;
    await shell.waitForSelector('text=Waiting conversations');
    await ask({ action: 'chat.read', chat: open }, 'Tool: You said: Add the opening hours');
    assert.match(peer.text, /You: Add the opening hours/);
    await ask({ action: 'chat.reply', chat: open, text: 'Blue, please.' }, 'off on the computer');
    // (the switch is drawn by its track; the person taps its words)
    await shell.getByText('Allow answers from paired devices', { exact: true }).click();
    await shell.waitForFunction(() => document.querySelector('[role="switch"]')?.checked === true, null, { timeout: 5000 });
    assert.equal(await allow.isChecked(), true);
    await ask({ action: 'chat.reply', chat: 'chat-1', text: 'Blue, please.' }, 'not on the shared folder');
    await ask({ action: 'chat.reply', chat: open, text: 'x'.repeat(2001) }, 'too long');
    await ask({ action: 'chat.reply', chat: open, text: 'Blue, please.' }, 'Answer sent');
    // the tool took the answer and waits again, on it
    for (let i = 0; i < 30 && peer.chats?.[0]?.question !== 'You said: Blue, please.'; i++)
      await ask({ action: 'chats.list' }, 'conversation waits for you');
    assert.equal(peer.chats[0].question, 'You said: Blue, please.');
    await run.shot('pair-answers');
    peer.request = { id: 'two', action: 'test' };
    await shell.waitForSelector('text=Run tests and share output');
    assert.equal(claims(), 1 + asks);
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
    assert.equal(claims(), 3 + asks);
    await shell.locator('.ok-place button:text-is("Disconnect")').click();
    await shell.waitForSelector('text=Create pairing code');
    for (let i = 0; i < 30 && !seen.includes('disconnect'); i++) await new Promise((r) => setTimeout(r, 50));
    await shell.waitForSelector('button:enabled:text-is("Create pairing code")');
    assert.equal(seen.at(-1), 'disconnect');
    assert.equal(seen.filter((op) => op === 'disconnect').length, 2);
    // after Stop sharing a request of the device is never taken, the switch notwithstanding
    peer.text = '';
    peer.request = { id: 'after', action: 'chat.reply', chat: open, text: 'And green for the footer.' };
    await new Promise((r) => setTimeout(r, 4000));
    assert.equal(seen.at(-1), 'disconnect');
    assert.equal(peer.text, '');
    // the conversation shows the one answer that came from the phone, marked so, and the tool's reply to it
    await shell.click('button[aria-label="Build"]');
    await shell.waitForSelector(`${chat} .chat-note:has-text("Answered from your phone.")`);
    assert.deepEqual(await said('user'), ['Add the opening hours', 'Blue, please.']);
    assert.deepEqual(await said('assistant'), ['You said: Add the opening hours', 'You said: Blue, please.']);
    assert.equal(await shell.locator(`${chat} .chat-note`).count(), 1);
    await run.shot('pair-answered');
    run.clean();
  } finally {
    await run.done();
  }
});
