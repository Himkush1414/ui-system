<#
  wallpaper-live.ps1: the live wallpaper in the running app (debug builds).

    powershell -ExecutionPolicy Bypass -File scripts\test\wallpaper-live.ps1 -Video <our own test video> [-Out <folder>] [-Measure <seconds>]

  Only this module is on, and the app runs with --dev-dry-apply, so nothing
  goes near the taskbar. No cursor, no keys, no focus: it shows behind the
  windows that are open. Checks: one window of ours per monitor, a child of the
  desktop right below the icons, which clicks pass; Windows' wallpaper setting
  stays byte for byte; it draws, rests and wakes; a video plays; Off and the
  end of the app leave nothing. Pictures are of our own window only, never of
  the screen. config.json and the Off marker are written back byte for byte.
#>
param([Parameter(Mandatory)][string]$Video, [string]$Out = '', [string]$Bin = "target\debug", [int]$Measure = 0)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$Video = (Resolve-Path $Video).Path
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, IntPtr t);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  static IntPtr Desk() { return FindWindowExW(IntPtr.Zero, IntPtr.Zero, "Progman", IntPtr.Zero); }
  public static List<IntPtr> Ours() { var o = new List<IntPtr>(); var h = IntPtr.Zero; while ((h = FindWindowExW(Desk(), h, "UISystemWallpaper", IntPtr.Zero)) != IntPtr.Zero) o.Add(h); return o; }
  public static int Loose() { int n = 0; var h = IntPtr.Zero; while ((h = FindWindowExW(IntPtr.Zero, h, "UISystemWallpaper", IntPtr.Zero)) != IntPtr.Zero) n++; return n; }
  // Is every window of ours below the icons, with nothing but ours between?
  public static bool Below(int count) { var h = FindWindowExW(Desk(), IntPtr.Zero, "SHELLDLL_DefView", IntPtr.Zero); var ours = Ours(); for (int i = 0; i < count; i++) { h = GetWindow(h, 2); if (!ours.Contains(h)) return false; } return true; }
  public static int[] Rect(IntPtr h) { R r; GetWindowRect(h, out r); return new[] { r.l, r.t, r.r - r.l, r.b - r.t, IsWindowVisible(h) ? 1 : 0, (GetWindowLongW(h, -20) & 0x20) != 0 ? 1 : 0 }; }
  // How long the desktop's window takes to answer, in ms (a hung child would hold it up).
  public static long Answers() { IntPtr r; var s = System.Diagnostics.Stopwatch.StartNew(); if (SendMessageTimeoutW(Desk(), 0, IntPtr.Zero, IntPtr.Zero, 2, 2000, out r) == IntPtr.Zero) return -1; return s.ElapsedMilliseconds; }
  public static bool Print(IntPtr h, IntPtr dc) { return PrintWindow(h, dc, 2); }
}
'@
[void][W]::SetProcessDPIAware()
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$fails = 0; $t0 = [DateTime]::Now; $id = ''
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Patch($json) { Start-Process $app -ArgumentList '--dev-config-patch', ('"' + ($json -replace '"', '\"') + '"') -Wait }
function Ask($line, $arg, $secs) {
  $from = (Get-Item $log).Length
  Start-Process $app -ArgumentList $arg -Wait
  $end = [DateTime]::Now.AddSeconds($secs)
  while ([DateTime]::Now -lt $end) {
    $fs = [IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
    $l = ($txt -split "`n") | Where-Object { $_ -like "*$line*" } | Select-Object -Last 1
    if ($l) { return ($l -replace "^.*$line ", '').Trim() }
    Start-Sleep -Milliseconds 100
  }
  throw "no answer: $line"
}
function State { (Ask 'dev modules state' '--dev-modules-state' 5 | ConvertFrom-Json).wallpaper }
# Colours in a picture of our own window (0: not readable, or one colour).
function Look($name) {
  $h = [W]::Ours()[0]; $r = [W]::Rect($h)
  $b = New-Object System.Drawing.Bitmap $r[2], $r[3]; $g = [System.Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc()
  $ok = [W]::Print($h, $dc); $g.ReleaseHdc($dc); $g.Dispose()
  $seen = @{}; for ($y = 20; $y -lt $r[3]; $y += 97) { for ($x = 20; $x -lt $r[2]; $x += 97) { $seen[$b.GetPixel($x, $y).ToArgb()] = 1 } }
  if ($Out) { $b.Save((Join-Path $Out "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png) }
  $b.Dispose(); if ($ok) { $seen.Count } else { 0 }
}
function Setting { (Get-ItemProperty 'HKCU:\Control Panel\Desktop' | Select-Object WallPaper, WallpaperStyle, TileWallpaper | ConvertTo-Json -Compress) }
if ($Out) { New-Item -ItemType Directory -Force -Path $Out | Out-Null }
$before = Setting
Add-Type -AssemblyName System.Windows.Forms; $count = [System.Windows.Forms.Screen]::AllScreens.Count
$p = $null
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$mods = @{}; foreach ($m in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','notch') { $mods[$m] = @{ enabled = $false } }
$mods.wallpaper = @{ enabled = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $mods; general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ wallpaper = @{ source = 'aurora'; pauseCovered = $false; pauseBattery = $false } } }
try {
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8))
  Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 5
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  Start-Sleep -Milliseconds 800
  $s = State; $ours = [W]::Ours()
  Check "one window per monitor, on the desktop" ($ours.Count -eq $count -and [W]::Loose() -eq 0) "$($ours.Count) of $count, loose $([W]::Loose()), problem $($s.problem)"
  if (-not $ours.Count) { throw "nothing is shown: $($s.problem)" }
  Check "right below the icons" ([W]::Below($count)) ""
  $r = [W]::Rect($ours[0]); $b = [System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Bounds.X -eq $r[0] -and $_.Bounds.Y -eq $r[1] }
  Check "as large as its monitor, clicks go past" ($b -and $b.Bounds.Width -eq $r[2] -and $b.Bounds.Height -eq $r[3] -and $r[4] -and $r[5]) "$($r -join ',')"
  $worst = 0; 1..40 | ForEach-Object { $a = [W]::Answers(); if ($a -lt 0) { $a = 9999 }; if ($a -gt $worst) { $worst = $a }; Start-Sleep -Milliseconds 20 }
  Check "the desktop answers at once" ($worst -lt 100) "$worst ms"
  $f0 = (State).frames; $sw = [Diagnostics.Stopwatch]::StartNew(); Start-Sleep -Seconds 4; $f1 = (State).frames; $rate = ($f1 - $f0) / $sw.Elapsed.TotalSeconds / $count
  Check "about 30 pictures a second" ($rate -gt 24 -and $rate -lt 33) ("{0:n1}" -f $rate)
  "  INFO colours in its picture: $(Look 'aurora')"
  if ($Measure) { & (Join-Path $here '..\perf\measure.ps1') -AppPid $p.Id -Seconds $Measure -Label "live wallpaper, Aurora, 30 a second" }
  Patch '{"overrides":{"wallpaper":{"source":"silk","colors":["#2040ff","#ff4080","#ffa040"]}}}'; Start-Sleep -Milliseconds 700
  Check "another background in the same window" (([W]::Ours()[0]) -eq $ours[0]) ""
  "  INFO colours in its picture: $(Look 'silk')"
  # Our own video.
  $id = (Ask 'dev wall video' ('--dev-wall-video', ('"' + $Video + '"')) 30) -replace '^Ok\("|"\)$', ''
  Check "the video is brought in" ($id -match '^[0-9a-f]{16}$') $id
  Patch ('{"overrides":{"wallpaper":{"source":"video:' + $id + '"}}}'); Start-Sleep -Milliseconds 2500
  $s = State
  Check "the video has the window" ([W]::Ours().Count -eq $count -and [W]::Below($count) -and -not $s.problem) "$([W]::Ours().Count) $($s.problem)"
  $f0 = $s.frames; "  INFO colours in its picture: $(Look 'video')"; Start-Sleep -Seconds 1
  Check "the drawing thread sleeps meanwhile" ((State).frames -eq $f0) ""
  if ($Measure) { & (Join-Path $here '..\perf\measure.ps1') -AppPid $p.Id -Seconds $Measure -Label "live wallpaper, 1080p video at 60" }
  # Resting: windows over the whole screen (only if they are there already).
  Patch '{"overrides":{"wallpaper":{"source":"mist","pauseCovered":true}}}'; Start-Sleep -Milliseconds 1500
  $s = State; $f0 = $s.frames; Start-Sleep -Seconds 2; $f1 = (State).frames
  if (@($s.covered).Count) { Check "covered: no picture is drawn" ($f1 -eq $f0) "$($f1 - $f0)"; if ($Measure) { & (Join-Path $here '..\perf\measure.ps1') -AppPid $p.Id -Seconds $Measure -Label "live wallpaper, resting (covered)" } }
  else { Check "not covered: it moves" ($f1 -gt $f0) "$($f1 - $f0)" }
  [void](Ask 'dev wall video' ('--dev-wall-video', "remove:$id") 5); $id = ''
  Patch '{"modules":{"wallpaper":{"enabled":false}}}'; Start-Sleep -Milliseconds 900
  Check "off: nothing is left" ([W]::Ours().Count -eq 0 -and [W]::Loose() -eq 0) "$([W]::Ours().Count)"
  Patch '{"modules":{"wallpaper":{"enabled":true}}}'; Start-Sleep -Milliseconds 1200
  Check "on again" ([W]::Ours().Count -eq $count -and [W]::Below($count)) "$([W]::Ours().Count)"
} finally {
  if ($p) {
    if ($id) { Start-Process $app -ArgumentList '--dev-wall-video', "remove:$id" -Wait; Start-Sleep -Milliseconds 400 }
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  Check "the app ended suddenly: Windows' own wallpaper is there, its setting untouched" ([W]::Ours().Count -eq 0 -and (Setting) -eq $before) "$([W]::Ours().Count)"
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "wallpaper-live: $fails FAIL"; exit 1 } else { "wallpaper-live: all PASS" }
