<#
  dock-drag.ps1: things on the dock are moved with the real mouse, in the real app.

    powershell -ExecutionPolicy Bypass -File scripts\test\dock-drag.ps1 [-Styles pro,glass,window:left] [-Explorer] [-Bin target\debug]

  Debug builds only, with --dev-dry-apply (the taskbar is never touched) and settings
  of its own in a test folder: the owner's are not read and not written. Pinned there:
  Notepad and two files of the test. One Notepad of the test runs. A plain stage of the
  test covers the screen and has the keyboard, so neither a press nor Esc can reach a
  window of the owner's; pressed is only what is ours under the cursor.
  Where the icons are, the test's own WebView says over its debugging port (this PC
  only, closed with it). For every style: a thing moved to another place, and saved;
  the same with Esc while the button is still down (nothing changes, nothing opens, Esc
  belongs to the other apps again); then one dragged off the dock. Notepad has to go
  on running all the time. -Explorer: at the end a file is dragged out of a new Explorer
  window of a test folder onto the dock (closed again; no other Explorer window is
  touched): it is pinned, and the file stays where it is. Waits until the PC has rested for 20 s; stops when
  somebody comes back. About 12 s, and 9 s more for each style: three at a time.
#>
param([string[]]$Styles = @('pro', 'glass', 'window'), [switch]$Explorer, [string]$Out = '', [string]$Bin = 'target\debug', [int]$Wait = 60, [int]$Port = 9378)
$ErrorActionPreference = 'Stop'
if ($Styles.Count -eq 1) { $Styles = $Styles[0] -split ',' }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path; $root = Split-Path -Parent (Split-Path -Parent $here); Set-Location $root
$app = (Resolve-Path (Join-Path $Bin 'ui-system.exe')).Path
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { 'dock-drag: SKIP (Dream UI runs)'; exit 2 }
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms -TypeDefinition @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
public class DragStage : Form {
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  protected override bool ShowWithoutActivation { get { return true; } }
  public DragStage() { FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; Bounds = Screen.PrimaryScreen.Bounds; BackColor = Color.FromArgb(70, 110, 150); Text = "UI System test stage"; }
  public void Raise() { ShowWindow(Handle, 4); SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x53); SetWindowPos(Handle, new IntPtr(-2), 0, 0, 0, 0, 0x53); }
}
public static class D {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct I { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref I l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  /// Over the stage, at a place of its own, without the keyboard.
  public static void Over(IntPtr h, int x, int y, int w, int hh) { SetWindowPos(h, new IntPtr(-1), x, y, w, hh, 0x50); SetWindowPos(h, new IntPtr(-2), x, y, w, hh, 0x50); }
  public static bool IsUnder(IntPtr h) { P p; GetCursorPos(out p); return GetAncestor(WindowFromPoint(p), 2) == h; }
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint m, uint k);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
  static int[] put; static bool lost;
  public static uint Idle() { var l = new I(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  public static int[] Cursor() { P p; GetCursorPos(out p); return new[] { p.x, p.y }; }
  public static uint PidOf(IntPtr h) { uint q; GetWindowThreadProcessId(h, out q); return q; }
  public static uint PidUnder() { P p; GetCursorPos(out p); return PidOf(GetAncestor(WindowFromPoint(p), 2)); }
  /// The pointer is not where we left it: somebody else moves it.
  public static bool Somebody() { var c = Cursor(); return lost || put != null && (Math.Abs(c[0] - put[0]) > 2 || Math.Abs(c[1] - put[1]) > 2); }
  public static string Left() { return put == null ? "-" : put[0] + "," + put[1]; }
  public static void Down() { mouse_event(2, 0, 0, 0, IntPtr.Zero); }
  public static void Up() { mouse_event(4, 0, 0, 0, IntPtr.Zero); }
  public static void Esc() { keybd_event(0x1B, 1, 0, IntPtr.Zero); System.Threading.Thread.Sleep(40); keybd_event(0x1B, 1, 2, IntPtr.Zero); }
  /// Can another app have Esc now? (Asked for a moment and given back.)
  public static bool EscFree() { bool ok = RegisterHotKey(IntPtr.Zero, 77, 0x4000, 0x1B); if (ok) UnregisterHotKey(IntPtr.Zero, 77); return ok; }
  public static void Line(int x, int y, int steps) {
    var c = Cursor();
    for (int i = 1; i <= steps; i++) {
      if (Somebody()) { lost = true; return; }
      var was = put ?? c;
      put = new[] { c[0] + (x - c[0]) * i / steps, c[1] + (y - c[1]) * i / steps };
      SetCursorPos(put[0], put[1]); mouse_event(1, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(12);
      // Still exactly where it was a step ago: Windows was late, nobody's hand. Once more.
      for (int k = 0; k < 5; k++) { var n = Cursor(); if (n[0] != was[0] || n[1] != was[1] || n[0] == put[0] && n[1] == put[1]) break; SetCursorPos(put[0], put[1]); System.Threading.Thread.Sleep(12); }
    }
  }
}
'@
[void][D]::SetProcessDPIAware()
$end = [DateTime]::Now.AddSeconds($Wait)
while ([D]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([D]::Idle() -lt 20000) { 'dock-drag: SKIP (the PC is in use)'; exit 2 }
$T = Join-Path $root ".tmp\drag-$PID"; $was = @{ a = $env:APPDATA; l = $env:LOCALAPPDATA }; $cursor = [D]::Cursor()
if (-not $Out) { $Out = Join-Path $root '.tmp\dock-drag' }
New-Item -ItemType Directory -Force $Out | Out-Null; $Out = (Resolve-Path $Out).Path
$down = $false; $p = $null; $note = $null; $stage = $null; $exp = $null; $code = 1; $t0 = [DateTime]::Now
try {
  foreach ($d in 'Roaming\UISystem', 'Local') { New-Item -ItemType Directory -Force (Join-Path $T $d) | Out-Null }
  $files = foreach ($n in 'First.txt', 'Second.txt') { $f = Join-Path $T $n; 'test' | Set-Content $f; $f }
  $mine = Join-Path $T 'Drag test.txt'; 'test' | Set-Content $mine
  $before = @(Get-Process Notepad, notepad -ErrorAction SilentlyContinue | ForEach-Object Id)
  Start-Process (Join-Path $env:WINDIR 'System32\notepad.exe') -ArgumentList "`"$mine`""
  for ($i = 0; $i -lt 20 -and -not $note; $i++) { Start-Sleep -Milliseconds 300; $note = Get-Process Notepad, notepad -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
  if (-not $note) { 'dock-drag: SKIP (no Notepad of our own)'; exit 2 }
  # Its title once the file is in it (it says something else for a moment).
  for ($i = 0; $i -lt 20 -and $note.MainWindowTitle -notlike '*Drag test*'; $i++) { Start-Sleep -Milliseconds 250; $note.Refresh() }
  $hwnd = $note.MainWindowHandle; $title = $note.MainWindowTitle
  # Its key as the dock knows it: its path, or the id of the packaged one.
  $path = $note.Path; $key = if ($path -like '*\WindowsApps\*') { 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App' } else { $path.ToLower() }
  $aim = if ($key -like '*!App') { "shell:AppsFolder\$key" } else { $path }
  $icon = if ($key -like '*!App') { $key } else { $path }
  $pins = @(@{ key = $key; name = 'Notepad'; target = $aim; icon = $icon }) + @($files | ForEach-Object { @{ key = $_.ToLower(); name = (Split-Path -Leaf $_); target = $_; icon = $_ } })
  $conf = Join-Path $T 'Roaming\UISystem\config.json'; $list = Join-Path $T 'pins.json'; $ack = Join-Path $T 'ack.txt'
  $c = @{ version = 3; theme = 'mac-classic'; general = @{ firstRunDone = $true }; pinned = $pins
    modules = @{ dock = @{ enabled = $true; replaceTaskbar = $false }; topBar = @{ enabled = $false }; hotCorners = @{ enabled = $false }; grabDesktops = @{ enabled = $false }; rightPanel = @{ enabled = $false }; notch = @{ enabled = $false } }
    overrides = @{ dock = @{ style = ($Styles[0] -split ':')[0]; stay = $true; window = @{ widgets = @() }; pro = @{ widgets = @() }; magnification = @{ enabled = $true } } } }
  [IO.File]::WriteAllText($conf, ($c | ConvertTo-Json -Depth 8)); [IO.File]::WriteAllText($list, (ConvertTo-Json $pins -Depth 4))
  $stage = New-Object DragStage; $stage.Show(); $stage.Raise(); [System.Windows.Forms.Application]::DoEvents()
  # A press on our own stage gives it the keyboard: Esc goes there, if the dock does not take it.
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  [D]::Line($b.X + [int]($b.Width / 2), $b.Y + [int]($b.Height / 2), 4)
  if ([D]::PidUnder() -ne $PID) { throw 'something lies over the stage' }
  [D]::Down(); [D]::Up(); for ($i = 0; $i -lt 10; $i++) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 30 }
  $env:APPDATA = Join-Path $T 'Roaming'; $env:LOCALAPPDATA = Join-Path $T 'Local'; $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $T 'Local\web'
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port --remote-debugging-address=127.0.0.1"
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply', '--dev-uncover', 'on' -PassThru
  & node (Join-Path $here 'dock-drag.mjs') $Port $ack $conf ($Styles -join ',') $list $(if ($Explorer) { Join-Path $T 'Drop folder\Dropped.txt' } else { '-' }) 2>&1 | ForEach-Object {
    [System.Windows.Forms.Application]::DoEvents()
    if ("$_" -notmatch '^DO (\d+) (\w+) ?(.*)$') { "  $_"; return }
    $n = $Matches[1]; $what = $Matches[2]; $more = @($Matches[3] -split ' ' | Where-Object { $_ })
    $say = 'ok'
    if ([D]::Somebody()) { $say = 'stop' }
    elseif ($what -eq 'LINE') { [D]::Line([int]$more[0], [int]$more[1], [int]$more[2]); if ([D]::Somebody()) { $say = 'stop' } }
    elseif ($what -eq 'DOWN') { if ([D]::PidUnder() -eq $p.Id) { [D]::Down(); $down = $true } else { $say = 'covered' } }
    elseif ($what -eq 'EXPLORER') {
      $dir = Join-Path $T 'Drop folder'; New-Item -ItemType Directory -Force $dir | Out-Null; 'dropped' | Set-Content (Join-Path $dir 'Dropped.txt')
      Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
      $sh = New-Object -ComObject Shell.Application; $had = @($sh.Windows() | ForEach-Object { [int64]$_.HWND })
      Start-Process explorer.exe -ArgumentList '/n,', "`"$dir`""
      for ($i = 0; $i -lt 30 -and -not $exp; $i++) { Start-Sleep -Milliseconds 250; $exp = $sh.Windows() | Where-Object { $had -notcontains [int64]$_.HWND -and $_.Document.Folder.Self.Path -eq $dir } | Select-Object -First 1 }
      $say = 'none'
      if ($exp) {
        $eh = [IntPtr][int64]$exp.HWND; [D]::Over($eh, $b.X + 300, $b.Y + 120, 900, 480); Start-Sleep -Milliseconds 900
        $name = New-Object System.Windows.Automation.OrCondition (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty, 'Dropped.txt')), (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty, 'Dropped'))
        $kind = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
        $el = [System.Windows.Automation.AutomationElement]::FromHandle($eh).FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.AndCondition $name, $kind))
        if ($el) { $r = $el.Current.BoundingRectangle; $say = "$([int]($r.X + [Math]::Min($r.Width / 2, 50))) $([int]($r.Y + $r.Height / 2))" }
      }
    }
    elseif ($what -eq 'GRAB') { if ([D]::IsUnder($eh)) { [D]::Down(); $down = $true } else { $say = 'covered' } }
    elseif ($what -eq 'UP') { [D]::Up(); $down = $false }
    elseif ($what -eq 'ESC') { if ([D]::PidOf([D]::GetForegroundWindow()) -in $PID, $p.Id) { [D]::Esc() } else { $say = 'elsewhere' } }
    elseif ($what -eq 'FREE') { $say = if ([D]::EscFree()) { 'free' } else { 'taken' } }
    elseif ($what -eq 'NOTE') { $q = Get-Process -Id $note.Id -ErrorAction SilentlyContinue; $say = if (-not $q) { 'ended' } elseif ([D]::PidOf($hwnd) -ne $note.Id) { 'another window' } elseif ([D]::IsIconic($hwnd)) { 'minimised' } elseif ($q.MainWindowTitle -ne $title) { 'another title' } else { 'same' } }
    elseif ($what -eq 'SHOT') {
      $m = New-Object System.Drawing.Bitmap ([int]$more[3]), ([int]$more[4]); $g = [System.Drawing.Graphics]::FromImage($m)
      $g.CopyFromScreen([int]$more[1], [int]$more[2], 0, 0, $m.Size); $g.Dispose(); $m.Save((Join-Path $Out "$($more[0]).png")); $m.Dispose()
    }
    if ($say -eq 'stop') { "  the pointer is at $([D]::Cursor() -join ','), left at $([D]::Left()) ($what $($more -join ' '))" }
    if ($say -eq 'stop' -and $down) { [D]::Up(); $down = $false }
    [IO.File]::WriteAllText($ack, "$n $say")
  }
  $code = $LASTEXITCODE
} finally {
  if ($down) { [D]::Up() }
  [void][D]::SetCursorPos($cursor[0], $cursor[1])
  $env:APPDATA = $was.a; $env:LOCALAPPDATA = $was.l; Remove-Item env:WEBVIEW2_USER_DATA_FOLDER, env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  if ($p) {
    $all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId); $ids = @($p.Id)
    do { $had = $ids.Count; $ids += @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object ProcessId) } while ($ids.Count -gt $had)
    foreach ($i in $ids) { if ($i -ne $note.Id) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue } }
  }
  if ($exp) { try { $exp.Quit() } catch { '  its Explorer window was closed already' } }   # only the one it opened
  if ($stage) { $stage.Close(); $stage.Dispose() }
  if ($note) { [void]$note.CloseMainWindow(); if (-not $note.WaitForExit(3000)) { Stop-Process -Id $note.Id -Force -ErrorAction SilentlyContinue } }
  Start-Sleep -Milliseconds 800; Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
"burst $([int]([DateTime]::Now - $t0).TotalSeconds) s; pictures in $Out"
if ($code) { 'dock-drag: FAIL'; exit 1 } else { 'dock-drag: PASS' }
