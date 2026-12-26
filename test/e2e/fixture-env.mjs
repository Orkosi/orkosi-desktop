import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A test that installs one fake must never discover the other providers from the developer's PATH.
// Project only the utilities needed by the fixtures. In particular, do not add the whole npm bin.
const commands =
  'awk basename bash cat chmod cp curl cut date dd dirname echo env find git grep head kill ls mkdir mktemp mv printf ps pwd readlink rm sed sh sleep sort stty tail tee test touch id tr uname wc which xargs zsh'.split(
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
    // Windows tests use the system shell. Never search the user's global npm directories.
    if (host.SystemRoot) search.push(path.join(host.SystemRoot, 'System32'));
    result.APPDATA = result.LOCALAPPDATA = home;
    if (host.ComSpec) result.ComSpec = host.ComSpec;
  }
  const toolPath = search.join(path.delimiter) || tools;
  return {
    ...env,
    ...result,
    HOME: home,
    USERPROFILE: home,
    TMPDIR: host.TMPDIR || '/tmp',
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
