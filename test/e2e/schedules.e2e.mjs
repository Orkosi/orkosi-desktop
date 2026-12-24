/**
 * schedules.e2e.mjs — more ways to say when a tool is started: chosen days, a cron expression with its next times, a
 * new branch folder for the run, and the list of what the runs came to.
 *
 *   node --test test/e2e/schedules.e2e.mjs          SHOTS=<dir> keeps a screenshot of the steps
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { git, startInFolders } from './folder-helper.mjs';

test('a schedule on chosen days, by an expression, in a new branch, with its runs', { timeout: 120000 }, async () => {
  const run = await startInFolders();
  const { shell, shot, onScreen, open } = run;
  const next = (words) =>
    shell.waitForFunction((wanted) => document.querySelector('.dialog .sched-next')?.textContent.includes(wanted), words, {
      timeout: 8000,
    });
  const line = (words) => `.dialog .sched:has-text("${words}")`;
  try {
    await shell.click('.ws:visible [aria-label="On a schedule"]');
    await shell.fill('.dialog textarea', 'Check the links');
    await shell.selectOption('.dialog [aria-label="When"]', 'days');
    await next('Every Monday at 09:00. Next: ');
    await shell.click('.dialog [aria-label="Thursday"]');
    await next('Every Monday and Thursday at 09:00. Next: ');
    await shot('64-chosen-days');
    await shell.click('.dialog [aria-label="Monday"]');
    await shell.click('.dialog [aria-label="Thursday"]');
    assert.equal(await shell.isDisabled('.dialog button[type=submit]'), true, 'no day, no schedule');
    await shell.click('.dialog [aria-label="Friday"]');
    await shell.click('.dialog button[type=submit]');
    await shell.waitForSelector(line('Every Friday at 09:00'));

    // an expression: said why it is none, then its next times
    await shell.fill('.dialog textarea', 'Tidy the notes, then finish at once');
    await shell.selectOption('.dialog [aria-label="When"]', 'cron');
    await shell.fill('.dialog [aria-label="Cron expression"]', '* * * * *');
    await next('Runs are at least 5 minutes apart.');
    await shell.fill('.dialog [aria-label="Cron expression"]', '30 8 1 * *');
    await next('At the times of the cron expression 30 8 1 * *. Next: ');
    await shell.check('.dialog .sched-branch input');
    await shot('65-an-expression');
    await shell.click('.dialog button[type=submit]');
    const tidy = line('Tidy the notes');
    await shell.waitForSelector(tidy);
    assert.match(
      await shell.innerText(tidy),
      /At the times of the cron expression 30 8 1 \* \* · Claude Code · a new branch folder each time · next /,
    );

    // run now: the tool starts in a folder made for the run, which comes to the front
    await shell.click(`${tidy} button:has-text("Run now")`);
    await shell.waitForFunction(() => /^my-shop · runs\/tidy-the-notes/.test(document.querySelector('.ws .bar-title')?.textContent), null, {
      timeout: 20000,
    });
    await onScreen('told: Tidy the notes');
    const made = run.kept().workspaces.find((w) => w.worktree);
    assert.match(git(made.dir, 'branch', '--show-current'), /^runs\/tidy-the-notes-then-finish-\d{8}-\d{6}$/);
    assert.equal(git(run.repos[1], 'branch', '--show-current'), 'main', 'the folder it was scheduled in stays as it was');

    // its line in the schedule says what became of it, and leads back to it
    await open('my-shop');
    await shell.click('.ws:visible [aria-label="On a schedule"]');
    await shell.waitForFunction(() =>
      [...document.querySelectorAll('.dialog .sched-last')].some((el) => /^Started .*, finished$/.test(el.textContent)),
    );
    await shell.click(`${tidy} button:has-text("Its runs (1)")`);
    assert.match(await shell.textContent('.dialog .sched-run-what'), /^Started, finished · runs\/tidy-the-notes/);
    await shot('66-its-runs');
    await shell.click('.dialog .sched-runs button:has-text("Show")');
    await shell.waitForFunction(() => /· runs\//.test(document.querySelector('.ws .bar-title')?.textContent));
    assert.deepEqual(run.errors, []);
  } catch (err) {
    await shot('schedules-failed');
    throw err;
  } finally {
    await run.end();
  }
});
