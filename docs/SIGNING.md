# Signing a tag

The public GitHub workflow builds the draft without signing credentials. For a signed release, use a trusted build
machine on each platform with a clean checkout of the same version tag. Keep signing material out of the repo,
logs, release notes and chat.

## macOS

Configure Developer ID and the notary profile as described in [the release guide](RELEASE.md). Run
`ORKOSI_REQUIRE_MAC_SIGNING=true npm run dist -- mac arm64 x64`. A missing identity or profile stops this build.
Both apps must pass the signature, stapled ticket and Gatekeeper checks before packaging. The disk images are
signed and submitted separately. Keep the two disk images and both signed update archives together.

## Windows

On a Windows build machine, have the signing service set `WIN_CSC_LINK` to a protected local signing PFX path
and supply `WIN_CSC_KEY_PASSWORD` through the process environment if the provider permits PFX signing.
Set `ORKOSI_REQUIRE_WIN_SIGNING=true` and run `npm run dist -- win x64 arm64 --also-archive`. The builder
applies the icon, signs the program and signs the NSIS installer. PowerShell checks both Authenticode signatures.
A provider that requires hardware or remote signing needs its own integration.

## Assemble the draft

Gather the signed files and the Linux packages from the same commit in a fresh `release/` directory.
Rebuild all aliases, feeds and checksums with `npm run release:assets -- --complete` and regenerate the package
manifests. Replace all assets of the draft together and compare each GitHub digest with the local files before
testing each install. Never reuse feeds or checksums from an unsigned build.
