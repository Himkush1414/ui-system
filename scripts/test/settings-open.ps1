<#
  settings-open.ps1: how the Settings window appears (debug builds).

    powershell -ExecutionPolicy Bypass -File scripts\test\settings-open.ps1 [-Keep <folder>]

  Its middle is looked at some 40 times a second, over our own stage: how long
  after the click the first of it is there, how long until nothing changes any
  more, and the darkest look on the way (a black frame would tell). No pictures
  are kept unless -Keep names a folder. No clicks, no keys; config.json and the
  Off marker are written back byte for byte. Burst: under a minute.
#>
param([string]$Bin = "target\debug", [string]$Keep = '')
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class N {
  // Average light (0-255) of a small picture, and how different it is from another.
  public static double[] Look(System.Drawing.Bitmap a, byte[] was, byte[] now) {
    var d = a.LockBits(new System.Drawing.Rectangle(0, 0, a.Width, a.Height), System.Drawing.Imaging.ImageLockMode.ReadOnly, System.Drawing.Imaging.PixelFormat.Format32bppRgb);
    Marshal.Copy(d.Scan0, now, 0, now.Length); a.UnlockBits(d);
    double sum = 0, off = 0; int n = 0;
    for (int i = 0; i + 2 < now.Length; i += 4 * 7) { sum += (now[i] + now[i + 1] + now[i + 2]) / 3.0; off += (Math.Abs(now[i] - was[i]) + Math.Abs(now[i + 1] - was[i + 1]) + Math.Abs(now[i + 2] - was[i + 2])) / 3.0; n++; }
    return new[] { sum / n, off / n };
  }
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
  [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  // Close our own Settings window, as its close button would.
  public static bool Close(uint pid) {
    EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); R r; GetWindowRect(h, out r); if (q == pid && IsWindowVisible(h) && r.r - r.l > 500 && r.b - r.t > 400 && Name(h, false).Length > 0) PostMessageW(h, 0x10, IntPtr.Zero, IntPtr.Zero); return true; }, IntPtr.Zero);
    return true;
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
$quiet = [DateTime]::Now.AddSeconds(600)
while ([N]::Idle() -lt 20000 -and [DateTime]::Now -lt $quiet) { Start-Sleep -Milliseconds 500 }
if ([N]::Idle() -lt 20000) { "settings-open: SKIP (the PC is in use)"; exit 2 }
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$t0 = [DateTime]::Now
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$off = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','statusWings') { $off[$m] = @{ enabled = $false } }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; dock = @{ style = 'pro' } } }
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
$stage = Start-Process powershell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '70', '-StopFile', ('"' + $stop + '"')) -PassThru -WindowStyle Hidden
$p = $null
try {
  Start-Sleep -Seconds 3
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 12))
  Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 5
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  Start-Sleep -Milliseconds 700
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $w, $h = 420, 420
  $x, $y = [int]($b.Width / 2 - $w / 2), [int]($b.Height / 2 - $h / 2)
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $was = New-Object byte[] ($w * $h * 4); $now = New-Object byte[] ($w * $h * 4)
  foreach ($n in 1) {
    if (-not [N]::Clean([uint32]$p.Id, [uint32]$stage.Id, @($x, $y, $w, $h))) { '  SKIP (another window is above the stage)'; continue }
    $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size); $l = [N]::Look($bmp, $was, $now); $before = $l[0]
    $was, $now = $now, $was
    $clock = [Diagnostics.Stopwatch]::StartNew()
    Start-Process $app
    $first = -1; $last = -1; $dark = $l[0]; $steps = 0; $looks = 0; $line = ''
    while ($clock.ElapsedMilliseconds -lt 4500) {
      $t = $clock.ElapsedMilliseconds
      $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size); $l = [N]::Look($bmp, $was, $now); $was, $now = $now, $was; $looks++
      if ($l[1] -gt 0.6) {
        if ($first -lt 0) { $first = $t }
        $last = $t; $steps++; $line += " $t($([int]$l[0]))"
        if ($Keep -and $n -eq 1) { [void](New-Item -ItemType Directory -Force $Keep); $bmp.Save((Join-Path $Keep ('{0:d5}.png' -f $t))) }
      }
      $dark = [Math]::Min($dark, $l[0])
      Start-Sleep -Milliseconds 8
    }
    "  open $n`: first seen after $first ms, at rest after $last ms, $steps changes, darkest $([int]$dark) of 255 (before $([int]$before)), $([int]($clock.ElapsedMilliseconds / $looks)) ms a look;$line"
    Get-Process -Id $p.Id | ForEach-Object { [void][N]::Close([uint32]$_.Id) }
    Start-Sleep -Milliseconds 1200
  }
  # The Dock page asks which browser windows have a profile: numbers only, from our log.
  $log = Join-Path $env:LOCALAPPDATA 'UISystem\logs\app.log'; $n0 = @(Get-Content $log).Count
  Start-Process $app; Start-Sleep -Seconds 3
  Start-Process $app -ArgumentList '--dev-page', 'dock' -Wait; Start-Sleep -Seconds 2
  $told = @(Get-Content $log | Select-Object -Skip $n0 | Where-Object { $_ -match 'profiles: ' }) | Select-Object -Last 1
  "  real browser windows: " + $(if ($told) { $told -replace '^.*profiles: ', '' } else { 'no answer' })
} finally {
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
