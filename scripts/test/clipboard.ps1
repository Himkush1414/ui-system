<#
  clipboard.ps1: the clipboard history against a real Windows clipboard that is
  not the person's: the test process makes a window station of its own (each
  has its own clipboard) and keeps its files in a temp folder.

    powershell -ExecutionPolicy Bypass -File scripts\test\clipboard.ps1
#>
Push-Location (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)))
try {
  $out = cargo test -p ui-system private_clipboard -- --ignored 2>&1 | ForEach-Object { "$_" }
  if ($LASTEXITCODE -or -not ($out -match "1 passed")) { $out | Where-Object { $_ -match "^error|panicked|-->|assert|left|right|test result" }; "clipboard: FAILED"; exit 1 }
  "clipboard: PASS (private clipboard: text, pictures, files, private formats, pause, sealed file, clear on lock)"
} finally { Pop-Location }
