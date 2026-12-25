// The glass orb: a ball of clear glass with slow smoke in it. Our own shader,
// drawn into the shared context (gl.ts) like all our glass. Pure of any page:
// what it shows is only the settings, a time and a state.

export type OrbState = "idle" | "listening" | "thinking" | "searching" | "speaking" | "success" | "error";
export const ORB_STATES: OrbState[] = ["idle", "listening", "thinking", "searching", "speaking", "success", "error"];

export type OrbLook = {
  baseColor: string; colorA: string; colorB: string; colorC: string;
  seed: number; startTime: number; speed: number; distortion: number;
  clusterCount: number; clusterIntensity: number; clusterSize: number;
  scale: number; spotSize: number; rotation: number; softness: number;
  relief: number; refraction: number; roughness: number; reflection: number;
  caustics: number; dispersion: number; colorDistribution: number;
  grain: number; grainSize: number;
};
/** The look it has when nobody changed anything. */
export const ORB: OrbLook = {
  baseColor: "#ffffff", colorA: "#000000", colorB: "#4d4d4d", colorC: "#a9a9a9",
  seed: 145, startTime: 18, speed: 1.5, distortion: 0.8,
  clusterCount: 7.2, clusterIntensity: 3, clusterSize: 22.5,
  scale: 0.23, spotSize: 1.15, rotation: 0, softness: 0.31,
  relief: 2.94, refraction: 0.65, roughness: 0, reflection: 1.3,
  caustics: 0, dispersion: 1, colorDistribution: 0, grain: 0.3, grainSize: 1,
};
export const ORB_PRESETS: { id: string; label: string; look: Partial<OrbLook> }[] = [
  { id: "smoke", label: "Smoke", look: {} },
  { id: "ink", label: "Ink", look: { baseColor: "#dfe9ff", colorA: "#050a24", colorB: "#1f3f9e", colorC: "#7fb0ff" } },
  { id: "ember", label: "Ember", look: { baseColor: "#fff0df", colorA: "#2a0a08", colorB: "#c2451f", colorC: "#ffb45e" } },
  { id: "moss", label: "Moss", look: { baseColor: "#f0fff2", colorA: "#04201a", colorB: "#1f7a5a", colorC: "#a7e8b8" } },
  { id: "iris", label: "Iris", look: { baseColor: "#fbf2ff", colorA: "#1b0b3a", colorB: "#7a43d6", colorC: "#ff9ed2", dispersion: 1.4 } },
  { id: "pearl", label: "Pearl", look: { baseColor: "#ffffff", colorA: "#8f97a8", colorB: "#d9dde8", colorC: "#ffe9dc", reflection: 1.6 } },
];

/** What a state does to it: measures that are mixed, so that any state can turn
 *  into any other in the middle of its way. */
export type OrbMood = { flow: number; churn: number; ripple: number; lens: number; pulse: number; glow: number; tint: [number, number, number]; tinted: number };
const mood = (m: Partial<OrbMood>): OrbMood => ({ flow: 1, churn: 1, ripple: 0, lens: 0, pulse: 0, glow: 0, tint: [1, 1, 1], tinted: 0, ...m });
/** Music is no state of its own: the orb rests and moves with the sound. */
export const MOODS: Record<OrbState | "music", OrbMood> = {
  music: mood({ flow: 0.95, churn: 1.1, pulse: 0.9, glow: 0.25 }),
  idle: mood({ flow: 0.55 }),
  listening: mood({ flow: 0.9, pulse: 0.55, glow: 0.35 }),
  thinking: mood({ flow: 1.5, churn: 1.25, ripple: 1, glow: 0.2 }),
  searching: mood({ flow: 1.1, lens: 1, glow: 0.2 }),
  speaking: mood({ flow: 1.3, churn: 1.15, pulse: 1, glow: 0.45 }),
  success: mood({ flow: 0.8, glow: 0.8, tint: [0.36, 0.86, 0.55], tinted: 0.55 }),
  error: mood({ flow: 0.7, churn: 1.3, glow: 0.7, tint: [1, 0.36, 0.33], tinted: 0.6 }),
};
/** One step towards a mood; true while there is still a way to go. */
export function toward(now: OrbMood, to: OrbMood, dt: number, tau = 0.22): boolean {
  const k = 1 - Math.exp(-dt / tau);
  let left = 0;
  const step = (a: number, b: number) => {
    const d = b - a;
    if (Math.abs(d) < 0.002) return b;
    left++;
    return a + d * k;
  };
  for (const key of ["flow", "churn", "ripple", "lens", "pulse", "glow", "tinted"] as const) now[key] = step(now[key], to[key]);
  // A colour that is not there yet takes its place at once.
  now.tint = now.tinted < 0.02 && to.tinted ? [...to.tint] : [step(now.tint[0], to.tint[0]), step(now.tint[1], to.tint[1]), step(now.tint[2], to.tint[2])];
  return left > 0;
}

/** The ball is this much smaller than its box, on each side, in pixels of the
 *  screen (`ro` in the shader): what is drawn around it goes by that. */
export const ORB_MARGIN = 2;

const colour = (hex: string): number[] => {
  const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0x808080;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2);
};
/** `phase`: how far its inner clock is, in seconds (moved by the caller by
 *  `flow`, so that a change of speed never makes it jump). `level`: 0 to 1.
 *  `clear`: 0, a ball full of smoke, to 1, clear glass with a breath of it: small
 *  and full, it would look like a ball of metal (the Aura dock). */
export function orbUniforms(l: OrbLook, m: OrbMood, phase: number, level: number, light: boolean, look: [number, number] = [0, 0], clear = 0): Record<string, number | number[]> {
  return {
    base: colour(l.baseColor), ca: colour(l.colorA), cb: colour(l.colorB), cc: colour(l.colorC),
    flowing: [l.startTime + phase * l.speed * 0.12, l.seed % 97, l.rotation * (Math.PI / 180), l.distortion * m.churn],
    clusters: [l.clusterCount, l.clusterIntensity, l.clusterSize / 22.5, l.colorDistribution],
    body: [l.scale / 0.23, l.spotSize, l.softness, l.relief],
    glass: [l.refraction, l.roughness, l.reflection, l.dispersion],
    extra: [l.caustics, l.grain, Math.max(0.5, l.grainSize), light ? 1 : 0],
    state: [m.ripple, m.lens, m.pulse * level, m.glow],
    tint: [...m.tint, m.tinted],
    clock: phase, look, clearness: clear,
  };
}

export const ORB_SHADER = `#version 300 es
precision highp float;
uniform vec2 size, look;
uniform vec3 base, ca, cb, cc;
uniform vec4 flowing, clusters, body, glass, extra, state, tint;
uniform float clock, clearness;
in vec2 at;
out vec4 color;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 e = vec2(0., 1.);
  return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y),
             mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), f.x), f.y), f.z);
}
// The fine part only where there are pixels for it: a small orb stays calm.
float cloud(vec3 p) {
  float fine = smoothstep(60., 420., size.y) * .11;
  return noise(p) * .74 + noise(p * 2.03 + 7.1) * (.26 - fine) + (fine > .01 ? noise(p * 4.1 + 3.7) * fine : 0.);
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// How much of the smoke is at a place in the ball.
float smoke(vec2 p) {
  float t = flowing.x;
  p = turn(flowing.z) * p;
  vec3 q = vec3(p * body.x * 1.15, t * .55 + flowing.y);
  vec2 w = vec2(noise(q + vec3(1.7, 9.2, 0.)), noise(q + vec3(8.3, 2.8, 4.1))) - .5;
  vec2 w2 = vec2(noise(q + vec3(w * 1.9, t * .3)), noise(q + vec3(w.yx * 1.9 + 5.2, -t * .26))) - .5;
  float n = cloud(vec3(p * body.x * sqrt(clusters.x) * .6 / clusters.z + (w + w2) * flowing.w * 1.5, t * .4 + flowing.y));
  // A light and a dark side that wander round: never all of one shade.
  float a = t * .5 + flowing.y;
  return n * .8 + .1 + dot(p, vec2(cos(a), sin(a * .83))) * .13;
}
vec3 inside(vec2 p) {
  float n = smoke(p);
  float soft = .04 + body.z * .34;
  float k = (n - .5) * (1. + clusters.y * .3) + .6 + (body.y - 1.15) * .2;
  // From the lightest to the darkest of the three.
  vec3 c = mix(base, cc, smoothstep(.36 - soft, .36 + soft, k));
  c = mix(c, cb, smoothstep(.52 - soft, .52 + soft, k + clusters.w * .1));
  c = mix(c, ca, smoothstep(.7 - soft, .7 + soft, k));
  return c;
}
void main() {
  vec2 p = (at * 2. - 1.) * vec2(size.x / size.y, 1.);
  float px = 2. / size.y;
  float ro = 1. - 2. * px;
  float r = length(p) / ro;
  if (r > 1. + 2. * px) { color = vec4(0.); return; }
  p /= ro;
  float cover = smoothstep(1. + px * .75, 1. - px * .75, r);
  float inner = min(r, .9995);
  float z = sqrt(1. - inner * inner);
  vec3 n = vec3(p * inner / max(r, .0001), z);
  // A ball of glass shows what is in it larger and, at its rim, folded back.
  float bend = 1. - glass.x * .62 * (1. - pow(1. - z, 1.7));
  vec2 q = p * bend / max(.5, .5 + z * .5);
  // Rings that run outwards: it is thinking.
  float wave = sin(r * 13. - clock * 4.6) * smoothstep(0., .25, r) * state.x;
  q += p / max(r, .05) * wave * .07;
  // A small lens that goes round in it: it is looking for something.
  vec2 lc = vec2(cos(clock * 1.9), sin(clock * 2.5)) * .4;
  float ld = length(p - lc);
  float lens = smoothstep(.36, .3, ld) * state.y;
  q = mix(q, lc + (p - lc) * .42, lens);
  // With the sound it swells from the middle.
  q *= 1. - state.z * .2 * (1. - r * r);
  q += look * .22 * z;
  float s = glass.w * .026 * (.2 + 1.5 * r * r);
  vec3 a = inside(q * (1. - s)), b = inside(q), c = inside(q * (1. + s));
  vec3 col = vec3(a.r, b.g, c.b);
  // The smoke has a surface: it throws light and shade.
  float e = .06;
  float h0 = smoke(q);
  vec2 slope = vec2(smoke(q + vec2(e, 0.)) - h0, smoke(q + vec2(0., e)) - h0) / e;
  float relief = dot(slope, normalize(vec2(-.6, -.8))) * body.w * .11 * (1. - .75 * clearness) + wave * .3;
  col *= 1. + clamp(relief, -.45, .5);
  col += max(0., relief) * .07;
  // Clear: the smoke is thin, and never black.
  float thin = dot(col, vec3(.3, .55, .15));
  col = mix(col, col * .2 + .56 + .2 * thin, clearness * .92);
  // Thick at the rim, lit from the upper left; a second light comes back from below.
  float rim = pow(1. - z, 2.4);
  col *= mix(1., mix(.5, .74, clearness), smoothstep(.62, .98, r) * (1. - extra.w * .45));
  vec3 L = normalize(vec3(-.52, -.7, .62));
  float d = max(0., dot(n, L));
  float gloss = mix(90., 14., clamp(glass.y, 0., 1.));
  vec3 hv = normalize(L + vec3(0., 0., 1.));
  float spot = pow(max(0., dot(n, hv)), gloss) * mix(1., .35, glass.y);
  // A soft window above, as in every glass ball.
  vec2 wp = (p - vec2(-.02, -.56)) / vec2(.62, .27);
  float window = smoothstep(1., .1, dot(wp, wp)) * smoothstep(.98, .74, r);
  float back = pow(max(0., dot(normalize(p + .0001), normalize(vec2(.5, .86)))), 3.) * smoothstep(.7, .95, r) * smoothstep(1., .965, r);
  float line = smoothstep(.93, .985, r) * smoothstep(1.005, .985, r);
  float up = .5 - .5 * p.y;
  vec3 sheen = mix(vec3(.93, .97, 1.), vec3(1., .97, .93), up);
  float calm = 1. - .45 * clearness;
  col = mix(col, vec3(1.), glass.z * .2 * window * (.35 + .65 * d) * calm);
  float lights = glass.z * (spot * .85 * calm + back * .34 * calm + line * (.12 + .4 * d) + rim * .07);
  col += sheen * lights;
  // The colours of thin glass, only at the rim and hardly.
  col += (vec3(.5) + .5 * cos(6.283 * (vec3(0., .33, .67) + r * 1.9 + p.x * .2)) - .5) * rim * .09 * glass.w;
  col += pow(max(0., 1. - abs(smoke(q * 1.3 + 3.) - .5) * 5.), 2.) * extra.x * .22 * sheen * (.3 + .7 * r);
  col *= 1. - state.y * .42 * smoothstep(.1, .0, abs(ld - .36));
  col += lens * (.05 + .5 * smoothstep(.06, .0, abs(ld - .29)));
  float l = dot(col, vec3(.3, .55, .15));
  col = mix(col, tint.rgb * (.22 + .95 * l), tint.a * (.75 + .25 * r));
  col += tint.rgb * state.w * .16 * rim;
  col *= 1. + state.z * .22;
  float g = hash(floor(at * size / extra.z) + floor(clock * 0.)) - .5;
  col = pow(clamp(col, 0., 1.), vec3(1. / 2.2)) + g * extra.y * .07;
  // What is behind it shows, least where it is thick, lit or full of smoke.
  float full = clamp(.16 + .22 * (1. - thin) + .3 * rim + lights * .9 + tint.a * .5, 0., 1.);
  color = vec4(clamp(col, 0., 1.), 1.) * cover * mix(1., full, clearness);
}`;
