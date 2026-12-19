<#
  reveal.ps1: the hidden dock comes out only from a rest inside the edge zone.

    powershell -ExecutionPolicy Bypass -File scripts\test\reveal.ps1 [-Bin target\debug]

  Debug builds only; UI System runs with --dev-dry-apply (the taskbar is never
  touched). Our own plain test window covers the dock's area, so the dock hides.
  Then the cursor (moved by SetCursorPos only, no clicks) checks:
    1. 14 px above the bottom edge (outside the 8 px zone), 0.6 s -> stays hidden
    2. at the edge for 60 ms, then away (a quick pass)           -> stays hidden
    3. bottom-left corner, 0.5 s (kept for hot corners)          -> stays hidden
    4. 4 px above the edge, 0.4 s                                -> comes out
    5. up onto the dock, 1 s                                     -> stays out
    6. away                                                      -> hides again
  "Out" = the dock window's region is not empty. Waits for 3 s without user
  input first and aborts if the user moves the mouse meanwhile. The
  cursor goes back where it was. About 25 s; leaves UI System Off.
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$fails = 0
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class UisR {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cb; public uint t; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LII i);
  [DllImport("user32.dll")] public static extern IntPtr CreateRectRgn(int a, int b, int c, int d);
  [DllImport("user32.dll")] public static extern int GetWindowRgnBox(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  public static uint LastInput() { var i = new LII(); i.cb = 8; GetLastInputInfo(ref i); return i.t; }
  // The app's window that sits lowest on the screen: the dock (bottom position).
  public static IntPtr Dock(uint pid) {
    IntPtr best = IntPtr.Zero; int bottom = int.MinValue;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); RECT r;
      if (p == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && r.R - r.L > 200 && r.B > bottom && r.T > 100) { bottom = r.B; best = h; }
      return true; }, IntPtr.Zero);
    return best;
  }
  // 1 = empty region (hidden), 2/3 = something (out), 0 = no region at all.
  public static int Region(IntPtr h) { RECT r; return GetWindowRgnBox(h, out r); }
}
'@
[void][UisR]::SetProcessDPIAware()
$scr = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$W = $scr.Width; $H = $scr.Height; $cx = [int]($W / 2)
function Check($name, $cond) { if ($cond) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
function Pump($ms) { $t = [DateTime]::Now.AddMilliseconds($ms); while ([DateTime]::Now -lt $t) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 15 } }
function Out { [UisR]::Region($script:dock) -ge 2 }
# The user moved the mouse if the cursor is no longer where the test put it.
function At($x, $y, $ms) {
  [void][UisR]::SetCursorPos($x, $y); Pump $ms
  $c = New-Object System.Drawing.Point; [void][UisR]::GetCursorPos([ref]$c)
  if ($c.X -ne $x -or $c.Y -ne $y) { throw "the mouse moved during the test (user input): stopped" }
}

if (@(Get-Process ui-system, ui-system-watchdog -EA SilentlyContinue).Count) { throw "UI System is already running" }
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }
$p0 = New-Object System.Drawing.Point; [void][UisR]::GetCursorPos([ref]$p0)
$cover = $null
try {
  Remove-Item $marker -EA SilentlyContinue
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Pump 5000
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  $script:dock = [UisR]::Dock([uint32]$p.Id)
  Check "dock window found" ($script:dock -ne [IntPtr]::Zero)
  # Our own plain window over the dock's area: the dock slides away.
  $cover = New-Object System.Windows.Forms.Form
  # A taskbar button (WinForms makes a form without one a tool window, which
  # the dock's cover check rightly ignores).
  $cover.Text = 'UI System reveal test'; $cover.ShowInTaskbar = $true; $cover.StartPosition = 'Manual'
  $cover.FormBorderStyle = 'None'; $cover.BackColor = [System.Drawing.Color]::FromArgb(230, 232, 236)
  $cover.Bounds = New-Object System.Drawing.Rectangle 0, ($H - 420), $W, 420
  $cover.Show(); Pump 1500
  Check "dock hidden while our window covers its area" (-not (Out))

  # Wait for 3 s without user input, then keep watching for it.
  $t = [DateTime]::Now.AddSeconds(30)
  do { $li = [UisR]::LastInput(); Pump 3000 } while ([UisR]::LastInput() -ne $li -and [DateTime]::Now -lt $t)

  At $cx ($H - 15) 600;  Check "1. 14 px above the edge for 0.6 s: stays hidden" (-not (Out))
  At $cx ($H - 1) 60; At $cx ($H - 200) 500; Check "2. quick pass through the edge: stays hidden" (-not (Out))
  At 2 ($H - 2) 500; At $cx ($H - 200) 100; Check "3. bottom-left corner 0.5 s: stays hidden" (-not (Out))
  At $cx ($H - 5) 450;   Check "4. 4 px above the edge for 0.45 s: comes out" (Out)
  At $cx ($H - 40) 1000; Check "5. on the dock for 1 s: stays out" (Out)
  At $cx ($H - 600) 1600; Check "6. cursor gone: hides again" (-not (Out))
} finally {
  [void][UisR]::SetCursorPos($p0.X, $p0.Y)
  if ($cover) { $cover.Close() }
  Get-Process ui-system, ui-system-watchdog -EA SilentlyContinue | Stop-Process -Force
  Start-Sleep 1
  if ((& $wd --status | Out-String | ConvertFrom-Json).applied) { & $wd --restore | Out-Null }
  if ($markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -EA SilentlyContinue }
}
if ($fails -eq 0) { "reveal: PASS" } else { "reveal: $fails FAIL" }
exit $fails
