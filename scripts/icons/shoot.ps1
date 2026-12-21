<#
  shoot.ps1: pictures of the icon preview page (docs/icons.html), made by Edge
  without a window, in a temporary profile of its own that is removed after.

    powershell -ExecutionPolicy Bypass -File scripts\icons\shoot.ps1 -Out <folder> [-Scales 1,1.25,1.5,2,2.5]
#>
param([Parameter(Mandatory)][string]$Out, [double[]]$Scales = @(1, 1.25, 1.5, 1.75, 2, 2.5), [string]$Page = "docs\icons.html", [string]$Size = "1480,3000")
$ErrorActionPreference = "Stop"
$edge = @("${env:ProgramFiles(x86)}", $env:ProgramFiles) | ForEach-Object { Join-Path $_ "Microsoft\Edge\Application\msedge.exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw "Edge is not installed" }
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$url = ([Uri](Resolve-Path $Page).Path).AbsoluteUri
$own = Join-Path ([IO.Path]::GetTempPath()) ("dream-icons-" + [guid]::NewGuid().ToString("N"))
try {
  foreach ($s in $Scales) {
    $file = Join-Path (Resolve-Path $Out).Path ("icons-{0}.png" -f [int]($s * 100))
    $a = "--headless=new --disable-gpu --hide-scrollbars --no-first-run --disable-extensions --disable-sync --user-data-dir=`"$own`" --force-device-scale-factor=$s --window-size=$Size --screenshot=`"$file`" `"$url`""
    $p = Start-Process $edge -ArgumentList $a -PassThru -WindowStyle Hidden
    [void]$p.WaitForExit(30000)
    if (Test-Path $file) { "  $file" } else { "  FAIL at $s" }
  }
} finally {
  Start-Sleep -Milliseconds 500
  if (Test-Path $own) { Remove-Item -LiteralPath $own -Recurse -Force -ErrorAction SilentlyContinue }
}
