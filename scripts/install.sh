#!/bin/sh
# install.sh — Orkosi for desktop in one command, on macOS and Linux:
#
#   curl -fsSL https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.sh | sh
#
# It finds the system and the processor, downloads the app of the newest release (or of --version), checks the
# file against the release's SHA256SUMS.txt and puts the app in place. It never asks for a password and never
# runs as root: a Mac gets Orkosi.app in /Applications (in ~/Applications when that folder cannot be written),
# Linux gets the app in ~/.local/share/orkosi-desktop with the command `orkosi` in ~/.local/bin and an entry in
# the applications menu. Run it again to move to a newer version.
#
#   --version <0.13.2>   that version instead of the newest (0.13.2 or later)
#   --dir <folder>       where the app goes
#   --open | --no-open   open the app at the end, or not (default: only when a person runs it in a terminal)
#   --dry-run            say what would be downloaded and where it would go, and change nothing
#   --uninstall          take the app away again (what you did in it stays: your folders, your settings)
#
# For Windows: install.ps1 of the same release. For an agent: AGENTS.md, "Install it (an agent, no browser)".
set -eu

REPO='https://github.com/Orkosi/orkosi-desktop'
# The tests hand in a folder that stands for one release (ORKOSI_INSTALL_FROM) and the system to act as.
FROM="${ORKOSI_INSTALL_FROM:-}"
SYSTEM_NAME="${ORKOSI_INSTALL_SYSTEM:-$(uname -s)}"
MACHINE="${ORKOSI_INSTALL_MACHINE:-$(uname -m)}"

version=''
dir=''
open=''
dry=''
uninstall=''

say() { printf '%s\n' "$*"; }
stop() {
  printf 'install.sh: %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<'WORDS'
Orkosi for desktop, installed in one command (macOS and Linux).

  --version <0.13.2>   that version instead of the newest (0.13.2 or later)
  --dir <folder>       where the app goes
  --open | --no-open   open the app at the end, or not (default: only when a person runs it in a terminal)
  --dry-run            say what would be downloaded and where it would go, and change nothing
  --uninstall          take the app away again (your folders and your settings stay)

https://github.com/Orkosi/orkosi-desktop#install
WORDS
}

while [ $# -gt 0 ]; do
  case "$1" in
    --version)
      [ $# -ge 2 ] || stop '--version needs a version, for example --version 0.13.2'
      version="${2#v}"
      shift 2
      ;;
    --dir)
      [ $# -ge 2 ] || stop '--dir needs a folder'
      dir="$2"
      shift 2
      ;;
    --open)
      open=yes
      shift
      ;;
    --no-open)
      open=no
      shift
      ;;
    --dry-run)
      dry=yes
      shift
      ;;
    --uninstall)
      uninstall=yes
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *) stop "unknown option $1 (see --help)" ;;
  esac
done

case "$version" in
  '' | [0-9]*.[0-9]*.[0-9]*) ;;
  *) stop "\"$version\" is not a version. Write it as 0.13.2" ;;
esac

case "$SYSTEM_NAME" in
  Darwin) system=mac ext=dmg ;;
  Linux) system=linux ext=tar.gz ;;
  *) stop "this script is for macOS and Linux. On Windows use install.ps1: $REPO#install" ;;
esac
case "$MACHINE" in
  arm64 | aarch64) arch=arm64 ;;
  x86_64 | amd64) arch=x64 ;;
  *) stop "there is no build for a $MACHINE processor (only arm64 and x64)" ;;
esac
file="Orkosi-$system-$arch.$ext"

if [ "$system" = mac ]; then
  if [ -z "$dir" ]; then
    if [ -w /Applications ]; then dir=/Applications; else dir="$HOME/Applications"; fi
  fi
  app="$dir/Orkosi.app"
else
  [ -n "$dir" ] || dir="${XDG_DATA_HOME:-$HOME/.local/share}/orkosi-desktop"
  app="$dir"
  bin="${ORKOSI_INSTALL_BIN:-$HOME/.local/bin}"
  menu="${ORKOSI_INSTALL_MENU:-${XDG_DATA_HOME:-$HOME/.local/share}/applications}"
fi

# An executable called orkosi (especially our own symlink in ~/.local/bin)
# does not make the entire directory ours. Record every installed path, and
# refuse replacement or uninstall if the directory has since gained files.
inventory() (
  cd "$1" || exit 1
  paths=$(find . -print) || exit 1
  printf '%s\n' "$paths" | LC_ALL=C sort
)
ours() (
  [ ! -L "$1" ] && [ -d "$1" ] && [ -r "$1" ] && [ -x "$1" ] || exit 1
  cd "$1" || exit 1
  [ -f orkosi ] && [ -x orkosi ] && [ ! -L orkosi ] &&
    [ -f resources/app.asar ] && [ ! -L resources ] && [ ! -L resources/app.asar ] || exit 1
  if [ -e .orkosi-install ] || [ -L .orkosi-install ]; then
    [ -f .orkosi-install ] && [ ! -L .orkosi-install ] || exit 1
    found=$(inventory .) || exit 1
    printf '%s\n' "$found" | cmp -s .orkosi-install -
    exit $?
  fi
  # Before 0.15.2 there was no inventory. On upgrade compare every path
  # against the freshly verified download, allowing the optional menu icon.
  # Never uninstall an unmarked directory on the strength of its name.
  [ -n "${2:-}" ] && [ -f resources.pak ] && [ -f icudtl.dat ] && [ -d locales ] || exit 1
  [ ! -e orkosi.png ] || [ -f orkosi.png ] || exit 1
  old=$(inventory .) || exit 1
  expected=$(sed '/^\.\/\.orkosi-install$/d; /^\.\/orkosi\.png$/d' "$2/.orkosi-install") || exit 1
  [ "$(printf '%s\n' "$old" | sed '/^\.\/orkosi\.png$/d')" = "$expected" ]
)
legacy_layout() (
  [ -d "$1" ] && [ ! -L "$1" ] || exit 1
  cd "$1" || exit 1
  [ ! -e .orkosi-install ] && [ ! -L .orkosi-install ] && [ -x orkosi ] && [ ! -L orkosi ] &&
    [ -f resources/app.asar ] && [ -f resources.pak ] && [ -f icudtl.dat ] && [ -d locales ]
)
empty_dir() {
  [ -d "$1" ] && [ ! -L "$1" ] && entries=$(ls -Aq "$1") && [ -z "$entries" ]
}
if [ "$system" = linux ]; then
  case "$app" in /*) ;; *) app="$PWD/$app" ;; esac
  while [ "${app%/}" != "$app" ]; do app=${app%/}; done
  [ -n "$app" ] && [ ! -L "$app" ] || stop 'Choose a dedicated installation folder, not a link or the root folder'
  for shared in "$bin" "$menu" "$HOME"; do
    if [ "$app" = "$shared" ] || [ "$app" -ef "$shared" ]; then stop 'Choose a dedicated installation folder'; fi
  done
  dir="$app"
fi
running() {
  if [ "$system" = mac ]; then pgrep -f "$app/Contents/MacOS/" >/dev/null 2>&1; else pgrep -f "^$app/orkosi" >/dev/null 2>&1; fi
}

if [ -n "$uninstall" ]; then
  [ -e "$app" ] || stop "there is no Orkosi in $dir"
  if [ "$system" = linux ]; then
    if legacy_layout "$app"; then stop 'This older installation has no file list. Upgrade first or remove its files manually'; fi
    ours "$app" || stop "$app does not hold an unmodified installation, so it is left alone"
  fi
  running && stop 'Orkosi is open. Quit it first, then run this again'
  if [ -n "$dry" ]; then
    say "Would remove $app"
    exit 0
  fi
  rm -rf "$app"
  if [ "$system" = linux ]; then
    if [ -L "$bin/orkosi" ] && [ "$(readlink "$bin/orkosi")" = "$app/orkosi" ]; then rm -f "$bin/orkosi"; fi
    if [ -f "$menu/orkosi.desktop" ] && grep -Fxq "Exec=\"$app/orkosi\" %U" "$menu/orkosi.desktop"; then rm -f "$menu/orkosi.desktop"; fi
  fi
  say "Orkosi was removed from $dir. Your folders and your settings are where they were."
  exit 0
fi

need() { command -v "$1" >/dev/null 2>&1 || stop "this needs the program \"$1\", which is not on this computer"; }
[ -n "$FROM" ] || need curl

# One release for both files: the newest one is looked up once, so the app and its checksums are of one version.
if [ -n "$FROM" ]; then
  [ -n "$version" ] || version=$(cat "$FROM/VERSION" 2>/dev/null || echo 0.0.0)
  get() { cp "$FROM/$1" "$2" 2>/dev/null; }
else
  if [ -z "$version" ]; then
    latest=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$REPO/releases/latest") || stop "could not reach $REPO/releases"
    version="${latest##*/v}"
    case "$version" in
      [0-9]*.[0-9]*.[0-9]*) ;;
      *) stop "could not read the newest version from $REPO/releases/latest" ;;
    esac
  fi
  get() { curl -fSL --retry 3 --progress-bar -o "$2" "$REPO/releases/download/v$version/$1"; }
fi

if [ -n "$dry" ]; then
  say "Would download $file of Orkosi $version, check it against SHA256SUMS.txt and put the app in $app"
  exit 0
fi

if [ "$system" = linux ]; then
  [ ! -e "$app" ] || empty_dir "$app" || ours "$app" || legacy_layout "$app" || stop "$app holds something else. Choose an empty folder with --dir"
  if [ -e "$bin/orkosi" ] || [ -L "$bin/orkosi" ]; then
    [ -L "$bin/orkosi" ] && [ "$(readlink "$bin/orkosi")" = "$app/orkosi" ] || stop "$bin/orkosi belongs to another installation"
  fi
  if [ -e "$menu/orkosi.desktop" ] || [ -L "$menu/orkosi.desktop" ]; then
    [ ! -L "$menu/orkosi.desktop" ] && [ -f "$menu/orkosi.desktop" ] && grep -Fxq "Exec=\"$app/orkosi\" %U" "$menu/orkosi.desktop" || stop "$menu/orkosi.desktop belongs to another installation"
  fi
fi
running && stop 'Orkosi is open. Quit it first, then run this again'

# What unpacks and checks the download (a dry run downloads nothing, so it asks for none of these).
if [ "$system" = mac ]; then
  need hdiutil
  need ditto
else
  need tar
fi
if command -v shasum >/dev/null 2>&1; then
  sum() { shasum -a 256 "$1" | cut -d' ' -f1; }
elif command -v sha256sum >/dev/null 2>&1; then
  sum() { sha256sum "$1" | cut -d' ' -f1; }
else
  stop 'this needs "shasum" or "sha256sum" to check the download, and neither is on this computer'
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/orkosi-install.XXXXXX")
mounted=''
tidy() {
  [ -z "$mounted" ] || hdiutil detach "$mounted" -quiet >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap tidy EXIT
trap 'exit 130' INT TERM

say "Downloading Orkosi $version for $system ($arch)"
get "$file" "$work/$file" || stop "could not download $file of version $version. Versions before 0.13.2 have no such file: $REPO/releases"
get SHA256SUMS.txt "$work/SHA256SUMS.txt" || stop "could not download SHA256SUMS.txt of version $version"
want=$(awk -v f="$file" '$2 == f || $2 == "*" f { print $1 }' "$work/SHA256SUMS.txt" | head -n 1)
[ -n "$want" ] || stop "SHA256SUMS.txt of version $version does not name $file, so the download cannot be checked"
got=$(sum "$work/$file")
[ "$want" = "$got" ] || stop "the download does not match its checksum (wanted $want, got $got). Nothing was installed"
say "Checked $file against SHA256SUMS.txt of $version"

mkdir -p "$dir"
if [ "$system" = mac ]; then
  mounted="$work/volume"
  mkdir "$mounted"
  hdiutil attach "$work/$file" -nobrowse -readonly -mountpoint "$mounted" -quiet || stop 'could not open the downloaded disk image'
  [ -d "$mounted/Orkosi.app" ] || stop 'the disk image does not hold Orkosi.app'
  # the new app is complete beside the old one before the old one goes
  rm -rf "$app.new"
  ditto "$mounted/Orkosi.app" "$app.new"
  rm -rf "$app"
  mv "$app.new" "$app"
  start="open \"$app\""
else
  rm -rf "$work/unpacked"
  mkdir "$work/unpacked"
  # (an archive packed on a Mac carries the Mac's file notes; GNU tar would warn about each one, bsdtar says nothing)
  quiet=''
  if tar --version 2>/dev/null | grep -q 'GNU tar'; then quiet='--warning=no-unknown-keyword'; fi
  tar $quiet -xzf "$work/$file" -C "$work/unpacked" --strip-components=1 || stop 'could not unpack the download'
  [ -x "$work/unpacked/orkosi" ] || stop 'the archive does not hold the program "orkosi"'
  # the picture of the menu entry is a file of the release; without it the entry has the system's plain one
  icon=''
  if get Orkosi-icon.png "$work/unpacked/orkosi.png" 2>/dev/null; then icon="$app/orkosi.png"; fi
  touch "$work/unpacked/.orkosi-install"
  inventory "$work/unpacked" >"$work/unpacked/.orkosi-install"
  ours "$work/unpacked" || stop 'The download is missing the app files'
  if [ "$app" -ef "$bin" ] || [ "$app" -ef "$menu" ]; then stop 'Choose a dedicated installation folder'; fi
  # Only run the launcher's read-only probe on packages that support it. Older releases
  # shipped a binary in its place or returned "no-sandbox" for a supported fallback.
  if [ -f "$work/unpacked/orkosi-bin" ] && grep -q 'ORKOSI_LAUNCH_SAYS' "$work/unpacked/orkosi"; then
    mode=$(ORKOSI_LAUNCH_SAYS=1 sh "$work/unpacked/orkosi") || stop 'Could not check the Linux sandbox. Nothing was replaced.'
    if [ "$mode" = blocked ]; then
      help='This system blocks the Orkosi sandbox. Use the .deb on Debian or Ubuntu, or visit https://orkosi.com/support.'
      # A caller explicitly staging a clean copy without opening it can target a different computer.
      if [ "$open" != no ] || ! empty_dir "$app"; then stop "$help Nothing was replaced."; fi
      say "$help The files will be installed without opening the app."
    fi
  fi
  # The download can take minutes. Verify the destination again before replacing it.
  empty_dir "$app" || ours "$app" "$work/unpacked" || stop "$app differs from the installation and has been left alone. Choose an empty folder"
  rm -rf "$app"
  mv "$work/unpacked" "$app"
  mkdir -p "$bin" "$menu"
  ln -sf "$app/orkosi" "$bin/orkosi"
  {
    say '[Desktop Entry]'
    say 'Type=Application'
    say 'Name=Orkosi'
    say 'Comment=Orkosi, and your products built on this computer'
    say "Exec=\"$app/orkosi\" %U"
    [ -z "$icon" ] || say "Icon=$icon"
    say 'Terminal=false'
    say 'Categories=Development;'
    say 'MimeType=x-scheme-handler/orkosi;'
    say 'StartupWMClass=Orkosi'
  } >"$menu/orkosi.desktop"
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$menu" >/dev/null 2>&1 || true
  start="$bin/orkosi"
fi

say "Orkosi $version is in $app"
if [ "$system" = linux ] && [ "${mode:-}" != blocked ]; then
  case ":$PATH:" in
    *":$bin:"*) say 'Start it with: orkosi' ;;
    *) say "Start it with: $bin/orkosi" ;;
  esac
  say 'If the sandbox is blocked, use the .deb package on Debian or Ubuntu, or visit https://orkosi.com/support.'
fi

# A person in a terminal gets the app opened; a program that runs this (an agent, a script) does not.
if [ -z "$open" ]; then
  if [ -t 1 ]; then open=yes; else open=no; fi
fi
if [ "$open" = yes ]; then
  if [ "$system" = mac ]; then
    open "$app" || say "Open it with: $start"
  else
    (nohup "$app/orkosi" >/dev/null 2>&1 &) || say "Open it with: $start"
  fi
else
  [ "$system" = linux ] || say "Open it with: $start"
fi
