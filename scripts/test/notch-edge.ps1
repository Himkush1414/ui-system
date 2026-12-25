<#
  notch-edge.ps1: close pictures of the closed notch as Windows shows it, edge and
  all (debug builds). The page alone cannot show what the glass, the edge light,
  the shadow and the window's region make of it together.

    powershell -ExecutionPolicy Bypass -File scripts\test\notch-edge.ps1 -Out <folder> [-Plain] [-Looks "name={json};name={json}"]

  Each look is a patch of the notch's settings, one after the other, over our own
  stage; by default the owner's settings as they are, then with one layer less at a
  time. The city and everything else of theirs stays in config.json, which is
  written back byte for byte. Nothing is clicked. Burst: under a minute.
#>
param([Parameter(Mandatory)][string]$Out, [switch]$Plain, [string]$Bin = "target\debug", [string]$Look = '',
  [string]$Looks = 'as-is={};no-edge={"edge":0};no-shadow={"shadow":0};no-motion={"motion":{"kind":"none"}};no-back={"paint":{"back":"none"}}')
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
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
$quiet = [DateTime]::Now.AddSeconds(600)
while ([N]::Idle() -lt 20000 -and [DateTime]::Now -lt $quiet) { Start-Sleep -Milliseconds 500 }
if ([N]::Idle() -lt 20000) { "notch-edge: SKIP (the PC is in use)"; exit 2 }
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$Out = (New-Item -ItemType Directory -Force -Path $Out).FullName
$t0 = [DateTime]::Now
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$own = $c.overrides.notch
if ($Look) { $own = $Look | ConvertFrom-Json }
$own | Add-Member -Force hello $false
$own | Add-Member -Force shrink ([pscustomobject]@{ on = $false })
$own | Add-Member -Force idle 'always'
$off = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','statusWings') { $off[$m] = @{ enabled = $false } }
$off.notch = @{ enabled = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = $own } }
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
$more = if ($Plain) { @('-Plain') } else { @() }
$stage = Start-Process powershell -ArgumentList (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '70', '-StopFile', ('"' + $stop + '"')) + $more) -PassThru -WindowStyle Hidden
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
  $area = @([int]($b.Width / 2 - 300), 0, 600, 100)
  foreach ($one in $Looks.Split(';')) {
    $name, $json = $one.Split('=', 2)
    if ($json -ne '{}') { Start-Process $app -ArgumentList '--dev-config-patch', ('"' + ('{"overrides":{"notch":' + $json + '}}' -replace '"', '\"') + '"') -Wait }
    Start-Sleep -Milliseconds 1500
    if (-not [N]::Clean([uint32]$p.Id, [uint32]$stage.Id, $area)) { "  SKIP $name (another window is above the stage)"; continue }
    $bmp = New-Object System.Drawing.Bitmap $area[2], $area[3]
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($area[0], $area[1], 0, 0, $bmp.Size); $g.Dispose()
    $bmp.Save((Join-Path $Out "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); "  shot $name"
  }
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
