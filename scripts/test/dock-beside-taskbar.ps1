<#
  dock-beside-taskbar.ps1: the Dock module On with the taskbar kept: the dock
  must sit in the work area, above the real taskbar, never over it.

    powershell -ExecutionPolicy Bypass -File scripts\test\dock-beside-taskbar.ps1 -Out <folder> [-Bin target\debug]

  Nothing touches the taskbar (the Dock does not replace it; --dev-dry-apply as
  well). Our own stage covers the screen; --dev-uncover keeps the dock out over
  it. The shot is the band just above the taskbar (the taskbar itself is not
  captured). config.json and the Off marker are written back byte for byte.
  Burst: ~30 s.
#>
param([Parameter(Mandatory)][string]$Out, [string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"; $marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
if (-not (Test-Path $marker)) { throw "UI System is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI System is already running" }
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class UisD {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][UisD]::SetProcessDPIAware()
function Arg($json) { '"' + ($json -replace '"', '\"') + '"' }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
$fails = 0; $p = $null; $t0 = [DateTime]::Now
$tb = New-Object UisD+R; [void][UisD]::GetWindowRect([UisD]::FindWindowW("Shell_TrayWnd", $null), [ref]$tb)
"taskbar top: $($tb.t)"
$stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '60', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
try {
  Start-Sleep -Seconds 3
  Remove-Item $marker
  $mods = '{"modules":{"dock":{"enabled":true,"replaceTaskbar":false},"topBar":{"enabled":false},"hotCorners":{"enabled":false},"rightPanel":{"enabled":false},"grabDesktops":{"enabled":false},"desktopStrip":{"enabled":false}}}'
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 3
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  Start-Process $app -ArgumentList '--dev-config-patch', (Arg $mods) -Wait
  Start-Process $app -ArgumentList '--dev-uncover', 'on' -Wait
  Start-Sleep -Seconds 3
  # The dock window's lowest painted row must be above the taskbar's top.
  $bmp = New-Object System.Drawing.Bitmap 1920, 260
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen(0, $tb.t - 260, 0, 0, $bmp.Size); $g.Dispose()
  $file = Join-Path $Out "dock-beside-taskbar.png"; $bmp.Save($file); $bmp.Dispose(); "shot $file"
  $st = & $wd --status | Out-String | ConvertFrom-Json
  if ($st.taskbar_visible) { "  PASS taskbar visible" } else { "  FAIL taskbar hidden"; $fails++ }
} finally {
  if ($p) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }
  New-Item -ItemType File -Force -Path $stop | Out-Null; Start-Sleep -Milliseconds 600; Remove-Item $stop -ErrorAction SilentlyContinue
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  "restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
exit $fails
