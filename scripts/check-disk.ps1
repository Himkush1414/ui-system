<#
  check-disk.ps1: is there room on C: and D:, and how big is what is ours?

    powershell -ExecutionPolicy Bypass -File scripts\check-disk.ps1 [-Caches]

  Read-only: it deletes nothing. Run it when work starts and after every build or
  burst of tests. Warns when target is over 8 GB or a drive has under 10 GB free,
  and then PRINTS the command that clears target\debug; docs/STANDING-RULES.md
  says when that is allowed. -Caches also shows the shared caches (Cargo, rustup,
  npm, pip): they are not ours and are never cleared.
  Exit code: 0 fine, 1 a warning, 2 C: or D: under 5 GB free (stop, say so).
#>
param([double]$MaxTargetGB = 8, [double]$MinFreeGB = 10, [double]$StopGB = 5, [switch]$Caches)
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'target'
$debug = Join-Path $target 'debug'

# Folder by folder, so that one that cannot be read does not end the count; links
# are not followed (they lead to something that is not ours).
function Size([string]$dir) {
  if (-not (Test-Path -LiteralPath $dir)) { return 0.0 }
  [long]$sum = 0
  $todo = New-Object 'System.Collections.Generic.Stack[IO.DirectoryInfo]'
  $todo.Push([IO.DirectoryInfo]$dir)
  while ($todo.Count) {
    $d = $todo.Pop()
    try {
      foreach ($i in $d.EnumerateFileSystemInfos()) {
        if ($i -is [IO.FileInfo]) { $sum += $i.Length }
        elseif (-not ($i.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $todo.Push($i) }
      }
    } catch {}
  }
  $sum / 1GB
}
function Show([string]$name, [double]$gb) { if ($gb -ge 1) { '  {0,-22}{1,8:N1} GB' -f $name, $gb } else { '  {0,-22}{1,8:N0} MB' -f $name, ($gb * 1024) } }

$code = 0
$freeOf = @{}
foreach ($d in @('C:\', 'D:\')) {
  $i = [IO.DriveInfo]$d
  if (-not $i.IsReady) { continue }
  $freeOf[$d] = $i.AvailableFreeSpace / 1GB
  'free on {0} {1:N1} GB' -f $d, $freeOf[$d]
}
'ours:'
$parts = @(Get-ChildItem -LiteralPath $target -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ Name = $_.Name; GB = Size $_.FullName } })
$all = [double]($parts | Measure-Object GB -Sum).Sum
Show 'target' $all
foreach ($p in ($parts | Sort-Object GB -Descending)) { Show "  $($p.Name)" $p.GB }
Show 'node_modules' ((Size (Join-Path $root 'node_modules')) + (Size (Join-Path $root 'app\node_modules')))
Show 'dist' (Size (Join-Path $root 'app\dist'))
Show 'reference' (Size (Join-Path $root 'reference'))
Show '.git' (Size (Join-Path $root '.git'))
Show 'settings (APPDATA)' (Size (Join-Path $env:APPDATA 'UISystem'))
Show 'logs' (Size (Join-Path $env:LOCALAPPDATA 'UISystem\logs'))
Show 'caches and logs' (Size (Join-Path $env:LOCALAPPDATA 'UISystem'))
Show 'web view data' (Size (Join-Path $env:LOCALAPPDATA 'app.uisystem.desktop'))
if ($Caches) {
  'shared, NOT ours, never cleared:'
  $cargo = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
  $rustup = if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $env:USERPROFILE '.rustup' }
  Show 'Cargo' (Size $cargo)
  Show 'rustup' (Size $rustup)
  Show 'npm' (Size (Join-Path $env:LOCALAPPDATA 'npm-cache'))
  Show 'pip' (Size (Join-Path $env:LOCALAPPDATA 'pip\Cache'))
}

if ($all -gt $MaxTargetGB) { "WARNING  target is over $MaxTargetGB GB"; $code = 1 }
foreach ($d in $freeOf.Keys) { if ($freeOf[$d] -lt $MinFreeGB) { "WARNING  $d has under $MinFreeGB GB free"; $code = 1 } }
$here = $freeOf['D:\']
if ($code -and $null -ne $here -and (Test-Path -LiteralPath $debug)) {
  $i = Get-Item -LiteralPath $debug -Force
  if ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) { 'target\debug is a link to somewhere else: do NOT delete it, look first.' }
  elseif ($here -ge $MinFreeGB) { "D: has room: clearing target\debug needs the owner's word (docs/STANDING-RULES.md)." }
  else { "Allowed by docs/STANDING-RULES.md, not run by this script:`n  Remove-Item -LiteralPath '$debug' -Recurse -Force" }
}
foreach ($d in $freeOf.Keys) { if ($freeOf[$d] -lt $StopGB) { "STOP  $d has under $StopGB GB free: stop work and tell the owner"; $code = 2 } }
exit $code
