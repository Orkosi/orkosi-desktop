import fs from 'node:fs';
import { gitCmd } from '../fixtures/posix-host.cjs';
import { windowsFixtures } from './windows-fixtures.mjs';
import os from 'node:os';
import path from 'node:path';

// A test that installs one fake must never discover the other providers from the developer's PATH.
// Project only the utilities needed by the fixtures. In particular, do not add the whole npm bin.
const commands =
  'awk basename bash cat chmod cp curl cut date dd dirname echo env find git grep head kill ls lsof mkdir mktemp mv printf ps pwd readlink rm sed sh sleep sort ss stat stty tail tee test touch id tr true uname unshare wc which xargs zsh'.split(
    ' ',
  );

export function fixtureEnv(userData, env, host = process.env) {
  const home = path.join(userData, 'fixture-home');
  const tools = path.join(home, 'tools');
  fs.mkdirSync(tools, { recursive: true });
  const result = {};
  for (const key of ['SystemRoot', 'WINDIR', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'LANG', 'LC_ALL', 'TZ']) {
    if (host[key]) result[key] = host[key];
  }
  // xvfb-run writes its display cookie outside the fixture home.
  if (process.platform === 'linux' && host.DISPLAY && host.XAUTHORITY) result.XAUTHORITY = host.XAUTHORITY;
  // The runner starts the AppImage without a FUSE mount. Forward only that opt-in,
  // never APPIMAGE itself or the build host's environment.
  if (process.platform === 'linux' && host.APPIMAGE_EXTRACT_AND_RUN === '1') result.APPIMAGE_EXTRACT_AND_RUN = '1';
  // Download tests create a fresh destination before launch to avoid a native save dialog.
  const save = env.ORKOSI_DESKTOP_SAVE_DIR ?? host.ORKOSI_DESKTOP_SAVE_DIR;
  if (save) {
    if (
      path.dirname(save) !== os.tmpdir() ||
      !/^orkosi-[a-z-]+-[a-z0-9]{6}$/i.test(path.basename(save)) ||
      !fs.lstatSync(save).isDirectory()
    )
      throw new Error('The fixture save directory must be a temporary test folder');
    result.ORKOSI_DESKTOP_SAVE_DIR = save;
  }
  const renderer = env.ORKOSI_DESKTOP_DEV_URL ?? host.ORKOSI_DESKTOP_DEV_URL;
  if (renderer) {
    const url = new URL(renderer);
    if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      throw new Error('The fixture renderer must use a loopback URL');
    result.ORKOSI_DESKTOP_DEV_URL = url.href;
  }
  const bin = path.resolve(userData, '..', 'bin');
  const locations = (env.ORKOSI_DESKTOP_TOOL_PATH || '').split(path.delimiter);
  const search = locations.includes(bin) ? [bin] : [];
  if (process.platform !== 'win32') {
    for (const name of [...commands, 'node', 'npm']) {
      const dirs = ['node', 'npm'].includes(name) ? [path.dirname(process.execPath)] : ['/usr/bin', '/bin'];
      const source = dirs.map((dir) => path.join(dir, name)).find((candidate) => fs.existsSync(candidate));
      const link = path.join(tools, name);
      if (source && !fs.existsSync(link)) fs.symlinkSync(source, link);
    }
    search.push(tools);
    result.SHELL = '/bin/sh';
  } else {
    // Only the system utilities, Git's command directory and two Node entry points. Adding PATH wholesale
    // would allow a real coding tool or a global npm shim into the test.
    if (host.SystemRoot) {
      const system = path.join(host.SystemRoot, 'System32');
      search.push(system, path.join(system, 'WindowsPowerShell', 'v1.0'));
      result.ComSpec = path.join(system, 'cmd.exe');
      result.PATHEXT = '.COM;.EXE;.BAT;.CMD';
    }
    const git = gitCmd(host);
    if (git) {
      search.push(git);
      if (search.includes(bin) && fs.existsSync(bin)) windowsFixtures(bin, git);
      if (env.ORKOSI_DESKTOP_SPEECH_HELPER && fs.existsSync(env.ORKOSI_DESKTOP_SPEECH_HELPER)) {
        const helper = env.ORKOSI_DESKTOP_SPEECH_HELPER;
        if (path.basename(helper) !== 'orkosi-speech' || !path.resolve(helper).startsWith(path.resolve(userData, '..') + path.sep))
          throw new Error('Expected the speech fixture in the test folder');
        windowsFixtures(path.dirname(helper), git);
        result.ORKOSI_DESKTOP_SPEECH_HELPER = helper + '.exe';
      }
    }
    const node = path.join(tools, 'node.exe');
    if (!fs.existsSync(node)) {
      try {
        fs.linkSync(process.execPath, node);
      } catch {
        fs.copyFileSync(process.execPath, node);
      }
    }
    const npm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    if (fs.existsSync(npm)) fs.writeFileSync(path.join(tools, 'npm.cmd'), `@echo off\r\n"%~dp0node.exe" "${npm}" %*\r\n`);
    search.push(tools);
    result.APPDATA = result.LOCALAPPDATA = home;
  }
  const toolPath = search.join(path.delimiter) || tools;
  return {
    ...env,
    ...result,
    HOME: home,
    USERPROFILE: home,
    TMPDIR: host.TMPDIR || (process.platform === 'win32' ? home : '/tmp'),
    TMP: host.TMP || home,
    TEMP: host.TEMP || home,
    PATH: toolPath,
    ORKOSI_DESKTOP_TOOL_PATH: toolPath,
    ORKOSI_DESKTOP_UPDATE_FEED: env.ORKOSI_DESKTOP_UPDATE_FEED || 'http://127.0.0.1:1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    npm_config_offline: 'true',
  };
}
