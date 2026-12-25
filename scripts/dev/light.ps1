<#
  light.ps1: a light neighbour (docs/STANDING-RULES.md, 7).

    powershell -ExecutionPolicy Bypass -File scripts\dev\light.ps1 -Room [-Need 3] [-Minutes 5]
        tells the free memory; under -Need GB it waits, and after -Minutes it
        gives up with exit code 3: nothing heavy may start.
    powershell -ExecutionPolicy Bypass -File scripts\dev\light.ps1 -Leftovers [-Close]
        test browsers and test scripts of THIS repository that still run, with
        their children. -Close ends them, by id. Exit code 1 while any is left.

  Ours is only: Edge with a profile in this repository's .tmp folder, and node
  with a script of this repository's scripts folder. Nobody else's is touched.
#>
param([switch]$Room, [double]$Need = 3, [double]$Minutes = 5, [switch]$Leftovers, [switch]$Close)
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
function Free { (Get-CimInstance Win32_OperatingSystem -Property FreePhysicalMemory).FreePhysicalMemory / 1MB }
function Ours {
  $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine, CreationDate, WorkingSetSize)
  $mine = @($all | Where-Object { $c = ([string]$_.CommandLine).Replace('/', '\')
    ($_.Name -eq 'msedge.exe' -and $c.Contains("$root\.tmp\dream-")) -or ($_.Name -eq 'node.exe' -and ($c.Contains("$root\scripts\") -or $c -match '\bscripts\\(test|readme)\\(pages|web-shots|all)\.mjs')) })
  $ids = @{}; $mine | ForEach-Object { $ids[$_.ProcessId] = $_ }
  # Children, only when younger than their parent: Windows uses ids again.
  do { $n = $ids.Count; foreach ($p in $all) { $up = $ids[$p.ParentProcessId]; if ($up -and -not $ids[$p.ProcessId] -and $p.CreationDate -ge $up.CreationDate) { $ids[$p.ProcessId] = $p } } } while ($ids.Count -gt $n)
  @($ids.Values)
}
if ($Room) {
  $end = (Get-Date).AddMinutes($Minutes); $f = Free
  if ($f -lt $Need) { 'light: {0:n1} GB free, waiting for {1} GB' -f $f, $Need }
  while ($f -lt $Need -and (Get-Date) -lt $end) { Start-Sleep -Seconds 10; $f = Free }
  if ($f -lt $Need) { 'light: STOP, still only {0:n1} GB free' -f $f; exit 3 }
  'light: {0:n1} GB free' -f $f
}
if ($Leftovers) {
  $o = @(Ours)
  if ($Close -and $o.Count) {
    foreach ($p in $o) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    "light: closed $($o.Count) of ours by id ($(($o | ForEach-Object ProcessId) -join ' '))"
    Start-Sleep -Milliseconds 800; $o = @(Ours)
  }
  foreach ($p in $o) { '  left: {0} {1}, {2:n0} MB' -f $p.ProcessId, $p.Name, ($p.WorkingSetSize / 1MB) }
  if ($o.Count) { "light: $($o.Count) of our processes still run"; exit 1 }
  'light: none of our test processes is left'
}
