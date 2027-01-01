// A page of its own for the big machines: a tape, a stand-in for the yard, a slider. public/big.html
//   ?tape=/big.ndjson  &t=3.2  &eye=x,y,z  &at=x,y,z  &wide=30 (degrees across)  &play  &bare
// window.big for whoever measures: set(t), eye(…), draw(), card(n), run(from, to), twice(t), agree(side, …)
import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, CapsuleGeometry, Color, ConeGeometry, DataTexture, DirectionalLight, Fog, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, RedFormat, RepeatWrapping, Scene, SphereGeometry, Vector3, WebGLRenderer
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildModel } from '../look.js';
import { Tape } from '../box/tape.js';
import { agree } from './agree.js';
import { Big } from './index.js';

const query = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), three = (text) => text.split(',').map(Number);
if (query.has('bare')) document.body.classList.add('bare');
const host = $('host'), renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 0.62; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; host.append(renderer.domElement);
const scene = new Scene(), camera = new PerspectiveCamera(30, 16 / 9, 0.1, 120); camera.up.set(0, 0, 1);

// --- a hall that is only there so that metal has something to mirror and a machine something to stand on
const flat = (c, k = 1) => new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k) });
function sky() {
  const room = new Scene(), add = (w, d, h, x, y, z, m) => { const b = new Mesh(new BoxGeometry(w, d, h), m); b.position.set(x, y, z); room.add(b); };
  const walls = new Mesh(new BoxGeometry(46, 46, 13), new MeshBasicMaterial({ color: '#59574f', side: BackSide })); walls.position.z = 6.4; room.add(walls);
  add(46, 46, 0.1, 0, 0, -0.1, flat('#77736a', 0.75));
  for (const x of [-15, -5, 5, 15]) add(2.6, 34, 0.1, x, 0, 12.4, flat('#eaf2ff', 5.2)); for (const x of [-10, 0, 10]) add(0.5, 40, 0.8, x, 0, 11.4, flat('#1c1d20'));
  add(0.1, 26, 3.4, 22.6, 0, 6.5, flat('#dfeaff', 2.4)); add(22, 0.1, 3.4, 4, -22.6, 6.5, flat('#dfeaff', 1.7));
  for (const y of [-12, 0, 12]) add(0.6, 0.6, 12, -20, y, 6, flat('#23262c')); for (const [x, y, c] of [[-22, 6, '#2c3aa0'], [-22, -9, '#a8541c'], [6, 22, '#4a4f55'], [-9, 22, '#7d2f22']]) add(x < -20 ? 0.4 : 5, x < -20 ? 5 : 0.4, 3, x, y, 1.5, flat(c, 0.8));
  add(24, 0.5, 1.2, 0, 12.3, 0.6, flat('#8c877c', 0.9)); add(24, 0.5, 1.2, 0, -12.3, 0.6, flat('#8c877c', 0.7)); add(0.5, 24, 1.2, 12.3, 0, 0.6, flat('#8c877c', 0.7)); add(0.5, 24, 1.2, -12.3, 0, 0.6, flat('#8c877c', 0.9));
  const gen = new PMREMGenerator(renderer), env = gen.fromScene(room, 0.008, 0.1, 80, { size: 512, position: new Vector3(0, 0, 1.4) }); gen.dispose(); return env.texture;
}
function noise(side = 512) {
  const data = new Uint8Array(side * side), h = (x, y, n) => { let k = Math.imul((x % n) + 1, 374761393) ^ Math.imul((y % n) + n, 668265263); k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { let v = 0, a = 0.5; for (const n of [8, 16, 32, 64, 128, 256]) { const u = (x / side) * n, w = (y / side) * n, i = Math.floor(u), j = Math.floor(w), f = u - i, g = w - j, p = f * f * (3 - 2 * f), q = g * g * (3 - 2 * g); v += a * ((h(i, j, n) * (1 - p) + h(i + 1, j, n) * p) * (1 - q) + (h(i, j + 1, n) * (1 - p) + h(i + 1, j + 1, n) * p) * q); a *= 0.58; } data[y * side + x] = Math.min(255, v * 210); }
  const t = new DataTexture(data, side, side, RedFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function stone(tone, line) {
  const m = new MeshStandardMaterial({ roughness: 0.86 }), t = (stone.noise ??= noise());
  m.onBeforeCompile = (s) => {
    s.uniforms.tStone = { value: t }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; uniform sampler2D tStone;').replace('#include <color_fragment>', `
vec2 at = ${line ? 'vWorld.xy' : 'vec2(vWorld.x + vWorld.y, vWorld.z)'}; float a = texture2D(tStone, at * 0.11).r, b = texture2D(tStone, at * 0.47 + 0.3).r, c = texture2D(tStone, at * 2.3).r, d = texture2D(tStone, at * 0.031 + 0.7).r;
vec3 tone = ${tone} * (0.62 + 0.36 * a + 0.24 * b + 0.18 * c + 0.2 * d); float px = length(fwidth(at));
${line ? `vec2 f = abs(fract(at / 6.0 + 0.5) - 0.5) * 6.0; float seam = min(3.0 - f.x, 3.0 - f.y); seam = min(3.0 - abs(f.x), 3.0 - abs(f.y)); tone *= 1.0 - 0.75 * (1.0 - smoothstep(0.006, 0.006 + px, abs(seam))) * clamp(0.014 / px, 0.15, 1.0);
float ring = min(abs(length(at) - 3.6), min(abs(max(abs(at.x), abs(at.y)) - 11.2), min(abs(at.x), 9.0))); tone = mix(tone, vec3(0.05, 0.06, 0.30), (1.0 - smoothstep(0.05, 0.05 + px, ring)) * smoothstep(0.78, 0.52, b + 0.35 * c) * 0.8);
float skid = smoothstep(0.66, 0.9, texture2D(tStone, vec2(at.x * 0.6 + at.y * 0.12, at.y * 0.035)).r); tone *= 1.0 - 0.35 * skid;` : ''}
diffuseColor.rgb = tone;`).replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(${line ? '0.62' : '0.8'} + 0.4 * (b - 0.4) + 0.2 * c, 0.3, 1.0);`).replace('#include <normal_fragment_maps>', 'normal = normalize(normal + 0.05 * (viewMatrix * vec4(dFdx(c), dFdy(c), 0.0, 0.0)).xyz * clamp(0.01 / px, 0.0, 1.0));');
  }; m.customProgramCacheKey = () => 'lab-stone' + line; return m;
}
function yard() {
  const g = new Group(), add = (geo, m, x, y, z, cast = true) => { const b = new Mesh(geo, m); b.position.set(x, y, z); b.castShadow = cast; b.receiveShadow = true; g.add(b); return b; };
  add(new PlaneGeometry(60, 60), stone('vec3(0.40, 0.385, 0.355)', true), 0, 0, 0, false);
  const kerb = stone('vec3(0.46, 0.445, 0.41)', false), blocks = [], one = new BoxGeometry(2.94, 0.55, 1.2); for (let side = 0; side < 4; side++) for (let k = 0; k < 8; k++) { if (side === 2 && (k === 2 || k === 3)) continue; const b = one.clone(); b.translate(-10.5 + 3 * k, -12.28, 0.6); b.rotateZ((side * Math.PI) / 2); blocks.push(b); }
  add(mergeGeometries(blocks), kerb, 0, 0, 0);
  const posts = []; for (let side = 0; side < 4; side++) for (let k = 0; k <= 8; k++) { const b = new BoxGeometry(0.14, 0.14, 5.8); b.translate(-12 + 3 * k, -12.35, 4.1); b.rotateZ((side * Math.PI) / 2); posts.push(b); } add(mergeGeometries(posts), new MeshStandardMaterial({ color: '#2a2d33', roughness: 0.55, metalness: 0.5 }), 0, 0, 0);
  const far = new MeshStandardMaterial({ color: '#8b877c', roughness: 0.95 }); add(new BoxGeometry(60, 0.3, 12), far, 0, 27, 6, false); add(new BoxGeometry(60, 0.3, 12), far, 0, -27, 6, false); add(new BoxGeometry(0.3, 60, 12), far, 27, 0, 6, false); add(new BoxGeometry(0.3, 60, 12), far, -27, 0, 6, false);
  // things whose size one knows: somebody in a warm vest, a door, a container, cones
  const person = (x, y, c) => { add(new CapsuleGeometry(0.21, 0.62, 6, 16).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: c, roughness: 0.8 }), x, y, 1.15); add(new CapsuleGeometry(0.15, 0.62, 6, 12).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#2b3040', roughness: 0.9 }), x, y, 0.45); add(new SphereGeometry(0.12, 20, 16), new MeshStandardMaterial({ color: '#b98a6a', roughness: 0.7 }), x, y, 1.68); };
  person(14.2, 4.2, '#d3661f'); person(-3.2, 14.6, '#3f7f58'); person(-14.6, -5, '#d3661f'); person(5.5, -14.5, '#3a5fa8');
  const box = new MeshStandardMaterial({ color: '#a8501f', roughness: 0.6, metalness: 0.2 }); add(new BoxGeometry(6.06, 2.44, 2.59), box, 6, 20, 1.3); add(new BoxGeometry(2.44, 6.06, 2.59), new MeshStandardMaterial({ color: '#33489a', roughness: 0.6, metalness: 0.2 }), 20, -3, 1.3);
  add(new BoxGeometry(0.08, 1, 2.1), new MeshStandardMaterial({ color: '#d9d5c8', roughness: 0.7 }), 26.8, 8, 1.05); for (const [x, y] of [[13.4, 7.5], [13.3, -6.2], [-4, -13.8], [2, 13.6]]) add(new ConeGeometry(0.16, 0.7, 24, 1, false).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#e2571b', roughness: 0.6 }), x, y, 0.35);
  return g;
}
scene.environment = sky(); scene.environmentIntensity = 0.95; scene.background = new Color('#8f8d86'); scene.fog = new Fog('#9b9a94', 20, 220); scene.add(yard());
const sun = new DirectionalLight('#fff1dc', 2.1); sun.position.set(6, -9, 14); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 }); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.5; scene.add(sun, sun.target);

// --- the tape
const tape = new Tape(), gl = renderer.getContext(), state = { t: +(query.get('t') ?? 0), free: null, playing: query.has('play'), log: [], calls: 0, triangles: 0, ready: false };
let fighters = [], big = null;
function size() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

const out = new Float64Array(7), p = new Vector3();
function build() {
  for (const f of fighters) { f.built.dispose(); f.group.removeFromParent(); } big?.dispose();
  fighters = tape.head.robots.map((model, k) => { const built = buildModel(model, { quality: 'high' }).prepare(), group = new Group(); group.add(built.group); scene.add(group); return { k, built, model, group, at: new Vector3() }; });
  big = new Big({ scene, renderer, tape, fighters, head: tape.head, camera }); state.big = big;
}
function put(t) {
  for (const f of fighters) {
    if (tape.pose(`${f.k}:frame`, t, out)) { big?.bodyAt(f.k, t, out); f.group.position.set(out[0], out[1], out[2]); f.group.quaternion.set(out[3], out[4], out[5], out[6]); f.at.set(out[0], out[1], out[2] + 0.55); }
    f.model.links.forEach((l) => { if (!l.wheel && l.type !== 'spin') return; const s = tape.turn(`${f.k}:${l.id}`, t); if (s) f.built.setSpin(l.id, s[0], s[1]); });
  }
}
const where = (t) => fighters.map((f) => ({ at: tape.pose(`${f.k}:frame`, Math.max(0, t), out) ? p.clone().set(out[0], out[1], out[2] + 0.6) : p.clone(), size: 4, weight: 0.5 }));
function show(t, { shake = true } = {}) {
  state.t = t; put(t); scene.updateMatrixWorld();
  if (state.free) { camera.position.fromArray(state.free.eye); camera.up.set(0, 0, 1); camera.lookAt(...state.free.at); camera.fov = (2 * Math.atan(Math.tan((state.free.wide * Math.PI) / 360) / camera.aspect) * 180) / Math.PI; camera.updateProjectionMatrix(); } else big.eye.place(camera, t, where);
  camera.updateMatrixWorld(); const s = performance.now(); big.frame(t, camera); state.script = performance.now() - s; if (shake) big.look(camera, t, big.pace(t)); camera.updateMatrixWorld();
  renderer.info.reset(); renderer.render(scene, camera); state.calls = renderer.info.render.calls; state.triangles = renderer.info.render.triangles;
  $('at').value = t; $('time').textContent = `${t.toFixed(2)} s`;
}
if (query.has('eye')) state.free = { eye: three(query.get('eye')), at: three(query.get('at') ?? '0,0,0.6'), wide: +(query.get('wide') ?? 34) };

/** Everything once in one picture, also what is out of sight, so that no program is made while something moves. */
function warm() { const off = [], blur = []; scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; off.push(o); } if (o.userData.haze && !o.visible) { o.visible = true; blur.push(o); } }); big.warm(); renderer.render(scene, camera); for (const o of off) o.frustumCulled = true; for (const o of blur) o.visible = false; }
function pixel() { const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; }
Object.assign(state, {
  set: (t, how) => show(t, how), eye: (eye, at, wide = 34) => { state.free = { eye, at, wide }; }, free_: () => { state.free = null; }, draw: () => show(state.t), rebuild: () => { build(); show(state.t); },
  // milliseconds a picture takes on the card: many of them, each waited for
  card(n = 30) { show(state.t); pixel(); const s = performance.now(); for (let k = 0; k < n; k++) renderer.render(scene, camera); pixel(); return (performance.now() - s) / n; },
  /** The same for a computer that others use as well: the quickest and the middle one of many short runs. */
  async cards(times = 24, n = 8) { const all = []; for (let k = 0; k < times; k++) { all.push(state.card(n)); await new Promise((r) => setTimeout(r, 60)); } all.sort((a, b) => a - b); return { least: +all[0].toFixed(2), middle: +all[times >> 1].toFixed(2), most: +all.at(-1).toFixed(2) }; },
  /** Plays the tape from one time to another, picture after picture, and says what the worst one cost in script (ms). Waits for the real pictures in between. */
  async run(from, to, { step = 1 / 60, lead = 90, draw = true } = {}) {
    build(); show(from); warm(); for (let k = 0; k < lead; k++) { show(from); if (!(k % 6)) await new Promise((r) => requestAnimationFrame(r)); }
    const all = [], parts = [], whole = []; for (const f of big.formed) Object.assign(f.told, { form: 0, soft: 0, ready: 0 });
    for (let t = from; t <= to + 1e-9; t += step) { const s = performance.now(); if (draw) show(t); else { put(t); scene.updateMatrixWorld(); big.frame(t, camera); } whole.push([t, performance.now() - s]); all.push(big.told.frame); parts.push([t, big.told.frame]); if (!(all.length % 4)) await new Promise((r) => requestAnimationFrame(r)); }
    all.sort((a, b) => a - b); const told = { form: 0, soft: 0, ready: 0 }; for (const f of big.formed) for (const k of Object.keys(told)) told[k] = Math.max(told[k], f.told[k]);
    return { pictures: all.length, middle: all[all.length >> 1], high: all[Math.floor(all.length * 0.99)], most: all.at(-1), worst: parts.sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x.map((y) => +y.toFixed(2))), pages: whole.sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x.map((y) => +y.toFixed(2))), page: +whole[whole.length >> 1][1].toFixed(2), ...told };
  },
  /** The picture at t after a jump and after playing there: how many of a thousand pixels differ by more than `off` of 255. */
  async twice(t, { from = 0, off = 6, step = 1 / 60 } = {}) {
    const w = renderer.domElement.width, h = renderer.domElement.height, read = () => { const b = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    // the triangles of what is bent come out of a thread, a few pictures later
    const cut = async () => { for (let k = 0; k < 500; k++) { show(t); if (!big.formed.some((f) => f.behind)) return; await new Promise((r) => setTimeout(r, 10)); } };
    build(); await cut(); show(t); const a = read(); show(t); const again = read(); build(); for (let x = from, k = 0; x < t; x += step, k++) { put(x); scene.updateMatrixWorld(); big.frame(x, camera); if (!(k % 8)) await new Promise((r) => requestAnimationFrame(r)); } await cut(); show(t); const b = read();
    const count = (p, q) => { let n = 0; for (let k = 0; k < p.length; k += 4) if (Math.max(Math.abs(p[k] - q[k]), Math.abs(p[k + 1] - q[k + 1]), Math.abs(p[k + 2] - q[k + 2])) > off) n++; return (1000 * n) / (w * h); };
    return { t, jumped: count(a, b), same: count(a, again) };
  },
  agree: (side = 0, o) => agree(renderer, big.formed[side], o),
  three: { scene, camera, renderer, fighters: () => fighters },
});
window.big = state;

if (query.has('sample')) for (const l of (await import('./sample.js')).sample(+query.get('sample') || 1)) tape.line(l); else tape.read(query.get('tape') ?? '/data/big.ndjson');
await tape.opened; while (!tape.ended) await new Promise((r) => setTimeout(r, 20));
$('at').max = tape.until; build(); const started = performance.now(); await renderer.compileAsync(scene, camera); state.programs = performance.now() - started; const begun = performance.now(); show(state.t); warm(); pixel(); state.warm = performance.now() - begun; show(state.t); pixel(); state.first = performance.now() - begun; state.ready = true;
$('at').oninput = () => show(+$('at').value); $('go').onclick = () => { state.playing = !state.playing; $('go').textContent = state.playing ? 'Stop' : 'Play'; };
let last = 0; renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!state.playing) return; const t = state.t + dt * big.pace(state.t); show(t >= tape.until ? 0 : t); });
