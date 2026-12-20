<#
  Splash test: open UI by hand (Off, so Windows is not touched) and check
  that the splash appears (a ~300 px window "UI" of ours), shoot it over
  our own stage, and that it closes by itself while Settings stays.
    powershell -ExecutionPolicy Bypass -File scripts\test\splash.ps1 -Out <folder> [-Bin target\debug]
  Burst well under 2 minutes; stops only the process it started (by id).
#>
param([Parameter(Mandatory)][string]$Out, [string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class UisS {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  public static void Dpi() { SetProcessDPIAware(); }
  // Visible windows of `pid` titled `title`: "l,t,w,h" each.
  public static string[] List(uint pid, string title) {
    var o = new List<string>();
    EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q); if (q != pid || !IsWindowVisible(h)) return true;
      var sb = new StringBuilder(64); GetWindowTextW(h, sb, 64); if (sb.ToString() != title) return true;
      R r; GetWindowRect(h, out r); o.Add(r.l + "," + r.t + "," + (r.r - r.l) + "," + (r.b - r.t)); return true; }, IntPtr.Zero);
    return o.ToArray();
  }
  public static uint ForegroundPid() { uint q; GetWindowThreadProcessId(GetForegroundWindow(), out q); return q; }
}
'@
[UisS]::Dpi()
$cfg = Join-Path $env:APPDATA "UISystem\config.json"
$cfgBytes = if (Test-Path $cfg) { [IO.File]::ReadAllBytes($cfg) } else { $null }
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name $detail"; $script:fails++ } }
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
$stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '40', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 3
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  $splash = $null
  while (([DateTime]::Now - $t0).TotalMilliseconds -lt 2500 -and -not $splash) {
    $splash = [UisS]::List([uint32]$p.Id, "UI") | Where-Object { [int]($_.Split(',')[2]) -lt 400 } | Select-Object -First 1
    if (-not $splash) { Start-Sleep -Milliseconds 40 }
  }
  $seen = [int]([DateTime]::Now - $t0).TotalMilliseconds
  Check "splash appears (after $seen ms)" ([bool]$splash) ""
  if ($splash) {
    $c = $splash.Split(',') | ForEach-Object { [int]$_ }
    foreach ($at in 500, 900, 1300, 1700) {
      while (([DateTime]::Now - $t0).TotalMilliseconds -lt $seen + $at) { Start-Sleep -Milliseconds 15 }
      $bmp = New-Object System.Drawing.Bitmap $c[2], $c[3]
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen($c[0], $c[1], 0, 0, $bmp.Size)
      $file = Join-Path $Out "splash-$at.png"; $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
      "  shot $file"
    }
  }
  while (([DateTime]::Now - $t0).TotalMilliseconds -lt 3600) { Start-Sleep -Milliseconds 50 }
  $left = @([UisS]::List([uint32]$p.Id, "UI") | Where-Object { [int]($_.Split(',')[2]) -lt 400 })
  Check "splash closed by itself (page close, before the 4 s fallback)" ($left.Count -eq 0) "($($left -join '; '))"
  $settings = @([UisS]::List([uint32]$p.Id, "UI") | Where-Object { [int]($_.Split(',')[2]) -ge 400 })
  Check "Settings open" ($settings.Count -eq 1) ""
  if ($settings.Count -eq 1) {
    $c = $settings[0].Split(',') | ForEach-Object { [int]$_ }
    $bmp = New-Object System.Drawing.Bitmap $c[2], $c[3]
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($c[0], $c[1], 0, 0, $bmp.Size)
    $file = Join-Path $Out "settings-after.png"; $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
    "  shot $file"
  }
  $log = Get-Content (Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log") -Tail 60 | Where-Object { $_ -like "*splash skipped*" }
  Check "no splash error in the log" (-not $log) "$log"
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  New-Item -ItemType File -Force -Path $stop | Out-Null
  Start-Sleep -Milliseconds 600
  Remove-Item $stop -ErrorAction SilentlyContinue
  if ($cfgBytes) { [IO.File]::WriteAllBytes($cfg, $cfgBytes); "config.json restored" }
  "burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "splash: $fails FAILED" } else { "splash: all PASS" }
