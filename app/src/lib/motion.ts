// How everything of ours moves: one set of values for the pages (CSS) and for the
// glass Windows draws under them (glass.rs gets the very same curve, so the two
// can never drift apart). Coming is a little quicker than going. Speed and
// "Reduce motion" are the person's; only transforms and opacity ever move.
export type Curve = [number, number, number, number];
export type Motion = { ms: number; curve: Curve };

/** There at once, and a long soft landing. */
const OUT: Curve = [0.16, 1, 0.3, 1];
/** Off gently, and away. */
const AWAY: Curve = [0.4, 0, 0.2, 1];

export const MOTION = {
  /** The dock, the top bar and the desktops' strip come out and go. */
  show: { ms: 260, curve: OUT },
  hide: { ms: 280, curve: AWAY },
  /** Menus, panels and the Control Centre. */
  pop: { ms: 160, curve: OUT },
  gone: { ms: 170, curve: AWAY },
} satisfies Record<string, Motion>;
/** How far a panel comes down while it appears (px). */
export const POP_SHIFT = -7;

/** Springs, rad/s and damping (docs/NOTCH_SPEC.md, 1.4): the notch. */
export const OPENING = { w: 22.9, z: 0.82 };
export const CLOSING = { w: 27.5, z: 1 };

/** The window overview's pictures (overview.rs `spring`): no overshoot. */
export const OVERVIEW = 18;

export const css = (c: Curve) => `cubic-bezier(${c.join(",")})`;
/** How long it takes for this person: 0 with "Reduce motion". */
export const timed = (m: Motion, a: { speed: number; reduceMotion: boolean }) => (a.reduceMotion ? 0 : Math.round(m.ms / Math.max(0.1, a.speed)));

/** Every other curve of ours, by what it is for; in CSS `var(--ease-<name>)`
 *  (styles.css, checked by motion.test.mjs). Nothing has a curve of its own. */
export const EASES = {
  /** Something comes in and settles. */
  out: OUT,
  /** Something that is there goes to another place. */
  move: [0.2, 0.9, 0.3, 1],
  /** A soft overshoot: faces, hands, small parts. */
  spring: [0.3, 1.25, 0.45, 1],
  /** A clear one: a small thing appears. */
  pop: [0.3, 1.5, 0.5, 1],
  /** Lands on its place, hardly past it. */
  land: [0.2, 0.95, 0.3, 1.06],
  /** Eyelids going down. */
  dip: [0.35, 0, 0.3, 1],
  /** A pen at its steady speed ("hello"). */
  pen: [0.34, 0.16, 0.62, 0.94],
} satisfies Record<string, Curve>;
/** The same as text, for element.animate(), which takes no var(). */
export const EASE = Object.fromEntries(Object.entries(EASES).map(([k, c]) => [k, css(c)])) as Record<keyof typeof EASES, string>;
