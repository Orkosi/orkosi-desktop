'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { isolatedLaunch } = require('../src/main/local-isolation');

test('isolation is explicit or the former unconnected trial profile, never a normal profile or account alone', () => {
  for (const env of [
    {},
    { ORKOSI_DESKTOP_USER_DATA: '/fake' },
    { ORKOSI_DESKTOP_NO_CONNECT: '1' },
    { ORKOSI_DESKTOP_USER_DATA: '/fake', ORKOSI_DESKTOP_SKIP_DEVICE_KEY: '1' },
    { CODEX_HOME: '/home/fake/.codex', MCP_CONFIG: 'fake' },
  ])
    assert.equal(isolatedLaunch(env), false);
  for (const env of [
    { ORKOSI_DESKTOP_ISOLATED_FOLDER: '' },
    { ORKOSI_DESKTOP_ISOLATED_FOLDER: '../invalid' },
    { ORKOSI_DESKTOP_USER_DATA: '/fake', ORKOSI_DESKTOP_NO_CONNECT: '1' },
  ])
    assert.equal(isolatedLaunch(env), true);
});

test('unsupported isolation stops before profile reads, shell discovery, IPC registration or single-instance forwarding', () => {
  const source = fs.readFileSync(require.resolve('../src/main/index'), 'utf8');
  for (const settings of [
    { ORKOSI_DESKTOP_ISOLATED_FOLDER: '/synthetic/project' },
    { ORKOSI_DESKTOP_USER_DATA: '/synthetic/profile', ORKOSI_DESKTOP_NO_CONNECT: '1' },
  ]) {
    const env = Object.freeze({
      ...settings,
      PATH: 'canary',
      HOME: 'canary',
      ORKOSI_DESKTOP_DEV_URL: 'canary',
      ORKOSI_DESKTOP_TOOL_PATH: 'canary',
      CODEX_HOME: 'canary',
      CLAUDE_CONFIG_DIR: 'canary',
      MCP_CONFIG: 'canary',
    });
    const calls = [];
    const load = (id) => {
      if (id === './local-isolation') return require('../src/main/local-isolation');
      if (id === 'node:fs')
        return {
          writeSync(fd, text) {
            assert.equal(fd, 2);
            assert.match(text, /ORKOSI_ISOLATION_UNAVAILABLE/);
            assert.doesNotMatch(text, /canary|synthetic/);
            calls.push('refused');
          },
        };
      if (id === 'electron')
        return {
          app: {
            exit(code) {
              calls.push(code);
            },
          },
        };
      assert.fail('Unexpected normal startup module ' + id);
    };
    vm.runInNewContext('(function(require,process){' + source + '\n})')(load, { env });
    assert.deepEqual(calls, ['refused', 78]);
  }
});
