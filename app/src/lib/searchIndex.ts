// Search across every setting: an index of each page's rows (label and hint)
// and section titles, read from the Settings source itself when the pages are
// built (settings-index.ts), so it can never
// fall out of step with the app; plus every module's card. Pure: Node runs it
// in scripts/test/search.test.mjs.

import { NAMES } from "./names.ts";

export type Hit = { page: string; label: string; hint: string; kind: "row" | "section" | "module" };

/** Page components in Settings.tsx and the page each one is. */
const PAGE_FNS: Record<string, string> = {
  HomePage: "home",
  FeaturesPage: "features",
  Presets: "general",
  GeneralPage: "general",
  PacksPage: "packs",
  DockPage: "dock", WhoseWindows: "dock", ResetOrder: "dock",
  TopBarPage: "topbar",
  NotchPage: "notch",
  TopRightPage: "topright",
  CornersPage: "corners", GridPage: "grid", WingsPage: "wings", SidePage: "side", 
  AppearancePage: "appearance",
  WallpaperPage: "wallpaper",
  MotionPage: "motion",
  AboutPage: "about",
  // Parts drawn inside a page.
  KeyboardShortcuts: "general",
  Shortcuts: "general",
  Updates: "general",
  Storage: "general",
  Profiles: "general",
};
/** Sections of the notch's own settings (views/notch/Setup.tsx). */
const NOTCH_FNS: Record<string, string> = {
  ShapeSection: "notch:shape", QuickSection: "notch:quick", EyesSection: "notch:eyes", LookSection: "notch:look", MotionSection: "notch:motion", SizeSection: "notch:size", WhenSection: "notch:when",
  ClockSection: "notch:clock", PagesSection: "notch:pages", ClipSection: "notch:clip", WeatherSection: "notch:weather", MessagesSection: "notch:messages", ResetSection: "notch:reset", CutSection: "notch:mac", FullSection: "notch:full",
};
Object.assign(PAGE_FNS, NOTCH_FNS);

/** Parts of a page that one flavour may leave out as a whole. */
const PARTS = ["Shortcuts", "Updates", "Profiles"];

/** Where the bracket at `i` closes. */
function closing(s: string, i: number): number {
  const [open, close] = [s[i], s[i] === "{" ? "}" : ")"];
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === open) depth++;
    else if (s[j] === close && --depth === 0) return j;
  }
  throw new Error(`no end for: ${s.slice(i, i + 60)}`);
}

/** The source as one flavour shows it: `{STORE && …}`, `{!STORE && …}` and
 *  `{STORE ? (…) : (…)}` kept or left out, and parts nobody draws dropped. */
export function forFlavour(source: string, store: boolean): string {
  let s = source;
  for (let m = /\{(!?)STORE (?:&& |\? \()/.exec(s); m; m = /\{(!?)STORE (?:&& |\? \()/.exec(s)) {
    const end = closing(s, m.index);
    const yes = (m[1] === "") === store;
    let keep = "";
    if (m[0].endsWith("&& ")) keep = yes ? s.slice(m.index + m[0].length, end) : "";
    else {
      const a = m.index + m[0].length - 1;
      const aEnd = closing(s, a);
      const b = s.indexOf("(", aEnd + 1);
      keep = yes ? s.slice(a + 1, aEnd) : s.slice(b + 1, closing(s, b));
    }
    s = s.slice(0, m.index) + keep + s.slice(end + 1);
  }
  for (const p of PARTS) if (!s.includes(`<${p} `)) s = s.replace(new RegExp(`^function ${p}\\(`, "m"), `function ${p}LeftOut(`);
  return s;
}

/** Every quoted string in `s` (", ' or the fixed start of a `template`). */
function strings(s: string): string[] {
  const out: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|`([^`$]*)/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const v = (m[1] ?? m[2] ?? "").replace(/\\"/g, '"').trim();
    // Prose only: words people read, not ids from the code ("dock", "on").
    if (v && /[A-Za-z]{2}/.test(v) && (/\s/.test(v) || /^[A-Z]/.test(v))) out.push(v);
  }
  return out;
}

/** The text of attribute `name` inside a tag: `name="…"` or `name={…}`. */
function attr(tag: string, name: string): string | undefined {
  const i = tag.search(new RegExp(`\\b${name}=`));
  if (i < 0) return undefined;
  let j = i + name.length + 1;
  if (tag[j] === '"') return tag.slice(j, tag.indexOf('"', j + 1) + 1);
  if (tag[j] !== "{") return undefined;
  let depth = 0;
  for (; j < tag.length; j++) {
    if (tag[j] === "{") depth++;
    else if (tag[j] === "}" && --depth === 0) return tag.slice(i + name.length + 1, j + 1);
  }
  return undefined;
}

export function buildIndex(source: string): Hit[] {
  const hits: Hit[] = [];
  const starts = [...source.matchAll(/^function (\w+)\(/gm)].map((m) => ({ name: m[1], at: m.index ?? 0 }));
  starts.forEach((f, i) => {
    const page = PAGE_FNS[f.name];
    if (!page) return;
    const body = source.slice(f.at, starts[i + 1]?.at ?? source.length);
    // <Row …> up to its end: every Row is given `t={t}`, the tag ends at the
    // first ">" after it.
    for (const m of body.matchAll(/<Row\b/g)) {
      const from = m.index ?? 0;
      const tEnd = body.indexOf("t={t}", from);
      const end = body.indexOf(">", tEnd < 0 ? from : tEnd);
      const tag = body.slice(from, end < 0 ? from + 400 : end);
      const label = strings(attr(tag, "label") ?? "")[0];
      if (!label) continue;
      const hint = strings(attr(tag, "hint") ?? "").join(" ");
      hits.push({ page, label, hint, kind: "row" });
    }
    for (const m of body.matchAll(/<SectionTitle[^>]*>([^<{]+)</g)) {
      hits.push({ page, label: m[1].trim(), hint: "", kind: "section" });
    }
  });
  for (const m of source.matchAll(/^ {2}\{ id: "(\w+)", label: (?:"([^"]+)"|NAMES\.(\w+)), icon: "[\w-]+", view: /gm)) hits.push({ page: `notch:${m[1]}`, label: m[2] ?? NAMES[m[3] as keyof typeof NAMES], hint: "", kind: "section" });
  return hits;
}

/** Hits for a query: every word must appear; label matches rank first. */
export function search(index: Hit[], query: string, pageLabel: (id: string) => string = (x) => x): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { h: Hit; score: number }[] = [];
  for (const h of index) {
    const label = h.label.toLowerCase();
    const all = `${label} ${h.hint.toLowerCase()} ${pageLabel(h.page).toLowerCase()}`;
    if (!words.every((w) => all.includes(w))) continue;
    let score = 0;
    for (const w of words) score += label.startsWith(w) ? 4 : label.includes(w) ? 2 : 0;
    if (h.kind === "module") score += 1;
    scored.push({ h, score });
  }
  // Stable: equal scores keep the pages' order.
  return scored.sort((a, b) => b.score - a.score).map((x) => x.h);
}
