# Releasing Orkosi for desktop

## What a release holds

| System  | File                                                                    | Made by                                   | Needs                                   |
| ------- | ----------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------- |
| macOS   | `Orkosi-<v>-mac-arm64.dmg`, `-x64`, and the `.zip` of each (the update) | `npm run dist -- mac`                     | a Mac                                   |
| Linux   | `Orkosi-<v>-linux-<arch>.AppImage`, `.deb`                              | `npm run dist -- linux`                   | Linux, or a Mac with Rosetta            |
| Windows | `Orkosi-<v>-win-<arch>.exe` (one click)                                 | `npm run dist -- win`                     | Windows or Linux, or a Mac with Rosetta |
| any     | `.tar.gz` (Linux), `.zip` (Windows)                                     | `npm run dist -- <system> --archive`      | any computer                            |
| runner  | that system's installers and archive in one run                         | `npm run dist -- <system> --also-archive` | what the installers need                |

`<arch>` is `arm64` or `x64` in every name: `scripts/dist.mjs` renames what electron-builder writes the Debian way
(`amd64`) or the AppImage way (`x86_64`), so `scripts/release-assets.mjs` reads one scheme.

`scripts/dist.mjs` explains the stages. electron-builder's own packers for AppImage, deb and the Windows installer
are Intel programs: an Apple silicon Mac runs them only with Rosetta installed. The archive mode uses the system's
`tar` and `zip` and runs anywhere, which is how the Linux and Windows files of every release up to 0.15.3 were made.
The installers are made by GitHub's runners on a version tag (`.github/workflows/release.yml`, below), which is
where the `--also-archive` mode is used: each runner's archive and installers hold the same files.

The Windows installer is electron-builder's one-click NSIS: for the person alone (no administrator right), into
`%LOCALAPPDATA%\Programs\Orkosi`, the same folder `install.ps1` uses, with a Start menu entry and an uninstaller
that leaves the person's folders and settings. The `.deb` installs to `/opt/Orkosi` and gives the sandbox helper
its rights; the AppImage runs from wherever it is put. None of the three has been built or run yet: the first tag
after 0.15.3 is their first run.

The Windows program gets its icon and name from `scripts/after-pack.cjs` (plain JavaScript), not from
electron-builder's Windows tool, so it is the same on every build computer.

The Mac build carries `orkosi-speech`, the dictation helper (`native/speech-mac/main.swift`: Apple's own recogniser,
held to recognition on the computer), built by `scripts/speech-mac.mjs` with the command-line `swiftc` for Apple
silicon and Intel in one program and copied beside the app (`extraResources` in `electron-builder.yml`;
`npm run dist -- mac` builds it first). The Linux and Windows builds carry none and show no microphone. The app's
Info.plist says in words why the system asks for the microphone and for speech recognition (`mac.extendInfo`).

## 0.1.0 and 0.2.0 as released

Built on an Apple silicon Mac. The Mac build for Apple silicon passed both end-to-end tests as a packaged app, on a
first launch from the installer. The Intel Mac, Linux and Windows files were built and checked file by file (the
right processor, the terminal module of that system, the Windows icon and name) and were not run on their systems.

## The names that never change

A link on a website, in the README or in a script cannot know the version. So `npm run release:assets`
(`scripts/release-assets.mjs`) puts every installer in `release/` a second time under a name without the version,
and beside them what the one-command install needs:

| File                                                       | What it is                                             |
| ---------------------------------------------------------- | ------------------------------------------------------ |
| `Orkosi-mac-arm64.dmg`, `Orkosi-mac-x64.dmg`               | the Mac installers                                     |
| `Orkosi-win-x64.zip`, `Orkosi-win-arm64.zip`               | the Windows archives                                   |
| `Orkosi-linux-x64.tar.gz`, `Orkosi-linux-arm64.tar.gz`     | the Linux archives                                     |
| `Orkosi-win-x64.exe`, `Orkosi-win-arm64.exe`               | the Windows installers (runner-built releases)         |
| `Orkosi-linux-x64.AppImage`, `Orkosi-linux-arm64.AppImage` | the Linux AppImages (runner-built releases)            |
| `Orkosi-linux-x64.deb`, `Orkosi-linux-arm64.deb`           | the Linux packages (runner-built releases)             |
| `install.sh`, `install.ps1`                                | the one-command installs (`scripts/`)                  |
| `Orkosi-icon.png`                                          | the picture of the Linux menu entry `install.sh` makes |
| `latest-mac.yml`, `latest.yml`, `latest-linux*.yml`        | what the app reads to update itself ("Updates" below)  |
| `SHA256SUMS.txt`                                           | the checksum of every file above, under both its names |

GitHub answers `https://github.com/Orkosi/orkosi-desktop/releases/latest/download/<file>` with the file of the
newest normal release. That address is what the download page of orkosi.com (`orkosi.com/download`, which finds
the visitor's computer and sends each button through an address of the website), the README and the install
scripts use: **a release without these files breaks all three**, so `release:assets` refuses a `release/` folder
that misses one of the six archives. The six installers are required too when the release is the runners'
(`npm run release:assets -- --complete`, what the workflow runs) and only named as absent when it was made on a
Mac. The install scripts keep to the archives (they put the app in the person's own folders, never as
administrator), and find their own line in `SHA256SUMS.txt` whatever else the release holds
(`test/release-kinds.test.js`).

The app itself offers the right kind when a newer version is out (`src/main/updates.js`): the installer on Windows,
the disk image on a Mac, and on Linux the kind this copy was installed as (the `.deb` in `/opt`, an AppImage, or the
archive), so a new version never sits beside the old one; the one-line install is shown only where it is the way.

The install scripts ask the release for `SHA256SUMS.txt` and install nothing that does not match it. What was run
where:

- `install.sh` on an Apple silicon Mac, for real (the published one-liner into an empty folder: the app in place,
  whole, the right version), with 0.13.2.
- `install.sh` on a real Linux computer, for real: Ubuntu 24.04 on ARM (a virtual machine), the published
  one-liner as an ordinary person, with 0.13.2 and 0.13.3. The app was in place with its command and its menu
  entry, started on a virtual screen, and the whole of `docs/ci/ci.yml`'s Linux job (lint, format, the tests, the
  end-to-end runs) passed there with 0.13.3. That run is what found the sandbox stop, a lock file a clean computer
  refused, and four Linux faults of the app, all solved in 0.13.3.
  With 0.13.4 the same job passed there again (627 tests, 100 end-to-end runs); its first run found four tests that
  read a date the way a Mac writes it, so a run now starts the app in one language (`test/e2e/launch.mjs`).
  With 0.13.5 it passed there again (632 tests, 100 end-to-end runs). 0.13.6 was not run on Linux: it changes
  only how a task's checks are run (`src/main/gate.js`, plain JavaScript shared by every system). 0.13.7 was not
  run on Linux either: the virtual machine was no longer on the computer that builds the release, and that version
  changes what the screens draw, so a Linux run is owed before the next one.
- A real task with a real coding tool, on Orkosi's test stage: with 0.13.2 (six tasks) and with 0.13.5 (one task:
  written in the app, built by Claude Code with the model chosen in the app, handed back, reviewed and shipped).
  The 0.13.5 run is what found that the app ran a product's checks more strictly than Orkosi's builder does,
  solved in 0.13.6 and seen there on the same task (6 of 6 checks passed where 1 of 5 had failed).
- 0.13.7, on an Apple silicon Mac: the whole suite in the light and the dark look with the contrast read, on the
  source and against the packaged app taken from the installer (100 of 100 light both times; dark 99 and 98 of
  100 while the two runs shared the computer, and the three that ran out of time passed when run alone, the
  packaged ones in both looks); every screen could be read. The installers were built in a second copy of the
  commit with dependencies of its own (`git worktree add`, `npm ci`), because `npm run dist` swaps the terminal
  module and another copy that shares `node_modules` may be running its tests. The published one-liner then put
  0.13.7 into an empty folder with its seal whole.
- 0.15.3, on an Apple silicon Mac: 831 unit tests, then the whole suite (79 suites, 127 tests) against the packaged
  app taken from the installer, in the light and the dark look with the contrast read: 127 of 127 in each, one run
  at a time, and every screen could be read. The installers were built in a second copy with dependencies of its
  own, one commit before three that change test files only; the app unpacked from the published installer was then
  compared with the release commit (the main process file by file, the interface against a fresh build: the
  same). The published one-liner put 0.15.3 into an empty folder with its seal whole, and the website's own
  address answered the same file as the release (by its checksum). 0.14.0 to 0.15.2 were review builds and were
  never published. Not run: Windows, a Mac with an Intel processor, and the whole suite on a Linux desktop
  (GitHub's Ubuntu runner ran lint, format, the unit tests and four real-app suites on the release commit), so the
  Linux run owed since 0.13.7 is still owed.
- Linux on Intel or AMD: by `test/install.test.js` acting as that system only.
- 0.16.0, on an Apple silicon Mac, in two stages. First, on the source, after the twelve feature branches: 943 unit
  tests, then the whole suite (82 suites, 148 tests) in the light and the dark look with the contrast read, every
  screen readable in both looks. In the run with the machine shared, 143 of 148 passed in each look; every one that
  failed was run alone afterwards and passed, after four repairs the run found: the files page read a Markdown soft
  line break as a line break (a space now, a hard break stays one); the blog and messaging suites met the new "Copy
  link to this page" button with loose names (exact now); the workspace-pages suite opened the editor on its new
  Page tab (it chooses Files now); the chat-view suite raced the row's renaming and once read the copy button
  mid-fade (the fade is gone). Then four more branches (the latest chat view, the usage meter, the question card,
  the model picker with one message box) were merged one at a time, each followed by lint, format, the 984 unit
  tests, the interface build and its own real-app suite with its neighbours, each alone: three tests had to meet
  the features together (the model's name is on the message box's button, not in the meta line; Cursor Agent opens
  as a chat, so its terminal stands behind it; the picker's Cursor stand-in answers the usage meter's `about`), and
  the terminal test now waits for the shell's prompt before it types. Second, against the packaged app: the Mac
  files were built in this copy with dependencies of its own (`npm run dist -- mac arm64 x64`, sealed locally: no
  Developer ID), the app unpacked from the Apple silicon zip, and the whole suite (82 suites, 152 tests) run against
  it in the light and the dark look with the contrast read, each look alone in its turn while another agent's suite
  shared the computer: 152 of 152 in the light look; 151 of 152 in the dark one, the one failure a real fault the
  screenshots had shown first (the left-bar row drew the folder's name twice under the conversation's name, one line
  from each side of the chat-view merge; the chat-view suite now counts one). Every screen the suite visits could be
  read in both looks (no contrast finding). The fault was solved, every release file was built again from the
  release commit, and the eleven suites the row touches (chat-view, question-card, chat, chat-every-tool, chats-fork,
  direct, model-picker, usage-meter, status, workspace-tools, build) were run against the rebuilt app: 22 of 22 in
  each look (the model picker's dark run waited out its 30 seconds once while the other suite shared the computer,
  and passed alone). The Windows and Linux archives were made here (`--archive`) and `release:assets` wrote the
  fixed names, the install scripts, `latest-mac.yml` and `SHA256SUMS.txt` (17 files); the Windows installer, the
  AppImage and the `.deb` are the tag workflow's. `web:check`: the service answers all 1360 routes the screens ask
  (IN STEP); the left bar is BEHIND by two pages the website gained on 25 and 26 December (Store, which the website
  itself hides behind a switch that is off, and Analytics, Experiments), each a screen to draw. Not run: Windows,
  Linux and an Intel Mac; the sixteen features' own unproven points are listed in the pull request that brought
  them.
- `install.ps1` was not run at all: no Windows computer and no PowerShell were at hand. `docs/ci/ci.yml` runs it on
  GitHub's Windows runner once it is switched on.

## The builds GitHub can make

Two GitHub Actions workflows live in `.github/workflows/` (workflow files can be pushed from the Mac that made the
releases: `desktop.yml` landed first):

- `desktop.yml`: on every pull request and every push to `main`, the lint, the format, the tests and four real-app
  suites on a Linux runner; the pull request `ci/windows-intel-mac-runs` adds the source and the published release
  on Windows and on an Intel Mac. `docs/ci/ci.yml` is the older draft of the same and is kept until that lands.
- `release.yml`: on a version tag, each system's runner (a Mac, Ubuntu, Windows) runs the lint and the unit tests,
  checks the tag is `v` + the version of `package.json`, and builds its own files from one unpacked copy
  (`npm run dist -- <system> <archs> --also-archive`): the two disk images; the AppImage, the `.deb` and the
  `.tar.gz` for x64 and arm64; the `.exe` and the `.zip` for x64 and arm64. A last job gathers them, runs
  `release:assets --complete` (which fails the release when one of the twelve is missing), writes the Homebrew cask
  and the winget manifests of the version as the artifact `packaging-v<version>` (`packaging/README.md`), and puts
  everything in a **draft** release of the tag. Nothing is public until Rui reads the draft and publishes it. The
  end-to-end suites are not run there (they are the pull-request workflow's); `test/release-workflow.test.js` holds
  what the file promises.

`release.yml` has not run yet: no tag has been pushed since it was written. The first run is the first time the
Windows and Linux installers exist, so that release is read file by file before it is published (the `.exe`
opened on a Windows computer, the `.deb` installed on Ubuntu, the AppImage run) and what was seen is written here.

## Signing: what each system asks for

None of this exists yet; until it does every system warns once on first open.

- **macOS**: an Apple Developer ID Application certificate and Apple's check of the app (notarization). Without
  them a downloaded copy is refused on its first open ("Apple could not verify Orkosi is free of malware") and
  opens only after Open Anyway in System Settings, Privacy and Security (macOS 15 and later no longer offer
  right-click, Open). The build does both by itself once the two things below are on the Mac that builds
  (`scripts/mac-signing.mjs` asks the keychain; `npm run dist -- mac` says in its first line which of the three
  cases it is). Nothing in `electron-builder.yml` has to change. This path was written without a certificate at
  hand: the first build with one is its first real run.
  1. The certificate. Join the Apple Developer Program with the company's Apple account
     (developer.apple.com/programs, 99 USD a year). Then in Xcode: Settings, Accounts, add that account, Manage
     Certificates, the plus button, "Developer ID Application". `security find-identity -v -p codesigning` lists it.
  2. The sign-in for Apple's notary, stored in the keychain under the name `orkosi-notary`. Make an app-specific
     password at account.apple.com (Sign-In and Security, App-Specific Passwords), then run
     `xcrun notarytool store-credentials orkosi-notary --apple-id <the Apple account> --team-id <the ten characters in the certificate's name>`
     and paste the password when it asks. It is kept by the keychain and never written to a file of this repository.
  3. `npm run dist -- mac`: the app is signed with the hardened runtime, sent to the notary, and Apple's answer is
     stapled to the app and to the `.dmg`, so both open without a refusal and without a network.
     `spctl --assess --type open --context context:primary-signature -v release/Orkosi-<version>-arm64.dmg`
     answers "accepted, source=Notarized Developer ID".
- **Windows**: a code-signing certificate (OV or EV, or Azure Trusted Signing). Set `win.signAndEditExecutable`
  back only if the build runs on Windows; otherwise sign the `.exe` after `after-pack.cjs` has written it.
- **Linux**: nothing to sign. The `.deb` installs the sandbox helper with the rights it needs. An unpacked
  `.tar.gz` on a system that does not let such a program build its sandbox (Ubuntu 24.04 and later) stopped before
  it showed anything, up to 0.13.2. From 0.13.3 `orkosi` is a small launcher (`build/linux-launcher.sh`, put in
  place by `scripts/after-pack.cjs`; the program is `orkosi-bin`) that starts the app the way the system allows and
  prints the one command that turns the sandbox on.

## Updates

The app reads the latest release of this repository once a day (`src/main/updates.js`; one anonymous request, a
switch in Settings turns it off) and, when that release is newer, says so. It only counts a release that is not a
draft and not a pre-release, and only follows an address under this repository's releases.

What happens next depends on the copy (`src/main/self-update.js`, electron-updater with `publish: github` in
`electron-builder.yml`). A copy that can replace itself downloads the file from the release in Settings (a progress
bar, "Cancel"), checks it against the sha512 of the feed, and puts it in place at "Restart to update" (or when the
app next quits). A file that does not match, the network gone mid download, or a feed with no file for this computer
is said in one plain line and nothing is installed. The copies that can:

| System  | Which copy                                 | Why the others cannot                                          |
| ------- | ------------------------------------------ | -------------------------------------------------------------- |
| macOS   | signed with a Developer ID (and notarized) | Apple's updater refuses a copy without one; today's builds are |
|         |                                            | sealed locally, so none can until "Signing" above is done      |
| Windows | put in place by the `.exe` installer       | a copy unpacked from the `.zip` has no installer to run        |
| Linux   | the `.AppImage`                            | a copy unpacked from the `.tar.gz` is not one file to replace  |

The copy reads itself at start (`codesign` on a Mac, the uninstaller beside the program on Windows, `APPIMAGE` on
Linux); the others keep offering the download as before and say why in one line. The feed is the release page of
this repository: `scripts/release-assets.mjs` writes `latest-mac.yml` (the Mac zips), `latest.yml` (the Windows
installer) and `latest-linux.yml` / `latest-linux-arm64.yml` (the AppImages) beside the installers, each file with
its size and sha512, and only for the systems whose self-updating build is in `release/`. GitHub answers
`releases/download/v<version>/latest-mac.yml` with the file uploaded there. The app carries its feed in code and
writes the small file electron-updater reads in its own data folder (the installers are made from a prepackaged
folder, so electron-builder's `app-update.yml` is not relied on). The one header electron-updater adds to name a
computer is set to the same value for everybody: nothing about the person or the computer is sent.

`test/e2e/self-update.e2e.mjs` runs the whole path in the real app against a stand-in release of the run (the page,
the feed, a 3 MB file): the download with its progress, "Restart to update", a refused checksum, the network gone
mid download, a stop, and the copy that cannot. It drives electron-updater's Windows updater on any computer and
stands in for its last step only (the installer run); the Mac updater's last step (Squirrel.Mac) needs a signed
copy and has not been run yet: the first signed build is its first real run.

## Before a version: every screen can be read

`npm run contrast` runs the whole real-app suite once in the light look and once in the dark one, and reads every
screen it visits (`test/e2e/contrast.mjs`): words under 4.5 to 1 against what is behind them, large words and
icons under 3 to 1, and an icon on a filled button that is harder to read than the words beside it. It lists each
place with its two colours and fails when there is one. A colour is corrected at its token in
`src/renderer/src/styles.css` (the words `--ok`, `--warn`, `--danger`, `--muted` are held to every ground of the
app), not at the place that showed it. A logo in its maker's own colours and a drawing in several colours (a face)
are not judged.

## Before a version: in step with the website

`npm run web:check -- <path of the Orkosi repository>` reads the website's `origin/dev` and answers two questions.
Has its left bar or its icon set changed since the app's copy (`scripts/sync-nav.mjs --check`)? Does the service still
answer every route a screen asks (`scripts/api-check.mjs`: the routes of the stand-in, which are all the routes the
screens ask, looked up in the service's inventory of routes)? `IN STEP` twice, or the version waits: a page the
website gained is taken with `node scripts/sync-nav.mjs <path> --ref origin/dev` and then drawn as a screen, or given
its line in `src/renderer/src/orkosi/nav-desktop.json` saying why the app leaves it out (`test/nav-desktop.test.js`
fails until one of the two is done); a route that is gone is a screen to change. The website's repository is private,
so this runs on a computer that holds it, not on GitHub's.

## Publishing a version

1. Raise `version` in `package.json`, commit, tag `v<version>`, push the tag.
2. The `release` workflow builds every file and fills a draft release of the tag (about an hour). Read the draft:
   its assets are the twelve files twice, the scripts, the icon and `SHA256SUMS.txt`. Without the workflow, on one
   computer (the installers of Windows and Linux cannot be made this way):

   ```bash
   npm run dist -- mac arm64 x64
   npm run dist -- win x64 arm64 --archive
   npm run dist -- linux x64 arm64 --archive
   npm run release:assets        # the fixed names, the install scripts, the update feeds, the checksums; prints the upload command
   gh release create v<version> --draft --generate-notes
   gh release upload v<version> release/Orkosi-* release/install.sh release/install.ps1 release/latest*.yml release/SHA256SUMS.txt
   ```

   The `.zip` of each Mac build and `latest-mac.yml` are what a signed copy updates itself from; a release without
   them leaves every installed copy on "Download" (nothing breaks). Windows and Linux copies update themselves only
   from the `.exe` installer and the `.AppImage` (`npm run dist -- win` and `-- linux` without `--archive`, which
   need Rosetta on an Apple silicon Mac), with their `latest.yml` and `latest-linux*.yml`.

3. Publish it as a normal release (`gh release edit v<version> --draft=false`, not a pre-release): the app's "a
   newer version is out" line, the download page of orkosi.com, the README's links and the one-command install
   all follow the latest normal release.
4. Check it from outside: `curl -fsSL https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.sh | sh -s -- --dry-run`
   names the new version and the file of this computer.
5. Homebrew and winget: take the workflow's `packaging-v<version>` artifact (or run `node scripts/packaging.mjs`
   with the release's `SHA256SUMS.txt`), commit the files under `packaging/`, and publish them as
   `packaging/README.md` says: the cask to the tap `Orkosi/homebrew-tap`, the manifests as a pull request to
   `microsoft/winget-pkgs`. Neither place exists yet; making them is Rui's step.

The download on orkosi.com reads the platform setting `desktop.download_url` of Orkosi, set by an admin to this
repository's releases page (the newest release) or to one release's page (that version for everybody).
