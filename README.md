<a href="#install"><img src="docs/images/banner.png" alt="Orkosi for desktop: your product, built on your own computer, with the coding tool you already use. For macOS, Windows and Linux." width="100%"></a>

<h3 align="center">Orkosi for desktop builds the tasks of your product on your own computer, with the coding tool you already use</h3>

<p align="center">
  <img src="docs/images/tools/claude-code.png" alt="Claude Code" title="Claude Code" height="36" hspace="8">
  <img src="docs/images/tools/codex.png" alt="Codex" title="Codex" height="36" hspace="8">
  <img src="docs/images/tools/gemini-cli.png" alt="Gemini CLI" title="Gemini CLI" height="36" hspace="8">
  <img src="docs/images/tools/cursor.png" alt="Cursor Agent" title="Cursor Agent" height="36" hspace="8">
  <img src="docs/images/tools/opencode.png" alt="opencode" title="opencode" height="36" hspace="8">
</p>

<p align="center">
  <a href="#install"><b>Download for macOS, Windows and Linux</b></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#install-with-your-agent"><b>Install with your agent</b></a>
</p>

<p align="center">
  <a href="https://github.com/Orkosi/orkosi-desktop/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/Orkosi/orkosi-desktop?label=release&amp;color=0051FF"></a>
  <a href="https://github.com/Orkosi/orkosi-desktop/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/Orkosi/orkosi-desktop/total?label=downloads&amp;color=0051FF"></a>
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-0051FF"></a>
  <img alt="Systems: macOS, Windows, Linux" src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-1b1b1f">
  <a href="https://orkosi.com"><img alt="Website" src="https://img.shields.io/badge/website-orkosi.com-black"></a>
</p>

[Orkosi](https://orkosi.com) builds, hosts and grows software products with AI agents. This is its open-source app
for the desktop: take a task of your product, let Claude Code, Codex or another coding tool you have installed build
it in a folder of your own computer, and hand the branch back. Orkosi reviews it and ships it like every other task.
It is also a plain workspace for any folder of the computer, with no Orkosi account: terminals, a branch in a folder
of its own, a chat with your coding tool, commit, push, pull requests.

## Install with your agent

Paste this prompt into Claude Code, Codex or Gemini CLI. The agent installs the app and checks the computer with
you, by the steps of [`AGENTS.md`](AGENTS.md).

```text
Install Orkosi for desktop (https://github.com/Orkosi/orkosi-desktop) on this computer.
Follow its AGENTS.md:
1. "Install it (an agent, no browser)": run install.sh of the latest release (install.ps1 on
   Windows). It checks the download against the release's SHA256SUMS.txt. Tell me where the
   app is and which version it is.
2. "Check the computer (an agent)": tell me which coding tools the app will find here (Claude
   Code, Codex, Gemini CLI, Cursor Agent, opencode) and whether git and GitHub's gh are there
   and signed in. Install nothing and sign in to nothing unless I say so.
3. "The first open (a person)": open the app for me. I sign in to Orkosi myself, in the app.
Never ask me for a password, a key or a sign-in of Orkosi, Claude or ChatGPT, never read one,
and never put one in a command or in this chat. When it is done, tell me what is still open.
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/window-dark.jpg">
  <img src="docs/pictures/window-light.jpg" alt="The app: the tasks on the left, a conversation with a coding tool in the middle, the files and changes of the folder on the right." width="100%">
</picture>

## Why it exists

<table>
<tr>
<td width="50%" valign="middle">

### Your own coding tool does the work

The app starts the Claude Code, Codex, Gemini CLI, Cursor Agent or opencode that is installed on your computer,
signed in as you. It never asks for, reads, stores or forwards that sign-in, and it installs no tool. Twenty-three
more tools are offered when they are found.

</td>
<td width="50%">
  <img src="docs/pictures/model-and-effort.jpg" alt="The model and how hard it thinks, chosen beside the message box from the list your own coding tool offers" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Your tasks beside the code

The left bar is the work: the tasks that wait for you, then every agent of your workspace with the tasks given to
it. The conversation, the files and what changed are in front, one task to a folder and a branch of its own.

</td>
<td width="50%">
  <img src="docs/pictures/how-much-it-asks.jpg" alt="How much the coding tool asks before it acts, chosen per conversation" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Reviewed and shipped by Orkosi

A branch you hand back goes through the same checks, review and deploy as a task Orkosi builds itself. A task the
review sends back comes back to the same folder with the reason.

</td>
<td width="50%">
  <img src="docs/pictures/computers.jpg" alt="This computer and the others a folder runs on, with their load, at the foot of the window" width="100%">
</td>
</tr>
</table>

## Install

**Download the app** for your computer. Each link is always the newest version:

| Your computer                         | Download                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Mac with Apple silicon (M1 and later) | [Orkosi-mac-arm64.dmg](https://github.com/Orkosi/orkosi-desktop/releases/latest/download/Orkosi-mac-arm64.dmg)           |
| Mac with an Intel processor           | [Orkosi-mac-x64.dmg](https://github.com/Orkosi/orkosi-desktop/releases/latest/download/Orkosi-mac-x64.dmg)               |
| Windows, Intel or AMD                 | [Orkosi-win-x64.zip](https://github.com/Orkosi/orkosi-desktop/releases/latest/download/Orkosi-win-x64.zip)               |
| Windows, ARM                          | [Orkosi-win-arm64.zip](https://github.com/Orkosi/orkosi-desktop/releases/latest/download/Orkosi-win-arm64.zip)           |
| Linux, Intel or AMD                   | [Orkosi-linux-x64.tar.gz](https://github.com/Orkosi/orkosi-desktop/releases/latest/download/Orkosi-linux-x64.tar.gz)     |
| Linux, ARM                            | [Orkosi-linux-arm64.tar.gz](https://github.com/Orkosi/orkosi-desktop/releases/latest/download/Orkosi-linux-arm64.tar.gz) |

For a Windows installer or a Linux package, look for your processor on the
[releases page](https://github.com/Orkosi/orkosi-desktop/releases/latest). These extra files are built by
GitHub Actions. If they're missing from the published release, use the archive above.

| Your computer         | Installer                                               |
| --------------------- | ------------------------------------------------------- |
| Windows, Intel or AMD | `Orkosi-win-x64.exe` (one click, for you only)          |
| Windows, ARM          | `Orkosi-win-arm64.exe`                                  |
| Linux, Intel or AMD   | `Orkosi-linux-x64.AppImage`, `Orkosi-linux-x64.deb`     |
| Linux, ARM            | `Orkosi-linux-arm64.AppImage`, `Orkosi-linux-arm64.deb` |

**Or run one command.** It finds your computer, downloads its build, checks it against the release's
`SHA256SUMS.txt` and puts the app in place. It asks for no password and never runs as an administrator.

```sh
# macOS and Linux
curl -fsSL https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.sh | sh
```

```powershell
# Windows, in PowerShell
irm https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.ps1 | iex
```

Read [install.sh](scripts/install.sh) or [install.ps1](scripts/install.ps1) before running it. Use a dedicated
folder and quit the app before upgrading or removing it.

- On macOS and Linux, `sh -s -- --help` after the pipe lists the options. Use `--dry-run` to preview a download,
  `--dir <folder>` to choose a destination, `--version <version>` to choose a release, or `--uninstall` to remove it.
- On Windows, use `$env:ORKOSI_DIR` and `$env:ORKOSI_VERSION` to choose a folder and version. To remove an app
  installed by the 0.16.0 PowerShell script, save that script and run `.\install.ps1 -Uninstall` with the same
  destination. It checks the folder against its inventory and stops if files have changed names or been added.
  Your settings stay on the computer. For an `.exe` installation use Windows Settings → Apps → Installed apps.
  The script and the installer use different folders. Remove the older copy before switching methods.

**From a clone** (to read or change the code): see [Run it](#run-it).

**Opening a download**

- **Mac** — Quit the older copy. Download the latest disk image for your processor, drag Orkosi to
  Applications and open it from there. Tech Seed AI Lda signed the 0.16.0 Mac downloads and Apple notarized
  them. If macOS cannot verify a copy, stop and check the version and checksum. Older images such as 0.15.3
  need to be replaced with a fresh download. Leave macOS security settings enabled.
- **Windows** — The installer is for the current user. For the ZIP, extract the entire folder before
  opening `Orkosi.exe`. The 0.16.0 Windows files are unsigned. If Windows blocks the app, stop and
  check with your administrator or wait for a signed version.
- **Linux**: install the `.deb` (`sudo apt install ./Orkosi-linux-x64.deb`), make the `.AppImage` executable and
  run it, or unpack the `.tar.gz` and run `./orkosi` in the folder. If your system blocks the sandbox, keep
  your security settings in place. On Debian or Ubuntu, use the `.deb` for your processor. For help on any
  distribution, [contact support](https://orkosi.com/support).

Homebrew (`brew install --cask orkosi/tap/orkosi`) and winget (`winget install Orkosi.Orkosi`) are prepared in
[`packaging/`](packaging/README.md) and not published yet.

Every release also has each file under its name with the version, and a `SHA256SUMS.txt` to check any of them
against, on the [releases page](https://github.com/Orkosi/orkosi-desktop/releases/latest).

The [desktop checks](https://github.com/Orkosi/orkosi-desktop/actions/workflows/desktop.yml) run the
download scripts on Intel Macs, Windows and Linux, including ARM64 Windows and Linux. They build and exercise
the proposed revision separately so you can see which version each check covers.
[Release notes](docs/RELEASE.md) describe the Apple silicon runs and the checks for each installer.

## Use Orkosi from your agent

The app is one way in. Your coding tool can also work with Orkosi directly: Orkosi has a connector (MCP) for
Claude, ChatGPT, Cursor, Gemini and any MCP client, and a REST API. One page per assistant, with the message to
paste: [orkosi.com/build-with](https://orkosi.com/build-with). Inside the app, a coding tool that runs in a task's
folder is connected to those tools by itself once the computer is connected.

## What stays on your computer

- **The sign-in of your coding tool.** A tool runs as your own program with your own sign-in. The app reads no
  credential of a tool, so it shows how much a tool was used as a count of tokens from the tool's own records and
  never as a share of a plan.
- **Your keys.** A key or token you give for Linear, Jira or Gitea is kept encrypted by the keychain of the system
  and sent only to that service. A folder on another computer is reached by your own `ssh`; the app never handles a
  password or a key.
- **Your code.** It is cloned by your own git into a folder you choose and leaves the computer only when you push
  or hand a branch back. Sharing a folder with a paired device can send Git summaries, filenames and approved test output through the Orkosi service. Review what your tests print before sharing.
  A paired device types nothing into your coding tool unless you turn on "Allow answers from paired devices" under Settings → Security (off by default): then it can give one answer to a conversation that waits for you, marked in that conversation as sent from your phone or browser.
- **No analytics.** The app talks to Orkosi's API when you are signed in, and to the services you connect. Once a
  day it reads this repository's public release page to say when a newer version is out (one anonymous request; a
  switch in Settings turns it off). It then offers the download and installs nothing by itself.
- **Your diagnostics.** When something breaks, the app writes it down in a log in its own data folder (a few
  megabytes at most, older parts dropped) and sends it nowhere. Settings, Diagnostics exports it as one zip you can
  send to support: the app's version and system, the log and your switches, with every key, token, e-mail address,
  chat and file of yours left out. After the window stops working it is opened again and a quiet card offers that
  export.

## Links into the app

A link can open the app on a task, a product, a conversation or a page of the left bar: in a message, a note, an
e-mail, a script. "Copy link" on a task and at the top of every page writes it. The app answers `orkosi://`
addresses on macOS, Windows and Linux, whether it is closed (it opens on the place) or already open (the window
comes to the front on the place).

| Link                                 | Opens                                                                                                                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `orkosi://task/501`                  | the task 501, with its product in front                                                                                    |
| `orkosi://product/harbor-cafe`       | the product, on its Home                                                                                                   |
| `orkosi://product/harbor-cafe/brand` | one page of the product, by the page's id in the left bar (`brand`, `seo`, `hosting`, `settings:profile`, `widget-blog` …) |
| `orkosi://conversation/<id>`         | a conversation of the Orkosi chat                                                                                          |
| `orkosi://page/plan`                 | a page of the left bar that is not about one product (`plan`, `team`, `credits` …)                                         |
| `…?workspace=harbor`                 | any of them, for one workspace: its slug or its id. "Copy link" always adds it.                                            |

A link only navigates. It never runs anything, never sends a message, never changes an account or a setting.
What a link names is checked against what you can see: a task or a conversation is asked of Orkosi with your own
session and opens only when Orkosi answers it; a product must be one of your workspace; a page must be one your
role may open. Anything else is refused in a notice, and the app stays where it was. A link for another workspace
you are in asks before the app switches to it; one for a workspace you are not in is refused. A link that arrives
while you are signed out is kept and followed once you sign in. An address of another shape (`orkosi://run/…`,
a user name in the address) is not a link of the app and does nothing.

The web shape `https://orkosi.com/open/<the same path>` (for example `https://orkosi.com/open/task/501?workspace=harbor`)
is the one a page or an e-mail uses when it cannot know whether the app is installed: the website answers it with
a page that tries the `orkosi://` link and, when nothing opens, shows the same place on the web. The app reads
that shape too when it is handed one.

## New in 0.16.0

- The conversation with your coding tool reads like the coding apps show it: each row of the left bar carries a real name (the task's title or a short title made from your first message, renamed in place) with the folder's name under it and a mark that says whether the tool works, asks you something or finished; the tool's work is one plain line ("Read 2 files, searched the code, edited server.mjs and ran 1 command") that opens to each step and what came back; a changed file is a card with its lines added and taken away that opens the file; the answer is full Markdown with tables, lists, code with a copy button and links; while the tool works a line says what it does now and for how long, and a pill over the end of the conversation counts what is still going (sub-agents in the background, commands) and opens to each one. Every shape Claude Code and Codex really write is read: a brief thought between two calls sits inside their run, a thought Codex keeps to itself still says how long it took, and a Codex script is said by what it ran.
- One message box whichever tool is behind it, with the model picker: a search across the models of every coding tool on this computer, a rail with one mark per tool, a slider for how hard the model thinks with one stop per level that model really has, and Fast only where the tool has such a mode. The lists are the tools' own answers, asked the first time the picker opens; the app keeps no list of models. A tool is also found where its installers put it when it is off the PATH (Codex inside the ChatGPT app, the npm, Homebrew, bun, pnpm and nvm folders).
- How much of each coding tool's plan is used, in the status bar: "Used" with the tool's mark and the percent of the window nearest its limit, as the tool itself reports it. A press opens "Plan use": one row per tool, when each window resets, the detail of one tool. Two switches in that panel, off until you turn them on, ask a maker's own usage address with the sign-in the tool keeps on this computer.
- Claude Code's questions are a card in the conversation: each choice a button, the one the tool recommends marked "Recommended", several choices where the question allows them, and a line of your own words; the list of conversations that need you keeps the recommended choice too.
- The same chat for more tools: Gemini CLI, Cursor Agent and opencode are read from the records they keep, and Claude Code, Codex and Gemini CLI on an SSH folder too. A tool with no record the app can read keeps its terminal and says so in one line.
- Two pages the website gained in December, drawn as screens of the app (the bar is 17 groups, 92 pages). Analytics › Experiments: a second version of a page shown to half of the visitors; the list with each version's visitors, conversions and rate and the plain verdict ("Not enough data", "No clear winner yet", "B is winning"), a new experiment from a page, a goal and the text or picture B shows instead, Start, Keep A or Keep B, Delete. Communications › Store: the products with their price, stock, pictures and whether they are for sale, the orders opened on their lines and buyer, "Mark as fulfilled" with tracking, a refund whole or in part by a button that names the amount, the checkout settings and the store switch. Both read the service's own switch: while Orkosi keeps a feature closed the screen says so in the website's words and offers nothing to press that would be refused.
- Live updates: a task that moves, a notice, a change of credits or a reply in a conversation with Orkosi shows the moment it happens, without waiting for the next read. A word in the bar says "Live" or "Reconnecting".
- Paid Ads, Social and Tasks: one menu of actions everywhere, a wide table says it scrolls, one filled button per head, whole network names in the compose counters.
- Links into the app: `orkosi://task/<id>`, `orkosi://product/<slug>/<page>`, `orkosi://conversation/<id>` and `orkosi://page/<id>` open the app on that place, also from a cold start; "Copy link" on every task and page writes one.
- Diagnostics: a redacted log kept on this computer, a card when the window stopped, "Export diagnostics" in Settings as one zip to send to support. Crash reports to Orkosi stay a switch that is off until the service has a route for them.
- The app updates itself where the system lets it: "Download and install", a progress bar, "Restart to update". A copy that cannot (an unsigned Mac, an unpacked archive) says why and keeps the download.
- Installers: a tagged version makes every file on GitHub's runners (the Windows installer, the Linux AppImage and .deb, the Mac installers) under fixed names; Homebrew and winget manifests are prepared under `packaging/`; Settings offers the one right file for this computer.
- On a schedule, "On an event": a pull request opened or updated, a failing check, a new task in Orkosi or a file changed in the folder starts your coding tool with the reason in its message. Polling only, while the app is open.
- Dictation by voice on a Mac: a microphone in the message box and in the New task dialog, the system's own recogniser on the computer, nothing sent anywhere.
- Product, Editor, Page: your own site in the app's browser pane; turn on Edit text, click a text, type, Enter, and it lands on Development as one commit with Undo. "Ask for a change" is the editor's assistant, told which element you clicked.
- Answer your coding tool from your phone or your browser: with "Allow answers from paired devices" on (Settings, Security, off by default), a paired device lists the conversations that wait for you and types one answer into one of them, marked here as answered from your phone or browser.

## New in 0.15.3

- Billing shows the plans of the service: Starter and Pro from its catalog, Agency from its own offer, monthly and yearly. A plan bought in the App Store or on Google Play is shown as active and is managed in that store.
- The editor compares the file on disk before it saves, locally and over SSH. If something else changed the file, your draft is kept and you review the difference first.
- A queued message you removed or edited while a checkpoint was being made is not sent in its old form, and "Send now" sends once.
- A figure from a previous question is hidden as soon as you change the question. A notice opens its page in the current workspace, also when that page is already open.
- A task brief written by the platform keeps its text; your note is saved beside it.
- Stop works while a paired read is pending, new files are included before the first commit, and a notice says when a long answer was cut.
- Arrow keys move across every row of tabs, Home and End reach the first and the last, Enter or Space chooses.

## New in 0.15.2

- Build connects separately for each account and workspace. After upgrading, reconnect once if asked. A custom server may ask you to sign in again.
- A task checks the repository before it fetches or pushes. Projects with the same name under different owners use separate clones.
- Typing during a save leaves the newer edits marked as unsaved. If your session ends or a different device switches your workspace, copy unsaved file edits from the recovery dialog before closing the app.
- A session refresh that changes workspaces stops the pending request. Check the workspace before trying again.
- Disconnect stops sharing immediately and warns if the server still needs time to clear the pairing.
- Linux installs track the files they install. Use a dedicated empty folder. Older install scripts can remove unrelated files if pointed at a shared directory containing an executable or link named `orkosi`. Upgrade an older installation before using `--uninstall`. If its contents differ, keep that directory and extract the new archive somewhere else.

## New in 0.15.1

- Stop sharing or respond to a test request even while the computer is waiting for a network reply. An approved test run also stops if Orkosi Desktop exits unexpectedly.
- The product editor remembers your branch preference. If that branch disappears, you can choose another before opening the editor.

## New in 0.15.0

- Open the bell to check and clear unread notifications. Open the chat icon to search shared assistant conversations, continue a thread or start a personal, workspace or product chat.
- Desktop navigation covers the full customer menu. The editor, canvas manager, white-label settings, assistant settings and memory, referrals, account controls and free tools have desktop views. Use Open on web for advanced visual editing and account deletion.
- To pair, open a local Git repository in Build. Under Settings → Security, select the folder and create a code. Open Security on the web or phone with the same account and workspace, enter the code within two minutes and approve the connection on this computer.
- Keep both pages open. For up to 15 minutes you can read Git status, changed files, branches and recent commits, request a test run, read that run’s output and stop it. Each run needs another local approval. Only approve trusted projects. The test script runs with your computer’s permissions. Disconnect to stop sharing and stop an active run.
- Pairing requires the matching Orkosi backend and clients. The desktop app does not open a listening port.

## New in 0.14.0

- **Chat.** Queue a follow-up while the tool works, find text, and copy a message, code block or conversation.
  Type `/` to see commands and skills. Tasks appear above the message box. Context usage and cost appear when
  the tool reports them. Pin or rename a chat, or fork a Claude Code conversation to try another approach.
- **Git.** Open the branch menu in a local repository to create or switch branches, read commit diffs, stage
  or discard individual changes, and put work aside. Bringing it back keeps the stash.
- **Checkpoints.** Save a point on the current branch and compare files before restoring. A restore saves a
  checkpoint first. Automatic checkpoints before messages are off by default. Checkpoints include tracked
  files and new files up to 10 MB. Ignored untracked files and nested repositories stay out.
- **Preview.** Open a page alongside the code and add a screenshot, an element or page errors to a chat
  draft. Review the draft before sending it. Follow terminal links to URLs or file locations and keep
  several files open in tabs.
- **Connected tools.** In Integrations → Your apps, add a trusted public HTTPS MCP server for the selected
  product. Discovery sends the optional bearer token to that server. Review the tools and approve only those
  that may send data or make changes without another prompt. Reconnecting replaces the approval. Disconnect
  removes the stored credential and blocks future calls. Retire the token with its issuer too if needed.
  During a local build, the coding tool can use `orkosi-desktop integration status`,
  `orkosi-desktop integration describe <provider>` and `orkosi-desktop integration call <provider> <action> '{}'`
  with a JSON input object. The server checks the device that took the task and the workspace policy. Calls
  may cost credits. Restart the coding tool after a Desktop restart to renew task access.
- **Settings.** Inspect the tool's rules, commands, hooks and MCP servers in Customize. Remap menu shortcuts
  and check for updates manually or once a day; a copy that can update itself downloads the new version here and
  puts it in place at "Restart to update".

## What it does

|                                                                 |                                                                |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| ![The model and its effort](docs/pictures/model-and-effort.jpg) | ![How much the tool asks](docs/pictures/how-much-it-asks.jpg)  |
| The model and how hard it thinks, from your own tool's list     | How much the tool asks before it acts, chosen per conversation |

- **Orkosi, natively.** Every page of Orkosi is a screen of the app (17 groups, 92 pages), drawn from Orkosi's own
  API. The browser pane in Build is separate from Orkosi’s own screens. A link (`orkosi://task/501`,
  `orkosi://product/<slug>/<page>`) opens the app on a task, a product, a conversation or a page; "Copy link" writes
  one ([Links into the app](#links-into-the-app)).
- **Live.** The app holds the same live connection as the website and the phone: a task that moves, a message in a
  conversation with Orkosi, a notice or a change of credits shows the moment it happens, and the tasks that wait
  for you in Build follow at once. A word in the bar says "Live"; while the connection is down it says
  "Reconnecting", the screens are read now and then until it is back, and it comes back by itself. Signing out or
  switching workspace closes it, and nothing of the account before is shown.
- **Your site, edited in place.** Product › Editor › Page shows your own site (its Development environment) in the
  app's browser pane. Turn on Edit text, click a text, type, press Enter: it lands on Development as one commit,
  listed beside the page with Undo. Words that come from code are refused there and go as one task instead.
  Beside it, "Ask for a change" is the editor's assistant, told which element you clicked; its change is accepted
  or rejected in place. The same routes of Orkosi the website's editor uses, never a page of the website.
- **A task built here.** "Build here" on a task clones the product, makes the task's own folder and branch and
  starts your coding tool on the brief. "Hand back" gives the branch to Orkosi's checks and review. The first time
  on a product, the app asks for what Orkosi needs (your GitHub account, connected on GitHub's own page, then your
  yes for that product) and takes the task again by itself.
- **Built the way Orkosi builds.** Your tool is told what Orkosi's own builder is told (the product's facts, the
  brand rule, the design procedure, what the review checks), the product's checks run on your computer before the
  work goes back, and what fails is given to your tool, up to two rounds, instead of reaching the review red.
- **A chat with your coding tool.** Messages, what the tool did, its questions and requests for leave answered in
  place; the model and effort your tool offers, from a picker across every tool on this computer; how much it asks
  before it acts, with full access only behind a second yes; a pill that counts what runs; a ring for how full the
  conversation is.
- **The code beside it.** What changed, file by file or all in one view, with notes on lines handed to the tool; an
  editor, a file tree, search; terminals, up to four side by side, that keep running when the app is closed.
- **Git and reviews.** Branches in folders of their own, commit, push, pull and merge requests with their checks
  and review, for GitHub, GitLab and Azure DevOps through your own command-line tools.
- **Where to start from.** Issues of GitHub, GitLab, Linear, Jira and Gitea as the brief of a new branch.
- **More than one tool, more than one computer.** One coding tool can start others in their own folders; a message
  can run on a schedule; a folder on another computer works through your own `ssh`.
- **At a glance.** A status bar with what works and what waits for you, the computer kept awake while a tool
  works, the load and memory of this computer and the others, the ports in use, and a notice when a newer version
  is out.

<details>
<summary><strong>Everything it does, in detail</strong></summary>

The Orkosi app for macOS, Windows and Linux. It has two places:

- **Orkosi** — every page of Orkosi as a screen of the app itself: you sign in on the app, the left bar is the
  one of the website (17 groups, 92 pages), and each page is drawn by the app from Orkosi's own API. Payment pages, consent
  screens and the full drawing canvas open in your own browser. The app covers all 101 navigation entries,
  with 11 entries sharing a screen. Open on web follows the selected product and page. Where the website spreads one
  topic over several rows, the app shows it on one page: the eight widgets are cards of the Widgets page, Home's
  widgets are a section of the Overview, the transactional kit is a tab of Transactional, the e-mail provider a tab
  of Sending, and Organic SEO has seven tabs for its thirteen parts. The search still finds each under its name.
- **Build** — your products and their tasks, built on your own computer: take a task, let the coding tool you
  already use (Claude Code, Codex, Gemini CLI, Cursor Agent, opencode, or one of twenty-three others when it is
  installed) work in the task's own folder, and hand the branch back. Orkosi then checks, reviews and ships it as it does for every task. Any other folder of the
  computer opens the same way, with no Orkosi connection: terminals, a branch in a folder of its own, commit, push.

The left bar starts with the work, as in the coding apps people know: **New task**, **New chat**, **Search**, the
tasks that wait for you, then the work under who does it: **You** (the folders and chats on this computer, with the
mark of the coding tool at work in each), every agent of your Orkosi workspace with its face, its role and the tasks
given to it ("2 working", "1 waits for you"), **Orkosi** for a task no agent is named for, and the people of the
workspace who hold a task. A group folds; a button of the list's head lists the same lines by the day they were last
touched instead (Today, Yesterday, Last 7 days, Earlier). A line is a task's folder on this computer, a chat in a
folder, or a task of the product in front that is not here: its mark says what it is doing, and "Build here" comes
over the line of one that can be taken. Under the work stands the website's bar, unchanged.

**New task** asks who builds it: Orkosi, or your own coding tool on this computer. Orkosi starts every task the
moment it exists, so for a task you build yourself the app asks Orkosi to stop and takes the task when its builder
lets go: within a minute at best, usually about a quarter of an hour, at times a little longer; the app waits
as long as it takes (also across a restart) and the task opens by itself then. The same question
is asked when you press "Build here" on a task Orkosi already works on. Handing the task back lifts that stop, so
the review starts at once.

The window is laid out as those apps are, in Orkosi's own colours, type and icons. Over the left bar: hide or show
the bar (Cmd+B on a Mac), go to anything, and back and forward between the places you have been (a page of Orkosi, a
folder of the work, the settings). Over the work stands one line: its name, its conversations and terminals, a menu
and the switch of the list beside it. That list is plain lines: Files, Changes with their count, Ports, then what can
be started in the folder, each with its words; put away, the same buttons stand as icons in the line over the work.
While a conversation is in front, what can be done with the work stands as quiet pills over the message box (every
change in one view, Hand back; for a folder of your own New branch, Commit, the pull request and Push; the folder on
the computer is in the menu of the line over the work). The message box is one row while the words are short: a
shield that says how much the tool asks before it acts, a round plus that names a file, your words, the model with
its effort as one button, a ring for how full the conversation is, the arrow. Words that do not fit take a row of
their own over the rest. At the foot of the left bar: the steps still open with the next one as a button, what the
tools used today, your account and the app's settings on one line. At the foot of the window, one thin line: how many
coding tools work and how many wait for you, the switch that keeps the computer awake while one works, this computer
and the others (processors, memory, a folder's computer reached through your own ssh), the ports in use, and a
notice when a newer version is out.

A coding tool is shown with its own mark (Claude's for Claude Code, OpenAI's for Codex, and so on) wherever it is
named. The model button of the message box opens the model picker: a search across the models of every coding tool
on this computer, a rail with one mark per tool, that tool's models with the one in use ticked, a slider for how hard
the model thinks with one stop per level that model really has, and a Fast switch only where the tool has such a
mode. Every list is the tool's own answer, asked the first time the panel opens and never before (Claude Code says
its models as it starts; Codex through its own `model/list`; Cursor Agent through `--list-models`); the app keeps no
list of models of its own, so a new model is there the day your tool has it. Gemini CLI and opencode list nothing
from outside: the picker shows the model their own settings name and says the choice is made in the tool. What a
choice does is said in a quiet line under the box, and never pretended: Claude Code as a chat of the app takes a
model and a level at once; Codex in its terminal is sent its own `/model` line; a tool that takes a model only when it
starts keeps the model of this conversation and starts the next one with the new choice; another tool cannot take
over a running conversation, so the line offers to start a new one with it in this folder. A folder with no
conversation yet has the same box: the button chooses the tool to start with, and the first message starts it. The
choice is kept per folder and is what the next conversation there starts with.

While the tool works, a pill over the box counts what runs (sub-agents, commands, other tools) and opens to the list;
the arrow becomes a square that stops the tool. Under the box: this computer, the folder (a press shows it on the
computer) and the branch (a press opens the branches).

A first sign-in on a computer lands on the steps to a first task built there: signed in, this computer connected,
your coding tool found (when none is, the line that installs Claude Code or Codex, to copy, and "Look again"), a
product, a first task. Each step is checked against the computer as it is; the same count stands at the foot of
the bar until the steps are done or put away. The app installs no coding tool and asks for no sign-in of one.
A tool is looked for on the PATH of your login shell first, then where its installers put it (Codex inside the
ChatGPT app, the npm, Homebrew, bun, pnpm and nvm folders, `~/.local/bin`); a copy counts only when it is an
executable file in a folder nobody else can write to, and the same copy is started and asked for its models.

What the Build place does today:

- a task taken from its line in the left bar, from the steps, or from its page on the Tasks screen ("Build it on
  this computer"); the coding tool starts on the brief of the task by itself, without another press
- one folder per task and per branch (git worktrees), so several pieces of work never share files
- the coding tool in a terminal of the folder, connected to Orkosi's own tools (MCP) when the computer is connected
- Claude Code tells the app itself when it works, asks for the person or has finished (its own hooks, given per
  session, never written into the person's settings); the folder is marked, counted on the app icon and announced
  by the system. The other tools are read from what they say in their own output: the spinner and the words of
  their window title (Gemini CLI, Cursor Agent, opencode) and their program status report (Codex); a tool that
  says nothing is read from its screen (a bell, or quiet after work)
- the conversation of Claude Code, Codex, Gemini CLI, Cursor Agent or opencode as a chat (the view it opens in;
  its terminal one press away and the choice kept per conversation): the messages as the tool wrote them
  (headings, lists, tables, code with a copy button, links: a file of the folder opens in the app, a page in the
  browser), what the tool did as quiet lines in plain words ("Read 3 files, ran 2 commands", "Thought for 11s")
  that open to each step and its output, each file it changed as a card with the lines added and taken away that
  opens the file, a "Working for …" line that says what it does right now, a pill over the end of the conversation
  with what is still going ("2 sub-agents · 1 command") that opens to each one's line, and a quiet line when a turn
  finished, failed or was stopped. A sub-agent Claude Code leaves at work in the background counts as going until
  the tool hears from it; a thought Codex keeps to itself still says how long it took; a brief thought between two
  calls is read inside their run. Codex's code around a command (its helpers, a piece it stored for later calls) is
  undone, and code that runs no command is said by what it does (a wait on a command, a look at the web, a picture,
  a script). For Claude Code its requests for leave are answered there. The tool still runs in its terminal; the
  chat is read from the tool's own record of the conversation (Claude Code names its file; Codex's and Gemini CLI's
  session files, Cursor Agent's store and opencode's database are found by the folder the tool runs in) and what is
  written is typed into the terminal. A tool whose record the app cannot read (the twenty-three others) keeps its
  terminal, and the Chat choice says so in one line
- the row of a folder in the left bar goes by a real name: the task's title, else a short title made from the first
  message (by rule, on this computer), with the folder's own name beside it; a double click renames it in place
  and the name is kept. Its mark says how it stands: turning while the tool works, a warning when it asks for you,
  a tick when it finished, a stop mark when its session ended
- in the chat's message: `@` and a few letters name a file of the folder, a pasted picture is kept as a file and
  its path given to the tool, the arrow up brings the last message back; a ring in the box says how much of the
  conversation the tool holds, in the tool's own figures
- dictation: a microphone in the message box and on the fields of New task. Press, speak, the words appear after
  what was typed, press again to stop; while it listens the button moves with the voice. On a Mac the words are
  recognised by the system's own recogniser on the computer itself (a small helper program, `native/speech-mac`);
  no sound is recorded, kept or sent anywhere, and the first press says in plain words what the system will ask.
  A computer without such a recogniser (Windows and Linux today) shows no microphone
- how much Claude Code asks before it acts, chosen per conversation in the box: ask for approval, accept edits,
  approve for me, plan only, or full access. Full access is never one press: the app says what it means and asks
  again, it holds for that conversation only, it is never where a conversation starts, and a computer whose own
  settings refuse it keeps asking and says why
- the model and how hard it thinks, as one button that opens the model picker: the models and the levels are the
  ones your own tools say they offer (Claude Code as it starts, Codex's `model/list`, Cursor Agent's
  `--list-models`); the app keeps no list of its own. A model of another tool is offered as a new conversation,
  never as a change of the running one
- the earlier conversations of a folder (Claude Code's and Codex's own records): read again as messages, and
  continued by the tool's own "resume" in a new terminal; one a terminal has open is shown there instead
- a chat of the left list can be pinned (its menu, or Cmd/Ctrl+Alt+P): the pinned ones stay at the top in a
  "Pinned" group, in the order the person gives them, and keep their place over a restart. A chat or an earlier
  conversation can be given a name of the person's own (its menu, a double click or F2; Enter keeps it, Escape
  gives up, an empty name brings the automatic one back). The name is the app's own, never written into the
  tool's files, and the search finds a chat by it
- a conversation can be continued in a new chat from where it is (Claude Code's own fork of a session): the new
  chat carries the conversation so far and the first one stays as it was. It gets a branch and folder of its own,
  so two tools never edit one folder at once, or shares the folder when the person says so; "Earlier
  conversations" says which conversation a fork came from
- a tab is named by what the tool's own title says its conversation is about; Ctrl+Tab goes to the next terminal
- a note about a place in a file goes from the editor to the tool at work in the folder, with the file and lines
- for a repository of GitHub, its open issues in the New branch window (read with the person's own `gh`): one
  chosen names the branch, and the tool started in that folder is told which issue it is there for, in the
  project's own words when it has them (`orca.yaml`, `issueCommand`)
- an open pull request of the repository in the New branch window too: picking one opens its own branch as it is
  in a folder (GitHub's copy of it when it comes from somebody's copy of the repository) and the tool started
  there is asked to read it; a branch that exists already is opened, never started anew
- one coding tool starts others: the terminals of the app have a command (`orkosi-desktop`, also
  `$ORKOSI_DESKTOP_CLI`) with which the tool at work makes a branch in a folder of its own, starts a tool there on
  a message, waits for it, reads what it came to and answers it (`orkosi-desktop help`); every folder it makes is
  in the list, marked with who started it; at most six run at one time; a switch in Settings turns it off
- on a schedule: a message a coding tool is started on in a folder every day, every weekday or on chosen days at a
  time, every so many hours, or at the times of a cron expression (its next times are shown before it is kept), while
  the app is open; in the folder itself or in a new branch folder for each run; a time more than an hour late is
  skipped and said so, and the last runs of each schedule are listed with what became of them
- on an event, in the same window: a message a coding tool is started on when a pull request is opened or updated
  on the folder's repository, when a check of the branch's pull request fails, when a new task is assigned in
  Orkosi, or when a file changes in the folder (or in a place inside it); read at a modest pace through what the
  app already reads (`gh`, `glab`, the Bitbucket, Azure DevOps and Gitea connections, Orkosi's public API, the
  disk: every 30 seconds for files, every minute for tasks, every 2 minutes for pull requests and checks), never a
  webhook or an open port; what is there when the trigger is kept does not start it, each event starts it once,
  nothing new starts while the tool it started is still at work, a trigger shows when it last looked and last
  fired, can be paused, and asks the same questions a run started by hand asks; while the app is open only
- a site a program of the folder serves on this computer is offered as "Preview"; in that window, "Point at
  something" frames what the mouse is over, a click chooses it, and the tool at work is told where the element
  is, what it reads, its HTML and a picture of it, with the person's own words about what should change
- go to anything (Cmd/Ctrl+K, or the magnifier over the left bar, from any place of the app): a folder of work, a
  file of the one in front, a page of Orkosi, or something to do, by a few letters
- find in a terminal (Cmd/Ctrl+F, or keys of the person's own): the words are marked in what it printed, with how
  many there are, the next and the one before, capitals or not, or a pattern
- up to four terminals side by side; Shift+Enter for a new line; a file dropped on a terminal is typed as its path
- light or dark, as the system or as chosen in Settings; Settings also says whether git, the coding tools and
  GitHub's `gh` are there and signed in
- terminals that go on while the app is closed: quit with "Keep running" and a coding tool keeps working; its
  terminal is back, screen and all, when the app opens again
- a project's own setup script (`orca.yaml`) runs in a terminal when the person says so, and the untracked files
  it names (`.worktreeinclude`) come along into a new branch folder; its clean-up script (`scripts.archive`) is
  shown before a branch folder is removed and runs first when the person leaves it ticked. On Windows, both
  commands use Git Bash from the Git for Windows installation on your PATH
- what changed, file by file, in the app's own editor: the change drawn in place (the lines it replaced above the
  new ones), editable, saved with the usual keys, an uncommitted change taken back; the pane follows a file the
  tool keeps writing
- every changed file in one view, one under the other, with its counts and a way to fold it; notes written on the
  lines there or in a single file are kept with the folder (over a restart too), follow their lines when the file is
  written again, say so when the line is gone, and go to the coding tool together as one message
- every file of the folder found by its name or by its text, and opened at the line
- the files of the folder as a tree, where a file or a folder is made, renamed or moved to the system's trash from
  the row's menu (never over something that is there, never outside the folder); a picture is shown as a picture
  with its size, a CSV or TSV file as a table, a Markdown file as a page one press from its text. A picture of the
  web named in a page is only a link. For a folder on another computer the page and the table work, the rest not
- commit (all that changed, or the files left ticked), push, get the latest of the branch when that only moves it
  forward; hand back to Orkosi's checks and review
- before a task is taken, the app checks git, the coding tool, whether the tool is new enough for what the app
  passes it (read from its own `--help`), Node when the product declares checks, and the tool's sign-in through
  the tool's own status command; what is missing is shown with its fix and nothing is taken until it is in place
- besides `.orkosi/TASK.md`, what Orkosi's own builder is told (the product's facts, what the workspace owns, the
  brand rule, the design procedure for a page, what the review will check, the protected files) as files of the
  task's folder (`.orkosi/*.md`, `.claude/skills/orkosi-*/SKILL.md`), named at the top of TASK.md and listed in
  the task's "Told to" line; they are kept out of git through the repository's exclude file and are never
  committed or pushed, and a file the repository already tracks is left as it is
- before a task is handed back, the checks the product declares for Orkosi (`orkosi.ciMirror`) run on this
  computer. Every required check must pass on the exact files being sent. Give failures to the coding tool or fix
  them yourself, then run the checks again. The results travel with the hand-back notes.
- they run the way Orkosi's own builder runs them: with `CI=true`, `NODE_ENV=test` and `ORKOSI_CI_MIRROR=1`, the
  client built first, and a Playwright `test:e2e` on one Chromium project with no retries, so a red here is a red
  there and nothing else is; the brief names each command the same way
- when the tool finishes a turn on a task, the app runs those checks and gives it what fails, up to two rounds
  (a switch in Settings, on by default; never for a folder of the person's own)
- files that look like secrets (`.env`, keys, credentials) stop the hand-back until the person leaves them out or
  says they belong in the work
- for a repository of GitHub (the person's own `gh`): a pull request opened from the app; its state and what its
  checks say; what its review still asks for, listed beside the changes and opened at the line; the review, or the
  checks that failed, handed to the coding tool at work in the folder as one message; a merged one says so and
  offers to remove its branch folder
- the message of a commit, and the title and text of a pull request, drafted by Claude Code or Codex (the person's
  own program and sign-in, run once on the ticked files or the branch, without its tools), then edited by the
  person; on GitHub also the log of a failed check read in the app and handed to the tool, a reply to a thread of
  the review, and the merge once the checks are green, after a question that names the branches
- the same for a repository of GitLab (gitlab.com or one a company runs itself, read with the person's own
  `glab`): its open issues and merge requests as places to start a branch from, a merge request opened from the
  app, what its pipeline says and which jobs failed, and what its review still asks for, handed to the coding tool
- the folder in the editor found on the computer; a local site a tool starts opens in a preview window
- the keyboard shortcuts of the Build menu changed in Settings by pressing the keys wanted; one the system or
  another action has is refused
- the size of the text in the terminals, and whether the system shows notices, with a sound or silently, chosen in
  Settings; a folder can be muted from its own menu: it announces nothing and still shows its state
- a folder whose tool finished or asked while the person was elsewhere keeps a mark in the left bar until it is opened
- a note of the person's own on a folder, shown under its name in the list and on the board
- the computer kept awake while a task is being built here (Settings turns it off), and while a coding tool works
  in any other folder when that switch in Settings is on (off until then)
- more than one account of Claude Code or Codex (a work one and a personal one): each account is a folder of the
  tool's own settings, which the tool is pointed at with its own variable (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`) and
  signs in to itself in its terminal. The app never reads or copies a sign-in. The account chosen in Settings is
  the one every terminal starts with from then on; earlier conversations, the find and the usage count read that
  account's records; taking an account out of the list never deletes its folder
- the skills and the servers (MCP) Claude Code and Codex have in a folder, read from the tools' own files and
  listed with where each comes from (the project, or the person's own settings); a server is shown by its name
  and how it is reached, never by its arguments, environment or headers; nothing is changed from here
- Orkosi in the menu bar (the notification area on Windows and Linux): how many coding tools wait for the person
  and how many work, the ones that wait named by their folder and opened with one press; a switch in Settings
  takes it away. On a Mac it is Orkosi's mascot in one colour, as the bar's other items are (the system draws it
  white on a dark bar and black on a light one); on Windows and Linux the mascot in its own colours
- the ports the programs of a folder listen on (macOS and Linux): the site a tool started is in the list by its
  port and its program, opens in the preview from there, and its program can be stopped from there
- a task that was handed back is followed in Orkosi: its workspace says where it is (in review, shipping, shipped),
  a system notice tells when it was shipped or sent back, and a task Orkosi sent back (a check or the review) is
  built again in the same folder with the reason and the product's own checks in its brief
- a task handed back a second or a third time lands: Orkosi keeps its own copy of what was handed back and replays
  a branch commit by commit, so before a branch is sent the app joins that copy in and rehearses Orkosi's landing
  on this computer, in a folder of its own, and puts the commits in an order that replays. Your branch only moves
  forward, except when two earlier rounds are in it: then the new work is sent as one commit on Orkosi's copy and
  replaces the pushed branch, held to exactly the commit it stands in for
- each tool continues the last conversation a folder had (Claude Code by the conversation's own name)
- twenty-three more coding tools, offered when they are found on the computer (GitHub Copilot CLI, Grok, Amp,
  aider, goose, Droid, Qwen Code, Kiro, Auggie, Cline, Crush, Kilo Code, Pi, Antigravity, Qoder, Kimi, Mistral
  Vibe, Continue, Codebuff, CodeBuddy, Devin, Rovo Dev, OpenClaw): each is started the way its own command takes
  a first message, and one that takes none has the message typed once its screen has come to rest. Their state
  is read from their screen
- find in earlier conversations (Cmd/Ctrl+Shift+F): words looked for in what was said in Claude Code's and
  Codex's own records of every folder in the list; a find opens that conversation, to read or continue
- how much the coding tools were used: answers and tokens by day and by model, counted from those same records
  on this computer. Tokens only: what they cost is between the person and the tool's maker. What was used today
  stands at the foot of the left bar, per tool
- how much of each tool's plan is used, in the status bar: the tool's mark and the percent of the window nearest
  its limit, as the tool itself reports it (Codex writes it into its own session record at the end of each turn;
  Claude Code says it at the end of each turn of a chat or a terminal started in the app). A press opens the
  panel: one row per tool with its plan and when the window resets, and the detail of one tool (the five hours
  and the week, each reset in the person's own time zone and as "in 6d 16h", the credits when the tool has them,
  when the figure was last read, where it came from), and the way to the Use screen. A tool whose limit cannot be
  read is said so in words (Cursor Agent names its plan but not its use; Gemini CLI and opencode report none);
  nothing is guessed, and a figure older than its window is unknown. The app reads no sign-in for this. Two
  switches in that panel, each off unless the person turns it on, ask a maker's own usage address with the sign-in
  its tool keeps on this computer (Anthropic's with Claude Code's, Cursor's own site with `cursor-agent login`'s):
  read at the moment of asking, kept in memory alone, sent to that one host and never written down (on a Mac
  the system asks once whether the app may read it from the keychain). A row that reports nothing says "Turn on"
  when such a switch exists for its tool
- commands of a project (Cmd/Ctrl+Shift+M): a command kept by name and run in a terminal of the folder with one
  press, and the project's own `package.json` scripts beside them
- all the work at a glance (Cmd/Ctrl+Shift+B): every folder as a card under "Ask for you", "Have finished", "At
  work" or "At rest"
- finished folders removed together ("Clean up finished folders" in the Build menu): a branch folder whose pull
  request was merged, whose commits are all in the main line, or in which nothing was changed, and a task's folder
  once Orkosi shipped the task; never one with uncommitted work or a running terminal. The folder goes, its
  branch stays
- the report Orkosi wrote of a finished task, read in the app
- the tasks of the person's products that wait for the person ("Waiting for you"): a question is answered with one
  of its choices, in words or both, work that waits for a yes is approved or refused, and one that waits for
  credits or a spending limit says so. A task that newly waits is announced by the system; they stand on the board
  with what asks for the person on this computer. The answer goes through Orkosi's own door
  (`POST /tasks/:id/decide`), and a reason Orkosi gives for not moving is shown in its words
- a commit left to the coding tool: "have the tool write the commit" asks the tool at work to commit the files
  that are ticked, with a message of its own
- Linear: with the person's own key (kept on the computer, encrypted by the system keychain, and sent only to
  Linear), the issues Linear has for them in the New branch window; one chosen names the branch and its words
  are the tool's brief
- Jira: with the address of the person's Jira, their e-mail and a token of their own (kept the same way and sent
  only to that Jira), the issues assigned to them in the New branch window, read and handed to the tool the same
  way as Linear's; Atlassian's cloud and a Jira a company runs itself
- Gitea, Forgejo and Codeberg: with the address of the person's Gitea and an access token of their own (kept the
  same way and sent only to that Gitea), the open issues assigned to them in the New branch window, read and
  handed to the tool the same way; and the pull requests they opened or are asked to review, with what the checks
  of each say. Only reading: the app changes nothing there
- where a key or a token is kept: in the app's own folder, encrypted by the keychain of the system. A computer
  without one the app can use (some Linux desktops) keeps it in a file only the person can read, not encrypted,
  and Settings says so in those words
- a folder on another computer, through the person's own `ssh`: the terminals and the coding tools found there
  run there. The app starts `ssh` in a terminal and never handles a password or a key; a computer that asks for
  one is signed in to once in a terminal. Such a folder has terminals and tools, on a schedule too, its kept
  commands (run there, by the person's own shell), and what
  changed there as git there says it, each file's change read through the same `ssh`; the ports the programs of that
  folder listen on there (found with `ss` or `lsof` there), each brought here with one press (ssh carries it, in a
  terminal of its own) so that a site started there opens in the preview; its
  files, found by a part of their name, opened in the app's editor and saved in place (read and written through
  the same `ssh`, never one outside the folder or through a link that leads out of it); the conversation of a
  Claude Code, Codex or Gemini CLI started there read as a chat here (its session file there is read through the
  same `ssh`, read-only, piece by piece into a mirror in the app's own data folder, which goes when the terminal
  is closed; Cursor Agent and opencode keep a database there, so their terminal is shown and the Chat choice says
  so). Its earlier conversations are not listed yet, and a change is taken back in a terminal there

A coding tool runs in a terminal of this app as the person's own program with the person's own sign-in. The app
never reads, stores or forwards that sign-in.

</details>

## How it is built

| Part        | What                                                                               | Where                               |
| ----------- | ---------------------------------------------------------------------------------- | ----------------------------------- |
| Shell       | Electron (Chromium + Node), plain JavaScript                                       | `src/main`                          |
| Session     | sign-in on the app; the tokens stay in the main process, which asks `/api/*`       | `src/main/session.js`               |
| Screens     | Orkosi's pages, one file per page, found by its name; the bar is `nav.json`        | `src/renderer/src/orkosi`           |
| Interface   | React + Vite, Orkosi's brand tokens and pixel icons                                | `src/renderer`                      |
| Terminals   | xterm.js drawing real pseudo-terminals (node-pty)                                  | `src/main/terminals.js`             |
| Their host  | a detached process that owns the terminals, so they outlive the app                | `src/daemon/pty-host.js`            |
| Orkosi      | the device sign-in and the public API (`take`, `hand-back`, `give-back`)           | `src/main/device-auth.js`, `api.js` |
| A task here | one clone per product, one git worktree per task, the brief in `.orkosi/TASK.md`   | `src/main/workspaces.js`            |
| Its brief   | what Orkosi's own builder is told, as files of the folder that git never sees      | `src/main/brief.js`                 |
| Its checks  | the product's declared checks run before a hand back; what fails goes to the tool  | `src/main/own-checks.js`            |
| Their shape | how Orkosi's builder runs a check: its settings, the client build, the browser run | `src/main/gate.js`                  |
| Secrets     | files that look like secrets stop a hand back until left out or allowed            | `src/main/own-secrets.js`           |
| Ready       | what a computer lacks for a task, said before the task is taken                    | `src/main/ready.js`                 |
| After that  | the task followed in Orkosi after a hand back (`GET /tasks/:id` of the public API) | `src/main/task-watch.js`            |
| Waiting     | the tasks that wait for the person, and the answer they give (`decide`)            | `src/main/needs.js`                 |
| Tool state  | a loopback listener the tool's own hooks post to                                   | `src/main/agent-hooks.js`           |
| Tool state  | the same, read from a tool's window title and program status report                | `src/main/term-signals.js`          |
| Setup       | `orca.yaml` and `.worktreeinclude` of the project                                  | `src/main/setup.js`                 |
| Chat        | a tool's conversation as messages, from its own file, store or database; via ssh   | `transcript*.js`, `remote-chat.js`  |
| Earlier     | the conversations a folder had, from the tools' own records; a pasted picture      | `sessions.js`, `attachments.js`     |
| Files       | the list, one file with its base, save, take back, search; CodeMirror editor       | `src/main/files.js`, `editor.js`    |
| Review      | the notes on the lines of the files, and the counts of all the changes             | `review-notes.js`, `all-changes.js` |
| Checks      | the pull request of a branch: opened, its checks, its review, through `gh`         | `src/main/pull-request.js`          |
| Issues      | the open issues and pull requests of a GitHub repository, through `gh`             | `src/main/issues.js`                |
| Others      | the command with which one tool starts others in their own folders                 | `src/main/orchestrate.js`           |
| Schedules   | a message a tool is started on at set times                                        | `src/main/schedules.js`             |
| Triggers    | a message a tool is started on when something happens; what each event reads       | `triggers.js`, `trigger-sources.js` |
| Clean-up    | which folders are finished, and their removal together                             | `src/main/cleanup.js`               |
| Pointing    | one element of a previewed page chosen for the tool, with its picture              | `src/main/point.js`, `window.js`    |
| Finding     | words looked for in the tools' own conversation records, a line at a time          | `session-search.js`, `lines.js`     |
| Use         | answers and tokens by day and model, counted from those records                    | `src/main/usage.js`                 |
| Plan use    | how much of each tool's plan is used, as the tool itself reports it                | `src/main/limits.js`                |
| Commands    | commands kept per project, and its `package.json` scripts                          | `src/main/commands.js`              |
| Linear      | the person's issues, read with their own key                                       | `src/main/linear.js`                |
| Jira        | the person's issues, read with their own token                                     | `src/main/jira.js`                  |
| GitLab      | issues, merge requests, their pipeline and review, through `glab`                  | `src/main/gitlab.js`                |
| Ports       | the ports the programs of a folder listen on, as the system says                   | `src/main/ports.js`                 |
| Awake       | the computer kept awake while a task is built, or a tool works when asked for      | `src/main/awake.js`                 |
| Menu bar    | Orkosi in the menu bar or notification area: the tools that wait, by their folder  | `src/main/tray.js`                  |
| Accounts    | more than one account of a coding tool: a folder of the tool's settings for each   | `src/main/accounts.js`              |
| Kit         | the skills and servers the tools have in a folder, read from the tools' own files  | `src/main/kit.js`                   |
| Keys        | the shortcuts of the Build menu, the person's own in place of the standard ones    | `src/main/keys.js`                  |
| Elsewhere   | a folder on another computer: what the person's own `ssh` is asked to run          | `src/main/remote.js`                |
| Diagnostics | the log kept on this computer, a window that stopped, the export as one zip        | `src/main/diagnostics.js`           |
| Dictation   | the system's own speech recogniser on this computer, through a small helper        | `src/main/speech.js`, `native/`     |

`src/main/index.js` lists every module of the main process in its header. The interface reaches the computer only
through the fixed list of requests in `src/preload/shell.js`. A screen asks Orkosi with one of them (`api:request`:
a method and a path under `/api` of the stage in use, nothing else); the session's tokens never reach the interface.
The left bar and the pixel icons are copied from the website's own files by `node scripts/sync-nav.mjs <monorepo>`
(`--ref origin/dev` reads that branch; the copy remembers the commit it was taken from). `npm run web:check -- <monorepo>`
says whether the app is in step with the website: what the bar and the icon set changed since the copy, and whether
the service still answers every route a screen asks (`scripts/api-check.mjs`, against the service's own inventory).

## Run it

```bash
npm install
npm run dev        # the app with the interface served by Vite
npm start          # the app from the built interface
```

A stage other than production: Settings in the app, or `ORKOSI_DESKTOP_ENV=dev npm start`.

## Check it

```bash
npm run lint
npm run format:check
npm test                               # the main process logic, without Electron
npm run build:ui && npm run test:e2e   # the real app against a local stand-in of Orkosi (test/e2e)
```

The end-to-end tests connect the computer, take a task, let a stand-in coding tool work in the task's folder and
hand the branch back to a local git remote; open any folder, start a branch, commit, push and read a stand-in pull
request; quit with the terminals kept and find them again; read, edit, save, take back and search files; talk to
a stand-in tool in the chat and answer its request for leave; open a stand-in pull request and hand its review to
the tool; find an earlier conversation, read it and have the stand-in tool continue it; open a pull request in a
folder of its own; schedule a message and run it; have one stand-in tool start another from a terminal, wait for
it, answer it and read it; open a local site in the preview, point at a button and tell the tool about it; start
a tool that takes no first message and see it typed; keep a command and run it; find words in an earlier
conversation and open it; count use; read a task's report; connect a stand-in Linear and start a branch from an
issue; open a folder "on another computer" through a stand-in `ssh` and start a tool there; answer a task that
waits for the person; remove finished folders together; start from an issue of a stand-in GitLab, open a merge
request and hand its review and its failed pipeline to the tool; start a real small site in a folder, find it in
the list of ports, open it in the preview and stop it; bring a port of the "other computer" here; keep a note on
a folder; change a keyboard shortcut and the size of the text; connect a stand-in Jira and start a branch from an
issue. They spend nobody's subscription, touch no Orkosi
stage, and reach neither Linear, GitLab nor another computer.

## Installers

```bash
npm run dist -- mac                      # .dmg (arm64 and x64), on a Mac
npm run dist -- linux                    # .AppImage and .deb (on Linux, or a Mac with Rosetta)
npm run dist -- win                      # .exe installer (on Windows or Linux, or a Mac with Rosetta)
npm run dist -- linux --archive          # the app as it is: .tar.gz (Linux), .zip (Windows, Mac); any computer
npm run dist -- linux --also-archive     # the installers and the archive from one copy (what a release runner does)
```

The files land in `release/`, named `Orkosi-<version>-<system>-<processor>.<kind>`. A version tag builds all of
them on GitHub's runners (`.github/workflows/release.yml`) into a draft release. `docs/RELEASE.md` says what each
needs, what was run where, what signing needs and how a release is published.

## Not there yet

- Earlier Mac versions such as 0.15.3 require a manual upgrade. The first signed Mac release is 0.16.0.
  Windows builds still need a publisher certificate. Windows updates use the installer, Linux updates use
  the AppImage, and archives require a fresh download. See [Updates](docs/RELEASE.md#updates).
- Homebrew and winget files are prepared under `packaging/`. They still need to be published.
- Dictation by voice works on a Mac (the system's own recogniser, on the computer). Windows and Linux show no
  microphone until a recogniser that keeps the sound on the computer is built for them.
- A chat of the app (without a terminal) exists for Claude Code. Codex, Gemini CLI, Cursor Agent and opencode are
  a chat read from the record they write beside their terminal; the twenty-three other tools are the terminal
  itself. Gemini CLI's and opencode's records were read against their published formats, not against a file a
  real install wrote (neither was on the computer this was built on); Cursor Agent's against real files.
- On another computer, the earlier conversations of a folder are not listed, and Cursor Agent's and opencode's
  conversations there (a database) are not read.
- The page editor changes text in place and asks the assistant. What the website's editor does beyond that is not
  in the app yet: moving, resizing, deleting or duplicating a block, drawn notes and pins on the page, a style
  change routed to the code, the hot preview workspace (edits here show on Development after its next build),
  a draft typed into a file with live reload, the branch chooser for edits, and the design canvas board.

## Learn more

- [`AGENTS.md`](AGENTS.md): how an agent installs the app, checks the computer and works on the code. For people too.
- [`docs/RELEASE.md`](docs/RELEASE.md): what a release holds, what was run where, what signing needs.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): how to run the tests, send a change, report a bug or bring an idea.
- [`SECURITY.md`](SECURITY.md): how to report a security problem. Not as a public issue.
- [`NOTICE.md`](NOTICE.md): what was taken from Orca and the other open-source projects the app ships.
- [`LICENSE`](LICENSE) and [`TRADEMARK.md`](TRADEMARK.md): the licence of the code, and what you may do with the
  name and the logos.
- [orkosi.com](https://orkosi.com): what Orkosi is, and [its pricing](https://orkosi.com/pricing).

## Credits

The Build place follows [Orca](https://github.com/stablyai/orca) (MIT License), the open-source app for running
coding tools in git worktrees: [NOTICE.md](NOTICE.md) lists what was taken from it and from the other open-source
projects the app ships. The window is laid out as the coding apps people know, in Orkosi's own colours, type and
pixel icons. Claude Code, Codex, Cursor, Gemini and the other names of tools and services belong to their owners;
their marks are shown only to name the tool at work.

## Contributing and security

Issues and pull requests are welcome: [`CONTRIBUTING.md`](CONTRIBUTING.md) has the steps.
`npm run lint && npm run format:check && npm test && npm run build:ui && npm run test:e2e` is what a change has to
pass; the end-to-end tests need no account and spend nobody's subscription. Please report a security problem in
private, as [`SECURITY.md`](SECURITY.md) says, and not as a public issue.

## Licence

[MIT](LICENSE). The name Orkosi, its logo, its mascot and its pixel icons are Orkosi's marks and are not covered by
the licence of the code: [`TRADEMARK.md`](TRADEMARK.md) says what you may do with them.
