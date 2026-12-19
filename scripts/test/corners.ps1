<#
  corners.ps1: hot corners act only after a rest in the exact corner.

    powershell -ExecutionPolicy Bypass -File scripts\test\corners.ps1 [-Bin target\debug]

  Debug builds only; UI System runs with --dev-dry-apply, so the taskbar is never
  touched and hot corners only write what they would do to the log (nothing
  really sleeps, locks or opens). Default corners: top right Start, bottom left
  Sleep (asks first), bottom right the window overview, top left the screen saver.
  The cursor (SetCursorPos only, no clicks):
    1. top right 0.2 s, away (a pass)            -> nothing
    2. 6 px from the top-right corner, 0.8 s     -> nothing (an edge, not the corner)
    3. top right 0.8 s                           -> "hot corner tr: start"
    4. top left 0.8 s                            -> "hot corner tl: screensaver"
    5. bottom left 0.8 s, then away              -> sleep note shown, then cancelled
    6. bottom right 0.8 s                        -> "hot corner br: overview"
    7. bottom left 1.9 s                         -> "hot corner bl: sleep" (after the note)
  Waits for 3 s without user input and stops if the user moves the mouse.
  About 25 s; leaves UI System Off and the cursor where it was.
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
$fails = 0
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class UisC {
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cb; public uint t; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LII i);
  public static uint LastInput() { var i = new LII(); i.cb = 8; GetLastInputInfo(ref i); return i.t; }
}
'@
[void][UisC]::SetProcessDPIAware()
$scr = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$W = $scr.Width; $H = $scr.Height; $cx = [int]($W / 2); $cy = [int]($H / 2)
function Check($name, $cond) { if ($cond) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
function Pump($ms) { $t = [DateTime]::Now.AddMilliseconds($ms); while ([DateTime]::Now -lt $t) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 15 } }
function At($x, $y, $ms) {
  [void][UisC]::SetCursorPos($x, $y); Pump $ms
  $c = New-Object System.Drawing.Point; [void][UisC]::GetCursorPos([ref]$c)
  if ($c.X -ne $x -or $c.Y -ne $y) { throw "the mouse moved during the test (user input): stopped" }
}
# Hot-corner lines written to the log since $script:mark.
function NewLines { @(Get-Content $log -Encoding UTF8 | Select-Object -Skip $script:mark | Where-Object { $_ -match 'hot corner' }) }
function Mark { $script:mark = @(Get-Content $log -Encoding UTF8).Count }

if (@(Get-Process ui-system, ui-system-watchdog -EA SilentlyContinue).Count) { throw "UI System is already running" }
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }
$p0 = New-Object System.Drawing.Point; [void][UisC]::GetCursorPos([ref]$p0)
try {
  Remove-Item $marker -EA SilentlyContinue
  Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' | Out-Null
  Pump 5000
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  Pump 1000
  $t = [DateTime]::Now.AddSeconds(30)
  do { $li = [UisC]::LastInput(); Pump 3000 } while ([UisC]::LastInput() -ne $li -and [DateTime]::Now -lt $t)

  Mark; At ($W - 1) 0 200; At $cx $cy 300
  Check "1. a pass through the top-right corner: nothing" ((NewLines).Count -eq 0)
  Mark; At ($W - 7) 0 800; At $cx $cy 200
  Check "2. 6 px along the top edge from the corner: nothing" ((NewLines).Count -eq 0)
  Mark; At ($W - 1) 0 800; At $cx $cy 300
  $l = @(NewLines); Check "3. top right rest: Start (dry run)" ($l.Count -eq 1 -and $l[0] -match 'hot corner tr: start \(dry run')
  Mark; At 0 0 800; At $cx $cy 200
  $l = @(NewLines); Check "4. top left rest: screen saver (dry run)" ($l.Count -eq 1 -and $l[0] -match 'hot corner tl: screensaver \(dry run')
  Mark; At 0 ($H - 1) 800; At $cx $cy 300
  $l = @(NewLines); Check "5. bottom left 0.8 s then away: sleep cancelled, not done" ($l.Count -eq 1 -and $l[0] -match 'sleep cancelled')
  Mark; At ($W - 1) ($H - 1) 800; At $cx $cy 300
  $l = @(NewLines); Check "6. bottom right rest: window overview (dry run)" ($l.Count -eq 1 -and $l[0] -match 'hot corner br: overview \(dry run')
  Mark; At 0 ($H - 1) 1900; At $cx $cy 400
  $l = @(NewLines); Check "7. bottom left 1.9 s: sleep after the note (dry run), once" ($l.Count -eq 1 -and $l[0] -match 'hot corner bl: sleep \(dry run')
} finally {
  [void][UisC]::SetCursorPos($p0.X, $p0.Y)
  Get-Process ui-system, ui-system-watchdog -EA SilentlyContinue | Stop-Process -Force
  Start-Sleep 1
  if ((& $wd --status | Out-String | ConvertFrom-Json).applied) { & $wd --restore | Out-Null }
  if ($markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -EA SilentlyContinue }
}
if ($fails -eq 0) { "corners: PASS" } else { "corners: $fails FAIL" }
exit $fails
