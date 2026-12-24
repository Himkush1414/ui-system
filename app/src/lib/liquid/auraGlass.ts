// The Aura dock's glass (lib/aura.ts says where it is): one shader for the body
// with the space around the orb melted out of it, one for an icon made of
// glass. Our own shaders.
const PLACE = `
uniform vec2 size;
uniform float dpr, axis;
uniform vec4 org;
in vec2 at;
out vec4 color;
// Along the dock, and up from its middle line, in CSS px.
vec2 place(vec2 px) {
  return axis < .5 ? vec2(org.x + px.x, org.y - px.y) : axis < 1.5 ? vec2(org.x + px.y, px.x - org.y) : vec2(org.x + px.y, org.y - px.x);
}
// A direction in those, as it is on the screen (y down).
vec2 seen(vec2 n) { return axis < .5 ? vec2(n.x, -n.y) : axis < 1.5 ? vec2(n.y, n.x) : vec2(-n.y, n.x); }
`;
export const AURA_SHADER = `#version 300 es
precision highp float;
${PLACE}
uniform vec4 ends, orb, swell, light, look;
uniform vec3 tint, glow;
uniform vec2 body;
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
float shape(vec2 p) {
  float x = (p.x - swell.x) / max(1., swell.z);
  float lift = abs(x) < 1. ? swell.y * (.5 + .5 * cos(3.14159 * x)) : 0.;
  p.y -= lift * clamp(p.y / body.x * 2., 0., 1.);
  vec2 q = abs(p - vec2((ends.x + ends.y) * .5, 0.)) - vec2((ends.y - ends.x) * .5, body.x * .5) + body.y;
  float d = min(max(q.x, q.y), 0.) + length(max(q, 0.)) - body.y;
  if (orb.z > 0.) d = smax(d, orb.z - length(p - vec2(orb.x, 0.)), ends.z * 3.);
  return d;
}
void main() {
  vec2 p = place(at * size / dpr);
  float d = shape(p);
  float there = ends.w;
  float dark = look.w;
  // A soft shadow that falls a little towards the edge of the screen.
  float sd = shape(p + vec2(0., body.x * .05));
  float shade = .24 * exp(-max(0., sd) * max(0., sd) / (body.x * body.x * .02)) * step(0., d) * mix(.5, 1., dark);
  shade *= smoothstep(body.x * .42, 0., sd);
  float a = smoothstep(.5 / dpr, -.5 / dpr, d);
  vec4 under = vec4(0., 0., 0., shade * (1. - a));
  if (a <= 0.) { color = under * there; return; }
  float e = .75;
  vec2 g = vec2(shape(p + vec2(e, 0.)) - shape(p - vec2(e, 0.)), shape(p + vec2(0., e)) - shape(p - vec2(0., e)));
  vec2 n = seen(g / max(.0001, length(g)));
  float deep = clamp(-d / (body.x * .3), 0., 1.);
  float rim = 1. - deep;
  float line = smoothstep(2.1, .4, -d);
  // The glass itself: thicker at its rim, a little lighter above.
  float up = clamp(p.y / body.x + .5, 0., 1.);
  float alpha = look.x * mix(.92, 1.25, pow(rim, 2.));
  vec3 col = tint * mix(.86, 1.12, up);
  // Fixed light from the upper left, its echo from below, and light that goes
  // with the pointer: along the rim near it and a breath inside.
  float key = pow(max(0., dot(n, normalize(vec2(-.42, -.91)))), 2.2);
  float echo = pow(max(0., dot(n, normalize(vec2(.5, .86)))), 3.);
  float near = light.y * exp(-pow((p.x - light.x) / (body.x * 1.15), 2.));
  float bright = line * (.1 + .62 * key + .3 * echo + .75 * near)
    + pow(rim, 3.) * (.17 * key + .1 * echo + .16 * near)
    + near * .085 * (.4 + .6 * up);
  // A soft reflection across the upper half, ending in a curve.
  float sheen = smoothstep(.45, 1., up) * smoothstep(0., .5, deep);
  bright += sheen * .06;
  // Thin glass splits the light a little where it is steep.
  vec3 split = (.5 + .5 * cos(6.283 * (vec3(0., .33, .67) + rim * .8 + p.x * .004))) - .5;
  vec3 lit = vec3(bright) * look.y * 1.55 + split * line * .16 * look.y;
  // The orb throws its shade and its glow on the glass beside it.
  if (orb.z > 0.) {
    float o = length(p - vec2(orb.x, 0.)) - orb.z;
    col *= 1. - .3 * exp(-o / (body.x * .12));
    lit += glow * exp(-o / (body.x * .3)) * (.4 + .6 * rim);
  }
  col *= 1. - .2 * pow(rim, 2.) * (1. - line) * look.y;
  alpha = clamp(alpha + dot(lit, vec3(.33)) * .75, 0., 1.);
  col = min(vec3(1.), col * look.x + max(vec3(0.), lit));
  // Out of nothing, and into it: it dissolves from its ends inwards.
  color = (vec4(min(col, vec3(alpha)), alpha) * a + under * (1. - a)) * there;
}`;

export const GLYPH_SHADER = `#version 300 es
precision highp float;
uniform sampler2D field, art;
uniform vec2 size, fieldSize;
uniform vec4 spot;
uniform vec4 look;
uniform vec4 range;
in vec2 at;
out vec4 color;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
void main() {
  // Its place is not on whole pixels while it moves.
  vec2 uv = (at * size - spot.xy) / spot.z;
  if (min(uv.x, uv.y) < -.02 || max(uv.x, uv.y) > 1.02) { color = vec4(0.); return; }
  uv = clamp(uv, 0., 1.);
  vec4 f = texture(field, uv);
  vec2 lean = (f.rg - .502) * 2.;
  float slope = min(1., length(lean));
  float rim = 1. - f.b;
  vec2 reach = -lean * slope * .075;
  vec4 m = texture(art, uv + reach), r = texture(art, uv + reach * 1.3), b = texture(art, uv + reach * .7);
  vec3 c = m.a > .02 ? vec3(r.a > .02 ? r.r : m.r, m.g, b.a > .02 ? b.b : m.b) : texture(art, uv).rgb;
  float l = clamp((dot(c, vec3(.3, .55, .15)) - range.x) / max(.12, range.y - range.x), 0., 1.);
  float dark = look.y;
  // Without its colours: what was light is white glass, what was dark is deep.
  vec3 clear = mix(vec3(.2, .215, .25), vec3(1.), smoothstep(0., 1., l) * .9 + .06);
  float solid = mix(.62, .95, l);
  vec3 full = mix(c, c * c * (3. - 2. * c), .3);
  vec3 col = mix(clear, full, look.x);
  float alpha = mix(solid, .94, look.x);
  vec2 dir = slope > .001 ? lean / slope : vec2(0.);
  float key = pow(max(0., dot(dir, normalize(vec2(-.5, -.86)))), 2.4);
  float echo = pow(max(0., dot(dir, normalize(vec2(.55, .83)))), 3.);
  float near = look.w * pow(max(0., dot(dir, normalize(vec2(range.z, -.35)))), 2.);
  float line = smoothstep(.72, .95, rim);
  col *= 1. - .34 * smoothstep(.15, .8, rim) * (1. - line);
  // Light pooled in the lower part, as in a lens.
  col += .1 * smoothstep(.35, 1., uv.y) * f.b;
  col += pow(rim, 1.5) * (.3 * key + .2 * echo) + line * (.6 * key + .34 * echo + .1 + .55 * near) + look.w * .06;
  float gloss = smoothstep(.6, .0, length((uv - vec2(.34, .2)) / vec2(.62, .3))) * f.b;
  col += gloss * .16;
  alpha = clamp(alpha + line * .3, 0., 1.);
  // It comes and goes as glass does: through a bright edge that eats inwards.
  float t = look.z;
  float n = noise(uv * 5.5) * .7 + noise(uv * 13.) * .3;
  float k = t * 1.35 - .17;
  float gone = smoothstep(k - .14, k, n);
  float burn = smoothstep(.3, 0., abs(n - k + .03)) * step(t, .995);
  col += burn * .55 * (1. - gone);
  color = vec4(clamp(col, 0., 1.), 1.) * alpha * f.a * (1. - gone * step(t, .995));
}`;
