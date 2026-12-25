<#
  profile-probe.ps1: what browsers tell Windows about their windows, as counts
  only (never a name, a title or a path). Read-only: it opens no browser file and
  touches no window.

    powershell -ExecutionPolicy Bypass -File scripts\test\profile-probe.ps1
#>
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Text.RegularExpressions;
public static class PP {
  [StructLayout(LayoutKind.Sequential)] public struct K { public Guid f; public uint i; }
  [StructLayout(LayoutKind.Explicit, Size = 24)] public struct V { [FieldOffset(0)] public ushort t; [FieldOffset(8)] public IntPtr p; }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IS { int N(out uint c); int A(uint i, out K k); [PreserveSig] int G(ref K k, out V v); int S(ref K k, ref V v); int C(); }
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid g, [MarshalAs(UnmanagedType.Interface)] out IS s);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref V v);
  public delegate bool Cb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cb cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern int GetWindowLongW(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  static string Get(IS s, uint i) { var k = new K { f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), i = i }; V v; if (s.G(ref k, out v) != 0) return ""; string r = v.t == 31 ? Marshal.PtrToStringUni(v.p) : ""; PropVariantClear(ref v); return r ?? ""; }
  public static List<string> Look(Dictionary<uint, string> names) {
    var o = new List<string>(); var ids = new Dictionary<string, int>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid); string n; if (!names.TryGetValue(pid, out n)) return true;
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || (GetWindowLongW(h, -20) & 0x80) != 0) return true;
      var t = new StringBuilder(512); GetWindowTextW(h, t, 512); if (t.Length == 0) return true;
      Guid g = typeof(IS).GUID; IS s; if (SHGetPropertyStoreForWindow(h, ref g, out s) != 0) { o.Add(n + ": no property store"); return true; }
      string cmd = Get(s, 2), icon = Get(s, 3), show = Get(s, 4), aumid = Get(s, 5);
      var m = Regex.Match(cmd, "--profile-directory=(\"[^\"]+\"|\\S+)"); string dir = m.Success ? m.Groups[1].Value : "";
      int no = -1; if (dir != "" && !ids.TryGetValue(n + dir, out no)) ids[n + dir] = no = ids.Count + 1;
      var file = icon.Contains(",") ? icon.Substring(0, icon.LastIndexOf(',')) : icon;
      var who = Regex.Match(show, "^(.*) - (Google Chrome|Chrome|Brave|Microsoft Edge|Edge|Chromium|Vivaldi|Opera)$");
      o.Add(string.Format("{0}: profile {1}, command {2}, app window {3}, name in display {4}, display empty {5}, icon {6}, title names it {7}, app id {8}", n, no, cmd != "", cmd.Contains("--app"), who.Success, show == "",
        icon == "" ? "none" : !File.Exists(file) ? "missing file" : Path.GetExtension(file).ToLower(), who.Success && t.ToString().EndsWith(" - " + who.Groups[1].Value), aumid != ""));
      return true; }, IntPtr.Zero);
    return o;
  }
}
'@
$d = New-Object 'System.Collections.Generic.Dictionary[uint32,string]'
Get-Process chrome, brave, msedge, vivaldi, opera, chromium -ErrorAction SilentlyContinue | ForEach-Object { $d[[uint32]$_.Id] = $_.ProcessName }
$all = [PP]::Look($d)
$all | Group-Object | ForEach-Object { "$($_.Count) x $($_.Name)" }
"$($all.Count) browser windows"
