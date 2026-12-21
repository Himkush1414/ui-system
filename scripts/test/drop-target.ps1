# A window of our own that takes drops and writes down what it got (see
# notch-drop.ps1). Only our own test data is ever dropped on it.
param([int]$X, [int]$Y, [string]$Result, [int]$Seconds = 60, [string]$StopFile)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$f = New-Object System.Windows.Forms.Form
$f.Text = "UI System drop target"; $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point $X, $Y
$f.Size = New-Object System.Drawing.Size 420, 260; $f.TopMost = $true; $f.AllowDrop = $true; $f.FormBorderStyle = 'FixedToolWindow'; $f.BackColor = 'SteelBlue'
$f.Add_DragEnter({ $_.Effect = $_.AllowedEffect -band 'Copy' })
$f.Add_DragDrop({
  $d = $_.Data
  $got = @{ formats = @($d.GetFormats()) }
  if ($d.GetDataPresent('UnicodeText')) { $got.text = [string]$d.GetData('UnicodeText') }
  if ($d.GetDataPresent('FileDrop')) { $got.files = @($d.GetData('FileDrop')); $got.exist = @($got.files | Where-Object { Test-Path -LiteralPath $_ }).Count }
  if ($d.GetDataPresent('DeviceIndependentBitmap')) { $got.dib = $d.GetData('DeviceIndependentBitmap').Length }
  Add-Content -LiteralPath $Result -Value ($got | ConvertTo-Json -Compress) -Encoding UTF8
})
# Started from a hidden console, the first show stays hidden: show it again.
Add-Type -Name W -Namespace Drop -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);'
$f.Add_Shown({ [void][Drop.W]::ShowWindow($f.Handle, 4); [void][Drop.W]::SetWindowPos($f.Handle, [IntPtr]-1, 0, 0, 0, 0, 0x53) })
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 200; $end = [DateTime]::Now.AddSeconds($Seconds)
$t.Add_Tick({ if ([DateTime]::Now -gt $end -or (Test-Path $StopFile)) { $f.Close() } }); $t.Start()
[System.Windows.Forms.Application]::Run($f)
