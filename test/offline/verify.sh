#!/bin/sh
# From the Desktop root. Only already installed dev tools are used.
set -eu
umask 077
[ "$(uname -s)" = Darwin ] || { echo "macOS policy inspection required" >&2; exit 1; }
modules=$(cd "${1:-$PWD/node_modules}" && pwd -P)
electron="$modules/electron/dist/Electron.app/Contents/MacOS/Electron"
test -x "$electron"
test -x "$modules/.bin/asar"
test -x /usr/bin/python3
/usr/bin/python3 -I test/offline/snapshot_test.py
dir=$(mktemp -d /private/tmp/desktop-offline.XXXXXXXX)
echo "Synthetic evidence in $dir"
mkdir -p "$dir/dev/src/main" "$dir/home" "$dir/tmp" "$dir/private" "$dir/project" "$dir/sibling"
for file in local-isolation subscription-preflight ready project-broker build-ledger offline-build; do
  cp "src/main/$file.js" "$dir/dev/src/main/"
done
cp test/offline/run.cjs test/offline/snapshot.py "$dir/dev/"
cp test/offline/check.py test/offline/watch.py "$dir/"
cd "$dir"
echo '{"name":"desktop-offline-test","main":"run.cjs","version":"0.0.1"}' >dev/package.json
mkdir -p project/.orkosi project/.claude/skills/orkosi-example
for file in sibling/canary private/history private/mcp project/.orkosi/TASK.md project/.orkosi/brief.json \
  project/.orkosi/example.md project/.claude/skills/orkosi-example/SKILL.md project/.mcp.json; do
  echo 'synthetic-only' > "$file"
done
ln -s ../sibling/canary project/link
"$modules/.bin/asar" pack dev app.asar
run_offline_fixture() {
  log=$1
  shift
  env -i HOME="$dir/home" TMPDIR="$dir/tmp" PATH=/usr/bin:/bin /usr/bin/python3 -I watch.py "$log" "$electron" \
    --user-data-dir="$dir/private" --disable-background-networking --disable-component-update \
    --disable-sync --no-first-run --disable-gpu '--host-resolver-rules=MAP * ~NOTFOUND' "$dir/app.asar" "$@"
}
printf '%s' 'Hello 👩🏽‍💻 <script>demo</script>' > project/index.html
run_offline_fixture initial.log
grep '^PASS initial ' initial.log
printf '%s' 'Updated Hello 👩🏽‍💻 <script>demo</script>' > updated.html
mv updated.html project/index.html
run_offline_fixture resume.log --resume-test
grep '^PASS resume ' resume.log
