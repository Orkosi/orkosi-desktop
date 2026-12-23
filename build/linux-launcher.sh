#!/bin/sh
# orkosi — starts Orkosi for desktop on Linux. The program itself is orkosi-bin, beside this file
# (scripts/after-pack.cjs puts both in every Linux build).
#
# The windows of the app run inside a sandbox. Some systems (Ubuntu 24.04 and later) do not let a program a
# person unpacked into their own folder build one, and the program then stops before it shows anything. Where
# that is so, this starts the app without that sandbox and says how to turn it on. Where the sandbox can be
# built (most systems, and every install from the .deb), this changes nothing.
here=$(dirname "$(readlink -f "$0" 2>/dev/null || printf '%s' "$0")")
helper="$here/chrome-sandbox"
# (the tests hand in a folder that stands for what the system says of itself)
proc="${ORKOSI_LAUNCH_PROC:-/proc}"

# The sandbox can be built when the administrator owns the helper and it carries the set-user bit, or when the
# system lets an ordinary program make user namespaces.
can_sandbox() {
  if [ -u "$helper" ] && [ "$(stat -c %u "$helper" 2>/dev/null)" = 0 ]; then return 0; fi
  if [ "$(cat "$proc"/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ]; then return 1; fi
  if [ "$(cat "$proc"/sys/kernel/unprivileged_userns_clone 2>/dev/null)" = 0 ]; then return 1; fi
  if [ "$(cat "$proc"/sys/user/max_user_namespaces 2>/dev/null)" = 0 ]; then return 1; fi
  return 0
}

# ORKOSI_LAUNCH_SAYS=1: say which way the app would start, and start nothing (the tests, and a person who asks)
if [ -n "${ORKOSI_LAUNCH_SAYS:-}" ]; then
  if can_sandbox; then echo sandbox; else echo no-sandbox; fi
  exit 0
fi

for arg in "$@"; do
  if [ "$arg" = --no-sandbox ]; then exec "$here/orkosi-bin" "$@"; fi
done
if can_sandbox; then exec "$here/orkosi-bin" "$@"; fi

echo 'Orkosi: this system does not let the app build its sandbox, so it starts without it.' >&2
echo "To turn the sandbox on (asks for the administrator's password once):" >&2
echo "  sudo chown root:root \"$helper\" && sudo chmod 4755 \"$helper\"" >&2
exec "$here/orkosi-bin" --no-sandbox "$@"
