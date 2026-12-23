# Orkosi for desktop: guide for agents

The Orkosi app for macOS, Windows and Linux: every page of Orkosi as a screen of the app itself, and "Build on this
computer" (tasks of Orkosi products, and any folder, worked on by the person's own coding tool). README.md says what
it does and how it is laid out; docs/RELEASE.md how installers are made and published.

## Rules

- Plain JavaScript everywhere: CommonJS in `src/main` and `src/preload`, ES modules and React in `src/renderer`.
  No TypeScript source.
- The interface reaches the computer only through the fixed lists of requests in `src/preload/shell.js`. A new
  request is added there, handled in `src/main/ipc.js`, and answers `{ ok, value }` or `{ ok: false, error }`.
- Orkosi's pages are screens of the app, drawn from Orkosi's own API (`src/renderer/src/orkosi`). No page of the
  website is shown inside the app and the app has no browser view of it; only a payment page or another service's
  consent page opens, in the person's own browser.
- A coding tool is the person's own program with the person's own sign-in. The app never reads, stores or
  forwards that sign-in, and never says it "uses your subscription".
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
  read from the file the tool itself writes (`src/main/transcript.js`) and a message is typed into the terminal.
  The app never talks to the tool's maker. Full access is the person's choice for one conversation, behind a second
  yes, and never a default.
- The app follows Orkosi's own path for a task its owner builds (`take`, `hand-back`, `give-back` of the public
  API) and adds no second path. What the server refuses, the app shows in the server's words.
- A folder the person added is never deleted by the app, only forgotten. A folder the app made is removed only
  when it holds no unsaved work, or after the person says yes.
- Orkosi's brand: the tokens in `src/renderer/src/styles.css`, the pixel icons of `glyphs.json` (copied from the
  monorepo's `frontend/src/icons/glyphs`; a missing one is drawn there first), no icon package, no emoji.
- Words on screen are plain: no internal identifiers, no jargon.

## Checks before a push

```bash
npm run lint && npm run format:check && npm test && npm run build:ui && npm run test:e2e
```

`npm test` runs the main-process logic without Electron. `npm run test:e2e` drives the real app against a local
stand-in of Orkosi (`test/e2e/stand-in.mjs`) and a stand-in coding tool: it never touches an Orkosi stage and
spends nobody's subscription. Never point a test at production. A change of the take / hand-back flow, of
folders, of the terminals, of the chat or of the files extends one of the end-to-end tests.

Test runs set `ORKOSI_DESKTOP_USER_DATA` (their own profile, no keychain, no quit question),
`ORKOSI_DESKTOP_ORIGIN` (the stand-in), `ORKOSI_DESKTOP_WORKSPACES` and `ORKOSI_DESKTOP_TOOL_PATH`.

## Orca

The Build place follows Orca (github.com/stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.). A file adapted
from it keeps Orca's copyright line and the MIT notice at its top and is listed in NOTICE.md.
