// Projects a coding assistant works in, seen from outside: changed in the last
// two minutes is active, else idle. Pure: tested in Node.
import type { Agents } from "./ipc";

export const ACTIVE_S = 120;
export type Project = Agents["projects"][number] & { active: boolean };
/** `since`: seconds since they were looked at, so that it stays right between two looks. */
export const projectsOf = (a: Agents | null, since = 0): Project[] => (a?.projects ?? []).map((p) => ({ ...p, ago: p.ago + since, active: p.ago + since <= ACTIVE_S }));
export function summary(all: Project[]): { title: string; text: string } {
  const active = all.filter((p) => p.active).length, idle = all.length - active;
  return {
    title: all.length === 1 ? "1 project" : `${all.length} projects`,
    text: [active && `${active} active`, idle && `${idle} idle`].filter(Boolean).join(", "),
  };
}
export function when(s: number): string {
  if (s < 10) return "just now";
  if (s < 60) return `${Math.floor(s)} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}
/** The project on show stays the same one when the order changes. */
export function keep(before: string | null, all: Project[]): number {
  const i = all.findIndex((p) => `${p.place}/${p.name}` === before);
  return i < 0 ? 0 : i;
}
