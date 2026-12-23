// The beats of what the speakers play (src-tauri/src/beat.rs: only Windows' own
// output meter, never the sound). Everything on a page shares one listener; the
// last one to stop turns it off.
import { ipc, onOwn } from "./ipc";

export type Beat = { strength: number; /** Milliseconds to the next, 0: no steady tempo. */ period: number };

let listeners = 0;
export function onBeat(cb: (b: Beat) => void): () => void {
  if (listeners++ === 0) void ipc.audioBeat(true);
  const un = onOwn<Beat>("beat", cb);
  return () => {
    if (--listeners === 0) void ipc.audioBeat(false);
    void un.then((f) => f());
  };
}
