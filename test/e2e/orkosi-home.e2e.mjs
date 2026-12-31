/**
 * orkosi-home.e2e.mjs — Home of Orkosi in the real app, by its own buttons against the local stand-in: the overview,
 * the task list and one task, a new task with a file, answering, approving, pausing and cancelling, the mission from
 * its start to its stop, the roadmap and the widgets.
 *
 *   node --test test/e2e/orkosi-home.e2e.mjs      SHOTS=<dir> keeps pictures; ORKOSI_DESKTOP_DEV_URL: a running `vite`
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ME } from './api/core.mjs';
import { signedIn } from './orkosi-helper.mjs';

test('Home: tasks, the overview, the mission, the journey and the widgets', { timeout: 240000 }, async () => {
  const run = await signedIn({
    name: 'home',
    before: ({ api }) => {
      api.state.me = { ...api.state.me, companies: ME.companies.map((c) => ({ ...c, is_test_fleet: c.id === ME.active_tenant_id })) };
    },
  });
  const { shell } = run;
  const state = run.standIn.api.state;
  const taskOf = (id) => state.homeTasks.find((t) => t.id === String(id));
  const press = (name, within = shell) => within.getByRole('button', { name, exact: true }).first().click();
  const yes = (name) => shell.locator('.dialog').getByRole('button', { name, exact: true }).click();
  const said = (words) => shell.getByText(words).first().waitFor({ timeout: 10000 });
  const wrote = (route) => assert.ok(run.asked().includes(route), `${route} was asked`);
  shell.setDefaultTimeout(15000);

  try {
    // ── the list: states, search, a saved view ──────────────────────────────────────────────────────────────────
    const tasks = await run.open('g-home', 'tasks');
    await tasks.getByRole('tab', { name: /Needs you/ }).click();
    await said('Correct the price of the flat white');
    await tasks.getByText('Add opening hours to the home page').waitFor({ state: 'detached' });
    await tasks.getByRole('tab', { name: 'All' }).click();
    await tasks.getByPlaceholder('Search tasks').fill('opening');
    await tasks.getByText('New photo for the top of the site').waitFor({ state: 'detached' });
    await press('Save these filters');
    await shell.locator('.dialog').getByLabel('Name').fill('The hours');
    run.asked();
    await yes('Save');
    await said('The filters are saved.');
    wrote('POST /customer/tasks/views');
    assert.deepEqual(state.homeViews.at(-1).params, { q: 'opening' });

    // ── one task: opened by its title, edited, its limit refused in the server's words ──────────────────────────
    await tasks.getByText('Add opening hours to the home page').click();
    await tasks.getByRole('heading', { level: 1, name: 'Add opening hours to the home page' }).waitFor();
    await tasks.getByRole('button', { name: 'Build it on this computer', exact: true }).waitFor();
    await tasks
      .getByRole('definition')
      .filter({ hasText: /^Harbor Cafe$/ })
      .waitFor();
    const meter = tasks.getByRole('meter', { name: 'Task credits used' });
    assert.match(await meter.getAttribute('aria-valuetext', { timeout: 5000 }), /credits of .*credits/);
    await tasks.getByRole('button', { name: 'Models used by Orkosi' }).press('Enter');
    await tasks
      .getByText(/Fallback · Served · Reported model · Requested · Original model · Provider reported USD 0[.,]00000001 per call · 1 call/)
      .waitFor({ timeout: 5000 });
    await tasks.getByText(/Orkosi ledger · Charged 12[.,]3 credits/).waitFor({ timeout: 5000 });
    await run.shot('task-501');
    await tasks.getByRole('button', { name: 'Models used by Orkosi' }).press('Space');
    await press('Change the limit');
    await shell.locator('.dialog').getByLabel('Most credits').fill('9000');
    await yes('Save');
    await said('Your plan allows at most 7,500 credits for one task.');
    await yes('Cancel');
    await press('More');
    await shell.getByRole('menuitem', { name: 'Edit' }).click();
    await shell.locator('.dialog').getByLabel('Priority').selectOption('high');
    await shell.locator('.dialog').getByLabel('Details').fill('Open at 9 on Saturdays.');
    run.asked();
    await yes('Save');
    await said('The task is saved.');
    wrote('PATCH /customer/tasks/501/properties');
    assert.equal(taskOf(501).priority, 'high');
    assert.equal(taskOf(501).description, 'Open at 9 on Saturdays.');
    assert.equal(taskOf(501).owner_note, undefined);
    await tasks.getByLabel('Write a comment').fill('The door says 8 to 18.');
    await press('Comment');
    await said('The door says 8 to 18.');

    // ── what waits: answered with one of its answers, approved ─────────────────────────────────────────────────
    await press('All tasks');
    await press('Clear');
    await tasks.getByText('Correct the price of the flat white').click();
    await said(/two prices for the flat white/);
    await run.shot('task-waits');
    run.asked();
    await tasks.getByRole('button', { name: /Use the board: 3.20/ }).click();
    await said('Answer sent. The task continues with your answer.');
    wrote('POST /tasks/507/comments');
    assert.equal(taskOf(507).answered_with, 'board');
    await press('All tasks');
    await tasks.getByText('Send the winter menu to the newsletter').click();
    await press('Approve');
    await said('Approved. The task goes on.');
    assert.equal(taskOf(506).status, 'todo');

    // ── one being built: paused, resumed with a yes, cancelled with a yes; a finished one's file is kept ────────
    await press('All tasks');
    await tasks.getByText('A page for private events by the water').click();
    await said('Writing the form where people ask for an evening');
    await run.shot('task-running');
    await press('Pause');
    await said('Task paused.');
    await press('Resume');
    run.asked();
    await yes('Resume');
    await said('Task resumed: the agent is back on it.');
    wrote('POST /customer/tasks/505/resume');
    await press('All tasks');
    await tasks.getByText('New photo for the top of the site').click();
    await said('It shows the terrace in the morning');
    assert.deepEqual(await tasks.locator('.hm-output pre').allInnerTexts(), [
      'item,count\n# Mugs,12\nPlates,18',
      '[\n  {"item":"**Mugs**","count":12}\n]',
    ]);
    await run.shot('task-done');
    await tasks.getByRole('button', { name: 'Start', exact: true }).click();
    await yes('Start it');
    await tasks.getByRole('heading', { level: 1, name: /Describe the new photo/ }).waitFor();
    await press('More');
    await shell.getByRole('menuitem', { name: 'Cancel task' }).click();
    await yes('Cancel task');
    await said(/cancelled\./);

    // ── a new one: its price first, one like it refused in the server's words, then with a file ────────────────
    await press('All tasks');
    await press('New task', tasks);
    const dialog = shell.locator('.dialog');
    await dialog.getByLabel('What needs to be done?').fill('Add opening hours to the home page');
    await dialog.getByText('This is a test workspace.').waitFor();
    await dialog.getByText('Between 140 and 900 credits, billed on what it actually uses.', { exact: true }).waitFor();
    await yes('Submit task');
    await dialog.getByText('Task #501 already asks for this.').waitFor();
    await dialog.getByLabel('What needs to be done?').fill('Show the tide times by the door');
    const kind = dialog.getByLabel('Kind of work');
    const submit = dialog.getByRole('button', { name: 'Submit task' });
    await kind.selectOption('bug');
    assert.ok(await submit.isEnabled());
    await kind.selectOption('other');
    assert.ok(await submit.isDisabled());
    await kind.selectOption('research');
    const details = dialog.getByLabel('Details (required)');
    await details.fill(' SHOW  the tide times by the door ');
    assert.ok(await submit.isDisabled());
    await details.fill('Compare the morning and evening tides.');
    await dialog.getByText('Between 1 and 2 credits, billed on what it actually uses.', { exact: true }).waitFor();
    const note = path.join(run.dir, 'tides.txt');
    fs.writeFileSync(note, 'High water at nine.');
    await dialog.locator('input[type="file"]').setInputFiles(note);
    await dialog.getByText('tides.txt').waitFor();
    await run.shot('new-task');
    run.asked();
    await yes('Submit task');
    await tasks.getByRole('heading', { level: 1, name: 'Show the tide times by the door' }).waitFor();
    await tasks.getByText('tides.txt').waitFor();
    wrote('POST /customer/agents/tasks');
    const made = state.homeTasks.find((t) => t.title === 'Show the tide times by the door');
    assert.equal(made.output_type, 'report');
    assert.equal(await tasks.getByRole('button', { name: 'Build it on this computer', exact: true }).count(), 0);
    assert.equal(made.product_slug, 'harbor-cafe');
    assert.equal(state.homeFiles[made.id][0].original_name, 'tides.txt');

    // ── the board, and several at once ──────────────────────────────────────────────────────────────────────────
    await press('All tasks');
    await tasks.getByLabel('Pick Write three posts about the new roast').check();
    await press('Delete');
    await yes('Delete');
    await said('Deleted.');
    assert.equal(taskOf(502), undefined);
    await tasks.getByRole('tab', { name: 'Board' }).click();
    await tasks.getByRole('region', { name: 'Queued' }).getByText('Show the tide times by the door').waitFor();
    await run.shot('board');
    const stopped = tasks.getByRole('region', { name: 'Stopped' });
    const card = tasks.getByRole('button', { name: /Show the tide times/ });
    // Keep both ends of the native drag in the viewport, including on narrow Windows runners.
    const board = tasks.locator('.hm-board');
    const scale = await board.evaluate((el) => Math.min(1, el.clientWidth / (el.scrollWidth + 32)));
    const zoom = (factor) =>
      run.app.evaluate(({ BrowserWindow }, n) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(n), factor);
    if (scale < 1) await zoom(scale);
    await card.dragTo(stopped.locator('header'), { steps: 24 });
    if (scale < 1) await zoom(1);
    await yes('Cancel task');
    await said('Moved.');
    assert.equal(made.status, 'cancelled');

    // ── the overview: a goal, refused and then set; a step made into a task; a change applied ───────────────────
    const home = await run.open('g-home', 'dashboard');
    await press('Set the goal');
    await dialog.getByLabel('Number to reach').fill('5');
    await yes('Set this goal');
    await said('The number to reach must be above where it starts.');
    await dialog.getByLabel('Number to reach').fill('40');
    await yes('Set this goal');
    await said('12 of 40 sign-ups');
    await press('Apply');
    await yes('Apply');
    await said('The change is applied.');
    await press('Create task', home);
    await dialog.getByText(/About 210 credits/).waitFor();
    await yes('Create task');
    await tasks.getByRole('heading', { level: 1, name: 'Product health: Privacy policy page' }).waitFor();

    // ── the mission: read back, accepted word for word, raised, paused, stopped ─────────────────────────────────
    const mission = await run.open('g-home', 'mission');
    await mission.getByLabel('What should this product achieve?').fill('Fill the tables on weekday mornings.');
    await mission.getByRole('radio', { name: /\$50/ }).first().click();
    await press('Review and start');
    await dialog.getByText('What it may do').waitFor();
    assert.equal(state.homeMission, null, 'nothing starts before the yes');
    await run.shot('mission-consent');
    await yes('I accept, start the mission');
    await said('Fill the tables on weekday mornings.');
    assert.equal(state.homeMission.allowance_credits, 5000);
    await run.shot('mission-running');
    await press('Add allowance');
    await yes('Review');
    await yes('I accept, add it');
    await said('The allowance is raised.');
    assert.equal(state.homeMission.allowance_credits, 10000);
    await mission.getByRole('button', { name: 'Pause', exact: true }).click();
    await said(/Paused by you/);
    await press('Stop the mission');
    await dialog.getByRole('radio', { name: /Finish what is being built/ }).click();
    await yes('Stop the mission');
    await said(/Stopped by you/);
    assert.equal(state.homeMission.stopped_with, 'finish');
    await run.shot('mission-stopped');

    // ── the roadmap and the widgets ─────────────────────────────────────────────────────────────────────────────
    await run.open('g-home', 'journey');
    await press('Tick it');
    await dialog.getByLabel('A note (optional)').fill('People who walk by the water.');
    await yes('It is done');
    await said(/Ticked by you/);
    assert.equal(state.homeTicked.note, 'People who walk by the water.');
    // (Home › Widgets is the last section of the Overview: no row of its own under Home, the old id still leads there)
    const overview = await run.open('g-home', 'dashboard');
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="home-widgets"]').count(), 0, 'Widgets has no row under Home');
    const widgets = overview.getByTestId('hm-widgets');
    await widgets.getByRole('heading', { name: 'Your widgets' }).waitFor();
    await widgets.locator('[data-widget="health"]').waitFor();
    // the figures the Overview's tiles carry are not drawn a second time in a widget
    await widgets.locator('[data-widget="overview-stats"]').getByText('Monthly spend').waitFor();
    assert.equal(await widgets.locator('[data-widget="overview-stats"]').getByText('Credit balance').count(), 0, 'credits once');
    await widgets.scrollIntoViewIfNeeded();
    await run.shot('widgets-section');
    await press('Customize dashboard');
    await run.shot('widgets-pick');
    await press('Remove App health');
    await press('Add Brand kit');
    await yes('Save');
    await said('The page is saved.');
    await widgets.locator('[data-widget="health"]').waitFor({ state: 'detached' });
    await widgets.locator('.hm-shortcut', { hasText: 'Brand kit' }).waitFor();
    assert.ok(state.homeWidgets.includes('link-brand') && !state.homeWidgets.includes('health'));
    run.asked();
    await widgets.getByRole('tab', { name: '7 days' }).click();
    await said('412 visitors in 7 days');
    assert.ok(
      run.asked().some((r) => /^GET \/customer-apps\/[^/]+\/insights$/.test(r)),
      'the numbers of the new period were asked',
    );
    // the website's page is still found by its name, and leads to the Overview scrolled to the section
    await run.open('g-home', 'tasks');
    await shell.click('.rail-icons [aria-label="Go to anything"]');
    await shell.fill('.palette-input', 'cards you pick');
    await shell.click('.palette-item:has-text("Widgets")');
    await shell.waitForSelector('[data-screen="dashboard"]');
    await widgets.getByRole('heading', { name: 'Your widgets' }).waitFor();
    await shell.waitForFunction(() => {
      const box = document.querySelector('[data-testid="hm-widgets"]')?.getBoundingClientRect();
      return box && box.top >= 0 && box.top < window.innerHeight;
    });
    run.clean();
  } catch (err) {
    await run.shot('failed');
    throw err;
  } finally {
    await run.done();
  }
});

test('editing a held platform request saves only the builder note and leaves the brief intact', { timeout: 90000 }, async () => {
  const run = await signedIn({ name: 'held-note' });
  try {
    const { shell } = run;
    const task = run.standIn.api.state.homeTasks.find((t) => t.id === '501');
    const before = task.description;
    Object.assign(task, { status: 'on_hold', hold_decision: { request_by: 'platform' }, owner_note: 'Use the green logo.' });
    const tasks = await run.open('g-home', 'tasks');
    await tasks.getByText(task.title).click();
    await shell.getByRole('button', { name: 'More', exact: true }).first().click();
    await shell.getByRole('menuitem', { name: 'Edit' }).click();
    const dialog = shell.locator('.dialog');
    const note = dialog.getByLabel('Note for the builder');
    assert.equal(await note.inputValue(), task.owner_note);
    assert.equal(await note.getAttribute('maxlength'), '5000');
    await note.fill('  Use the blue logo.  ');
    await run.shot('held-owner-note');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await tasks.getByText('Use the blue logo.').waitFor();
    assert.equal(task.owner_note, 'Use the blue logo.');
    assert.equal(task.description, before);
    run.clean();
  } finally {
    await run.done();
  }
});

test('structured task progress updates in place from generation to completion', { timeout: 90000 }, async () => {
  const run = await signedIn({ name: 'task-progress' });
  try {
    const { shell } = run;
    const task = run.standIn.api.state.homeTasks.find((t) => t.id === '505');
    task.attempt_count = '1';
    const tasks = await run.open('g-home', 'tasks');
    await tasks.getByText(task.title, { exact: true }).click();
    const progress = tasks.getByText('Writing the form where people ask for an evening', { exact: true });
    await progress.waitFor({ timeout: 10000 });
    await run.shot('generating');
    Object.assign(task, { status: 'done', outcome_line: 'The booking form is ready.', completed_at: new Date().toISOString() });
    // Task polling only runs in a focused page. Keep it active even on a shared CI desktop.
    const session = await shell.context().newCDPSession(shell);
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await tasks.getByText(task.outcome_line, { exact: true }).first().waitFor({ timeout: 40000 });
    await tasks.getByText(/2 files changed/).waitFor();
    assert.equal(await progress.count(), 0);
    assert.ok(!(await tasks.innerText()).includes('[object Object]'));
    await run.shot('completed');
    run.clean();
  } finally {
    await run.done();
  }
});

test('failed setup closes the signed-in fixture and removes its folder', async () => {
  let folder;
  let closed = false;
  await assert.rejects(
    signedIn({
      name: 'setup-failure',
      before(stand) {
        const close = stand.close;
        stand.close = async () => {
          await close();
          closed = true;
        };
      },
      env(dir) {
        folder = dir;
        throw new Error('Fixture setup failed');
      },
    }),
    /Fixture setup failed/,
  );
  assert.equal(closed, true);
  assert.equal(fs.existsSync(folder), false);
});
