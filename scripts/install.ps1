# UI System installer (per user, no admin).
#
#   irm https://raw.githubusercontent.com/Himkush1414/ui-system/main/scripts/install.ps1 | iex
#
# Downloads the latest release from GitHub, checks its SHA-256, and installs to
# %LOCALAPPDATA%\Programs\UISystem. It adds only these, and records each one in
# install.json so the uninstaller removes exactly what was added:
#   * Start menu and desktop shortcuts "UI System" (never replacing one that exists)
#   * HKCU Run values "UISystem" (start with Windows) and "UISystemRecover"
#     (restores Windows at logon if UI System ever crashed with changes applied)
#   * HKCU Apps & features entry "UISystem"
# Nothing outside these is created, changed, moved or deleted. Your settings
# (%APPDATA%\UISystem) are kept across reinstalls.
#
# Options (environment variables): UIS_ZIP = install from a local zip instead of
# downloading; UIS_NO_LAUNCH = 1 to not open UI System when done.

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

function Say($m) { Write-Host "UI: $m" }

# ------------------------------------------------------------ checks
if (-not [Environment]::Is64BitOperatingSystem) { throw 'UI needs 64-bit Windows.' }
$build = [int](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').CurrentBuildNumber
if ($build -lt 19041) { throw "UI needs Windows 10 (2004) or Windows 11; this is build $build." }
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
    $version = $rel.tag_name.TrimStart('v')
    $zip = Join-Path $tmp $asset.name
    Say "downloading $version"
    Invoke-WebRequest -UseBasicParsing $asset.browser_download_url -OutFile $zip
    $expected = ((Invoke-WebRequest -UseBasicParsing $sum.browser_download_url).Content -split '\s+')[0].Trim().ToLower()
    $actual = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
    if ($expected -ne $actual) { throw 'download is damaged (SHA-256 mismatch); nothing was changed' }
  }
  $stage = Join-Path $tmp 'files'
  Expand-Archive -Path $zip -DestinationPath $stage -Force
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
  New-Item -ItemType Directory -Path $Dir -Force | Out-Null
  if ($old) {
    # Replace only files the previous install put there.
    foreach ($f in $old.files) { Remove-Item -LiteralPath (Join-Path $Dir $f) -Force -ErrorAction SilentlyContinue }
  }
  $files = @()
  Get-ChildItem $stage -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($stage.Length + 1)
    $dest = Join-Path $Dir $rel
    New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
    Copy-Item -LiteralPath $_.FullName -Destination $dest -Force
    $files += $rel
  }

  # ---------------------------------------------------------- shortcuts (never replace one we did not make)
  $shell = New-Object -ComObject WScript.Shell
  $shortcuts = @()
  $ours = @(); if ($old) { $ours = @($old.shortcuts) }
  foreach ($folder in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
    $lnk = Join-Path $folder 'UI.lnk'
    if ((Test-Path $lnk) -and ($ours -notcontains $lnk) -and ($shell.CreateShortcut($lnk).TargetPath -ne $Exe)) { Say "kept your existing $lnk (not replaced)"; continue }
    $s = $shell.CreateShortcut($lnk)
    $s.TargetPath = $Exe
    $s.WorkingDirectory = $Dir
    $s.IconLocation = "$Exe,0"
    $s.Description = 'UI - System: settings, modules and the On/Off switch'
    $s.Save()
    $shortcuts += $lnk
    # The app used to be called "UI System": our own old shortcut is renamed
    # (removed only now that the new one exists, and only if it points at us).
    $legacy = Join-Path $folder 'UI System.lnk'
    if ((Test-Path $legacy) -and ($shell.CreateShortcut($legacy).TargetPath -eq $Exe)) { Remove-Item -LiteralPath $legacy -Force; Say "renamed shortcut to $lnk" }
  }

  # ---------------------------------------------------------- start with Windows + logon recovery
  $runValues = @()
  $want = @{ 'UISystem' = "`"$Exe`" --autostart"; 'UISystemRecover' = "`"$Watchdog`" --recover-if-dirty" }
  foreach ($name in $want.Keys) {
    $cur = (Get-ItemProperty $RunKey -Name $name -ErrorAction SilentlyContinue).$name
    if ($cur -and ($cur -notlike "*$Dir*")) { Say "kept your existing Run value $name (not replaced)"; continue }
    # The Settings toggle "Start with Windows" may have turned autostart off: keep that choice.
    if ($name -eq 'UISystem' -and $old -and -not $cur -and ($old.runValues -contains 'UISystem')) { $runValues += $name; continue }
    New-ItemProperty $RunKey -Name $name -Value $want[$name] -PropertyType String -Force | Out-Null
    $runValues += $name
  }

  # ---------------------------------------------------------- Apps & features
  $verInfo = (Get-Item $Exe).VersionInfo.ProductVersion
  if ($verInfo) { $version = $verInfo }
  New-Item $UninstallKey -Force | Out-Null
  $p = @{
    DisplayName = 'UI'; DisplayVersion = $version; Publisher = 'UI System'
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
    Say 'opening UI. Pick a preset or your own modules; nothing changes until you confirm.'
  }
  Say 'emergency restore at any time: Ctrl+Alt+Shift+R'
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
}
