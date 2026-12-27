// "Reset this page" in Settings: which settings belong to a page, and the patch
// that takes back what was changed there. Pure, for pagereset.test.mjs.
//
// What someone made or allowed is not a look: the dock's order (it has a button
// of its own), the apps in its folder, the city, and what records or asks the
// network stay as they are.

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

export const PAGE_SETTINGS: Record<string, { of: string[]; stays?: string[] }> = {
  notch: { of: ["notch"], stays: ["notch.clipboard", "notch.weather", "notch.screentime", "notch.agents"] },
  dock: { of: ["dock"], stays: ["dock.window.folder", "dock.window.folderName", "dock.pro.folder", "dock.pro.folderName", "dock.aura.groups", "dock.order", "dock.window.widgetOrder", "dock.pro.widgetOrder"] },
  topbar: { of: ["topbar", "reveal", "gestures"], stays: ["topbar.dropdown", "topbar.controls", "topbar.items", "topbar.window"] },
  topright: { of: ["topbar.dropdown", "topbar.controls", "topbar.items", "topbar.window"] },
  corners: { of: ["hotCorners"] },
  grid: { of: ["appGrid"] },
  wings: { of: ["wings"] },
  side: { of: ["side"], stays: ["side.apps"] },
  wallpaper: { of: ["wallpaper"] },
  appearance: { of: ["appearance"] },
  motion: { of: ["animations"] },
};

const at = (v: unknown, path: string[]): unknown => path.reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), v);
const nest = (path: string[], v: unknown): Json => path.reduceRight<unknown>((o, k) => ({ [k]: o }), v) as Json;

/** null for everything below `path`, but for what stays; undefined: nothing. */
function wipe(v: unknown, path: string, stays: string[]): unknown {
  if (v === undefined || stays.includes(path)) return undefined;
  if (!isObj(v) || !stays.some((s) => s.startsWith(`${path}.`))) return null;
  const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wipe(x, `${path}.${k}`, stays)]).filter(([, x]) => x !== undefined));
  return Object.keys(out).length ? out : undefined;
}

/** What to write into `overrides` to reset a page, and to take that back.
 *  null: nothing on that page was changed. */
export function pageReset(page: string, overrides: unknown): { patch: Json; undo: Json }[] | null {
  const p = PAGE_SETTINGS[page];
  if (!p) return null;
  const parts = p.of.flatMap((of) => {
    const path = of.split(".");
    const was = at(overrides, path);
    const gone = wipe(was, of, p.stays ?? []);
    return gone === undefined ? [] : [{ patch: nest(path, gone), undo: nest(path, was) }];
  });
  return parts.length ? parts : null;
}
