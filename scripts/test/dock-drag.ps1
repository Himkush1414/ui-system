<#
  dock-drag.ps1: things on the dock are moved with the real mouse, in the real app.

    powershell -ExecutionPolicy Bypass -File scripts\test\dock-drag.ps1 [-Style pro] [-Bin target\debug]

  Debug builds only, with --dev-dry-apply (the taskbar is never touched) and settings
  of its own in a test folder: the owner's are not read and not written. Pinned there:
  Notepad and two files of the test. One Notepad of the test runs. Pressed is only
  the first icon of the dock (always one of these three), and only when the window
  under the cursor is ours:
  moved to another place, let go; the same with Esc; then dragged off the dock.
  Notepad has to go on running all the time. Waits until the PC has rested for 20 s;
  stops when somebody moves the mouse. About 35 s.
#>
param([string]$Style = 'pro', [string]$Bin = 'target\debug', [int]$Wait = 60)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path; $root = Split-Path -Parent (Split-Path -Parent $here); Set-Location $root
$app = (Resolve-Path (Join-Path $Bin 'ui-system.exe')).Path
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { 'dock-drag: SKIP (Dream UI runs)'; exit 2 }
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class D {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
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
  [DllImport("user32.dll")] public static extern int GetWindowRgnBox(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  public delegate bool E(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(E f, IntPtr l);
  public static uint Idle() { var l = new I(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  public static int[] Cursor() { P p; GetCursorPos(out p); return new[] { p.x, p.y }; }
  public static uint PidAt(int x, int y) { P p; p.x = x; p.y = y; uint q; GetWindowThreadProcessId(GetAncestor(WindowFromPoint(p), 2), out q); return q; }
  public static uint PidOf(IntPtr h) { uint q; GetWindowThreadProcessId(h, out q); return q; }
  public static void Down() { mouse_event(2, 0, 0, 0, IntPtr.Zero); }
  public static void Up() { mouse_event(4, 0, 0, 0, IntPtr.Zero); }
  public static void Esc() { keybd_event(0x1B, 1, 0, IntPtr.Zero); keybd_event(0x1B, 1, 2, IntPtr.Zero); }
  public static void Line(int x, int y, int steps) { var c = Cursor(); for (int i = 1; i <= steps; i++) { SetCursorPos(c[0] + (x - c[0]) * i / steps, c[1] + (y - c[1]) * i / steps); mouse_event(1, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(12); } }
  public static IntPtr Dock(uint pid) { IntPtr best = IntPtr.Zero; int low = int.MinValue;
    EnumWindows((h, l) => { R r; if (PidOf(h) == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && r.Ri - r.L > 200 && r.B > low && r.T > 100) { low = r.B; best = h; } return true; }, IntPtr.Zero);
    return best; }
}
'@
[void][D]::SetProcessDPIAware()
$fails = 0
function Check($name, $ok, $detail = '') { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
$end = [DateTime]::Now.AddSeconds($Wait)
while ([D]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([D]::Idle() -lt 20000) { 'dock-drag: SKIP (the PC is in use)'; exit 2 }
$T = Join-Path $root ".tmp\drag-$PID"; $was = @{ a = $env:APPDATA; l = $env:LOCALAPPDATA }; $cursor = [D]::Cursor()
$down = $false; $p = $null; $note = $null; $t0 = [DateTime]::Now
try {
  foreach ($d in 'Roaming\UISystem', 'Local') { New-Item -ItemType Directory -Force (Join-Path $T $d) | Out-Null }
  $files = foreach ($n in 'First.txt', 'Second.txt') { $f = Join-Path $T $n; 'test' | Set-Content $f; $f }
  $exe = Join-Path $env:WINDIR 'System32\notepad.exe'
  $before = @(Get-Process Notepad, notepad -ErrorAction SilentlyContinue | ForEach-Object Id)
  Start-Process $exe -ArgumentList "`"$($files[0])`""
  Start-Sleep -Seconds 2
  $note = Get-Process Notepad, notepad -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if (-not $note) { 'dock-drag: SKIP (no Notepad of our own)'; exit 2 }
  $hwnd = $note.MainWindowHandle
  # Its key as the dock knows it: its path, or the id of the packaged one.
  $path = $note.Path; $key = if ($path -like '*\WindowsApps\*') { 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App' } else { $path.ToLower() }
  $target = if ($key -like '*!App') { "shell:AppsFolder\$key" } else { $path }
  $icon = if ($key -like '*!App') { $key } else { $path }
  $pins = @(@{ key = $key; name = 'Notepad'; target = $target; icon = $icon }) + @($files | ForEach-Object { @{ key = $_.ToLower(); name = (Split-Path -Leaf $_); target = $_; icon = $_ } })
  $conf = Join-Path $T 'Roaming\UISystem\config.json'
  $c = @{ version = 3; theme = 'mac-classic'; general = @{ firstRunDone = $true }; pinned = $pins
    modules = @{ dock = @{ enabled = $true; replaceTaskbar = $false }; topBar = @{ enabled = $false }; hotCorners = @{ enabled = $false }; grabDesktops = @{ enabled = $false }; rightPanel = @{ enabled = $false }; notch = @{ enabled = $false } }
    overrides = @{ dock = @{ style = $Style; stay = $true; window = @{ widgets = @() }; pro = @{ widgets = @() }; magnification = @{ enabled = $true } } } }
  [IO.File]::WriteAllText($conf, ($c | ConvertTo-Json -Depth 8))
  $env:APPDATA = Join-Path $T 'Roaming'; $env:LOCALAPPDATA = Join-Path $T 'Local'; $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $T 'Local\web'
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru
  Start-Sleep -Seconds 6
  $dock = [D]::Dock([uint32]$p.Id); if ($dock -eq [IntPtr]::Zero) { throw 'the dock is not there' }
  $w = New-Object D+R; $g = New-Object D+R; [void][D]::GetWindowRect($dock, [ref]$w); [void][D]::GetWindowRgnBox($dock, [ref]$g)
  $left = $w.L + $g.L; $y = $w.T + [int](($g.T + $g.B) / 2); $high = $g.B - $g.T
  function Order { @((Get-Content $conf -Raw | ConvertFrom-Json).pinned | ForEach-Object name) -join ' ' }
  function Ours($x) { $q = [D]::PidAt($x, $y); $q -eq $p.Id }
  function Same { (Get-Process -Id $note.Id -ErrorAction SilentlyContinue) -and [D]::PidOf($hwnd) -eq $note.Id -and -not [D]::IsIconic($hwnd) }
  # The first icon begins about a fifth of the dock's height inside the glass (and its shadow, 10 px).
  $x = $left + [int]($high * 0.62)
  function Take($to, $up) {
    [D]::Line($x, $y, 10); Start-Sleep -Milliseconds 300
    if (-not (Ours $x)) { throw 'something else lies over the dock' }
    [D]::Down(); $script:down = $true; Start-Sleep -Milliseconds 140
    [D]::Line($x + $to, $y - $up, 24); Start-Sleep -Milliseconds 350
    $c = [D]::Cursor(); if ([Math]::Abs($c[0] - $x - $to) -gt 2) { throw 'somebody moved the mouse' }
  }
  function Drop { [D]::Up(); $script:down = $false; Start-Sleep -Milliseconds 300; [D]::Line($x, $w.T - 200, 10); Start-Sleep -Milliseconds 1100 }
  "  dock $Style from x=$left, icon at $x,$y; Notepad $($note.Id)"
  Take ([int]($high * 1.35)) 0; Drop
  $o = Order
  Check 'Notepad was moved to another place, and it is saved' ($o -ne 'Notepad First.txt Second.txt' -and $o -match 'Notepad' -and @($o -split ' ').Count -eq 3) $o
  Check 'Notepad runs on, its window as it was' (Same)
  $now = Order
  Take ([int]($high * 1.35)) 0
  if ([D]::PidOf([D]::GetForegroundWindow()) -in $note.Id, $p.Id) { [D]::Esc(); Start-Sleep -Milliseconds 400; Drop; Check 'Esc: nothing changed' ((Order) -eq $now) (Order) } else { Drop; '  SKIP Esc (another window has the keyboard)' }
  $stuck = New-Object D+R; [void][D]::GetWindowRgnBox($dock, [ref]$stuck)
  Check 'the dock is at rest again: the same place takes clicks' ([Math]::Abs(($stuck.Ri - $stuck.L) - ($g.Ri - $g.L)) -le 2 -and ($stuck.B - $stuck.T) -eq $high) "$($stuck.L),$($stuck.T)-$($stuck.Ri),$($stuck.B) was $($g.L),$($g.T)-$($g.Ri),$($g.B)"
  $n = @((Order) -split ' ').Count
  Take 20 ([int]($high * 2.6)); Drop
  Check 'off the dock: one pinned thing less' (@((Order) -split ' ').Count -eq $n - 1) (Order)
  Check 'Notepad runs on after that too' (Same)
} finally {
  if ($down) { [D]::Up() }
  [void][D]::SetCursorPos($cursor[0], $cursor[1])
  $env:APPDATA = $was.a; $env:LOCALAPPDATA = $was.l; Remove-Item env:WEBVIEW2_USER_DATA_FOLDER -ErrorAction SilentlyContinue
  if ($p) {
    $all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId); $ids = @($p.Id)
    do { $had = $ids.Count; $ids += @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object ProcessId) } while ($ids.Count -gt $had)
    foreach ($i in $ids) { if ($i -ne $note.Id) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue } }
  }
  if ($note) { [void]$note.CloseMainWindow(); if (-not $note.WaitForExit(3000)) { Stop-Process -Id $note.Id -Force -ErrorAction SilentlyContinue } }
  Start-Sleep -Milliseconds 800; Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
"burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
if ($fails) { "dock-drag: $fails FAIL"; exit 1 } else { 'dock-drag: PASS' }
