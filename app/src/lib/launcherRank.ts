// The launcher's ranking: apps first when they match well, then UI settings,
// then Windows Settings pages. Pure: scripts/test/launcher.test.mjs runs it.
import type { Hit } from "./searchIndex";

export type Result = {
  kind: "sum" | "app" | "setting" | "windows";
  title: string;
  sub?: string;
  key: string;
  group?: string;
  /** app: shell target; windows: ms-settings URI. */
  target?: string;
  /** setting: its page id. */
  page?: string;
  /** sum: the answer as text. */
  value?: string;
};

/** How well `name` matches `q` (0 = not at all). Start of the name beats the
 *  start of a word beats the initials ("vsc") beats anywhere inside. */
export function score(name: string, q: string): number {
  const n = name.toLowerCase();
  const s = q.toLowerCase().trim();
  if (!s) return 0;
  if (n === s) return 100;
  if (n.startsWith(s)) return 80 - Math.min(20, n.length - s.length) / 2;
  const words = n.split(/[\s\-_.()]+/).filter(Boolean);
  if (words.some((w) => w.startsWith(s))) return 60;
  const initials = words.map((w) => w[0]).join("");
  if (s.length >= 2 && initials.startsWith(s)) return 50;
  if (n.includes(s)) return 35;
  // Every word of the query starts a word of the name ("vis code").
  const qs = s.split(/\s+/);
  if (qs.length > 1 && qs.every((x) => words.some((w) => w.startsWith(x)))) return 45;
  return 0;
}

/** Every app that matches, the best first (the app grid). */
export const rankApps = <A extends { name: string }>(q: string, apps: A[]): A[] =>
  apps.map((a) => ({ a, s: score(a.name, q) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s).map((x) => x.a);

const LIMIT = { app: 8, setting: 6, windows: 5 };

export function rankLauncher(
  q: string,
  apps: { name: string; target: string }[],
  ui: Hit[],
  windows: { name: string; uri: string; words: string }[],
  pageNames: Record<string, string>,
): Result[] {
  if (!q.trim()) return [];
  const app = apps
    .map((a) => ({ a, s: score(a.name, q) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.a.name.localeCompare(y.a.name))
    .slice(0, LIMIT.app)
    .map(({ a }): Result => ({ kind: "app", title: a.name, sub: "App", key: `app:${a.target}`, group: "Apps", target: a.target }));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const setting = ui
    .filter((h) => h.kind !== "section")
    .map((h) => ({ h, s: Math.max(score(h.label, q), has(`${h.label} ${h.hint}`) ? 20 : 0) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .slice(0, LIMIT.setting)
    .map(({ h }): Result => ({ kind: "setting", title: h.label, sub: `Dream UI · ${h.kind === "module" ? "Module" : pageNames[h.page.split(":")[0]] ?? h.page}`, key: `ui:${h.page}:${h.label}`, group: "Dream UI settings", page: h.page }));
  const win = windows
    .map((w) => ({ w, s: Math.max(score(w.name, q), has(`${w.name} ${w.words}`) ? 20 : 0) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .slice(0, LIMIT.windows)
    .map(({ w }): Result => ({ kind: "windows", title: w.name, sub: "Windows Settings", key: `win:${w.uri}`, group: "Windows Settings", target: w.uri }));
  // The best group first: an exact app beats a settings word.
  const best = (r: Result[], s: (x: Result) => number) => (r.length ? s(r[0]) : -1);
  const groups = [
    { r: app, s: best(app, (x) => score(x.title, q)) + 5 },
    { r: setting, s: best(setting, (x) => score(x.title, q)) },
    { r: win, s: best(win, (x) => score(x.title, q)) },
  ].sort((a, b) => b.s - a.s);
  return groups.flatMap((g) => g.r);
}
