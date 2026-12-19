// Browser profiles in the dock: which windows belong to which profile, shown
// as a picture and a short name only. Never window, tab or page titles. The
// profile comes from what each window tells the taskbar (profiles.rs); no
// browser file (cookies, passwords, history) is ever read.
import { fileUrl, type BrowserProfile, type Win } from "./ipc";

/** Chromium-family browsers (one process, many windows, several profiles). */
export const isBrowser = (exe?: string | null) => !!exe && /\\(chrome|brave|msedge|chromium|vivaldi|opera)\.exe$/i.test(exe);

/** A profile's name, short: no "(…)" parts or e-mail, at most 18 letters. */
export function shortName(n: string) {
  const s = n.replace(/\([^)]*\)/g, "").replace(/\S+@\S+/g, "").replace(/\s+/g, " ").trim() || "Profile";
  return s.length > 18 ? `${s.slice(0, 17).trimEnd()}…` : s;
}

export type ProfileGroup = { id: string; name: string; picture: string | null; hwnds: number[] };

/** Windows grouped by profile, in the windows' order (most recent first).
 *  Windows with no profile go to one "Other Windows" group (or the app's name
 *  when no window has a profile). */
export function groupByProfile(wins: Win[], profs: (BrowserProfile | null)[] | undefined, appName: string): ProfileGroup[] {
  const any = !!profs?.some(Boolean);
  const groups = new Map<string, ProfileGroup>();
  wins.forEach((w, i) => {
    const pr = profs?.[i] ?? null;
    const id = pr?.id ?? "";
    const g = groups.get(id) ?? { id, name: pr ? shortName(pr.name) : any ? "Other Windows" : appName, picture: pr?.picture ? fileUrl(pr.picture) : null, hwnds: [] };
    g.hwnds.push(w.hwnd);
    groups.set(id, g);
  });
  return [...groups.values()];
}
