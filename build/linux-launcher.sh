#!/bin/sh
# scripts/after-pack.cjs installs this launcher beside orkosi-bin in every Linux build.
here=$(dirname "$(readlink -f "$0" 2>/dev/null || printf '%s' "$0")")
helper="$here/chrome-sandbox"
# Tests use a folder that stands for /proc.
proc="${ORKOSI_LAUNCH_PROC:-/proc}"

can_sandbox() {
  if [ -u "$helper" ] && [ -x "$helper" ] && [ "$(stat -c %u "$helper" 2>/dev/null)" = 0 ]; then return 0; fi
  if [ "$(cat "$proc"/sys/kernel/unprivileged_userns_clone 2>/dev/null)" = 0 ]; then return 1; fi
  if [ "$(cat "$proc"/sys/user/max_user_namespaces 2>/dev/null)" = 0 ]; then return 1; fi
  # The .deb can grant user namespaces through AppArmor even when Ubuntu restricts them by default.
  if [ "$(cat "$proc"/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ]; then
    unshare -Ur true >/dev/null 2>&1 || return 1
  fi
  return 0
}

mode=blocked
if can_sandbox; then mode=sandbox; fi
if [ -n "${ORKOSI_LAUNCH_SAYS:-}" ]; then
  echo "$mode"
  exit 0
fi

if [ "$mode" = blocked ]; then
  # The isolated Playwright run on restricted Linux hosts explicitly requests this after its debugger
  # arguments. An AppImage's AppRun can prepend the same flag, which is never a request from the user.
  if [ "${1:-}" = --inspect=0 ] && [ "${2:-}" = --remote-debugging-port=0 ] && [ "${3:-}" = --no-sandbox ] &&
    [ -n "${ORKOSI_DESKTOP_USER_DATA:-}" ] && [ "$HOME" = "$ORKOSI_DESKTOP_USER_DATA/fixture-home" ]; then
    echo 'Orkosi: running the isolated Playwright fixture without the Linux sandbox.' >&2
    exec "$here/orkosi-bin" "$@"
  fi
  message='Orkosi cannot start its sandbox. On Debian or Ubuntu, install the Orkosi .deb package. For help, visit https://orkosi.com/support.'
  echo "$message" >&2
  if [ ! -t 2 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && [ -x /usr/bin/notify-send ]; then
    /usr/bin/notify-send Orkosi "$message" 2>/dev/null
  fi
  exit 1
fi

# AppRun may prepend --no-sandbox when its own probe fails or unshare is missing. Remove unsafe
# switches while preserving every other argument, including empty strings, spaces and deep links.
for arg do
  shift
  case "${arg%%=*}" in
    --no-sandbox|-no-sandbox|--disable-*-sandbox|-disable-*-sandbox) ;;
    *) set -- "$@" "$arg" ;;
  esac
done
exec "$here/orkosi-bin" "$@"
