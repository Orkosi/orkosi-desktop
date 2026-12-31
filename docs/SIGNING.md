# Signing a desktop release

The regular release workflow builds unsigned candidates for testing and leaves a draft. Use a reviewed
commit for production signing. Use a fresh release directory for each build. Keep credentials on trusted
build machines or in the signing service. Never put them into the repository, build logs, or release assets.

## macOS

Use the [Apple Developer account](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/)
or Xcode to obtain a Developer ID Application certificate. The private key belongs in the build
Mac's login Keychain. Install the matching [Apple intermediate](https://www.apple.com/certificateauthority/)
if the identity exists but fails chain verification. Do not change trust settings. Check the identity with
`security find-identity -v -p codesigning`.

Set up the local Keychain profile once. For an authorized App Store Connect team key, pass its protected
path, key ID and issuer ID to Apple's tool. The key itself stays out of command arguments and logs.
An existing, working profile can be reused.

```sh
xcrun notarytool store-credentials orkosi-notary --key "$ASC_KEY_PATH" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" --validate
xcrun notarytool history --keychain-profile orkosi-notary
```

Set `ORKOSI_MAC_IDENTITY` to the ten-character team ID printed in the certificate's name. If several
certificates match, select one unambiguous identity before building. Run on the trusted Mac.

```sh
ORKOSI_REQUIRE_MAC_SIGNING=true ORKOSI_MAC_IDENTITY="$TEAM_ID" npm run dist -- mac arm64 x64
```

macOS may ask the key owner for permission for codesign to use the key. Enter any password only in
the Keychain prompt. The build verifies the selected team and Apple's Developer ID certificate type,
checks the hardened app with Gatekeeper, signs and submits the disk image, then checks the image's
stapled ticket and Gatekeeper result. Keep both disk images and both signed update ZIPs together.

A profile that answers a history request establishes access only. For each submission, require
an Accepted result and a valid stapled ticket. If Apple rejects a submission, use
`xcrun notarytool log "$SUBMISSION_ID" --keychain-profile orkosi-notary` to inspect its diagnostics.
Never publish an in-progress or rejected build.

## Windows

Set `ORKOSI_REQUIRE_WIN_SIGNING=true` and set `ORKOSI_WIN_PUBLISHER` to the exact common name on the
verified publisher certificate. Choose one source on a trusted Windows runner.

- For [Microsoft Artifact Signing](https://learn.microsoft.com/azure/artifact-signing/quickstart),
  use the manual GitHub workflow below and a validated Public Trust profile. Set `ORKOSI_AZURE_ENDPOINT`
  to the regional URL from Microsoft, `ORKOSI_AZURE_ACCOUNT` to the signing account name and
  `ORKOSI_AZURE_PROFILE` to the certificate profile name. The signing principal needs the certificate
  profile signer role at the scope of that profile.
- For a hardware token or installed certificate, set `ORKOSI_WIN_CERT_SHA1` to its 40-digit certificate
  thumbprint. The matching private key must be accessible to Windows SignTool on this machine.
- For a provider that permits PFX signing, set `WIN_CSC_LINK` to the absolute path of a protected local
  PFX or P12 file and supply `WIN_CSC_KEY_PASSWORD` through the process environment. The PowerShell
  signing hook takes the password from the environment. Keep the PFX outside the checkout.

Run `npm run dist -- win x64 arm64 --also-archive`. This signs the app before packing the ZIP and the
NSIS installer after packing. PowerShell checks trust, timestamp, code signing usage and publisher.
The Microsoft path also checks the Public Trust enhanced key usage. Signed Windows copies include the
publisher in the updater configuration so electron-updater checks future installers against it.

### GitHub runner with Microsoft Artifact Signing

The manual **Sign Windows candidate** workflow runs only on the main branch. Before enabling federation,
restrict the repository's `windows-signing` environment to that branch and require a reviewer. Approve only
the reviewed release commit and this specific workflow. The workflow uploads a build artifact with no
permission to publish a release.

In Microsoft Entra, add a federated credential to the identity that can sign with this profile.
Use the GitHub issuer `https://token.actions.githubusercontent.com` and audience
`api://AzureADTokenExchange`. To get the subject for this repository, run the following command.
GitHub uses immutable repository IDs here.

```sh
gh api repos/Orkosi/orkosi-desktop/actions/oidc/customization/sub --jq '.sub_claim_prefix + ":environment:windows-signing"'
```

Set the seven GitHub environment variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
`AZURE_SUBSCRIPTION_ID`, `ORKOSI_WIN_PUBLISHER`, `ORKOSI_AZURE_ENDPOINT`, `ORKOSI_AZURE_ACCOUNT` and
`ORKOSI_AZURE_PROFILE`. The Azure login uses a short-lived GitHub identity token. No client secret
or signing key belongs on GitHub. Verify the downloaded installers on each processor before release.

#### Basic account limits

Use a fresh account exclusively for this workflow. Grant only its federated identity the
[profile signer role](https://learn.microsoft.com/azure/artifact-signing/tutorial-assign-roles) on the one
profile. Confirm there are no other signers, inherited grants, alternative credentials or workflows using
the environment. If earlier use or access is uncertain, stop before approving a run.

The [Basic tier](https://learn.microsoft.com/azure/artifact-signing/how-to-change-sku) charges for each
signature above 5,000 per month [across all profiles](https://learn.microsoft.com/azure/artifact-signing/faq).
Paid overages are outside this release's authorization. The workflow accepts only run numbers 1 through 5
and only the first attempt of each. These numbers never reset monthly. Each run can invoke Microsoft's
signer at most six times, once for the app, installer and uninstaller on each architecture. A failed
invocation consumes its slot. The ZIP reuses the signed app. The upstream OpenConsole signatures stay
intact, and the per-user installer omits the elevation helper.

This bounds the workflow to 30 single-file signing calls. Azure has no documented account setting that
blocks overages. The workflow cannot meter internal service retries or other callers. Before changing
the limit, renaming or recreating the workflow, or sharing the account, review all signing activity,
including failures, and confirm the remaining allowance in a reviewed change.

## Assemble the draft

Gather the signed files and the Linux packages from the same commit in a fresh `release/` directory.
Rebuild all aliases, feeds and checksums with `npm run release:assets -- --complete` and regenerate the package
manifests. Replace all assets of the draft together and compare each GitHub digest with the local files before
testing each install. Never reuse feeds or checksums from an unsigned build.
