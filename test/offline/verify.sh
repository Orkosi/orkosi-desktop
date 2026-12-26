#!/bin/sh
# From the Desktop root. Only already installed dev tools are used.
set -eu
umask 077
[ "$(uname -s)" = Darwin ] || { echo "macOS policy inspection required" >&2; exit 1; }
modules="${1:-$PWD/node_modules}"
electron="$modules/electron/dist/Electron.app/Contents/MacOS/Electron"
test -x "$electron"
test -x "$modules/.bin/asar"
test -x /usr/bin/python3
dir=$(mktemp -d /private/tmp/desktop-offline.XXXXXXXX)
echo "Synthetic evidence in $dir"
mkdir -p "$dir/dev/src/main" "$dir/home" "$dir/tmp" "$dir/private" "$dir/project" "$dir/sibling"
for file in local-isolation subscription-preflight ready project-broker build-ledger offline-build; do
  cp "src/main/$file.js" "$dir/dev/src/main/"
done
cp test/offline/run.cjs "$dir/dev/"
cp test/offline/check.py "$dir/"
cd "$dir"
echo '{"name":"desktop-offline-test","main":"run.cjs","version":"0.0.1"}' >dev/package.json
for file in project/index.html sibling/canary private/history private/mcp; do
  echo 'synthetic-only' > "$file"
done
ln -s ../sibling/canary project/link
"$modules/.bin/asar" pack dev app.asar
run_offline_fixture() {
  env -i HOME="$dir/home" TMPDIR="$dir/tmp" PATH=/usr/bin:/bin "$electron" \
    --user-data-dir="$dir/private" --disable-background-networking --disable-component-update \
    --disable-sync --no-first-run --disable-gpu '--host-resolver-rules=MAP * ~NOTFOUND' "$dir/app.asar" "$@"
}
run_offline_fixture > initial.log
grep '^PASS initial ' initial.log
run_offline_fixture --resume-test > resume.log
grep '^PASS resume ' resume.log
