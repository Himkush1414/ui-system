<#
  check-disk.ps1: is there room, and how big did our build folder grow?

    powershell -ExecutionPolicy Bypass -File scripts\check-disk.ps1

  Read-only. Warns when target is over 8 GB or its drive has under 10 GB free,
  and then PRINTS the command that clears target\debug. It never runs it:
  docs/STANDING-RULES.md says when that is allowed.
  Exit code: 0 fine, 1 a warning, 2 under 5 GB free (stop work and say so).
#>
param([double]$MaxTargetGB = 8, [double]$MinFreeGB = 10, [double]$StopGB = 5)
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'target'
$debug = Join-Path $target 'debug'

function Size([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return 0.0 }
  [long]$sum = 0
  foreach ($f in ([IO.DirectoryInfo]$dir).EnumerateFiles('*', 'AllDirectories')) { try { $sum += $f.Length } catch {} }
  $sum / 1GB
}
$free = ([IO.DriveInfo]([IO.Path]::GetPathRoot($root))).AvailableFreeSpace / 1GB
$parts = @(Get-ChildItem -LiteralPath $target -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ Name = $_.Name; GB = Size $_.FullName } })
$all = ($parts | Measure-Object GB -Sum).Sum
'free on {0} {1:N1} GB' -f [IO.Path]::GetPathRoot($root), $free
'target {0:N1} GB ({1})' -f $all, (($parts | Sort-Object GB -Descending | ForEach-Object { '{0} {1:N1}' -f $_.Name, $_.GB }) -join ', ')

$code = 0
if ($all -gt $MaxTargetGB) { "WARNING  target is over $MaxTargetGB GB"; $code = 1 }
if ($free -lt $MinFreeGB) { "WARNING  under $MinFreeGB GB free"; $code = 1 }
if ($code -and (Test-Path -LiteralPath $debug)) {
  $i = Get-Item -LiteralPath $debug -Force
  if ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) { 'target\debug is a link to somewhere else: do NOT delete it, look first.' }
  elseif ($free -ge $MinFreeGB) { "There is still room: clearing target\debug needs the owner's word (docs/STANDING-RULES.md)." }
  else { "Allowed by docs/STANDING-RULES.md, not run by this script:`n  Remove-Item -LiteralPath '$debug' -Recurse -Force" }
}
if ($free -lt $StopGB) { "STOP  under $StopGB GB free: stop work and tell the owner"; $code = 2 }
exit $code
