<#
  Quick notes and System monitor, the parts that talk to Windows (debug
  build, UI Off, no windows of the modules are shown): the usage reading is
  sane, a note is saved and read back exactly, a note over 64 KB is refused.
  notes.txt is put back as it was (removed if this test made it).
    powershell -ExecutionPolicy Bypass -File scripts\test\notes-usage.ps1 [-Bin target\debug]
#>
param([string]$Bin = "target\debug")
$ErrorActionPreference = "Stop"
$app = (Resolve-Path (Join-Path $Bin "ui-system.exe")).Path
$dir = Join-Path $env:APPDATA "UISystem"
$marker = Join-Path $dir "suspended"; $notes = Join-Path $dir "notes.txt"
$log = Join-Path $env:LOCALAPPDATA "UISystem\logs\app.log"
if (-not (Test-Path $marker)) { throw "UI is On; turn it Off first" }
if (@(Get-Process ui-system -ErrorAction SilentlyContinue).Count) { throw "UI is already running; stop it first" }
$had = Test-Path $notes; $bytes = if ($had) { [IO.File]::ReadAllBytes($notes) } else { $null }
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Last($like) {
  $end = [DateTime]::Now.AddSeconds(5)
  while ([DateTime]::Now -lt $end) { $l = Get-Content $log -Tail 30 | Where-Object { $_ -like $like } | Select-Object -Last 1; if ($l) { return $l }; Start-Sleep -Milliseconds 200 }
  ""
}
$p = Start-Process $app -PassThru
$t0 = [DateTime]::Now
try {
  Start-Sleep -Seconds 3
  $from = (Get-Content $log).Count
  Start-Process $app -ArgumentList '--dev-usage' -Wait
  Start-Sleep -Milliseconds 1500
  $line = Last '*dev usage {*'
  $u = ($line -replace '^.*dev usage ', '') | ConvertFrom-Json
  Check "processor 0-100" ($u.cpu -ge 0 -and $u.cpu -le 100) "$($u.cpu)"
  Check "memory 1-100" ($u.memory -gt 0 -and $u.memory -le 100) "$($u.memory)"
  Check "memory sizes sane" ($u.memory_total_gb -gt 0.5 -and $u.memory_used_gb -lt $u.memory_total_gb) "$($u.memory_used_gb) of $($u.memory_total_gb)"
  Start-Process $app -ArgumentList '--dev-notes', '"Test note: milk, eggs - 3 lines?"' -Wait
  $line = Last '*dev notes write=*'
  Check "note saved and read back exactly" ($line -like '*write=True same=True*' -or $line -like '*write=true same=true*') $line
  Check "over 64 KB refused" ($line -like '*big-refused=true*') $line
  Check "note text never in the log" (-not (Get-Content $log -Tail 40 | Where-Object { $_ -like '*milk, eggs*' })) ""
} finally {
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='ui-system-watchdog.exe'" | Where-Object { $_.CommandLine -like "*--parent $($p.Id)*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 400
  if ($had) { [IO.File]::WriteAllBytes($notes, $bytes) } else { Remove-Item -LiteralPath $notes -ErrorAction SilentlyContinue }
  "notes.txt put back; burst $([int]([DateTime]::Now - $t0).TotalSeconds) s"
}
if ($fails) { "notes-usage: $fails FAILED" } else { "notes-usage: all PASS" }
