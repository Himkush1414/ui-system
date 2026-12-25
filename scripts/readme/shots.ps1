<#
  shots.ps1: README pictures from the showcase window (debug build). Every
  view in it runs in demo mode (invented apps, names and networks; our own
  wallpaper), and each picture is copied from that window alone with
  PrintWindow, never from the screen, so nothing else can be in it.

    powershell -ExecutionPolicy Bypass -File scripts\readme\shots.ps1 -Out <folder> [-Scenes desktop,magnify,control] [-Modes dark,light] [-Size 1600x1000]

  UI must be Off. config.json is written back byte for byte. One burst,
  well under 2 minutes.
#>
param([Parameter(Mandatory)][string]$Out, [string[]]$Scenes = @('desktop'), [string[]]$Modes = @('dark', 'light'), [string]$Size = '1600x1000', [string]$Extra = '', [string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"; $cfg = Join-Path $env:APPDATA "UISystem\config.json"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
$Out = (New-Item -ItemType Directory -Force -Path $Out).FullName   # .NET saves relative to another folder
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class UisS {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  // Answers within 2 s? (A hung window would block PrintWindow.)
  public static bool Responds(IntPtr h) { IntPtr r; return SendMessageTimeoutW(h, 0, IntPtr.Zero, IntPtr.Zero, 2, 2000, out r) != IntPtr.Zero; }
  public static IntPtr Find(uint pid, string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var s = new StringBuilder(64); GetWindowTextW(h, s, 64);
      if (p == pid && s.ToString() == title) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  public static int[] Size(IntPtr h) { R r; GetWindowRect(h, out r); return new[] { r.r - r.l, r.b - r.t }; }
}
'@
[void][UisS]::SetProcessDPIAware()
$wh = $Size.Split('x')
& (Join-Path $PSScriptRoot '..\test\keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg)
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 4
  foreach ($mode in $Modes) {
    foreach ($item in $Scenes) {
      # "name~scene~&more=query" gives one picture its own name and options.
      $part = $item.Split('~'); $name = $part[0]; $scene = $part[[Math]::Min(1, $part.Count - 1)]; $more = if ($part.Count -gt 2) { $part[2] } else { '' }
      if (([DateTime]::Now - $t0).TotalSeconds -gt 100) { "  time budget reached: stopping"; break }
      $q = "scene=$scene&mode=$mode&w=$($wh[0])&h=$($wh[1])$Extra$more"
      Start-Process $app -ArgumentList '--dev-showcase', ('"' + $q + '"') -Wait
      Start-Sleep -Milliseconds 4500
      $h = [UisS]::Find([uint32]$p.Id, "Showcase")
      if ($h -eq [IntPtr]::Zero) { "  SKIP $scene $mode (no showcase window)"; continue }
      if (-not [UisS]::Responds($h)) { "  SKIP $scene $mode (window not responding)"; continue }
      $s = [UisS]::Size($h)
      $bmp = New-Object System.Drawing.Bitmap $s[0], $s[1]
      $g = [System.Drawing.Graphics]::FromImage($bmp); $hdc = $g.GetHdc()
      $ok = [UisS]::PrintWindow($h, $hdc, 2)   # PW_RENDERFULLCONTENT: this window only
      $g.ReleaseHdc($hdc); $g.Dispose()
      $file = Join-Path $Out "$name-$mode.png"
      if ($ok) { $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png); "  shot $file ($($s[0])x$($s[1]))" } else { "  FAIL PrintWindow $scene $mode" }
      $bmp.Dispose()
    }
  }
} finally {
  # Only while our app runs: otherwise this call would start a new one.
  if (Get-Process -Id $p.Id -ErrorAction SilentlyContinue) { Start-Process $app -ArgumentList '--dev-showcase', 'close' -Wait -ErrorAction SilentlyContinue }
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 600
  [IO.File]::WriteAllBytes($cfg, $cfgBytes)
  "config.json restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
