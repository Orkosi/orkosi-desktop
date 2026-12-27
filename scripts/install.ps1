# install.ps1 — Orkosi for desktop in one command, on Windows (PowerShell 5.1 or later):
#
#   irm https://github.com/Orkosi/orkosi-desktop/releases/latest/download/install.ps1 | iex
#
# It finds the processor, downloads the app of the newest release (or of $env:ORKOSI_VERSION), checks the file
# against the release's SHA256SUMS.txt, unpacks it into %LOCALAPPDATA%\Programs\Orkosi (or $env:ORKOSI_DIR) and
# adds Orkosi to the Start menu. It asks for no administrator right and no password. Run it again to move to a
# newer version. Set $env:ORKOSI_OPEN to "no" to leave the app closed at the end, to "yes" to open it; without
# it the app opens only when a person runs this in a window.
# Run this file with -Uninstall to remove a verified installation. Settings are kept.
#
# For macOS and Linux: install.sh of the same release. For an agent: AGENTS.md, "Install it (an agent, no browser)".
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repo = 'https://github.com/Orkosi/orkosi-desktop'
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
if (-not [Environment]::Is64BitOperatingSystem) { throw 'There is no build of Orkosi for a 32-bit Windows.' }
$file = "Orkosi-win-$arch.zip"
$dir = if ($env:ORKOSI_DIR) { $env:ORKOSI_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\Orkosi' }
$dir = [IO.Path]::GetFullPath($dir).TrimEnd('\')
if ($dir.Length -lt 4) { throw 'Choose a dedicated installation folder.' }
$exe = Join-Path $dir 'Orkosi.exe'
$menu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Orkosi.lnk'
$mark = Join-Path $dir '.orkosi-install'

# Check the directory itself and every child. Never descend into a junction or follow a link.
function Get-Inventory($root, $here) {
  foreach ($entry in Get-ChildItem -LiteralPath $here -Force) {
    if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Installation contains a link. Leaving it alone.' }
    $name = $entry.FullName.Substring($root.Length + 1)
    if ($name -eq '.orkosi-install') {
      if ($entry.PSIsContainer) { throw 'Invalid inventory. Leaving the installation alone.' }
      continue
    }
    $name
    if ($entry.PSIsContainer) { Get-Inventory $root $entry.FullName }
  }
}

function Assert-Installation([string[]]$legacy) {
  $folder = Get-Item -LiteralPath $dir -Force
  if (-not $folder.PSIsContainer -or ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Choose a dedicated installation folder, not a file or a link.'
  }
  $found = @(Get-Inventory $folder.FullName $folder.FullName | Sort-Object)
  if ($found.Count -eq 0 -and -not $Uninstall -and -not (Test-Path -LiteralPath $mark)) { return }
  if (-not ($found -contains 'Orkosi.exe' -and $found -contains 'resources\app.asar')) {
    throw "$dir holds something else. Choose an empty folder with `$env:ORKOSI_DIR."
  }
  # Pre-inventory versions can only be upgraded against a newly verified archive with the same layout.
  if (Test-Path -LiteralPath $mark -PathType Leaf) { $expected = [IO.File]::ReadAllLines($mark) }
  elseif ($legacy -and -not $Uninstall) { $expected = $legacy }
  else { throw 'This folder has no Orkosi inventory. Upgrade before uninstalling.' }
  if ($expected.Count -ne $found.Count -or (Compare-Object -ReferenceObject $expected -DifferenceObject $found)) {
    throw "$dir holds something else. No files have been removed."
  }
  if (Get-Process -Name 'Orkosi' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
    throw 'Orkosi is open. Quit it first, then run this again.'
  }
}

if ($Uninstall) {
  Assert-Installation
  Remove-Item -LiteralPath $dir -Recurse -Force
  if ((Test-Path -LiteralPath $menu -PathType Leaf) -and (New-Object -ComObject WScript.Shell).CreateShortcut($menu).TargetPath -eq $exe) {
    Remove-Item -LiteralPath $menu -Force
  }
  Write-Host "Orkosi was removed from $dir. Your folders and settings are where they were."
  return
}

# One release for both files: the newest one is looked up once, so the app and its checksums are of one version.
# (The tests hand in a folder that stands for one release, $env:ORKOSI_INSTALL_FROM, as test/install.test.js does
# with install.sh: nothing is downloaded, the version is the folder's VERSION file.)
$from = "$env:ORKOSI_INSTALL_FROM"
$version = "$env:ORKOSI_VERSION".TrimStart('v')
if (-not $version -and $from -and (Test-Path (Join-Path $from 'VERSION'))) {
  $version = [IO.File]::ReadAllText((Join-Path $from 'VERSION'))
}
if (-not $version) {
  $latest = (Invoke-WebRequest -UseBasicParsing -Method Head -Uri "$repo/releases/latest").BaseResponse
  $address = if ($latest.ResponseUri) { $latest.ResponseUri.AbsoluteUri } else { $latest.RequestMessage.RequestUri.AbsoluteUri }
  $version = ($address -split '/v')[-1]
}
$version = "$version".Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Could not read the newest version from $repo/releases/latest." }
function Get-ReleaseFile($name, $to) {
  if ($from) { Copy-Item (Join-Path $from $name) $to }
  else { Invoke-WebRequest -UseBasicParsing -Uri "$repo/releases/download/v$version/$name" -OutFile $to }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ("orkosi-install-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
  Write-Host "Downloading Orkosi $version for Windows ($arch)"
  $zip = Join-Path $work $file
  $sums = Join-Path $work 'SHA256SUMS.txt'
  Get-ReleaseFile $file $zip
  Get-ReleaseFile 'SHA256SUMS.txt' $sums

  # (whole lists, never Select-Object -First: stopping a pipeline early is an error to a script run with -File)
  $line = @(Get-Content $sums | Where-Object { ($_ -split '\s+', 2)[1] -in @($file, "*$file") })[0]
  if (-not $line) { throw "SHA256SUMS.txt of version $version does not name $file, so the download cannot be checked." }
  $want = ($line -split '\s+')[0].ToLower()
  $got = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
  if ($want -ne $got) { throw "The download does not match its checksum (wanted $want, got $got). Nothing was installed." }
  Write-Host "Checked $file against SHA256SUMS.txt of $version"

  # the new app is complete beside the old one before the old one goes
  $unpacked = Join-Path $work 'unpacked'
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $unpacked)
  $inner = @(Get-ChildItem -Directory $unpacked)[0]
  if (-not $inner -or -not (Test-Path (Join-Path $inner.FullName 'Orkosi.exe'))) { throw 'The archive does not hold Orkosi.exe.' }
  $names = @(Get-Inventory $inner.FullName $inner.FullName | Sort-Object)
  if ($names -notcontains 'resources\app.asar') { throw 'The archive has no application files.' }
  [IO.File]::WriteAllLines((Join-Path $inner.FullName '.orkosi-install'), [string[]]$names)
  New-Item -ItemType Directory -Path (Split-Path $dir) -Force | Out-Null
  $backup = $null
  if (Test-Path -LiteralPath $dir) {
    Assert-Installation $names
    $backup = "$dir.previous-$([Guid]::NewGuid().ToString('N'))"
    [IO.Directory]::Move($dir, $backup)
  }
  try {
    Move-Item -LiteralPath $inner.FullName -Destination $dir
  } catch {
    if ($backup -and -not (Test-Path -LiteralPath $dir)) { [IO.Directory]::Move($backup, $dir) }
    throw
  }
  if ($backup) { Remove-Item -LiteralPath $backup -Recurse -Force }

  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
  $shortcut.TargetPath = $exe
  $shortcut.WorkingDirectory = $dir
  $shortcut.Description = 'Orkosi, and your products built on this computer'
  $shortcut.Save()
}
finally {
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}

Write-Host "Orkosi $version is in $dir"
$open = "$env:ORKOSI_OPEN".ToLower()
if (-not $open) { $open = if ([Environment]::UserInteractive -and -not [Console]::IsOutputRedirected) { 'yes' } else { 'no' } }
if ($open -eq 'yes') { Start-Process $exe } else { Write-Host "Open it from the Start menu, or with: `"$exe`"" }
