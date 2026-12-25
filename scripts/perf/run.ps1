<#
  run.ps1: the measurements in docs/PERFORMANCE.md, one burst per scenario
  (each well under 2 minutes; UI must be Off before; it is Off after).

    powershell -ExecutionPolicy Bypass -File scripts\perf\run.ps1 -Scenario <name> [-Build debug|release]

  settings  opened by hand: Settings open, idle, UI Off (30 s)
  tray      UI Off and Settings closed: checks that nothing of UI keeps running
  frames    frame timing in Settings while pages switch and scroll (debug)
  on        UI On (debug, dry run) with modules that show nothing
                    until used (launcher, screensaver, browser profiles): 60 s
                    idle, then 15 s with the launcher open
  Only UI's own processes are started and stopped (by pid). config.json and
  the Off marker are written back byte for byte.
#>
param([Parameter(Mandatory)][ValidateSet('settings', 'tray', 'frames', 'on')][string]$Scenario, [ValidateSet('debug', 'release')][string]$Build = 'debug')
if ($Scenario -in 'frames', 'on') { $Build = 'debug' }  # they need debug-only test hooks
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
$bin = Join-Path $root "target\$Build"
$app = Join-Path $bin 'ui-system.exe'
$measure = Join-Path $root 'scripts\perf\measure.ps1'
$dir = Join-Path $env:APPDATA 'UISystem'; $marker = Join-Path $dir 'suspended'; $cfg = Join-Path $dir 'config.json'
$uilog = Join-Path $env:LOCALAPPDATA 'UISystem\logs\ui.log'
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class UisP {
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  // Close the visible window titled "Dream UI" that belongs to process pid (ours).
  public static int CloseOwn(uint pid) {
    int n = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var s = new StringBuilder(64); GetWindowTextW(h, s, 64);
      if (p == pid && IsWindowVisible(h) && s.ToString() == "Dream UI") { PostMessageW(h, 0x10, IntPtr.Zero, IntPtr.Zero); n++; } return true; }, IntPtr.Zero);
    return n;
  }
}
'@
& (Join-Path $PSScriptRoot '..\test\keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$p = $null; $t0 = [DateTime]::Now
function Sample($sec, $label) { & powershell -NoProfile -ExecutionPolicy Bypass -File $measure -AppPid $p.Id -Seconds $sec -Label $label }
try {
  switch ($Scenario) {
    'settings' {
      $p = Start-Process $app -PassThru; Start-Sleep 8
      Sample 30 "${Build}: Settings open, idle (UI Off)"
    }
    'tray' {
      $p = Start-Process $app -PassThru; Start-Sleep 6
      "closed Settings windows: $([UisP]::CloseOwn([uint32]$p.Id))"; Start-Sleep 6
      $left = @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count
      "UI Off, Settings closed: $left of UI's processes still running ($(if ($left) { 'FAIL' } else { 'PASS: nothing runs, 0 % processor, 0 MB' }))"
    }
    'frames' {
      $p = Start-Process $app -PassThru; Start-Sleep 8
      $from = (Get-Item $uilog).Length
      Start-Process $app -ArgumentList '--dev-frames' -Wait; Start-Sleep 7
      $fs = [IO.File]::Open($uilog, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $t = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
      ($t -split "`n" | Where-Object { $_ -like '*frames settings*' } | Select-Object -Last 1) -replace '^.*frames settings ', 'frames: '
      $hz = (@(Get-CimInstance Win32_VideoController | Where-Object CurrentRefreshRate | ForEach-Object CurrentRefreshRate) | Measure-Object -Maximum).Maximum
      "display refresh: $hz Hz"
    }
    'on' {
      # Only modules that show nothing until used; the Dock and top bar stay off.
      $c = [IO.File]::ReadAllText($cfg) | ConvertFrom-Json
      $mods = [ordered]@{}
      foreach ($id in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','customIcons','customCursor') { $mods[$id] = @{ enabled = ($id -in 'launcher', 'screensaver', 'browserProfiles') } }
      $mods['dock'].replaceTaskbar = $false
      $c | Add-Member -NotePropertyName modules -NotePropertyValue $mods -Force
      [IO.File]::WriteAllText($cfg, ($c | ConvertTo-Json -Depth 30))
      Remove-Item $marker
      $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
      Start-Sleep 4; Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait; Start-Sleep 4
      Sample 60 'debug (dry): UI On, launcher + screensaver + browser profiles, idle'
      Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep 2
      Sample 15 'debug (dry): launcher open, idle'
      Start-Process $app -ArgumentList '--dev-launcher' -Wait
    }
  }
} finally {
  if ($p) {
    # Off first, so the watchdog never starts it again; then stop our own pid.
    [IO.File]::WriteAllBytes($marker, $markerBytes)
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  Start-Sleep -Milliseconds 800
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  "config.json and the Off marker restored; ours running: $(@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count); burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
