<#
  safety-check.ps1: is Windows in its normal state? (docs/SAFETY.md)

    powershell -ExecutionPolicy Bypass -File scripts\safety-check.ps1              check
    powershell -ExecutionPolicy Bypass -File scripts\safety-check.ps1 -Start       check, then remember desktop icon positions for this session
    powershell -ExecutionPolicy Bypass -File scripts\safety-check.ps1 -CreateOriginals   one time only: record the originals

  Read-only, except -CreateOriginals (writes the originals folder once) and
  -Start (writes the session icon snapshot). Never changes a Windows setting.
  Checks:
    1. no UI System process is running (app or watchdog, any install location)
    2. the taskbar windows exist and are visible
    3. taskbar auto-hide equals the original (live state and the registry)
    4. reserved screen space equals the taskbar: every monitor's work area is
       the monitor minus the taskbar (auto-hide off) or the whole monitor (on)
    5. desktop icons: shown or hidden as originally, the original set present,
       and (with -Start earlier in the session) the same count and positions
    6. UI System's backup is not marked "applied" (nothing left to restore)
    7. the logon safety net (RunOnce UISystemRecovery) is not left armed
    8. UI System's settings (config.json) are readable; the modules in it are
       listed (only the Dock with "Replace the Windows taskbar" may ever hide
       the taskbar, and with no UI System process nothing may be hidden)
  Exit code = number of failures. Last line: "Windows state: normal" only if
  every check passed.
#>
param([switch]$Start, [switch]$CreateOriginals)
$ErrorActionPreference = 'Stop'
$Originals = Join-Path $env:APPDATA 'UISystem-Originals'
$OrigFile = Join-Path $Originals 'originals.json'
$SessionIcons = Join-Path $env:LOCALAPPDATA 'UISystem\session-icons.json'

Add-Type -AssemblyName System.Windows.Forms, UIAutomationClient, UIAutomationTypes
if (-not ('UisSafe.W' -as [type])) {
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
namespace UisSafe {
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct ABD { public int cb; public IntPtr h; public uint msg; public uint edge; public RECT rc; public IntPtr lp; }
  [DllImport("shell32.dll")] public static extern UIntPtr SHAppBarMessage(uint m, ref ABD d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr SendMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  public static int AutoHideState() {
    var d = new ABD(); d.cb = Marshal.SizeOf(d); d.h = FindWindowW("Shell_TrayWnd", null);
    return (int)SHAppBarMessage(4, ref d).ToUInt32();   // ABM_GETSTATE
  }
  public static IntPtr DesktopListView() {
    IntPtr found = IntPtr.Zero;
    IntPtr dv = FindWindowExW(FindWindowW("Progman", null), IntPtr.Zero, "SHELLDLL_DefView", null);
    if (dv == IntPtr.Zero) {
      EnumWindows((h, l) => {
        IntPtr v = FindWindowExW(h, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (v != IntPtr.Zero) { dv = v; return false; }
        return true;
      }, IntPtr.Zero);
    }
    if (dv != IntPtr.Zero) found = FindWindowExW(dv, IntPtr.Zero, "SysListView32", null);
    return found;
  }
}
}
'@
}
[void][UisSafe.W]::SetProcessDPIAware()

function Get-Taskbars {
  $list = @()
  $h = [UisSafe.W]::FindWindowW('Shell_TrayWnd', $null)
  if ($h -ne [IntPtr]::Zero) { $list += $h }
  $a = [IntPtr]::Zero
  while (($a = [UisSafe.W]::FindWindowExW([IntPtr]::Zero, $a, 'Shell_SecondaryTrayWnd', $null)) -ne [IntPtr]::Zero) { $list += $a }
  foreach ($w in $list) {
    $r = New-Object UisSafe.W+RECT; [void][UisSafe.W]::GetWindowRect($w, [ref]$r)
    [pscustomobject]@{ Hwnd = $w; Visible = [UisSafe.W]::IsWindowVisible($w); L = $r.L; T = $r.T; R = $r.R; B = $r.B }
  }
}

function Get-StuckAutoHide {
  $v = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3' -ErrorAction SilentlyContinue).Settings
  if ($v) { [bool]($v[8] -band 1) } else { $null }
}

function Get-DesktopIcons {
  $lv = [UisSafe.W]::DesktopListView()
  if ($lv -eq [IntPtr]::Zero) { return [pscustomobject]@{ Shown = $false; Count = -1; Icons = @() } }
  $count = [int][UisSafe.W]::SendMessageW($lv, 0x1004, [IntPtr]::Zero, [IntPtr]::Zero)   # LVM_GETITEMCOUNT (no cross-process memory)
  $el = [System.Windows.Automation.AutomationElement]::FromHandle($lv)
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
  $icons = @($el.FindAll([System.Windows.Automation.TreeScope]::Children, $cond) | ForEach-Object {
    $b = $_.Current.BoundingRectangle
    [pscustomobject]@{ Name = $_.Current.Name; X = [int]$b.X; Y = [int]$b.Y }
  } | Sort-Object Name)
  [pscustomobject]@{ Shown = [UisSafe.W]::IsWindowVisible($lv); Count = $count; Icons = $icons }
}

function Get-HideIcons {
  $v = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced' -ErrorAction SilentlyContinue).HideIcons
  if ($null -eq $v) { 0 } else { [int]$v }
}

function Get-OurProcesses {
  @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessName -in 'ui-system', 'ui-system-watchdog' -or
    ($_.Path -and ($_.Path -like "$env:LOCALAPPDATA\Programs\UISystem\*"))
  })
}

# ---------------------------------------------------------------- originals
if ($CreateOriginals) {
  if (Test-Path $OrigFile) { Write-Host "originals already exist at $Originals; they are never overwritten"; exit 0 }
  if ((Get-OurProcesses).Count -gt 0) { throw 'UI System is running: originals can only be recorded while it is fully off' }
  $tbs = @(Get-Taskbars)
  if ($tbs.Count -eq 0 -or -not ($tbs | Where-Object { $_.Visible })) { throw 'the taskbar is not visible: Windows is not in a normal state, refusing to record originals' }
  New-Item -ItemType Directory -Force -Path $Originals | Out-Null
  $stuck = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3').Settings
  $runNames = @((Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' -and $_.Name -ne 'UISystem' } | ForEach-Object Name)
  $o = [ordered]@{
    recordedAt   = (Get-Date).ToString('o')
    note         = 'Original Windows state before UI System. Written once, never overwritten. Values UI System adds itself (the Run value UISystem) are excluded.'
    autoHide     = [bool]([UisSafe.W]::AutoHideState() -band 1)
    stuckRects3  = (($stuck | ForEach-Object { $_.ToString('x2') }) -join '')
    taskbars     = @($tbs | ForEach-Object { [ordered]@{ L = $_.L; T = $_.T; R = $_.R; B = $_.B } })
    monitors     = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { [ordered]@{ name = $_.DeviceName; bounds = "$($_.Bounds)"; work = "$($_.WorkingArea)" } })
    hideIcons    = Get-HideIcons
    desktopIcons = (Get-DesktopIcons).Icons
    wallpaper    = (Get-ItemProperty 'HKCU:\Control Panel\Desktop').WallPaper
    runValues    = $runNames
  }
  ($o | ConvertTo-Json -Depth 5) | Set-Content -LiteralPath $OrigFile -Encoding ASCII
  # Full copies of every key UI System touches or reads, for manual recovery.
  $keys = @{
    'StuckRects3.reg'      = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3'
    'Run.reg'              = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run'
    'ExplorerAdvanced.reg' = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
    'ControlPanelDesktop.reg' = 'HKCU\Control Panel\Desktop'
  }
  foreach ($k in $keys.Keys) { & reg.exe export $keys[$k] (Join-Path $Originals $k) /y | Out-Null }
  Get-ChildItem $Originals -File | ForEach-Object { $_.IsReadOnly = $true }
  Write-Host "originals recorded in $Originals"
}

if (-not (Test-Path $OrigFile)) { throw "no originals at $OrigFile; run with -CreateOriginals once while Windows is normal" }
$orig = Get-Content -LiteralPath $OrigFile -Raw | ConvertFrom-Json

# ---------------------------------------------------------------- checks
$fails = 0
function Check([string]$name, [bool]$ok, [string]$detail) {
  if ($ok) { Write-Host "  PASS  $name  $detail" } else { Write-Host "  FAIL  $name  $detail"; $script:fails++ }
}

$procs = Get-OurProcesses
Check 'no UI System process' ($procs.Count -eq 0) (($procs | ForEach-Object { "$($_.ProcessName)#$($_.Id)" }) -join ' ')

$tbs = @(Get-Taskbars)
Check 'taskbar windows exist' ($tbs.Count -ge 1) "count=$($tbs.Count)"
foreach ($t in $tbs) { Check 'taskbar visible' $t.Visible ("rect={0},{1},{2},{3}" -f $t.L, $t.T, $t.R, $t.B) }

$live = [bool]([UisSafe.W]::AutoHideState() -band 1)
$reg = Get-StuckAutoHide
Check 'auto-hide equals original' ($live -eq [bool]$orig.autoHide) "live=$live original=$($orig.autoHide)"
Check 'auto-hide registry equals original' ($reg -eq [bool]$orig.autoHide) "StuckRects3=$reg"

foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
  $b = $s.Bounds; $exp = New-Object System.Drawing.Rectangle $b.X, $b.Y, $b.Width, $b.Height
  if (-not $live) {
    foreach ($t in $tbs) {
      if ($t.L -ge $b.Left - 2 -and $t.R -le $b.Right + 2 -and $t.T -ge $b.Top - 2 -and $t.B -le $b.Bottom + 2) {
        $w = $t.R - $t.L; $h = $t.B - $t.T
        if ($w -ge $h) {
          if ($t.T -le $b.Top) { $exp = New-Object System.Drawing.Rectangle $b.X, ($b.Y + $h), $b.Width, ($b.Height - $h) }
          else { $exp = New-Object System.Drawing.Rectangle $b.X, $b.Y, $b.Width, ($b.Height - $h) }
        } else {
          if ($t.L -le $b.Left) { $exp = New-Object System.Drawing.Rectangle ($b.X + $w), $b.Y, ($b.Width - $w), $b.Height }
          else { $exp = New-Object System.Drawing.Rectangle $b.X, $b.Y, ($b.Width - $w), $b.Height }
        }
      }
    }
  }
  $wa = $s.WorkingArea
  Check "reserved space equals the taskbar ($($s.DeviceName))" ($wa -eq $exp) "work=$wa expected=$exp"
}

$di = Get-DesktopIcons
$hide = Get-HideIcons
$wantShown = ([int]$orig.hideIcons -eq 0)
Check 'desktop icons shown/hidden as originally' ($di.Shown -eq $wantShown -and $hide -eq [int]$orig.hideIcons) "listViewVisible=$($di.Shown) HideIcons=$hide (original $($orig.hideIcons))"
$origNames = @($orig.desktopIcons | ForEach-Object Name | Sort-Object)
$liveNames = @($di.Icons | ForEach-Object Name | Sort-Object)
$missing = @($origNames | Where-Object { $_ -notin $liveNames })
Check 'desktop icons present' ($di.Count -ge 0 -and $missing.Count -eq 0) ("{0} icons{1}" -f $di.Count, $(if ($missing.Count) { "; missing: " + ($missing -join ', ') } else { '' }))
if (Test-Path $SessionIcons) {
  $snap = Get-Content $SessionIcons -Raw | ConvertFrom-Json
  Check 'desktop icon count as at session start' ($di.Count -eq [int]$snap.count) "now=$($di.Count) start=$($snap.count)"
  $moved = @($snap.icons | Where-Object { $s0 = $_; $now = $di.Icons | Where-Object { $_.Name -eq $s0.Name } | Select-Object -First 1; $now -and ([math]::Abs($now.X - $s0.X) -gt 2 -or [math]::Abs($now.Y - $s0.Y) -gt 2) } | ForEach-Object Name)
  Check 'desktop icons in place' ($moved.Count -eq 0) $(if ($moved.Count) { 'moved: ' + ($moved -join ', ') } elseif ($di.Shown) { 'vs session start' } else { '(icons hidden by your setting: positions not readable, count checked)' })
}

$bk = Join-Path $env:APPDATA 'UISystem\backup.json'
if (Test-Path $bk) {
  $raw = [IO.File]::ReadAllText($bk).TrimStart([char]0xFEFF)
  $applied = $false; try { $applied = [bool]($raw | ConvertFrom-Json).applied } catch { $applied = $true }
  Check 'nothing left to restore' (-not $applied) "backup applied=$applied"
}

# The logon safety net (a RunOnce value UI System writes only while its changes
# are applied) must be gone once Windows is back to normal.
$ro = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce' -ErrorAction SilentlyContinue).UISystemRecovery
Check 'logon safety net not left armed' ($null -eq $ro) $(if ($ro) { "RunOnce UISystemRecovery=$ro" } else { '' })

# 8. Settings and modules (docs/FEATURES.md). Off or not, with no process
# running, checks 1-7 already prove nothing of any module is left behind; this
# records which modules would act, and that the file can be read.
$cfgPath = Join-Path $env:APPDATA 'UISystem\config.json'
if (Test-Path $cfgPath) {
  $cfgOk = $true; $cfgJson = $null
  try { $cfgJson = [IO.File]::ReadAllText($cfgPath).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { $cfgOk = $false }
  Check 'settings readable' $cfgOk "version=$(if ($cfgJson) { $cfgJson.version })"
  if ($cfgJson -and $cfgJson.modules) {
    $onIds = @($cfgJson.modules.PSObject.Properties | Where-Object { $_.Value.enabled } | ForEach-Object { $_.Name })
    $replace = [bool]($cfgJson.modules.dock.enabled -and $cfgJson.modules.dock.replaceTaskbar)
    Write-Host ("  info  modules on: {0}; taskbar replaced while on: {1}; switched {2}" -f ($(if ($onIds.Count) { $onIds -join ', ' } else { 'none' })), $replace, $(if (Test-Path (Join-Path $env:APPDATA 'UISystem\suspended')) { 'Off' } else { 'On' }))
  }
}

if ($Start) {
  New-Item -ItemType Directory -Force -Path (Split-Path $SessionIcons) | Out-Null
  ([ordered]@{ count = $di.Count; icons = @($di.Icons) } | ConvertTo-Json -Depth 4) | Set-Content -LiteralPath $SessionIcons -Encoding ASCII
  Write-Host "  (desktop icon positions remembered for this session)"
}

if ($fails -eq 0) { Write-Host 'Windows state: normal' } else { Write-Host "Windows state: NOT normal ($fails failure(s))" }
exit $fails
