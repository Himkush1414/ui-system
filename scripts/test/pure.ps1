<#
  Every test that never touches Windows: `npm test` (the Node tests: modules
  matrix, styles, search, behaviour with a mocked Tauri bridge, and the
  docs-in-sync check), the installer's safety checks (temp folder only), the
  third-party licence notices and
  `cargo test --workspace` (mocked Windows). Safe to run any time, UI on or off.
    powershell -ExecutionPolicy Bypass -File scripts\test\pure.ps1
#>
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
$fails = @()
Push-Location (Join-Path $root "app")
try {
  npm test --silent 2>&1 | ForEach-Object { "$_" }
  if ($LASTEXITCODE) { $fails += "npm test" }
} finally { Pop-Location }
$out = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root "scripts\test\installer.ps1") 2>&1 | Select-Object -Last 1
if ("$out" -notlike "*all PASS*") { $fails += "installer"; "  FAIL $out" } else { "  $out" }
Push-Location $root
try {
  $out = node scripts\audit\licences.mjs --check 2>&1 | Select-Object -Last 1
  if ($LASTEXITCODE) { $fails += "licences"; "  FAIL $out" } else { "  $out" }
  $res = cargo test --workspace 2>&1 | Select-String "test result:"
  $bad = $res | Where-Object { $_ -notlike "*0 failed*" }
  $passed = ($res | ForEach-Object { if ($_ -match "ok\. (\d+) passed") { [int]$Matches[1] } } | Measure-Object -Sum).Sum
  $out = & powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test\clipboard.ps1 2>&1 | Select-Object -Last 1
  if ("$out" -notlike "*PASS*") { $fails += "clipboard" }; "  $out"
  if ($bad -or -not $res) { $fails += "cargo"; "  FAIL cargo test" } else { "  cargo: $passed tests passed" }
} finally { Pop-Location }
if ($fails.Count) { "pure: FAILED ($($fails -join ', '))"; exit 1 } else { "pure: all PASS" }
