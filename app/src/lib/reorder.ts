// The order of the dock: when a press becomes a drag, where a dragged thing
// lands, and how the order is kept. Pure, for scripts/test/reorder.test.mjs.
//
// What is saved (`dock.order`) is a list of places. An app is known by its dock
// key; one window of a browser also by its handle (while it is open) and by its
// browser profile (the next time). Never a window's title. The list stays on
// this PC: a UI profile never carries it (uiprofile.rs).

export type Place = { k: string; /** Window handle, while it is open. */ w?: number; /** Id of the browser profile. */ p?: string };
export type DragFeel = "low" | "normal" | "high";
/** What `arrange` needs to know of an item of the dock (views/Dock.tsx, Item). */
export type Placed = { kind: "app" | "separator" | "trash" | "uis"; key: string; of?: { key: string }; app?: { windows: { hwnd: number }[] } | null; who?: { id: string } };

/** Movement in CSS px that makes a press a drag. A finger is less steady. */
const FAR: Record<DragFeel, number> = { low: 11, normal: 6, high: 3 };
/** A quick press that slips is still a click, until it has gone this many times as far. */
const FLICK = 3;
/** From here on the distance alone decides. */
export const HELD_MS = 80;
export function isDrag(px: number, ms: number, feel: DragFeel, touch = false): boolean {
  const far = (FAR[feel] ?? FAR.normal) * (touch ? 1.7 : 1);
  return px >= far && (ms >= HELD_MS || px >= far * FLICK);
}

const keyOf = (it: Placed) => it.of?.key ?? it.key;
const windowOf = (it: Placed) => (it.of ? it.app?.windows[0]?.hwnd : undefined);

/** Places out of a settings file, whatever is in it. */
export function places(v: unknown): Place[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x: unknown): Place[] => {
    const o = x as Place | null;
    if (!o || typeof o !== "object" || typeof o.k !== "string" || !o.k) return [];
    return [{ k: o.k, ...(typeof o.w === "number" ? { w: o.w } : {}), ...(typeof o.p === "string" ? { p: o.p } : {}) }];
  });
}

/** Which remembered place each item has; -1: none. A window is known by its
 *  handle first, then by its profile, then it takes a place its app has left. */
export function ranks(items: Placed[], order: Place[]): number[] {
  const out = items.map(() => -1);
  const taken = new Set<number>();
  const match = (fits: (it: Placed, p: Place) => boolean) =>
    items.forEach((it, i) => {
      if (out[i] >= 0 || it.kind === "separator") return;
      const at = order.findIndex((p, n) => !taken.has(n) && p.k === keyOf(it) && fits(it, p));
      if (at >= 0) (taken.add(at), (out[i] = at));
    });
  match((it, p) => p.w !== undefined && p.w === windowOf(it));
  match((it, p) => p.p !== undefined && p.p === it.who?.id);
  // One window of several takes no place that is known to be another profile's.
  match((it, p) => p.p === undefined || !it.who);
  match(() => true);
  return out;
}

/** The items in the order they were given. What was never moved keeps its own
 *  place: a pinned app after the one before it, a new window beside the others
 *  of its app, a new app behind all apps. The line goes with the Recycle Bin. */
export function arrange<T extends Placed>(items: T[], order: Place[]): T[] {
  if (!order.length) return items;
  const rank = ranks(items, order);
  const line = items.find((it) => it.kind === "separator");
  const at = new Map(items.map((it, i) => [it, rank[i]]));
  const out = items.filter((it) => it !== line && at.get(it)! >= 0).sort((a, b) => at.get(a)! - at.get(b)!);
  const lastApp = () => out.reduce((n, it, i) => (it.kind === "app" ? i : n), -1);
  let before: T | undefined; // the app before this one in the list as it came
  for (const it of items) {
    if (it === line) continue;
    if (at.get(it)! < 0) {
      const mates = it.kind === "app" ? out.reduce((n, x, i) => (keyOf(x) === keyOf(it) ? i : n), -1) : -1;
      const pinned = it.kind === "app" && (it as { pinned?: boolean }).pinned;
      if (mates >= 0) out.splice(mates + 1, 0, it);
      else if (pinned) out.splice(before ? out.indexOf(before) + 1 : 0, 0, it);
      else if (it.kind === "app") out.splice(lastApp() + 1, 0, it);
      else if (it.kind === "uis" && out.at(-1)?.kind === "trash") out.splice(out.length - 1, 0, it);
      else out.push(it);
    }
    if (it.kind === "app") before = it;
  }
  return line ? withLine(out, line) : out;
}

/** The line stands before the Recycle Bin; behind it, if that is the first. */
function withLine<T extends Placed>(items: T[], line: T): T[] {
  const bin = items.findIndex((it) => it.kind === "trash");
  return bin < 0 ? items : bin === 0 ? [items[0], line, ...items.slice(1)] : [...items.slice(0, bin), line, ...items.slice(bin)];
}

/** `items` with the one called `key` at `slot`: so many others are before it. */
export function moved<T extends Placed>(items: T[], key: string, slot: number): T[] {
  const line = items.find((it) => it.kind === "separator");
  const rest = items.filter((it) => it.key !== key && it !== line);
  const it = items.find((x) => x.key === key);
  if (!it || it === line) return items;
  rest.splice(Math.max(0, Math.min(rest.length, slot)), 0, it);
  return line ? withLine(rest, line) : rest;
}

/** Where it would land: how many of the others are before its middle. Nothing
 *  goes behind a Recycle Bin that stands last, only the Bin itself. */
export function slotAt(others: { kind: Placed["kind"]; centre: number }[], centre: number, dragged: Placed["kind"]): number {
  const n = others.filter((o) => o.centre < centre).length;
  return dragged !== "trash" && others.at(-1)?.kind === "trash" ? Math.min(n, others.length - 1) : n;
}

/** Remembered at most, all together and of one browser. */
const MOST = 160;
const MOST_WINDOWS = 12;
/** What to save for the dock as it is seen now. What is not here at the moment
 *  (closed, or in the folder) keeps its place behind what was before it. */
export function remember(items: Placed[], old: Place[]): Place[] {
  const rank = ranks(items, old);
  const now = new Map<number, Place>();
  const out: Place[] = [];
  items.forEach((it, i) => {
    if (it.kind === "separator") return;
    const [w, p] = [windowOf(it), it.who?.id ?? old[rank[i]]?.p];
    const place: Place = { k: keyOf(it), ...(w === undefined ? {} : { w }), ...(p === undefined ? {} : { p }) };
    out.push(place);
    if (rank[i] >= 0) now.set(rank[i], place);
  });
  let before: Place | undefined;
  old.forEach((p, i) => {
    let here = now.get(i);
    if (!here) {
      // Its window is closed: the handle means nothing any more.
      here = { k: p.k, ...(p.p === undefined ? {} : { p: p.p }) };
      const same = out.filter((x) => x.k === p.k);
      // No second place for the same thing, and no end of old windows.
      if (same.some((x) => x.p === here!.p) || same.length >= MOST_WINDOWS || out.length >= MOST) return;
      out.splice(before ? out.indexOf(before) + 1 : 0, 0, here);
    }
    before = here;
  });
  return out;
}

/** `items` with these new pins put in at `slot`. One that is there already goes
 *  there too; a browser shown window by window stays as it is. */
export function putIn<T extends Placed>(items: T[], pins: { key: string }[], slot: number, make: (key: string) => T): T[] {
  const line = items.find((it) => it.kind === "separator");
  const all = items.filter((it) => it !== line);
  const here = pins.filter((p) => !all.some((it) => keyOf(it) === p.key && it.key !== p.key) && all.filter((it) => keyOf(it) === p.key).length < 2);
  const own = new Set(here.map((p) => p.key));
  const at = all.slice(0, slot).filter((it) => !own.has(it.key)).length;
  const rest = all.filter((it) => !own.has(it.key));
  rest.splice(rest.at(-1)?.kind === "trash" ? Math.min(at, rest.length - 1) : at, 0, ...here.map((p) => all.find((it) => it.key === p.key) ?? make(p.key)));
  return line ? withLine(rest, line) : rest;
}

/** The pinned apps in the order the dock shows them. Those that it does not
 *  show (they are in the folder) follow the one they followed. */
export function pinsAs<P extends { key: string }>(pins: P[], items: Placed[]): P[] {
  const keys = [...new Set(items.filter((it) => it.kind === "app").map(keyOf))];
  const byKey = new Map(pins.map((p) => [p.key, p]));
  const out = keys.flatMap((k) => byKey.get(k) ?? []);
  pins.forEach((p, i) => {
    if (out.includes(p)) return;
    const before = pins.slice(0, i).findLast((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, p);
  });
  return out;
}

/** The pinned apps as Windows' own taskbar has them, then the others. */
export function pinsReset<P extends { key: string }>(pins: P[], taskbar: { key: string }[]): P[] {
  const at = (p: P) => {
    const n = taskbar.findIndex((t) => t.key === p.key);
    return n < 0 ? taskbar.length : n;
  };
  return pins.map((p, i) => ({ p, i })).sort((a, b) => at(a.p) - at(b.p) || a.i - b.i).map((x) => x.p);
}

/** Widgets as they were put; one that was never moved goes where it belongs. */
export function widgetsAs<W extends string>(natural: W[], order: unknown): W[] {
  const chosen = Array.isArray(order) ? natural.filter((w) => order.includes(w)).sort((a, b) => order.indexOf(a) - order.indexOf(b)) : [];
  if (!chosen.length) return natural;
  natural.forEach((w, i) => {
    if (!chosen.includes(w)) chosen.splice(i ? chosen.indexOf(natural[i - 1]) + 1 : 0, 0, w);
  });
  return chosen;
}
