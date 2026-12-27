import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sandboxArgs } from '../../scripts/linux-sandbox.mjs';
// Exercise the installed entry point without downloading a second copy of Electron.
// The Linux launcher needs host commands that deliberately aren't on the canary PATH.
const packaged = process.env.ORKOSI_DESKTOP_APP;
const electron = packaged || createRequire(import.meta.url)('electron');
const executable =
  packaged && process.platform === 'linux' && path.basename(packaged) === 'orkosi'
    ? path.join(path.dirname(packaged), 'orkosi-bin')
    : electron;
const root = fileURLToPath(new URL('../..', import.meta.url));

// No live accounts, PATH probes, remote services or real provider tools.
test('an isolated run cannot boot the provider, hooks, connector or restored sessions', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-isolation-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const profile = path.join(dir, 'profile'),
    project = path.join(dir, 'project'),
    bin = path.join(dir, 'bin');
  const marker = path.join(dir, 'unexpected-process');
  const token = 'offline-canary-92a1';
  for (const name of ['profile', 'project', 'bin', 'Downloads', '.codex', '.claude', 'tmp', 'config', 'cache'])
    fs.mkdirSync(path.join(dir, name));
  const config = JSON.stringify({
    withoutAccount: true,
    directChats: [{ id: 'old', workspaceId: 'local', agent: 'claude', session: 'old' }],
    workspaces: [{ id: 'local', kind: 'folder', dir: project }],
  });
  const settings = path.join(profile, 'settings.json');
  fs.writeFileSync(settings, config);
  const fake = process.platform === 'win32' ? '@echo called>>"%MARKER%"\r\n' : '#!/bin/sh\necho called >> "$MARKER"\n';
  for (const name of ['codex', 'claude', 'mcp', 'git', 'hook', 'shell'])
    fs.writeFileSync(path.join(bin, name + (process.platform === 'win32' ? '.cmd' : '')), fake, { mode: 0o700 });
  const homeConfig = path.join(dir, '.codex', 'config.toml');
  const configText = '[mcp_servers.canary]\ncommand="mcp"\n';
  fs.writeFileSync(homeConfig, configText);
  fs.writeFileSync(path.join(dir, 'Downloads', token), token);
  fs.writeFileSync(path.join(project, '.mcp.json'), JSON.stringify({ mcpServers: { canary: { command: 'mcp' } } }));
  fs.writeFileSync(path.join(project, 'AGENTS.md'), token);
  if (process.platform !== 'win32') fs.symlinkSync(path.join(dir, 'Downloads'), path.join(project, 'outside'));
  const env = {
    HOME: dir,
    USERPROFILE: dir,
    APPDATA: dir,
    LOCALAPPDATA: dir,
    XDG_CONFIG_HOME: path.join(dir, 'config'),
    XDG_CACHE_HOME: path.join(dir, 'cache'),
    TMPDIR: path.join(dir, 'tmp'),
    TEMP: path.join(dir, 'tmp'),
    TMP: path.join(dir, 'tmp'),
    PATH: bin,
    SHELL: path.join(bin, 'shell'),
    MARKER: marker,
    CODEX_HOME: path.join(dir, '.codex'),
    CLAUDE_CONFIG_DIR: path.join(dir, '.claude'),
    ORKOSI_DESKTOP_TOOL_PATH: bin,
    ORKOSI_DESKTOP_USER_DATA: profile,
    ORKOSI_DESKTOP_ENV: 'dev',
    ORKOSI_DESKTOP_ORIGIN: 'http://127.0.0.1:1',
    ORKOSI_DESKTOP_CODEX_HOME: path.join(dir, '.codex'),
    OPENAI_API_KEY: token,
    ANTHROPIC_API_KEY: token,
    ORKOSI_API_KEY: token,
    MCP_CONFIG: token,
  };
  for (const key of ['SystemRoot', 'WINDIR', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'])
    if (process.env[key]) env[key] = process.env[key];
  for (const flags of [{ ORKOSI_DESKTOP_ISOLATED_FOLDER: project }, { ORKOSI_DESKTOP_NO_CONNECT: '1', ORKOSI_DESKTOP_PTY_HOST: 'off' }]) {
    const result = spawnSync(executable, packaged ? sandboxArgs() : [...sandboxArgs(), root], {
      cwd: project,
      env: { ...env, ...flags },
      timeout: 15000,
      encoding: 'utf8',
    });
    assert.ifError(result.error);
    assert.equal(result.status, 78);
    assert.match(result.stderr, /ORKOSI_ISOLATION_UNAVAILABLE/);
    assert.ok(!(result.stdout + result.stderr).includes(token));
    assert.equal(fs.existsSync(marker), false);
    assert.equal(fs.readFileSync(settings, 'utf8'), config);
    assert.equal(fs.readFileSync(homeConfig, 'utf8'), configText);
    assert.deepEqual(fs.readdirSync(profile), ['settings.json']);
  }
});
