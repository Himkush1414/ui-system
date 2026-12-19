<#
  shot.ps1: capture the primary screen to a PNG (for checking UI System's look).

    powershell -ExecutionPolicy Bypass -File scripts\test\shot.ps1 -Out <file.png> [-Crop x,y,w,h]

  Keep screenshots outside the repository (they can show what is on screen).
#>
param([Parameter(Mandatory)][string]$Out, [string]$Crop = '')
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class UisShot { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][UisShot]::SetProcessDPIAware()
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
if ($Crop) { $c = $Crop.Split(',') | ForEach-Object { [int]$_ }; $b = New-Object System.Drawing.Rectangle $c[0], $c[1], $c[2], $c[3] }
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved $Out"
