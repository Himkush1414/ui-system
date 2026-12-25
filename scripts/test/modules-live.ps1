<#
  modules-live.ps1: switch modules in the running app and check that exactly
  what each combination needs exists, and nothing else (debug builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\modules-live.ps1 [-Bin target\debug]

  The app runs with --dev-dry-apply: every safety step runs, but the taskbar
  is never touched ("applied" is only recorded). UI System must be Off before;
  config.json and the Off marker are written back byte for byte at the end.
  Each step patches `modules` (as Settings does), then reads one JSON line
  (--dev-modules-state): shell windows, hot corners, grab hook, watched edges,
  applied. The dock and top bar may show on screen briefly. Burst: < 2 min.
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
if (-not (Test-Path $marker)) { throw "UI System is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI System is already running" }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$fails = 0; $t0 = [DateTime]::Now
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Arg($json) { '"' + ($json -replace '"', '\"') + '"' }
function Patch($json) { Start-Process $app -ArgumentList '--dev-config-patch', (Arg $json) -Wait }
function State {
  $from = (Get-Item $log).Length
  Start-Process $app -ArgumentList '--dev-modules-state' -Wait
  $end = [DateTime]::Now.AddSeconds(5)
  while ([DateTime]::Now -lt $end) {
    $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
    $line = ($txt -split "`n") | Where-Object { $_ -like '*dev modules state *' } | Select-Object -Last 1
    if ($line) { return ($line -replace '^.*dev modules state ', '') | ConvertFrom-Json }
    Start-Sleep -Milliseconds 200
  }
  throw "no state line"
}
function M([string[]]$on, [bool]$replace) {
  $all = 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','notch'
  $parts = $all | ForEach-Object { if ($_ -eq 'dock') { '"dock":{"enabled":' + ($on -contains 'dock').ToString().ToLower() + ',"replaceTaskbar":' + $replace.ToString().ToLower() + '}' } else { '"' + $_ + '":{"enabled":' + ($on -contains $_).ToString().ToLower() + '}' } }
  '{"modules":{' + ($parts -join ',') + '}}'
}

$steps = @(
  @{ name = 'Full Mac'; on = @('dock','browserProfiles','topBar','clock','controlCentre','rightPanel','hotCorners','grabDesktops','windowOverview','desktopStrip','screensaver'); replace = $true; win = 'dock-0,topbar-0'; corners = $true; grab = $true; right = $true; applied = $true },
  @{ name = 'Dock off, rest on'; on = @('topBar','clock','controlCentre','rightPanel','hotCorners','grabDesktops','windowOverview','desktopStrip','screensaver'); replace = $true; win = 'topbar-0'; corners = $true; grab = $true; right = $true; applied = $false },
  @{ name = 'Mac dock only'; on = @('dock','browserProfiles'); replace = $true; win = 'dock-0'; corners = $false; grab = $false; right = $false; applied = $true },
  @{ name = 'Dock kept beside the taskbar'; on = @('dock'); replace = $false; win = 'dock-0'; corners = $false; grab = $false; right = $false; applied = $false },
  @{ name = 'Mac top bar only'; on = @('topBar','clock','controlCentre','desktopStrip'); replace = $false; win = 'topbar-0'; corners = $false; grab = $false; right = $false; applied = $false },
  @{ name = 'Windows plus extras (no top bar)'; on = @('hotCorners','windowOverview','screensaver','rightPanel','grabDesktops'); replace = $false; win = 'topbar-0'; corners = $true; grab = $true; right = $true; applied = $false },
  @{ name = 'Hot corners only'; on = @('hotCorners'); replace = $false; win = 'topbar-0'; corners = $true; grab = $false; right = $false; applied = $false },
  @{ name = 'Notch only'; on = @('notch'); replace = $false; win = 'notch-0'; corners = $false; grab = $false; right = $false; applied = $false },
  @{ name = 'Notch with the top bar and strip'; on = @('notch','topBar','clock','controlCentre','desktopStrip','hotCorners'); replace = $false; win = 'notch-0,topbar-0'; corners = $true; grab = $false; right = $false; applied = $false },
  @{ name = 'Nothing'; on = @(); replace = $true; win = ''; corners = $false; grab = $false; right = $false; applied = $false },
  @{ name = 'Full Mac again'; on = @('dock','browserProfiles','topBar','clock','controlCentre','rightPanel','hotCorners','grabDesktops','windowOverview','desktopStrip','screensaver'); replace = $true; win = 'dock-0,topbar-0'; corners = $true; grab = $true; right = $true; applied = $true }
)

$p = $null
try {
  Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  foreach ($s in $steps) {
    "$($s.name)  ($([int]([DateTime]::Now - $t0).TotalSeconds) s)"
    Patch (M $s.on $s.replace)
    Start-Sleep -Milliseconds 1200
    # A step that newly replaces the taskbar asks "Keep these changes?".
    Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
    Start-Sleep -Milliseconds 1300
    $st = State
    $wins = (@($st.windows) | Where-Object { $_ -like 'dock-*' -or $_ -like 'topbar-*' -or $_ -like 'notch-*' } | Sort-Object) -join ','
    Check "windows: $($s.win)" ($wins -eq $s.win) "got '$wins'"
    Check "hot corners $($s.corners)" ($st.corners -eq $s.corners) "got $($st.corners)"
    Check "grab hook $($s.grab)" ($st.grab -eq $s.grab) "got $($st.grab)"
    $right = [bool](@($st.edges) | Where-Object { $_ -like '*:right' })
    Check "right edge $($s.right)" ($right -eq $s.right) "got $right ($(@($st.edges) -join ' '))"
    Check "taskbar change (dry) $($s.applied)" ($st.applied -eq $s.applied) "got $($st.applied)"
    $live = & $wd --status | Out-String | ConvertFrom-Json
    Check "taskbar really untouched" ($live.taskbar_visible) "visible=$($live.taskbar_visible)"
  }
  # The Dock starts replacing the taskbar while UI is on: Revert (or no
  # answer) puts the modules back; Keep keeps them.
  "Confirm: revert  ($([int]([DateTime]::Now - $t0).TotalSeconds) s)"
  Patch (M @('dock') $false); Start-Sleep -Milliseconds 1500
  Patch '{"modules":{"dock":{"replaceTaskbar":true}}}'; Start-Sleep -Milliseconds 1500
  Check "asked, applied meanwhile (dry)" ((State).applied) ""
  Start-Process $app -ArgumentList '--dev-confirm', 'revert' -Wait; Start-Sleep -Milliseconds 2000
  $c = [IO.File]::ReadAllText($cfg) | ConvertFrom-Json
  Check "reverted: option back off" (-not $c.modules.dock.replaceTaskbar) "replaceTaskbar=$($c.modules.dock.replaceTaskbar)"
  Check "reverted: taskbar change undone" (-not (State).applied) ""
  "Confirm: keep"
  Patch '{"modules":{"dock":{"replaceTaskbar":true}}}'; Start-Sleep -Milliseconds 1500
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait; Start-Sleep -Milliseconds 1500
  $c = [IO.File]::ReadAllText($cfg) | ConvertFrom-Json
  Check "kept: option on" ([bool]$c.modules.dock.replaceTaskbar) ""
  Check "kept: taskbar change (dry) on" ((State).applied) ""
  $live = & $wd --status | Out-String | ConvertFrom-Json
  Check "taskbar really untouched" ($live.taskbar_visible) ""
} finally {
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2   # the watchdog restores (dry: only the record) and exits
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "modules-live: $fails FAIL"; exit 1 } else { "modules-live: all PASS" }
