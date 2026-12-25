<#
  settings-shots.ps1: screenshots of Settings pages in Dark and Light, at
  given window sizes, over our own test stage (debug builds only).

    powershell -ExecutionPolicy Bypass -File scripts\test\settings-shots.ps1 -Out <folder> [-Pages corners,general] [-Sizes 560x440,796x796] [-Bin target\debug]

  UI System must be Off: only the Settings window opens and nothing is
  applied. config.json is copied first and written back byte for byte at the
  end (the theme is switched with --dev-config-patch). Privacy: a shot is
  taken only if no window other than ours (Settings, the stage) is visible
  above the stage over the crop; otherwise it is skipped. Keep -Out outside
  the repository. Burst: under 2 minutes.
#>
param([Parameter(Mandatory)][string]$Out, [string[]]$Pages = @('corners'), [string[]]$Sizes = @('560x440', '796x796'), [string[]]$Modes = @('dark', 'light'), [string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$cfg = Join-Path $env:APPDATA "UISystem\config.json"
if (-not (Test-Path $marker)) { throw "UI System is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI System is already running; stop it first" }
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class UisZ {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  public static void Dpi() { SetProcessDPIAware(); }
  static bool Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; }
  // The biggest visible window of process `pid` titled `title`.
  public static IntPtr Find(uint pid, string title) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q); if (q != pid || !IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256); if (sb.ToString() != title) return true;
      R r; GetWindowRect(h, out r); long a = (long)(r.r - r.l) * (r.b - r.t); if (a > area) { area = a; best = h; } return true; }, IntPtr.Zero);
    return best;
  }
  public static int[] Rect(IntPtr h) { R r; GetWindowRect(h, out r); return new[] { r.l, r.t, r.r - r.l, r.b - r.t }; }
  // Windows above the stage (EnumWindows runs top to bottom) that are visible,
  // not cloaked, overlap the crop, and belong to no process in `ours`.
  public static string Foreign(int[] crop, uint[] ours, uint stagePid) {
    var found = new List<string>(); bool done = false;
    EnumWindows((h, p) => { if (done) return false; uint q; GetWindowThreadProcessId(h, out q);
      if (q == stagePid) { var sb0 = new StringBuilder(64); GetWindowTextW(h, sb0, 64); if (sb0.ToString() == "UI System test stage") { done = true; return false; } }
      if (!IsWindowVisible(h) || Cloaked(h) || Array.IndexOf(ours, q) >= 0) return true;
      R r; GetWindowRect(h, out r); if (r.r - r.l <= 1 || r.b - r.t <= 1) return true;
      bool hit = r.l < crop[0] + crop[2] && r.r > crop[0] && r.t < crop[1] + crop[3] && r.b > crop[1];
      if (hit) found.Add("pid " + q); return true; }, IntPtr.Zero);
    return done ? string.Join(", ", found) : "stage not found";
  }
}
'@
[UisZ]::Dpi()
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg)
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
$stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '110', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 3
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 3
  foreach ($mode in $Modes) {
    # Start-Process joins arguments into one command line: inner quotes must
    # be escaped (\") or the program receives invalid JSON.
    $json = '{"overrides":{"appearance":{"mode":"' + $mode + '"}}}'
    Start-Process $app -ArgumentList '--dev-config-patch', ('"' + ($json -replace '"', '\"') + '"') -Wait
    foreach ($size in $Sizes) {
      $wh = $size.Split('x')
      Start-Process $app -ArgumentList '--dev-size', $wh[0], $wh[1] -Wait
      foreach ($page in $Pages) {
        if (([DateTime]::Now - $t0).TotalSeconds -gt 100) { "  time budget reached: stopping"; break }
        Start-Process $app -ArgumentList '--dev-page', $page -Wait
        Start-Sleep -Milliseconds 1300
        $h = [UisZ]::Find([uint32]$p.Id, "Dream UI")
        if ($h -eq [IntPtr]::Zero) { "  SKIP $mode $size $page (no Settings window)"; continue }
        $c = [UisZ]::Rect($h)
        $foreign = [UisZ]::Foreign($c, @([uint32]$p.Id), [uint32]$stage.Id)
        if ($foreign) { "  SKIP $mode $size $page (privacy: $foreign above the stage)"; continue }
        $file = Join-Path $Out "$($page -replace '[:@<>|?*\\/"]', '_')-$mode-$size.png"
        $bmp = New-Object System.Drawing.Bitmap $c[2], $c[3]
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.CopyFromScreen($c[0], $c[1], 0, 0, $bmp.Size)
        $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
        "  shot $file"
      }
    }
  }
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  New-Item -ItemType File -Force -Path $stop | Out-Null
  Start-Sleep -Milliseconds 600
  [IO.File]::WriteAllBytes($cfg, $cfgBytes)
  Remove-Item $stop -ErrorAction SilentlyContinue
  "config.json restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
