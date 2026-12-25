<#
  crash-recovery.ps1: UI ends unexpectedly -> the crash is logged, Windows is
  restored, UI is started again once; a second crash within 10 minutes leaves
  UI Off (marker "crashed") and nothing is started.

    powershell -ExecutionPolicy Bypass -File scripts\test\crash-recovery.ps1 [-Bin target\debug]

  Debug builds only, dry run: the app runs with --dev-dry-apply and the
  restarted app gets it too, so the taskbar is never touched. About 1 minute.
  Settings of its own: the Dock in the taskbar's place, brought back without a
  question at sign-in, but asked about after a crash. Stops only UI's own
  processes (by pid); puts back the settings, the suspended marker and
  crashes.json exactly as they were.
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $crashes = Join-Path $dir "crashes.json"
$logs = Join-Path $env:LOCALAPPDATA "UISystem\logs"
$fails = 0; $t0 = [DateTime]::Now
function Check($name, $ok) { if ($ok) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
function WaitFor($sec, [scriptblock]$cond) { $t = [DateTime]::Now.AddSeconds($sec); while ([DateTime]::Now -lt $t) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 250 }; $false }
function Status { & $wd --status | Out-String | ConvertFrom-Json }
# The test build only: a Dream UI the person opened meanwhile is never stopped.
function Ours { @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $app -or $_.Path -eq $wd }) }
function Alive($id) { $null -ne (Get-Process -Id $id -ErrorAction SilentlyContinue) }
$from = @{}; foreach ($n in 'app', 'watchdog') { $f = Join-Path $logs "$n.log"; $from[$n] = if (Test-Path $f) { (Get-Item $f).Length } else { 0 } }
# Only the lines this test added.
function Log($n) {
  $f = Join-Path $logs "$n.log"; if (-not (Test-Path $f)) { return @() }
  $fs = [IO.File]::Open($f, 'Open', 'Read', 'ReadWrite')
  try { [void]$fs.Seek([Math]::Min($from[$n], $fs.Length), 'Begin'); (New-Object IO.StreamReader($fs)).ReadToEnd() -split "`n" } finally { $fs.Close() }
}
function Has($n, $text) { (Log $n | Where-Object { $_ -like "*$text*" }).Count -ge 1 }
function Answer($what) { Start-Process $app -ArgumentList "--dev-confirm", $what -Wait }

if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
if ((Status).applied) { throw "changes are applied before the test" }
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }
$crashesWas = if (Test-Path $crashes) { [IO.File]::ReadAllBytes($crashes) } else { $null }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfg = Join-Path $dir "config.json"; $cfgWas = [IO.File]::ReadAllBytes($cfg)
$mods = @{}; foreach ($m in 'topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','notch') { $mods[$m] = @{ enabled = $false } }
$mods.dock = @{ enabled = $true; replaceTaskbar = $true }
$own = @{ version = ([Text.Encoding]::UTF8.GetString($cfgWas) | ConvertFrom-Json).version; theme = 'mac-classic'; modules = $mods; general = @{ firstRunDone = $true; startWithWindows = $false; bringAllBack = $true } }
$started = New-Object System.Collections.ArrayList
try {
  [IO.File]::WriteAllText($cfg, ($own | ConvertTo-Json -Depth 6))
  $env:UIS_TEST_CRASH_RESTART = '1'
  Remove-Item $marker -ErrorAction SilentlyContinue
  Remove-Item $crashes -ErrorAction SilentlyContinue
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  [void]$started.Add($p.Id)
  Check "on (dry apply)" (WaitFor 20 { $s = Status; $s.applied -and $s.app_pid -eq $p.Id })
  Start-Sleep 3

  # First crash: restored, logged, started again (dry).
  Start-Process $app -ArgumentList '--dev-crash' -Wait
  Check "app ended" (WaitFor 10 { -not (Alive $p.Id) })
  Check "crash written to the log" (WaitFor 5 { Has 'app' 'crash: panicked at' })
  Check "watchdog saw an unexpected end" (WaitFor 5 { Has 'watchdog' 'app ended unexpectedly (code 0x65)' })
  Check "started again" (WaitFor 10 { Has 'watchdog' 'restarted UI after a crash' })
  $line = Log 'watchdog' | Where-Object { $_ -like '*restarted UI after a crash (pid*' } | Select-Object -Last 1
  $p2 = if ($line -match 'pid (\d+)') { [int]$Matches[1] } else { 0 }
  if ($p2) { [void]$started.Add($p2) }
  $cl = (Get-CimInstance Win32_Process -Filter "ProcessId=$p2" -ErrorAction SilentlyContinue).CommandLine
  Check "the new app is dry too (--dev-dry-apply)" ($cl -like '*--dev-dry-apply*' -and $cl -like '*--after-crash*')
  Check "the new app says it restarted" (WaitFor 10 { Has 'app' 'started again after a crash' })
  Check "after a crash the taskbar's place waits for a yes" ((WaitFor 10 { Has 'app' 'confirm: asking for the rest' }) -and -not (Status).applied)
  Start-Sleep 1; Answer keep
  Check "the new app is on (dry) under a new watchdog" (WaitFor 20 { $s = Status; $s.applied -and $s.app_pid -eq $p2 })
  Check "one crash recorded" ((Get-Content $crashes -Raw | ConvertFrom-Json).Count -eq 1)
  Start-Sleep 2; Answer keep; Start-Sleep 1

  # Second crash within 10 minutes: restored, left Off, nothing started.
  Start-Process $app -ArgumentList '--dev-crash' -Wait
  Check "second app ended" (WaitFor 10 { -not (Alive $p2) })
  Check "left Off (marker 'crashed')" (WaitFor 8 { (Test-Path $marker) -and ((Get-Content $marker -Raw).Trim() -eq 'crashed') })
  Check "log: stays Off" (Has 'watchdog' 'second unexpected end within 10 minutes')
  Start-Sleep 3
  Check "nothing started again" ((Ours).Count -eq 0)
  Check "restored (not applied)" (-not (Status).applied)
  Check "log lines hold no user name" (-not ((Log 'app') + (Log 'watchdog') | Where-Object { $_ -like "*$env:USERNAME*" }))
} finally {
  Remove-Item Env:\UIS_TEST_CRASH_RESTART -ErrorAction SilentlyContinue
  foreach ($id in $started) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $c = $_.CommandLine; ($started | Where-Object { $c -like "*--parent $_*" }) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 800
  if ((Status).applied) { & $wd --restore | Out-Null }
  [IO.File]::WriteAllBytes($cfg, $cfgWas)
  if ($null -ne $markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -ErrorAction SilentlyContinue }
  if ($null -ne $crashesWas) { [IO.File]::WriteAllBytes($crashes, $crashesWas) } else { Remove-Item $crashes -ErrorAction SilentlyContinue }
  "marker and crashes.json put back; ours running: $((Ours).Count); burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "crash-recovery: $fails FAILED" } else { "crash-recovery: all PASS" }
