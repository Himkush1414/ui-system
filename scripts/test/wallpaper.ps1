<#
  wallpaper.ps1: brings a video in, the whole way (check, copy, lighter copy,
  still, stop, remove), in a folder of the test's own. The video is ours, made
  by `scripts/test/make-video.py`. Nothing is shown and no setting changes.

    powershell -ExecutionPolicy Bypass -File scripts\test\wallpaper.ps1 -Video <file.mp4>
#>
param([Parameter(Mandatory)][string]$Video)
$env:UIS_VIDEO = (Resolve-Path $Video).Path
$out = cargo test -p ui-system --lib wallpaper::library::tests::video_end_to_end -- --ignored --exact --nocapture 2>&1 | Out-String
if ($out -match 'test result: ok\. 1 passed') { "wallpaper: PASS (video: copied, lighter copy, still, stop, remove; the original untouched)"; exit 0 }
$out -split "`n" | Select-String 'error|panicked|left|right|Err' | Select-Object -First 8
"wallpaper: FAIL"; exit 1
