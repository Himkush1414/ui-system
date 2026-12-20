<#
  Shell edge cases, simulated: the real handler gets the real messages, sent
  only to UI's own hub window (debug build, UI Off, nothing on screen changes,
  Windows is never locked, put to sleep or switched).
    lock -> sleep -> wake (twice) -> unlock, user switch away and back, remote
    desktop disconnect and connect, Explorer restart (TaskbarCreated), a
    display/DPI change, a settings change (high contrast), and a monitor
    marked full screen with no full-screen app (must be cleared).
  Then: the app still answers, the taskbar is as it was, the pointer is not
  confined and no window of ours is left showing a grab.
    powershell -ExecutionPolicy Bypass -File scripts\test\shell-events.ps1 [-Bin target\debug]
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
if (-not (Test-Path (Join-Path $dir "suspended"))) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
Add-Type -Namespace T -Name W -MemberDefinition @'
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, string title);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, UIntPtr w, IntPtr l);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern uint RegisterWindowMessageW(string s);
[DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, UIntPtr w, IntPtr l, uint f, uint ms, out UIntPtr r);
[DllImport("user32.dll")] public static extern bool GetClipCursor(out RECT r);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string cls, string title);
public struct RECT { public int L, T, R, B; }
'@
function Hub($procId) {
  $h = [IntPtr]::Zero
  while (($h = [T.W]::FindWindowExW([IntPtr]::Zero, $h, "UISystemHub", [NullString]::Value)) -ne [IntPtr]::Zero) {
    $o = 0; [void][T.W]::GetWindowThreadProcessId($h, [ref]$o); if ($o -eq $procId) { return $h }
  }
  [IntPtr]::Zero
}
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Since($from) { @(Get-Content $log | Select-Object -Skip $from) }
$tray = [T.W]::FindWindowW("Shell_TrayWnd", [NullString]::Value)
$trayBefore = [T.W]::IsWindowVisible($tray)
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 3
  $hub = Hub $p.Id
  if ($hub -eq [IntPtr]::Zero) { throw "no hub window of ours" }
  $from = (Get-Content $log).Count
  $WTS = 0x02B1; $PWR = 0x0218
  $steps = @(
    @($WTS, 7, "session: locked (away)"),
    @($PWR, 4, "session: going to sleep (away)"),
    @($PWR, 0x12, "session: woke up (away)"),
    @($PWR, 7, $null),
    @($WTS, 8, "session: unlocked (back)"),
    @($WTS, 2, "session: switched away (console disconnect) (away)"),
    @($WTS, 1, "session: switched back (console connect) (back)"),
    @($WTS, 4, "session: remote desktop disconnected (away)"),
    @($WTS, 3, "session: remote desktop connected (back)")
  )
  foreach ($s in $steps) { [void][T.W]::PostMessageW($hub, $s[0], [UIntPtr]::new($s[1]), [IntPtr]::Zero); Start-Sleep -Milliseconds 300 }
  [void][T.W]::PostMessageW($hub, [T.W]::RegisterWindowMessageW("TaskbarCreated"), [UIntPtr]::Zero, [IntPtr]::Zero); Start-Sleep -Milliseconds 300
  [void][T.W]::PostMessageW($hub, 0x007E, [UIntPtr]::new(32), [IntPtr]::new(0x04380780)); Start-Sleep -Milliseconds 300   # WM_DISPLAYCHANGE 1920x1080
  [void][T.W]::PostMessageW($hub, 0x001A, [UIntPtr]::new(0x43), [IntPtr]::Zero); Start-Sleep -Milliseconds 1200          # WM_SETTINGCHANGE SPI_SETHIGHCONTRAST
  # High contrast on and off (debug stand-in; the Windows setting is not touched).
  Start-Process $app -ArgumentList '--dev-high-contrast', 'on' -Wait; Start-Sleep -Milliseconds 400
  Start-Process $app -ArgumentList '--dev-high-contrast', 'off' -Wait; Start-Sleep -Milliseconds 400
  # A full-screen mark with no full-screen app open: the heartbeat clears it.
  Start-Process $app -ArgumentList '--dev-fullscreen-mark' -Wait
  Start-Sleep -Milliseconds 4500
  $lines = Since $from
  $sess = @($lines | Where-Object { $_ -like '*session: *' } | ForEach-Object { $_ -replace '^.*session: ', 'session: ' })
  $want = @($steps | Where-Object { $_[2] } | ForEach-Object { $_[2] })
  Check "each event logged once, in order (the second wake ignored)" ((Compare-Object $sess $want -SyncWindow 0) -eq $null) ("got: " + ($sess -join ' | '))
  Check "back events re-check the screens" (@($lines | Where-Object { $_ -like '*display configuration changed*' }).Count -ge 4) ""
  Check "Explorer restart handled" (@($lines | Where-Object { $_ -like '*Explorer restarted (TaskbarCreated)*' }).Count -eq 1) ""
  Check "a stale full-screen mark is cleared" (@($lines | Where-Object { $_ -like '*is gone (no notice came): bars back*' }).Count -eq 1) ""
  Check "high contrast repaints the glass, then gives it back" ((@($lines | Where-Object { $_ -like '*glass: high contrast on,*' }).Count -eq 1) -and (@($lines | Where-Object { $_ -like '*glass: high contrast off,*' }).Count -ge 1)) ""
  Check "no errors or panics" (-not ($lines | Where-Object { $_ -match 'crash:|panick|failed' })) (($lines | Where-Object { $_ -match 'crash:|panick|failed' }) -join ' | ')
  $r = [UIntPtr]::Zero
  Check "the app still answers" ([T.W]::SendMessageTimeoutW($hub, 0, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 2000, [ref]$r) -ne [IntPtr]::Zero) ""
  Check "taskbar as it was" ([T.W]::IsWindowVisible($tray) -eq $trayBefore) ""
  $c = New-Object T.W+RECT; [void][T.W]::GetClipCursor([ref]$c)
  $vw = [T.W]::GetSystemMetrics(78); $vh = [T.W]::GetSystemMetrics(79)
  Check "pointer not confined" (($c.R - $c.L) -ge $vw -and ($c.B - $c.T) -ge $vh) "$($c.L),$($c.T),$($c.R),$($c.B) vs $vw x $vh"
  $ours = Get-Process -Id $p.Id
  Check "still running" (-not $ours.HasExited) ""
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  "burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "shell-events: $fails FAILED" } else { "shell-events: all PASS" }
