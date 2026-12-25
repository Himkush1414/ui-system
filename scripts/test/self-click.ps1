<#
  self-click.ps1: our own icon in the dock, clicked again and again, always
  opens or shows Settings and never stops the app (the freeze of 21 Dec 2026).

    powershell -ExecutionPolicy Bypass -File scripts\test\self-click.ps1 [-Bin target\debug]

  -Stuck: instead, make the freeze happen on purpose and see that the watchdog
  notices within about 10 s, turns everything Off, restores and says why.

  Debug builds only. The Dock keeps the taskbar and the app runs with
  --dev-dry-apply, so Windows is left alone. No mouse input: --dev-dock clicks
  the icon inside our page. Only our own windows are closed. config.json and the
  Off marker are written back byte for byte. Burst: about 40 s.
#>
param([string]$Bin = "target\debug", [switch]$Stuck)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"; $marker = Join-Path $dir "suspended"; $cfg = Join-Path $dir "config.json"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI is already running" }
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class SC {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
  [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, System.Text.StringBuilder s, int n);
  static SC() { SetProcessDPIAware(); }
  // Visible windows of the app made by Tauri; settings: the tall one that is not as wide as the screen.
  public static List<IntPtr> Of(uint pid, bool settings) {
    var o = new List<IntPtr>();
    EnumWindows((h, l) => { uint q; GetWindowThreadProcessId(h, out q); if (q != pid || !IsWindowVisible(h)) return true;
      var s = new System.Text.StringBuilder(64); GetClassNameW(h, s, 64); if (s.ToString() != "Tauri Window") return true;
      R r; GetWindowRect(h, out r); if (!settings || (r.b - r.t > 400 && r.r - r.l < 1300 && r.r - r.l > 400)) o.Add(h); return true; }, IntPtr.Zero);
    return o;
  }
  public static bool Answers(IntPtr h, uint ms) { IntPtr r; return SendMessageTimeoutW(h, 0, IntPtr.Zero, IntPtr.Zero, 2, ms, out r) != IntPtr.Zero; }
  public static void Close(IntPtr h) { PostMessageW(h, 0x10, IntPtr.Zero, IntPtr.Zero); }
}
'@
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg); $markerBytes = [IO.File]::ReadAllBytes($marker)
$fails = 0; $t0 = [DateTime]::Now; $p = $null; $kids = New-Object System.Collections.ArrayList
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
# A second start hands its words to the first; if that hangs, so does this: never wait for ever.
function Tell { $k = if ($args.Count) { Start-Process $app -ArgumentList $args -PassThru } else { Start-Process $app -PassThru }; [void]$kids.Add($k); [void]$k.WaitForExit(3000) }
function WaitFor($ms, [scriptblock]$cond) { $sw = [Diagnostics.Stopwatch]::StartNew(); while ($sw.ElapsedMilliseconds -lt $ms) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 50 }; $false }
function Shown { @([SC]::Of([uint32]$p.Id, $true)) }
# The whole way round: an event reaches the page, its command runs on the main
# thread and writes a line. A window that merely answers messages is not enough:
# a stuck main thread still did that.
$uilog = Join-Path $env:LOCALAPPDATA "UISystem\logs\ui.log"; $script:ping = Get-Random -Maximum 90000
function Alive {
  $script:ping++; $n = $script:ping
  Tell '--dev-dock' 'ping' "$n"
  WaitFor 2500 { [bool](Select-String -LiteralPath $uilog -SimpleMatch "pong $n" -Quiet) }
}
function Beat { [IO.File]::ReadAllText((Join-Path $env:LOCALAPPDATA "UISystem\heartbeat")) }
function AnswersOnly { $w = @([SC]::Of([uint32]$p.Id, $false)); $w.Count -gt 0 -and [SC]::Answers($w[0], 1500) }
$c = [Text.Encoding]::UTF8.GetString($cfgBytes) | ConvertFrom-Json
$off = @{}; foreach ($m in 'topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor') { $off[$m] = @{ enabled = $false } }
$off.dock = @{ enabled = $true; replaceTaskbar = $false }; $off.notch = @{ enabled = $true }
$start = @{ version = $c.version; theme = 'mac-classic'; modules = $off; pinned = @(); general = @{ firstRunDone = $true; startWithWindows = $false }; overrides = @{ dock = @{ showUiSystem = $true } } }
try {
  [IO.File]::WriteAllText($cfg, ($start | ConvertTo-Json -Depth 8))
  Remove-Item $marker
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 4
  Tell '--dev-confirm' 'keep'; Start-Sleep -Milliseconds 800
  Check "started, no Settings window" ((Alive) -and (Shown).Count -eq 0) "$((Shown).Count)"
  if ($Stuck) {
    $wl = Join-Path $env:LOCALAPPDATA "UISystem\logs\watchdog.log"; $from = (Get-Item $wl).Length
    # Idle for a while first: a healthy app is left alone.
    Start-Sleep -Seconds 12
    Check "12 s of nothing: still running" (-not $p.HasExited -and (Alive)) ""
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Tell '--dev-dock' 'stuck' '1'
    $ended = WaitFor 20000 { $p.HasExited }
    Check "stuck: ended by the watchdog within 11 s" ($ended -and $sw.ElapsedMilliseconds -lt 11000) "ended $ended after $($sw.ElapsedMilliseconds) ms"
    "  ended after $([math]::Round($sw.ElapsedMilliseconds / 1000, 1)) s"
    [void](WaitFor 4000 { Test-Path $marker })
    Check "everything is Off, and why is kept" ((Test-Path $marker) -and ([IO.File]::ReadAllText($marker)).Trim() -eq 'hung') ""
    $fs = [IO.File]::Open($wl, 'Open', 'Read', 'ReadWrite'); [void]$fs.Seek($from, 'Begin'); $txt = (New-Object IO.StreamReader($fs)).ReadToEnd(); $fs.Close()
    Check "the log says why" ($txt -like '*stopped answering*') ""
    Start-Sleep -Seconds 2
    Check "nothing of ours runs any more" (-not @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) ""
  } else {
  for ($i = 1; $i -le 3 -and -not $fails; $i++) {
    Tell '--dev-dock' ([string][char]0xA7 + 'uis') '1'
    Check "click ${i}: Settings opens" (WaitFor 5000 { (Shown).Count -eq 1 }) "$((Shown).Count) windows"
    $ok = Alive
    $b = Beat; Start-Sleep -Milliseconds 2600
    Check "click ${i}: the app still answers" $ok "main thread stuck; answers window messages: $(AnswersOnly); heartbeat goes on: $($b -ne (Beat))"
    if ($fails) { break }
    Start-Sleep -Milliseconds 500; foreach ($h in (Shown)) { [SC]::Close($h) }
    Check "closed" (WaitFor 3000 { (Shown).Count -eq 0 }) ""
  }
  if (-not $fails) {
    Tell '--dev-dock' ([string][char]0xA7 + 'uis') '40'
    Check "40 clicks at once: one Settings window" (WaitFor 6000 { (Shown).Count -eq 1 }) "$((Shown).Count)"
    Start-Sleep -Milliseconds 1500
    Check "still one, still answering" ((Shown).Count -eq 1 -and (Alive)) "$((Shown).Count)"
    foreach ($h in (Shown)) { [SC]::Close($h) }; [void](WaitFor 3000 { (Shown).Count -eq 0 })
    Tell
    Check "starting the app again opens Settings" (WaitFor 5000 { (Shown).Count -eq 1 }) "$((Shown).Count)"
    Check "and it answers" (Alive) ""
  }
  }
} finally {
  foreach ($k in $kids) { if (-not $k.HasExited) { Stop-Process -Id $k.Id -Force -ErrorAction SilentlyContinue } }
  if ($p) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 1500
    Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  [IO.File]::WriteAllBytes($cfg, $cfgBytes); [IO.File]::WriteAllBytes($marker, $markerBytes)
  "config.json and the Off marker restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "self-click: $fails FAIL"; exit 1 } else { "self-click: all PASS" }
