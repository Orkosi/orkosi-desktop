# Releasing Orkosi for desktop

## What a release holds

| System  | File                               | Made by                              | Needs                                   |
| ------- | ---------------------------------- | ------------------------------------ | --------------------------------------- |
| macOS   | `Orkosi-<v>-mac-arm64.dmg`, `-x64` | `npm run dist -- mac`                | a Mac                                   |
| Linux   | `.AppImage`, `.deb`                | `npm run dist -- linux`              | Linux, or a Mac with Rosetta            |
| Windows | `.exe` installer                   | `npm run dist -- win`                | Windows or Linux, or a Mac with Rosetta |
| any     | `.tar.gz` (Linux), `.zip`          | `npm run dist -- <system> --archive` | any computer                            |

`scripts/dist.mjs` explains the stages. electron-builder's own packers for AppImage, deb and the Windows installer
are Intel programs: an Apple silicon Mac runs them only with Rosetta installed. The archive mode uses the system's
`tar` and `zip` and runs anywhere, which is how the Linux and Windows files of 0.1.0 and 0.2.0 were made.

The Windows program gets its icon and name from `scripts/after-pack.cjs` (plain JavaScript), not from
electron-builder's Windows tool, so it is the same on every build computer.

## 0.1.0 and 0.2.0 as released

Built on an Apple silicon Mac. The Mac build for Apple silicon passed both end-to-end tests as a packaged app, on a
first launch from the installer. The Intel Mac, Linux and Windows files were built and checked file by file (the
right processor, the terminal module of that system, the Windows icon and name) and were not run on their systems.

## The names that never change

A link on a website, in the README or in a script cannot know the version. So `npm run release:assets`
(`scripts/release-assets.mjs`) puts every installer in `release/` a second time under a name without the version,
and beside them what the one-command install needs:

| File                                                   | What it is                                             |
| ------------------------------------------------------ | ------------------------------------------------------ |
| `Orkosi-mac-arm64.dmg`, `Orkosi-mac-x64.dmg`           | the Mac installers                                     |
| `Orkosi-win-x64.zip`, `Orkosi-win-arm64.zip`           | the Windows archives                                   |
| `Orkosi-linux-x64.tar.gz`, `Orkosi-linux-arm64.tar.gz` | the Linux archives                                     |
| `install.sh`, `install.ps1`                            | the one-command installs (`scripts/`)                  |
| `Orkosi-icon.png`                                      | the picture of the Linux menu entry `install.sh` makes |
| `SHA256SUMS.txt`                                       | the checksum of every file above, under both its names |

GitHub answers `https://github.com/Orkosi/orkosi-desktop/releases/latest/download/<file>` with the file of the
newest normal release. That address is what the download page of orkosi.com (`orkosi.com/download`, which finds
the visitor's computer and sends each button through an address of the website), the README and the install
scripts use: **a release without these files breaks all three**, so `release:assets` refuses a `release/` folder
that misses one of the six installers.

The install scripts ask the release for `SHA256SUMS.txt` and install nothing that does not match it. As released
with 0.13.2: `install.sh` was run for real on an Apple silicon Mac (the published one-liner, into an empty folder:
the app in place, whole, the right version) and, acting as Linux, by `test/install.test.js` against a local
release. It was not run on a real Linux computer, and `install.ps1` was not run at all: no Windows computer and no
PowerShell were at hand. `docs/ci/ci.yml` runs all three on GitHub's runners once it is switched on.

## The builds GitHub can make

Two GitHub Actions workflows are kept under `docs/ci/`, because the token this repository was created with may not
write workflow files:

- `ci.yml`: on every pull request and every push to `main`, the lint, the format, the tests and the real app on a
  Mac, a Linux and a Windows runner, and the one-command install run for real on each.
- `release.yml`: on a version tag, the same checks, then every installer, the files of "The names that never
  change", and the release of that tag.

Neither has run yet. To switch them on (an account that may write workflows, or `gh auth refresh -s workflow`):

```bash
mkdir -p .github/workflows && git mv docs/ci/ci.yml docs/ci/release.yml .github/workflows/
git commit -m "ci: check every pull request, build the installers on a version tag" && git push
```

## Signing: what each system asks for

None of this exists yet; until it does every system warns once on first open.

- **macOS**: an Apple Developer ID Application certificate and notarization. In `electron-builder.yml` remove
  `mac.identity: '-'` and `hardenedRuntime: false`, set `mac.notarize: true`, and give the build `CSC_LINK`,
  `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. `scripts/dist.mjs` seals the
  app with a local signature in its stage 2; with a certificate, let electron-builder sign instead (drop
  `-c.mac.identity=null` there). Without a Developer ID a downloaded app opens
  after Open Anyway in System Settings, Privacy and Security (macOS 15 and later no longer offer right-click, Open).
- **Windows**: a code-signing certificate (OV or EV, or Azure Trusted Signing). Set `win.signAndEditExecutable`
  back only if the build runs on Windows; otherwise sign the `.exe` after `after-pack.cjs` has written it.
- **Linux**: nothing to sign. The `.deb` installs the sandbox helper with the rights it needs; an unpacked
  `.tar.gz` on a system that restricts user namespaces (Ubuntu 24.04 and later) may need `./orkosi --no-sandbox`.

## Updates

The app does not update itself: macOS refuses to update an app that is not signed with a Developer ID. Until then
it reads the latest release of this repository once a day (`src/main/updates.js`; one anonymous request, a switch in
Settings turns it off) and, when that release is newer, offers its download. It only counts a release that is not a
draft and not a pre-release, and only follows an address under this repository's releases. With a Developer ID, add
electron-updater with `publish: github` in `electron-builder.yml`.

## Before a version: every screen can be read

`npm run contrast` runs the whole real-app suite once in the light look and once in the dark one, and reads every
screen it visits (`test/e2e/contrast.mjs`): words under 4.5 to 1 against what is behind them, large words and
icons under 3 to 1, and an icon on a filled button that is harder to read than the words beside it. It lists each
place with its two colours and fails when there is one. A colour is corrected at its token in
`src/renderer/src/styles.css` (the words `--ok`, `--warn`, `--danger`, `--muted` are held to every ground of the
app), not at the place that showed it. A logo in its maker's own colours and a drawing in several colours (a face)
are not judged.

## Publishing a version

1. Raise `version` in `package.json`, commit, tag `v<version>`, push the tag.
2. With the workflow on: the release is filled by it. Without it, on one computer:

   ```bash
   npm run dist -- mac arm64 x64
   npm run dist -- win x64 arm64 --archive
   npm run dist -- linux x64 arm64 --archive
   npm run release:assets        # the fixed names, the install scripts, the checksums; prints the upload command
   gh release upload v<version> release/Orkosi-* release/install.sh release/install.ps1 release/SHA256SUMS.txt
   ```

3. Publish it as a normal release (not a pre-release): the app's "a newer version is out" line, the download page
   of orkosi.com, the README's links and the one-command install all follow the latest normal release.
4. Check it from outside: `curl -fsSL https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.sh | sh -s -- --dry-run`
   names the new version and the file of this computer.

The download on orkosi.com reads the platform setting `desktop.download_url` of Orkosi, set by an admin to this
repository's releases page (the newest release) or to one release's page (that version for everybody).
