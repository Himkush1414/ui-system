# click-grid.ps1: who would get a click? Read only: no click, no pointer movement.
# Asks for 3600 points of the main screen which window lies there, and lists the
# invisible Explorer windows (XamlExplorerHostIslandWindow) that once took the
# clicks above the taskbar (docs/BUGS.md). Exit code 1 when one of them is there.
#
#   powershell -ExecutionPolicy Bypass -File scripts\test\click-grid.ps1
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Diagnostics;
public static class Grid {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  static string Name(IntPtr h) {
    var s = new StringBuilder(128); GetClassNameW(h, s, 128); uint p; GetWindowThreadProcessId(h, out p);
    string n = "?"; try { n = Process.GetProcessById((int)p).ProcessName; } catch { }
    R r; GetWindowRect(h, out r);
    return n + " " + s + " rect=" + r.L + "," + r.T + "," + r.Rt + "," + r.B;
  }
  public static int Run(int cols, int rows, int tries) {
    SetProcessDPIAware();
    var b = System.Windows.Forms.Screen.PrimaryScreen.Bounds; var n = new Dictionary<IntPtr, int>();
    for (int i = 0; i < cols; i++) for (int j = 0; j < rows; j++) {
      P p; p.x = b.X + (2 * i + 1) * b.Width / (2 * cols); p.y = b.Y + (2 * j + 1) * b.Height / (2 * rows);
      var h = GetAncestor(WindowFromPoint(p), 2); int c; n.TryGetValue(h, out c); n[h] = c + 1;
    }
    Console.WriteLine("screen " + b.Width + "x" + b.Height + ", " + cols * rows + " points");
    foreach (var k in n) Console.WriteLine("  {0,5:N1} %  {1}", 100.0 * k.Value / (cols * rows), Name(k.Key));
    int islands = 0; bool passing = false;
    foreach (var k in n) if (Name(k.Key).Contains(" XamlExplorerHostIslandWindow ")) passing = true;
    EnumWindows((h, l) => {
      var s = new StringBuilder(128); GetClassNameW(h, s, 128);
      if (s.ToString() == "XamlExplorerHostIslandWindow" && IsWindowVisible(h)) {
        int cl; DwmGetWindowAttribute(h, 14, out cl, 4); int ex = GetWindowLongW(h, -20);
        Console.WriteLine("  island: visible=" + IsWindowVisible(h) + " cloaked=" + cl + " topmost=" + ((ex & 8) != 0) + " clickThrough=" + ((ex & 0x20) != 0) + " " + Name(h)); islands++;
      }
      return true;
    }, IntPtr.Zero);
    // Windows' own previews come and go: one that took points and has gone since is
    // told, and the grid is asked again. Only one that stays is a dead place.
    if (islands == 0 && passing) { Console.WriteLine("  NOTE an Explorer window took clicks for a moment and has gone; asked again in 4 s"); System.Threading.Thread.Sleep(4000); return tries > 0 ? Run(cols, rows, tries - 1) : 1; }
    Console.WriteLine(islands == 0 ? "click-grid: PASS, no invisible Explorer window" : "click-grid: " + islands + " Explorer window(s) over the screen: FAIL");
    return islands;
  }
}
'@
exit [Math]::Min(1, [Grid]::Run(80, 45, 2))
