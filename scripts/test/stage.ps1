<#
  stage.ps1: a test stage for screenshots of UI System (debug testing only).

    powershell -ExecutionPolicy Bypass -File scripts\test\stage.ps1 [-Seconds 90] [-StopFile <path>] [-Plain]

  Covers the primary screen with our own busy "wallpaper" (saturated gradients,
  sharp stripes and text, to judge blur, tint and legibility) and a drawn
  Notepad-style window, so screenshots never show the user's own windows. The
  stage is an ordinary window (so the glass blurs it as it would a real one):
  run UI System with `--dev-uncover on`, or the bars slide away. It closes after
  -Seconds (at most 120) or as soon as -StopFile exists. -Plain: a calm light
  wallpaper instead (for the light-background check).
#>
param([int]$Seconds = 90, [string]$StopFile = '', [switch]$Plain)
$Seconds = [Math]::Min($Seconds, 120)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Drawing2D; using System.Windows.Forms;
using System.Runtime.InteropServices;
public class UisStage : Form {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  public static void Dpi() { SetProcessDPIAware(); }
  // To the top of the normal (not topmost) windows without taking the focus:
  // a background process may not activate a window, but it may raise one.
  // (HWND_TOP is ignored then; briefly topmost and back puts it at the top of
  // the normal band, still below UI System's own topmost windows.)
  public void Raise() {
    // Started with a hidden console (-WindowStyle Hidden), the first show
    // takes that hint and stays hidden: show explicitly.
    ShowWindow(Handle, 5);
    SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0040);
    SetWindowPos(Handle, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0040);
  }
  // An ordinary app window (taskbar button): DWM's backdrop, which the glass
  // blurs, leaves tool windows out, so over a tool window the glass would look
  // clear (not what the user sees over real windows).
  public UisStage(bool plain) {
    var b = Screen.PrimaryScreen.Bounds;
    FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual;
    Bounds = b; ShowInTaskbar = true; Text = "UI System test stage";
    var bmp = new Bitmap(b.Width, b.Height);
    using (var g = Graphics.FromImage(bmp)) { g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; Draw(g, b.Width, b.Height, plain); }
    BackgroundImage = bmp; BackgroundImageLayout = ImageLayout.None;
  }
  static void Draw(Graphics g, int w, int h, bool plain) {
    if (plain) {
      using (var br = new LinearGradientBrush(new Rectangle(0, 0, w, h), Color.FromArgb(236, 240, 246), Color.FromArgb(214, 222, 232), 60f)) g.FillRectangle(br, 0, 0, w, h);
    } else {
      using (var br = new LinearGradientBrush(new Rectangle(0, 0, w, h), Color.FromArgb(255, 94, 58), Color.FromArgb(40, 70, 220), 35f)) {
        var cb = new ColorBlend(5);
        cb.Colors = new[] { Color.FromArgb(255, 120, 40), Color.FromArgb(230, 40, 120), Color.FromArgb(120, 40, 220), Color.FromArgb(20, 150, 210), Color.FromArgb(30, 200, 120) };
        cb.Positions = new[] { 0f, .3f, .55f, .8f, 1f };
        br.InterpolationColors = cb; g.FillRectangle(br, 0, 0, w, h);
      }
      var rnd = new Random(7);
      for (int i = 0; i < 70; i++) {
        int r = rnd.Next(20, 160);
        using (var br = new SolidBrush(Color.FromArgb(rnd.Next(60, 170), rnd.Next(256), rnd.Next(256), rnd.Next(256)))) g.FillEllipse(br, rnd.Next(-50, w), rnd.Next(-50, h), r, r);
      }
      // Sharp black/white stripes along the bottom and the top: blur shows as grey.
      for (int x = 0; x < w; x += 16) {
        g.FillRectangle(Brushes.White, x, h - 150, 8, 150);
        g.FillRectangle(Brushes.Black, x + 8, h - 150, 8, 150);
        g.FillRectangle(x % 32 == 0 ? Brushes.White : Brushes.Black, x, 0, 16, 34);
      }
      using (var f = new Font("Segoe UI", 28, FontStyle.Bold))
        for (int y = 120; y < h - 200; y += 170) g.DrawString("Busy wallpaper  Aa Bb 0123  the quick brown fox", f, Brushes.White, 40, y);
    }
    // A Notepad-style window of our own (drawn): white page, dark text.
    var nw = new Rectangle(w / 2 - 470, 170, 940, h - 250);
    using (var sh = new SolidBrush(Color.FromArgb(70, 0, 0, 0))) g.FillRectangle(sh, nw.X + 6, nw.Y + 10, nw.Width, nw.Height);
    g.FillRectangle(new SolidBrush(Color.FromArgb(243, 243, 243)), nw.X, nw.Y, nw.Width, 40);
    g.FillRectangle(Brushes.White, nw.X, nw.Y + 40, nw.Width, nw.Height - 40);
    g.DrawRectangle(new Pen(Color.FromArgb(200, 200, 200)), nw);
    using (var f = new Font("Segoe UI", 10)) {
      g.DrawString("Untitled - Notepad (UI System test window)", f, Brushes.Black, nw.X + 14, nw.Y + 11);
      g.DrawString("File     Edit     View", f, Brushes.Black, nw.X + 14, nw.Y + 52);
    }
    using (var f = new Font("Consolas", 13)) {
      string[] lines = { "UI System appearance check.", "", "Light, Dark and Auto: every surface must read clearly", "over this window and over the busy wallpaper.",
        "", "The quick brown fox jumps over the lazy dog.", "0123456789  ~!@#$%^&*()  [] {} <>", "", "Lorem ipsum dolor sit amet, consectetur adipiscing elit." };
      for (int i = 0; i < lines.Length; i++) g.DrawString(lines[i], f, Brushes.Black, nw.X + 18, nw.Y + 90 + i * 26);
      for (int y = nw.Y + 340; y < nw.Bottom - 30; y += 26) g.DrawString("text text text text text text text text text text text text text", f, Brushes.DimGray, nw.X + 18, y);
    }
  }
}
'@
[UisStage]::Dpi()
$f = New-Object UisStage ([bool]$Plain)
$f.Show(); $f.Raise()
$end = [DateTime]::Now.AddSeconds($Seconds)
while ([DateTime]::Now -lt $end -and -not ($StopFile -and (Test-Path $StopFile))) {
  [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 50
}
$f.Close()
