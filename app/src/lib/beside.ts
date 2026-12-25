// What stands beside the song on the notch's Music page. Pure, for
// scripts/test/beside.test.mjs.
export type Beside = "auto" | "lyrics" | "sound" | "players" | "full";
export const BESIDE: { id: Beside; label: string; hint: string }[] = [
  { id: "auto", label: "Automatic", hint: "The words, when you have them in time with the song. Otherwise the sound." },
  { id: "lyrics", label: "Lyrics", hint: "The words of the song, from your own files." },
  { id: "sound", label: "Sound", hint: "How loud it is now, the volume, and where it plays." },
  { id: "players", label: "Players", hint: "Every app that plays, one click to switch, and the volume." },
  { id: "full", label: "Full width", hint: "The song alone, over the whole page, as it was before." },
];
export const besideOf = (id: string): Beside => BESIDE.find((b) => b.id === id)?.id ?? "auto";

/** What is really there. Words are only shown by themselves when they run with
 *  the song; asked for, plain text and "none" are shown too. */
export function shownBeside(want: Beside, words: "looking" | "none" | "plain" | "timed", players: number): "lyrics" | "sound" | "players" {
  if (want === "lyrics") return "lyrics";
  if (want === "players") return players > 1 ? "players" : "sound";
  return want === "auto" && words === "timed" ? "lyrics" : "sound";
}

/** A player's name from what Windows calls it: a program, or an app's id. */
export function playerName(app: string | null, n: number): string {
  const last = (app ?? "").split("!").pop()!.split(/[\\/:]/).pop()!.replace(/\.exe$/i, "");
  const word = last.includes("_") ? last.split("_")[0].split(".").pop()! : last;
  const clean = word.replace(/^(microsoft|google)[.-]/i, "").replace(/[._-]+/g, " ").trim();
  // An id that is no name ("308046B0AF4A39CB") says nothing to anyone.
  if (!clean || /^[0-9a-f]{8,}$/i.test(clean) || !/[a-z]{2}/i.test(clean)) return `Player ${n}`;
  return clean[0].toUpperCase() + clean.slice(1);
}

/** The last moments of the output level: every bar shows the one a little
 *  earlier than its inner neighbour, so a beat runs outwards from the middle. */
export class Levels {
  private at: number[] = [];
  private v: number[] = [];
  private level = 0;
  /** A new loudness, 0 to 1: up at once, down softly. */
  add(t: number, peak: number) {
    const p = Math.min(1, Math.max(0, peak)) ** 0.8;
    this.level = p > this.level ? p : this.level * 0.74 + p * 0.26;
    this.at.push(t);
    this.v.push(this.level);
    if (this.at.length > 64) (this.at.shift(), this.v.shift());
  }
  /** How loud it was at `t`, between two answers a line. */
  get(t: number): number {
    const { at, v } = this;
    let i = at.length - 1;
    if (i < 0 || t < at[0]) return 0;
    while (i > 0 && at[i] > t) i--;
    if (i === at.length - 1) return v[i];
    return v[i] + ((v[i + 1] - v[i]) * (t - at[i])) / Math.max(1, at[i + 1] - at[i]);
  }
}
/** How high bar `i` of `n` stands (0 to 1), `delay` ms after the newest level. */
export function barAt(levels: Levels, now: number, i: number, n: number, delay = 60): number {
  const mid = (n - 1) / 2;
  const far = Math.abs(i - mid) / Math.max(1, mid);
  return levels.get(now - delay - Math.abs(i - mid) * 34) * (1 - 0.72 * far ** 1.5);
}
