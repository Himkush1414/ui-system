<#
  Window permissions (capabilities) in use: start UI dry (--dev-dry-apply, UI
  stays Off, nothing is locked), open Settings, open and close the screen saver
  twice (a full-screen clock for a few seconds, no taskbar change), and check
  that no window was refused anything it needs ("not allowed" / rejections in
  ui.log) and that ending the saver only logged the lock.
    powershell -ExecutionPolicy Bypass -File scripts\test\permissions.ps1 [-Bin target\debug]
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$logs = Join-Path $env:LOCALAPPDATA "UISystem\logs"
if (-not (Test-Path (Join-Path $dir "suspended"))) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
$uiFrom = @(Get-Content (Join-Path $logs "ui.log")).Count
$appFrom = @(Get-Content (Join-Path $logs "app.log")).Count
$p = Start-Process $app -ArgumentList '--dev-dry-apply' -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 4
  foreach ($round in 1, 2) {
    Start-Process $app -ArgumentList '--dev-saver' -Wait; Start-Sleep -Milliseconds 1800
    Start-Process $app -ArgumentList '--dev-saver', 'close' -Wait; Start-Sleep -Milliseconds 1200
  }
  Start-Sleep -Milliseconds 800
  $ui = @(Get-Content (Join-Path $logs "ui.log") | Select-Object -Skip $uiFrom)
  $al = @(Get-Content (Join-Path $logs "app.log") | Select-Object -Skip $appFrom)
  $bad = @($ui | Where-Object { $_ -match 'not allowed|rejection' })
  Check "no window refused a permission" ($bad.Count -eq 0) (($bad | Select-Object -First 3) -join ' | ')
  Check "the saver opened twice" (@($al | Where-Object { $_ -like '*screen saver: on (*' }).Count -eq 2) ""
  Check "ending it never locked (dry run)" (@($al | Where-Object { $_ -like '*would lock now (dry run: not locked)*' }).Count -eq 2) (($al | Where-Object { $_ -like '*screen saver*' }) -join ' | ')
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  "burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "permissions: $fails FAILED" } else { "permissions: all PASS" }
