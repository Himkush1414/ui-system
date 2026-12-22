// Shut down, restart, sleep, lock, sign out: each one waits five seconds first,
// in sight and with a Cancel. Pure rules; scripts/test/quick.test.mjs runs them.
import type { IconName } from "./iconShapes";

export type PowerId = "shutdown" | "restart" | "sleep" | "lock" | "signout";
export const POWER: { id: PowerId; label: string; icon: IconName; doing: string; note: string }[] = [
  { id: "shutdown", label: "Shut down", icon: "power", doing: "Shutting down", note: "Apps with unsaved work can still ask you to save." },
  { id: "restart", label: "Restart", icon: "refresh", doing: "Restarting", note: "Apps with unsaved work can still ask you to save." },
  { id: "sleep", label: "Sleep", icon: "moon", doing: "Going to sleep", note: "Your apps stay open." },
  { id: "lock", label: "Lock", icon: "lock", doing: "Locking", note: "Your apps stay open." },
  { id: "signout", label: "Sign out", icon: "signout", doing: "Signing out", note: "Apps with unsaved work can still ask you to save." },
];
export const powerOf = (id: PowerId) => POWER.find((p) => p.id === id)!;

export const WAIT_MS = 5000;
/** What the countdown is at. `gap`: the time since the last look. Longer than a
 *  second and a half means the PC slept or hung: then nothing happens at all,
 *  rather than something nobody saw coming. */
export function countdown(sinceMs: number, gap: number): { left: number } | "go" | "cancel" {
  if (gap > 1500 || sinceMs < 0) return "cancel";
  return sinceMs >= WAIT_MS ? "go" : { left: Math.ceil((WAIT_MS - sinceMs) / 1000) };
}
