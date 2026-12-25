<#
  dead-zone.ps1: no window of ours takes a click where nothing of ours can be
  seen (debug builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\dead-zone.ps1 [-Bin target\debug]

  Every module is on, over our own stage, with the top bar shown and hidden:
  at rest, after a full-screen app, after the window overview, with the side panel
  open and after it. A grid of
  points over the whole main screen (every 16 px) is asked for its window. A
  point is dead when that window is ours and the screen looks, for 24 px
  around, as it did before the app started. The strip of a shown top bar is
  its own: it has no background. First the test must find a window of its own
  that nobody can see. No clicks, no input, no pictures kept. The app runs with
  --dev-dry-apply; config.json and the Off marker are written back byte for byte.
#>
param([string]$Bin = "target\debug", [int]$WaitSeconds = 200)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"; $marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms -TypeDefinition @'
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text; using System.Windows.Forms;
public class Unseen : Form {
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var c = base.CreateParams; c.ExStyle |= 0x08000088; return c; } }
  public Unseen() { FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; Bounds = new Rectangle(208, 208, 800, 600); Opacity = 0.005; ShowInTaskbar = false; }
}
public static class G {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct L { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref L l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  public static uint Idle() { var l = new L(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  static int[] was; static int W, H;
  static int[] Look() {
    var b = Screen.PrimaryScreen.Bounds; W = b.Width; H = b.Height; var px = new int[W * H];
    using (var m = new Bitmap(W, H, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(m)) g.CopyFromScreen(b.X, b.Y, 0, 0, m.Size);
      var d = m.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb); Marshal.Copy(d.Scan0, px, 0, px.Length); m.UnlockBits(d);
    }
    return px;
  }
  public static void Before() { was = Look(); }
  static bool Same(int a, int b) { for (int s = 0; s < 24; s += 8) if (Math.Abs(((a >> s) & 255) - ((b >> s) & 255)) > 6) return false; return true; }
  // "points of ours|dead points|the windows they belong to"; the top `bar` px are not asked.
  public static string Dead(uint pid, int bar) {
    var now = Look(); const int c = 8; int cw = (W + c - 1) / c, ch = (H + c - 1) / c; var changed = new bool[cw * ch];
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) if (!Same(was[y * W + x], now[y * W + x])) changed[y / c * cw + x / c] = true;
    int ours = 0, dead = 0; string first = ""; var who = new Dictionary<string, int>();
    for (int y = Math.Max(4, bar); y < H; y += 16) for (int x = 4; x < W; x += 16) {
      P p; p.x = x; p.y = y; var h = GetAncestor(WindowFromPoint(p), 2); uint q; GetWindowThreadProcessId(h, out q); if (q != pid) continue;
      ours++; bool seen = false;
      for (int v = Math.Max(0, y / c - 3); v <= Math.Min(ch - 1, y / c + 3) && !seen; v++) for (int u = Math.Max(0, x / c - 3); u <= Math.Min(cw - 1, x / c + 3); u++) if (changed[v * cw + u]) { seen = true; break; }
      if (seen) continue;
      dead++; if (dead <= 8) first += x + "," + y + " "; R r; GetWindowRect(h, out r); string n = string.Format("{0},{1} {2}x{3}", r.l, r.t, r.r - r.l, r.b - r.t); int k; who.TryGetValue(n, out k); who[n] = k + 1;
    }
    var s = new StringBuilder(); foreach (var e in who) s.Append(e.Key + " (" + e.Value + " points) "); return ours + "|" + dead + "|" + s + "first: " + first;
  }
}
'@
[void][G]::SetProcessDPIAware()
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Tell { Start-Process $app -ArgumentList $args -Wait }
function Patch($json) { Tell '--dev-config-patch' ('"' + ($json -replace '"', '\"') + '"'); Start-Sleep -Milliseconds 1200 }
# While the notch grows it holds the room of its larger shape for a moment: what is
# dead is asked again a little later, and only what is still dead counts.
function Zone($name, $bar) {
  $r = ([G]::Dead([uint32]$p.Id, $bar)) -split '\|'
  if ($r[1] -ne '0') { "  ..   $name, $($r[1]) for now: $($r[2])"; Start-Sleep -Milliseconds 1500; $r = ([G]::Dead([uint32]$p.Id, $bar)) -split '\|' }
  Check "$name ($($r[0]) points ours)" ([int]$r[0] -gt 0 -and $r[1] -eq '0') "$($r[1]) dead: $($r[2])"
}
$end = [DateTime]::Now.AddSeconds($WaitSeconds)
while ([G]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([G]::Idle() -lt 20000) { "SKIP (the PC is in use)"; exit 2 }
# Asked again: the owner may have started the app during the wait.
if (-not (Test-Path $marker) -or @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { "SKIP (the app was started meanwhile)"; exit 2 }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker); $t0 = [DateTime]::Now
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$on = @{}; foreach ($m in 'topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','notch','statusWings','sidePanel','appGrid') { $on[$m] = @{ enabled = $true } }
$on.dock = @{ enabled = $true; replaceTaskbar = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $on; pinned = @(@{ key = 'notepad'; name = 'Notepad'; target = 'notepad.exe'; icon = 'C:\Windows\notepad.exe' }); general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ appearance = @{ mode = 'dark' }; notch = @{ hello = $false; idle = 'always' }; hotCorners = @{ tl = 'screensaver'; tr = 'start'; br = 'overview' } } }
$p = $null; $stage = $null; $stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
try {
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '118', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
  [G]::Before()
  $f = New-Object Unseen; $f.Show(); [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 300; [System.Windows.Forms.Application]::DoEvents()
  $r = ([G]::Dead([uint32]$PID, 0)) -split '\|'; $f.Close(); [System.Windows.Forms.Application]::DoEvents()
  Check "the test finds a window nobody can see" ([int]$r[1] -gt 1000) "$($r -join '|')"
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8)); Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Tell '--dev-confirm' 'keep'; Start-Sleep -Milliseconds 700
  Tell '--dev-uncover' 'on'; Start-Sleep -Milliseconds 1200
  Tell '--dev-fullscreen-mark'
  foreach ($bar in $true, $false) {
    $name = "all modules, top bar " + $(if ($bar) { 'shown' } else { 'hidden' }); $h = if ($bar) { 40 } else { 0 }
    Patch ('{"modules":{"topBar":{"enabled":' + "$bar".ToLower() + '}}}')
    Zone "${name}: at rest" $h
    # The app's own way when a full-screen app comes and goes.
    Tell '--dev-uncover' 'off'; Start-Sleep -Milliseconds 700
    Tell '--dev-uncover' 'on'; Start-Sleep -Milliseconds 1200
    Zone "${name}: after a full-screen app" $h
    Tell '--dev-overview'; Start-Sleep -Milliseconds 1200
    Tell '--dev-overview' 'close'; Start-Sleep -Milliseconds 1500
    Zone "${name}: after the window overview" $h
    Tell '--dev-side' 'open'; Start-Sleep -Milliseconds 1200
    Zone "${name}: with the side panel open" $h
    Tell '--dev-side' 'close'; Start-Sleep -Milliseconds 1200
    Zone "${name}: after the side panel" $h
  }
} finally {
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
if ($fails) { "dead-zone: $fails FAIL"; exit 1 } else { "dead-zone: all PASS" }
