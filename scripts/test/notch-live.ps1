<#
  notch-live.ps1: the notch in the running app, over our own test stage
  (debug builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\notch-live.ps1 [-Out <folder for shots>] [-Bin target\debug]

  Only the Notch module is on, so nothing here goes near the taskbar; the app
  also runs with --dev-dry-apply. Checks: its window and shadow exist and
  nothing else; clicks inside the shape are its own and clicks right beside it
  reach the window below, closed and open; it never takes the focus; a window
  below hides the smart notch; resting at the top centre brings it out and
  opens it, leaving closes it; what reading notifications would give (the
  number only, never a text); and Off leaves nothing. The cursor is moved on
  our stage for about 3 seconds and put back. Shots are taken only when no
  foreign window is above the stage. config.json and the Off marker are
  written back byte for byte. Burst: under 2 minutes.

  -Rest (attached): instead of all that, "hello" at the start, shrinking to the
  eyes after the shortest wait (30 s), and the cursor bringing it back at once.
#>
param([string]$Out = '', [string]$Bin = "target\debug", [string]$Style = 'attached', [string]$Layout = 'own', [string]$Mode = 'dark', [string]$Look = 'dark', [int]$Measure = 0, [switch]$Rest)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class N {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  public static int[] Cursor() { P p; GetCursorPos(out p); return new[] { p.x, p.y }; }
  public static uint PidAt(int x, int y) { P p; p.x = x; p.y = y; uint q; GetWindowThreadProcessId(GetAncestor(WindowFromPoint(p), 2), out q); return q; }  // the web view inside is another process: its top window counts
  static string Name(IntPtr h, bool cls) { var s = new StringBuilder(128); if (cls) GetClassNameW(h, s, 128); else GetWindowTextW(h, s, 128); return s.ToString(); }
  // Windows of a process by class ("" = any): {left, top, width, height, visible}
  public static List<int[]> Of(uint pid, string cls) {
    var o = new List<int[]>();
    EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if (q != pid || (cls != "" && Name(h, true) != cls)) return true;
      R r; GetWindowRect(h, out r); o.Add(new[] { r.l, r.t, r.r - r.l, r.b - r.t, IsWindowVisible(h) ? 1 : 0 }); return true; }, IntPtr.Zero);
    return o;
  }
  // Visible windows above the stage that are neither ours nor the stage's.
  public static bool Clean(uint ours, uint stage, int[] c) {
    bool clean = true, done = false;
    EnumWindows((h, l) => { if (done) return false; uint q; GetWindowThreadProcessId(h, out q);
      if (q == stage && Name(h, false) == "UI System test stage") { done = true; return false; }
      int v; if (!IsWindowVisible(h) || q == ours || (DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0)) return true;
      R r; GetWindowRect(h, out r); if (r.r - r.l > 1 && r.b - r.t > 1 && r.l < c[0] + c[2] && r.r > c[0] && r.t < c[1] + c[3] && r.b > c[1]) clean = false; return true; }, IntPtr.Zero);
    return done && clean;
  }
}
'@
[void][N]::SetProcessDPIAware()
# Only while nobody uses the PC: their windows and mouse would be in the way.
$quiet = [DateTime]::Now.AddSeconds(600)
while ([N]::Idle() -lt 20000 -and [DateTime]::Now -lt $quiet) { Start-Sleep -Milliseconds 500 }
if ([N]::Idle() -lt 20000) { "notch-live: SKIP (the PC is in use)"; exit 2 }
# Asked again: the owner may have started the app during the wait.
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$fails = 0; $t0 = [DateTime]::Now
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Patch($json) { Start-Process $app -ArgumentList '--dev-config-patch', ('"' + ($json -replace '"', '\"') + '"') -Wait }
function Hold($what) { Start-Process $app -ArgumentList '--dev-notch', $what -Wait }
function State {
  $from = (Get-Item $log).Length
  Start-Process $app -ArgumentList '--dev-modules-state' -Wait
  $end = [DateTime]::Now.AddSeconds(5)
  while ([DateTime]::Now -lt $end) {
    $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
    $line = ($txt -split "`n") | Where-Object { $_ -like '*dev modules state *' } | Select-Object -Last 1
    if ($line) { return ($line -replace '^.*dev modules state ', '') | ConvertFrom-Json }
    Start-Sleep -Milliseconds 200
  }
  throw "no state line"
}
function Grab($rect) {
  $bmp = New-Object System.Drawing.Bitmap $rect[2], $rect[3]
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($rect[0], $rect[1], 0, 0, $bmp.Size); $g.Dispose(); $bmp
}
function Shot($name) {
  if (-not $Out) { return }
  if (-not [N]::Clean([uint32]$p.Id, [uint32]$stage.Id, $area)) { "  SKIP shot $name (another window is above the stage)"; return }
  $b = Grab $area; $f = Join-Path $Out "$name.png"; $b.Save($f, [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); "  shot $f"
}
if ($Out) { New-Item -ItemType Directory -Force -Path $Out | Out-Null }

$p = $null
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
$cursor = [N]::Cursor()
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$off = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $off[$m] = @{ enabled = $false } }
$off.notch = @{ enabled = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = $Mode }; notch = @{ hello = [bool]$Rest; shrink = @{ on = [bool]$Rest; after = 30 }; idle = 'always'; style = $Style; layout = $Layout; look = $Look; face = @{ on = $true }; songSign = $false; mac = @{ hello = $false; closed = 'time' }; messages = @{ song = $false; battery = $false } } } }
$middle = [int]([System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width / 2)
$stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '110', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
try {
  Start-Sleep -Seconds 3
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8))
  Remove-Item $marker
  if ($Rest) { [void][N]::SetCursorPos($middle, 600) }
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  if ($Rest) {
    # Closed: 74 px to each side and 30 high. The word: 66 and 44. Small: 27 and 22 or so.
    function Mine($x, $y) { [N]::PidAt($middle + $x, $y) -eq $p.Id }
    function Within($ms, [scriptblock]$is) { $sw = [Diagnostics.Stopwatch]::StartNew(); while ($sw.ElapsedMilliseconds -lt $ms) { if (& $is) { return [int]$sw.ElapsedMilliseconds }; Start-Sleep -Milliseconds 15 }; -1 }
    Check "hello: the notch grows for the word" ((Within 15000 { (Mine 0 39) -and -not (Mine 0 60) }) -ge 0) ""
    Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
    Check "hello: closed again after it" ((Within 8000 { -not (Mine 0 39) -and (Mine 66 12) }) -ge 0) ""
    Check "still its full size while the wait runs" ((Within 20000 { -not (Mine 66 12) }) -lt 0) ""
    Check "then only the eyes" ((Within 20000 { -not (Mine 66 12) -and (Mine 0 10) }) -ge 0) ""
    Start-Sleep -Milliseconds 500; $fg = [N]::GetForegroundWindow()
    [void][N]::SetCursorPos($middle, 10); [void][N]::SetCursorPos($middle + 2, 11)
    $ms = Within 1500 { Mine 66 12 }
    Check "the cursor brings it back at once ($ms ms)" ($ms -ge 0 -and $ms -lt 400) ""
    Check "the focus never moved" ([N]::GetForegroundWindow() -eq $fg) ""
    [void][N]::SetCursorPos($middle, 600)
    exit $fails
  }
  Start-Sleep -Seconds 4
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  Start-Sleep -Milliseconds 700
  $st = State
  $n0 = @($st.windows | Where-Object { $_ -like 'notch-*' })
  Check "only notch windows" ($n0.Count -ge 1 -and $n0.Count -eq @($st.windows).Count) "$($st.windows -join ' ')"
  Check "taskbar left alone" (-not $st.applied) ""
  $sh = @([N]::Of([uint32]$p.Id, "DreamUiShadow"))
  Check "one shadow window each" ($sh.Count -eq $n0.Count) "$($sh.Count)"
  # The main monitor's: its left edge is on it.
  $w = $sh | Where-Object { $_[0] -ge 0 -and $_[1] -eq 0 -and $_[2] -gt 100 } | Select-Object -First 1
  if (-not $w) { throw "the shadow window is not in place" }
  # The named list needs more width (lib/notch.ts, MORE).
  $more = if ($Layout -eq 'list') { 144 } else { 0 }
  $k = $w[2] / ($more + $(if ($Style -eq 'mac') { 848.0 } else { 648.0 })); $cx = $w[0] + $w[2] / 2
  "  scale $k, window $($w -join ',')"
  $wide0 = 340 + $more / 2
  $area = @([int]($cx - $wide0 * $k), 0, [int](2 * $wide0 * $k), [int](330 * $k))
  $gap = if ($Style -in 'floating', 'deck', 'bead') { 8 } else { 0 }
  # Half as wide as it is open, as high as it is open, and as it is closed.
  # (lib/notch.ts, shapeFor, at the sizes it has at first; 16 px further is beside it.)
  $half, $deep, $low = switch ($Style) {
    'mac' { 340, 282, 40 } 'side' { 322, 250, 30 } 'deck' { 280, 264, 30 } 'bead' { 280, 256, 34 } default { 280, 250, 30 }
  }
  $half += $more / 2
  function At($x, $y) { [N]::PidAt([int]($cx + $x * $k), [int]($y * $k)) }
  # Who answered, in words: ours, the stage, or the name of a program above it.
  function Who($q) { if ($q -eq $p.Id) { 'ours' } elseif ($q -eq $stage.Id) { 'stage' } else { "$((Get-Process -Id $q -ErrorAction SilentlyContinue).ProcessName)" } }
  # The cursor away from the notch, wherever it was.
  [void][N]::SetCursorPos([int]$cx, [int](600 * $k)); Start-Sleep -Milliseconds 600
  $fg = [N]::GetForegroundWindow()
  Hold 'closed'; Start-Sleep -Milliseconds 700
  Check "closed: clicks on it are its own" ((At 0 ($gap + 15)) -eq $p.Id) "pid $(At 0 ($gap + 15))"
  Check "closed: clicks beside it go through" ((At 130 15) -eq $stage.Id -and (At -130 15) -eq $stage.Id -and (At 0 ($gap + $low + 6)) -eq $stage.Id) "$(Who (At 130 15)) $(Who (At -130 15)) $(Who (At 0 ($gap + $low + 6)))"
  Shot "closed"
  # Opening, picture by picture (as fast as the screen can be copied).
  if ($Out -and [N]::Clean([uint32]$p.Id, [uint32]$stage.Id, $area)) {
    Start-Process $app -ArgumentList '--dev-notch', 'open:calendar'
    $shots = New-Object System.Collections.ArrayList; $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt 1600) { [void]$shots.Add(@($sw.ElapsedMilliseconds, (Grab $area))) }
    foreach ($s in $shots) { $s[1].Save((Join-Path $Out ("open-{0:d4}.png" -f [int]$s[0])), [System.Drawing.Imaging.ImageFormat]::Png); $s[1].Dispose() }
    "  $($shots.Count) pictures of the opening"
  } else { Hold 'open:calendar' }
  Start-Sleep -Milliseconds 900
  Check "open: clicks on it are its own" ((At 0 130) -eq $p.Id -and (At 270 ($gap + 60)) -eq $p.Id) "$(At 0 130) $(At 270 60)"
  Check "open: clicks beside it go through, the shadow too" ((At ($half + 16) 130) -eq $stage.Id -and (At (-$half - 16) 130) -eq $stage.Id -and (At 0 ($gap + $deep + 16)) -eq $stage.Id) "$(Who (At ($half + 16) 130)) $(Who (At (-$half - 16) 130)) $(Who (At 0 ($gap + $deep + 16)))"
  # Pages that show nothing of the person's (no songs, recent files or apps).
  foreach ($t in 'timers', 'tools', 'notes', 'clipboard', 'weather', 'screentime') { Hold "open:$t"; Start-Sleep -Milliseconds 450; Shot $t }
  # The others are only opened, one after the other: none may fail.
  $from = (Get-Item $log).Length
  foreach ($t in 'music', 'search', 'shelf', 'system', 'launch', 'desktops', 'alerts', 'controls') { Hold "open:$t"; Start-Sleep -Milliseconds 350 }
  $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
  Check "every page opens without an error" ($txt -notmatch '(?i)error|panick') (($txt -split "`n") | Where-Object { $_ -match '(?i)error|panick' } | Select-Object -First 1)
  Check "the focus never moved" ([N]::GetForegroundWindow() -eq $fg) ""
  Hold 'off'; Start-Sleep -Milliseconds 700
  # A message made here: the badge, the words, the badge again, then as before.
  Start-Process $app -ArgumentList '--dev-notch', 'say'
  $shots = New-Object System.Collections.ArrayList; $sw = [Diagnostics.Stopwatch]::StartNew(); $wide = -1; $small = -1
  $film = $Out -and [N]::Clean([uint32]$p.Id, [uint32]$stage.Id, $area)
  while ($sw.ElapsedMilliseconds -lt 7000 -and $small -lt 0) {
    $big = (At 170 ($gap + 20)) -eq $p.Id
    if ($big -and $wide -lt 0) { $wide = $sw.ElapsedMilliseconds }
    if (-not $big -and $wide -ge 0) { $small = $sw.ElapsedMilliseconds }
    if ($film -and ($wide -lt 0 -or $sw.ElapsedMilliseconds - $wide -lt 500 -or $sw.ElapsedMilliseconds - $wide -gt 3800)) { [void]$shots.Add(@($sw.ElapsedMilliseconds, (Grab $area))) } else { Start-Sleep -Milliseconds 25 }
  }
  $end = $sw.ElapsedMilliseconds + 1100
  while ($film -and $sw.ElapsedMilliseconds -lt $end) { [void]$shots.Add(@($sw.ElapsedMilliseconds, (Grab $area))) }
  foreach ($q in $shots) { $q[1].Save((Join-Path $Out ("say-{0:d4}.png" -f [int]$q[0])), [System.Drawing.Imaging.ImageFormat]::Png); $q[1].Dispose() }
  Check "a message widens to its words, and is small again" ($wide -ge 0 -and $small - $wide -gt 3500 -and $small - $wide -lt 5000) "wide at $wide, small at $small ms"
  # What the closed notch costs while nothing happens (scripts\perf\measure.ps1).
  if ($Measure) { & (Join-Path $here '..\perf\measure.ps1') -AppPid $p.Id -Seconds $Measure -Label "notch closed, idle" }
  # A window (the stage) reaches its place: the smart notch goes, its zone stays.
  Patch '{"overrides":{"notch":{"idle":"smart"}}}'; Start-Sleep -Milliseconds 900
  Check "smart: hides from a window" ((At 0 ($gap + 15)) -eq $stage.Id) "pid $(At 0 ($gap + 15))"
  Check "smart: the top centre is watched" ([bool](@((State).edges) | Where-Object { $_ -eq 'notch-0:notch' })) "$(@((State).edges) -join ' ')"
  [void][N]::SetCursorPos([int]$cx, 3)
  Start-Sleep -Milliseconds 250
  $q = At 0 130; $qc = [N]::Cursor()
  Check "a quick pass does nothing" ($q -eq $stage.Id) "pid $q, ours $($p.Id), stage $($stage.Id), cursor $($qc -join ',') of $([int]$cx),3"
  Start-Sleep -Milliseconds 1200
  Check "resting there opens it" ((At 0 130) -eq $p.Id) "pid $(At 0 130)"
  [void][N]::SetCursorPos([int]$cx, [int](500 * $k))
  Start-Sleep -Milliseconds 1100
  Check "leaving closes and hides it" ((At 0 130) -eq $stage.Id -and (At 0 ($gap + 15)) -eq $stage.Id) ""
  [void][N]::SetCursorPos($cursor[0], $cursor[1])
  # Reading notifications: does Windows let this app, and how many are there?
  Patch '{"general":{"readNotifications":true}}'; Start-Sleep -Milliseconds 2500
  "  INFO notifications (access, how many): $((State).notices)"
  Patch '{"general":{"readNotifications":false}}'; Start-Sleep -Milliseconds 900
  Check "consent taken back: nothing is kept" ((State).notices -eq '(Off, 0)') "$((State).notices)"
  Patch '{"modules":{"notch":{"enabled":false}}}'; Start-Sleep -Milliseconds 1300
  $st = State
  Check "off: no window, no shadow, no watched edge" (-not @($st.windows).Count -and -not @([N]::Of([uint32]$p.Id, "DreamUiShadow")).Count -and -not @($st.edges).Count) "$($st.windows -join ' ') / $(@([N]::Of([uint32]$p.Id, 'DreamUiShadow')).Count) / $($st.edges -join ' ')"
} finally {
  [void][N]::SetCursorPos($cursor[0], $cursor[1])
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  New-Item -ItemType File -Force -Path $stop | Out-Null
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  Start-Sleep -Milliseconds 600
  Remove-Item $stop -ErrorAction SilentlyContinue
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "notch-live: $fails FAIL"; exit 1 } else { "notch-live: all PASS" }
