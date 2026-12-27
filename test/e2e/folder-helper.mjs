// folder-helper.mjs — a run of the app in folders of its own: two small repositories, a stand-in coding tool, no
// Orkosi connection. For the tests that need nothing more than work in a folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { launch, close, hostGone } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';

// a stand-in coding tool that does as it is told: "work" (then says it finished), "ask" (then waits for a yes)
const FAKE_TOOL = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi
say() { printf '{"hook_event_name":"%s","session_id":"sess-7","tool_name":"%s"}' "$1" "$2" | sh "$ORKOSI_HOOK_SCRIPT"; }
for arg in "$@"; do last="$arg"; done
# Long worktree names can wrap mid-prompt on a narrow terminal. Keep the two facts on separate lines.
echo "STAND-IN TOOL started in $(basename "$PWD")"
printf 'told: %s\\n' "$last"
say SessionStart
case "$last" in *"finish at once"*) say UserPromptSubmit; sleep 1; echo "ALL DONE"; say Stop ;; esac
while IFS= read -r line; do
  say UserPromptSubmit
  sleep 2
  case "$line" in
    ask) echo "MAY I?"; say PermissionRequest Bash ;;
    *) echo "DID: $line"; say Stop ;;
  esac
done
`;

export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/**
 * Starts the app on two folders ("my-site" and "my-shop") already in its list.
 * @returns the window, `menu(label)` (presses a line of the Build menu), `shot(name)`, `kept()` (the app's settings as
 *   they are on the disk), `errors` (of the page), `end()`
 */
export async function startInFolders() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-e2e-')));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'claude'), FAKE_TOOL, { mode: 0o755 });
  const repos = ['my-site', 'my-shop'].map((name) => {
    const repo = path.join(dir, name);
    fs.mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'README.md'), `# ${name}\n`);
    git(repo, 'add', '-A');
    git(repo, '-c', 'user.name=Me', '-c', 'user.email=me@example.test', 'commit', '-q', '-m', 'first version');
    return repo;
  });
  const standIn = await startStandIn({ dir: path.join(dir, 'orkosi') });
  const userData = path.join(dir, 'profile');
  const { app, shell } = await launch({
    userData,
    env: {
      ORKOSI_DESKTOP_ORIGIN: standIn.origin,
      ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces'),
      ORKOSI_DESKTOP_TOOL_PATH: [bin, '/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].join(path.delimiter),
    },
  });
  const errors = [];
  shell.on('pageerror', (e) => errors.push(e.message));
  const shots = process.env.SHOTS || null;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  await shell.click('button[aria-label="Build"]');
  for (const repo of repos) {
    // the system's folder window cannot be driven: it answers the folder
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, repo);
    await shell.click('.rail button[aria-label="Open a folder"]');
    await shell.waitForFunction((name) => document.querySelector('.ws .bar-title')?.textContent === name, path.basename(repo));
  }
  return {
    app,
    shell,
    dir,
    repos,
    errors,
    shot: async (name) => shots && shell.screenshot({ path: path.join(shots, `${name}.png`) }),
    kept: () => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')),
    open: async (name) => {
      await shell.click(`.rail .ws-row:has(.task-title:text-is("${name}"))`);
      await shell.waitForFunction((title) => document.querySelector('.ws .bar-title')?.textContent === title, name);
    },
    onScreen: (words) =>
      shell.waitForFunction((wanted) => window.orkosiScreens().some((text) => text.includes(wanted)), words, { timeout: 20000 }),
    menu: (label) =>
      app.evaluate(({ Menu }, wanted) => {
        const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
        build.submenu.items.find((item) => item.label === wanted).click();
      }, label),
    async end() {
      await close(app);
      await hostGone(userData);
      await standIn.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
