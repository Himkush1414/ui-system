<#
  Live safety test for the app + watchdog pair (Windows PowerShell 5.1+).
  Changes the real taskbar for a few seconds and always puts it back.

    powershell -ExecutionPolicy Bypass -File scripts\test\app-safety.ps1 -RealTaskbar [-Bin target\debug]

  NOT the check whether Windows is normal: that is scripts\safety-check.ps1. This
  one runs the app with the owner's own settings and presses keys, so it needs
  -RealTaskbar, Dream UI Off and nobody at the PC. The Off marker is put back.

  1. start app            -> taskbar hidden, backup written, space reserved
  2. kill the app (crash) -> watchdog restores, exits
  3. start, kill watchdog -> app restores at once, new watchdog, hidden again
  4. Ctrl+Alt+Shift+R     -> app exits 0, restored, paused marker set
#>
param([string]$Bin = "target\debug", [switch]$RealTaskbar)
$ErrorActionPreference = "Stop"
if (-not $RealTaskbar) { "app-safety: SKIP (it hides the real taskbar: say -RealTaskbar; to see whether Windows is normal use scripts\safety-check.ps1)"; exit 2 }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "app-safety: SKIP (Dream UI runs)"; exit 2 }
& (Join-Path $PSScriptRoot "keep.ps1")
$marker = "$env:APPDATA\UISystem\suspended"; $off = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) }
$app = Join-Path $Bin "ui-system.exe"; $wd = Join-Path $Bin "ui-system-watchdog.exe"
$fails = 0
function Status { & $wd --status | ConvertFrom-Json }
function Check($name, $cond) { if ($cond) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class UisT {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] public static extern bool SystemParametersInfoW(uint a, uint b, ref R r, uint c);
  [StructLayout(LayoutKind.Sequential)] public struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size=40)] public struct IN { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KI ki; }
  [DllImport("user32.dll")] public static extern uint SendInput(uint n, IN[] i, int size);
  public static void Key(ushort vk, bool up) { var i = new IN[1]; i[0].type = 1; i[0].ki.vk = vk; i[0].ki.flags = up ? 2u : 0u; SendInput(1, i, 40); }
  public static int WorkBottom() { var r = new R(); SystemParametersInfoW(0x30, 0, ref r, 0); return r.b; }
}
'@
function Hotkey { foreach ($k in 0x11,0x12,0x10,0x52) { [UisT]::Key($k, $false) }; Start-Sleep -Milliseconds 60; foreach ($k in 0x52,0x10,0x12,0x11) { [UisT]::Key($k, $true) } }
function WaitFor($sec, [scriptblock]$cond) { $t = [DateTime]::Now.AddSeconds($sec); while ([DateTime]::Now -lt $t) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 200 }; return $false }

Remove-Item "$env:APPDATA\UISystem\suspended" -ErrorAction SilentlyContinue
$base = Status; $baseWork = [UisT]::WorkBottom()
"baseline: autohide=$($base.taskbar_autohide) visible=$($base.taskbar_visible) workBottom=$baseWork"
if ($base.applied) { throw "changes are applied before the test; run the watchdog with --restore first" }

try {
  "1. start"
  $p = Start-Process $app -PassThru
  Check "taskbar hidden after watchdog ready" (WaitFor 10 { -not (Status).taskbar_visible })
  $s = Status
  Check "backup holds the original auto-hide" ($s.autohide_backup -eq $base.taskbar_autohide)
  Check "applied for this app's pid" ($s.applied -and $s.app_pid -eq $p.Id)
  Check "dock reserves screen space" (WaitFor 5 { [UisT]::WorkBottom() -lt $baseWork })

  "2. crash the app"
  Stop-Process -Id $p.Id -Force
  Check "watchdog restored the taskbar" (WaitFor 5 { $x = Status; $x.taskbar_visible -and -not $x.applied })
  Check "auto-hide back to original" ((Status).taskbar_autohide -eq $base.taskbar_autohide)
  Check "work area back" (WaitFor 5 { [UisT]::WorkBottom() -eq $baseWork })
  Check "watchdog exited" (WaitFor 5 { -not (Get-Process ui-system-watchdog -ErrorAction SilentlyContinue) })

  "3. kill the watchdog"
  $p = Start-Process $app -PassThru
  [void](WaitFor 10 { -not (Status).taskbar_visible })
  Get-Process ui-system-watchdog | Stop-Process -Force
  Check "app shows the taskbar without a watchdog" (WaitFor 3 { (Status).taskbar_visible })
  Check "new watchdog, hidden again" (WaitFor 10 { -not (Status).taskbar_visible -and (Get-Process ui-system-watchdog -ErrorAction SilentlyContinue) })

  "4. restore hotkey"
  Hotkey
  Check "app exited cleanly" (WaitFor 6 { $p.HasExited })
  Check "exit code 0 (not terminated)" ($p.ExitCode -eq 0)
  $s = Status
  Check "restored" ($s.taskbar_visible -and -not $s.applied -and $s.taskbar_autohide -eq $base.taskbar_autohide)
  Check "paused marker set" ($s.suspended)
} finally {
  Get-Process ui-system -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep -Milliseconds 500
  & $wd --restore | Out-Null
  Remove-Item "$env:APPDATA\UISystem\suspended" -ErrorAction SilentlyContinue
  if ($null -ne $off) { [IO.File]::WriteAllBytes($marker, $off) }
  $end = Status
  "end: autohide=$($end.taskbar_autohide) visible=$($end.taskbar_visible) workBottom=$([UisT]::WorkBottom())"
}
"failures: $fails"
exit $fails
