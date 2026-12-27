# Dream UI installer (per user, no admin).
#
#   For developers, from a copy of the repository. People use the installer of the
#   release page (packaging/windows/installer.nsi).
#
# Downloads the latest release from GitHub, checks its SHA-256, and installs to
# %LOCALAPPDATA%\Programs\UISystem. It adds only these, and records each one in
# install.json so the uninstaller removes exactly what was added:
#   * Start menu and desktop shortcuts "Dream UI" (never replacing one that exists)
#   * HKCU Run value "UISystem" (start with Windows) only with UIS_STARTUP=1;
#     otherwise switch it on in Settings > General
#   * HKCU Apps & features entry "UISystem"
# Nothing outside these is created, changed, moved or deleted. Your settings
# (%APPDATA%\UISystem) are kept across reinstalls.
#
# Options (environment variables): UIS_ZIP = install from a local zip instead of
# downloading; UIS_NO_LAUNCH = 1 to not open Dream UI when done; UIS_STARTUP = 1 to
# start it with Windows.

& {
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Repo = 'Himkush1414/ui-system'
$Dir = Join-Path $env:LOCALAPPDATA 'Programs\UISystem'
$Manifest = Join-Path $Dir 'install.json'
$Exe = Join-Path $Dir 'ui-system.exe'
$Watchdog = Join-Path $Dir 'ui-system-watchdog.exe'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$UninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\UISystem'

$Name = 'Dream UI'   # the same as productName in tauri.conf.json (branding.test.mjs)
function Say($m) { Write-Host "${Name}: $m" }

# Only this repository's own release downloads, over HTTPS.
function Test-ReleaseUrl([string]$Url, [string]$Repo) {
  $Url -is [string] -and $Url.StartsWith("https://github.com/$Repo/releases/download/", [StringComparison]::Ordinal) -and $Url -notmatch '[\s"''`]|\.\.'
}
# The .sha256 file: the hash first (64 hex digits), optionally a file name after it.
function Read-Sha256([string]$Text) {
  $h = (("$Text").Trim() -split '\s+')[0].ToLower()
  if ($h -notmatch '^[0-9a-f]{64}$') { throw 'the checksum file is not a SHA-256; nothing was changed' }
  $h
}
# A path recorded in install.json, relative and inside the program folder.
function Test-Inside([string]$Dir, [string]$Rel) {
  if ([string]::IsNullOrWhiteSpace($Rel) -or [IO.Path]::IsPathRooted($Rel)) { return $false }
  $base = [IO.Path]::GetFullPath($Dir).TrimEnd('\') + '\'
  [IO.Path]::GetFullPath((Join-Path $Dir $Rel)).StartsWith($base, [StringComparison]::OrdinalIgnoreCase)
}
function Assert-Sha256([string]$Path, [string]$Expected) {
  $actual = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $Expected) { throw 'download is damaged (SHA-256 mismatch); nothing was changed' }
}

# ------------------------------------------------------------ checks
if (-not [Environment]::Is64BitOperatingSystem) { throw "$Name needs 64-bit Windows." }
$build = [int](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').CurrentBuildNumber
if ($build -lt 19041) { throw "$Name needs Windows 10 (2004) or Windows 11; this is build $build." }
$wv = @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
        'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}') |
      Where-Object { Test-Path $_ } | ForEach-Object { (Get-ItemProperty $_).pv } | Where-Object { $_ -and $_ -ne '0.0.0.0' }
if (-not $wv) { throw 'Microsoft Edge WebView2 Runtime is missing. Install it from https://go.microsoft.com/fwlink/p/?LinkId=2124703 and run this again.' }

$old = $null
if (Test-Path $Dir) {
  if (Test-Path $Manifest) { $old = Get-Content $Manifest -Raw | ConvertFrom-Json }
  elseif (Get-ChildItem $Dir -Force | Select-Object -First 1) {
    throw "$Dir exists but was not created by this installer; nothing was changed."
  }
}

# ------------------------------------------------------------ download
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("uisystem-install-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  if ($env:UIS_ZIP) {
    $zip = $env:UIS_ZIP
    $version = 'local'
    Say "installing from $zip"
  } else {
    Say 'finding the latest release'
    try {
      $rel = Invoke-RestMethod -UseBasicParsing -Headers @{ 'User-Agent' = 'ui-system-installer' } "https://api.github.com/repos/$Repo/releases/latest"
    } catch {
      $code = try { [int]$_.Exception.Response.StatusCode } catch { 0 }
      if ($code -eq 404) { throw 'no release has been published yet; nothing was changed' }
      throw "could not reach GitHub ($($_.Exception.Message)); nothing was changed"
    }
    $asset = $rel.assets | Where-Object { $_.name -like 'UISystem-*-x64.zip' } | Select-Object -First 1
    $sum = $rel.assets | Where-Object { $_.name -eq "$($asset.name).sha256" } | Select-Object -First 1
    if (-not $asset -or -not $sum) { throw 'the latest release has no installable package' }
    foreach ($u in $asset.browser_download_url, $sum.browser_download_url) {
      if (-not (Test-ReleaseUrl $u $Repo)) { throw "refusing a download from outside this project's releases ($u); nothing was changed" }
    }
    $version = $rel.tag_name.TrimStart('v')
    $zip = Join-Path $tmp $asset.name
    Say "downloading $version"
    Invoke-WebRequest -UseBasicParsing $asset.browser_download_url -OutFile $zip
    $expected = Read-Sha256 ([string](Invoke-WebRequest -UseBasicParsing $sum.browser_download_url).Content)
    Assert-Sha256 $zip $expected
  }
  $stage = Join-Path $tmp 'files'
  try { Expand-Archive -Path $zip -DestinationPath $stage -Force }
  catch { throw 'the package is not a valid zip; nothing was changed' }
  if (-not (Test-Path (Join-Path $stage 'ui-system.exe'))) { throw 'package is missing ui-system.exe' }

  # ---------------------------------------------------------- stop a running copy (upgrade)
  $running = Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($Dir, [StringComparison]::OrdinalIgnoreCase) }
  if ($running) {
    Say 'closing the running copy (Windows is restored first)'
    $running | Where-Object { $_.ProcessName -eq 'ui-system' } | Stop-Process -Force
    Start-Sleep -Milliseconds 1500
    if (Test-Path $Watchdog) { & $Watchdog --restore | Out-Null }
    Get-Process ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($Dir, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
  }

  # ---------------------------------------------------------- files
  # The previous version's files (only those inside $Dir that it recorded) are
  # moved aside first; if anything below fails they are put back, so a failed
  # upgrade leaves the previous version as it was, never a mix.
  $madeDir = -not (Test-Path -LiteralPath $Dir)
  New-Item -ItemType Directory -Path $Dir -Force | Out-Null
  $aside = Join-Path $tmp 'previous'
  $moved = @()
  $files = @()
  try {
    if ($old) {
      foreach ($f in $old.files) {
        if (-not (Test-Inside $Dir $f)) { Say "skipped a recorded file outside the program folder: $f"; continue }
        $src = Join-Path $Dir $f
        if (-not (Test-Path -LiteralPath $src -PathType Leaf)) { continue }
        $to = Join-Path $aside $f
        New-Item -ItemType Directory -Path (Split-Path $to) -Force | Out-Null
        Move-Item -LiteralPath $src -Destination $to -Force
        $moved += $f
      }
    }
    Get-ChildItem $stage -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($stage.Length + 1)
      $dest = Join-Path $Dir $rel
      New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
      Copy-Item -LiteralPath $_.FullName -Destination $dest -Force
      $files += $rel
    }
  } catch {
    foreach ($f in $files) { if ($moved -notcontains $f) { Remove-Item -LiteralPath (Join-Path $Dir $f) -Force -ErrorAction SilentlyContinue } }
    foreach ($f in $moved) { Move-Item -LiteralPath (Join-Path $aside $f) -Destination (Join-Path $Dir $f) -Force -ErrorAction SilentlyContinue }
    # The folder goes only if this run made it (then only our files were in it).
    if ($madeDir) { Remove-Item -LiteralPath $Dir -Recurse -Force -ErrorAction SilentlyContinue }
    throw "copying the new files failed ($($_.Exception.Message)); the previous version was put back"
  }

  # ---------------------------------------------------------- shortcuts (never replace one we did not make)
  $shell = New-Object -ComObject WScript.Shell
  $shortcuts = @()
  $ours = @(); if ($old) { $ours = @($old.shortcuts) }
  foreach ($folder in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $lnk = Join-Path $folder "$Name.lnk"
    if ((Test-Path $lnk) -and ($ours -notcontains $lnk) -and ($shell.CreateShortcut($lnk).TargetPath -ne $Exe)) { Say "kept your existing $lnk (not replaced)"; continue }
    $s = $shell.CreateShortcut($lnk)
    $s.TargetPath = $Exe
    $s.WorkingDirectory = $Dir
    $s.IconLocation = "$Exe,0"
    $s.Description = "${Name}: settings, modules and the On/Off switch"
    $s.Save()
    $shortcuts += $lnk
    # The app's earlier names: our own old shortcuts are renamed (removed only
    # now that the new one exists, and only if they point at us).
    foreach ($n in 'UI.lnk', 'UI System.lnk') {
      $legacy = Join-Path $folder $n
      if ((Test-Path $legacy) -and ($shell.CreateShortcut($legacy).TargetPath -eq $Exe)) { Remove-Item -LiteralPath $legacy -Force; Say "renamed shortcut to $lnk" }
    }
  }

  # ---------------------------------------------------------- start with Windows
  # Earlier versions also added "UISystemRecover", which ran at every sign-in. The
  # app sets a RunOnce value while it has changed something, which is enough: the
  # old one, if it is ours, goes.
  $was = (Get-ItemProperty $RunKey -Name 'UISystemRecover' -ErrorAction SilentlyContinue).UISystemRecover
  if ($was -and $was -like "*$Dir*") { Remove-ItemProperty $RunKey -Name 'UISystemRecover' -Force; Say 'removed the start-up entry of an earlier version (no longer needed)' }
  $runValues = @()
  $want = @{ 'UISystem' = "`"$Exe`" --autostart" }
  foreach ($entry in $want.Keys) {
    $cur = (Get-ItemProperty $RunKey -Name $entry -ErrorAction SilentlyContinue).$entry
    if ($cur -and ($cur -notlike "*$Dir*")) { Say "kept your existing Run value $entry (not replaced)"; continue }
    # Starting with Windows is the owner's choice (Settings, "Start with Windows"):
    # a new install does not switch it on, and an update leaves it as it is.
    if ($entry -eq 'UISystem' -and -not $cur -and $env:UIS_STARTUP -ne '1') { continue }
    New-ItemProperty $RunKey -Name $entry -Value $want[$entry] -PropertyType String -Force | Out-Null
    $runValues += $entry
  }

  # ---------------------------------------------------------- Apps & features
  $verInfo = (Get-Item $Exe).VersionInfo.ProductVersion
  if ($verInfo) { $version = $verInfo }
  New-Item $UninstallKey -Force | Out-Null
  $p = @{
    DisplayName = $Name; DisplayVersion = $version; Publisher = 'Himkush1414'
    InstallLocation = $Dir; DisplayIcon = "$Exe,0"
    UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$Dir\uninstall.ps1`""
    URLInfoAbout = "https://github.com/$Repo"
  }
  foreach ($k in $p.Keys) { New-ItemProperty $UninstallKey -Name $k -Value $p[$k] -PropertyType String -Force | Out-Null }
  foreach ($k in 'NoModify', 'NoRepair') { New-ItemProperty $UninstallKey -Name $k -Value 1 -PropertyType DWord -Force | Out-Null }
  $kb = [int]((Get-ChildItem $Dir -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
  New-ItemProperty $UninstallKey -Name EstimatedSize -Value $kb -PropertyType DWord -Force | Out-Null

  [ordered]@{
    version = $version; installedAt = (Get-Date).ToString('o'); dir = $Dir
    files = $files; shortcuts = $shortcuts; runValues = $runValues; uninstallKey = 'UISystem'
  } | ConvertTo-Json | Set-Content -LiteralPath $Manifest -Encoding UTF8

  Say "installed $version to $Dir"
  if ($env:UIS_NO_LAUNCH -ne '1') {
    Start-Process -FilePath $Exe -WorkingDirectory $Dir
    Say 'opening it. Pick a preset or your own modules; nothing changes until you confirm.'
  }
  Say 'emergency restore at any time: Ctrl+Alt+Shift+R'
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
}
