<#
  Installer safety, without installing: the installer's own check functions
  (read from scripts\install.ps1 by parsing it) get bad links, bad checksums,
  a tampered package and paths that escape the program folder; then two runs
  with a local package (UIS_ZIP) that must stop with nothing changed: a zip
  with no ui-system.exe, and a file that is not a zip. Uses only the temp folder.
    powershell -ExecutionPolicy Bypass -File scripts\test\installer.ps1
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
$script = Join-Path $root "scripts\install.ps1"
$fails = 0
function Check($name, $ok, $detail) { if ($ok) { "  PASS $name" } else { "  FAIL $name  $detail"; $script:fails++ } }
function Throws($block) { try { & $block; $false } catch { $true } }

$ast = [System.Management.Automation.Language.Parser]::ParseFile($script, [ref]$null, [ref]$null)
$fns = $ast.FindAll({ $args[0] -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true)
foreach ($n in 'Test-ReleaseUrl', 'Read-Sha256', 'Test-Inside', 'Assert-Sha256') {
  $f = $fns | Where-Object Name -eq $n
  if (-not $f) { throw "install.ps1 has no $n" }
  . ([ScriptBlock]::Create($f.Extent.Text))
}
$repo = 'Himkush1414/ui-system'
$good = "https://github.com/$repo/releases/download/v0.2.0/UISystem-0.2.0-x64.zip"
Check "a release link of this repo over HTTPS" (Test-ReleaseUrl $good $repo) ""
$bad = @(
  "http://github.com/$repo/releases/download/v0.2.0/a.zip",
  "https://github.com/Himkush1414/ui-system-copy/releases/download/v1/a.zip",
  "https://github.com.example.net/$repo/releases/download/v1/a.zip",
  "https://example.net/$repo/releases/download/v1/a.zip",
  "https://github.com/$repo/releases/download/../../../other/a.zip",
  "https://github.com/$repo/archive/main.zip",
  ""
)
foreach ($u in $bad) { Check "refused: $u" (-not (Test-ReleaseUrl $u $repo)) "" }

$h = 'a' * 64
Check "checksum with a file name" ((Read-Sha256 "$h  UISystem-0.2.0-x64.zip`n") -eq $h) ""
Check "checksum in capitals" ((Read-Sha256 ($h.ToUpper())) -eq $h) ""
foreach ($t in '', '<html>Not Found</html>', ('a' * 63), ('g' * 64)) { Check "refused checksum: '$($t.Substring(0, [Math]::Min(20, $t.Length)))'" (Throws { Read-Sha256 $t }) "" }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("uis-installer-test-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $tmp | Out-Null
try {
  $pkg = Join-Path $tmp 'pkg.bin'
  [IO.File]::WriteAllBytes($pkg, [byte[]](1..200))
  $sum = (Get-FileHash $pkg -Algorithm SHA256).Hash.ToLower()
  Check "the right package passes" (-not (Throws { Assert-Sha256 $pkg $sum })) ""
  $bytes = [IO.File]::ReadAllBytes($pkg); $bytes[100] = $bytes[100] -bxor 1; [IO.File]::WriteAllBytes($pkg, $bytes)
  Check "a tampered package (one bit) is rejected" (Throws { Assert-Sha256 $pkg $sum }) ""

  $dir = Join-Path $tmp 'Programs\UISystem'
  Check "recorded file inside" (Test-Inside $dir 'ui-system.exe') ""
  Check "recorded file in a subfolder" (Test-Inside $dir 'resources\a.dll') ""
  foreach ($r in '..\evil.txt', 'sub\..\..\evil.txt', 'C:\Windows\win.ini', '\Windows\win.ini', '', ' ') { Check "refused recorded path: '$r'" (-not (Test-Inside $dir $r)) "" }

  # End to end, nothing installed: only when UI is not installed here.
  $prog = Join-Path $env:LOCALAPPDATA 'Programs\UISystem'
  if (Test-Path $prog) { "  SKIP end-to-end runs (UI is installed here)" }
  else {
    $before = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Filter 'uisystem-install-*' -Directory -ErrorAction SilentlyContinue).Count
    # Shortcuts and Run values that may already exist (the app's own options):
    # the runs must leave them exactly as they are.
    $lnks = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop')) | ForEach-Object { Join-Path $_ 'Dream UI.lnk' }
    $state = { ($lnks | ForEach-Object { if (Test-Path $_) { "$_ $((Get-Item $_).LastWriteTimeUtc.Ticks)" } else { "$_ none" } }) + @('UISystem', 'UISystemRecover' | ForEach-Object { "$_=" + (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name $_ -ErrorAction SilentlyContinue).$_ }) + @("uninstall=" + (Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\UISystem')) -join '|' }
    $was = & $state
    $noexe = Join-Path $tmp 'noexe.zip'
    $content = Join-Path $tmp 'content'; New-Item -ItemType Directory $content | Out-Null
    Set-Content (Join-Path $content 'readme.txt') 'not the app'
    Compress-Archive -Path (Join-Path $content '*') -DestinationPath $noexe
    $notzip = Join-Path $tmp 'notzip.zip'; Set-Content $notzip 'this is not a zip'
    foreach ($case in @(@($noexe, '*missing ui-system.exe*'), @($notzip, '*not a valid zip*'))) {
      $env:UIS_ZIP = $case[0]; $env:UIS_NO_LAUNCH = '1'
      $msg = ''
      try { & $script *> $null } catch { $msg = $_.Exception.Message }
      Check "stops on $(Split-Path $case[0] -Leaf): $msg" ($msg -and $msg -like $case[1]) ""
      Check "  nothing installed" (-not (Test-Path $prog)) ""
    }
    Remove-Item Env:UIS_ZIP, Env:UIS_NO_LAUNCH -ErrorAction SilentlyContinue
    $after = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Filter 'uisystem-install-*' -Directory -ErrorAction SilentlyContinue).Count
    Check "no temp files left" ($after -eq $before) "$before -> $after"
    Check "shortcuts, Run values and Apps entry exactly as before" ((& $state) -eq $was) ""
  }
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
if ($fails) { "installer: $fails FAILED" } else { "installer: all PASS" }
