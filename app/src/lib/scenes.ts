// Which scene of the idle Home comes next. Pure (scripts/test/notch-pages.test.mjs).
import type { SceneId } from "./notch";

/** Another one than now, of those that have something to show; a song or the
 *  weather outside come up twice as often as a plain one. `chance`: 0 to 1. */
export function nextScene(now: SceneId | null, can: Record<SceneId, boolean>, chance: number): SceneId {
  const all = (Object.keys(can) as SceneId[]).filter((id) => can[id] && id !== now).flatMap((id) => (id === "waves" || id === "song" || id === "sky" ? [id, id] : [id]));
  return all[Math.min(all.length - 1, Math.max(0, Math.floor(chance * all.length)))] ?? now ?? "drift";
}
