import { isPcHost } from "../phone";

/** The ship in hologram, in real 3D. One WebGL canvas for all of them; each card copies its picture, drawn again only when something changes. */
export type Ship3D = {
  points: number;
  count: number;
  wide: boolean;
  box: [number, number, number];
  pos: Int16Array;
  nor: Int8Array;
  idx: Uint16Array | Uint32Array;
};
export type Look = {
  yaw: number;
  pitch: number;
  zoom?: number;
  lift?: number;
  /** Its lines. */ tint: string;
  /** Its body, the same colour when left out. */ skin?: string;
  body?: number;
  /** Front, right, back, left: "#rrggbb:0.92", its colour and how strong it is. */ sides?: (string | null)[] | null;
  /** How much of it is built, from the bottom: 0 to 1. */ show?: number;
};
/** The file of a light model: see shape.ts. */
export function unpack(b: ArrayBuffer): Ship3D {
  const v = new DataView(b),
    points = v.getUint32(0, true),
    count = v.getUint32(4, true),
    wide = v.getUint32(8, true) === 4;
  let at = 32;
  const pos = new Int16Array(b, at, points * 4);
  at += points * 8;
  const nor = new Int8Array(b, at, points * 4);
  at += points * 4;
  return {
    points,
    count,
    wide,
    box: [v.getFloat32(16, true), v.getFloat32(20, true), v.getFloat32(24, true)],
    pos,
    nor,
    idx: wide ? new Uint32Array(b.slice(at, at + count * 4)) : new Uint16Array(b.slice(at, at + count * 2))
  };
}
const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 M; uniform mat3 R; out vec3 N; void main(){ N = R * n; gl_Position = M * vec4(p, 1.); }`;
// First the shape: which way it faces, and how far.
const FS = `#version 300 es
precision highp float; in vec3 N; out vec4 o; void main(){ vec3 n = normalize(N); if (n.z < 0.) n = -n; o = vec4(n.xy * .5 + .5, gl_FragCoord.z, 1.); }`;
const QS = `#version 300 es
void main(){ vec2 v = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(v, 0., 1.); }`;
// Then the light: a dark body that hides what is behind, softly lit, its edges fine and bright.
const LS = `#version 300 es
precision highp float; uniform sampler2D S; uniform vec3 tint, skin; uniform float body, px, depth, show; out vec4 o;
vec4 at(ivec2 q){ return texelFetch(S, clamp(q, ivec2(0), textureSize(S, 0) - 1), 0); }
vec3 nor(vec4 c){ vec2 a = c.xy * 2. - 1.; return vec3(a, sqrt(max(0., 1. - dot(a, a)))); }
void main(){ ivec2 q = ivec2(gl_FragCoord.xy); if (gl_FragCoord.y > show) { o = vec4(0.); return; } float edge = show > 1e5 ? 0. : 1. - smoothstep(0., 18. * px, show - gl_FragCoord.y);
  vec4 c = at(q); vec3 n = nor(c); float crease = 0., step_ = 0., rim_ = 0.; ivec2 D[8] = ivec2[8](ivec2(1,0), ivec2(-1,0), ivec2(0,1), ivec2(0,-1), ivec2(1,1), ivec2(-1,-1), ivec2(1,-1), ivec2(-1,1)); int w = int(px);
  for (int i = 0; i < 8; i++) { vec4 s = at(q + D[i] * w); if (s.a != c.a) { rim_ += .25; continue; } if (c.a == 0.) continue; crease += smoothstep(.06, .55, 1. - dot(n, nor(s))) * .3; step_ += smoothstep(.5, 2., (s.z - c.z) * depth) * .3; }
  rim_ = min(1., rim_); if (c.a == 0.) { o = vec4(tint, 1.) * rim_ * .55; return; } crease = min(1., crease); step_ = min(1., step_);
  float light = max(0., dot(n, normalize(vec3(-.4, .7, .5)))), rim = pow(1. - n.z, 2.5), near = 1. - smoothstep(.2, .8, c.z);
  vec3 k = skin * (body * (.03 + .30 * light * light * light + .12 * light + .05 * near) + rim * .34); k += tint * (crease * (.24 + .30 * light) + step_ * .60); k = mix(k, mix(tint, vec3(1.), .25), rim_ * .95); k *= .94 + .06 * step(1.5, mod(floor(gl_FragCoord.y / px), 3.)); k += tint * edge * .8;
  o = vec4(k, mix(.35, .98, body)); }`;
// The shield: one curved wall for each side, filled from the bottom as far as it is strong.
const WS = `#version 300 es
uniform mat4 M; uniform float side; out vec2 uv; void main(){ int c = gl_VertexID / 6; ivec2 cell = ivec2(c % 24, c / 24), k = ivec2[6](ivec2(0,0), ivec2(1,0), ivec2(0,1), ivec2(0,1), ivec2(1,0), ivec2(1,1))[gl_VertexID % 6]; uv = vec2(cell + k) / vec2(24., 10.);
  float a = side * 1.5707963 + (uv.x - .5) * 1.40, b = -.42 + uv.y * .98; gl_Position = M * vec4(vec3(sin(a) * cos(b), sin(b) * .92, cos(a) * cos(b)) * 1.24, 1.); }`;
const GS = `#version 300 es
precision highp float; in vec2 uv; uniform vec4 col; uniform float full; out vec4 o; void main(){ vec2 e = min(uv, 1. - uv), f = fwidth(uv); float rim = 1. - smoothstep(.6, 1.8, min(e.x / f.x, e.y / f.y)); vec2 h = uv * vec2(28., 14.), g = abs(fract(h) - .5) / fwidth(h); float dots = 1. - smoothstep(.7, 1.5, length(g)), on = step(uv.y, full), top = 1. - smoothstep(.8, 2.2, abs(uv.y - full) / f.y);
  float a = rim * .42 + dots * .10 + on * (.07 + .17 * uv.y / max(full, .05) + dots * .34 + rim * .4) + top * .9; a *= col.a; o = vec4(col.rgb * a, a); }`;
let gl: WebGL2RenderingContext | null = null,
  board: HTMLCanvasElement,
  shape: WebGLProgram,
  light: WebGLProgram,
  wall: WebGLProgram,
  frame: WebGLFramebuffer,
  tex: WebGLTexture,
  far: WebGLRenderbuffer,
  none: WebGLVertexArrayObject,
  size = [0, 0];
/** This device cannot draw in 3D. */
let broken = false;
let kept = new WeakMap<Ship3D, WebGLVertexArrayObject>();
const places = new Map<string, WebGLUniformLocation | null>();
const at = (p: WebGLProgram, name: string) => {
  const key = (p === shape ? "s" : p === light ? "l" : "w") + name;
  if (!places.has(key)) places.set(key, gl!.getUniformLocation(p, name));
  return places.get(key)!;
};
function program(v: string, f: string) {
  const g = gl!,
    p = g.createProgram()!;
  for (const [t, s] of [
    [g.VERTEX_SHADER, v],
    [g.FRAGMENT_SHADER, f]
  ] as const) {
    const x = g.createShader(t)!;
    g.shaderSource(x, s);
    g.compileShader(x);
    g.attachShader(p, x);
  }
  g.linkProgram(p);
  return p;
}
/** Asked only when they are used: a question about a program waits until it is made, and stops the page meanwhile. */
let sure = false;
function check() {
  if (sure) return;
  for (const p of [shape, light, wall])
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS) && !gl!.isContextLost())
      throw new Error(gl!.getAttachedShaders(p)?.map((x) => gl!.getShaderInfoLog(x)).join("") || (gl!.getProgramInfoLog(p) ?? ""));
  sure = true;
}
/** Has the device make its programs in the background: the first ship shown, minutes later or not, does not stop the page. */
export function warm(): void {
  if (gl || !start()) return;
  const g = gl!,
    side = g.getExtension("KHR_parallel_shader_compile");
  // Sent now: what is asked of WebGL waits, else, for the first picture.
  g.flush();
  if (!side) return;
  // Asking whether they are ready does not wait, and lets some devices go on with them.
  let looks = 0;
  const look = () => {
    if (g.isContextLost() || ++looks > 60) return;
    if (![shape, light, wall].every((p) => g.getProgramParameter(p, side.COMPLETION_STATUS_KHR))) window.setTimeout(look, 100);
  };
  look();
}
function start() {
  if (gl) return true;
  board = document.createElement("canvas");
  gl = board.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  broken = !gl;
  if (!gl) return false;
  board.addEventListener(
    "webglcontextlost",
    () => {
      gl = null;
      sure = false;
      kept = new WeakMap();
      places.clear();
      size = [0, 0];
    },
    { once: true }
  );
  gl.getExtension("EXT_color_buffer_float");
  gl.getExtension("EXT_color_buffer_half_float");
  shape = program(VS, FS);
  light = program(QS, LS);
  wall = program(WS, GS);
  frame = gl.createFramebuffer()!;
  tex = gl.createTexture()!;
  far = gl.createRenderbuffer()!;
  none = gl.createVertexArray()!;
  return true;
}
function room(w: number, h: number) {
  const g = gl!;
  if (size[0] >= w && size[1] >= h) return;
  size = [Math.max(size[0], w), Math.max(size[1], h)];
  board.width = size[0];
  board.height = size[1];
  g.bindTexture(g.TEXTURE_2D, tex);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, size[0], size[1], 0, g.RGBA, g.HALF_FLOAT, null);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
  g.bindRenderbuffer(g.RENDERBUFFER, far);
  g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, size[0], size[1]);
  g.bindFramebuffer(g.FRAMEBUFFER, frame);
  g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
  g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, far);
}
function load(s: Ship3D) {
  const g = gl!,
    a = g.createVertexArray()!;
  g.bindVertexArray(a);
  for (const [i, d, t] of [
    [0, s.pos, g.SHORT],
    [1, s.nor, g.BYTE]
  ] as const) {
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, d, g.STATIC_DRAW);
    g.enableVertexAttribArray(i);
    g.vertexAttribPointer(i, 3, t, true, i ? 4 : 8, 0);
  }
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ELEMENT_ARRAY_BUFFER, s.idx, g.STATIC_DRAW);
  g.bindVertexArray(null);
  kept.set(s, a);
  return a;
}
/** The ship of a card, its shields apart: in a fight they change many times a second, the ship does not. */
const stills = new WeakMap<HTMLCanvasElement, { ship: Ship3D; look: string; picture: HTMLCanvasElement }>();
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
/** Draws the ship, `yaw` and `pitch` in degrees: 0, 0 is seen from right behind it. `moves`: a lighter picture, for a moment. */
export function draw(to: HTMLCanvasElement, ship: Ship3D, look: Look, moves = false): boolean {
  if (!start()) return false;
  check();
  const g = gl!,
    w = to.width,
    h = to.height;
  if (!w || !h) return false;
  // Drawn larger than shown, for fine lines. On a sharp screen, a moving ship does without.
  const fine = Math.max(w, h) > 900 ? 1.5 : 2,
    ss = moves ? Math.min(fine, Math.max(1, 2 / (devicePixelRatio || 1))) : fine,
    W = Math.round(w * ss),
    H = Math.round(h * ss),
    // The shields alone, those behind the ship beside those in front: one picture for both. A sharp screen needs no larger one.
    alone = !!look.sides && !moves,
    sharp = (devicePixelRatio || 1) >= 2 ? 1 : ss,
    U = Math.round(w * sharp),
    V = Math.round(h * sharp);
  room(alone ? Math.max(W, U * 2) : W, H);
  const mesh = kept.get(ship) ?? load(ship);
  const y = (look.yaw * Math.PI) / 180,
    x = (look.pitch * Math.PI) / 180,
    [cy, sy, cx, sx] = [Math.cos(y), Math.sin(y), Math.cos(x), Math.sin(x)]; // the nose is at +z: turned away from us first
  const R = [
    [-cy, 0, sy],
    [sx * sy, cx, sx * cy],
    [-cx * sy, sx, -cx * cy]
  ]; // the nose is at +z: turned away from us, then to the right, then seen from above
  const zoom = look.zoom ?? 1,
    eye = 5.2,
    f = eye * zoom,
    near = eye - 1.9,
    faraway = eye + 1.9,
    ax = w > h ? h / w : 1,
    ay = w > h ? 1 : w / h,
    A = (faraway + near) / (near - faraway),
    B = (2 * faraway * near) / (near - faraway),
    L = look.lift ?? 0;
  const M = new Float32Array(16);
  for (let c = 0; c < 3; c++) {
    M[c * 4] = R[0][c] * f * ax;
    M[c * 4 + 1] = R[1][c] * f * ay;
    M[c * 4 + 2] = R[2][c] * A;
    M[c * 4 + 3] = -R[2][c];
  }
  M[13] = L * eye;
  M[14] = -eye * A + B;
  M[15] = eye;
  const N = new Float32Array(9);
  for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) N[c * 3 + k] = R[k][c];
  g.viewport(0, 0, W, H);
  g.clearColor(0, 0, 0, 0);
  const shaped = () => {
    g.bindFramebuffer(g.FRAMEBUFFER, frame);
    g.disable(g.BLEND);
    g.enable(g.DEPTH_TEST);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.useProgram(shape);
    g.uniformMatrix4fv(at(shape, "M"), false, M);
    g.uniformMatrix3fv(at(shape, "R"), false, N);
    g.bindVertexArray(mesh);
    g.drawElements(g.TRIANGLES, ship.count, ship.wide ? g.UNSIGNED_INT : g.UNSIGNED_SHORT, 0);
  };
  /** An empty picture, to draw on. */
  const clean = () => {
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.disable(g.DEPTH_TEST);
    g.clear(g.COLOR_BUFFER_BIT);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    g.bindVertexArray(none);
  };
  const walls = (behind: boolean) => {
    if (!look.sides) return;
    g.useProgram(wall);
    g.uniformMatrix4fv(at(wall, "M"), false, M);
    look.sides.forEach((c, i) => {
      if (!c) return;
      const a = [0, -90, 180, 90][i],
        away = Math.cos(((a - look.yaw) * Math.PI) / 180) > 0.01;
      if (away !== behind) return;
      g.uniform1f(at(wall, "side"), a / 90);
      g.uniform4f(at(wall, "col"), ...(rgb(c.slice(0, 7)) as [number, number, number]), behind ? 0.8 : 0.62);
      g.uniform1f(at(wall, "full"), Number(c.slice(8)));
      g.drawArrays(g.TRIANGLES, 0, 24 * 10 * 6);
    });
  };
  const lit = () => {
    g.useProgram(light);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.uniform1i(at(light, "S"), 0);
    g.uniform3fv(at(light, "tint"), rgb(look.tint));
    g.uniform3fv(at(light, "skin"), rgb(look.skin ?? look.tint));
    g.uniform1f(at(light, "body"), look.body ?? 1);
    g.uniform1f(at(light, "px"), Math.max(1, Math.round(ss * (devicePixelRatio || 1) * 0.5)));
    g.uniform1f(at(light, "depth"), 60);
    g.uniform1f(at(light, "show"), (look.show ?? 1) >= 1 ? 1e6 : (look.show ?? 1) * H);
    g.drawArrays(g.TRIANGLES, 0, 3);
  };
  const copy = (on: HTMLCanvasElement, x = 0, across = W, up = H) => {
    const c = on.getContext("2d")!;
    c.imageSmoothingQuality = moves || across === w ? "low" : "high";
    c.drawImage(board, x, size[1] - up, across, up, 0, 0, w, h);
  };
  const c = to.getContext("2d")!;
  if (!alone) {
    shaped();
    clean();
    walls(true);
    lit();
    walls(false);
    c.clearRect(0, 0, w, h);
    copy(to);
    return true;
  }
  const same = JSON.stringify([w, h, { ...look, sides: null }]);
  let still = stills.get(to);
  if (still?.ship !== ship || still.look !== same) {
    const picture = still?.picture ?? document.createElement("canvas");
    // Also empties it.
    picture.width = w;
    picture.height = h;
    shaped();
    clean();
    lit();
    copy(picture);
    still = { ship, look: same, picture };
    // Lost meanwhile, it drew nothing: not to be kept.
    if (g.isContextLost()) stills.delete(to);
    else stills.set(to, still);
  }
  clean();
  g.viewport(0, 0, U, V);
  walls(true);
  g.viewport(U, 0, U, V);
  walls(false);
  c.clearRect(0, 0, w, h);
  copy(to, 0, U, V);
  c.drawImage(still.picture, 0, 0);
  copy(to, U, U, V);
  return true;
}
/** The last ships shown, the last one last: each weighs a few megabytes. */
const files = new Map<string, Promise<Ship3D | null>>();
const KEPT = 4;
/** The PC makes the models: a phone waits for it. */
export const makesShapes = (): boolean => isPcHost(location.hostname);
/** One without a model is asked again after this: the PC may have been offline, or is making it for this phone. */
export const againIn = (): number => (makesShapes() ? 60_000 : 8_000);

/** Its model made light, in a thread of its own. */
function lightened(model: ArrayBuffer): Promise<ArrayBuffer | null> {
  return new Promise((done) => {
    const worker = new Worker(new URL("./shapeWorker.ts", import.meta.url), { type: "module" });
    const end = (shape: ArrayBuffer | null) => {
      worker.terminate();
      done(shape);
    };
    worker.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => end(data);
    worker.onerror = () => end(null);
    worker.postMessage(model, [model]);
  });
}

/** Kept on the PC once made. The first time, the PC's page makes it; a phone waits for that. */
async function shapeOfShip(ship: string): Promise<Ship3D | null> {
  const kept = await fetch(`/api/ship-shape/${ship}`);
  if (kept.ok) return unpack(await kept.arrayBuffer());
  if (!makesShapes()) return null;
  const model = await fetch(`/api/ship-model/${ship}`);
  const shape = model.ok ? await lightened(await model.arrayBuffer()) : null;
  if (!shape) return null;
  void fetch(`/api/ship-shape/${ship}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: shape }).catch(() => {});
  return unpack(shape);
}

/** The light model of a ship, flying or on its legs. Null when there is none: the flat picture is shown instead. */
export function shipShape(name: string, down: boolean): Promise<Ship3D | null> {
  const key = `${encodeURIComponent(name)}${down ? "?gear=down" : ""}`;
  const found = files.get(key) ?? shapeOfShip(key).catch(() => null);
  const known = files.delete(key);
  files.set(key, found);
  if (!known) void found.then((ship) => ship ?? window.setTimeout(() => files.get(key) === found && files.delete(key), againIn()));
  if (files.size > KEPT) files.delete(files.keys().next().value!);
  return found;
}

/** For a ship drawn flat meanwhile: looks for its model again, and says when it is there. Gives what stops it. */
export function whenShaped(name: string, down: boolean, then: () => void): () => void {
  let on = true;
  let timer = 0;
  let looks = 0;
  const look = async () => {
    const ship = (await shipShape(name, down)) ?? (down ? await shipShape(name, false) : null);
    if (!on) return;
    if (ship) then();
    else wait();
  };
  // The PC needs a few seconds. Later: it was offline, or this ship has no model.
  const wait = () => {
    looks += 1;
    timer = window.setTimeout(() => void look(), looks <= 6 ? againIn() + 500 : 60_500);
  };
  if (!broken) wait();
  return () => {
    on = false;
    clearTimeout(timer);
  };
}
