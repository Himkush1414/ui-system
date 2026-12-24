// One graphics context for all our glass. A picture is drawn into it and copied
// to where it is needed; nothing runs by itself. It is given back when nobody
// has drawn for a while, and there is none on a PC that would have to draw it
// with its processor: everybody has a plain way out (null).
import { DEMO } from "../ipc";
import type { Field } from "./field";

const VERTEX = `#version 300 es
out vec2 at;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  at = vec2(p.x * .5 + .5, .5 - p.y * .5);
  gl_Position = vec4(p, 0., 1.);
}`;
let keepMs = 8000;
/** For a page whose glass is touched all the time: starting anew would be seen. */
export const keepReady = (ms: number) => void (keepMs = ms);

type Uniform = number | number[];
type Program = { p: WebGLProgram; at: Map<string, WebGLUniformLocation | null> };
type Texture = { t: WebGLTexture; w: number; h: number; used: number };
type Engine = { gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; programs: Map<string, Program>; textures: Map<string, Texture> };

let engine: Engine | null | undefined;
let resting = 0;
let turn = 0;

function start(): Engine | null {
  if (DEMO && `${location.search}${parent.location.search}`.includes("nogl=1")) return null;
  const canvas = document.createElement("canvas");
  // The demo's pictures are drawn on PCs without a graphics card.
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: !DEMO });
  if (!gl) return null;
  gl.bindVertexArray(gl.createVertexArray());
  // Windows took the graphics card away (a driver update, a sleep): start anew next time.
  canvas.addEventListener("webglcontextlost", (e) => (e.preventDefault(), engine?.canvas === canvas && (engine = undefined)));
  return { gl, canvas, programs: new Map(), textures: new Map() };
}

function rest() {
  if (engine) engine.gl.getExtension("WEBGL_lose_context")?.loseContext();
  engine = undefined;
}

function program(e: Engine, name: string, source: string): Program | null {
  const known = e.programs.get(name);
  if (known) return known;
  const { gl } = e;
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      console.error(`glass "${name}": ${gl.getShaderInfoLog(s)}`);
      return null;
    }
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const made = { p, at: new Map() };
  e.programs.set(name, made);
  return made;
}

export type Picture = { /** The same key is the same picture: it is sent once. */ key: string; make: () => TexImageSource | Field | null; /** Blurred steps of it are needed. */ steps?: boolean; /** Another picture under the same key, as large as before: sent every time. */ live?: boolean };
function texture(e: Engine, unit: number, pic: Picture): Texture | null {
  const { gl } = e;
  gl.activeTexture(gl.TEXTURE0 + unit);
  const known = e.textures.get(pic.key);
  if (known) {
    known.used = ++turn;
    gl.bindTexture(gl.TEXTURE_2D, known.t);
    const now = pic.live ? (pic.make() as HTMLCanvasElement | null) : null;
    if (now) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, now);
      if (pic.steps) gl.generateMipmap(gl.TEXTURE_2D);
    }
    return known;
  }
  const from = pic.make();
  if (!from) return null;
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  let [w, h] = [1, 1];
  if ("data" in from && !(from instanceof ImageData)) {
    [w, h] = [from.w, from.h];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(from.data.buffer));
  } else {
    const src = from as HTMLCanvasElement;
    [w, h] = [src.width, src.height];
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pic.steps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (pic.steps) gl.generateMipmap(gl.TEXTURE_2D);
  // The oldest goes when there are many.
  if (e.textures.size >= 96) {
    const [old, gone] = [...e.textures].reduce((a, b) => (b[1].used < a[1].used ? b : a));
    gl.deleteTexture(gone.t);
    e.textures.delete(old);
  }
  const made = { t, w, h, used: ++turn };
  e.textures.set(pic.key, made);
  return made;
}

/** Whether glass can be drawn here at all. */
export const canGlass = () => (engine === undefined && (engine = start()), !!engine);

export type Job = { name: string; shader: string; /** Pixels of the screen. */ w: number; h: number; uniforms: Record<string, Uniform>; pictures?: Record<string, Picture>; /** Over what is there already. */ over?: boolean; /** Where in `w` x `h` (x, y, w, h); without: all of it. */ part?: [number, number, number, number] };
/** For the tests: how often something was drawn. */
export const drawn = { times: 0 };
/** Draws and copies onto `to`. False: it could not; the caller has its plain way. */
export function draw(to: CanvasRenderingContext2D, w: number, h: number, jobs: Omit<Job, "w" | "h">[]): boolean {
  if (!canGlass() || !engine) return false;
  const e = engine;
  drawn.times++;
  if (DEMO) (window as unknown as { uisDrawn: number }).uisDrawn = drawn.times;
  const { gl, canvas } = e;
  window.clearTimeout(resting);
  resting = window.setTimeout(rest, keepMs);
  [w, h] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  // It only grows: a new size is a new picture memory.
  if (canvas.width < w || canvas.height < h) [canvas.width, canvas.height] = [Math.max(canvas.width, w), Math.max(canvas.height, h)];
  gl.disable(gl.SCISSOR_TEST);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const j of jobs) {
    const p = program(e, j.name, j.shader);
    if (!p) return false;
    gl.useProgram(p.p);
    const [x, y, pw, ph] = j.part ?? [0, 0, w, h];
    gl.viewport(Math.round(x), canvas.height - Math.round(y) - Math.round(ph), Math.round(pw), Math.round(ph));
    const at = (name: string) => {
      if (!p.at.has(name)) p.at.set(name, gl.getUniformLocation(p.p, name));
      return p.at.get(name) ?? null;
    };
    let unit = 0;
    for (const [name, pic] of Object.entries(j.pictures ?? {})) {
      const t = texture(e, unit, pic);
      if (!t) return false;
      gl.uniform1i(at(name), unit++);
      gl.uniform2f(at(`${name}Size`), t.w, t.h);
    }
    gl.uniform2f(at("size"), Math.round(pw), Math.round(ph));
    for (const [name, v] of Object.entries(j.uniforms)) {
      const l = at(name);
      if (typeof v === "number") gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2fv(l, v);
      else if (v.length === 3) gl.uniform3fv(l, v);
      else gl.uniform4fv(l, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  to.setTransform(1, 0, 0, 1, 0, 0);
  to.clearRect(0, 0, w, h);
  to.drawImage(canvas, 0, 0, w, h, 0, 0, w, h);
  return !gl.isContextLost();
}
