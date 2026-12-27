# Isolated folder launches

This checkout refuses isolated runs with exit 78 and the fixed diagnostic
`ORKOSI_ISOLATION_UNAVAILABLE`. No current provider can guarantee both a
project-only filesystem and a model session without inherited services.
This is a refusal of the whole isolated process, including its UI. It is
not a working sandbox.

Desktop treats the presence of `ORKOSI_DESKTOP_ISOLATED_FOLDER` as a
request for that boundary, even with an empty value. The legacy runner
combining nonempty `ORKOSI_DESKTOP_USER_DATA` and
`ORKOSI_DESKTOP_NO_CONNECT` receives the same refusal. Ordinary local
folders, signed-in profiles and separate user data alone have no such
isolation. The signed-in test fixture's `ORKOSI_DESKTOP_SKIP_DEVICE_KEY`
only omits automatic device pairing in a test profile.

The check precedes the single-instance lock, startup, settings, protocol
registration, IPC, terminal restoration and provider detection. It does
not stop already-running processes or protect the Electron runtime before
the main entry point. It changes no global provider or account settings.
A separate profile, shell network denial and disabling individual MCP
servers cannot establish this boundary.

Before permitting a provider, verify enforced project-only reads and
directory discovery for every descendant, no credential or history
mounts, explicit denial of hooks, external tools and account connectors
including model-side MCP, and no reuse or fallback to unconfined
processes. Test creation, resume, follow-ups and symlink escapes against
offline canaries. Unknown capabilities must still refuse.
