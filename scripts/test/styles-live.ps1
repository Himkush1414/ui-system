<#
  styles-live.ps1: every notch type and every dock style in the running app,
  over our own stage, and the notch's brightness slider (debug builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\styles-live.ps1 [-Out <folder for shots>] [-Bright] [-Bin target\debug] [-Part notch,dock,grid,wings,side] [-Styles full] [-Docks window,pro]

  The Dock keeps the taskbar and the app runs with --dev-dry-apply. Checks for
  each notch type: closed and open it is its own window, what is beside it is
  not, and the focus stays where it was. For each dock style: its icons can be
  reached. -Bright: one press on the brightness slider beside where it stands
  (a few percent at most), read back from the display, then the exact old value
  is set again. Shots of the dock may show icons of apps that run: keep them on
  this PC. The app grid: open it has the screen, a click beside it closes it, and
  the window that was in use is in use again. config.json and the Off marker are written back byte for byte.
#>
param([string]$Bin = "target\debug", [string]$Out = '', [switch]$Bright, [int]$WaitSeconds = 200, [int]$BrightY = 137, [string[]]$Part = @("notch", "dock"), [string]$Back = '', [switch]$Lens, [string[]]$Styles = @("attached", "floating", "side", "deck", "bead", "mac", "full"), [string[]]$Docks = @())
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
  // What is there, for a check that failed: its class and program, never its title.
  public static string Who(int x, int y) { P p; p.x = x; p.y = y; IntPtr h = GetAncestor(WindowFromPoint(p), 2); var s = new StringBuilder(128); GetClassNameW(h, s, 128); uint q; GetWindowThreadProcessId(h, out q); string n = "?"; try { n = System.Diagnostics.Process.GetProcessById((int)q).ProcessName; } catch {} return s + " of " + n; }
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
  public static void Wheel(int d) { mouse_event(0x800, 0, 0, unchecked((uint)d), IntPtr.Zero); }
  public static bool Picture() { IntPtr h = IntPtr.Zero; while ((h = FindWindowExW(IntPtr.Zero, h, "SysDragImage", null)) != IntPtr.Zero) if (IsWindowVisible(h)) return true; return false; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string n);
}
'@
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class DDC {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PM { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(long p, uint f);
  [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] PM[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PM[] a);
  [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint lo, out uint cur, out uint hi);
  [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
  // {lowest, now, highest} of the main display; null: not readable. set >= 0: sets it.
  public static int[] Level(int set) { var a = new PM[1]; if (!GetPhysicalMonitorsFromHMONITOR(MonitorFromPoint(0, 1), 1, a)) return null;
    try { if (set >= 0) SetMonitorBrightness(a[0].h, (uint)set); uint l, c, h; return GetMonitorBrightness(a[0].h, out l, out c, out h) ? new[] { (int)l, (int)c, (int)h } : null; } finally { DestroyPhysicalMonitors(1, a); } }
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
if ($Out) { $Out = (New-Item -ItemType Directory -Force -Path $Out).FullName }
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
function Patch($json) { Start-Process $app -ArgumentList '--dev-config-patch', ('"' + ($json -replace '"', '\"') + '"') -Wait; Start-Sleep -Milliseconds 900 }
$off.dock = @{ enabled = $true; replaceTaskbar = $false }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; pinned = @(@{ key = 'notepad'; name = 'Notepad'; target = 'notepad.exe'; icon = 'C:\Windows\notepad.exe' }); general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = @{ hello = $false; idle = 'always'; face = @{ on = $true }; messages = @{ song = $false; battery = $false } } } }
$p = $null; $stage = $null; $stop = Join-Path $env:TEMP "uis-stage-stop-$PID"; $cursor = [M]::Cursor(); $was = $null
try {
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '110', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8)); Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Tell '--dev-confirm' 'keep'; Start-Sleep -Milliseconds 700
  Tell '--dev-uncover' 'on'; Start-Sleep -Milliseconds 900
  $w = [M]::Rect([M]::Find([uint32]$p.Id, "DreamUiShadow", "")); $k = $w[2] / 648.0; $cx = [int]($w[0] + $w[2] / 2)
  Add-Type -AssemblyName System.Windows.Forms; $b = [System.Windows.Forms.Screen]::PrimaryScreen; $foot = $b.WorkingArea.Bottom; $W0 = $b.Bounds.Width
  [void][M]::SetCursorPos($cx, [int](600 * $k)); Start-Sleep -Milliseconds 500
  $fg = [M]::GetForegroundWindow()
  function Mine($x, $y) { [M]::PidAt([int]($cx + $x * $k), [int]($y * $k)) -eq $p.Id }
  if ($Back) { Patch ('{"overrides":{"notch":{"paint":{"back":"' + $Back + '","shut":"same","lens":' + "$Lens".ToLower() + '}}}}') }
  if ($Part -contains 'notch') { foreach ($s in $Styles) {
    Patch ('{"overrides":{"notch":{"style":"' + $s + '"}}}')
    $half = @{ attached = 280; floating = 280; side = 322; deck = 280; bead = 280; mac = 340; full = 380; drop = 280; prism = 352 }[$s]; $y = if ($s -in 'attached', 'side', 'mac', 'full', 'drop') { 15 } else { 24 }; $past = if ($s -eq 'full') { 200 } else { 170 }
    Tell '--dev-notch' 'closed'; Start-Sleep -Milliseconds 600
    Check "$s closed: its own, and only as wide as it is" ((Mine 0 $y) -and -not (Mine $past $y) -and -not (Mine 0 62)) "$(Mine 0 $y) $(Mine $past $y) $(Mine 0 62)"
    Shot "notch-$s-closed" ([int]($cx - 200 * $k)) 0 ([int](400 * $k)) ([int](70 * $k))
    Tell '--dev-notch' 'open:timers'; Start-Sleep -Milliseconds 900
    Check "$s open: its own, beside it not" ((Mine 0 130) -and (Mine ($half - 12) 130) -and -not (Mine ($half + 16) 130) -and -not (Mine 0 296)) "$(Mine 0 130) $(Mine ($half - 12) 130) $(Mine ($half + 16) 130) $(Mine 0 296)"
    Shot "notch-$s-open" ([int]($cx - 480 * $k)) 0 ([int](960 * $k)) ([int](320 * $k))
  }
  Check "the focus never moved" ([M]::GetForegroundWindow() -eq $fg) "" }
  if ($Bright) {
    $was = [DDC]::Level(-1)
    if (-not $was) { "  SKIP brightness (this display cannot be read)" } else {
      Patch '{"overrides":{"notch":{"style":"attached"}}}'
      Tell '--dev-notch' 'open:controls'; Start-Sleep -Milliseconds 2200
      $pc = 100 * ($was[1] - $was[0]) / ($was[2] - $was[0]); $to = if ($pc -gt 60) { $pc - 3 } else { $pc + 3 }
      Shot "brightness-before" ([int]($cx - 340 * $k)) 0 ([int](680 * $k)) ([int](330 * $k))
      Check "looking changed nothing" (([DDC]::Level(-1))[1] -eq $was[1]) ""
      # The slider's line: 197 px wide from 64 px inside the notch (Doing.tsx).
      $bx = [int]($cx + (-280 + 64 + 7 + 183 * $to / 100) * $k); $by = [int]($BrightY * $k)
      if ([M]::PidAt($bx, $by) -eq $p.Id) {
        # The wheel over it must change nothing; a press on it must.
        [void][M]::SetCursorPos($bx, $by); Start-Sleep -Milliseconds 200; [M]::Wheel(-240); Start-Sleep -Milliseconds 1200
        Check "the wheel over the slider changes nothing" (([DDC]::Level(-1))[1] -eq $was[1]) "$(([DDC]::Level(-1))[1])"
        Tell '--dev-notch' 'open:controls'; Start-Sleep -Milliseconds 900
        [M]::Down(); Start-Sleep -Milliseconds 60; [M]::Up(); Start-Sleep -Milliseconds 1800
        $now = [DDC]::Level(-1); $npc = 100 * ($now[1] - $now[0]) / ($now[2] - $now[0])
        Check "a press on it sets it" ([Math]::Abs($npc - $to) -le 3 -and $now[1] -ne $was[1]) "wanted $to, is $npc, was $pc"
        "  brightness was $pc %, pressed at $to %, display says $npc %"
        Shot "brightness-after" ([int]($cx - 340 * $k)) 0 ([int](680 * $k)) ([int](330 * $k))
      } else { Check "the slider is there" $false "" }
    }
  }
  Tell '--dev-notch' 'off'
  [void][M]::SetCursorPos($cx, [int](600 * $k))
  if ($Part -contains 'wings') {
    Patch '{"modules":{"statusWings":{"enabled":true},"dock":{"enabled":false}},"overrides":{"wings":{"show":"auto"}}}'
    # Going out from the notch: it, a gap that lets clicks through, the pill, nothing.
    function Runs([int]$dir, $y) { $o = ''; for ($x = 0; $x -le 460; $x += 3) { $m = if (Mine ($dir * $x) $y) { 'o' } else { '-' }; if (-not $o.EndsWith($m)) { $o += $m } }; $o }
    foreach ($s in $Styles) {
      Patch ('{"overrides":{"notch":{"style":"' + $s + '"}}}')
      Tell '--dev-notch' 'closed'; Start-Sleep -Milliseconds 900
      $y = if ($s -in 'attached', 'side', 'mac', 'full', 'drop') { 15 } else { 24 }
      Check "wings, ${s}: a pill on each side, clicks go through beside them" ((Runs 1 $y) -eq 'o-o-' -and (Runs (-1) $y) -eq 'o-o-') "$(Runs 1 $y) $(Runs (-1) $y)"
      Shot "wings-$s" ([int]($cx - 480 * $k)) 0 ([int](960 * $k)) ([int](60 * $k))
    }
    Tell '--dev-notch' 'open:timers'; Start-Sleep -Milliseconds 1100
    Check "wings: gone while the notch is open" ((Runs 1 15) -eq 'o-' -and (Runs (-1) 15) -eq 'o-') "$(Runs 1 15) $(Runs (-1) 15)"
    Tell '--dev-notch' 'off'
    Patch '{"modules":{"statusWings":{"enabled":false}}}'
    Check "wings: the focus never moved" ([M]::GetForegroundWindow() -eq $fg) ""
  }
  if ($Part -contains 'side') {
    Patch '{"modules":{"sidePanel":{"enabled":true},"dock":{"enabled":false}}}'
    $h0 = $b.Bounds.Height
    foreach ($e in 'right', 'left') {
      Patch ('{"overrides":{"side":{"edge":"' + $e + '"}}}'); Start-Sleep -Milliseconds 500
      # d: distance from that edge, v: from the middle.
      function Own($d, $v) { [M]::PidAt([int]$(if ($e -eq 'right') { $W0 - 1 - $d } else { $d }), [int]($h0 / 2 + $v)) -eq $p.Id }
      Check "side, ${e}: a small dot in the middle only" ((Own 3 0) -and -not (Own (22 * $k) 0) -and -not (Own 3 (60 * $k)) -and -not (Own 3 (-60 * $k))) ""
      Shot "side-$e-rest" ([int]$(if ($e -eq 'right') { $W0 - 200 } else { 0 })) ([int]($h0 / 2 - 100)) 200 200
      Tell '--dev-side' 'open'; Start-Sleep -Milliseconds 1100
      Check "side, ${e}: the panel is there, not in the corners" ((Own (150 * $k) 0) -and -not (Own 3 (-$h0 / 2 + 30)) -and -not (Own 3 ($h0 / 2 - 60)) -and -not (Own (340 * $k) 0)) ""
      Shot "side-$e-open" ([int]$(if ($e -eq 'right') { $W0 - 420 * $k } else { 0 })) ([int]($h0 * 0.08)) ([int](420 * $k)) ([int]($h0 * 0.84))
      Tell '--dev-side' 'close'; Start-Sleep -Milliseconds 900
      Check "side, ${e}: small again" (-not (Own (22 * $k) 0) -and (Own 3 0)) ""
    }
    Patch '{"modules":{"sidePanel":{"enabled":false}}}'
    Check "side: the focus never moved" ([M]::GetForegroundWindow() -eq $fg) ""
  }
  if ($Part -contains 'grid') {
    Patch '{"modules":{"appGrid":{"enabled":true},"dock":{"enabled":false}}}'
    foreach ($mode in 'box', 'full') {
      Patch ('{"overrides":{"appGrid":{"mode":"' + $mode + '"}}}')
      Tell '--dev-app-grid'; Start-Sleep -Milliseconds 2500
      Check "app grid, ${mode}: it is there" ((Mine 0 500) -and [M]::PidOf([M]::GetForegroundWindow()) -eq $p.Id) "$(Mine 0 500)"
      Shot "grid-$mode" 0 0 $W0 $b.Bounds.Height
      # The lowest line of the screen is beside the box, and free of icons in full.
      [void][M]::SetCursorPos([int]($W0 / 2 - 300), $b.Bounds.Height - 60); Start-Sleep -Milliseconds 150
      if ([M]::PidAt([int]($W0 / 2 - 300), $b.Bounds.Height - 60) -eq $p.Id) { [M]::Down(); Start-Sleep -Milliseconds 50; [M]::Up() }
      Start-Sleep -Milliseconds 1200
      Check "app grid, ${mode}: a click beside it closes it" (-not (Mine 0 500)) ""
      Check "app grid, ${mode}: the window before is in use again" ([M]::GetForegroundWindow() -eq $fg) ""
    }
    Patch '{"modules":{"appGrid":{"enabled":false}}}'
    Check "app grid off: no window is left" ([M]::Find([uint32]$p.Id, "", "Dream UI apps") -eq [IntPtr]::Zero) ""
  }
  $auraSaid = @(Select-String -Path (Join-Path $env:LOCALAPPDATA 'UISystem\logs\ui.log') -Pattern 'aura: an icon' -SimpleMatch -ErrorAction SilentlyContinue).Count
  if ($Part -contains 'dock') {
    # A pointer left on the Windows taskbar keeps Windows' own previews open, over
    # everything above it. A move like a hand's, then they go.
    [M]::Line([int]($cx - 40), [int](560 * $k), 6); [M]::Line($cx, [int](600 * $k), 6)
    for ($i = 0; $i -lt 12 -and [M]::Who($cx, $foot - 50) -like 'Xaml* of explorer'; $i++) { Start-Sleep -Milliseconds 400 }
    if ([M]::Who($cx, $foot - 50) -like 'Xaml* of explorer') { "  NOTE Windows' own previews lie over the dock: its clicks cannot be checked now" }
  }
  if ($Part -contains 'dock') { foreach ($mode in 'dark', 'light') {
    foreach ($s in $(if ($Docks.Count) { $Docks } elseif ($mode -eq 'dark') { 'glass', 'shelf', 'attached', 'bar', 'tiles', 'line', 'bare', 'window', 'pro' } else { 'glass', 'shelf', 'window', 'pro' })) {
      Patch ('{"overrides":{"appearance":{"mode":"' + $mode + '"},"dock":{"style":"' + $s + '","mark":"' + $(if ($s -eq 'shelf') { 'line' } else { 'dot' }) + '"}}}')
      $hit = 0; for ($y = $foot - 12; $y -gt $foot - 110; $y -= 6) { if ([M]::PidAt($cx, $y) -eq $p.Id) { $hit++ } }
      if ($mode -eq 'dark') { Check "dock ${s}: it is there and can be clicked" ($hit -ge 5) "$hit places; there: $([M]::Who($cx, $foot - 50)); at $cx, $($foot - 50)" }
      if ($s -eq 'aura') {
        # Clicks tell nothing about pictures: the page says when one is missing.
        Start-Sleep -Milliseconds 900; $said = @(Select-String -Path (Join-Path $env:LOCALAPPDATA 'UISystem\logs\ui.log') -Pattern 'aura: an icon' -SimpleMatch).Count
        Check "dock aura ${mode}: every icon has its picture" ($said -eq $auraSaid) "$($said - $auraSaid) without"
      }
      Shot "dock-$s-$mode" ([int]($W0 / 2 - 700)) ($foot - 170) 1400 170
    }
  } }
} finally {
  if ($was) { $n = [DDC]::Level($was[1]); Start-Sleep -Milliseconds 700; $n = [DDC]::Level(-1); if ($n[1] -ne $was[1]) { "  FAIL brightness is $($n[1]), was $($was[1])"; $fails++ } else { "  brightness is back at $($was[1])" } }
  [void][M]::SetCursorPos($cursor[0], $cursor[1])
  New-Item -ItemType File -Force -Path $stop | Out-Null
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  if ($stage) { [void]$stage.WaitForExit(4000) }
  Remove-Item -LiteralPath $stop -ErrorAction SilentlyContinue
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "styles-live: $fails FAIL"; exit 1 } else { "styles-live: all PASS" }
