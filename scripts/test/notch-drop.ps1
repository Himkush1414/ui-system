<#
  notch-drop.ps1: dragging out of the open notch, for real (debug builds).

    powershell -ExecutionPolicy Bypass -File scripts\test\notch-drop.ps1 [-Apps] [-Bin target\debug]

  Three items made by the test (a text, a picture, a file in the temp folder)
  go straight into the notch's memory; the person's clipboard is never read or
  written. Each is dragged into a window of our own that reports what arrives.
  With -Apps the text is also dropped into a Notepad and the picture into a
  Paint that this test starts itself, and only if neither is running.
  Our own stage covers the screen behind it all, and nothing is pressed or let
  go unless a window of this test is under the cursor. The mouse is used for a
  few seconds, only when the PC has rested for 20 seconds, and put back. config.json and the Off marker are written back byte for byte.
#>
param([switch]$Apps, [string]$Bin = "target\debug", [string]$Out = '')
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
  // Pressed only on our own notch, let go only over `to`. If anything else is
  // there by then, the drag goes back to the notch and ends there.
  public static bool Drag(int x0, int y0, int x1, int y1, uint from, uint to) {
    if (PidAt(x1, y1) != to || PidAt(x0, y0) != from) return false;
    Go(x0, y0); System.Threading.Thread.Sleep(180);
    if (PidAt(x0, y0) != from) return false; mouse_event(2, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(90);
    for (int i = 1; i <= 8; i++) Go(x0 + i * 2, y0 + i * 2);
    System.Threading.Thread.Sleep(260);
    for (int i = 1; i <= 24; i++) Go(x0 + (x1 - x0) * i / 24, y0 + (y1 - y0) * i / 24);
    System.Threading.Thread.Sleep(220);
    bool right = PidAt(x1, y1) == to;
    if (!right) for (int i = 23; i >= 0; i--) Go(x0 + (x1 - x0) * i / 24, y0 + (y1 - y0) * i / 24);
    mouse_event(4, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(500);
    return right;
  }
}
'@
[void][M]::SetProcessDPIAware()
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
$tag = "dream-ui-drop-$PID"
$tmp = Join-Path $env:TEMP $tag; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$file = Join-Path $tmp "Test file.txt"; [IO.File]::WriteAllText($file, "made by the test")
$result = Join-Path $tmp "got.txt"; $stop = Join-Path $tmp "stop"
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$snips = Join-Path $dir "notch\snippets.bin"; $hadSnips = Test-Path $snips
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$off = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $off[$m] = @{ enabled = $false } }
$off.notch = @{ enabled = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = @{ hello = $false; idle = 'always'; clipboard = @{ on = $true }; messages = @{ song = $false; battery = $false } } } }
$p = $null; $target = $null; $stage = $null; $stageStop = Join-Path $env:TEMP "uis-stage-stop-$PID"; $mine = @()
$cursor = [M]::Cursor()
$dropText = "Dropped by the Dream UI test $([char]0x2013) $([char]0xE9)$([char]0x20AC)"
# Only while the person is not using the mouse or keyboard.
$end = [DateTime]::Now.AddSeconds(240)
while ([M]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([M]::Idle() -lt 20000) { "notch-drop: SKIP (the PC is in use)"; exit 2 }
# Asked again: the owner may have started the app during the wait.
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
try {
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '110', '-StopFile', ('"' + $stageStop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8)); Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  $w = [M]::Rect([M]::Find([uint32]$p.Id, "DreamUiShadow", ""))
  $k = $w[2] / 648.0; $cx = $w[0] + $w[2] / 2
  Start-Process $app -ArgumentList '--dev-clip', ('"' + $file + '"') -Wait
  Start-Process $app -ArgumentList '--dev-notch', 'open:clipboard' -Wait
  $tx = [int]($cx - 210); $ty = [int](330 * $k)
  $target = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'drop-target.ps1') + '"'), '-X', $tx, '-Y', $ty, '-Result', ('"' + $result + '"'), '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 2
  $cardY = [int](150 * $k); $dx = $tx + 210; $dy = $ty + 150
  if ([M]::PidAt($dx, $dy) -ne $target.Id -or [M]::PidAt([int]($cx - 900 * $k), 500) -ne $stage.Id) { throw "the test's own windows are not in place: nothing is dragged" }
  if ($Out) { $b = New-Object System.Drawing.Bitmap ([int](600 * $k)), ([int](280 * $k)); $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen([int]($cx - 300 * $k), 0, 0, 0, $b.Size); $b.Save($Out); $g.Dispose(); $b.Dispose() }
  $cards = @{ text = -191; file = -36; image = 119 }
  $fg = [M]::GetForegroundWindow()
  function Got { if (Test-Path $result) { @(Get-Content -LiteralPath $result -Encoding UTF8 | ForEach-Object { $_ | ConvertFrom-Json }) } else { @() } }
  foreach ($what in 'text', 'file', 'image') {
    if ([M]::PidAt([int]($cx + $cards[$what] * $k), $cardY) -ne $p.Id) { Check "$what card is there" $false ""; continue }
    if (-not [M]::Drag([int]($cx + $cards[$what] * $k), $cardY, $dx, $dy, $p.Id, $target.Id)) { Check "$what is dragged" $false "a window was in the way; stopped"; break }
    $got = @(Got)
    $g = $got[-1]
    switch ($what) {
      'text' { Check "text arrives as text" ($got.Count -eq 1 -and $g.text -ceq $dropText) "$($got.Count): $($g.text)" }
      'file' { Check "a file arrives as that file" ($got.Count -eq 2 -and @($g.files)[0] -eq $file) "$($got.Count): $($g.files)" }
      'image' { Check "a picture arrives as a picture, and as a file for apps that want one" ($got.Count -eq 3 -and $g.dib -gt 40000 -and $g.exist -eq 1) "$($got.Count): dib $($g.dib), files $($g.files)" }
    }
  }
  Check "the original file is still there" ((Get-Content $file) -eq "made by the test") ""
  if ($Apps -and -not @(Get-Process Notepad, mspaint -ErrorAction SilentlyContinue).Count) {
    New-Item -ItemType File -Path $stop | Out-Null; Start-Sleep -Milliseconds 800; Remove-Item $stop
    $txt = Join-Path $tmp "$tag.txt"; [IO.File]::WriteAllText($txt, "")
    Start-Process notepad.exe -ArgumentList ('"' + $txt + '"'); Start-Sleep -Seconds 3
    $h = [M]::Find(0, "", $tag)
    if ($h -ne [IntPtr]::Zero) {
      $mine += [M]::PidOf($h)
      [void][M]::SetWindowPos($h, [IntPtr]::Zero, $tx - 200, $ty, 820, 460, 0x40); Start-Sleep -Milliseconds 700
      Start-Process $app -ArgumentList '--dev-notch', 'open:clipboard' -Wait
      if ([M]::PidAt($dx, $ty + 260) -eq $mine[-1]) {
        [void][M]::Drag([int]($cx + $cards.text * $k), $cardY, $dx, $ty + 260, $p.Id, $mine[-1])
        if ([M]::PidOf([M]::GetForegroundWindow()) -ne $mine[-1]) { [void][M]::SetCursorPos($dx, $ty + 260) }
        Add-Type -AssemblyName System.Windows.Forms
        if ([M]::PidOf([M]::GetForegroundWindow()) -eq $mine[-1]) { [System.Windows.Forms.SendKeys]::SendWait('^s'); Start-Sleep -Milliseconds 900 }
        $said = [IO.File]::ReadAllText($txt)
        Check "Notepad took the text" ($said.Trim() -ceq $dropText) "'$said'"
        if ([M]::PidOf([M]::GetForegroundWindow()) -eq $mine[-1]) { [System.Windows.Forms.SendKeys]::SendWait('^w'); Start-Sleep -Milliseconds 700 }
      } else { "  SKIP Notepad (something is above it)" }
    } else { "  SKIP Notepad (its window was not found)" }
    $paint = Start-Process mspaint.exe -PassThru; Start-Sleep -Seconds 4
    $h = [M]::GetForegroundWindow(); $pp = Get-Process -Id ([M]::PidOf($h)) -ErrorAction SilentlyContinue
    if ($pp -and $pp.ProcessName -eq 'mspaint') {
      $mine += $pp.Id
      [void][M]::SetWindowPos($h, [IntPtr]::Zero, $tx - 200, $ty, 1000, 640, 0x40); Start-Sleep -Milliseconds 900
      Start-Process $app -ArgumentList '--dev-notch', 'open:clipboard' -Wait
      [void][M]::Drag([int]($cx + $cards.image * $k), $cardY, $dx + 100, $ty + 420, $p.Id, $pp.Id); Start-Sleep -Milliseconds 900
      $b = New-Object System.Drawing.Bitmap 1000, 640; $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($tx - 200, $ty, 0, 0, $b.Size)
      $red = 0; $blue = 0; for ($x = 0; $x -lt 1000; $x += 6) { for ($y = 150; $y -lt 640; $y += 6) { $q = $b.GetPixel($x, $y); if ([Math]::Abs($q.R - 230) + [Math]::Abs($q.G - 60) + [Math]::Abs($q.B - 60) -lt 24) { $red++ } elseif ([Math]::Abs($q.R - 40) + [Math]::Abs($q.G - 90) + [Math]::Abs($q.B - 220) -lt 24) { $blue++ } } }
      if ($Out) { $b.Save(($Out -replace '\.png$', '-paint.png')) }; $g.Dispose(); $b.Dispose()
      Check "Paint took the picture" ($red -gt 40 -and $blue -gt 40) "red $red, blue $blue"
    } else { "  SKIP Paint (it did not come to the front)" }
  } elseif ($Apps) { "  SKIP Notepad and Paint: one is already open, and it is not ours" }
} finally {
  [void][M]::SetCursorPos($cursor[0], $cursor[1])
  New-Item -ItemType File -Force -Path $stop, $stageStop | Out-Null
  foreach ($q in $mine) { Stop-Process -Id $q -Force -ErrorAction SilentlyContinue }
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  if (-not $hadSnips -and (Test-Path $snips)) { "  note: snippets.bin was made by the test"; Remove-Item -LiteralPath $snips }
  if ($target) { [void]$target.WaitForExit(3000) }
  if ($stage) { [void]$stage.WaitForExit(4000) }
  Remove-Item -LiteralPath $stageStop -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
if ($fails) { "notch-drop: $fails FAIL"; exit 1 } else { "notch-drop: all PASS" }
