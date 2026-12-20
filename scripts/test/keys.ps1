<#
  Keyboard in Settings (debug build, UI Off): Ctrl+K focuses search, Down
  goes into the results and along them, Up at the top returns to the search
  field, Escape clears it, Enter opens a result. Keys are page events sent
  to our own Settings (--dev-key), never real keystrokes, so no other window
  can receive them.
    powershell -ExecutionPolicy Bypass -File scripts\test\keys.ps1 [-Bin target\debug]
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name ($detail)"; $script:fails++ } }
function Key($k) {
  Start-Process $app -ArgumentList '--dev-key', $k -Wait; Start-Sleep -Milliseconds 450
  $l = Get-Content $log -Tail 30 | Where-Object { $_ -like "*dev-key ${k}:*" } | Select-Object -Last 1
  if ($l) { $l.Substring($l.IndexOf("focus ") + 6) } else { "(no log)" }
}
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 3
  Start-Process $app -ArgumentList '--dev-page', 'home' -Wait; Start-Sleep -Milliseconds 1200
  $f = Key 'ctrl+k'; Check "Ctrl+K focuses search" ($f -like 'input "Search settings"*') $f
  Start-Process $app -ArgumentList '--dev-page', 'search:taskbar' -Wait; Start-Sleep -Milliseconds 1200
  $f = Key 'ArrowDown'; Check "Down: first result" ($f -like 'button "Replace the Windows taskbar with the Doc*') $f
  $f = Key 'ArrowDown'; Check "Down: second result" ($f -like 'button "Replace the Windows taskbar*' -and $f -notlike '*with the Doc*') $f
  $f = Key 'End'; Check "End: last result" ($f -like 'button "Dock module*') $f
  $f = Key 'Home'; Check "Home: first result" ($f -like 'button "Replace the Windows taskbar with the Doc*') $f
  $f = Key 'ArrowUp'; Check "Up at the top: back to search" ($f -like 'input "Search settings"*') $f
  $f = Key 'Enter'; Check "Enter opens the first result" ($f -like 'button*' -and $f -notlike '*Search*') $f
  $l = Get-Content $log -Tail 40 | Where-Object { $_ -like "*error:*" }
  Check "no page errors" (-not $l) "$l"
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  "burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "keys: $fails FAILED" } else { "keys: all PASS" }
