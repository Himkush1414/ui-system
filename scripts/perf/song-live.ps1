<#
  song-live.ps1: what the closed notch costs while a song plays, in the real app
  (debug builds only), with a made-up song (song-page.mjs) over our own stage.

    powershell -ExecutionPolicy Bypass -File scripts\perf\song-live.ps1 [-Bin target\debug] [-WaitSeconds 300]

  Only the notch is on, and the app runs with --dev-dry-apply. Measured: at rest,
  with the aurora and the eyes, with the aurora alone, and a song with neither.
  Only our own processes are counted (measure.ps1). The cursor is parked on the
  stage and put back. config.json and the Off marker are written back byte for
  byte. Under 2 minutes, and only when the PC has rested for 20 s. While music
  really plays, "at rest" is not at rest: the aurora and the eyes follow it.
#>
param([string]$Bin = "target\debug", [int]$WaitSeconds = 300, [int]$Port = 9333)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"; $marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class S {
  [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  [StructLayout(LayoutKind.Sequential)] struct P { public int x, y; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  public static int[] Cursor() { P p; GetCursorPos(out p); return new[] { p.x, p.y }; }
}
'@
$end = [DateTime]::Now.AddSeconds($WaitSeconds)
while ([S]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([S]::Idle() -lt 20000) { "SKIP (the PC is in use)"; exit 2 }
# Asked again: the owner may have started the app during the wait.
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
function Tell { Start-Process $app -ArgumentList $args -Wait }
function Patch($json) { Tell '--dev-config-patch' ('"' + ($json -replace '"', '\"') + '"'); Start-Sleep -Milliseconds 1500 }
function Sample($name) {
  $o = & (Join-Path $here 'measure.ps1') -AppPid $p.Id -Seconds 8 -Label $name | ConvertFrom-Json
  "  {0,-20} {1,6} % of one core, {2} % of the PC, {3} MB  {4}" -f $name, $o.cpuAvgOneCorePct, $o.cpuAvgPct, $o.memoryMB, ($o.oneCorePctByKind | ConvertTo-Json -Compress)
}
function Song { & node (Join-Path $here 'song-page.mjs') $Port }
& (Join-Path $PSScriptRoot '..\test\keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker); $t0 = [DateTime]::Now; $cursor = [S]::Cursor()
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$mods = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $mods[$m] = @{ enabled = $false } }
$mods.notch = @{ enabled = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $mods; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = @{ hello = $false; idle = 'always'; style = 'attached'; face = @{ on = $true }; messages = @{ song = $false; battery = $false } } } }
$p = $null; $stage = $null; $stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
try {
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here '..\test\stage.ps1') + '"'), '-Seconds', '118', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  [void][S]::SetCursorPos(960, 700)
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8)); Remove-Item $marker
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port"
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Tell '--dev-confirm' 'keep'; Tell '--dev-uncover' 'on'; Tell '--dev-notch' 'closed'; Start-Sleep -Seconds 5
  Sample 'at rest, eyes'
  Song; Sample 'song, aurora, eyes'
  Patch '{"overrides":{"notch":{"face":{"on":false}}}}'; Song; Sample 'song, aurora'
  Patch '{"overrides":{"notch":{"songLine":{"on":false}}}}'; Song; Sample 'song, neither'
} finally {
  [void][S]::SetCursorPos($cursor[0], $cursor[1])
  New-Item -ItemType File -Force -Path $stop | Out-Null
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  if ($stage) { [void]$stage.WaitForExit(4000) }
  Remove-Item -LiteralPath $stop -ErrorAction SilentlyContinue
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
