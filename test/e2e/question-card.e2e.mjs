/**
 * question-card.e2e.mjs — the question card of a chat, in the real app: Claude Code (a stand-in, direct-tool.mjs)
 * asks a question with choices, one of them recommended the way the real tool marks it ("(Recommended)" at the end
 * of its label). The card shows the tool's header as a chip, each choice with its words and what they mean, says
 * "Recommended" in words and without the tail, has that choice under the focus so Enter takes it, takes the keys
 * 1 to 9, draws several choices as checkboxes with one Send, several questions one after another with a way back,
 * keeps "Skip the question", and once answered leaves a quiet line of what was chosen. The tool gets its own label
 * back whole. While the card is open the folder's row in the left bar says the tool asks for the person.
 * Second: a task of an Orkosi product that asks something, in the Build place: the recommended answer is the one
 * filled button, a choice that asks for the person's words waits for them.
 *
 *   node --test test/e2e/question-card.e2e.mjs      SHOTS=<dir> keeps a screenshot of every step
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { writeDirectTool, directNotes } from './direct-tool.mjs';
import { signInFixture } from './orkosi-helper.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const shotsDir = process.env.SHOTS || null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

test(
  'a question of the tool: the recommended choice, the keys, checkboxes, several questions, the line left',
  { timeout: 240000 },
  async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
    const bin = path.join(dir, 'bin');
    writeDirectTool(bin);
    const repo = path.join(dir, 'my-site');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'README.md'), '# My site\n');
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
    const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
    const userData = path.join(dir, 'profile');
    const env = {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_CLAUDE_HOME: path.join(dir, 'claude-home'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    };
    const chat = '.chat.is-direct:not([hidden])';
    const card = `${chat} .chat-card`;
    const row = `.rail .chat-row:has(:is(.task-title, .ws-sub):text-is("my-site"))`;
    const { app, shell } = await launch({ userData, env, opens: 'chat' });
    try {
      const errors = [];
      shell.on('pageerror', (e) => errors.push(e.message));
      const shot = async (name) => shotsDir && shell.screenshot({ path: path.join(shotsDir, `${name}.png`) });
      const write = async (text) => {
        await shell.fill(`${chat} .chat-input`, text);
        await shell.press(`${chat} .chat-input`, 'Enter');
      };
      const focused = () =>
        shell.evaluate(() => {
          const el = document.activeElement;
          return el ? `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).trim().split(/\s+/).join('.') : ''}` : null;
        });
      const chosenLines = () => shell.$$eval(`${chat} .chat-chosen`, (els) => els.map((el) => el.textContent.trim()));
      await app.evaluate(({ dialog }, picked) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
      }, repo);
      await shell.click('button[aria-label="Build"]');
      await shell.click('text=Open a folder without connecting');
      await shell.waitForSelector('.ws');
      await shell.click('button:has-text("Start Claude Code")');
      await shell.waitForSelector(`${chat} .chat-hello`);

      // one question, one choice of two, the first recommended: the header is a chip, the tail is off the label and
      // "Recommended" is said in words, the description stands under the words, and the focus is on that choice
      await write('Ask me which colour');
      await shell.waitForSelector(`${card}:has-text("Which colour should the button have?")`);
      assert.equal(await shell.innerText(`${card} .chat-card-chip`), 'Colour');
      assert.equal(await shell.locator(`${card} .chat-card-count`).count(), 0, 'one question has no count');
      assert.deepEqual(
        await shell.$$eval(`${card} .chat-option`, (els) =>
          els.map((el) => [
            el.querySelector('.chat-option-label').firstChild.textContent,
            el.querySelector('.chat-option-rec')?.textContent || null,
            el.querySelector('.chat-option-more').textContent,
            el.getAttribute('aria-pressed'),
          ]),
        ),
        [
          ['Blue', 'Recommended', 'The colour of the brand', 'false'],
          ['Green', null, 'The colour of the old site', 'false'],
        ],
      );
      assert.equal(await shell.locator(`${card} :text("(Recommended)")`).count(), 0, 'the tail is never on screen');
      assert.equal(await focused(), 'button.chat-option.is-recommended');
      // the row in the left bar says the tool asks for the person
      await shell.waitForSelector(`${row} .row-state.is-asks`);
      assert.equal(await shell.getAttribute(`${row} .row-state.is-asks`, 'title'), 'Asks for you');
      await shot('q1-single-recommended');
      // Enter takes the recommended choice: the card goes, a quiet line stays, and the tool got its own label whole
      await shell.keyboard.press('Enter');
      await shell.waitForSelector(`${chat} .chat-chosen:has-text("You chose: Blue")`);
      // Recording the answer and closing the card arrive as separate events.
      await shell.waitForSelector(card, { state: 'detached' });
      assert.equal(await shell.locator(card).count(), 0);
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You chose: Blue (Recommended)")`);
      await shell.waitForSelector(`${row} .row-state.is-asks`, { state: 'detached' });
      assert.deepEqual(await chosenLines(), ['You chose: Blue']);
      await shot('q2-answered-line');

      // several choices: checkboxes, Send waits for one; the keys 1 to 9 take a choice; the person's own words are
      // added last; the focus is on the recommended box
      await write('Ask me about the pages');
      await shell.waitForSelector(`${card}:has-text("Which pages should the menu link to?")`);
      assert.equal(await shell.locator(`${card} input[type=checkbox]`).count(), 4);
      assert.equal(await shell.isDisabled(`${card} button:has-text("Send")`), true);
      assert.equal(await focused(), 'input.chat-option-box');
      await shell.keyboard.press('Enter'); // the recommended one (Home)
      await shell.click(`${card} .chat-option:has-text("Menu") input`);
      await shell.keyboard.press('3'); // Contact, while a box has the focus
      assert.deepEqual(await shell.$$eval(`${card} input[type=checkbox]`, (els) => els.map((el) => el.checked)), [true, true, true, false]);
      await shell.fill(`${card} .chat-option-other`, 'and a blog');
      // a number typed in the words box is a number
      await shell.press(`${card} .chat-option-other`, '4');
      assert.deepEqual(await shell.$$eval(`${card} input[type=checkbox]`, (els) => els.map((el) => el.checked)), [true, true, true, false]);
      await shell.fill(`${card} .chat-option-other`, 'and a blog');
      await shot('q3-multi-select');
      await shell.click(`${card} button:has-text("Send")`);
      await shell.waitForSelector(`${chat} .chat-chosen:has-text("You chose: Home, Menu, Contact, and a blog")`);
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You chose: Home (Recommended), Menu, Contact, and a blog")`);

      // two questions in one ask: one after the other with the count, a way back keeps the first answer, the last
      // question sends; "Skip the question" leaves the whole ask and says so
      await write('Ask me several things');
      await shell.waitForSelector(`${card}:has-text("How do you want to take payments?")`);
      assert.equal(await shell.innerText(`${card} .chat-card-count`), '1 of 2');
      assert.equal(await shell.innerText(`${card} .chat-card-chip`), 'Payments');
      assert.equal(await shell.locator(`${card} button:has-text("Back")`).count(), 0);
      await shell.keyboard.press('2'); // PayPal: on to the second question
      await shell.waitForSelector(`${card}:has-text("Which pages should the menu link to?")`);
      assert.equal(await shell.innerText(`${card} .chat-card-count`), '2 of 2');
      assert.equal(await shell.innerText(`${card} .chat-card-chip`), 'Pages');
      await shell.click(`${card} button:has-text("Back")`);
      await shell.waitForSelector(`${card}:has-text("How do you want to take payments?")`);
      assert.equal(await shell.getAttribute(`${card} .chat-option:has-text("PayPal")`, 'aria-pressed'), 'true', 'the first answer is kept');
      assert.equal(await focused(), 'button.chat-option.is-recommended');
      await shell.keyboard.press('Enter'); // Stripe instead
      await shell.waitForSelector(`${card}:has-text("Which pages should the menu link to?")`);
      await shot('q4-two-questions');
      await shell.click(`${card} button:has-text("Skip the question")`);
      await shell.waitForSelector(`${chat} .chat-chosen:has-text("You skipped the question.")`);
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("No answer: The person did not answer the question.")`);
      // the same two, answered: both answers in one line, the tool's labels whole
      await write('Ask me several things again');
      await shell.waitForSelector(`${card}:has-text("How do you want to take payments?")`);
      await shell.keyboard.press('Enter');
      await shell.waitForSelector(`${card}:has-text("Which pages should the menu link to?")`);
      await shell.click(`${card} .chat-option:has-text("Menu") input`);
      await shell.click(`${card} button:has-text("Send")`);
      await shell.waitForSelector(`${chat} .chat-chosen:has-text("You chose: Stripe Checkout · Menu")`);
      await shell.waitForSelector(`${chat} .chat-msg.is-assistant:has-text("You chose: Stripe Checkout (Recommended) and Menu")`);
      assert.deepEqual(await chosenLines(), [
        'You chose: Blue',
        'You chose: Home, Menu, Contact, and a blog',
        'You skipped the question.',
        'You chose: Stripe Checkout · Menu',
      ]);
      // the words of a choice are drawn as text: no link, no mark-up made of them
      assert.equal(await shell.locator(`${chat} .chat-chosen a, ${chat} .chat-chosen strong`).count(), 0);
      assert.deepEqual(errors, []);
      assert.equal(directNotes(bin).starts.length, 1);
    } finally {
      await close(app);
      await standIn.close();
      await hostGone(userData);
    }
  },
);

test(
  'a task of an Orkosi product that asks: the recommended answer is the filled button, words for the choice that asks for them',
  { timeout: 120000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-'));
    const standIn = await startStandIn({ dir });
    const userData = path.join(dir, 'profile');
    const { app, shell } = await launch({
      userData,
      account: true,
      env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
    });
    try {
      const shot = async (name) => shotsDir && shell.screenshot({ path: path.join(shotsDir, `${name}.png`) });
      await shell.waitForSelector('.signin');
      await signInFixture(shell);
      await shell.waitForSelector('.rail');
      const waiting = '[aria-label="Tasks waiting for you"] .need-row';
      await shell.waitForSelector(`${waiting}:has-text("A photo for the top")`, { timeout: 20000 });
      await shell.click(`${waiting}:has-text("A photo for the top")`);
      await shell.waitForSelector('[aria-label="A task waits for you"]');
      const choices = '[aria-label="The choices"] .need-option';
      assert.deepEqual(
        await shell.$$eval(choices, (els) =>
          els.map((el) => [
            el.querySelector('.need-option-label').firstChild.textContent,
            el.querySelector('.need-option-rec')?.textContent || null,
            el.querySelector('.need-option-more')?.textContent || null,
            el.classList.contains('btn-primary'),
          ]),
        ),
        [
          ['The harbor at dawn', 'Recommended', 'Wide, warm light, the boats in it', true],
          ['The counter', null, 'The pastries up close', false],
          ['Another photo', null, null, false],
        ],
      );
      const send = '.dialog button[type=submit]';
      assert.equal(await shell.isDisabled(send), true);
      await shot('q5-needs-you');
      // a choice that asks for the person's words is not sent without them
      await shell.click(`${choices}:has-text("Another photo")`);
      assert.equal(await shell.isDisabled(send), true);
      assert.match(await shell.getAttribute('[aria-label="Your answer"]', 'placeholder'), /asks for your words/);
      await shell.fill('[aria-label="Your answer"]', 'The terrace at noon');
      assert.equal(await shell.isDisabled(send), false);
      // the recommended one, chosen: marked as chosen like any other, sent as the task's own choice
      await shell.click(`${choices}:has-text("The harbor at dawn")`);
      assert.equal(await shell.getAttribute(`${choices}:has-text("The harbor at dawn")`, 'aria-checked'), 'true');
      await shell.fill('[aria-label="Your answer"]', '');
      assert.equal(await shell.isDisabled(send), false);
      await shell.click(send);
      await shell.waitForSelector('.toast:has-text("Orkosi has your answer: the task goes on.")');
      assert.deepEqual(standIn.calls.find((c) => c.path === '/tasks/504/decide').body, {
        decision: 'answer',
        option_id: 'harbor',
        answer: 'The harbor at dawn',
      });
    } finally {
      await close(app);
      await standIn.close();
      await hostGone(userData);
    }
  },
);
