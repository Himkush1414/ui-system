<#
  layout.ps1: no Settings page may ever need sideways scrolling.

    powershell -ExecutionPolicy Bypass -File scripts\test\layout.ps1 [-Bin target\debug]

  Debug builds only. UI System must be Off (the `suspended` marker): only the
  Settings window opens, nothing is applied and the taskbar is never touched.
  For each case the app sizes the Settings window and zooms its page
  (`--dev-layout <w> <h> <zoom> <textScale>`): a window of w x h at zoom z lays
  the page out exactly as a (w/z) x (h/z) window does at z x 100 % display
  scaling, so 150 % and 200 % are checked without changing the Windows display
  setting (that would resize the user's own windows). The page visits every
  Settings page and logs anything that sticks out sideways. Burst: ~40 s.
  Afterwards only our own processes are stopped (by id).
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log"
if (-not (Test-Path $marker)) { throw "UI System is On; turn it Off first (this test opens Settings only)" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI System is already running; stop it first" }

# CSS size = window / zoom. The minimum is 560 x 440 (lib.rs SETTINGS_MIN).
$cases = @(
  @(560, 440, 1.0, 1.0),   # minimum, 100 %
  @(840, 660, 1.5, 1.0),   # minimum, 150 %
  @(1120, 880, 2.0, 1.0),  # minimum, 200 %
  @(560, 440, 1.0, 1.3),   # minimum, largest text
  @(1120, 880, 2.0, 1.3),  # minimum, 200 %, largest text
  @(700, 520, 1.0, 1.0),   # just above the rail breakpoint
  @(796, 796, 1.0, 1.0),   # default size
  @(1600, 1000, 1.0, 1.0)  # large
)
$start = if (Test-Path $log) { (Get-Item $log).Length } else { 0 }
$p = Start-Process $app -PassThru
$fails = 0
try {
  Start-Sleep -Seconds 3
  foreach ($c in $cases) {
    Start-Process $app -ArgumentList '--dev-layout', $c[0], $c[1], $c[2], $c[3] -Wait
    $label = "$($c[0])x$($c[1]) zoom $($c[2]) text $($c[3])"
    $t = [DateTime]::Now.AddSeconds(15); $done = $null
    while ([DateTime]::Now -lt $t -and -not $done) {
      Start-Sleep -Milliseconds 400
      $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($start, 'Begin')
      $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
      $done = ($txt -split "`n") | Where-Object { $_ -like "*layout $label*" -and $_ -match ': (all pages fit|\d+ page\(s\) overflow)' }
    }
    $lines = ($txt -split "`n") | Where-Object { $_ -like "*layout $label page*" }
    $lines | Where-Object { $_ -like '*OVERFLOW*' } | ForEach-Object { "    " + ($_ -replace '^.*?settings: ', '') }
    if ($done -and $done -like '*all pages fit*') { "  PASS $label ($(@($lines).Count) pages)" } else { "  FAIL $label"; $fails++ }
  }
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 800
  # Our own watchdog for that app only.
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
if ($fails) { "layout: $fails case(s) FAIL"; exit 1 } else { "layout: all cases PASS" }
