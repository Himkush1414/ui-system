<#
  drop-window.ps1: the notch's drop window (drops.rs) takes a real drag of
  Windows, out of another program. Only that window: the app does not run, or
  is left alone if it does. Build it first: cargo test -p ui-system --lib --no-run

  Two test files are dragged out of a window of our own, with and without
  Windows' picture under the cursor, over our own stage. Uses the mouse for some
  seconds, only when the PC has rested for 20 s.
#>
param([int]$WaitSeconds = 60)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path; $root = Split-Path -Parent (Split-Path -Parent $here)
# Cargo says itself where the test program is; it is built already.
$said = & cargo test -p ui-system --lib --no-run --quiet --message-format json | Where-Object { $_ -match '"executable":"' } | Select-Object -Last 1
if (-not $said) { throw 'no test program: cargo test -p ui-system --lib --no-run' }
$exe = ($said | ConvertFrom-Json).executable
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  public static int[] Cursor() { P p; GetCursorPos(out p); return new[] { p.x, p.y }; }
  public static uint PidAt(int x, int y) { P p; p.x = x; p.y = y; uint q; GetWindowThreadProcessId(GetAncestor(WindowFromPoint(p), 2), out q); return q; }
  static void Go(int x, int y) { SetCursorPos(x, y); mouse_event(1, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(12); }
  public static void Down() { mouse_event(2, 0, 0, 0, IntPtr.Zero); }
  public static void Up() { mouse_event(4, 0, 0, 0, IntPtr.Zero); }
  public static void Line(int x, int y, int steps) { var c = Cursor(); for (int i = 1; i <= steps; i++) Go(c[0] + (x - c[0]) * i / steps, c[1] + (y - c[1]) * i / steps); }
}
'@
[void][W]::SetProcessDPIAware()
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
$end = [DateTime]::Now.AddSeconds($WaitSeconds)
while ([W]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([W]::Idle() -lt 20000) { 'drop-window: SKIP (the PC is in use)'; exit 2 }
$tmp = Join-Path $env:TEMP "dream-ui-drop-$PID"; New-Item -ItemType Directory $tmp | Out-Null
$stop = Join-Path $tmp 'stop'; $log = Join-Path $tmp 'out.txt'
$one = Join-Path $tmp 'Test picture.png'; $two = Join-Path $tmp 'Test notes.txt'; 'one' | Set-Content $one; 'two' | Set-Content $two
$cursor = [W]::Cursor(); $down = $false; $p = $null; $stage = $null; $source = $null
$run = '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'
try {
  $stage = Start-Process powershell -ArgumentList ($run + "`"$here\stage.ps1`"", '-Seconds', '40', '-StopFile', "`"$stop`"") -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  $source = Start-Process powershell -ArgumentList ($run + "`"$here\drag-source.ps1`"", '-X', '300', '-Y', '560', '-File', "`"$one`"", '-Next', "`"$two`"", '-Seconds', '35', '-StopFile', "`"$stop`"") -PassThru -WindowStyle Hidden
  $env:DREAM_UI_DROP = '1100,480,1600,780'
  $p = Start-Process $exe -ArgumentList '--ignored', '--nocapture', '--exact', 'drops::tests::a_real_window_for_a_real_drag' -PassThru -WindowStyle Hidden -RedirectStandardOutput $log
  Start-Sleep -Seconds 3
  foreach ($name in 'Test picture.png', 'Test notes.txt') {
    if ([W]::PidAt(450, 670) -ne $source.Id -or [W]::PidAt(1350, 640) -ne $stage.Id) { Check "${name}: the test's own windows are in place" $false ''; break }
    [W]::Line(450, 670, 8); [W]::Down(); $down = $true; Start-Sleep -Milliseconds 80; [W]::Line(436, 660, 6); Start-Sleep -Milliseconds 300
    [W]::Line(1000, 640, 12); Start-Sleep -Milliseconds 200; [W]::Line(1350, 640, 10); Start-Sleep -Milliseconds 500
    Check "${name}: the drop window lies under the drag" ([W]::PidAt(1350, 640) -eq $p.Id) ''
    [W]::Up(); $down = $false; Start-Sleep -Milliseconds 600
    Check "${name}: gone after the drop, clicks go through again" ([W]::PidAt(1350, 640) -eq $stage.Id) ''
    $told = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); $text = (New-Object IO.StreamReader $told).ReadToEnd(); $told.Close()
    Check "${name}: taken" ($text -match "Got\(Got \{ files: \[`"[^`"]*$([regex]::Escape($name))`"\]") $text
    Check "${name}: still where it was" (Test-Path (Join-Path $tmp $name)) ''
  }
  if (Test-Path "$stop.log") { "  the source says: $(@(Get-Content "$stop.log") -join '; ')" }
} finally {
  if ($down) { [W]::Up() }
  [W]::Line($cursor[0], $cursor[1], 1)
  New-Item -ItemType File -Force $stop | Out-Null
  if ($p -and -not $p.WaitForExit(500)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  if ($source) { [void]$source.WaitForExit(3000) }; if ($stage) { [void]$stage.WaitForExit(4000) }
  Start-Sleep -Milliseconds 200; Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
if ($fails) { "drop-window: $fails FAIL"; exit 1 } else { 'drop-window: all PASS' }
