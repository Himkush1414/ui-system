// Whose browser window it is, from its name alone: titles, short names and the
// badge of a profile without a picture. Pure, for scripts/test/who.test.mjs.
import type { BrowserProfile, ProfileMiss } from "./ipc";

/** A profile's name, short: no "(…)" parts or e-mail, at most 18 letters. */
export function shortName(n: string) {
  const s = n.replace(/\([^)]*\)/g, "").replace(/\S+@\S+/g, "").replace(/\s+/g, " ").trim() || "Profile";
  return s.length > 18 ? `${s.slice(0, 17).trimEnd()}…` : s;
}

const SPLIT = / [-\u2013\u2014|] /;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The profile a browser names in a window's title ("Page - Chrome - Joe",
 *  "Page - Joe - Edge"), among those already known from other windows. Two of
 *  the same name, or none: nobody. */
export function profileInTitle(title: string, known: BrowserProfile[]): BrowserProfile | null {
  const end = title.split(SPLIT).slice(1).slice(-2);
  const hits = known.filter((p) => end.some((e) => same(e, p.name)));
  return new Set(hits.map((p) => p.id)).size === 1 ? hits[0] : null;
}

/** A window's title without the browser's name, and the profile's, after it. */
export function windowName(title: string, app: string, who?: string): string {
  const parts = title.split(SPLIT);
  const browser = (s: string) => s.toLowerCase().includes(app.toLowerCase()) || (s.length > 3 && app.toLowerCase().includes(s.toLowerCase()));
  const drop = (is: (s: string) => boolean) => parts.length > 1 && is(parts.at(-1)!) && !!parts.pop();
  // Either may be the last; each goes once.
  const profile = (s: string) => !!who && same(s, who);
  if (drop(profile)) drop(browser);
  else if (drop(browser)) drop(profile);
  return parts.join(" - ").trim() || app;
}

/** Without a picture: the first letter on a colour of its own, always the same. */
export function badgeOf(p: BrowserProfile): { letter: string; color: string } {
  let n = 0;
  for (const c of p.id + p.name) n = (n * 31 + c.codePointAt(0)!) % 360;
  return { letter: ([...shortName(p.name)][0] ?? "?").toUpperCase(), color: `hsl(${n} 58% 44%)` };
}

/** Is there anything to tell it apart by? A browser with one profile gives its
 *  windows neither a name nor a picture. */
export const telling = (p: BrowserProfile) => p.named !== false || !!p.picture;

/** How a window's profile was found, or why not. */
export type Found = { who: BrowserProfile | null; by: "window" | "sibling" | "title" | ""; why: "" | "closed" | "silent" | "no-profile" | "one" };
/** The windows of ONE browser: what each tells itself; a web app's window, which
 *  gives its own name and icon, is that of another window with the same profile;
 *  and one that says nothing goes by the name in its title. */
export function matched(windows: { title: string }[], told: (BrowserProfile | ProfileMiss | null)[]): Found[] {
  const own = told.map((t) => (t && "id" in t ? t : null));
  const known = own.filter((p): p is BrowserProfile => !!p && telling(p));
  return windows.map((w, i): Found => {
    const p = own[i];
    if (p && telling(p)) return { who: p, by: "window", why: "" };
    if (p) {
      const other = known.find((k) => k.id === p.id);
      return other ? { who: other, by: "sibling", why: "" } : { who: p, by: "", why: "one" };
    }
    const named = profileInTitle(w.title, known);
    if (named) return { who: named, by: "title", why: "" };
    const t = told[i];
    return { who: null, by: "", why: t && "miss" in t ? t.miss : "silent" };
  });
}
