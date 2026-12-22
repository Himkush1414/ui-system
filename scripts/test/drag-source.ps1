# A window of our own to drag a test file out of, then -Next (file-drag.ps1), with
# the drag Explorer itself uses (SHDoDragDrop): same data, same picture under
# the cursor. The second drag, and all with -Plain, go
# without that picture, as some apps drag.
param([int]$X, [int]$Y, [Parameter(Mandatory)][string]$File, [string]$Next, [switch]$Plain, [int]$Seconds = 60, [Parameter(Mandatory)][string]$StopFile)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
public static class FileDrag {
  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem { void BindToHandler(IntPtr bc, [In] ref Guid bhid, [In] ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out object o); }
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct DI { public int w, h; public PT at; public IntPtr bmp; public uint key; }
  [ComImport, Guid("DE5BF786-477A-11D2-839D-00C04FD918D0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDragSourceHelper { [PreserveSig] int InitializeFromBitmap(ref DI image, IDataObject d); [PreserveSig] int InitializeFromWindow(IntPtr h, ref PT p, IDataObject d); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string p, IntPtr bc, [In] ref Guid iid, out IShellItem i);
  [DllImport("shell32.dll")] static extern int SHDoDragDrop(IntPtr h, IDataObject d, IntPtr src, uint ok, out uint done);
  public static string Go(IntPtr h, string file, bool plain) {
    var ii = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"); var bh = new Guid("b8c0bd9f-ed24-455c-83e6-d5390c4fe8c4"); var id = new Guid("0000010e-0000-0000-C000-000000000046");
    IShellItem it; SHCreateItemFromParsingName(file, IntPtr.Zero, ref ii, out it);
    object o; it.BindToHandler(IntPtr.Zero, ref bh, ref id, out o);
    int picture = -1;
    if (!plain) { var help = (IDragSourceHelper)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("4657278A-411B-11D2-839A-00C04FD918D0"))); using (var b = new System.Drawing.Bitmap(96, 96, System.Drawing.Imaging.PixelFormat.Format32bppPArgb)) { using (var g = System.Drawing.Graphics.FromImage(b)) g.Clear(System.Drawing.Color.Coral);
      var d = new DI { w = 96, h = 96, at = new PT { x = 48, y = 80 }, bmp = b.GetHbitmap(System.Drawing.Color.FromArgb(0)), key = 0xffffffff }; picture = help.InitializeFromBitmap(ref d, (IDataObject)o); } }
    uint done; int hr = SHDoDragDrop(h, (IDataObject)o, IntPtr.Zero, 1, out done); return string.Format("0x{0:X8} effect {1} picture 0x{2:X8}", hr, done, picture);
  }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
}
'@
# Dragging needs OLE on this thread.
[void][System.Windows.Forms.Application]::OleRequired()
$f = New-Object System.Windows.Forms.Form
$f.Text = "UI System drag source"; $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point $X, $Y
$f.Size = New-Object System.Drawing.Size 300, 200; $f.FormBorderStyle = 'FixedToolWindow'; $f.BackColor = 'SeaGreen'
$f.Add_MouseMove({ if ($_.Button -eq 'Left') { $what = $script:File; if ($Next) { $script:File = $Next }; $bare = $script:Plain; $script:Plain = $true; $r = try { [FileDrag]::Go($f.Handle, $what, $bare) } catch { "$_" }; Add-Content -LiteralPath "$StopFile.log" -Value $r } })
$f.Add_Shown({ [void][FileDrag]::ShowWindow($f.Handle, 4); [void][FileDrag]::SetWindowPos($f.Handle, [IntPtr]-1, 0, 0, 0, 0, 0x53) })
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 200; $end = [DateTime]::Now.AddSeconds($Seconds)
$t.Add_Tick({ if ([DateTime]::Now -gt $end -or (Test-Path $StopFile)) { $f.Close() } }); $t.Start()
[System.Windows.Forms.Application]::Run($f)
