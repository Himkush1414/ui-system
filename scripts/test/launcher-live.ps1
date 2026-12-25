<#
  Search launcher in the real app (debug build). Before starting, config.json
  is set to "only the launcher on", so no dock, top bar or screen space is
  ever involved; the app runs with --dev-dry-apply (the taskbar is never
  touched). Shots (-Out) are taken only over our own stage window, never over
  anything of yours. The launcher is opened with --dev-launcher (as its hotkey does;
  no real keys are sent). Checks: hotkey registered, window shows with focus,
  results for an app word, a Windows page and a sum, Esc-free hide, module
  off leaves nothing (hotkey free again, window gone). config.json and the
  Off marker are written back byte for byte. Burst well under 2 minutes.
    powershell -ExecutionPolicy Bypass -File scripts\test\launcher-live.ps1 [-Out <shots folder>] [-Bin target\debug]
#>
param([string]$Out = "", [string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
$applog = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
$uilog = Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class UisL {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
  public static void Dpi() { SetProcessDPIAware(); }
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  static bool Cloaked(IntPtr h) { int v; return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; }
  // From the top of the z-order down to the stage: any visible window of
  // another process over the crop, or the stage not under it at all.
  public static string Foreign(int[] crop, uint ours, uint stagePid) {
    var found = new System.Collections.Generic.List<string>(); bool done = false, covers = false;
    EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q);
      if (q == stagePid) { var sb0 = new StringBuilder(64); GetWindowTextW(h, sb0, 64); if (sb0.ToString() == "UI System test stage") {
        R s; GetWindowRect(h, out s); covers = s.l <= crop[0] && s.t <= crop[1] && s.r >= crop[0] + crop[2] && s.b >= crop[1] + crop[3]; done = true; return false; } }
      if (!IsWindowVisible(h) || Cloaked(h) || q == ours) return true;
      R r; GetWindowRect(h, out r); if (r.r - r.l <= 1 || r.b - r.t <= 1) return true;
      if (r.l < crop[0] + crop[2] && r.r > crop[0] && r.t < crop[1] + crop[3] && r.b > crop[1]) found.Add("pid " + q); return true; }, IntPtr.Zero);
    if (!done) return "stage not found";
    if (!covers) return "stage not under the launcher";
    return string.Join(", ", found);
  }
  public static int[] Find(uint pid, string title) {
    int[] o = null;
    EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q); if (q != pid || !IsWindowVisible(h)) return true;
      var sb = new StringBuilder(64); GetWindowTextW(h, sb, 64); if (sb.ToString() != title) return true;
      R r; GetWindowRect(h, out r); o = new[] { r.l, r.t, r.r - r.l, r.b - r.t }; return false; }, IntPtr.Zero);
    return o;
  }
}
'@
[UisL]::Dpi()
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$fails = 0; $t0 = [DateTime]::Now
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Arg($json) { '"' + ($json -replace '"', '\"') + '"' }
function Tail($file, $from, $like) {
  $end = [DateTime]::Now.AddSeconds(5)
  while ([DateTime]::Now -lt $end) {
    $fs = [IO.File]::Open($file, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
    $line = ($txt -split "`n") | Where-Object { $_ -like $like } | Select-Object -Last 1
    if ($line) { return $line }
    Start-Sleep -Milliseconds 150
  }
  ""
}
function State {
  $from = (Get-Item $applog).Length
  Start-Process $app -ArgumentList '--dev-modules-state' -Wait
  (Tail $applog $from '*dev modules state *') -replace '^.*dev modules state ', '' | ConvertFrom-Json
}
function Shot($name) {
  if (-not $Out) { return }
  $rect = [UisL]::Find([uint32]$p.Id, "Dream UI search")
  if (-not $rect) { "  (no shot: launcher not visible)"; return }
  # Privacy: only while our stage is the window right under the launcher area.
  if (-not $stage -or $stage.HasExited) { "  (no shot: stage not running)"; return }
  $foreign = [UisL]::Foreign($rect, [uint32]$p.Id, [uint32]$stage.Id)
  if ($foreign) { "  (no shot, privacy: $foreign)"; return }
  New-Item -ItemType Directory -Force -Path $Out | Out-Null
  $bmp = New-Object System.Drawing.Bitmap $rect[2], $rect[3]; $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rect[0], $rect[1], 0, 0, $bmp.Size); $bmp.Save((Join-Path $Out "launcher-$name.png")); $g.Dispose(); $bmp.Dispose()
  "  shot launcher-$name.png"
}
function Query($text) {
  $from = (Get-Item $uilog).Length
  Start-Process $app -ArgumentList '--dev-launcher', ('"' + $text + '"') -Wait
  Tail $uilog $from "*launcher results `"$text`"*"
}
# Alt+Space free before? (Another app, e.g. PowerToys, may hold it.)
$freeBefore = [UisL]::RegisterHotKey([IntPtr]::Zero, 77, 1, 0x20); if ($freeBefore) { [void][UisL]::UnregisterHotKey([IntPtr]::Zero, 77) }
$p = $null; $stage = $null
$stop = Join-Path $env:TEMP "uis-stage-stop-$PID"
if ($Out) {
  # Our own busy window under the launcher, so shots show nothing of yours.
  $here = Split-Path -Parent $MyInvocation.MyCommand.Path
  $stage = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'stage.ps1') + '"'), '-Seconds', '60', '-StopFile', ('"' + $stop + '"') -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 3
}
try {
  # Only the launcher on, before the app starts: nothing else is ever made.
  $c = [IO.File]::ReadAllText($cfg) | ConvertFrom-Json
  $mods = [ordered]@{}
  foreach ($id in 'dock','topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher') { $mods[$id] = @{ enabled = ($id -eq 'launcher') } }
  $mods['dock'].replaceTaskbar = $false
  $c | Add-Member -NotePropertyName modules -NotePropertyValue $mods -Force
  [IO.File]::WriteAllText($cfg, ($c | ConvertTo-Json -Depth 30))
  Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  $st = State
  Check "launcher module on" ($st.launcher -eq $true) ""
  Check "hotkey Alt+Space registered (or taken before the test: $(-not $freeBefore))" ($st.launcherKey.registered -eq $freeBefore) "registered=$($st.launcherKey.registered)"
  Check "no dock or top bar windows" (-not (@($st.windows) | Where-Object { $_ -like 'dock-*' -or $_ -like 'topbar-*' })) "$(@($st.windows) -join ',')"
  Check "taskbar change (dry) off" (-not $st.applied) ""
  $r = Query "note"
  Check "opens and finds apps for 'note'" ($r -like '*apps listed *' -and $r -match '\[app' -and $r -like '*focus true*') $r
  $rect = [UisL]::Find([uint32]$p.Id, "Dream UI search")
  Check "launcher window visible" ($rect -ne $null) ""
  Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 600
  Check "second toggle hides it" ((State).launcherWindow -eq $false) ""
  $r = Query "bluetooth"
  Check "Windows Settings page found" ($r -like '*Bluetooth and devices*') $r
  Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 400
  $r = Query "12*(3+4)"
  Check "sum: = 84" ($r -like '*= 84*') $r
  Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 400
  $r = Query "magnification"
  Check "UI setting found" ($r -like '*Magnification*' -and $r -match 'setting') $r
  Shot "magnification"
  Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 400
  [void](Query "bluetooth"); Shot "bluetooth"
  Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 400
  [void](Query "12*(3+4)"); Shot "sum"
  if ($Out) {
    # The same in Light.
    Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 300
    Start-Process $app -ArgumentList '--dev-config-patch', (Arg '{"overrides":{"appearance":{"mode":"light"}}}') -Wait; Start-Sleep -Milliseconds 600
    [void](Query "bluetooth"); Shot "bluetooth-light"
    Start-Process $app -ArgumentList '--dev-launcher' -Wait; Start-Sleep -Milliseconds 300
  }
  # Module off: nothing left.
  $json = '{"modules":{"launcher":{"enabled":false}}}'
  Start-Process $app -ArgumentList '--dev-config-patch', (Arg $json) -Wait; Start-Sleep -Milliseconds 1500
  $st = State
  Check "module off: launcher off" ($st.launcher -eq $false) ""
  Check "module off: window gone" ($st.launcherWindow -eq $null) "got $($st.launcherWindow)"
  if ($freeBefore) {
    $free = [UisL]::RegisterHotKey([IntPtr]::Zero, 78, 1, 0x20); if ($free) { [void][UisL]::UnregisterHotKey([IntPtr]::Zero, 78) }
    Check "module off: Alt+Space free again" $free ""
  }
  $live = & $wd --status | Out-String | ConvertFrom-Json
  Check "taskbar really untouched" ($live.taskbar_visible) ""
} finally {
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  if ($stage) { New-Item -ItemType File -Force -Path $stop | Out-Null }
  Start-Sleep -Milliseconds 600
  Remove-Item $stop -ErrorAction SilentlyContinue
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "launcher-live: $fails FAILED" } else { "launcher-live: all PASS" }
