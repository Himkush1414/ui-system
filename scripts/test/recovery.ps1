<#
  recovery.ps1: proves every restore path works, against a disposable stand-in
  process, so the real taskbar is only ever hidden by code that is already
  tested.

    powershell -ExecutionPolicy Bypass -File scripts\test\recovery.ps1 [-Bin target\debug]

  Tests:
    1. app killed while applied   -> watchdog restores
    2. Ctrl+Alt+Shift+R, hung app -> watchdog terminates it, restores, pauses
    3. logon check, app dead      -> restores; app alive -> leaves it alone
    4. --restore one-shot          -> restores (uninstaller path)
  Leaves the machine in its starting state. Exit code = number of failures.
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$wd   = Join-Path $Bin "ui-system-watchdog.exe"
$sim  = Join-Path $Bin "examples\simulate_apply.exe"
foreach ($f in $wd, $sim) { if (-not (Test-Path $f)) { throw "missing $f (build first)" } }

Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class UisKeys { [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra); }
"@

function Status { (& $wd --status | Out-String).Trim() | ConvertFrom-Json }
function Dummy  { Start-Process "$env:WINDIR\System32\PING.EXE" -ArgumentList "-n","600","127.0.0.1" -WindowStyle Hidden -PassThru }
$failures = 0
function Check($name, $cond) {
  if ($cond) { Write-Host "  PASS  $name" -ForegroundColor Green }
  else { Write-Host "  FAIL  $name" -ForegroundColor Red; $script:failures++ }
}

$start = Status
if ($start.applied) { throw "UI System changes are currently applied; restore first." }
Write-Host "start: autohide=$($start.taskbar_autohide) visible=$($start.taskbar_visible)"
function Back { $s = Status; ($s.taskbar_visible -and -not $s.applied -and $s.taskbar_autohide -eq $start.taskbar_autohide) }

Write-Host "1. crash recovery"
$d = Dummy; & $sim $d.Id | Out-Null
$w = Start-Process $wd -ArgumentList "--parent",$d.Id -PassThru; Start-Sleep -Milliseconds 800
Check "applied before kill" ((Status).applied)
Stop-Process -Id $d.Id -Force; $null = $w.WaitForExit(5000)
Check "watchdog exited" $w.HasExited
Check "windows restored" (Back)

Write-Host "2. Ctrl+Alt+Shift+R with a hung app"
$d = Dummy; & $sim $d.Id | Out-Null
$w = Start-Process $wd -ArgumentList "--parent",$d.Id -PassThru; Start-Sleep -Milliseconds 800
foreach ($k in 0x11,0x12,0x10,0x52) { [UisKeys]::keybd_event([byte]$k,0,0,[UIntPtr]::Zero) }
foreach ($k in 0x52,0x10,0x12,0x11) { [UisKeys]::keybd_event([byte]$k,0,2,[UIntPtr]::Zero) }
$null = $w.WaitForExit(8000)
Check "hung app terminated" $d.HasExited
Check "windows restored" (Back)
Check "UI System left paused" ((Status).suspended)
Remove-Item "$env:APPDATA\UISystem\suspended" -ErrorAction SilentlyContinue

Write-Host "3. logon recovery"
$d = Dummy; & $sim $d.Id | Out-Null
$null = Start-Process $wd -ArgumentList "--recover-if-dirty" -Wait -PassThru
Check "no restore while app alive" ((Status).applied)
Stop-Process -Id $d.Id -Force; Start-Sleep -Milliseconds 300
$null = Start-Process $wd -ArgumentList "--recover-if-dirty" -Wait -PassThru
Check "restored once app is gone" (Back)

Write-Host "4. --restore"
$d = Dummy; & $sim $d.Id | Out-Null
$p = Start-Process $wd -ArgumentList "--restore" -Wait -PassThru
Stop-Process -Id $d.Id -Force
Check "exit code 0" ($p.ExitCode -eq 0)
Check "windows restored" (Back)

Write-Host ("{0} failure(s)" -f $failures)
exit $failures
