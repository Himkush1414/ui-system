<#
  file-drag.ps1: a file dragged up to the notch, for real (debug builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\file-drag.ps1 [-Out <folder for shots>] [-Bin target\debug]

  A test file is dragged out of a window of our own with the drag Explorer uses
  (drag-source.ps1), over our own stage: to a notch that is there, and to one
  that hides. It must open on its drop zone when the file comes near, before it
  is over it, take the file, and leave the file where it is. A press that drags
  nothing must not open it. If the person has anything on the shelf the test
  does not run at all: their shelf is never moved or changed. config.json and
  the Off marker are written back byte for byte.
  The mouse is used for some seconds, only when the PC has rested for 20 s.
#>
param([string]$Bin = "target\debug", [string]$Out = '', [int]$WaitSeconds = 200)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"; $marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class M {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  public static int[] Cursor() { P p; GetCursorPos(out p); return new[] { p.x, p.y }; }
  public static uint PidAt(int x, int y) { P p; p.x = x; p.y = y; uint q; GetWindowThreadProcessId(GetAncestor(WindowFromPoint(p), 2), out q); return q; }
  public static uint PidOf(IntPtr h) { uint q; GetWindowThreadProcessId(h, out q); return q; }
  public static int[] Rect(IntPtr h) { R r; GetWindowRect(h, out r); return new[] { r.l, r.t, r.r - r.l, r.b - r.t }; }
  public static IntPtr Find(uint pid, string cls, string title) { IntPtr f = IntPtr.Zero; EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if ((pid != 0 && q != pid) || !IsWindowVisible(h) && cls != "DreamUiShadow") return true;
    var s = new StringBuilder(256); if (cls != "") { GetClassNameW(h, s, 256); if (s.ToString() != cls) return true; }
    if (title != "") { GetWindowTextW(h, s, 256); if (s.ToString().IndexOf(title) < 0) return true; } f = h; return false; }, IntPtr.Zero); return f; }
  static void Go(int x, int y) { SetCursorPos(x, y); mouse_event(1, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(12); }
  // One stage of a drag: move on a straight line. Always let go at the end.
  public static void Down() { mouse_event(2, 0, 0, 0, IntPtr.Zero); }
  public static void Up() { mouse_event(4, 0, 0, 0, IntPtr.Zero); }
  public static void Line(int x, int y, int steps) { var c = Cursor(); for (int i = 1; i <= steps; i++) Go(c[0] + (x - c[0]) * i / steps, c[1] + (y - c[1]) * i / steps); }
  [StructLayout(LayoutKind.Sequential)] struct CI { public int size, flags; public IntPtr h; public P p; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct II { public int size; public int icon, x, y; public IntPtr m, c; public ushort id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string mod; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string res; }
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CI c);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetIconInfoExW(IntPtr h, ref II i);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  public static string Cur() { var c = new CI(); c.size = Marshal.SizeOf(typeof(CI)); GetCursorInfo(ref c); var i = new II(); i.size = Marshal.SizeOf(typeof(II)); GetIconInfoExW(c.h, ref i); DeleteObject(i.m); DeleteObject(i.c); return "cursor " + i.id + " of " + i.mod; }
  // Every window under a point, the deepest first, as a drag looks for one that takes it.
  public static string Under(int x, int y) { P p; p.x = x; p.y = y; var o = new StringBuilder(); for (IntPtr h = WindowFromPoint(p); h != IntPtr.Zero; h = GetAncestor(h, 1)) { var s = new StringBuilder(64); GetClassNameW(h, s, 64); o.Append(s + (GetPropW(h, "OleDropTargetInterface") != IntPtr.Zero ? "[takes] " : " ")); if (o.Length > 400) break; } return o.ToString(); }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetPropW(IntPtr h, string n);
  public static bool Picture() { IntPtr h = IntPtr.Zero; while ((h = FindWindowExW(IntPtr.Zero, h, "SysDragImage", null)) != IntPtr.Zero) if (IsWindowVisible(h)) return true; return false; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string n);
}
'@
[void][M]::SetProcessDPIAware()
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Tell { Start-Process $app -ArgumentList $args -Wait }
function Shot($name, $x, $y, $w, $h) {
  if (-not $Out) { return }
  $b = New-Object System.Drawing.Bitmap $w, $h; $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($x, $y, 0, 0, $b.Size); $g.Dispose()
  $b.Save((Join-Path $Out "$name.png")); $b.Dispose()
}
$shelf = Join-Path $dir "notch\shelf.json"; $pasted = Join-Path $env:LOCALAPPDATA "UISystem\shelf"
# An emptied shelf is a file that says "[]"; that very file is put back at the end.
$empty = if (Test-Path $shelf) { [IO.File]::ReadAllBytes($shelf) }
if (($empty -and [Text.Encoding]::UTF8.GetString($empty).Trim() -ne '[]') -or @(Get-ChildItem $pasted -File -ErrorAction SilentlyContinue).Count) { "file-drag: SKIP (there is something on the shelf: it is the person's)"; exit 2 }
if ($Out) { New-Item -ItemType Directory -Force -Path $Out | Out-Null }
# Only while the person is not using the mouse or keyboard.
$end = [DateTime]::Now.AddSeconds($WaitSeconds)
while ([M]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([M]::Idle() -lt 20000) { "SKIP (the PC is in use)"; exit 2 }
# Asked again: the owner may have started the app during the wait.
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker); $t0 = [DateTime]::Now
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$off = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $off[$m] = @{ enabled = $false } }
$off.notch = @{ enabled = $true }
$tmp = Join-Path $env:TEMP "dream-ui-drag-$PID"; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$file = Join-Path $tmp "Test picture.png"; $b = New-Object System.Drawing.Bitmap 64, 64; $g = [System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::Coral); $g.Dispose(); $b.Save($file); $b.Dispose()
$hash = (Get-FileHash $file).Hash
$file2 = Join-Path $tmp "Test notes.txt"; [IO.File]::WriteAllText($file2, "made by the test"); $hash2 = (Get-FileHash $file2).Hash
$made = $false
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = @{ hello = $false; idle = 'always'; messages = @{ song = $false; battery = $false } } } }
$p = $null; $stage = $null; $source = $null; $stop = Join-Path $tmp "stop"; $cursor = [M]::Cursor(); $down = $false
try {
  $made = $true
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '110', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8)); Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Tell '--dev-confirm' 'keep'; Start-Sleep -Milliseconds 700
  $w = [M]::Rect([M]::Find([uint32]$p.Id, "DreamUiShadow", "")); $k = $w[2] / 648.0; $cx = [int]($w[0] + $w[2] / 2)
  $sx = [int]($cx + 330 * $k); $sy = [int](420 * $k)
  $source = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'drag-source.ps1') + '"'), '-X', $sx, '-Y', $sy, '-File', ('"' + $file + '"'), '-Next', ('"' + $file2 + '"'), '-Seconds', '100', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  $px = $sx + 150; $py = $sy + 110; $near = [int](46 * $k); $mid = [int](150 * $k)
  function Mine($x, $y) { [M]::PidAt($x, $y) -eq $p.Id }
  function WaitOpen($ms) { $sw = [Diagnostics.Stopwatch]::StartNew(); while ($sw.ElapsedMilliseconds -lt $ms) { if (Mine $cx $mid) { return [int]$sw.ElapsedMilliseconds }; Start-Sleep -Milliseconds 15 }; -1 }
  if ([M]::PidAt($px, $py) -ne $source.Id -or [M]::PidAt([int]($cx - 500 * $k), $mid) -ne $stage.Id) { throw "the test's own windows are not in place: nothing is dragged" }
  foreach ($mode in 'always', 'hover') {
    $there = if ($mode -eq 'always') { 'a notch that is there' } else { 'a hidden notch' }
    if ($mode -eq 'hover') { Start-Process $app -ArgumentList '--dev-config-patch', '"{\"overrides\":{\"notch\":{\"idle\":\"hover\"}}}"' -Wait; Start-Sleep -Milliseconds 1200 }
    $now = if ($mode -eq 'always') { $file } else { $file2 }; $sum = if ($mode -eq 'always') { $hash } else { $hash2 }
    # A held button that drags nothing (as when a window is moved): it stays as it is.
    [M]::Line([int]($cx + 200 * $k), [int](300 * $k), 6); Start-Sleep -Milliseconds 200
    if ([M]::PidAt([M]::Cursor()[0], [M]::Cursor()[1]) -eq $stage.Id) {
      [M]::Down(); $down = $true; [M]::Line($cx, $near, 12); Start-Sleep -Milliseconds 700
      Check "${there}: a press that drags nothing leaves it alone" (-not (Mine $cx $mid)) ""
      [M]::Line([int]($cx + 200 * $k), [int](300 * $k), 6); [M]::Up(); $down = $false; Start-Sleep -Milliseconds 700
    }
    [M]::Line($px, $py, 8); Start-Sleep -Milliseconds 250
    if ([M]::PidAt($px, $py) -ne $source.Id) { Check "the source is under the cursor" $false ""; break }
    [M]::Down(); $down = $true; Start-Sleep -Milliseconds 80; [M]::Line($px - 14, $py - 10, 6); Start-Sleep -Milliseconds 350
    $sign = "$([M]::Cur()), picture $([M]::Picture())"; "  Windows shows: $sign"
    [M]::Line($cx, [int](200 * $k), 14); Start-Sleep -Milliseconds 250
    Check "${there}: still closed while the file is far" (-not (Mine $cx $mid)) ""
    [M]::Line($cx, $near, 8)
    $ms = WaitOpen 1500
    Check "${there}: it opens when the file comes near" ($ms -ge 0) "not open after 1.5 s"
    if ($ms -ge 0) { "  open after $ms ms" }
    Start-Sleep -Milliseconds 500; [M]::Line($cx, $mid, 8); Start-Sleep -Milliseconds 400
    Shot "drag-$mode-over" ([int]($cx - 340 * $k)) 0 ([int](680 * $k)) ([int](330 * $k))
    Check "${there}: it stays open under the file" (Mine $cx ($mid + [int](60 * $k))) ""
    "  under the cursor: $([M]::Under($cx, $mid)); $([M]::Cur())"
    [M]::Up(); $down = $false; Start-Sleep -Milliseconds 1300
    Shot "drag-$mode-dropped" ([int]($cx - 340 * $k)) 0 ([int](680 * $k)) ([int](330 * $k))
    if (Test-Path "$stop.log") { "  the drag ended with $(@(Get-Content "$stop.log")[-1])" } else { "  no drag was made by the source" }
    $kept = if (Test-Path $shelf) { [IO.File]::ReadAllText($shelf) } else { '' }
    Check "${there}: the shelf took the file" ($kept.Contains([IO.Path]::GetFileName($now))) "not on the shelf"
    Check "${there}: the file itself is untouched" ((Test-Path $now) -and (Get-FileHash $now).Hash -eq $sum) ""
    [M]::Line([int]($cx + 200 * $k), [int](600 * $k), 6); Start-Sleep -Milliseconds 1500
    Check "${there}: it closes when the cursor leaves" (-not (Mine $cx $mid)) ""
    if ($mode -eq 'always') { $fresh = (Get-Item $file).LastWriteTime = [DateTime]::Now; Start-Sleep -Milliseconds 200 }
  }
} finally {
  if ($down) { [M]::Up() }
  [void][M]::SetCursorPos($cursor[0], $cursor[1])
  New-Item -ItemType File -Force -Path $stop | Out-Null
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  # There was none before, or an empty one (or the test had not run): what is on it now is the test's.
  if ($made) { if ($empty) { [IO.File]::WriteAllBytes($shelf, $empty) } elseif (Test-Path $shelf) { Remove-Item -LiteralPath $shelf } }
  if ($source) { [void]$source.WaitForExit(3000) }
  if ($stage) { [void]$stage.WaitForExit(4000) }
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  "config.json and the Off marker restored, the test shelf gone; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "file-drag: $fails FAIL"; exit 1 } else { "file-drag: all PASS" }
