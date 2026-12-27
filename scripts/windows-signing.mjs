// electron-builder loads this file as an extension of electron-builder.yml in both packaging stages.
// Only public fields enter the effective configuration. The builder's command line contains no key material.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const hook = './scripts/windows-signing.mjs';

export function windowsSigning(env, host = 'win32') {
  const {
    WIN_CSC_LINK: pfx,
    ORKOSI_WIN_CERT_SHA1: thumbprint,
    ORKOSI_WIN_PUBLISHER: publisherName,
    ORKOSI_AZURE_ENDPOINT: endpoint,
    ORKOSI_AZURE_ACCOUNT: codeSigningAccountName,
    ORKOSI_AZURE_PROFILE: certificateProfileName,
  } = env;
  const azure = endpoint || codeSigningAccountName || certificateProfileName;
  if (env.ORKOSI_REQUIRE_WIN_SIGNING && !['true', 'false'].includes(env.ORKOSI_REQUIRE_WIN_SIGNING)) {
    throw new Error('ORKOSI_REQUIRE_WIN_SIGNING must be true or false.');
  }
  if (env.CSC_LINK || env.CSC_KEY_PASSWORD || (env.WIN_CSC_KEY_PASSWORD && !pfx)) {
    throw new Error('Use only the Windows signing settings. WIN_CSC_KEY_PASSWORD needs WIN_CSC_LINK.');
  }
  const sources = [pfx, thumbprint, azure].filter(Boolean).length;
  if (!sources && !publisherName && env.ORKOSI_REQUIRE_WIN_SIGNING !== 'true') return null;
  if (host !== 'win32') throw new Error('Signing Windows packages requires a Windows runner.');
  if (sources !== 1) {
    throw new Error('Select exactly one Windows signing source: WIN_CSC_LINK, ORKOSI_WIN_CERT_SHA1 or Microsoft Artifact Signing.');
  }
  if (!publisherName || publisherName.trim() !== publisherName || /[=\r\n]/.test(publisherName)) {
    throw new Error('ORKOSI_WIN_PUBLISHER must be the exact common name on the signing certificate.');
  }
  if (env.ELECTRON_BUILDER_OFFLINE === 'true') throw new Error('A signed release requires online timestamping.');
  const extraMetadata = { orkosiPublisherName: publisherName };
  if (azure) {
    if (
      !/^https:\/\/[a-z0-9-]+\.codesigning\.azure\.net\/?$/i.test(endpoint || '') ||
      ![codeSigningAccountName, certificateProfileName].every((v) => /^[\w-]+$/.test(v || ''))
    ) {
      throw new Error(
        'Set ORKOSI_AZURE_ENDPOINT to the Microsoft regional signing URL and provide ORKOSI_AZURE_ACCOUNT and ORKOSI_AZURE_PROFILE.',
      );
    }
    if (
      env.GITHUB_WORKFLOW_REF !== 'Orkosi/orkosi-desktop/.github/workflows/sign-windows.yml@refs/heads/main' ||
      env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      env.GITHUB_RUN_ATTEMPT !== '1' ||
      !/^[1-5]$/.test(env.GITHUB_RUN_NUMBER || '') ||
      !path.isAbsolute(env.GITHUB_WORKSPACE || '') ||
      !path.isAbsolute(env.RUNNER_TEMP || '')
    ) {
      throw new Error('Azure signing requires one of the first five manual runs on main. No reruns. Review usage before extending.');
    }
    // Preserve the upstream OpenConsole signatures. This per-user NSIS installer needs no elevation helper.
    return {
      extraMetadata,
      nsis: { packElevateHelper: false },
      win: { signExts: ['!OpenConsole.exe'], signtoolOptions: { sign: hook, publisherName, signingHashAlgorithms: ['sha256'] } },
    };
  }
  if (thumbprint && !/^[a-f\d]{40}$/i.test(thumbprint)) throw new Error('ORKOSI_WIN_CERT_SHA1 must be a 40-digit hexadecimal thumbprint.');
  if (pfx && !/^[a-z]:[\\/].+\.(pfx|p12)$/i.test(pfx)) throw new Error('WIN_CSC_LINK must point to a protected local PFX or P12 file.');
  const source = thumbprint ? { certificateSha1: thumbprint } : { sign: hook };
  return { extraMetadata, win: { signtoolOptions: { publisherName, signingHashAlgorithms: ['sha256'], ...source } } };
}

export default function signedBuild() {
  const config = windowsSigning(process.env);
  if (!config) throw new Error('Missing Windows signing configuration.');
  return config;
}

// All four electron-builder processes share the runner's temp directory. Claim one of six fixed slots
// before contacting Microsoft. Exclusive creation also blocks retries after a timeout or partial failure.
function reserveAzureSignature(file, env) {
  const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const outputs = ['x64', 'arm64'].flatMap((arch) => {
    const name = `Orkosi-${version}-win-${arch}`;
    // NSIS removes the three letters "exe", retaining the dot before its uninstaller suffix.
    return [arch === 'x64' ? 'win-unpacked/Orkosi.exe' : 'win-arm64-unpacked/Orkosi.exe', `${name}.exe`, `${name}.__uninstaller.exe`];
  });
  const slot = outputs.findIndex((entry) => path.join(env.GITHUB_WORKSPACE, 'release', entry) === file);
  // Invoke-ArtifactSigning treats a comma as a separator between files.
  if (slot < 0 || file.includes(',') || !fs.lstatSync(file).isFile() || path.relative(file, fs.realpathSync(file))) {
    throw new Error('Unexpected Azure signing target.');
  }
  fs.writeFileSync(path.join(env.RUNNER_TEMP, 'orkosi-sign-' + slot), outputs[slot], { flag: 'wx' });
}

export function sign({ path: file, hash }) {
  if (hash !== 'sha256') throw new Error('Windows signing requires SHA-256.');
  if (process.env.ORKOSI_AZURE_ENDPOINT) {
    windowsSigning(process.env);
    reserveAzureSignature(file, process.env);
    powershell(
      file,
      `
      Import-Module (Join-Path $env:RUNNER_TEMP 'ArtifactSigning/ArtifactSigning.psd1')
      $params = @{
        Endpoint = $env:ORKOSI_AZURE_ENDPOINT
        CodeSigningAccountName = $env:ORKOSI_AZURE_ACCOUNT
        CertificateProfileName = $env:ORKOSI_AZURE_PROFILE
        Files = $env:ORKOSI_VERIFY_FILE
        FileDigest = 'SHA256'
        TimestampRfc3161 = 'http://timestamp.acs.microsoft.com'
        TimestampDigest = 'SHA256'
        ExcludeEnvironmentCredential = $true
        ExcludeWorkloadIdentityCredential = $true
        ExcludeManagedIdentityCredential = $true
        ExcludeSharedTokenCacheCredential = $true
        ExcludeVisualStudioCredential = $true
        ExcludeVisualStudioCodeCredential = $true
        ExcludeAzurePowerShellCredential = $true
        ExcludeAzureDeveloperCliCredential = $true
        ExcludeInteractiveBrowserCredential = $true
      }
      Invoke-ArtifactSigning @params
    `,
      'pwsh',
    );
    verifyWindowsSignature(file);
    return;
  }
  // Keep the PFX password off the command line and the private key out of the user's certificate store.
  if (!process.env.WIN_CSC_LINK) throw new Error('A local PFX is required.');
  powershell(
    file,
    `
    $cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new($env:WIN_CSC_LINK, [string]$env:WIN_CSC_KEY_PASSWORD)
    try {
      $sig = Set-AuthenticodeSignature -LiteralPath $env:ORKOSI_VERIFY_FILE -Certificate $cert -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com'
      if ($sig.Status -ne 'Valid' -or !$sig.TimeStamperCertificate) { throw 'Windows signing or timestamping failed.' }
    } finally { $cert.Dispose() }
  `,
  );
}

function powershell(file, command, executable = 'powershell.exe') {
  const script = "$ErrorActionPreference = 'Stop'\n[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n" + command;
  return execFileSync(executable, ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, ORKOSI_VERIFY_FILE: file },
    encoding: 'utf8',
    timeout: 120000,
  });
}

function readSignature(file) {
  return JSON.parse(
    powershell(
      file,
      `
    $sig = Get-AuthenticodeSignature -LiteralPath $env:ORKOSI_VERIFY_FILE
    $cert = $sig.SignerCertificate
    if (!$cert -or $cert.Subject -eq $cert.Issuer -or $sig.SignatureType -ne 'Authenticode') {
      throw 'An embedded publisher signature is required.'
    }
    $eku = $cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.37' }
    [pscustomobject]@{
      status = [string]$sig.Status
      publisher = $cert.GetNameInfo('SimpleName', $false)
      thumbprint = $cert.Thumbprint
      timestamped = $null -ne $sig.TimeStamperCertificate
      usages = @($eku.EnhancedKeyUsages.Value)
    } | ConvertTo-Json -Compress
  `,
    ),
  );
}

export function verifyWindowsSignature(file, env = process.env, inspect = readSignature) {
  const config = windowsSigning(env);
  if (!config) throw new Error('A Windows publisher is required for verification.');
  const signature = inspect(file);
  if (signature.status !== 'Valid' || signature.timestamped !== true || !signature.usages.includes('1.3.6.1.5.5.7.3.3')) {
    throw new Error('Expected a valid, timestamped Windows code signature.');
  }
  if (signature.publisher !== config.extraMetadata.orkosiPublisherName) throw new Error('Incorrect Windows publisher.');
  if (env.ORKOSI_WIN_CERT_SHA1 && env.ORKOSI_WIN_CERT_SHA1.toUpperCase() !== signature.thumbprint) {
    throw new Error('Incorrect signing certificate.');
  }
  // https://learn.microsoft.com/azure/artifact-signing/concept-certificate-management
  if (env.ORKOSI_AZURE_ENDPOINT && !signature.usages.includes('1.3.6.1.4.1.311.97.1.0')) {
    throw new Error('Microsoft Public Trust is required.');
  }
}
