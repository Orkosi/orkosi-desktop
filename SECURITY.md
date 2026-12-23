# Security

## Report a problem of safety

Please do not open a public issue for it.

- On GitHub: [report a vulnerability](https://github.com/Orkosi/orkosi-desktop/security/advisories/new) (private,
  only the maintainers read it).
- Or by e-mail: support@orkosi.com, with "Security" in the subject.

Say what you found, how to see it happen, and the version of the app. We answer within three working days, tell you
what we found and when a corrected version is out, and name you in its notes if you wish.

The newest release is the one that is corrected. A problem of the Orkosi website or its API goes to the same
address.

## What the app does with what is yours

- **Your Orkosi session** is kept encrypted with the system's own keychain, in the app's folder of your user
  account, and is sent only to the Orkosi stage you chose.
- **The sign-in of your coding tool** (Claude Code, Codex and the others) is never asked for, read, stored or
  forwarded. The app starts the tool you installed, in a terminal, as you would.
- **Your code** stays on your computer. It leaves it only when you push, or when you hand a task back to Orkosi.
- **The interface** has no access to the system: it asks the main process through a fixed list of requests
  (`src/preload/`), each checked for where it comes from and what it carries.
- **A page that is not Orkosi** opens in your own browser, never inside the app.
- **Once a day** the app reads the latest release of this repository to tell you about a newer version: one
  anonymous request, with a switch in Settings.

## What is not there yet

The builds carry no publisher certificate (no Apple Developer ID, no Windows code signing), so each system asks you
to confirm the first open. Until they do, check a download against the `SHA256SUMS.txt` of its release; the
one-command install does that for you and installs nothing that does not match.
