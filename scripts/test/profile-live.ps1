<#
  UI profiles in the real app (debug build, UI Off, so Windows is not
  touched): export, change something, import it back, a bad file is refused
  with a plain message, nothing personal is in the file, this PC's own
  settings stay. config.json is restored; files this test made are removed.
    powershell -ExecutionPolicy Bypass -File scripts\test\profile-live.ps1 [-Bin target\debug]
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"
$cfg = Join-Path $dir "config.json"
$backup = Join-Path $dir "config.before-import.json"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfgBytes = [IO.File]::ReadAllBytes($cfg)
$hadBackup = Test-Path $backup
$file = Join-Path $env:TEMP "uis-profile-test-$PID.json"
$bad = Join-Path $env:TEMP "uis-profile-bad-$PID.json"
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name $detail"; $script:fails++ } }
function Dev([string[]]$a) { Start-Process $app -ArgumentList $a -Wait; Start-Sleep -Milliseconds 500 }
function LastLog($like) { (Get-Content $log -Tail 40 | Where-Object { $_ -like $like } | Select-Object -Last 1) }
function Cfg { [IO.File]::ReadAllText($cfg) | ConvertFrom-Json }
function DockPos($c) { if ($c.overrides.dock.position) { $c.overrides.dock.position } else { "bottom" } }
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 3
  $before = Cfg
  $pos0 = DockPos $before
  Dev '--dev-profile', 'export', ('"' + $file + '"')
  Check "export ok" ((LastLog "*dev-profile export:*") -like "*: ok") (LastLog "*dev-profile export:*")
  $text = if (Test-Path $file) { [IO.File]::ReadAllText($file) } else { "" }
  Check "file is a UI profile" ($text -like '*"kind": "ui-profile"*') ""
  Check "nothing personal in it" (-not ($text -match [regex]::Escape($env:USERNAME)) -and $text -notlike '*wallpaper*' -and $text -notlike '*appScale*' -and $text -notlike '*pinned*') ""
  # Change something, then import the profile back.
  $other = if ($pos0 -eq "left") { "right" } else { "left" }
  $json = '{"overrides":{"dock":{"position":"' + $other + '"}}}'
  Dev '--dev-config-patch', ('"' + ($json -replace '"', '\"') + '"')
  Check "changed before import" ((Cfg).overrides.dock.position -eq $other) ""
  Dev '--dev-profile', 'import', ('"' + $file + '"')
  Check "import ok" ((LastLog "*dev-profile import:*") -like "*: ok") (LastLog "*dev-profile import:*")
  $after = Cfg
  Check "import brought the profile back" ((DockPos $after) -eq $pos0) "position=$(DockPos $after)"
  Check "pinned apps kept" ((ConvertTo-Json $after.pinned -Compress) -eq (ConvertTo-Json $before.pinned -Compress)) ""
  Check "general settings kept" ((ConvertTo-Json $after.general -Compress) -eq (ConvertTo-Json $before.general -Compress)) ""
  Check "backup written first" (Test-Path $backup) ""
  Check "still Off" (Test-Path $marker) ""
  # A file that is not a profile is refused in plain words.
  [IO.File]::WriteAllText($bad, '{"theme":"x"}')
  Dev '--dev-profile', 'import', ('"' + $bad + '"')
  Check "bad file refused" ((LastLog "*dev-profile import:*") -like "*not a UI profile*") (LastLog "*dev-profile import:*")
  Check "nothing changed by the bad file" ((DockPos (Cfg)) -eq $pos0) ""
  # The real Export dialog: appears owned by UI, titled, and a close is a cancel.
  Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class UisD {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static IntPtr Find(uint pid, string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q); if (q != pid || !IsWindowVisible(h)) return true;
      var t = new StringBuilder(128); GetWindowTextW(h, t, 128); var c = new StringBuilder(64); GetClassNameW(h, c, 64);
      if (t.ToString() == title && c.ToString() == "#32770") { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
}
'@
  Dev '--dev-profile', 'dialog', 'x'
  $dlg = [IntPtr]::Zero
  for ($i = 0; $i -lt 40 -and $dlg -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 100; $dlg = [UisD]::Find([uint32]$p.Id, "Export UI profile") }
  Check "Export dialog appears" ($dlg -ne [IntPtr]::Zero) ""
  if ($dlg -ne [IntPtr]::Zero) { [void][UisD]::PostMessageW($dlg, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }
  Start-Sleep -Milliseconds 800
  Check "closing it is a cancel" ((LastLog "*dev-profile dialog:*") -like "*: cancelled") (LastLog "*dev-profile dialog:*")
  Check "log never names the file" (-not (Get-Content $log -Tail 60 | Where-Object { $_ -like "*uis-profile-test*" })) ""
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
  [IO.File]::WriteAllBytes($cfg, $cfgBytes)
  # Only files this test made.
  Remove-Item -LiteralPath $file, $bad -ErrorAction SilentlyContinue
  if (-not $hadBackup) { Remove-Item -LiteralPath $backup -ErrorAction SilentlyContinue }
  "config.json restored; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "profile-live: $fails FAILED" } else { "profile-live: all PASS" }
