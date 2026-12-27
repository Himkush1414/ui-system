<#
  fresh-install.ps1: a first start with nothing there, an update over the settings
  of an older version, and an uninstall that leaves nothing behind. All of it in a
  folder of its own, never in the owner's settings.

    powershell -ExecutionPolicy Bypass -File scripts\test\fresh-install.ps1 [-Bin target\release] [-Setup]

  -Setup: the same with the installer people download (packaging\windows\installer.nsi),
  packed for a test folder and a test key: it knows no real place at all. Then also an
  update while the app runs, which has to close by itself.

  Works on copies of install.ps1 and uninstall.ps1 in which the registry keys and
  the places of the shortcuts are test ones; it stops if one real place is left in
  them. The app gets its folders from the environment, which is redirected too
  (WEBVIEW2_USER_DATA_FOLDER for the web view). The app shows its Settings window
  for some seconds and changes nothing in Windows. The owner's own settings,
  shortcuts, start-up entries and program folder are compared before and after.
#>
param([string]$Bin = 'target\release', [int]$Wait = 600, [switch]$Setup)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)); Set-Location $root
$fails = 0
function Check($name, $ok, $detail = '') { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { 'fresh-install: SKIP (Dream UI runs)'; exit 2 }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class I { [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  public static bool Taskbar() { return IsWindowVisible(FindWindowW("Shell_TrayWnd", null)); } }
'@
$until = [DateTime]::Now.AddSeconds($Wait)
while ([I]::Idle() -lt 20000 -and [DateTime]::Now -lt $until) { Start-Sleep -Milliseconds 500 }
if ([I]::Idle() -lt 20000) { 'fresh-install: SKIP (the PC is in use)'; exit 2 }

$real = @{ roam = $env:APPDATA; loc = $env:LOCALAPPDATA }
function Owners {
  $o = @()
  foreach ($d in (Join-Path $real.roam 'UISystem'), (Join-Path $real.loc 'Programs\UISystem')) { if (Test-Path $d) { Get-ChildItem $d -Recurse -File -Force | ForEach-Object { $o += "$($_.FullName) $($_.Length) $($_.LastWriteTimeUtc.Ticks)" } } }
  foreach ($k in 'Run', 'RunOnce') { $v = Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\$k" -ErrorAction SilentlyContinue; if ($v) { $v.PSObject.Properties | Where-Object Name -like 'UISystem*' | ForEach-Object { $o += "$k $($_.Name) $($_.Value)" } } }
  $u = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\UISystem' -ErrorAction SilentlyContinue; if ($u) { $o += "entry $($u.DisplayVersion) $($u.InstallLocation)" }
  foreach ($f in 'Programs', 'Desktop') { $l = Join-Path ([Environment]::GetFolderPath($f)) 'Dream UI.lnk'; if (Test-Path $l) { $o += "$l $((Get-Item $l).LastWriteTimeUtc.Ticks)" } }
  $o -join "`n"
}
$before = Owners
$T = Join-Path $root ".tmp\fresh-$PID"; $key = 'HKCU:\Software\DreamUiTest'
$p = $null; $t0 = [DateTime]::Now
try {
  foreach ($d in 'Roaming', 'Local', 'Desktop', 'Programs', 'pkg') { New-Item -ItemType Directory -Force (Join-Path $T $d) | Out-Null }
  foreach ($k in 'Run', 'RunOnce', 'Uninstall') { New-Item -Force "$key\$k" | Out-Null }
  # The package, as release.sh lays it out.
  foreach ($f in 'ui-system.exe', 'ui-system-watchdog.exe') { Copy-Item (Join-Path $Bin $f) (Join-Path $T 'pkg') }
  Copy-Item -Recurse themes (Join-Path $T 'pkg\themes'); Copy-Item scripts\uninstall.ps1, LICENSE, THIRD_PARTY_NOTICES.txt, README.md (Join-Path $T 'pkg')
  $zip = Join-Path $T 'pkg.zip'; Compress-Archive -Path (Join-Path $T 'pkg\*') -DestinationPath $zip -CompressionLevel Fastest
  foreach ($n in 'install', 'uninstall') {
    $s = Get-Content "scripts\$n.ps1" -Raw
    $s = $s.Replace('HKCU:\Software\Microsoft\Windows\CurrentVersion', $key).Replace("[Environment]::GetFolderPath('Programs')", "'$T\Programs'").Replace("[Environment]::GetFolderPath('Desktop')", "'$T\Desktop'")
    if ($s -match 'HKCU:\\Software\\Microsoft\\Windows\\' -or $s -match 'GetFolderPath\(') { throw "$n.ps1: a real place is left in the test copy" }
    [IO.File]::WriteAllText((Join-Path $T "$n.ps1"), $s, (New-Object Text.UTF8Encoding $true))
  }
  $env:APPDATA = Join-Path $T 'Roaming'; $env:LOCALAPPDATA = Join-Path $T 'Local'
  $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $T 'Local\app.uisystem.desktop'
  $env:UIS_ZIP = $zip; $env:UIS_NO_LAUNCH = '1'; $env:UIS_STARTUP = $null
  $dir = Join-Path $T 'Local\Programs\UISystem'; $exe = Join-Path $dir 'ui-system.exe'; $conf = Join-Path $T 'Roaming\UISystem\config.json'
  $log = { Get-ChildItem (Join-Path $T 'Local\UISystem\logs') -File -ErrorAction SilentlyContinue | Get-Content }
  if ($Setup) {
    $lin = '/mnt/' + $root.Substring(0, 1).ToLower() + $root.Substring(2).Replace('\', '/')
    $rel = $T.Substring($root.Length + 1).Replace('\', '/')
    $said = @(& wsl.exe --cd $lin -- scripts/dev/installer.sh "$rel/pkg" "$rel/DreamUI-test-setup.exe" $T 2>&1)
    if (-not (Test-Path "$T\DreamUI-test-setup.exe")) { throw "the installer was not packed: $($said -join ' ')" }
  }
  function Setup($n) {
    if ($n -eq 'install') { $i = Start-Process "$T\DreamUI-test-setup.exe" -ArgumentList '/S' -PassThru -Wait; Check 'the installer says it is done' ($i.ExitCode -eq 0) "exit $($i.ExitCode)"; return }
    # The uninstaller goes on from a copy of itself in the temporary folder.
    Start-Process (Join-Path $dir 'uninstall.exe') -ArgumentList '/S' -Wait
    $end = [DateTime]::Now.AddSeconds(30)
    while (([DateTime]::Now -lt $end) -and @(Get-Process Un* -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$env:TEMP*" }).Count) { Start-Sleep -Milliseconds 300 }
  }
  function Script($n) { if ($Setup) { return Setup $n }; & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $T "$n.ps1") 2>&1 | ForEach-Object { "    $_" } }
  function Start-Stop($sec) {
    $script:p = Start-Process $exe -PassThru; Start-Sleep -Seconds $sec
    $o = @{ alive = -not $script:p.HasExited; bar = [I]::Taskbar() }
    # The page's own processes and the watchdog go with it: only children of this one.
    $all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name); $ids = @($script:p.Id)
    do { $had = $ids.Count; $ids += @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { $_.ProcessId }) } while ($ids.Count -gt $had)
    $o.children = $ids.Count - 1
    Stop-Process -Id $script:p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 2500
    foreach ($i in $ids) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue }
    $script:p = $null; $o
  }

  'first install, nothing there'
  Script install
  Check 'program, two shortcuts, and the entry in Apps' ((Test-Path $exe) -and (Test-Path "$T\Desktop\Dream UI.lnk") -and (Test-Path "$T\Programs\Dream UI.lnk") -and (Test-Path "$key\Uninstall\UISystem"))
  $run = @((Get-ItemProperty "$key\Run").PSObject.Properties | Where-Object Name -notlike 'PS*' | ForEach-Object Name)
  Check 'nothing starts with Windows unasked' ($run.Count -eq 0) ($run -join ', ')
  Check 'no settings before the first start' (-not (Test-Path $conf))
  $r = Start-Stop 9
  Check 'it starts and stays' $r.alive
  Check 'the taskbar is there: nothing is changed before a choice' $r.bar
  $bad = @(& $log | Where-Object { $_ -match 'panic|page error|failed: |cannot ' })
  Check 'nothing went wrong in its log' ($bad.Count -eq 0) ($bad | Select-Object -First 3 | Out-String)
  $c = if (Test-Path $conf) { Get-Content $conf -Raw | ConvertFrom-Json } else { $null }
  Check 'the first-run screen is still to come' (-not $c -or $c.general.firstRunDone -ne $true)

  'update over older settings'
  $made = '{"version":3,"theme":"mac-classic","general":{"firstRunDone":true,"startWithWindows":false},"modules":{"notch":{"enabled":false}},"overrides":{"appearance":{"mode":"dark"},"dock":{"style":"aura"},"notch":{"style":"full","face":{"on":true,"kind":"orb"},"songLine":{"style":"edge"},"unknownThing":{"a":1}}}}'
  New-Item -ItemType Directory -Force (Split-Path $conf) | Out-Null
  [IO.File]::WriteAllText($conf, $made); [IO.File]::WriteAllText((Join-Path (Split-Path $conf) 'suspended'), '')
  Script install
  Check 'the installer leaves the settings byte for byte' ([IO.File]::ReadAllText($conf) -eq $made)
  $lines = @(& $log).Count
  $r = Start-Stop 7
  Check 'it starts with them, and Off stays Off' ($r.alive -and $r.bar)
  $bad = @(& $log | Select-Object -Skip $lines | Where-Object { $_ -match 'panic|page error|failed: ' })
  Check 'no page breaks on what is gone since (Orb eyes, an old song line, a dock not offered)' ($bad.Count -eq 0) ($bad | Select-Object -First 3 | Out-String)
  $c = Get-Content $conf -Raw | ConvertFrom-Json
  Check 'the choices are still in the file' ($c.overrides.dock.style -eq 'aura' -and $c.overrides.notch.style -eq 'full')

  if ($Setup) {
    'update while the app runs'
    $p = Start-Process $exe -PassThru; Start-Sleep -Seconds 7
    Script install
    Check 'it left by itself, and Windows is as it was' ($p.WaitForExit(3000) -and [I]::Taskbar()) ''
    Check 'by the way out, not by force' (@(& $log | Where-Object { $_ -match 'Windows asks the app to close' }).Count -gt 0)
    Check 'the settings are still there' ((Get-Content $conf -Raw | ConvertFrom-Json).overrides.dock.style -eq 'aura')
    Start-Sleep -Milliseconds 1500; Check 'its watchdog is gone too' (-not @(Get-Process ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir*" }).Count)
    $p = $null
    'a file of somebody else in the folder'
    'mine' | Set-Content (Join-Path $dir 'mine.txt')
  }

  'uninstall'
  Script uninstall
  if ($Setup) {
    Check 'the file of somebody else is still there, and nothing else' ((@(Get-ChildItem $dir -Recurse -File -Force | ForEach-Object Name) -join ' ') -eq 'mine.txt')
    Remove-Item -LiteralPath (Join-Path $dir 'mine.txt'); Remove-Item -LiteralPath $dir -ErrorAction SilentlyContinue
  }
  $left = @(Get-ChildItem (Join-Path $T 'Roaming'), (Join-Path $T 'Local'), (Join-Path $T 'Desktop'), (Join-Path $T 'Programs') -Recurse -Force -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notlike '*\Local\Microsoft\Windows\Caches\*' })   # Windows' own icon cache, made for the redirected folder
  $mb = [Math]::Round((($left | Measure-Object Length -Sum).Sum) / 1MB, 1)
  Check 'no file is left' ($left.Count -eq 0) ("$($left.Count) files, $mb MB: " + (($left | Select-Object -First 12 | ForEach-Object { $_.FullName.Substring($T.Length + 1) }) -join '; '))
  $dirs = @('Roaming\UISystem', 'Local\UISystem', 'Local\Programs\UISystem', 'Local\app.uisystem.desktop' | Where-Object { Test-Path (Join-Path $T $_) })
  Check 'no folder of ours is left' ($dirs.Count -eq 0) ($dirs -join ', ')
  $rest = @(foreach ($k in 'Run', 'RunOnce') { (Get-ItemProperty "$key\$k").PSObject.Properties | Where-Object Name -notlike 'PS*' | ForEach-Object Name }) + @(Get-ChildItem "$key\Uninstall" | ForEach-Object PSChildName)
  Check 'no registry value is left' ($rest.Count -eq 0) ($rest -join ', ')
} finally {
  if ($p) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  $env:APPDATA = $real.roam; $env:LOCALAPPDATA = $real.loc
  foreach ($n in 'WEBVIEW2_USER_DATA_FOLDER', 'UIS_ZIP', 'UIS_NO_LAUNCH') { Remove-Item "env:$n" -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 800
  Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $key -Recurse -Force -ErrorAction SilentlyContinue
}
Check "the owner's own settings, program, shortcuts and start-up entries are as before" ((Owners) -eq $before)
Check 'our test folder and test key are gone' (-not (Test-Path $T) -and -not (Test-Path $key))
"burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
if ($fails) { "fresh-install: $fails FAIL"; exit 1 } else { 'fresh-install: PASS' }
