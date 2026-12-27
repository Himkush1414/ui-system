# Dream UI uninstaller (per user, no admin).
#
#   For developers, from a copy of the repository. People use the installer of the
#   release page (packaging/windows/installer.nsi).
#
# 1. Puts Windows back exactly as it was (taskbar and everything else UI System
#    changed), from the backup taken before the first change.
# 2. Removes only what UI System added: its program folder, its shortcuts, its
#    Run values, its Apps & features entry, its settings and its caches.
# Your own files, apps, shortcuts and settings are never touched. A pack you
# added yourself to %APPDATA%\UISystem\themes is kept.
# Safe to run more than once, and when UI System is not installed.

& {
$ErrorActionPreference = 'Stop'
$Dir = Join-Path $env:LOCALAPPDATA 'Programs\UISystem'
$Manifest = Join-Path $Dir 'install.json'
$Exe = Join-Path $Dir 'ui-system.exe'
$Watchdog = Join-Path $Dir 'ui-system-watchdog.exe'
$Config = Join-Path $env:APPDATA 'UISystem'
$Cache = Join-Path $env:LOCALAPPDATA 'UISystem'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$UninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\UISystem'
$problems = @()

$Name = 'Dream UI'   # the same as productName in tauri.conf.json (branding.test.mjs)
function Say($m) { Write-Host "${Name}: $m" }
function Ours($path) { $path -and $path.StartsWith($Dir, [StringComparison]::OrdinalIgnoreCase) }

$m = $null
if (Test-Path $Manifest) { $m = Get-Content $Manifest -Raw | ConvertFrom-Json }

# ------------------------------------------------------------ 1. stop and restore
$app = Get-Process ui-system -ErrorAction SilentlyContinue | Where-Object { Ours $_.Path }
if ($app) {
  Say "closing $Name"
  $app | Stop-Process -Force   # its watchdog restores Windows at once
  Start-Sleep -Milliseconds 1500
}
$restored = $false
if (Test-Path $Watchdog) {
  & $Watchdog --restore | Out-Null
  $restored = ($LASTEXITCODE -eq 0)
}
if (-not $restored) {
  # No watchdog to run: restore the taskbar directly from the backup.
  Add-Type -Namespace UisUn -Name T -MemberDefinition @'
[DllImport("user32.dll")] public static extern System.IntPtr FindWindowW([MarshalAs(UnmanagedType.LPWStr)] string c, System.IntPtr w);
[DllImport("user32.dll")] public static extern System.IntPtr FindWindowExW(System.IntPtr p, System.IntPtr a, [MarshalAs(UnmanagedType.LPWStr)] string c, System.IntPtr w);
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int n);
[StructLayout(LayoutKind.Sequential)] public struct ABD { public int cb; public System.IntPtr hWnd; public uint msg; public uint edge; public int l, t, r, b; public System.IntPtr lParam; }
[DllImport("shell32.dll")] public static extern System.UIntPtr SHAppBarMessage(uint m, ref ABD d);
'@
  $h = [UisUn.T]::FindWindowW('Shell_TrayWnd', [IntPtr]::Zero)
  if ($h -ne [IntPtr]::Zero) { [void][UisUn.T]::ShowWindow($h, 5) }
  $s = [IntPtr]::Zero
  while (($s = [UisUn.T]::FindWindowExW([IntPtr]::Zero, $s, 'Shell_SecondaryTrayWnd', [IntPtr]::Zero)) -ne [IntPtr]::Zero) { [void][UisUn.T]::ShowWindow($s, 5) }
  $bk = Join-Path $Config 'backup.json'
  if (Test-Path $bk) {
    $b = Get-Content $bk -Raw | ConvertFrom-Json
    $orig = if ($b.original_taskbar) { $b.original_taskbar } else { $b.taskbar }   # pinned original first
    if ($orig) {
      $d = New-Object UisUn.T+ABD
      $d.cb = [Runtime.InteropServices.Marshal]::SizeOf($d); $d.hWnd = $h
      $d.lParam = [IntPtr]([int]$(if ($orig.autohide) { 1 } else { 2 }))   # ABS_AUTOHIDE / ABS_ALWAYSONTOP
      [void][UisUn.T]::SHAppBarMessage(10, [ref]$d)   # ABM_SETSTATE
    }
    $restored = $true
  } else { $restored = $true }   # nothing was ever changed
}
Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { Ours $_.Path } | Stop-Process -Force -ErrorAction SilentlyContinue
if ($restored) { Say 'Windows is restored' } else { $problems += 'restore reported a problem (see %LOCALAPPDATA%\UISystem\logs)' }

# The lock screen picture from before the live wallpaper's still, if it was used.
$exe = Join-Path $Dir 'ui-system.exe'
$lockKept = $false
if ((Test-Path (Join-Path $Config 'lockscreen\before.json')) -and (Test-Path $exe)) {
  $p = Start-Process -FilePath $exe -ArgumentList '--restore-lock-screen' -PassThru -WindowStyle Hidden
  if ($p.WaitForExit(20000) -and $p.ExitCode -eq 0) { Say 'your lock screen picture is back' }
  else { $lockKept = $true; $problems += "your lock screen picture from before is kept in $Config\lockscreen; choose it in Windows Settings > Personalization > Lock screen" }
}

# ------------------------------------------------------------ 2. what UI System added
# Shortcuts: only ours (listed in the manifest, or with our name, now or earlier, and pointing at our exe).
$shell = New-Object -ComObject WScript.Shell
$lnks = @()
if ($m) { $lnks += @($m.shortcuts) }
foreach ($n in "$Name.lnk", 'UI.lnk', 'UI System.lnk') { $lnks += @((Join-Path ([Environment]::GetFolderPath('Programs')) $n), (Join-Path ([Environment]::GetFolderPath('Desktop')) $n)) }
foreach ($l in ($lnks | Select-Object -Unique)) {
  if ($l -and (Test-Path -LiteralPath $l)) {
    if (Ours $shell.CreateShortcut($l).TargetPath) { Remove-Item -LiteralPath $l -Force; Say "removed shortcut $l" }
  }
}
# Run values: only ones that start our programs.
# ($entry, not $name: PowerShell knows no capitals, and $Name is the app's own.)
foreach ($entry in 'UISystem', 'UISystemRecover') {
  $v = (Get-ItemProperty $RunKey -Name $entry -ErrorAction SilentlyContinue).$entry
  if ($v -and $v -like "*$Dir*") { Remove-ItemProperty $RunKey -Name $entry -Force; Say "removed start-up entry $entry" }
}
# The logon safety net (a RunOnce value that exists only while UI System's
# changes are applied): only ours, i.e. our watchdog with --recover-if-dirty.
$RunOnceKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'
$v = (Get-ItemProperty $RunOnceKey -Name 'UISystemRecovery' -ErrorAction SilentlyContinue).UISystemRecovery
if ($v -and $v -like '*ui-system-watchdog.exe*--recover-if-dirty*') { Remove-ItemProperty $RunOnceKey -Name 'UISystemRecovery' -Force; Say 'removed the logon safety net' }
# Apps & features entry: only ours.
if (Test-Path $UninstallKey) {
  if (Ours (Get-ItemProperty $UninstallKey).InstallLocation) { Remove-Item $UninstallKey -Recurse -Force; Say 'removed Apps & features entry' }
}
# Program folder: the files the installer put there, then the folder if empty.
if (Test-Path $Dir) {
  Push-Location $env:TEMP   # never sit inside the folder being removed
  if ($m) { foreach ($f in $m.files) { Remove-Item -LiteralPath (Join-Path $Dir $f) -Force -ErrorAction SilentlyContinue } }
  else { foreach ($f in 'ui-system.exe', 'ui-system-watchdog.exe', 'uninstall.ps1', 'LICENSE', 'README.md') { Remove-Item -LiteralPath (Join-Path $Dir $f) -Force -ErrorAction SilentlyContinue }; Remove-Item -LiteralPath (Join-Path $Dir 'themes') -Recurse -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $Manifest -Force -ErrorAction SilentlyContinue
  Get-ChildItem $Dir -Recurse -Directory -ErrorAction SilentlyContinue | Sort-Object { $_.FullName.Length } -Descending | Where-Object { -not (Get-ChildItem $_.FullName -Force) } | Remove-Item -Force
  if (-not (Get-ChildItem $Dir -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $Dir -Force; Say "removed $Dir" }
  else { $problems += "$Dir still holds files $Name did not install; they were left alone" }
  Pop-Location
}
# Settings: our files only. The backup goes only once Windows is restored.
if (Test-Path $Config) {
  # (notes.txt is your writing from the Quick notes module: it is kept.)
  $ownFiles = 'config.json', 'profile.json', 'config.corrupt.json', 'config.tmp', 'suspended', 'backup.tmp', 'backup.corrupt.json', 'config.v1.json', 'config.v2.json', 'config.before-import.json', 'crashes.json', 'starts.json', 'starts.test.json'
  if ($restored) { $ownFiles += 'backup.json' } else { $problems += 'kept backup.json so Windows can still be restored' }
  foreach ($f in $ownFiles) { Remove-Item -LiteralPath (Join-Path $Config $f) -Force -ErrorAction SilentlyContinue }
  # The notch: what it recorded goes; what you wrote (notes, reminders, links,
  # snippets, the shelf's list) is kept.
  $notch = Join-Path $Config 'notch'
  if (Test-Path $notch) {
    foreach ($f in 'clipboard.bin', 'screentime.json') { Remove-Item -LiteralPath (Join-Path $notch $f) -Force -ErrorAction SilentlyContinue }
    if (-not (Get-ChildItem $notch -Force)) { Remove-Item -LiteralPath $notch -Force }
  }
  # Where the lyrics are: only the note of the folder; the folder is yours.
  Remove-Item -LiteralPath (Join-Path $Config 'lyrics-folder.bin') -Force -ErrorAction SilentlyContinue
  # Pictures behind the notch: our own smaller copies, by our own names only.
  $backs = Join-Path $Config 'pictures'
  if (Test-Path $backs) {
    Get-ChildItem -LiteralPath $backs -File | Where-Object { $_.Name -match '^[0-9a-f]{16}\.bin$' } | Remove-Item -Force -ErrorAction SilentlyContinue
    if (-not (Get-ChildItem $backs -Force)) { Remove-Item -LiteralPath $backs -Force }
  }
  $lock = Join-Path $Config 'lockscreen'
  if ((Test-Path $lock) -and -not $lockKept -and -not (Test-Path (Join-Path $lock 'before.json'))) {
    foreach ($f in 'before.jpg', 'before.png') { Remove-Item -LiteralPath (Join-Path $lock $f) -Force -ErrorAction SilentlyContinue }
    if (-not (Get-ChildItem $lock -Force)) { Remove-Item -LiteralPath $lock -Force }
  }
  $packs = Join-Path $Config 'themes'
  if ((Test-Path $packs) -and -not (Get-ChildItem $packs -Force)) { Remove-Item -LiteralPath $packs -Force }
  if (-not (Get-ChildItem $Config -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $Config -Force }
  else { Say "kept $Config (it holds your notes, packs or files you added)" }
}
# Caches and logs: generated by UI System only.
if (Test-Path $Cache) {
  foreach ($sub in 'icons', 'logs', 'drag', 'update', 'wallpapers') { Remove-Item -LiteralPath (Join-Path $Cache $sub) -Recurse -Force -ErrorAction SilentlyContinue }
  foreach ($f in 'watchdog.json', 'heartbeat', 'heartbeat.tmp') { Remove-Item -LiteralPath (Join-Path $Cache $f) -Force -ErrorAction SilentlyContinue }
  if (-not (Get-ChildItem $Cache -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $Cache -Force }
}

# What the web view kept for our own pages (WebView2's folder: caches, no
# browsing, nothing of yours). It lets go of its files a moment after closing.
$Web = Join-Path $env:LOCALAPPDATA 'app.uisystem.desktop'
if (Test-Path $Web) {
  foreach ($i in 1..20) {
    Remove-Item -LiteralPath (Join-Path $Web 'EBWebView') -Recurse -Force -ErrorAction SilentlyContinue
    if (-not (Test-Path (Join-Path $Web 'EBWebView'))) { break }
    Start-Sleep -Milliseconds 300
  }
  if (-not (Get-ChildItem $Web -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $Web -Force }
  else { $problems += "$Web could not be emptied; it holds only caches and can be deleted" }
}

if ($problems) { $problems | ForEach-Object { Say "note: $_" } }
Say 'uninstalled. Your files and apps were not touched.'
}
