<#
  Every test that never touches Windows: the Node tests (modules matrix,
  styles, search), the docs-in-sync check and the Rust unit tests (mocked
  Windows). Safe to run any time, UI on or off.
    powershell -ExecutionPolicy Bypass -File scripts\test\pure.ps1
#>
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
$fails = @()
Push-Location (Join-Path $root "app")
try {
  foreach ($t in "scripts\test\modules.test.mjs", "scripts\test\styles.test.mjs", "scripts\test\search.test.mjs", "scripts\test\launcher.test.mjs", "scripts\test\frames.test.mjs") {
    $out = node (Join-Path $root $t) 2>&1 | Select-Object -Last 1
    if ($LASTEXITCODE) { $fails += $t; "  FAIL $t" } else { "  $out" }
  }
  $out = node (Join-Path $root "scripts\docs\features.mjs") --check 2>&1 | Select-Object -Last 1
  if ($LASTEXITCODE) { $fails += "docs"; "  FAIL $out" } else { "  $out" }
} finally { Pop-Location }
Push-Location $root
try {
  $res = cargo test --workspace 2>&1 | Select-String "test result:"
  $bad = $res | Where-Object { $_ -notlike "*0 failed*" }
  $passed = ($res | ForEach-Object { if ($_ -match "ok\. (\d+) passed") { [int]$Matches[1] } } | Measure-Object -Sum).Sum
  if ($bad -or -not $res) { $fails += "cargo"; "  FAIL cargo test" } else { "  cargo: $passed tests passed" }
} finally { Pop-Location }
if ($fails.Count) { "pure: FAILED ($($fails -join ', '))"; exit 1 } else { "pure: all PASS" }
