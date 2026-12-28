# Orkosi for desktop, for agents

Orkosi for desktop is the Orkosi app for macOS, Windows and Linux: every page of Orkosi as a screen of the app, and
"Build on this computer", where the tasks of an Orkosi product (and any folder) are worked on by the person's own
coding tool. This file has what an agent needs to install it for a person, check their computer, and work on its
code. [README.md](README.md) says what the app does; [docs/RELEASE.md](docs/RELEASE.md) how a release is made.

Three things hold everywhere below:

- **A sign-in belongs to its person.** Never ask for, read, copy or type a password, a key or a sign-in of Orkosi,
  Claude, ChatGPT, GitHub or anything else. The person signs in themselves, in the app or in the tool's own window.
- **Install and change only what was asked.** The app installs no coding tool, and neither do you unless the person
  says so.
- **Nothing here spends anybody's subscription.** The tests use a stand-in coding tool and a stand-in of Orkosi.

## Install it (an agent, no browser)

Needs `curl` and, on a Mac, nothing else; on Linux also `tar`. No administrator right, no password, no Node.js.

```sh
curl -fsSL https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.sh | sh -s -- --no-open
```

- It finds the system and the processor, downloads that build of the newest release, checks it against the
  release's `SHA256SUMS.txt`, and puts the app in place. A download that does not match its checksum installs
  nothing and exits 1.
- It prints `Orkosi <version> is in <place>` when it is done, and one line on `stderr` with exit 1 when it is not.
  Run it again after a failure: it starts over and leaves nothing half-installed.
- A Mac gets `/Applications/Orkosi.app` (`~/Applications/Orkosi.app` when `/Applications` cannot be written). Linux
  gets the app in `~/.local/share/orkosi-desktop`, the command `orkosi` in `~/.local/bin` and an entry in the
  applications menu.
- `--dry-run` says what would be downloaded and where it would go, and changes nothing. Run it first when the
  person wants to see before they agree.
- `--dir <folder>` puts the app elsewhere; `--version 0.13.2` takes one version (0.13.2 or later); `--open` and
  `--no-open` decide whether the app is opened at the end (without either, it opens only when a person runs the
  script in a terminal); `--uninstall` takes the app away and leaves the person's folders and settings.
- The app must not be open while it is replaced: the script says so and stops. Ask the person to quit it.
- It never empties a folder that holds something else: with `--dir`, give an empty folder or one that holds Orkosi.

On Windows, in PowerShell:

```powershell
$env:ORKOSI_OPEN = 'no'; irm https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.ps1 | iex
```

It unpacks the app into `%LOCALAPPDATA%\Programs\Orkosi` and adds it to the Start menu. `$env:ORKOSI_DIR` and
`$env:ORKOSI_VERSION` choose a destination and a release. The Windows runners check both x64 and ARM64.
Use a dedicated empty folder. Starting with the 0.16.0 script, a script installation records the file list
in `.orkosi-install`. To remove one, run `.\install.ps1 -Uninstall` with the same destination. It preserves
settings and refuses a folder containing extra files or links. If a legacy folder cannot be verified,
leave it intact and install in a new folder. Use Windows Settings for the standalone `.exe` installer.

To check an install without opening the app:

```sh
defaults read /Applications/Orkosi.app/Contents/Info CFBundleShortVersionString   # a Mac: the version
codesign --verify --deep --strict /Applications/Orkosi.app && echo sealed          # a Mac: the app is whole
test -x ~/.local/share/orkosi-desktop/orkosi && echo installed                    # Linux
```

`scripts/install.sh` and `scripts/install.ps1` are the scripts, `scripts/release-assets.mjs` makes the files of a
release they need, `test/install.test.js` tests both. A release built by GitHub's runners also holds an installer
for Windows (`.exe`) and Linux (`.AppImage`, `.deb`); the scripts keep to the archives, which need no
administrator right (`test/release-kinds.test.js`).

## Check the computer (an agent)

The app works with what is on the computer. Say what is there; install or sign in to nothing unless asked.

```sh
for tool in claude codex gemini cursor-agent opencode; do command -v "$tool" >/dev/null && echo "$tool: found" || echo "$tool: not found"; done
git --version
gh auth status        # GitHub's own tool: pull requests, issues and checks in the app go through it
```

- At least one coding tool has to be installed and signed in by the person for a task to be built. When none is,
  give them the tool's own install line (Claude Code: `npm install -g @anthropic-ai/claude-code`; Codex:
  `npm install -g @openai/codex`) and let them run it and sign in.
- `git` is needed. `gh` is needed only for pull requests, issues and checks of GitHub; `glab` for GitLab.
- The app finds twenty-three more tools when they are installed (`src/main/agents.js` has the list).

## The first open (a person)

Open the app (`open -a Orkosi` on a Mac, `orkosi` on Linux, the Start menu on Windows). From here on it is the
person's:

1. They sign in to Orkosi in the app. An agent never does this for them.
2. The app shows the steps to a first task built on this computer: signed in, this computer connected, a coding
   tool found, a product, a first task. Each step is checked against the computer as it is.
3. Building a task of a product for the first time asks for their GitHub account, connected on GitHub's own page.

Install the latest Mac disk image in Applications before launching it. Verify the signature and notarization
with `spctl --assess --type execute --verbose /Applications/Orkosi.app`. If verification fails, stop and
check the download and version. Keep Gatekeeper enabled. Windows builds may lack a publisher certificate.
Without an Orkosi account the app still opens any folder:
terminals, branches in folders of their own, a chat with the coding tool, commit, push.

## Work with Orkosi from a coding tool

- A coding tool the app starts in a task's folder is connected to Orkosi's own tools (MCP) once the computer is
  connected. The brief of the task is in `.orkosi/TASK.md` of that folder. When the work is done and committed, the
  person presses "Hand back": Orkosi's checks, review and deploy take it from there.
- A task built here follows Orkosi's own pipeline: the tool is told what Orkosi's builder is told (`src/main/brief.js`
  writes the `brief` of the take answer as files git never sees), the product's declared checks run before the
  hand-back and after each turn of the tool, with what fails given back to it for up to two rounds
  (`src/main/own-checks.js`), files that look like secrets stop the hand-back (`src/main/own-secrets.js`), and what a
  computer lacks is said before the task is taken (`src/main/ready.js`). On Windows the Claude Code hooks run in
  PowerShell with the app's own runtime. The Windows unit suite runs the generated PowerShell command with
  Node and a local hook server. Project setup and archive scripts use Git Bash on Windows.
- Inside a terminal of the app, `orkosi-desktop` (also `$ORKOSI_DESKTOP_CLI`) lets the tool at work start other
  tools in folders of their own, wait for them and read what they came to. `orkosi-desktop help` lists it.
- Without the app, an assistant reaches Orkosi through its connector or its REST API:
  [orkosi.com/build-with](https://orkosi.com/build-with) has one page per assistant.

## Work on the code

```sh
git clone https://github.com/Orkosi/orkosi-desktop && cd orkosi-desktop
npm install
npm run dev        # the app with the interface served by Vite
npm start          # the app from the built interface
```

Node.js 22 or later. A stage of Orkosi other than production: Settings in the app, or `ORKOSI_DESKTOP_ENV=dev`.

| Folder            | What it is                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `src/main/`       | the main process (CommonJS): the session, the terminals, git, the tools, every `ipc` request |
| `src/daemon/`     | the process that owns the terminals, so they outlive the app                                 |
| `src/preload/`    | the fixed list of requests the interface may make                                            |
| `src/renderer/`   | the interface: React, Vite, Orkosi's brand tokens and pixel icons                            |
| `test/`           | the logic of the main process, without Electron (`npm test`)                                 |
| `test/e2e/`       | the real app against a stand-in of Orkosi and a stand-in coding tool (`npm run test:e2e`)    |
| `scripts/`        | the dev server, the installers (`dist.mjs`), a release's files, the install scripts          |
| `native/`         | the dictation helper for a Mac (Swift, the system's own recogniser; `npm run speech:mac`)    |
| `build/`, `docs/` | the icons of the app; the release notes, the pictures of the README                          |

### Rules

- Plain JavaScript everywhere: CommonJS in `src/main` and `src/preload`, ES modules and React in `src/renderer`.
  No TypeScript source.
- The interface reaches the computer only through the fixed lists of requests in `src/preload/shell.js`. A new
  request is added there, handled in `src/main/ipc.js`, and answers `{ ok, value }` or `{ ok: false, error }`.
- Orkosi's pages are screens of the app, drawn from Orkosi's own API (`src/renderer/src/orkosi`). No page of the
  website is shown inside the app and the app has no browser view of it; only a payment page or another service's
  consent page opens, in the person's own browser.
- The left bar is the website's (`orkosi/nav.json`, a whole copy, never edited by hand) with what the app changes
  written in `orkosi/nav-desktop.json`: `leftOut` for a page that only makes sense on the website, `merged` for a
  page whose content is shown inside another page (`into`, at `tab`), `labels` for a page that now holds more than
  its website name says. Each entry carries its reason. A merged page's id still leads to the page that holds it
  (`placeOf` in `orkosi/nav.js`) and the search still finds it by name; `test/nav-desktop.test.js` holds the rules.
- A coding tool is the person's own program with the person's own sign-in. The app never reads, stores or
  forwards that sign-in, and never says it "uses your subscription". The one exception is a switch the person
  turns on themselves (the plan meter, `src/main/limits-ask.js`: one for Claude Code and Anthropic's usage
  address, one for Cursor Agent and Cursor's own site): then the sign-in that tool keeps is read at the moment of
  asking that one address, kept in memory alone, sent to that host and nowhere else, and never written or logged.
  Off, nothing is read. No browser's cookies, ever.
- Git credentials are the person's own. The app runs their git and explains a refusal in words.
- Terminals live in their own process (`src/daemon/pty-host.js`, reached through `src/main/pty-client.js`), which
  runs as plain Node outside the app's archive: it may require only Node itself and the packages copied beside it
  by `extraResources` in `electron-builder.yml` (never from `app.asar.unpacked`: node-pty breaks there). It ends by
  itself when no app is connected and no terminal is alive; a test that starts one checks it is gone (`hostGone`
  in `test/e2e/launch.mjs`). Nothing keeps running after a quit unless the person chose "Keep running".
- A file is read and written only inside its workspace's folder (`src/main/files.js` refuses a path that leaves it,
  also through a link). GitHub is asked only through the person's own `gh`, and only for a repository of GitHub.
- A coding tool's state comes from the tool: its hook (Claude Code), else what it says in its own output
  (`src/main/term-signals.js`). The app writes nothing into a tool's own settings to get it.
- A chat is the person's own tool in one of two ways. Claude Code is driven without a terminal, by the lines it
  speaks itself when run that way (`src/main/direct-chat.js`); the other tools keep their terminal, the messages are
  read from the record the tool itself writes (`src/main/transcript*.js`: Claude Code's and Codex's and Gemini
  CLI's files of lines, Cursor Agent's store, opencode's database; on another computer a file of lines is read
  through the person's own ssh into a mirror here, `src/main/remote-chat.js`) and a message is typed into the
  terminal. A tool with no record the app can read keeps its terminal and the Chat choice says so. The app never
  talks to the tool's maker. Full access is the person's choice for one conversation, behind a second yes, and
  never a default.
- The app follows Orkosi's own path for a task its owner builds (`take`, `hand-back`, `give-back` of the public
  API) and adds no second path. What the server refuses, the app shows in the server's words.
- A folder the person added is never deleted by the app, only forgotten. A folder the app made is removed only
  when it holds no unsaved work, or after the person says yes.
- Dictation keeps the sound on the computer: the recogniser is the system's own, reached through
  `native/speech-mac` (held to on-device recognition) and `src/main/speech.js`; the app never sends sound to a
  service and never records it. Where no such recogniser exists the interface draws no microphone
  (`speech:available`). The tests use a stand-in helper (`test/e2e/speech-stand-in.mjs`) and ask the system nothing.
- Orkosi's brand: the tokens in `src/renderer/src/styles.css`, the pixel icons of `glyphs.json` (copied from the
  monorepo's `frontend/src/icons/glyphs`; a missing one is drawn there first), no icon package, no emoji.
- Words on screen are plain: no internal identifiers, no jargon.

### Checks before a push

```bash
npm run lint && npm run format:check && npm test && npm run build:ui && npm run test:e2e
```

`npm test` runs the main-process logic without Electron. `npm run test:e2e` drives the real app against a local
stand-in of Orkosi (`test/e2e/stand-in.mjs`) and a stand-in coding tool: it never touches an Orkosi stage and
spends nobody's subscription. Never point a test at production. A change of the take / hand-back flow, of
folders, of the terminals, of the chat or of the files extends one of the end-to-end tests.

Test runs set `ORKOSI_DESKTOP_USER_DATA` (their own profile, no keychain, no quit question),
`ORKOSI_DESKTOP_ORIGIN` (the stand-in), `ORKOSI_DESKTOP_WORKSPACES` and `ORKOSI_DESKTOP_TOOL_PATH`.

For one suite per process with per-file TAP output in `e2e-results/`, run `node test/e2e/run-platform.mjs`.
Append `1 3` for the first of three groups. Set `ORKOSI_DESKTOP_APP` to the installed executable to run against
it. On a headless Linux machine use `xvfb-run -a`. Windows tests with shell fixtures use Git for Windows and
the system .NET Framework compiler. See [the build matrix](docs/RELEASE.md#the-builds-github-can-make).

### Orca

The Build place follows Orca (github.com/stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.). A file adapted
from it keeps Orca's copyright line and the MIT notice at its top and is listed in NOTICE.md.
