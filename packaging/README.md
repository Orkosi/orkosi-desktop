# Homebrew and winget

Two more ways to install Orkosi for desktop: `brew install --cask orkosi/tap/orkosi` on a Mac and
`winget install Orkosi.Orkosi` on Windows. Each needs a small file that names the version, the address of every
file and its checksum. Those files live here, written by `node scripts/packaging.mjs` from a release's own
`SHA256SUMS.txt`, and never edited by hand (`test/packaging.test.js` holds them against the generator).

| File                                                | What it is                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------ |
| `homebrew/Casks/orkosi.rb`                          | the Homebrew cask: the two Mac disk images, one checksum each      |
| `winget/manifests/o/Orkosi/Orkosi/<version>/*.yaml` | the three winget manifests: the Windows installer (or the archive) |
| `SHA256SUMS.txt`                                    | the checksums of the release the committed files are for           |

Neither place is set up yet. Publishing is Rui's step: it makes a repository of its own and sends a pull request
to Microsoft's, and nothing here does either.

## After a release

The `release` workflow (`.github/workflows/release.yml`) writes the files of the new version as the artifact
`packaging-v<version>`. Or, on a computer with the release's checksums:

```bash
curl -fsSL -o /tmp/SHA256SUMS.txt https://github.com/Orkosi/orkosi-desktop/releases/download/v<version>/SHA256SUMS.txt
node scripts/packaging.mjs --version <version> --sums /tmp/SHA256SUMS.txt
node scripts/packaging.mjs --check      # the committed files are the generator's
```

The generator keeps a single version under `winget/manifests/o/Orkosi/Orkosi/`. It verifies the old files
against the previous checksum list before moving the folder to the new version. Review extra files and
local edits before running it again. The check fails if more than one version is present.

Commit what changed under `packaging/` with the version's pull request.

## Homebrew, once: the tap

A cask of Homebrew's main list needs an app signed with a Developer ID (docs/RELEASE.md, "Signing"). Until then
the cask lives in a tap of Orkosi's own, which `brew` reads like the main list:

```bash
gh repo create Orkosi/homebrew-tap --public --description "Homebrew tap of Orkosi" --clone
mkdir -p homebrew-tap/Casks
cp packaging/homebrew/Casks/orkosi.rb homebrew-tap/Casks/orkosi.rb
cd homebrew-tap && git add Casks && git commit -m "orkosi <version>" && git push
```

Check it before and after: `brew style --cask homebrew-tap/Casks/orkosi.rb`, then on a Mac that has nothing of
Orkosi, `brew install --cask orkosi/tap/orkosi` puts `Orkosi.app` in `/Applications` and `brew uninstall --cask orkosi`
takes it away (`--zap` also removes the person's settings). Each new version: copy the regenerated cask over and
push; `brew upgrade --cask orkosi` follows it.

The app is not signed yet, so the first open still asks for Open Anyway in System Settings, as the README says.

## winget, each version: a pull request to microsoft/winget-pkgs

```bash
gh repo fork microsoft/winget-pkgs --clone=false
git clone --depth 1 https://github.com/<your account>/winget-pkgs
mkdir -p winget-pkgs/manifests/o/Orkosi/Orkosi/<version>
cp packaging/winget/manifests/o/Orkosi/Orkosi/<version>/*.yaml winget-pkgs/manifests/o/Orkosi/Orkosi/<version>/
cd winget-pkgs && git checkout -b orkosi-<version> && git add manifests && git commit -m "New package: Orkosi.Orkosi version <version>" && git push -u origin orkosi-<version>
gh pr create --repo microsoft/winget-pkgs --title "New package: Orkosi.Orkosi version <version>" --body "Orkosi for desktop <version>. https://github.com/Orkosi/orkosi-desktop/releases/tag/v<version>"
```

On a Windows computer first: `winget validate --manifest <that folder>` and
`winget install --manifest <that folder>` (needs `winget settings --enable LocalManifestFiles` once, as
administrator). Microsoft's own checks run on the pull request; the first version of a package is read by a
person there and can take a few days.

The manifest describes the one-click installer (`InstallerType: nullsoft`) when the release has it, else the
`.zip` as a portable program. The 0.15.3 files describe the `.zip`: that release was made before the installers.
