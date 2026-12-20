<#
  measure.ps1: processor and memory use of UI only: ui-system.exe and the
  processes it started (its watchdog and its WebView2 processes), found by
  parent process id. Nothing else is counted, looked at or changed.

    powershell -ExecutionPolicy Bypass -File scripts\perf\measure.ps1 -AppPid <pid> [-Seconds 60] [-Label text]

  Prints one JSON line: processor use as a share of the whole PC (what Task
  Manager shows) on average and in the busiest second, and memory as Task
  Manager's "Memory" column (private working set), summed.
#>
param([Parameter(Mandatory)][int]$AppPid, [int]$Seconds = 60, [string]$Label = "")
$ErrorActionPreference = "Stop"

function Tree {
  $all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId)
  $ids = New-Object 'System.Collections.Generic.HashSet[int]'
  [void]$ids.Add($AppPid)
  do {
    $n = $ids.Count
    foreach ($p in $all) { if ($p.ProcessId -ne 0 -and $ids.Contains([int]$p.ParentProcessId)) { [void]$ids.Add([int]$p.ProcessId) } }
  } while ($ids.Count -gt $n)
  @($ids)
}
# Processor time (ms) per process of the tree.
function Times($ids) {
  $t = @{}
  foreach ($id in $ids) { $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) { try { $t[$id] = $p.TotalProcessorTime.TotalMilliseconds } catch {} } }
  $t
}

if (-not (Get-Process -Id $AppPid -ErrorAction SilentlyContinue)) { throw "process $AppPid is not running" }
$cores = [Environment]::ProcessorCount
$ids = Tree
$prev = Times $ids
$start = $prev.Clone()
$sw = [Diagnostics.Stopwatch]::StartNew()
$peak = 0.0; $last = 0.0
for ($s = 1; $s -le $Seconds; $s++) {
  Start-Sleep -Milliseconds ([Math]::Max(0, $s * 1000 - $sw.ElapsedMilliseconds))
  if ($s % 5 -eq 0) { $ids = Tree }
  $now = Times $ids
  $delta = 0.0
  foreach ($k in $now.Keys) { $delta += $now[$k] - $(if ($prev.ContainsKey($k)) { $prev[$k] } else { 0 }); if (-not $start.ContainsKey($k)) { $start[$k] = 0 } }
  $el = $sw.Elapsed.TotalMilliseconds - $last; $last = $sw.Elapsed.TotalMilliseconds
  $pct = 100.0 * $delta / ($el * $cores)
  if ($pct -gt $peak) { $peak = $pct }
  foreach ($k in $now.Keys) { $prev[$k] = $now[$k] }
}
$total = 0.0
foreach ($k in $prev.Keys) { $total += $prev[$k] - $start[$k] }
$secs = $sw.Elapsed.TotalSeconds

# Which kind of process used the time: UI's own (Rust) process, the watchdog,
# or WebView2's renderer, GPU and helper processes.
$kinds = [ordered]@{}
$cls = @{}; foreach ($w in @(Get-CimInstance Win32_Process | Where-Object { $prev.ContainsKey([int]$_.ProcessId) })) {
  $k = if ([int]$w.ProcessId -eq $AppPid) { 'app' } elseif ($w.Name -like 'ui-system-watchdog*') { 'watchdog' } elseif ($w.CommandLine -match '--type=([a-z-]+)') { "webview-$($Matches[1])" } else { 'webview-browser' }
  $cls[[int]$w.ProcessId] = $k
}
foreach ($k in $prev.Keys) { $n = if ($cls.ContainsKey($k)) { $cls[$k] } else { 'ended' }; $kinds[$n] = [Math]::Round(($kinds[$n] + 100.0 * ($prev[$k] - $start[$k]) / ($secs * 1000)), 2) }

$ids = Tree
$perf = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $ids -contains [int]$_.IDProcess })
$private = ($perf | Measure-Object WorkingSetPrivate -Sum).Sum
$procs = @($ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
$rustPrivate = ($perf | Where-Object { [int]$_.IDProcess -eq $AppPid } | Measure-Object WorkingSetPrivate -Sum).Sum
$hz = (@(Get-CimInstance Win32_VideoController | Where-Object CurrentRefreshRate | ForEach-Object CurrentRefreshRate) | Measure-Object -Maximum).Maximum

[ordered]@{
  label = $Label
  seconds = [Math]::Round($secs, 1)
  processes = $procs.Count
  cpuAvgPct = [Math]::Round(100.0 * $total / ($secs * 1000 * $cores), 3)
  cpuPeakPct = [Math]::Round($peak, 2)
  cpuAvgOneCorePct = [Math]::Round(100.0 * $total / ($secs * 1000), 2)
  memoryMB = [Math]::Round($private / 1MB, 1)
  appProcessMB = [Math]::Round($rustPrivate / 1MB, 1)
  workingSetMB = [Math]::Round((($procs | Measure-Object WorkingSet64 -Sum).Sum) / 1MB, 1)
  cores = $cores
  refreshHz = $hz
  oneCorePctByKind = $kinds
} | ConvertTo-Json -Compress
