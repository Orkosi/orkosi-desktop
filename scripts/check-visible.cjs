'use strict';
// node scripts/check-visible.cjs /trusted/orkosi /trusted/desktop-v0.13.4
// Uses only local git objects, synthetic tasks and prompt construction. Never run launch arguments.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const base = '8b2602a0046c67e15aa7b070c3d7b108cd206888';
const read = (file) => fs.readFileSync(file, 'utf8');
const sha = (data) => createHash('sha256').update(data).digest('hex');
const off = 'const reviewedDelivery = false;';
const on = "const reviewedDelivery = 'visible-v1';";
function switchCopy(file, from, to) {
  const source = read(file);
  assert.equal(source.split(from).length, 2, file);
  fs.writeFileSync(file, source.replace(from, to));
}
function desktop(folder, taken, message) {
  const { briefFiles } = require(folder + '/brief');
  const { launchOf } = require(folder + '/agents');
  return [
    briefFiles(taken)
      .map((f) => f.text)
      .join('\n'),
    ...['codex', 'claude'].map((tool) => launchOf(tool, { file: '/mock/' + tool, message }).args.at(-1)),
  ];
}
async function check(worker, legacy, tmp) {
  const source = worker + '/infra/docker/worker';
  const copy = tmp + '/worker';
  const main = root + '/src/main';
  const original = tmp + '/src/main';
  execFileSync('tar', ['-xf', '-', '-C', tmp], {
    input: execFileSync('git', ['archive', base, 'src/main'], { cwd: root, maxBuffer: 16000000 }),
  });
  fs.mkdirSync(copy);
  for (const file of ['entrypoint.sh', 'prompt-cap.sh', 'orkosi-ui-lessons.cjs', 'design-lessons.cjs', 'visible-guidance.cjs']) {
    fs.copyFileSync(source + '/' + file, copy + '/' + file);
    if (['design-lessons.cjs', 'visible-guidance.cjs'].includes(file))
      assert.equal(sha(read(main + '/' + file)), sha(read(copy + '/' + file)), file);
  }
  const { taskKindEnv } = require(worker + '/infra/dispatcher/task-kind-env');
  const { briefFor } = require(worker + '/backend/lib/tasks/own-build-brief');
  const { render } = require(source + '/orkosi-ui-lessons.cjs');
  const { selectLessons } = require(source + '/design-lessons.cjs');
  const { procedureB64 } = require(worker + '/backend/lib/landing/design-procedure-text');
  const enabled = tmp + '/enabled';
  fs.cpSync(main, enabled, { recursive: true });
  // This matrix isolates the experimental delivery gate, including its rollback.
  // The default automatic path has its own final-assembly suite.
  fs.unlinkSync(enabled + '/automatic-guidance.cjs');
  const control = tmp + '/control';
  fs.cpSync(enabled, control, { recursive: true });
  switchCopy(enabled + '/ui-guidance.js', off, on);
  const cli = copy + '/orkosi-ui-lessons.cjs';
  const title0 = 'Edit the auctions buyer dashboard to show closing bids';
  // Independent fragments from the worker's qualified examples at 3ab081d53b.
  const cases = [
    ['Edit the auctions buyer dashboard to show closing bids', 'bid deadlines'],
    ['Build a student dashboard for an online course showing module order', 'numbered outline'],
    ['Build a citizen science editor screen to submit observations for members', 'selected observations'],
    ['Build a restaurant reservation form for guests to pick party size', 'table capacity'],
    ['Build a guest hotel catalog screen to compare room types', 'nightly price'],
    ['Build a documentation version picker component for readers', 'stable release'],
    ['Build a newspaper home page with lead stories', 'lead headline'],
    ['Show heat level on a spices product page', 'heat intensity'],
    ['Show scent notes on a perfume product page', 'fragrance below'],
    ['Build a weather forecast screen comparing hourly conditions', 'date boundary'],
    ['Build an uptime monitoring status page with outage history', 'time axis'],
    ['Build a web traffic demo screen comparing referrers', 'traffic sources'],
    ['Build a news portal homepage with live updates', 'update times'],
    ['Build a clothing product page showing size measurements', 'stack sizes'],
    ['Build a magazine issue viewer screen for spreads', 'facing pages'],
    ['Build an audit logs landing page showing who changed what', 'person responsible'],
    ['Build a form builder guide for conditional branching', 'each rule'],
    ['Build a soap product page showing fragrance options', 'unscented choice'],
    ['Build a kitchenware product page showing hob compatibility', 'heat source'],
    ['Build a mattresses product page to choose firmness', 'firmness separate'],
    ['Build a lingerie sizing guide screen with underbust and cup measurements', 'cup readings'],
    ['Build a trail guide reader dashboard to inspect elevation', 'total climb'],
    ['Build a directory search screen for readers to filter nearby entries', 'directions link'],
    ['Build a theater listing screen for guests to select a performance', 'curtain time'],
    ['Build a fundraising volunteer form to create a team', 'individual targets'],
    ['Build a charging stations reader dashboard to check plug availability', 'connector ID'],
    ['Build a forum screen for members to follow a thread', 'checked control'],
    ['Build a photographer editor screen for creators to inspect contact sheets', 'Number frames'],
    ['Build a campsite search screen for guests to select pitch facilities', 'service level'],
    ['Build a college student dashboard to check transfer credits', 'posted credits'],
    ['Build a sports club member dashboard to join a roster', 'chosen team'],
    ['Build a ride sharing map screen for buyers to confirm pickup pin', 'entrance details'],
    ['Build a clinic guest dashboard to choose a specialty', 'visit reason'],
    ['Build a construction provider dashboard to review build phases', 'inspection dates'],
    ['Build a marketing agency provider dashboard to review campaign goals', 'planned counts'],
    ['Build an author title component for creators to browse published titles', 'publication badge'],
    ['Build a vacation rentals buyer form to check stay totals', 'lodging cost'],
    ['Build a food bank donor search screen to find drop off points', 'postcode field'],
    ['Build a dentist guest form to select treatment category', 'treatment selector'],
    ['Build a computer repair client form to describe hardware faults', 'chosen device'],
  ];
  assert.equal(cases.length, 40);
  cases.push(
    ['Build an auctions seller dashboard for closing bids'],
    ['Build a buyer landing page for auctions with closing bids'],
    ['Build a clinic provider dashboard to choose a specialty'],
    ['Build a clinic guest form to choose a specialty'],
    ['“' + title0 + '”'],
    [title0, null, 'Keep this wording 🪴.\n```\nSwitch to sellers\n```'],
    [title0, null, '“closing bids”'],
    [title0, null, 'Actually use the seller view.'],
    ['Update the API endpoint only.'],
    ['Build a coffee shop dashboard'],
    ['Edit the clinic guest dashboard to choose a specialty', 'visit reason'],
    [title0, 'bid deadlines', 'Keep my words 🪴.'],
    ...['edited', 'stale', 'defaults', 'missing', 'selector', 'helper'].map((kind) => [title0, null, '', kind]),
  );
  function assemble(env, task) {
    execFileSync('/bin/bash', [worker + '/scripts/brief-followup-prompts.sh'], {
      cwd: tmp,
      timeout: 30000,
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        TMPDIR: tmp,
        CASE: 'sample',
        TITLE: task.title,
        DESCRIPTION: task.description,
        TASK_ID: '501',
        PRODUCT_SLUG: 'qa',
        ...env,
      },
    });
    return ['build90000', 'build20000', 'fix'].map((name) => read(tmp + '/sample/' + name));
  }
  const results = [];
  for (const [title, fragment, description = '', kind] of cases) {
    const task = { id: 501, title, description, tenant_id: 't', product_slug: 'qa', type: 'feature', output_type: 'code' };
    const env = taskKindEnv(task, { designProcedureB64: () => procedureB64('default') });
    const brief = await briefFor(
      { get: async () => null, all: async () => [] },
      task,
      {},
      { productFacts: async () => null, buildPlatformContext: async () => null },
    );
    const block = brief.sections.find((s) => s.id === 'design_lessons');
    const defaults = brief.sections.find((s) => s.id === 'ui_defaults');
    if (kind === 'edited') block.body += '!';
    if (kind === 'stale') block.body = selectLessons({ query: 'shoes' }, { reviewedVersion: 2 }).brief;
    if (kind === 'defaults') defaults.body += '!';
    if (kind === 'missing') brief.sections = [];
    if (kind) env.UI_DEFAULTS_B64 = Buffer.from(kind === 'missing' ? '' : [defaults.body, block.body].join('\n\n')).toString('base64');
    const taken = { task, brief };
    const message = [title, description].filter(Boolean).join('\n\n');
    const before = desktop(original, taken, message);
    const disabled = desktop(control, taken, message);
    const label = kind || title;
    assert.equal(sha(JSON.stringify(disabled)), sha(JSON.stringify(before)), label + ' disabled');
    const raw = Buffer.from(env.UI_DEFAULTS_B64 || '', 'base64').toString();
    const wire = { ...env, TASK_TITLE: title, TASK_DESCRIPTION: description };
    const live = title + '\0' + description;
    assert.equal(render(wire, live), raw);
    assert.equal(render(wire, live + '!', 'visible-v1'), raw);
    const initial = assemble(env, task);
    switchCopy(cli, off, on);
    let candidate = enabled;
    if (kind === 'selector' || kind === 'helper') {
      candidate = tmp + '/' + kind;
      fs.cpSync(enabled, candidate, { recursive: true });
      for (const dir of [candidate, copy]) {
        if (kind === 'selector') fs.appendFileSync(dir + '/design-lessons.cjs', '\n');
        else fs.unlinkSync(dir + '/visible-guidance.cjs');
      }
    }
    const actual = desktop(candidate, taken, message);
    const prompts = assemble(env, task);
    for (const file of ['design-lessons.cjs', 'visible-guidance.cjs']) fs.copyFileSync(source + '/' + file, copy + '/' + file);
    switchCopy(cli, on, off);
    assert.equal(sha(JSON.stringify(assemble(env, task))), sha(JSON.stringify(initial)), label + ' worker rollback');
    const expected = fragment ? render(wire, live, 'visible-v1') : raw;
    if (fragment) {
      assert.ok(expected.startsWith(raw + '\n') && expected.includes(fragment), label);
      assert.ok(Buffer.byteLength(expected.slice(expected.indexOf('Design lessons'))) <= 512);
    }
    // Chat has no server sections. Wire-only corruptions apply to connected files and worker only.
    const routes = kind && !['selector', 'helper'].includes(kind) ? 1 : 3;
    for (const [j, text] of [...actual.slice(0, routes), ...prompts].entries()) {
      const prior = [...before.slice(0, routes), ...initial][j];
      const where = label + ' route ' + j;
      if (!fragment) assert.equal(sha(text), sha(prior), where);
      else {
        assert.equal(text.split(expected).length, 2, where);
        assert.equal(text.split(fragment).length, 2, where);
        assert.ok(!prior.includes(fragment), where);
        // Desktop's legacy technical filter returned the bare picker request.
        // Everywhere else require the original block, including in compact prompts.
        if (j > 0 && j < routes && fragment === 'stable release') {
          assert.equal(prior, message);
          assert.equal(text, message + '\n\n' + expected);
        } else {
          assert.equal(prior.split(raw).length, 2, where);
          if (j < routes) assert.equal(sha(text), sha(prior.replace(raw, expected)), where);
        }
      }
      assert.ok(text.includes(title) && text.includes(description), where);
    }
    results.push({ taken, message, before });
  }
  switchCopy(enabled + '/ui-guidance.js', on, off);
  const rollback = tmp + '/rollback';
  fs.cpSync(enabled, rollback, { recursive: true });
  for (const { taken, message, before } of results) assert.deepEqual(desktop(rollback, taken, message), before);
  const report = JSON.parse(
    execFileSync(process.execPath, [worker + '/scripts/check-brief-followups.js', worker, root, legacy], { maxBuffer: 8000000 }),
  );
  assert.ok(report.ok);
  console.log(
    JSON.stringify({
      cases: cases.length,
      eligible: cases.filter((c) => c[1]).length,
      initial: report.initial.controls,
      followups: report.turns,
      paths: report.paths,
      disagreements: report.disagreements,
      repeatedHeadings: report.repeatedHeadings,
      duplicateBodies: report.duplicateBodies,
    }),
  );
}
async function run() {
  assert.equal(process.argv.length, 4, 'Supply trusted Orkosi and v0.13.4 roots');
  const args = process.argv.slice(2).map((p) => path.resolve(p));
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'desktop-visible-'));
  for (const key of Object.keys(process.env)) if (!['PATH', 'NODE_PATH'].includes(key)) delete process.env[key];
  Object.assign(process.env, { HOME: tmp, TMPDIR: tmp, NODE_ENV: 'test' });
  try {
    await check(...args, tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
