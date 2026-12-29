import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';

const tool = `#!/bin/sh
set -e
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
if [ "$1" = "--help" ]; then printf 'Usage: claude [options]\\n\\nOptions:\\n  --mcp-config <c...>  servers\\n  --settings <f>  settings\\n  --strict-mcp-config  strict\\n  -c, --continue  continue\\n  -r, --resume [id]  resume\\n'; exit 0; fi
grep -q 'orkosi-desktop integration status' .orkosi/TASK.md
provider=mcp-1234567890abcdef1234
"$ORKOSI_DESKTOP_CLI" integration status | grep "$provider"
"$ORKOSI_DESKTOP_CLI" integration describe "$provider" | grep required
"$ORKOSI_DESKTOP_CLI" integration call "$provider" echo '{"text":"QA echo"}' | grep 'untrusted_content.*QA echo'
if "$ORKOSI_DESKTOP_CLI" integration call "$provider" delete '{}'; then exit 1; fi
echo 'APPROVED ONLY'
read -r request
if "$ORKOSI_DESKTOP_CLI" integration call "$provider" echo '{}'; then exit 1; fi
echo 'ACCESS REMOVED'
`;

test('MCP tool discovery, explicit approval, product isolation, local task use and revocation', { timeout: 120000 }, async () => {
  const run = await signedIn({
    name: 'mcp-tools',
    env: (dir) => {
      const bin = path.join(dir, 'bin');
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, 'claude'), tool, { mode: 0o755 });
      return { ORKOSI_DESKTOP_TOOL_PATH: bin };
    },
  });
  const { shell, standIn } = run;
  const open = () => run.open('g-integrations', 'settings:tools');
  const panel = shell.getByRole('region', { name: 'MCP servers' });
  const press = (name) => panel.getByRole('button', { name, exact: true }).click();
  const choose = async (name) => {
    await shell.click('.rail button.nav-product');
    await shell.locator('.ok-menu-row').filter({ hasText: name }).click();
    await shell.waitForSelector('.rail .nav-product:has-text("' + name + '")');
  };
  const discover = async () => {
    await press('Add or reconnect a server');
    const token = panel.getByLabel('Bearer token (optional)');
    assert.equal(await token.getAttribute('type'), 'password');
    assert.equal(await token.inputValue(), '');
    await panel.getByLabel('Public HTTPS address').fill('https://tools.example.test/mcp');
    await token.fill('only-a-test-value');
    await press('Discover tools');
    await panel.getByText('echo', { exact: true }).waitFor();
    assert.ok(await panel.getByRole('button', { name: 'Approve selected tools' }).isDisabled());
    await panel.getByRole('checkbox', { name: /echo/ }).check();
  };
  try {
    await open();
    await discover();
    assert.ok(!standIn.api.state.mcp);
    await choose('Quay Books');
    await open();
    assert.equal(await panel.locator('input').count(), 0);
    await choose('Harbor Cafe');
    await open();
    await discover();
    await press('Approve selected tools');
    await panel.getByRole('button', { name: 'Disconnect' }).waitFor();
    await run.shot('mcp-approved');
    assert.deepEqual(standIn.api.state.mcp['harbor-cafe'][0].actions, [{ name: 'echo' }]);
    assert.equal(await panel.locator('input').count(), 0);
    await choose('Quay Books');
    await open();
    assert.equal(await panel.getByText('tools.example.test').count(), 0);
    await choose('Harbor Cafe');
    const tasks = await run.open('g-home', 'tasks');
    await tasks.getByText('Add opening hours to the home page', { exact: true }).first().click();
    await shell.click('button:has-text("Build it on this computer")');
    await shell.waitForSelector('.ws');
    await shell.waitForFunction(() => window.orkosiScreens().some((t) => t.includes('APPROVED ONLY')));
    const calls = () => standIn.calls.filter((c) => c.path.endsWith('/integrations/call'));
    assert.deepEqual(
      calls().map((c) => c.body.action),
      ['describe', 'echo', 'delete'],
    );
    assert.ok(calls().every((c) => c.path === '/tasks/501/integrations/call'));
    assert.ok(!JSON.stringify(calls()).includes('only-a-test-value'));
    await open();
    await press('Disconnect');
    await shell.locator('.dialog').getByRole('button', { name: 'Disconnect', exact: true }).click();
    await panel.getByText('tools.example.test').waitFor({ state: 'detached' });
    await shell.click('.rail .ws-row:has-text("Add opening hours")');
    await shell.click('.term-pane:not([hidden]) .term-host');
    await shell.keyboard.type('retry\n');
    await shell.waitForFunction(() =>
      window.orkosiScreens().some((t) => t.includes('ACCESS REMOVED') && t.includes('Server disconnected')),
    );
    assert.equal(calls().length, 4);
    await run.shot('mcp-revoked');
    run.clean();
  } catch (error) {
    console.log(await shell.evaluate(() => window.orkosiScreens?.().join('\n')));
    throw error;
  } finally {
    await run.done();
  }
});
