// Clear glass over a picture of our own: at its rounded rim it bends what is
// behind it, a little differently for red and for blue, and catches the light.
// Our own shader. What is behind the window is never looked at.
export const LENS = `#version 300 es
precision highp float;
uniform sampler2D field, back;
uniform vec2 size;
uniform float bend, split, fog, shine, whole;
uniform vec4 veil;
in vec2 at;
out vec4 color;
vec3 behind(vec2 p) { return textureLod(back, clamp(p, .002, .998), fog).rgb; }
void main() {
  vec4 f = texture(field, at);
  vec2 lean = (f.rg - .502) * 2.;
  float slope = min(1., length(lean));
  float rim = 1. - f.b;
  // The rim gathers what lies further in, as a thick edge does; each colour by
  // its own measure.
  vec2 reach = -lean * slope * bend / size;
  vec3 seen = vec3(0.), weight = vec3(0.);
  for (int i = 0; i < 7; i++) {
    float t = float(i) / 6.;
    vec3 w = vec3(max(0., 1. - t * 1.8), max(0., 1. - abs(t - .5) * 2.6), max(0., t * 1.8 - .8));
    seen += w * behind(at + reach * (1. + split * (t - .5)));
    weight += w;
  }
  seen /= weight;
  // Behind the text it is calmer, so that it reads.
  seen = mix(seen, veil.rgb, veil.a * smoothstep(.15, 1., f.b));
  // Light from the upper left, and a weaker one from below on the other side.
  vec2 dir = slope > .001 ? lean / slope : vec2(0.);
  float edge = pow(rim, 1.6) * smoothstep(.05, .5, slope);
  float key = pow(max(0., dot(dir, normalize(vec2(-.5, -.86)))), 3.);
  float fill = pow(max(0., dot(dir, normalize(vec2(.55, .83)))), 4.);
  float line = smoothstep(.8, .97, rim);
  vec3 light = vec3(1.) * shine * (edge * (.36 * key + .2 * fill) + line * (.54 * key + .34 * fill + .09));
  // And a breath of shadow just inside the rim: that is what makes it thick.
  seen *= 1. - .34 * shine * smoothstep(.1, .7, rim) * (1. - line);
  color = vec4(min(vec3(1.), seen + light * (1. - seen * .6)), 1.) * max(whole, f.a);
}`;
