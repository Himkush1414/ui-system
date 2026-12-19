<#
  taskbar-space.ps1: the real taskbar test (needs the user's go-ahead; docs/SAFETY.md).

    powershell -ExecutionPolicy Bypass -File scripts\test\taskbar-space.ps1 [-Bin target\debug]

  At most 2 minutes, with the watchdog supervising throughout. UI System
  really hides the taskbar and releases its space for this session only
  (SPI_SETWORKAREA, not saved); auto-hide is never changed.

    A. start, "Keep"      -> taskbar hidden, work area = whole monitor, auto-hide
                             unchanged (live and registry), safety net armed;
                             held 20 s while the work area is sampled every second
    B. crash (kill app)   -> watchdog: taskbar visible, space reserved again
    C. start, no answer   -> after 15 s UI System turns itself Off: same checks
  -Quick: A held 8 s, then B only (about 15 s).
  -Heal (with -Quick): during A, act as Explorer would: show the taskbar and
  reserve its space again; UI System must undo both within 3 s (no half state).

  A hard deadline ends everything at 110 s (kill + watchdog --restore). Stops
  only UI System's own processes; leaves UI System Off.
#>
param([string]$Bin = "target\debug", [switch]$Quick, [switch]$Heal)
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$runOnce = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'
$fails = 0
$t0 = [DateTime]::Now
$deadline = $t0.AddSeconds(110)

Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class UisS {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] public static extern bool SystemParametersInfoW(uint a, uint b, ref R r, uint c);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  public static bool Reserve(int b) { var r = new R(); r.l = 0; r.t = 0; r.r = 1920; r.b = b; return SystemParametersInfoW(0x2F, 0, ref r, 2); }
  public static string Work() { var r = new R(); SystemParametersInfoW(0x30, 0, ref r, 0); return r.l + "," + r.t + "," + r.r + "," + r.b; }
}
'@
[void][UisS]::SetProcessDPIAware()

function Status { & $wd --status | Out-String | ConvertFrom-Json }
function Check($name, $cond, $detail = '') { if ($cond) { "  PASS $name $detail" } else { "  FAIL $name $detail"; $script:fails++ } }
function WaitFor($sec, [scriptblock]$cond) { $t = [DateTime]::Now.AddSeconds($sec); while ([DateTime]::Now -lt $t -and [DateTime]::Now -lt $deadline) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 200 }; return $false }
function Stuck { $v = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3').Settings; [bool]($v[8] -band 1) }
function Armed { $null -ne (Get-ItemProperty $runOnce -ErrorAction SilentlyContinue).UISystemRecovery }
function Ours { @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue) }
function Alive($id) { $null -ne (Get-Process -Id $id -ErrorAction SilentlyContinue) }
function T { "{0,3} s" -f [int]([DateTime]::Now - $t0).TotalSeconds }

if ((Ours).Count) { throw "UI System is already running; stop it first" }
$base = Status
if ($base.applied) { throw "changes are applied before the test" }
$baseWork = [UisS]::Work(); $baseStuck = Stuck
Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$fullWork = "$($b.Left),$($b.Top),$($b.Right),$($b.Bottom)"
"baseline: visible=$($base.taskbar_visible) autohide=$($base.taskbar_autohide) StuckRects3=$baseStuck work=$baseWork"
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }

function Start-On {
  Remove-Item $marker -ErrorAction SilentlyContinue
  $p = Start-Process $app -ArgumentList '--autostart' -PassThru
  Write-Host "$(T) started app $($p.Id)"
  $p
}
function Restored($label) {
  Check "$label taskbar visible" (WaitFor 8 { (Status).taskbar_visible })
  Check "$label space reserved again" (WaitFor 8 { [UisS]::Work() -eq $baseWork }) "work=$([UisS]::Work())"
  Check "$label auto-hide untouched" (((Status).taskbar_autohide -eq $base.taskbar_autohide) -and ((Stuck) -eq $baseStuck))
  Check "$label nothing applied, safety net disarmed" ((-not (Status).applied) -and -not (Armed))
}

try {
  "A. on, kept"
  $p = Start-On
  Check "taskbar hidden" (WaitFor 15 { -not (Status).taskbar_visible })
  Start-Process $app -ArgumentList '--dev-confirm', 'keep' -Wait
  Check "space released (work area = whole monitor)" (WaitFor 5 { [UisS]::Work() -eq $fullWork }) "work=$([UisS]::Work())"
  Check "auto-hide untouched (live and registry)" (((Status).taskbar_autohide -eq $base.taskbar_autohide) -and ((Stuck) -eq $baseStuck))
  Check "safety net armed" (Armed)
  $hold = if ($Quick) { 8 } else { 20 }
  $samples = @(); for ($i = 0; $i -lt $hold -and [DateTime]::Now -lt $deadline; $i++) { Start-Sleep 1; $samples += [UisS]::Work() }
  $off = @($samples | Where-Object { $_ -ne $fullWork })
  Check "space stayed released for $hold s" ($off.Count -eq 0) "($($off.Count) of $($samples.Count) samples differed)"
  Check "taskbar stayed hidden" (-not (Status).taskbar_visible)
  if ($Heal) {
    [void][UisS]::ShowWindow([UisS]::FindWindowW("Shell_TrayWnd", $null), 8)   # SW_SHOWNA, as Explorer does
    Check "heal: taskbar hidden again within 3 s" (WaitFor 3 { -not (Status).taskbar_visible })
    [void][UisS]::Reserve([int]($baseWork.Split(',')[3]))                        # Explorer's recompute
    Check "heal: space released again within 3 s" (WaitFor 3 { [UisS]::Work() -eq $fullWork }) "work=$([UisS]::Work())"
  }
  Check "app kept running" (Alive $p.Id)

  "B. crash $(T)"
  Stop-Process -Id $p.Id -Force
  Restored "crash:"

  if (-not $Quick) {
    "C. on, no answer $(T)"
    $p = Start-On
    Check "taskbar hidden" (WaitFor 15 { -not (Status).taskbar_visible })
    Check "space released" (WaitFor 5 { [UisS]::Work() -eq $fullWork })
    Check "turned itself Off within 15 s + margin" (WaitFor 22 { -not (Status).applied })
    Restored "revert:"
    Check "app exited" (WaitFor 8 { -not (Alive $p.Id) })
  }
} finally {
  Ours | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  if ((Status).applied -or -not (Status).taskbar_visible -or [UisS]::Work() -ne $baseWork) { "  cleanup: restoring"; & $wd --restore | Out-Null }
  if ($markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -ErrorAction SilentlyContinue }
  "  test took $(T); work=$([UisS]::Work()) visible=$((Status).taskbar_visible)"
}
if ($fails -eq 0) { "taskbar-space: PASS" } else { "taskbar-space: $fails FAIL" }
exit $fails
