<#
  magnify.ps1: dock magnification on screen: smooth, no lag, ends never stuck
  or clipped, back to rest after the pointer leaves.

    powershell -ExecutionPolicy Bypass -File scripts\test\magnify.ps1 [-Bin target\debug] [-OutDir <folder>]

  Debug builds only; UI System runs with --dev-dry-apply (the taskbar is never
  touched) over the test backdrop (stage.ps1), with --dev-uncover on so the dock
  stays out. The cursor (SetCursorPos only, no clicks) sweeps along the dock from
  beyond its left end to beyond its right end, rests on the first and the last
  icon, then leaves. Checks:
    1. frames during the sweep: at most 2 over 1.5 refreshes (no visible stutter)
    2. after leaving: the dock's clickable region is back to its rest size (not stuck)
    3. after leaving: the dock looks as it did before (pixel difference, no icon left big)
  Shots of the dock at rest, on the first icon and on the last icon go to -OutDir
  (default: a folder in %TEMP%) for checking by eye: nothing clipped at the ends.
  Shots are taken only if the backdrop or UI System is what is on screen there.
  Waits for 3 s without user input first and stops if the user moves the mouse.
  The cursor goes back where it was. About 30 s; leaves UI System Off.
#>
param([string]$Bin = "target\debug", [string]$OutDir = (Join-Path $env:TEMP "uis-magnify"))
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$uiLog = Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log"
$fails = 0
New-Item -ItemType Directory -Force $OutDir | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class UisM {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cb; public uint t; }
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int x, y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII i);
  [DllImport("user32.dll")] public static extern int GetWindowRgnBox(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  public static uint LastInput() { var i = new LII(); i.cb = 8; GetLastInputInfo(ref i); return i.t; }
  public static uint PidAt(int x, int y) { var p = new PT(); p.x = x; p.y = y; uint pid; GetWindowThreadProcessId(GetAncestor(WindowFromPoint(p), 2), out pid); return pid; }
  public static IntPtr Dock(uint pid) {
    IntPtr best = IntPtr.Zero; int bottom = int.MinValue;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); RECT r;
      if (p == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && r.R - r.L > 200 && r.B > bottom && r.T > 100) { bottom = r.B; best = h; }
      return true; }, IntPtr.Zero);
    return best;
  }
}
'@
[void][UisM]::SetProcessDPIAware()
function Check($name, $cond) { if ($cond) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
function Pump($ms) { $t = [DateTime]::Now.AddMilliseconds($ms); do { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 1 } while ([DateTime]::Now -lt $t) }
function At($x, $y, $ms) {
  [void][UisM]::SetCursorPos($x, $y); Pump $ms
  $c = New-Object System.Drawing.Point; [void][UisM]::GetCursorPos([ref]$c)
  if ($c.X -ne $x -or $c.Y -ne $y) { throw "the mouse moved during the test (user input): stopped" }
}
function Dev([string]$a) { $psi = New-Object Diagnostics.ProcessStartInfo $app, $a; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; [Diagnostics.Process]::Start($psi).WaitForExit() }
function Rgn { $r = New-Object UisM+RECT; [void][UisM]::GetWindowRgnBox($script:dock, [ref]$r); $r }
# The dock window's area as a bitmap; $null if something else (not the backdrop
# or UI System) is on screen there.
function Grab {
  $ok = @($script:p.Id, $script:st.Id)
  foreach ($pt in @(@(($wr.L + 8), ($wr.T + 8)), @(($wr.R - 8), ($wr.T + 8)), @(($wr.L + 8), ($wr.B - 8)), @(($wr.R - 8), ($wr.B - 8)))) {
    if ($ok -notcontains [UisM]::PidAt($pt[0], $pt[1])) { return $null }
  }
  $bmp = New-Object System.Drawing.Bitmap ($wr.R - $wr.L), ($wr.B - $wr.T)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($wr.L, $wr.T, 0, 0, $bmp.Size); $g.Dispose(); $bmp
}
function Save($bmp, $name) { if ($bmp) { $bmp.Save((Join-Path $OutDir $name), [System.Drawing.Imaging.ImageFormat]::Png) } }
# Mean difference of sampled pixels, 0-255.
function PixelDiff($a, $b) {
  $s = 0; $n = 0
  for ($y = 0; $y -lt $a.Height; $y += 3) { for ($x = 0; $x -lt $a.Width; $x += 3) {
    $p = $a.GetPixel($x, $y); $q = $b.GetPixel($x, $y)
    $s += [Math]::Abs($p.R - $q.R) + [Math]::Abs($p.G - $q.G) + [Math]::Abs($p.B - $q.B); $n += 3 } }
  $s / $n
}

if (@(Get-Process ui-system, ui-system-watchdog -EA SilentlyContinue).Count) { throw "UI System is already running" }
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }
$p0 = New-Object System.Drawing.Point; [void][UisM]::GetCursorPos([ref]$p0)
$stop = Join-Path $OutDir "stage.stop"; Remove-Item $stop -EA SilentlyContinue
$script:st = $null
try {
  Remove-Item $marker -EA SilentlyContinue
  $psi = New-Object Diagnostics.ProcessStartInfo $app, '--autostart --dev-dry-apply'; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $script:p = [Diagnostics.Process]::Start($psi)
  Pump 4500
  Dev '--dev-confirm keep'
  $script:st = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$here\stage.ps1`"", '-Seconds', '60', '-StopFile', "`"$stop`"" -PassThru -WindowStyle Hidden
  Pump 3000
  if ($script:st.HasExited) { throw "the test backdrop did not start" }
  Dev '--dev-uncover on'; Pump 1200
  $script:dock = [UisM]::Dock([uint32]$script:p.Id)
  if ($script:dock -eq [IntPtr]::Zero) { throw "dock window not found" }
  $wr = New-Object UisM+RECT; [void][UisM]::GetWindowRect($script:dock, [ref]$wr)
  $rest = Rgn
  if ($rest.R - $rest.L -lt 100) { throw "the dock is not out" }
  # The glass at rest, in screen pixels, and the line through the icons.
  $gl = $wr.L + $rest.L; $gr = $wr.L + $rest.R; $y = $wr.T + [int](($rest.T + $rest.B) / 2)
  "  window $($wr.L),$($wr.T)-$($wr.R),$($wr.B); region at rest $($rest.L),$($rest.T)-$($rest.R),$($rest.B); sweep y=$y x=$gl..$gr"

  # Wait for 3 s without user input, then keep watching for it.
  $t = [DateTime]::Now.AddSeconds(30)
  do { $li = [UisM]::LastInput(); Pump 3000 } while ([UisM]::LastInput() -ne $li -and [DateTime]::Now -lt $t)
  At $p0.X ($wr.T - 300) 300
  $before = Grab; Save $before "0-rest.png"

  # Sweep at about 60 steps a second, 6 px a step, timing the dock's frames.
  Dev '--dev-frames 9000'
  At ($gl - 40) $y 300
  # The region has a margin (shadow) around the glass: the end icons' centres
  # lie about 40 px inside it.
  for ($x = $gl - 40; $x -le $gl + 40; $x += 6) { At $x $y 16 }
  At ($gl + 40) $y 500; Save (Grab) "1-first-icon.png"
  $big1 = (Rgn).R - (Rgn).L
  for ($x = $gl + 40; $x -le $gr - 40; $x += 6) { At $x $y 16 }
  At ($gr - 40) $y 500; Save (Grab) "2-last-icon.png"
  $big2 = (Rgn).R - (Rgn).L
  Check "magnified on the first icon (clickable width $big1 > rest $($rest.R - $rest.L))" ($big1 -gt ($rest.R - $rest.L))
  Check "magnified on the last icon (clickable width $big2 > rest $($rest.R - $rest.L))" ($big2 -gt ($rest.R - $rest.L))
  for ($x = $gr - 40; $x -le $gr + 40; $x += 6) { At $x $y 16 }
  At ($gr + 40) ($wr.T - 300) 800

  $after = Rgn
  "  region after leaving $($after.L),$($after.T)-$($after.R),$($after.B)"
  Check "2. after leaving: clickable region back to rest ($($rest.R - $rest.L) x $($rest.B - $rest.T) px)" (($after.L -eq $rest.L) -and ($after.R -eq $rest.R) -and ($after.T -eq $rest.T) -and ($after.B -eq $rest.B))
  $now = Grab; Save $now "3-after.png"
  if ($before -and $now) { $d = PixelDiff $before $now; Check ("3. after leaving: looks as at rest (mean difference {0:N1} of 255)" -f $d) ($d -lt 4) }
  else { "  SKIP 3. (another window was in front of the dock area: no shots)" }
  Pump 4000   # the frame timing ends (9 s from the start of the sweep)
  $line = Get-Content $uiLog -Tail 40 | Where-Object { $_ -match 'frames dock' } | Select-Object -Last 1
  if ($line -match 'over1\.5x=(\d+)') { Check "1. sweep frames: $($line -replace '^.*frames ', '')" ([int]$Matches[1] -le 2) }
  else { Check "1. sweep frames logged" $false }
} finally {
  [void][UisM]::SetCursorPos($p0.X, $p0.Y)
  New-Item $stop -ItemType File -Force | Out-Null
  Get-Process ui-system, ui-system-watchdog -EA SilentlyContinue | Stop-Process -Force
  Start-Sleep 1
  if ((& $wd --status | Out-String | ConvertFrom-Json).applied) { & $wd --restore | Out-Null }
  if ($markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -EA SilentlyContinue }
}
"shots: $OutDir"
if ($fails -eq 0) { "magnify: PASS" } else { "magnify: $fails FAIL" }
exit $fails
