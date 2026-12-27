/**
 * visual-editor.e2e.mjs — Product › Editor › Page done by a person: the product's own site in the app's pane, a text
 * clicked and changed in place (one commit on Development), words the code cannot take sent as a task, the assistant
 * asked about the chosen element and its change accepted, a saved edit taken back. Each press is checked twice: what
 * Orkosi was asked, and what the screen says after.
 *
 * The site is a page this run serves itself (api/visual-editor.mjs siteHtml), given to the stand-in as the address
 * of the Development environment: the app shows it in the pane as it shows any site of a product.
 *
 *   SCHEME=dark SHOTS=/tmp/shots node --test test/e2e/visual-editor.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';
import { siteHtml } from './api/visual-editor.mjs';

const waitIn = (condition) =>
  `new Promise((resolve, reject) => { const began = Date.now(); const look = () => ((${condition}) ? resolve(true) : Date.now() - began > 12000 ? reject(new Error('not in time: ${condition.replace(/'/g, "\\'")}')) : setTimeout(look, 50)); look(); })`;

test(
  'Product › Editor › Page: a text of the live site changed in place, sent as a task, the assistant beside it',
  { timeout: 150000 },
  async () => {
    let state = null;
    const site = http.createServer((req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(state ? siteHtml(state) : '<title>Not ready</title>');
    });
    await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    const siteUrl = `http://127.0.0.1:${site.address().port}/`;
    const run = await signedIn({
      name: 'visual-editor',
      before: (s) => {
        state = s.api.state;
        // Development is the page this run serves: the app shows it in the pane as it shows any site of a product
        for (const env of s.api.state.hosting.environments)
          if (env.env === 'dev') Object.assign(env, { url: siteUrl, public_url: siteUrl });
      },
    }).catch((err) => {
      site.close();
      throw err;
    });
    const { shell, app } = run;
    shell.setDefaultTimeout(10000);
    const place = shell.locator('.ok-place');
    const press = (name, where = place) => where.getByRole('button', { name, exact: true }).first().click();
    const says = (words) => place.getByText(words).first().waitFor();
    const asked = (route) => {
      const all = run.asked();
      assert.ok(
        all.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r))),
        `${route} was asked: ${JSON.stringify(all)}`,
      );
    };
    /** Runs a script inside the product's page: the pane's own web contents, found by its address. */
    const inPage = (code) =>
      app.evaluate(
        async ({ webContents }, { address, code }) => {
          // (the pane opens the page a moment after the screen: it is waited for)
          let page = null;
          for (let i = 0; i < 200 && !page; i += 1) {
            page = webContents.getAllWebContents().find((p) => p.getURL().startsWith(address)) || null;
            if (!page) await new Promise((r) => setTimeout(r, 50));
          }
          if (!page)
            throw new Error(
              'The page of the site is not open in the pane: ' +
                webContents
                  .getAllWebContents()
                  .map((p) => p.getURL())
                  .join(' '),
            );
          return page.executeJavaScript(code, true);
        },
        { address: siteUrl, code },
      );
    /** A picture of the site as the pane shows it (the window's picture does not hold the pane's own view). */
    const sitePicture = async (name) => {
      if (!process.env.SHOTS) return;
      const png = await app.evaluate(async ({ webContents }, address) => {
        const page = webContents.getAllWebContents().find((p) => p.getURL().startsWith(address));
        const image = await page.capturePage();
        return image.toPNG().toString('base64');
      }, siteUrl);
      fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), Buffer.from(png, 'base64'));
    };
    /** A click on an element of the page with the text tool on, its words replaced, Enter pressed: what the bridge did. */
    const edit = (selector, words) =>
      inPage(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.x + 5, clientY: r.y + 5 }));
      if (el.getAttribute('contenteditable') !== 'true') return 'not editing';
      el.textContent = ${JSON.stringify(words)};
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return el.getAttribute('contenteditable') ? 'still editing' : 'kept';
    })()`);
    const toolIs = (tool) => inPage(waitIn(`document.documentElement.getAttribute('data-orkosi-tool') === '${tool}'`));

    try {
      // ── the page is in the pane with the bridge in it, the tool off ─────────────────────────────────────────────
      await run.open('g-editor', 'editor');
      await shell.waitForFunction(() => document.querySelector('.ve-address')?.textContent.includes('127.0.0.1'));
      await inPage(waitIn('Boolean(window.__orkosiVisual)'));
      assert.equal(await inPage(`document.documentElement.getAttribute('data-orkosi-tool')`), 'off');
      assert.equal(await place.getByRole('tab', { name: 'Files' }).count(), 1, 'the files of the repository keep their tab');
      await says('Turn on Edit text, then click any text of the page.');
      await run.shot('visual-editor');
      await sitePicture('visual-editor-site');

      // ── Edit text: a click on the heading edits it in place, Enter keeps it → one commit on Development ────────
      await press('Edit text');
      await shell.waitForFunction(() => document.querySelector('.ve-bar [aria-pressed="true"]')?.textContent.includes('Edit text'));
      await toolIs('text');
      assert.equal(await edit('#welcome', 'Welcome to the Harbor'), 'kept');
      await place.locator('.ve-change[data-state="saved"]').first().waitFor();
      await says('the heading: "Welcome to Harbor Cafe" to "Welcome to the Harbor"');
      await says(/Saved to dev in src\/pages\/Home\.jsx/);
      asked(/POST .*\/visual-edit$/);
      assert.equal(state.veSite.heading, 'Welcome to the Harbor', 'the words the server holds changed');
      await says('About the heading: "Welcome to Harbor Cafe"');
      await sitePicture('visual-editor-site-editing');

      // a reload shows the server's new words, the bridge comes back with the tool as it was
      await press('Reload the page');
      await inPage(waitIn(`document.querySelector('#welcome')?.textContent === 'Welcome to the Harbor' && Boolean(window.__orkosiVisual)`));
      await toolIs('text');

      // ── words that come from code are refused in place and go as one task instead ──────────────────────────────
      assert.equal(await edit('.price', 'From 2 euros'), 'kept');
      await place.locator('.ve-change[data-state="refused"]').waitFor();
      await says('Not saved in place: These words come from code, not from a text of the page.');
      await run.shot('visual-editor-refused');
      await press('Make it a task');
      await press('Send as task (1 change)');
      await place.locator('.ve-change[data-state="sent"]').waitFor();
      await says('Sent as task #507.');
      asked(/POST .*\/visual-changes$/);
      assert.deepEqual(
        state.veTask.changes.map((c) => [c.kind, c.old, c.new, c.locator.tag]),
        [['text', 'From 3 euros', 'From 2 euros', 'p']],
      );

      // ── the assistant: asked about the chosen element, a change proposed and accepted → saved to Development ──
      await says('About the paragraph: "From 3 euros"');
      await shell.fill('[aria-label="What should change"]', 'Make the heading larger');
      await press('Send');
      await place.locator('.ve-card[data-status="pending"]').waitFor();
      await says('Working…');
      asked(/POST .*\/editor\/assist$/);
      assert.match(
        state.veAsked.prompt,
        /^Make the heading larger\n\nAbout this element of the page \/:\n- <p> at body > header > p:nth-of-type\(2\): "From 3 euros"$/,
      );
      assert.equal(state.veAsked.selection, 'From 3 euros');
      await place.locator('.ve-card[data-status="proposed"]').waitFor({ timeout: 20000 });
      await says('Make the heading larger: 48 px instead of 40. One file would change. Accept it to save it to dev.');
      await run.shot('visual-editor-assistant');
      await press('Accept');
      await place.locator('.ve-card[data-status="accepted"]').waitFor();
      await says('Make the heading larger: 48 px instead of 40. Saved to dev.');
      asked(/POST .*\/editor\/proposals\/1\/accept$/);

      // ── Undo takes the commit back; the page shows the old words again ─────────────────────────────────────────
      await inPage(waitIn('Boolean(window.__orkosiVisual)'));
      await press('Undo');
      await place.locator('.ve-change[data-state="undone"]').waitFor();
      asked(/POST .*\/editor\/commits\/1{40}\/undo$/);
      assert.equal(state.veSite.heading, 'Welcome to Harbor Cafe');
      await inPage(waitIn(`document.querySelector('#welcome')?.textContent === 'Welcome to Harbor Cafe'`));

      // ── Escape in the page turns the tool off ──────────────────────────────────────────────────────────────────
      await inPage(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await shell.waitForFunction(() => document.querySelector('.ve-bar [aria-pressed="false"]')?.textContent.includes('Edit text'));
      await toolIs('off');
      await run.shot('visual-editor-done');
      run.clean();
    } finally {
      await run.done();
      await new Promise((resolve) => site.close(resolve));
    }
  },
);
