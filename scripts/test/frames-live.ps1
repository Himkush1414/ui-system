<#
  frames-live.ps1: how smoothly the real app moves, over our own stage (debug
  builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\frames-live.ps1 [-Bin target\debug] [-WaitSeconds 200]

  Every page times its frames (`--dev-frames`) while the notch opens and closes
  (Attached and Mac Notch), the dock and the top bar hide and show, a popup
  opens, and the window overview opens and closes. One line for each: the page
  that moves, its frames, the usual, 95th and longest time between two, and how
  many came late (over 1.5 refreshes). The Dock keeps the taskbar and the app
  runs with --dev-dry-apply. No mouse or keyboard input, no pictures taken.
  config.json and the Off marker are written back byte for byte. Under 2 minutes.

  -Notch full (or another type): only that one, opened and closed four times.

  -Dock aura (or another style): only that dock. It hides and shows, then rests
  for 12 s while its processor, graphics and memory use is read.
#>
param([string]$Bin = "target\debug", [int]$WaitSeconds = 200, [string]$Dock = '', [string]$Notch = '')
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"; $marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class F {
  [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
}
'@
$end = [DateTime]::Now.AddSeconds($WaitSeconds)
while ([F]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([F]::Idle() -lt 20000) { "SKIP (the PC is in use)"; exit 2 }
# Asked again: the owner may have started the app during the wait.
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
function Tell { Start-Process $app -ArgumentList $args -Wait }
function Patch($json) { Start-Process $app -ArgumentList '--dev-config-patch', ('"' + ($json -replace '"', '\"') + '"') -Wait }
$all = New-Object System.Collections.ArrayList
# Time the frames, start the movement, and read what its page wrote.
function Time($name, $view, [scriptblock]$do) {
  $from = (Get-Item $log).Length
  Tell '--dev-frames' '2000'; & $do; Start-Sleep -Milliseconds 2500
  $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
  # On more than one screen every screen has its page: the one that did worst.
  $lines = @(($txt -split "`n") | Where-Object { $_ -match "frames $view\d*: n=" })
  if (-not $lines.Count) { "  FAIL ${name}: no frames from $view"; $script:fails++; return }
  $worst = $lines | Sort-Object { [int]($_ -replace '^.*over1\.5x=(\d+).*$', '$1') } | Select-Object -Last 1
  "  {0,-24} {1}" -f $name, ($worst -replace '^.*frames ', '').Trim()
  [void]$all.Add([int]($worst -replace '^.*over1\.5x=(\d+).*$', '$1'))
}
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker); $t0 = [DateTime]::Now; $fails = 0
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$off = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $off[$m] = @{ enabled = $false } }
foreach ($m in 'notch', 'topBar', 'clock', 'controlCentre', 'windowOverview') { $off[$m] = @{ enabled = $true } }
$off.dock = @{ enabled = $true; replaceTaskbar = $false }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; pinned = @(@{ key = 'notepad'; name = 'Notepad'; target = 'notepad.exe'; icon = 'C:\Windows\notepad.exe' }); general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = @{ idle = 'always'; messages = @{ song = $false; battery = $false }; hello = $false } } }
# Numbers of a page that broke are worth nothing: the log tells.
function Broken { @(Select-String -Path $log -Pattern ' failed: ', 'left alone' -SimpleMatch -ErrorAction SilentlyContinue).Count }
$broken0 = Broken; $broke = 0
$p = $null; $stage = $null; $stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
try {
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '110', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8)); Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 5
  Tell '--dev-confirm' 'keep'; Start-Sleep -Milliseconds 700
  Tell '--dev-uncover' 'on'; Start-Sleep -Milliseconds 1500
  if ($Notch) {
    # One type of notch only, several times: is a late frame chance, or always there?
    Patch ('{"overrides":{"notch":{"style":"' + $Notch + '"}}}'); Tell '--dev-notch' 'closed'; Start-Sleep -Milliseconds 1200
    foreach ($n in 1..4) {
      Time "notch $Notch opens $n" 'notch' { Tell '--dev-notch' 'open:timers' }
      Time "notch $Notch closes $n" 'notch' { Tell '--dev-notch' 'closed' }
    }
    return
  }
  if ($Dock) {
    # No notch: what is measured is the dock.
    Patch ('{"modules":{"notch":{"enabled":false},"topBar":{"enabled":false}},"overrides":{"dock":{"style":"' + $Dock + '"}}}'); Start-Sleep -Milliseconds 2500
    foreach ($n in 1, 2) {
      Time "$Dock hides" 'dock' { Patch '{"overrides":{"dock":{"away":{"on":true}}}}' }
      Time "$Dock shows" 'dock' { Patch '{"overrides":{"dock":{"away":{"on":false}}}}' }
    }
    # The Aura dock's orb drifts for 9 s after something moved: at rest is after that.
    Start-Sleep -Seconds $(if ($Dock -eq 'aura') { 12 } else { 2 })
    $all_ = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId); $ids = @($p.Id)
    do { $had = $ids.Count; $ids += @($all_ | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object { $_.ProcessId }) } while ($ids.Count -gt $had)
    $job = Start-Job { param($ids) $s = Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval 2 -MaxSamples 4 -ErrorAction SilentlyContinue
      $s | ForEach-Object { ($_.CounterSamples | Where-Object { $i = $_.InstanceName; @($ids | Where-Object { $i -like "pid_${_}_*" }).Count } | Measure-Object CookedValue -Sum).Sum } } -ArgumentList (,$ids)
    '  at rest: ' + (& (Join-Path (Split-Path -Parent $here) 'perf\measure.ps1') -AppPid $p.Id -Seconds 12 -Label "$Dock dock")
    $g = @($job | Wait-Job -Timeout 20 | Receive-Job); Remove-Job $job -Force
    '  graphics at rest, percent of one engine: ' + (($g | ForEach-Object { '{0:n2}' -f [double]$_ }) -join ' ')
    return
  }
  Time 'at rest' 'notch' { }
  foreach ($s in 'attached', 'mac', 'full') {
    Patch ('{"overrides":{"notch":{"style":"' + $s + '"}}}'); Tell '--dev-notch' 'closed'; Start-Sleep -Milliseconds 1200
    Time "notch $s opens" 'notch' { Tell '--dev-notch' 'open:timers' }
    Time "notch $s closes" 'notch' { Tell '--dev-notch' 'closed' }
    if ($s -eq 'full') {
      Tell '--dev-notch' 'open:music'; Start-Sleep -Milliseconds 900
      Time 'the Music page in use' 'notch' { }
      Time 'from Music to the shelf' 'notch' { Tell '--dev-notch' 'open:shelf' }
      Tell '--dev-notch' 'closed'; Start-Sleep -Milliseconds 700
    }
  }
  Tell '--dev-notch' 'off'
  foreach ($w in @('dock', 'dock'), @('topbar', 'topbar')) {
    Time "$($w[0]) hides" $w[1] { Patch ('{"overrides":{"' + $w[0] + '":{"away":{"on":true}}}}') }
    Time "$($w[0]) shows" $w[1] { Patch ('{"overrides":{"' + $w[0] + '":{"away":{"on":false}}}}') }
  }
  Time 'popup opens' 'popup' { Start-Process $app -ArgumentList '--dev-popup', '{\"opener\":\"topbar\",\"kind\":\"control-center\",\"anchor\":[1500,0,60,28],\"data\":{}}' -Wait }
  # Its page is made when it opens for the first time.
  Tell '--dev-overview'; Start-Sleep -Milliseconds 1500; Tell '--dev-overview' 'close'; Start-Sleep -Milliseconds 900
  Time 'overview opens' 'overview' { Tell '--dev-overview' }
  Time 'overview closes' 'overview' { Tell '--dev-overview' 'close' }
} finally {
  $broke = (Broken) - $broken0; if ($broke) { "  FAIL a page broke $broke times: the numbers above are worth nothing" }
  New-Item -ItemType File -Force -Path $stop | Out-Null
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  if ($stage) { [void]$stage.WaitForExit(4000) }
  Remove-Item -LiteralPath $stop -ErrorAction SilentlyContinue
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
  if ($broke) { exit 1 }
}
if ($fails) { "frames-live: $fails FAIL"; exit 1 } else { "frames-live: $(($all | Measure-Object -Sum).Sum) late frames in $($all.Count) movements" }
