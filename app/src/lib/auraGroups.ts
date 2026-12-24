// Groups of the Aura dock: a few apps in one tile. Where a group is, is told by
// the tile before it (`after`), so the list of pinned apps stays what all docks
// share. Pure, for scripts/test/aura.test.mjs.
import type { Pin } from "./ipc";

export type AuraGroup = { id: string; name: string; /** Key of the tile before it; "" for the first place. */ after: string; items: Pin[] };
export const groupKey = (g: Pick<AuraGroup, "id">) => `§g:${g.id}`;
export const isGroup = (key: string) => key.startsWith("§g:");

/** The tiles with the groups at their places, without the apps that are in one.
 *  A group whose neighbour is gone comes after the last kept tile (`kept`). */
export function withGroups(keys: string[], groups: AuraGroup[], kept: (key: string) => boolean): string[] {
  const inside = new Set(groups.flatMap((g) => g.items.map((p) => p.key)));
  const out = keys.filter((k) => !inside.has(k));
  // One group may stand after another: as often as it takes, then the rest.
  let left = [...groups];
  while (left.length) {
    const next: AuraGroup[] = [];
    for (const g of left) {
      const at = g.after === "" ? 0 : out.indexOf(g.after) + 1;
      if (g.after !== "" && at === 0) next.push(g);
      else out.splice(at, 0, groupKey(g));
    }
    if (next.length === left.length) {
      const last = out.reduce((n, k, i) => (kept(k) || isGroup(k) ? i + 1 : n), 0);
      out.splice(last, 0, ...next.map(groupKey));
      break;
    }
    left = next;
  }
  return out;
}

/** Each group's neighbour told anew, for tiles in this order. */
export const placedIn = (keys: string[], groups: AuraGroup[]): AuraGroup[] =>
  groups.map((g) => {
    const n = keys.indexOf(groupKey(g));
    return n < 0 ? g : { ...g, after: n ? keys[n - 1] : "" };
  });

/** An app is let go over another tile: into that group, or a new one of both. */
export function joined(keys: string[], groups: AuraGroup[], what: Pin, onto: string, ontoPin: Pin | null, id: string): AuraGroup[] {
  const rest = keys.filter((k) => k !== what.key);
  if (isGroup(onto)) return placedIn(rest, groups).map((g) => (groupKey(g) === onto && !g.items.some((p) => p.key === what.key) ? { ...g, items: [...g.items, what] } : g));
  if (!ontoPin || onto === what.key) return groups;
  const made: AuraGroup = { id, name: "Group", after: "", items: [ontoPin, what] };
  return placedIn(rest.map((k) => (k === onto ? groupKey(made) : k)), [...groups, made]);
}

/** One is taken out. A group of one is no group: it goes, its app stays. */
export const without = (groups: AuraGroup[], id: string, key: string): AuraGroup[] =>
  groups.map((g) => (g.id === id ? { ...g, items: g.items.filter((p) => p.key !== key) } : g)).filter((g) => g.id !== id || g.items.length > 1);
