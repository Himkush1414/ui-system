<#
  dock-size.ps1: the size and spacing sliders, and the edges, in the real app.

    powershell -ExecutionPolicy Bypass -File scripts\test\dock-size.ps1 [-Out <folder>] [-Styles pro,glass] [-Bin target\debug]

  Debug builds only, with --dev-dry-apply (the taskbar is never touched) and settings
  of its own in a test folder: the owner's are not read and not written. A plain
  stage of the test covers the screen, so no picture shows anything of the owner's;
  one Notepad of the test runs. No real mouse and no real keyboard: the sliders in
  Settings are pulled through the debugging port of the test's own WebView (this
  PC only, closed with it). For every dock: each slider from its least to its most,
  then the left and the right edge. Each time what is REALLY on the screen (a picture)
  is compared with where the page has the dock: the glass is native, and only a
  picture says where it is. Waits until the PC has rested for 20 s; stops when
  somebody comes back.
#>
param([string]$Out = '', [string[]]$Styles = @('glass', 'attached', 'shelf', 'bar', 'tiles', 'line', 'bare', 'window', 'pro'), [string]$Bin = 'target\debug', [int]$Wait = 60, [int]$Port = 9377)
$ErrorActionPreference = 'Stop'
if ($Styles.Count -eq 1) { $Styles = $Styles[0] -split ',' }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path; $root = Split-Path -Parent (Split-Path -Parent $here); Set-Location $root
$app = (Resolve-Path (Join-Path $Bin 'ui-system.exe')).Path
if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { 'dock-size: SKIP (Dream UI runs)'; exit 2 }
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Windows.Forms;
public class SizeStage : Form {
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  protected override bool ShowWithoutActivation { get { return true; } }
  public SizeStage() { FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; Bounds = Screen.PrimaryScreen.Bounds; BackColor = Color.FromArgb(0, 150, 60); Text = "UI System test stage"; }
  public void Raise() { ShowWindow(Handle, 4); SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x53); SetWindowPos(Handle, new IntPtr(-2), 0, 0, 0, 0, 0x53); }
}
public static class Z {
  [StructLayout(LayoutKind.Sequential)] struct I { public uint size, time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref I l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static uint Idle() { var l = new I(); l.size = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.time; }
  /// What differs clearly from the stage along the middle of the dock and across it: left, top, right, bottom.
  public static int[] Seen(Bitmap b, int cx, int cy, bool flat) {
    Func<int, int, bool> on = (x, y) => { var c = b.GetPixel(x, y); return Math.Abs(c.R - 0) + Math.Abs(c.G - 150) + Math.Abs(c.B - 60) > 60; };
    int l = -1, r = -1, t = -1, d = -1;
    if (flat) { for (int x = 0; x < b.Width; x++) if (on(x, cy)) { if (l < 0) l = x; r = x + 1; } }
    else { for (int y = 0; y < b.Height; y++) if (on(cx, y)) { if (t < 0) t = y; d = y + 1; } }
    return new[] { l, t, r, d };
  }
}
'@
[void][Z]::SetProcessDPIAware()
$end = [DateTime]::Now.AddSeconds($Wait)
while ([Z]::Idle() -lt 20000 -and [DateTime]::Now -lt $end) { Start-Sleep -Milliseconds 500 }
if ([Z]::Idle() -lt 20000) { 'dock-size: SKIP (the PC is in use)'; exit 2 }
$T = Join-Path $root ".tmp\size-$PID"; $was = @{ a = $env:APPDATA; l = $env:LOCALAPPDATA }
if (-not $Out) { $Out = Join-Path $root '.tmp\dock-size' }
New-Item -ItemType Directory -Force $Out | Out-Null; $Out = (Resolve-Path $Out).Path
$p = $null; $note = $null; $stage = $null; $code = 1; $t0 = [DateTime]::Now
try {
  foreach ($d in 'Roaming\UISystem', 'Local') { New-Item -ItemType Directory -Force (Join-Path $T $d) | Out-Null }
  $file = Join-Path $T 'Size test.txt'; 'test' | Set-Content $file
  $before = @(Get-Process Notepad, notepad -ErrorAction SilentlyContinue | ForEach-Object Id)
  Start-Process (Join-Path $env:WINDIR 'System32\notepad.exe') -ArgumentList "`"$file`"" -WindowStyle Minimized
  Start-Sleep -Seconds 2
  $note = Get-Process Notepad, notepad -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | Select-Object -First 1
  $stage = New-Object SizeStage; $stage.Show(); $stage.Raise(); [System.Windows.Forms.Application]::DoEvents()
  $np = Join-Path $env:WINDIR 'System32\notepad.exe'
  $pins = @(1..5 | ForEach-Object { @{ key = "size-test-$_"; name = "Test $_"; target = $np; icon = $np } })
  $c = @{ version = 3; theme = 'mac-classic'; general = @{ firstRunDone = $true }; pinned = $pins
    modules = @{ dock = @{ enabled = $true; replaceTaskbar = $false }; topBar = @{ enabled = $false }; hotCorners = @{ enabled = $false }; grabDesktops = @{ enabled = $false }; rightPanel = @{ enabled = $false }; notch = @{ enabled = $false } }
    overrides = @{ dock = @{ style = $Styles[0]; stay = $true } } }
  [IO.File]::WriteAllText((Join-Path $T 'Roaming\UISystem\config.json'), ($c | ConvertTo-Json -Depth 8))
  $env:APPDATA = Join-Path $T 'Roaming'; $env:LOCALAPPDATA = Join-Path $T 'Local'; $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $T 'Local\web'
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port --remote-debugging-address=127.0.0.1"
  $p = Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply', '--dev-uncover', 'on' -PassThru
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $code = 0
  & node (Join-Path $here 'dock-size.mjs') $Port $Out ($Styles -join ',') 2>&1 | ForEach-Object {
    [System.Windows.Forms.Application]::DoEvents()
    if ("$_" -match '^SHOT (\S+) (flat|side) (-?\d+) (-?\d+) (-?\d+) (-?\d+)$') {
      $name = $Matches[1]; $flat = $Matches[2] -eq 'flat'; $x, $y, $w, $h = [int]$Matches[3], [int]$Matches[4], [int]$Matches[5], [int]$Matches[6]
      if ([Z]::Idle() -lt 3000) { 'stop' | Set-Content (Join-Path $Out "$name.txt"); return }
      $m = New-Object System.Drawing.Bitmap $w, $h; $g = [System.Drawing.Graphics]::FromImage($m); $g.CopyFromScreen($b.X + $x, $b.Y + $y, 0, 0, $m.Size); $g.Dispose()
      # Beside the marks and the icons: near the inner side of the glass.
      $s = [Z]::Seen($m, [int]($w / 2), [int]($h / 2), $flat)
      $m.Save((Join-Path $Out "$name.png")); $m.Dispose()
      ($s -join ' ') | Set-Content (Join-Path $Out "$name.txt")
    } else { "  $_" }
  }
  $code = $LASTEXITCODE
} finally {
  $env:APPDATA = $was.a; $env:LOCALAPPDATA = $was.l; Remove-Item env:WEBVIEW2_USER_DATA_FOLDER, env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  if ($p) {
    $all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId); $ids = @($p.Id)
    do { $had = $ids.Count; $ids += @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object ProcessId) } while ($ids.Count -gt $had)
    foreach ($i in $ids) { if (-not $note -or $i -ne $note.Id) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue } }
  }
  if ($stage) { $stage.Close(); $stage.Dispose() }
  if ($note) { [void]$note.CloseMainWindow(); if (-not $note.WaitForExit(3000)) { Stop-Process -Id $note.Id -Force -ErrorAction SilentlyContinue } }
  Start-Sleep -Milliseconds 800; Remove-Item -LiteralPath $T -Recurse -Force -ErrorAction SilentlyContinue
}
"burst $([int]([DateTime]::Now - $t0).TotalSeconds) s; pictures in $Out"
if ($code) { 'dock-size: FAIL'; exit 1 } else { 'dock-size: PASS' }
