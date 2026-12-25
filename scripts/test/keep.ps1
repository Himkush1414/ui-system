<#
  keep.ps1: a copy ON DISK of the owner's settings, before a live test changes them.

    & (Join-Path $PSScriptRoot 'keep.ps1')

  A test puts config.json and the Off marker back in its own "finally", from
  memory. A test that is cut off from outside never gets there (25 December 2026:
  a pipe into "Select-Object -First 1" ended one after its first line), and what
  it held in memory is gone. The copies are in reference\kept-settings (.tmp is emptied by clean-tmp.sh), one folder per
  run, never published; nothing deletes them. No copy: this throws, and the test
  changes nothing.
#>
$ErrorActionPreference = 'Stop'
$from = Join-Path $env:APPDATA 'UISystem'
$to = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path ('reference\kept-settings\' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
New-Item -ItemType Directory -Force $to | Out-Null
foreach ($f in 'config.json', 'suspended') {
  $a = Join-Path $from $f; $b = Join-Path $to $f
  if (-not (Test-Path -LiteralPath $a)) { continue }
  Copy-Item -LiteralPath $a $b
  if ((Get-FileHash -LiteralPath $a).Hash -ne (Get-FileHash -LiteralPath $b).Hash) { throw "keep: the copy of $f is not the same" }
}
