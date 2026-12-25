<#
  starts-live.ps1: restarts of the PC, played by starting and ending the app
  (docs/SAFETY.md, "Starting"). Nothing is really shut down or signed out.

    powershell -ExecutionPolicy Bypass -File scripts\test\starts-live.ps1 [-Bin target\debug]

  Debug builds only, dry run: the taskbar is never touched. Settings of its own
  (notch, Dock in the taskbar's place, Top Bar), a count of starts of its own
  (starts.test.json), no pictures, no clicks. Under 2 minutes. Stops only our
  own processes; the settings and the switch are put back byte for byte.
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"; $ledger = Join-Path $dir "starts.test.json"
$appLog = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
$fails = 0; $t0 = [DateTime]::Now; $script:from = 0
function Check($name, $ok) { if ($ok) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
function WaitFor($sec, [scriptblock]$cond) { $t = [DateTime]::Now.AddSeconds($sec); while ([DateTime]::Now -lt $t) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 200 }; $false }
function Status { & $wd --status | Out-String | ConvertFrom-Json }
# The test build only: a Dream UI the person opened meanwhile is never stopped.
function Ours { @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $app -or $_.Path -eq $wd }) }
function Mark { $script:from = if (Test-Path $appLog) { (Get-Item $appLog).Length } else { 0 } }
function Log {
  if (-not (Test-Path $appLog)) { return @() }
  $fs = [IO.File]::Open($appLog, 'Open', 'Read', 'ReadWrite')
  try { [void]$fs.Seek([Math]::Min($script:from, $fs.Length), 'Begin'); (New-Object IO.StreamReader($fs)).ReadToEnd() -split "`n" } finally { $fs.Close() }
}
function Has($text) { @(Log | Where-Object { $_ -like "*$text*" }).Count -ge 1 }
function Tell { Start-Process $app -ArgumentList $args -Wait }
function SignIn { Mark; $script:p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru }
# What exists now, as the app itself says.
function State {
  Tell '--dev-modules-state'
  [void](WaitFor 5 { Has 'dev modules state' })
  $l = Log | Where-Object { $_ -like '*dev modules state*' } | Select-Object -Last 1
  ($l -replace '^.*dev modules state ', '') | ConvertFrom-Json
}
function Quit { Ours | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }; [void](WaitFor 5 { -not (Ours).Count }) }

if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "Dream UI is running: turn it off first" }
if ((Status).applied) { throw "changes are applied before the test" }
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgWas = [IO.File]::ReadAllBytes($cfg)
$mods = @{}; foreach ($m in 'clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $mods[$m] = @{ enabled = $false } }
$mods.dock = @{ enabled = $true; replaceTaskbar = $true }; $mods.topBar = @{ enabled = $true }; $mods.notch = @{ enabled = $true }
$own = @{ version = ([Text.Encoding]::UTF8.GetString($cfgWas) | ConvertFrom-Json).version; theme = 'mac-classic'; modules = $mods; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ notch = @{ hello = $false } } }
try {
  $env:UIS_TEST_STARTS = '1'
  [IO.File]::WriteAllText($cfg, ($own | ConvertTo-Json -Depth 6))
  Remove-Item $marker, $ledger -ErrorAction SilentlyContinue

  "first sign-in"
  SignIn
  Check "it asks about the rest only" (WaitFor 20 { Has 'confirm: asking for the rest' })
  Start-Sleep 2
  $s = State; $w = @($s.windows) -join ' '
  Check "the notch and the dock are back by themselves ($w)" ($w -like '*notch-*' -and $w -like '*dock-*')
  Check "no top bar, and the taskbar is left alone" ($w -notlike '*topbar-*' -and -not $s.applied -and -not (Status).applied)
  Check "On, and no answer keeps the rest away" ((WaitFor 18 { Has 'the rest, shown=true' }) -and (Has '-> Revert') -and -not (Test-Path $marker))
  $s = State; $w = @($s.windows) -join ' '
  Check "still on after that ($w)" ($w -like '*notch-*' -and $w -notlike '*topbar-*' -and -not $s.applied)
  # Windows shuts down as it should.
  Tell '--dev-end-session'; Start-Sleep 1; Quit
  Check "that start ended well" ((Get-Content $ledger -Raw | ConvertFrom-Json).open -eq $false)

  "second sign-in, and a yes"
  SignIn
  Check "asked again" (WaitFor 20 { Has 'confirm: asking for the rest' })
  Start-Sleep 2; Tell '--dev-confirm' 'keep'
  Check "the taskbar's place is taken (dry)" (WaitFor 12 { (Status).applied })
  $w = @((State).windows) -join ' '
  Check "and the top bar is back ($w)" ($w -like '*topbar-*')
  Quit; if ((Status).applied) { & $wd --restore | Out-Null }

  "two starts that end badly"
  SignIn; Check "one is forgiven" (WaitFor 20 { Has 'start: what was on is on again' }); Start-Sleep 2; Quit
  SignIn
  Check "the next is Off, and says so" ((WaitFor 20 { Has 'this one is Off' }) -and (WaitFor 5 { (Test-Path $marker) -and (Get-Content $marker -Raw) -eq 'starts' }))
  Start-Sleep 3
  $s = State
  Check "nothing of ours is there but Settings" (-not @($s.windows).Count -and -not $s.applied -and -not $s.launcher)
  Quit
  SignIn
  Check "after that it does not start at all" ($p.WaitForExit(15000) -and -not (Ours).Count)
} finally {
  Remove-Item Env:\UIS_TEST_STARTS -ErrorAction SilentlyContinue
  Quit
  if ((Status).applied) { "  cleanup: restoring"; & $wd --restore | Out-Null }
  [IO.File]::WriteAllBytes($cfg, $cfgWas)
  if ($markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -ErrorAction SilentlyContinue }
  Remove-Item $ledger -ErrorAction SilentlyContinue
  "  settings and switch put back; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "starts-live: $fails FAILED" } else { "starts-live: all PASS" }
exit $fails
