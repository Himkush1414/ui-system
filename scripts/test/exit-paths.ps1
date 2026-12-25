<#
  exit-paths.ps1: burst tests for UI System's exit paths (docs/SAFETY.md).

    powershell -ExecutionPolicy Bypass -File scripts\test\exit-paths.ps1 -Burst <name> [-Bin target\debug]

  Debug builds only. Every burst starts the app with --dev-dry-apply: the
  backup is marked applied, the logon safety net is armed and the watchdog
  supervises, but the taskbar is never touched. The burst has settings of its own
  (the Dock in the taskbar's place, nothing else); config.json is written back byte
  for byte. So the detection and restore
  paths run for real while Windows stays as it is. Each burst lasts well under
  2 minutes, stops only UI System's own processes, and leaves UI System Off.

  Bursts:
    revert      no answer to "Keep UI System on?" -> Off after 15 s, restored, app exits
    keep        "Keep" -> stays on; then a crash (kill) -> watchdog restores
    watchdog    the watchdog is killed -> app restores, new watchdog, applied again
    hang        main thread blocked -> watchdog ends the app within ~10 s, restores, Off
    signout     sign-out delivered to the app's hub -> app restores at once
    signout-wd  sign-out delivered to the watchdog's window -> watchdog restores
    powerloss   both processes die without restoring -> RunOnce armed; running
                its command (as Windows does at logon) restores and disarms
    startup     both die without restoring -> the next app start restores, even while Off
#>
param([Parameter(Mandatory)][string]$Burst, [string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$wd = (Resolve-Path (Join-Path $Bin "ui-system-watchdog.exe")).Path
$marker = Join-Path $env:APPDATA "UISystem\suspended"
$runOnce = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'
$fails = 0
$t0 = [DateTime]::Now

Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class UisX {
  [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  public static bool EndSession(IntPtr h) {
    IntPtr r;
    SendMessageTimeoutW(h, 0x11, IntPtr.Zero, (IntPtr)0x80000000, 2, 5000, out r);      // WM_QUERYENDSESSION, ENDSESSION_LOGOFF
    return SendMessageTimeoutW(h, 0x16, (IntPtr)1, (IntPtr)0x80000000, 2, 8000, out r) != IntPtr.Zero; // WM_ENDSESSION
  }
}
'@

function Status { & $wd --status | Out-String | ConvertFrom-Json }
function Check($name, $cond) { if ($cond) { "  PASS $name" } else { "  FAIL $name"; $script:fails++ } }
function WaitFor($sec, [scriptblock]$cond) { $t = [DateTime]::Now.AddSeconds($sec); while ([DateTime]::Now -lt $t) { if (& $cond) { return $true }; Start-Sleep -Milliseconds 250 }; return $false }
function Armed { $null -ne (Get-ItemProperty $runOnce -ErrorAction SilentlyContinue).UISystemRecovery }
# The test build only: a Dream UI the person opened meanwhile is never stopped.
function Ours { @(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $app -or $_.Path -eq $wd }) }
function Alive($id) { $null -ne (Get-Process -Id $id -ErrorAction SilentlyContinue) }
$appLog = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
$logFrom = if (Test-Path $appLog) { (Get-Item $appLog).Length } else { 0 }
# Only the lines this burst added to app.log.
function Log {
  if (-not (Test-Path $appLog)) { return @() }
  $fs = [IO.File]::Open($appLog, 'Open', 'Read', 'ReadWrite')
  try { $from = [Math]::Min($logFrom, $fs.Length); [void]$fs.Seek($from, 'Begin'); (New-Object IO.StreamReader($fs)).ReadToEnd() -split "`n" } finally { $fs.Close() }
}
function WatchdogOf($appId) { Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $appId*" } | Select-Object -First 1 }

function Start-On([switch]$ByHand) {
  # UI System On for this burst only; the marker is put back at the end. At
  # sign-in it brings everything back (bringAllBack); by hand it asks first.
  Remove-Item $marker -ErrorAction SilentlyContinue
  $p = if ($ByHand) { Start-Process $app -ArgumentList '--dev-dry-apply' -PassThru } else { Start-Process $app -ArgumentList '--autostart', '--dev-dry-apply' -PassThru }
  if (-not (WaitFor 20 { $s = Status; $s.applied -and $s.app_pid -eq $p.Id })) { throw "app $($p.Id) did not apply (dry) in 20 s" }
  Write-Host "  app $($p.Id) on (dry apply), $([int]([DateTime]::Now - $t0).TotalSeconds) s"
  $p
}
function Answer($what) { Start-Process $app -ArgumentList "--dev-confirm", $what -Wait }

if (@(Get-Process ui-system, ui-system-watchdog -ErrorAction SilentlyContinue).Count) { throw "UI System is already running; stop it first" }
if ((Status).applied) { throw "changes are applied before the test" }
$markerWas = if (Test-Path $marker) { [IO.File]::ReadAllBytes($marker) } else { $null }
& (Join-Path $PSScriptRoot 'keep.ps1')   # a copy on disk first
$cfg = Join-Path $env:APPDATA "UISystem\config.json"; $cfgWas = [IO.File]::ReadAllBytes($cfg)
$mods = @{}; foreach ($m in 'topBar','clock','controlCentre','hotCorners','desktopStrip','windowOverview','rightPanel','grabDesktops','screensaver','browserProfiles','launcher','quickNotes','systemMonitor','notch') { $mods[$m] = @{ enabled = $false } }
$mods.dock = @{ enabled = $true; replaceTaskbar = $true }
$own = @{ version = ([Text.Encoding]::UTF8.GetString($cfgWas) | ConvertFrom-Json).version; theme = 'mac-classic'; modules = $mods; general = @{ firstRunDone = $true; startWithWindows = $false; bringAllBack = $true } }

"burst: $Burst"
try {
  [IO.File]::WriteAllText($cfg, ($own | ConvertTo-Json -Depth 6))
  switch ($Burst) {
    'revert' {
      $p = Start-On -ByHand
      Check "RunOnce safety net armed while applied" (Armed)
      Check "app still on at 10 s (dialog counting down)" ((Start-Sleep 10) -or ((Alive $p.Id) -and (Status).applied))
      Check "Off within 15 s + margin" (WaitFor 12 { -not (Status).applied })
      Check "suspended marker written" (Test-Path $marker)
      Check "RunOnce disarmed" (-not (Armed))
      Check "only Settings is left" ((Alive $p.Id) -and -not (Status).applied)
      Check "log: not confirmed" ((Log | Select-String "not confirmed within 15 s").Count -ge 1)
    }
    'keep' {
      $p = Start-On -ByHand
      Start-Sleep 2; Answer keep
      Start-Sleep 16
      Check "kept: still applied after 18 s" ((Status).applied -and (Alive $p.Id))
      Check "kept: no suspended marker" (-not (Test-Path $marker))
      Stop-Process -Id $p.Id -Force
      Check "crash: watchdog restored" (WaitFor 8 { -not (Status).applied })
      Check "crash: RunOnce disarmed" (-not (Armed))
    }
    'watchdog' {
      $p = Start-On
      Start-Sleep 2; Answer keep
      $w = WatchdogOf $p.Id
      Check "watchdog found" ($null -ne $w)
      Stop-Process -Id $w.ProcessId -Force
      Check "app restored after the watchdog died" ((Log | Select-String "watchdog exited: restoring").Count -ge 1 -or (WaitFor 5 { (Log | Select-String "watchdog exited: restoring").Count -ge 1 }))
      Check "new watchdog started" (WaitFor 10 { $n = WatchdogOf $p.Id; $n -and $n.ProcessId -ne $w.ProcessId })
      Check "applied again under the new watchdog" (WaitFor 10 { (Status).applied })
      Stop-Process -Id $p.Id -Force
      Check "crash: restored" (WaitFor 8 { -not (Status).applied })
    }
    'hang' {
      $p = Start-On
      Start-Sleep 2; Answer keep
      Start-Sleep 3
      Start-Process $app -ArgumentList "--dev-hang", "45"
      $h0 = [DateTime]::Now
      Check "app ended by the watchdog within 35 s" (WaitFor 35 { -not (Alive $p.Id) })
      "  ended after $([int]([DateTime]::Now - $h0).TotalSeconds) s of hang"
      Check "restored" (WaitFor 5 { -not (Status).applied })
      Check "left Off (marker 'hung')" ((Test-Path $marker) -and ((Get-Content $marker -Raw) -eq 'hung'))
      Check "RunOnce disarmed" (-not (Armed))
    }
    'signout' {
      $p = Start-On
      Start-Sleep 2; Answer keep
      Start-Process $app -ArgumentList "--dev-end-session" -Wait
      Check "app restored at sign-out" (WaitFor 5 { -not (Status).applied })
      Check "RunOnce disarmed" (-not (Armed))
      Check "log: session ending restored ok" ((Log | Select-String "session ending: restored ok=true").Count -ge 1)
      Stop-Process -Id $p.Id -Force
    }
    'signout-wd' {
      $p = Start-On
      Start-Sleep 2; Answer keep
      $h = [UisX]::FindWindowW("UISystemWatchdogMsg", "UI System Watchdog")
      Check "watchdog window found" ($h -ne [IntPtr]::Zero)
      Check "sign-out delivered" ([UisX]::EndSession($h))
      Check "watchdog restored at sign-out" (WaitFor 5 { -not (Status).applied })
      Check "RunOnce disarmed" (-not (Armed))
      Stop-Process -Id $p.Id -Force
    }
    { $_ -in 'powerloss', 'startup' } {
      $p = Start-On
      Start-Sleep 2; Answer keep
      $w = WatchdogOf $p.Id
      # Power loss: freeze the watchdog so it cannot react, then end both.
      $wp = Get-Process -Id $w.ProcessId
      [void][UisX]::NtSuspendProcess($wp.Handle)
      Stop-Process -Id $p.Id -Force
      Start-Sleep 1
      Stop-Process -Id $w.ProcessId -Force
      Start-Sleep 1
      Check "dirty: still applied with both gone" ((Status).applied -and (Ours).Count -eq 0)
      Check "dirty: RunOnce armed" (Armed)
      if ($Burst -eq 'powerloss') {
        $cmd = (Get-ItemProperty $runOnce).UISystemRecovery
        Check "RunOnce command is ours" ($cmd -like '*ui-system-watchdog.exe" --recover-if-dirty')
        # What Windows does at the next logon: delete the value, run the command.
        Remove-ItemProperty $runOnce -Name UISystemRecovery
        Start-Process $wd -ArgumentList '--recover-if-dirty' -Wait
      } else {
        # The next start of the app, here while switched Off (autostart exits at once).
        [IO.File]::WriteAllText($marker, 'off')
        Start-Process $app -ArgumentList '--autostart' -Wait
        Check "app did not stay running while Off" ((Ours).Count -eq 0)
      }
      Check "recovered: nothing applied" (-not (Status).applied)
      Check "recovered: RunOnce gone" (-not (Armed))
    }
    default { throw "unknown burst $Burst" }
  }
} finally {
  # Leave UI System fully off and Windows restored, whatever happened.
  Ours | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  if ((Status).applied) { "  cleanup: restoring"; & $wd --restore | Out-Null }
  [IO.File]::WriteAllBytes($cfg, $cfgWas)
  # The switch goes back to what it was before the burst (Off on this PC).
  if ($markerWas) { [IO.File]::WriteAllBytes($marker, $markerWas) } else { Remove-Item $marker -ErrorAction SilentlyContinue }
  "  burst took $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails -eq 0) { "burst ${Burst}: PASS" } else { "burst ${Burst}: $fails FAIL" }
exit $fails
