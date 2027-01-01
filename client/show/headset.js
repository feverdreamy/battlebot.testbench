// What somebody wears who drives a mech: a headset, cut to whatever head is underneath, and a controller for each glove.
//
//   const set = new Headset(body, { colour, glow })     body: the one of a Figure (crew/figure.js). Everything is measured from its finished skin,
//   set.place(figure, up)                               so it goes over glasses, beaks and snouts, round ears and past antennae
//   set.glass                                           what one sees in the glass (uniforms): the eyes behind it, noise after a blow
//   const c = new Controller({ colour, glow })          c.place(hand, press)
//
// Units of the headset are those of a body (about 14 tall, y up, z where it looks, x its left); a controller is in metres.
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshPhysicalMaterial, Quaternion, Vector3, Vector4 } from 'three';
import { calm } from '../crew/calm.js';
import { Shapes } from '../crew/shapes.js';
import { HANDSIZE } from '../crew/sizes.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

// ---- measuring a head

const CELL = 0.3, LEFT = -13, LOW = -13, WIDE = 87, TALL = 104;
const FIRM = new Set(['cap', 'hat', 'stalk', 'visor']);          // joints of things that stay where they are. Ears, scarves and antennae give way

// How far to the front the body comes at every place (x, y), from its triangles. keep(vertex): which of them count
function fronts({ pos, idx }, keep) {
  const far = new Float32Array(WIDE * TALL).fill(-99);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    if (!keep(a) || !keep(b) || !keep(c)) continue;
    const ax = (pos[a * 3] - LEFT) / CELL, ay = (pos[a * 3 + 1] - LOW) / CELL, bx = (pos[b * 3] - LEFT) / CELL, by = (pos[b * 3 + 1] - LOW) / CELL;
    const cx = (pos[c * 3] - LEFT) / CELL, cy = (pos[c * 3 + 1] - LOW) / CELL, all = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(all) < 1e-6) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.01)), x1 = Math.min(WIDE - 1, Math.floor(Math.max(ax, bx, cx) + 0.01));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.01)), y1 = Math.min(TALL - 1, Math.floor(Math.max(ay, by, cy) + 0.01));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / all, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / all, w = 1 - u - v;
      if (u < -0.01 || v < -0.01 || w < -0.01) continue;
      const z = u * pos[a * 3 + 2] + v * pos[b * 3 + 2] + w * pos[c * 3 + 2], k = y * WIDE + x;
      if (z > far[k]) far[k] = z;
    }
  }
  return (x, y) => {
    const i = Math.round((x - LEFT) / CELL), j = Math.round((y - LOW) / CELL);
    if (i < 0 || j < 0 || i >= WIDE || j >= TALL) return null;
    const z = far[j * WIDE + i];
    return z < -90 ? null : z;
  };
}

// the tight line round some points of a plane, against the clock
function hullOf(points) {
  const list = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (some) => { const out = []; for (const p of some) { while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  return [...half(list), ...half([...list].reverse())];
}
// how far it is from the middle to that line, for an angle counted from the front (z) to its left (x)
function reachOf(hull, zc) {
  return (angle) => {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    let best = 0;
    for (let i = 0; i < hull.length; i++) {
      const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length], ex = bx - ax, ez = bz - az, d = dx * ez - dz * ex;
      if (Math.abs(d) < 1e-9) continue;
      const t = (ax * ez - (az - zc) * ex) / d, s = (ax * dz - (az - zc) * dx) / d;
      if (t > best && s >= -1e-6 && s <= 1 + 1e-6) best = t;
    }
    return best;
  };
}

const softly = (list, times, round = false) => {
  let a = list;
  for (let n = 0; n < times; n++) a = a.map((v, i) => { const p = round ? a.at(i - 1) : a[Math.max(0, i - 1)], q = round ? a[(i + 1) % a.length] : a[Math.min(a.length - 1, i + 1)]; return (p + 2 * v + q) / 4; });
  return a;
};

// Where the headset sits on this head and what shape it has there
export function measure({ plan, made }) {
  const g = made.rough, { pos, dat } = g, kind = (i) => plan.joints[dat[i * 4 + 1]]?.kind, count = pos.length / 3;
  const firm = new Uint8Array(count), own = new Uint8Array(count);
  for (let i = 0; i < count; i++) { const held = dat[i * 4 + 2] > 80; firm[i] = !held || FIRM.has(kind(i)) ? 1 : 0; own[i] = firm[i] && dat[i * 4] > 127 ? 1 : 0; }
  const head = fronts(g, (i) => own[i]), all = fronts(g, (i) => firm[i]);

  const eyes = plan.eyes.length ? plan.eyes : [{ p: [0, plan.head.p[1] - 4, 4.5], n: [0, 0, 1], s: 1.6 }];
  const edge = Math.max(...eyes.map((e) => Math.abs(e.p[0]) + e.s * 1.02)), top = Math.max(...eyes.map((e) => e.p[1] + e.s * 1.1)), low = Math.min(...eyes.map((e) => e.p[1] - e.s * 1.08));
  const lips = plan.mouth ? plan.mouth.p[1] + plan.mouth.w * 0.24 : -99;
  // the mouth stays free: it is the half of the face one goes on seeing
  const yT = top + 0.6, yB = Math.max(low - 0.6, Math.min(lips + 0.1, low + 0.7)), yc = (yT + yB) / 2, h = Math.max(1.85, (yT - yB) / 2), w = Math.max(3.3, edge + 0.8);

  // the strap goes round the head at the height of the eyes
  const band = [];
  for (const deep of [0.5, 1.2, 2.5]) {
    if (band.length > 20) break;
    for (let i = 0; i < count; i++) if (own[i] && Math.abs(pos[i * 3 + 1] - yc) < deep) band.push([pos[i * 3], pos[i * 3 + 2]]);
  }
  const loose = band.length < 12;                             // eyes on stalks: there is no head behind them
  const hull = loose ? hullOf(Array.from({ length: 24 }, (_, i) => [Math.sin(i / 3.82) * w * 0.8, Math.cos(i / 3.82) * 2.2 + eyes[0].p[2] - 2])) : hullOf(band);
  const zs = hull.map((p) => p[1]), zc = (Math.min(...zs) + Math.max(...zs)) / 2, reach = reachOf(hull, zc);

  // A face that is a screen is let into the head and no skin of its own: what one finds there is the back of the head. Nothing that far behind the eyes is a face
  const plane = eyes.reduce((a, e) => a + e.p[2], 0) / eyes.length, face = (z) => (z !== null && z > plane - 5 ? z : null);
  const skin = loose ? head : (x, y) => face(head(x, y)) ?? face(all(x, y));
  // the front bends round the face like the face does
  const at = (x) => skin(x, yc) ?? null, z0 = at(0) ?? Math.max(...eyes.map((e) => e.p[2])), side = [w * 0.72, -w * 0.72].map(at).filter((z) => z !== null);
  const sag = Math.max(0.2, z0 - (side.length ? side.reduce((a, b) => a + b, 0) / side.length : z0 - 2)), chord = w * 0.72, R = clamp((chord * chord + sag * sag) / (2 * sag), w * 1.0, w * 3), axis = z0 - R;
  // how far a surface is from that bend, at an angle and a height
  const lift = (map, a, y) => {
    let r = R;
    for (let k = 0; k < 5; k++) { const z = map(r * Math.sin(a), y); if (z === null) return null; r = clamp(lerp(r, (z - axis) / Math.max(0.35, Math.cos(a)), 0.7), R - 5, R + 7); }
    return r - R;
  };
  const eyeD = eyes.map((e) => Math.hypot(e.p[0], e.p[2] + e.s * 0.55 - axis) - R), deepest = Math.max(...eyeD);

  // Under the eyes there may be a snout or a beak: the lower edge goes over it like the cut-out for a nose
  const N = 41, most = Math.max(deepest, 1.1) + 0.7, bend = w / R, notch = new Array(N).fill(0);
  let front = Math.max(deepest + 0.55, 1.75);
  for (let i = 0; i < N; i++) {
    const a = lerp(-bend, bend, i / (N - 1)) * 0.94;
    for (let y = yB; y < yT; y += 0.3) {
      const d = lift(all, a, y);
      if (d === null) continue;
      if (d > most && y < yc - 0.1) notch[i] = Math.max(notch[i], y + 0.5 - yB); else front = Math.max(front, Math.min(d + 0.35, most + 1.9));
    }
  }
  const wideNotch = notch.map((_, i) => Math.max(...notch.slice(Math.max(0, i - 2), i + 3)));
  return { eyes, yc, w, h, R, axis, front, skin, all, lift, notch: softly(wideNotch, 5), bend, zc, reach, loose, pos, firm, count, top, eyeD, plan };
}

// ---- making it

// the outline of the front, a pill with quiet corners. n points against the clock, seen from the front
const POINTS = 84;
const pill = (w, h, k) => { const a = (k / POINTS) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / 3.1; return [w * Math.sign(c) * Math.abs(c) ** e, h * Math.sign(s) * Math.abs(s) ** e]; };

function sew(rows, { closed = true, uv = null } = {}) {
  const n = rows[0].length, g = new BufferGeometry(), p = new Float32Array(rows.length * n * 3), idx = [];
  rows.forEach((row, i) => row.forEach((q, j) => p.set(q, (i * n + j) * 3)));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (closed ? n : n - 1); j++) {
    const k = (j + 1) % n, a = i * n + j, b = i * n + k, c = (i + 1) * n + k, d = (i + 1) * n + j;
    idx.push(a, b, c, a, c, d);
  }
  g.setAttribute('position', new BufferAttribute(p, 3));
  if (uv) g.setAttribute('aAt', new BufferAttribute(new Float32Array(uv.flat(2)), 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// a flat band along a path: across is the way up, out the way away from the head
function ribbon(path, high, thick) {
  const rows = path.map(({ at, out }) => Array.from({ length: 12 }, (_, k) => {
    const a = -(k / 12) * Math.PI * 2, y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5 * high / 2, x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6 * thick / 2;
    return [at[0] + out[0] * x, at[1] + y, at[2] + out[1] * x];
  }));
  const cap = (row) => { const m = [0, 1, 2].map((c) => row.reduce((s, q) => s + q[c], 0) / row.length); return row.map(() => m); };
  return sew([cap(rows[0]), ...rows, cap(rows.at(-1))]);
}

const darker = (hex, k) => { const c = new Color(hex); return `#${c.multiplyScalar(k).getHexString()}`; };
const far = (a, b) => { const p = new Color(a), q = new Color(b); return Math.hypot(Math.sqrt(p.r) - Math.sqrt(q.r), Math.sqrt(p.g) - Math.sqrt(q.g), Math.sqrt(p.b) - Math.sqrt(q.b)); };

const GLASS_HEAD = /* glsl */`
varying vec3 vAt, vSeen; uniform vec4 uEye[5]; uniform vec2 uHalf, uLook; uniform float uShutting, uOpenWide, uTight, uNoise, uOn, uClock, uThin; uniform vec3 uGlow;
float some(float n) { return fract(sin(n * 91.345) * 47453.5453); }
// The light of the two little screens, and in it the eyes that look at them. They lie behind the glass: whoever goes past sees them move
vec3 insideLight() {
  vec3 v = normalize(vSeen); vec2 way = v.xy / max(v.z, .4); float beat = floor(uClock * 22.), row = floor(vAt.y * 4.5 + some(beat) * 3.), torn = step(.62, some(row + beat * 7.)) * uNoise;
  vec2 p = vAt.xy; p.x += (some(row * 3.1 + beat) - .5) * torn * 1.9; vec2 r = p / uHalf; float edge = dot(r * r, r * r);
  float soft = max(length(fwidth(vAt.xy)) * .9, .035), haze = exp(-edge * 2.2);
  vec3 c = uGlow * (.050 + .125 * haze);
  for (int i = 0; i < 5; i++) {
    vec4 e = uEye[i]; if (e.z < .01) continue;
    vec2 q = (p - way * e.w - e.xy) / (e.z * vec2(.96, 1.04)); float px = soft / e.z, l = length(q);
    float lid = mix(.62 + .30 * uOpenWide, -.22, uShutting) + .12 * (1. - q.x * q.x), low = mix(-.98, -.36, max(uTight, uShutting * .8)) - .10 * (1. - q.x * q.x);
    float ball = (1. - uThin) * smoothstep(px, -px, l - .94) * smoothstep(px, -px, q.y - lid) * smoothstep(-px, px, q.y - low), hole = smoothstep(px * 1.4, -px * 1.4, length(q - uLook * vec2(.42, .34)) - mix(.46, .36, uOpenWide));
    vec3 white = mix(uGlow, vec3(1., .93, .80), .52) * (.74 - .24 * l * l);
    c += uGlow * .30 * exp(-l * l * 1.1) * (1. - .7 * uShutting) * (1. - uThin);
    c = mix(c, white, ball * (1. - hole)); c = mix(c, uGlow * .035, ball * hole);
    c += vec3(1., .95, .85) * .9 * ball * smoothstep(px, -px, length(q - uLook * vec2(.42, .34) - vec2(-.17, .19)) - .10);
  }
  // after a blow: torn rows and snow, brighter for a moment
  float snow = some(dot(floor(vAt.xy * 11.), vec2(1., 57.)) + beat * 13.);
  c = mix(c, uGlow * (snow * snow * 1.5 + .10) + vec3(.9, .95, 1.) * step(.93, snow) * .8, clamp(uNoise * .75, 0., .85));
  c *= 1. + uNoise * .8;
  return c * uOn * smoothstep(1.02, .80, edge);
}`;

// Black glass with a clear coat, and that light behind it
function glassMaterial(own) {
  const m = new MeshPhysicalMaterial({ color: '#07080a', roughness: 0.10, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aAt; varying vec3 vAt, vSeen;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { float a = aAt.z; vec3 across = normalize(mat3(modelViewMatrix) * vec3(cos(a), 0., -sin(a))), upward = normalize(mat3(modelViewMatrix) * vec3(0., 1., 0.)), out_ = normalize(cross(across, upward));
          vAt = aAt; vec3 s = -normalize(mvPosition.xyz); vSeen = vec3(dot(s, across), dot(s, upward), dot(s, out_)); }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${GLASS_HEAD}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += insideLight();');
  };
  m.customProgramCacheKey = () => 'pilot-glass';
  return m;
}

const _m = new Matrix4(), _n = new Matrix4(), _v = V(), _w = V(), _hung = new Quaternion();

export class Headset {
  constructor(body, { colour = null, glow = null } = {}) {
    const fit = this.fit = measure(body), { look } = body, skin = calm(look.color);
    let shell = calm(colour ?? look.color);
    if (far(shell, skin) < 0.16) shell = darker(shell, 0.62);          // nearly the colour of the face: then a deeper one, or nobody sees where it ends
    this.colour = shell;
    const light = new Color(glow ?? colour ?? look.color), hsl = {};
    light.getHSL(hsl); light.setHSL(hsl.h, clamp(hsl.s * 1.1, 0.35, 0.85), 0.62);
    this.glow = light;
    this.uniforms = {
      uEye: { value: Array.from({ length: 5 }, () => new Vector4()) }, uHalf: { value: { x: 1, y: 1 } }, uLook: { value: { x: 0, y: 0 } }, uShutting: { value: 0 }, uOpenWide: { value: 0 }, uTight: { value: 0 },
      uNoise: { value: 0 }, uOn: { value: 1 }, uClock: { value: 0 }, uThin: { value: 0 }, uGlow: { value: light },
    };
    this.group = new Group(); this.group.name = 'headset'; this.group.matrixAutoUpdate = false;
    this.box = new Group(); this.box.matrixAutoUpdate = false;
    this.makeBox(shell); this.makeBand(shell); this.makeWhip();
    this.group.add(this.box, this.arms, this.band, this.whip);
    this.rests();
    this.sway = V(); this.swayV = V(); this.was = V(); this.wasV = V(); this.up = 0; this.off = 0;
    this.held = new Matrix4();
  }

  // a place of the front: along the outline by x (before the bend) and y, d in front of the bend
  put(x, y, d) { const { R, axis } = this.fit, a = x / R; return [(R + d) * Math.sin(a), y, axis + (R + d) * Math.cos(a)]; }

  makeBox(colour) {
    const { fit } = this, { w, h, yc, R, front, lift, skin, notch, bend } = fit, s = new Shapes();
    const raised = (x) => { const t = clamp((x / R / bend / 0.94 + 1) / 2) * (notch.length - 1), i = Math.min(notch.length - 2, Math.floor(t)); return lerp(notch[i], notch[i + 1], t - i); };
    // the outline, made smaller by `less`; its lower edge rises over a nose
    const outline = (less) => Array.from({ length: POINTS }, (_, k) => { const [x, y] = pill(w - less, h - less, k), below = clamp((-y / h - 0.05) / 0.75); return [x, yc + y + raised(x) * below * below * (3 - 2 * below)]; });
    // how far in front of the bend the face is, all the way round
    let rest = outline(0.25).map(([x, y]) => lift(skin, x / R, y));
    const known = rest.filter((d) => d !== null).sort((a, b) => a - b), usual = known.length ? known[known.length >> 1] : -1.2;
    rest = softly(rest.map((d) => clamp(d ?? Math.min(usual, -0.6), Math.max(-4, usual - 1.5), front - 1.35)), 4, true);
    this.rest = rest;
    const row = (less, d) => outline(less).map(([x, y], k) => this.put(x, y, d(rest[k], k)));
    const curve = (n, fn) => Array.from({ length: n }, (_, k) => fn(k / (n - 1)));

    // soft against the face
    s.add('#33292a', sew([row(0.75, (r) => r - 0.55), row(0.34, (r) => r - 0.16), row(0.14, (r) => r + 0.08), row(0.12, (r) => r + 0.30), row(0.24, (r) => r + 0.52)]));
    // what one looks into: a dark plate with two lenses. Seen when it is pushed up or off
    const mid = rest.reduce((a, b) => a + b, 0) / POINTS + 0.35, inner = outline(0.62);
    s.add('#1d1819', sew([0.02, 0.5, 1].map((q) => inner.map(([x, y], k) => this.put(x * q, yc + (y - yc) * q, lerp(mid, rest[k] + 0.30, q * q))))));
    for (const e of fit.eyes.slice(0, 2)) {
      const x = Math.atan2(e.p[0], e.p[2] - fit.axis) * R, r = Math.min(1.25, h * 0.5), at = this.put(x, yc, mid - 0.02), way = [-Math.sin(x / R), 0, -Math.cos(x / R)];
      s.turned('gun', [[r * 0.80, 0], [r, 0], [r, 0.16], [r * 0.86, 0.20], [r * 0.80, 0.10]], at, way); s.turned('glass', [[r * 0.82, 0.08], [r * 0.5, 0.15], [0, 0.18]], at, way);
    }
    // the box itself
    const back = 0.44, sides = 0.60;
    s.add(colour, sew([
      row(0.34, (r) => r + back + 0.02), row(0.10, (r) => r + back), row(0, (r) => r + back + 0.10), row(-0.05, (r) => r + back + 0.32),
      row(-0.05, (r) => lerp(r + back + 0.32, front - sides, 0.5)), ...curve(8, (t) => row(-0.03 + 0.56 * (1 - Math.cos(t * Math.PI / 2)), () => front - sides + sides * Math.sin(t * Math.PI / 2))),
    ]));
    // a line of cream let into its side, the same as on the strap: it stands out from a face of its own colour
    const deep = (t) => (r) => lerp(r + back + 0.32, front - sides, t);
    s.add(calm('#e8d8b8'), sew([row(-0.03, deep(0.22)), row(-0.10, deep(0.26)), row(-0.10, deep(0.52)), row(-0.03, deep(0.56))]));
    // a ring of brass round the glass
    s.add('brass', sew([row(0.50, () => front - 0.04), row(0.52, () => front + 0.07), row(0.60, () => front + 0.13), row(0.70, () => front + 0.12), row(0.77, () => front + 0.04), row(0.79, () => front - 0.18)]));
    // an arm on each side, back to the knob it turns on
    const { zc, reach } = fit, arms = new Shapes(), knob = (sd) => V(sd * (reach(Math.PI / 2) + 0.55), yc, zc);
    for (const sd of [1, -1]) {
      // it leaves the box a good way in front of the knob, also on a face that is flat and broad
      const lies = lerp(rest[sd > 0 ? 0 : POINTS >> 1] + back + 0.3, front - sides, 0.35), before = (zc + 1.6 - fit.axis) / Math.cos((w + 0.02) / R) - R;
      const from = V(...this.put(sd * (w + 0.02), yc, clamp(before, lies, Math.max(lies, front - sides * 0.8)))), to = knob(sd); from.z = Math.max(from.z, zc + 1.2);
      const a0 = Math.atan2(from.x, from.z - zc);
      const path = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8, a = lerp(a0, sd * Math.PI / 2, t), r = lerp(Math.hypot(from.x, from.z - zc), Math.abs(to.x) - 0.12, t), least = reach(a) + 0.36, q = Math.max(r, least * smooth(0, 0.25, t));
        return { at: [Math.sin(a) * q, yc, zc + Math.cos(a) * q], out: [Math.sin(a), Math.cos(a)] };
      });
      if (sd < 0) path.reverse();
      if (sd > 0) { this.handle = V(...path[4].at); this.root = V(0, yc, from.z); }
      arms.add(colour, ribbon(path, 1.15, 0.34));
    }
    this.arms = arms.done('headset, arms'); this.arms.matrixAutoUpdate = false;
    const g = s.done('headset, front'); this.box.add(g); this.shell = g.children[0];

    // the glass, a little domed
    const rim = outline(0.78), rows = [], at = [], RINGS = 9;
    for (let i = 0; i < RINGS; i++) { const q = 1 - i / (RINGS - 1), d = front - 0.10 + 0.46 * (1 - q * q); const line = rim.map(([x, y]) => [x * q, yc + (y - yc) * q]); rows.push(line.map(([x, y]) => this.put(x, y, d))); at.push(line.map(([x, y]) => [x, y - yc, x / R])); }
    this.glass = new Mesh(sew(rows, { uv: at }), glassMaterial(this.uniforms));
    this.glass.receiveShadow = true;
    this.box.add(this.glass);
    this.uniforms.uHalf.value = { x: w - 0.78, y: h - 0.78 };
    fit.eyes.slice(0, 5).forEach((e, i) => { const a = Math.atan2(e.p[0], e.p[2] - fit.axis); this.uniforms.uEye.value[i].set(a * R, e.p[1] - yc, Math.min(e.s, (h - 0.7) / 1.02), clamp(front - fit.eyeD[i], 0.5, 2.2) * 0.8); });
  }

  makeBand(colour) {
    const { zc, reach, yc } = this.fit, s = new Shapes(), n = 30, path = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (i / n) * Math.PI, r = reach(a) + 0.20; path.push({ at: [Math.sin(a) * r, yc + 0.35 * Math.sin((i / n) * Math.PI), zc + Math.cos(a) * r], out: [Math.sin(a), Math.cos(a)] }); }
    s.add('#3a3235', ribbon(path, 1.25, 0.30));
    s.add(calm('#e8d8b8'), ribbon(path.map(({ at, out }) => ({ at: [at[0] + out[0] * 0.05, at[1], at[2] + out[1] * 0.05], out })), 0.30, 0.30));
    const x = reach(Math.PI / 2) + 0.75;
    for (const sd of [1, -1]) s.turned(colour, [[0, -0.18], [0.86, -0.18], [0.92, -0.06], [0.92, 0.1], [0.84, 0.18], [0, 0.18]], [sd * (x - 0.20), yc, zc], [sd, 0, 0]);
    for (const sd of [1, -1]) s.turned('brass', [[0, 0], [0.62, 0], [0.66, 0.06], [0.66, 0.20], [0.58, 0.30], [0.26, 0.33], [0.22, 0.27], [0, 0.27]], [sd * x, yc, zc], [sd, 0, 0]);
    // what is in it hangs at the back, against the weight of the front
    const z = zc - reach(Math.PI) - 0.72, y = yc + 0.35;
    s.block(colour, [0, y, z], [3.7, 2.3, 1.15], 0.5);
    s.turned('brass', [[0, 0], [0.72, 0], [0.76, 0.08], [0.76, 0.26], [0.66, 0.36], [0.30, 0.38], [0.26, 0.30], [0, 0.30]], [0, y, z - 0.56], [0, 0, -1]);
    for (let k = 0; k < 3; k++) s.ball(k ? '#2c2526' : 'amber', [1.25, y + 0.55 - k * 0.55, z - 0.56], 0.15, [1, 1, 0.6]);
    this.band = s.done('headset, strap'); this.band.matrixAutoUpdate = false;
  }

  // a thin rod with a small light on it, that swings after whatever the head does
  makeWhip() {
    const { zc, reach, yc } = this.fit, s = new Shapes();
    s.turned('dark', [[0, 0], [0.26, 0], [0.26, 0.5], [0.15, 0.62], [0, 0.62]], [0, 0, 0], [0, 1, 0]);
    s.rod('gun', [0, 0.5, 0], [0, 4.1, 0], 0.085, 0.05, 10);
    s.ball('amber', [0, 4.25, 0], 0.27);
    this.whip = s.done('headset, whip'); this.whip.traverse((o) => { o.castShadow = false; });          // too thin to be missed, and every shadow is a second picture of it
    this.whip.position.set(reach(Math.PI / 2) + 0.9, yc + 0.35, zc - 0.1);
  }

  // How far it turns up to leave the face free, and how far out it has to go there for a brow, a hat, goggles
  rests() {
    const { fit } = this, { yc, zc, pos, firm, count, top, w } = fit, pivot = [yc, zc], ring = this.rest.map((_, k) => { const [x, y] = pill(w, fit.h, k); return this.put(x, yc + y, this.rest[k] + 0.1); });
    const turned = ([x, y, z], a) => { const dy = y - pivot[0], dz = z - pivot[1]; return [x, pivot[0] + dy * Math.cos(a) + dz * Math.sin(a), pivot[1] + dz * Math.cos(a) - dy * Math.sin(a)]; };
    // the silhouette of everything firm, seen along the axis it turns about, in slices of x
    const SL = 16, AN = 72, out = new Float32Array(SL * AN);
    for (let i = 0; i < count; i++) {
      if (!firm[i] || Math.abs(pos[i * 3]) > w) continue;
      const dy = pos[i * 3 + 1] - pivot[0], dz = pos[i * 3 + 2] - pivot[1], x = Math.floor(((pos[i * 3] / w + 1) / 2) * (SL - 0.001)), k = Math.floor(((Math.atan2(dy, dz) / Math.PI + 1) / 2) * (AN - 0.001));
      out[x * AN + k] = Math.max(out[x * AN + k], Math.hypot(dy, dz));
    }
    const least = (x, y, z) => {                                 // how far something has to be from the axis there
      const dy = y - pivot[0], dz = z - pivot[1], i = clamp(Math.floor(((x / w + 1) / 2) * SL), 0, SL - 1), k = Math.floor(((Math.atan2(dy, dz) / Math.PI + 1) / 2) * (AN - 0.001));
      return Math.max(out[i * AN + k], out[i * AN + (k + 1) % AN], out[i * AN + (k + AN - 1) % AN]) - Math.hypot(dy, dz);
    };
    // of all ways to wear it up there the one nearest to a pair of goggles pushed up: turned by some fifty degrees and moved as little as can be
    let best = null;
    for (let a = 0.5; a < 1.3; a += 0.05) {
      let dy = 0, dz = 0;
      for (let n = 0; n < 12; n++) {
        let low = 99, push = 0;
        for (const p of ring) { const [x, y, z] = turned(p, a); low = Math.min(low, y + dy); push = Math.max(push, least(x, y + dy, z + dz)); }
        const lift = Math.max(0, top + 0.3 - low), more = Math.max(0, push - 0.15);
        if (lift < 0.02 && more < 0.02) break;
        dy += lift + more * 0.8 * Math.sin(a); dz += more * 0.8 * Math.cos(a);
      }
      const cost = Math.hypot(dy, dz) + 3 * Math.abs(a - 0.9);
      if (!best || cost < best.cost) best = { cost, a, dy, dz };
    }
    this.high = best.a; this.shift = [clamp(best.dy, 0, 7), clamp(best.dz, 0, 5)];
    // where a glove takes hold of it: the lower corner on its right
    this.grab = V(...this.put(-w * 0.80, yc - fit.h * 0.62, lerp(this.rest[POINTS >> 1] + 0.6, fit.front, 0.55)));
  }

  // the front, turned up by so much (0 before the eyes, 1 on the forehead), in units of the body
  boxAt(up, m) {
    const { yc, zc } = this.fit, a = up * this.high, k = smooth(0.2, 1, up), out = 0.9 * Math.sin(Math.PI * clamp(up));
    m.makeRotationX(-a).setPosition(0, yc + this.shift[0] * k + Math.sin(a) * out, zc + this.shift[1] * k + Math.cos(a) * out);
    return m.multiply(_n.makeTranslation(0, -yc, -zc));
  }

  // the arms turn on their knobs and slide out as far as the front has gone
  armsAt(box, m) {
    const { yc, zc } = this.fit, r = _v.copy(this.root).applyMatrix4(box), dy = r.y - yc, dz = r.z - zc;
    m.makeRotationX(-Math.atan2(dy, dz)).setPosition(0, yc, zc).multiply(_n.makeScale(1, 1, Math.hypot(dy, dz) / (this.root.z - zc)));
    return m.multiply(_n.makeTranslation(0, -yc, -zc));
  }

  // body units into the hall, as the skin of this figure is bent just now at the height y0
  static frame(figure, y0, m) {
    const { uSq, uLag, uU, uPos } = figure.body.U, k = clamp((y0 + 7) / 14, 0, 1.6), kk = k * k - (2 * k / 14) * y0, slope = 2 * k / 14, sx = uSq.value.x, sy = uSq.value.y, lag = uLag.value, r = figure.rot.elements;
    m.set(r[0], r[3], r[6], uPos.value.x, r[1], r[4], r[7], uPos.value.y, r[2], r[5], r[8], uPos.value.z, 0, 0, 0, 1);
    _n.set(uU.value * sx, uU.value * sx * lag.x * slope, 0, uU.value * sx * lag.x * kk, 0, uU.value * sy, 0, uU.value * 7 * (sy - 1), 0, uU.value * sx * lag.y * slope, uU.value * sx, uU.value * sx * lag.y * kk, 0, 0, 0, 1);
    return m.multiply(_n);
  }

  // up: 0 down before the eyes, 1 on the forehead. off: 0 on the head, 1 in the hand `held` (a matrix that takes body units into the hall)
  place(figure, dt) {
    const { group, box, fit } = this;
    Headset.frame(figure, fit.yc, group.matrix);
    if (this.off > 0) {
      if (this.off >= 1) group.matrix.copy(this.held);
      else { const a = new Vector3(), b = new Vector3(), p = new Quaternion(), q = new Quaternion(), s = new Vector3(), t = new Vector3(); group.matrix.decompose(a, p, s); this.held.decompose(b, q, t); group.matrix.compose(a.lerp(b, this.off), p.slerp(q, this.off), s.lerp(t, this.off)); }
    }
    this.boxAt(this.up, box.matrix); this.armsAt(box.matrix, this.arms.matrix);
    // the rod stays behind and swings out
    _v.copy(this.whip.position).applyMatrix4(group.matrix); _w.copy(_v).sub(this.was); this.was.copy(_v);
    if (dt > 0 && _w.length() < 0.6) {
      _w.divideScalar(dt); const push = _v.copy(_w).sub(this.wasV); this.wasV.copy(_w); push.multiplyScalar(-0.35);
      _m.extractRotation(group.matrix).transpose(); push.applyMatrix4(_m);
      const steps = Math.max(1, Math.ceil(dt / 0.006)), e = dt / steps;
      this.swayV.x += push.x; this.swayV.z += push.z;
      for (let i = 0; i < steps; i++) { this.swayV.addScaledVector(this.sway, -620 * e).multiplyScalar(1 - 5.5 * e); this.sway.addScaledVector(this.swayV, e); }
      this.sway.clampLength(0, 0.75);
    }
    this.whip.rotation.set(this.sway.z, 0, -this.sway.x - 0.36);
    group.matrixWorldNeedsUpdate = true;
  }

  dispose() { this.group.removeFromParent(); this.group.traverse((o) => o.geometry?.dispose()); this.glass.material.dispose(); }
}

// ---- in each glove

// t: along the bar towards the thumb, f: the way the knuckles go, n: out of the palm. The same one fits both hands
export class Controller {
  constructor({ colour = '#c8402a', glow = '#ffb43c' } = {}) {
    const s = new Shapes(), paint = calm(colour);
    s.turned('grip', [[0, -0.046], [0.0105, -0.046], [0.0125, -0.030], [0.0112, -0.010], [0.0122, 0.012], [0.0112, 0.030], [0.0115, 0.040], [0, 0.040]], [0, 0, 0], [1, 0, 0]);
    for (const t of [-0.047, 0.040]) s.turned('brass', [[0, -0.003], [0.0135, -0.003], [0.0145, 0], [0.0135, 0.003], [0, 0.003]], [t, 0, 0], [1, 0, 0]);
    s.turned(paint, [[0, 0], [0.0145, 0], [0.0185, 0.005], [0.0185, 0.016], [0.0150, 0.022], [0, 0.023]], [0.042, 0, 0], [0.96, 0.28, 0]);
    s.turned('dark', [[0, 0], [0.0075, 0], [0.0075, 0.004], [0, 0.0045]], [0.0635, 0.0063, 0], [0.96, 0.28, 0]);
    s.ball(paint, [-0.057, 0.001, 0], 0.0145, [0.8, 1, 1]);
    // the bow before the knuckles
    s.tube('brass', [[0.050, 0.013, 0], [0.050, 0.034, 0], [0.041, 0.052, 0], [0.020, 0.0595, 0], [-0.006, 0.061, 0], [-0.032, 0.054, 0], [-0.050, 0.036, 0], [-0.057, 0.013, 0]], 0.0038, 10);
    s.tube('leather', [[-0.063, -0.006, 0], [-0.080, -0.026, 0.004], [-0.066, -0.052, 0.006], [-0.030, -0.060, 0.004]], 0.0022, 7);
    this.group = new Group(); this.group.name = 'controller';
    this.body = s.done(''); this.group.add(this.body);
    // the light in the bow
    this.live = { value: 1 }; const light = new Color(glow);
    this.lamp = new Mesh(lampGeometry(), lampMaterial(light, this.live)); this.group.add(this.lamp);
    const t = new Shapes(); t.tube('brass', [[0.030, 0.010, 0], [0.028, 0.020, 0], [0.021, 0.026, 0], [0.012, 0.028, 0]], 0.0036, 9);
    this.trigger = t.done(''); this.trigger.traverse((o) => { o.castShadow = false; }); this.group.add(this.trigger);
  }

  // press: how far the trigger is pulled. live: how bright the light in the bow is. hang: 1 = let go, it dangles from the cord round the wrist
  place(hand, press, live, hang = 0) {
    const x = _v.set(1, 0, 0).applyQuaternion(hand.q), y = _w.set(0, 1, 0).applyQuaternion(hand.q); if (hand.side < 0) x.negate();
    this.group.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, V().crossVectors(x, y)));
    hand.grip(this.group.position);
    if (hang > 0) {
      _v.set(0, -0.95 * HANDSIZE, 0.1 * HANDSIZE).applyQuaternion(hand.q).add(hand.p); _v.z -= 0.075;
      this.group.position.lerp(_v, hang); _m.makeBasis(V(0, 0, 1), V(0.6, -0.8, 0), V(0.8, 0.6, 0)); this.group.quaternion.slerp(_hung.setFromRotationMatrix(_m), hang);
    }
    this.trigger.rotation.z = 0.30 * press; this.live.value = live;
  }

  dispose() { this.group.removeFromParent(); this.group.traverse((o) => o.geometry?.dispose()); this.lamp.material.dispose(); }
}

function lampGeometry() {
  const s = new Shapes(); s.tube('white', [[0.030, 0.0585, 0], [0.012, 0.0635, 0], [-0.010, 0.0640, 0], [-0.028, 0.0590, 0]], 0.0052, 10);
  s.ball('white', [0.030, 0.0585, 0], 0.0052).ball('white', [-0.028, 0.0590, 0], 0.0052);
  const g = s.done(''); return g.children[0].geometry;
}

function lampMaterial(colour, live) {
  const m = new MeshPhysicalMaterial({ color: '#1a1512', emissive: colour, roughness: 0.25, clearcoat: 1 });
  m.onBeforeCompile = (shader) => { shader.uniforms.uLive = live; shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLive;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uLive;'); };
  m.customProgramCacheKey = () => 'pilot-lamp';
  return m;
}
