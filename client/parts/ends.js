// How the wires of a robot end, seen from near: joints under heat-shrink, plugs, crimped eyes. look.js asks for one End per wire end; nobody else needs this file.
//
//   const end = endOf({ type, od, conductors, colours, kind, strain, flat, pitch, on })
//   end.gap     mm between the conductors where they come out         end.reach   mm from the port to where plain cable starts
//   end.bare    mm of bare strands at the port                         end.solid   does it hang on the wire when that is torn off
//   end.start   mm from the port to where the cable is to begin: inside the plug, not in front of it
//   end.object(loose)   an Object3D that chooses its level by itself. loose: only what comes along when the wire is torn off
//
// Frame: the port at the origin, +z along the wire, away from the port, +x along the row of conductors, first conductor at -x. Millimetres.
//   pitch   how far apart the pads of the port are, when it has as many as the wire has conductors
//   on      what the wire is joined to, from stubOf(): { back, bare, r }, or null for a pad on a board
import { Mesh, Object3D } from 'three';
import { Kit, circle, clamp, hex } from './kit.js';
import { joint, screw, shrink } from './bits.js';
import { isMetal, stuffMaterial } from './stuff.js';

const { PI, cos, hypot, max, min, sin } = Math;
const YELLOW = ['nylon', '#e2aa10'], BLACK = '#141416', TIN = { stuff: 'solder', pattern: 'strands', param: 1 };
const PLUGS = { xt30: [10.2, 5.2, 17, 1.35], xt60: [16, 8.1, 25, 2.4], xt90: [21, 10.6, 31, 3], xt150: [25, 13, 38, 3.8] };       // wide, thick, long, half the pin
const SLEEVE = { signal: BLACK, phase: BLACK };             // power has sleeves of the wire's own colour, so that plus is always red

export function endOf({ type = 'solder', od, conductors: n, colours, kind, strain = true, flat = true, pitch = null, on = null }) {
  const r = od / 2, row = (gap) => Array.from({ length: n }, (_, k) => [(k - (n - 1) / 2) * gap, SLEEVE[kind] ?? colours[k % colours.length], k]),
    made = (gap, reach, draw, { solid = true, bare = 0, start = 0 } = {}) => new End(JSON.stringify([type, od, n, colours, kind, strain, flat, pitch, on]),
      { gap, reach, solid, bare, start }, (k, loose) => draw(k, row(gap), loose));

  if (PLUGS[type]) {
    const size = PLUGS[type], long = size[2], gap = size[0] * 0.47;
    return made(gap, long * 1.36, (k, wires, loose) => plug(k, type, size, wires, { r, stub: on?.r ?? r, back: on?.pitch ?? gap, loose }), { start: long * 0.9 });
  }
  if (type.startsWith('bullet')) {
    const d = { bullet35: 3.5, bullet4: 4, bullet55: 5.5 }[type] ?? 4, gap = max(pitch ?? 0, od * 1.25, d * 1.6);
    return made(gap, 22, (k, wires) => { for (const [x, colour] of wires) along(k, x, () => {
      k.lathe([[d * 0.5, -2], [d * 0.62, -1.7, 0.2], [d * 0.62, 4], [d * 0.52, 4.4]], 'gold', { axis: 'z', bevel: 0.12 });
      sleeve(k, colour, [[2.5, d * 0.66], [9, d * 0.66], [11, max(r * 1.03, d * 0.5)], [20, r * 1.02]]);
    }); }, { start: 6 });
  }
  if (type === 'servo') return made(2.54, 14.6, (k, wires) => servo(k, max(2, n), wires, r), { start: 12 });
  if (type === 'jst') return made(2.5, 8.4, (k, wires) => jst(k, max(2, n), wires, r), { start: 6 });
  if (type === 'crimp' || type === 'screw') {
    const hole = max(2.1, r * 0.95), gap = max(pitch ?? 0, od * 1.5, hole * 3.9);
    return made(gap, hole * 1.7 + 13, (k, wires) => { for (const [x, colour] of wires) along(k, x, () => eye(k, hole, r, colour, type === 'screw')); }, { start: hole * 1.7 + 3 });
  }
  if (kind === 'hose') return made(od, 10.6, (k) => pushFit(k, r), { start: 3 });

  if (on === 'shared') return made(pitch ?? max(od * 1.3, 3.4), 13, (k, wires, loose) => { for (const [x, colour] of wires) along(k, x, () => {        // several wires on one tab: a drop of solder round each
    if (!loose) k.lathe([[0, -2.6], [r * 0.55, -2.3], [r * 0.92, -1.2], [r * 1.02, 0.4], [r * 0.92, 2.2], [r * 0.74, 3.6]], 'solder', { axis: 'z', crease: 80, bevel: 0 });
    k.pipe([[0, 0, loose ? -1.5 : 0.3], [0, 0, 4.4]], r * 0.76, TIN, { smooth: false, ends: [loose ? 'flat' : 'none', 'none'] }); sleeve(k, colour, [[2.2, r * 1.1], [8, r * 1.06], [12, r * 1.02]]);
  }); }, { bare: 4 });
  if (on && on.r < od * 0.9 + 0.5) {                        // wire to wire, to a pin or to a tab: a sleeve over the whole of it
    const gap = pitch ?? max(od * 1.3, 3.4), wide = on.r, tight = gap * 0.5 - 0.06, most = max(min(max(wide, r) * 1.1, tight), min(wide, tight));
    const far = min(11, 4.5 + od * 2.2);
    return made(gap, far + 2, (k, wires, loose) => { for (const [x, colour] of wires) along(k, x, () => {
      if (loose) { k.pipe([[0, 0, -2.5], [0, 0, 3]], r * 0.66, TIN, { smooth: false, ends: ['flat', 'none'] }); sleeve(k, colour, [[1.6, r * 1.12], [far, r * 1.02]]); return; }
      sleeve(k, colour, [[-on.back, min(wide * 1.02, tight)], [-on.back + 2, min(wide * 1.04, tight)], [-on.bare * 0.6, most], [1.4, min(max(r * 1.04, most * 0.94), tight)], [far * 0.45, r * 1.05], [far, r * 1.02]]);
    }); }, { bare: 2 });
  }
  const gap = pitch ?? max(od * 1.3, 3.4);
  const far = 3.1 + min(8, 2.4 + od * 2.2);                 // thin wire gets a short sleeve
  return made(gap, strain ? far + 0.8 : 5, (k, wires, loose) => { for (const [x, colour] of wires) along(k, x, () => {
    const foot = min(r * 1.55, gap * 0.47); if (!loose) joint(k, foot, { high: min(3.4, foot * 1.25) });
    k.pipe([[0, 0, 0.3], [0, 0, 4.4]], r * 0.76, TIN, { smooth: false, ends: ['none', 'none'] });
    if (strain) sleeve(k, colour, [[3.1, min(r * 1.1, gap * 0.48)], [far - 2, r * 1.06], [far, r * 1.02]]);
  }); }, { solid: false, bare: 4 });
}

const along = (k, x, draw) => k.on({ at: [x, 0, 0], out: [0, 0, 1], up: [0, 1, 0] }, draw);

/** Heat-shrink along z over whatever has the radii [[z, r], …] */
function sleeve(k, colour, line, wall = 0.3) {
  const a = line[0][0], b = line.at(-1)[0], at = (t) => {
    const z = a + (b - a) * t; let i = 1; while (i < line.length - 1 && line[i][0] < z) i++;
    const [z0, r0] = line[i - 1], [z1, r1] = line[i], u = clamp((z - z0) / (z1 - z0 || 1)); return r0 + (r1 - r0) * u * u * (3 - 2 * u);
  };
  shrink(k, [[0, 0, a], [0, 0, (a + b) / 2], [0, 0, b]], at, colour, { wall });
}

// Two yellow halves pushed together. One corner row is cut off, so that they only go in one way round. The near half belongs to the pack
function plug(k, type, [w, t, long, pin], wires, { r, stub, back, loose }) {
  const body = YELLOW, form = (grow, q) => {
    const x = w / 2 + grow, y = t / 2 + grow, c = t * 0.34; return [[-x, -y, q], [x - c, -y, q], [x, -y + c, q], [x, y - c, q], [x - c, y, q], [-x, y, q]];
  };
  const seam = long * 0.44, end = long * 0.8;
  if (!loose) k.prism(form(-0.25, 0.7), long * 0.1, seam + 0.5, body, { axis: 'z', bevel: [0.35, 0] });
  k.prism([form(0.45, 0.9), form(-0.2, 0.7)], seam, seam + 1.4, body, { axis: 'z', bevel: [0.25, 0] });      // the lip that the other half sits in
  k.prism(form(0.45, 0.9), seam + 1.1, end, body, { axis: 'z', bevel: [0, 0.45], caps: [!!loose, true] });
  if (loose) for (const [x] of wires) { along(k, x, () => k.move(0, 0, seam, () => { k.ring(0, pin * 1.25, ['dark', '#0b0b0c'], { layer: 1 }); k.rod(pin * 0.95, -0.5, 1, 'gold', { axis: 'z', bevel: 0.3 }); })); }
  for (const side of [-1, 1]) k.on({ at: [0, side * (t / 2 + 0.45), 0], out: [0, side, 0], up: [0, 0, 1] }, () => {
    const s = -side;                                        // x of this frame against x of the plug
    if (k.near) for (let i = 0; i < 5; i++) k.block([-w * 0.27, seam + (end - seam) * (0.36 + i * 0.115), -0.1], [w * 0.2, seam + (end - seam) * (0.36 + i * 0.115) + 0.62, 0.26], body, { bevel: 0.18 });
    if (!k.near) return;
    for (const [x, , i] of wires) k.sign(i ? 'minus' : 'plus', body, { x: s * x * 1.35 * (i ? 0.8 : 1), y: seam + (end - seam) * 0.17, size: t * 0.2, how: 'raised' });
    if (!loose) k.text(type.toUpperCase(), body, { x: 0, y: long * 0.29, size: t * 0.24, bold: true, how: 'raised', z: -0.7 });
  });
  for (const [x, colour, i] of wires) {
    along(k, x, () => {
      k.lathe([[pin * 1.3, end - 0.2], [pin * 1.3, end + long * 0.04, 0.25], [pin, end + long * 0.04]], body, { axis: 'z', bevel: 0.1 });
      k.rod(pin, end, end + long * 0.17, 'gold', { axis: 'z', bevel: 0.15 });
      sleeve(k, colour, [[end + long * 0.045, pin * 1.04], [end + long * 0.17, max(pin * 1.04, r * 1.06)], [end + long * 0.3, r * 1.08], [end + long * 0.5, r * 1.02]]);
    });
    if (loose) continue;
    // and on the side of the pack, whose own leads lie a little closer together or further apart
    const y = (i - (wires.length - 1) / 2) * back;
    along(k, y * 0.55 + x * 0.45, () => sleeve(k, colour, [[-long * 0.3, stub * 1.02], [-long * 0.1, max(stub * 1.05, pin)], [long * 0.12, max(stub, pin * 1.04)]]));
  }
}

// The black housing of a servo lead, with its little windows on one face
function servo(k, n, wires, r) {
  const p = 2.54, w = p * n - 0.12, t = 2.5, long = 14, body = ['abs', '#141416'];
  k.block([-w / 2, -t / 2, 0], [w / 2, t / 2, long], body, { bevel: 0.16 });
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * p;
    k.on({ at: [x, t / 2, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
      k.panel(0, 7.6, 1.42, 5.2, ['dark', '#070708'], { layer: 1 }); k.panel(0, 7.9, 1.0, 3.6, 'gold', { layer: 2 });
      if (k.near) { k.panel(0, 6.4, 1.0, 0.35, ['dark', '#201608'], { layer: 3 }); k.block([-0.5, 9.6, -0.1], [0.5, 10.9, 0.05], body, { bevel: 0.12 }); }
    });
    if (i && k.near) for (const side of [-1, 1]) k.on({ at: [x - p / 2, side * t / 2, 0], out: [0, side, 0], up: [0, 0, 1] },
      () => k.panel(0, long / 2, 0.16, long - 0.5, ['dark', '#09090a'], { layer: 1 }));
  }
  for (const [x] of wires) along(k, x, () => k.move(0, 0, long, () => k.ring(0, min(1.05, r + 0.28), ['dark', '#060607'], { layer: 1 })));
}

function jst(k, n, wires, r) {
  const p = 2.5, w = p * n + 2.2, t = 5.5, long = 7.6, body = ['nylon', '#e9e5d8'];
  k.block([-w / 2, -t / 2, 0], [w / 2, t / 2, long], body, { bevel: 0.25 });
  for (const x of [-w / 2 + 1, w / 2 - 1]) k.block([x - 0.45, t / 2 - 0.1, 0.8], [x + 0.45, t / 2 + 0.7, long - 0.6], body, { bevel: 0.15 });
  for (let i = 0; i < n; i++) k.on({ at: [(i - (n - 1) / 2) * p, t / 2, 0], out: [0, 1, 0], up: [0, 0, 1] },
    () => { k.panel(0, 4.6, 1.2, 2.4, ['dark', '#1a1917'], { layer: 1 }); k.panel(0, 4.7, 0.8, 1.5, 'zinc', { layer: 2 }); });
  for (const [x] of wires) along(k, x, () => k.move(0, 0, long, () => k.ring(0, r + 0.35, ['dark', '#0d0d0d'], { layer: 1 })));
}

// A push-in fitting: nut, body, and the blue ring one presses to let the hose go again
function pushFit(k, r) {
  const flats = r * 3.3, body = r * 1.55;
  k.prism(hex(flats), -0.4, 4.6, ['gold', '#cfa75a'], { axis: 'z', bevel: flats * 0.035, corner: flats * 0.025 });
  k.lathe([[body, 4.2], [body, 7.4, 0.4], [r * 1.36, 7.8]], 'nickel', { axis: 'z', bevel: 0.2 });
  k.lathe([[r * 1.3, 7.6], [r * 1.3, 8.5], [r * 1.5, 8.7, 0.2], [r * 1.46, 9.9, 0.3], [r * 1.03, 10.1, 0.2], [r * 1.0, 8.4]], ['nylon', '#1c5fc4'], { axis: 'z', bevel: 0.15 });
}

// A crimped eye, flat across the row, its hole around the origin
function eye(k, hole, r, colour, screwed) {
  const R = hole * 1.75, foot = hole * 1.7;
  k.on({ at: [0, 0.45, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
    const a = 0.72, n = k.fine(29, 13), round = Array.from({ length: n }, (_, i) => { const t = PI / 2 + a + ((2 * PI - 2 * a) * i) / (n - 1); return [R * cos(t), R * sin(t)]; });
    k.prism([[...round, [r * 0.9, foot + 1.2], [-r * 0.9, foot + 1.2]], circle(hole, k.fine(28, 12))], -0.9, 0, 'zinc', { axis: 'z', bevel: 0.14 });
    if (screwed) screw(k, hole > 2.6 ? 'M5' : hole > 2.2 ? 'M4' : 'M4', { at: [0, 0, 0], head: 'button', stuff: 'zinc', washer: 'zinc' });
  });
  k.lathe([[r * 0.8, foot], [r * 1.12, foot + 0.4], [r * 1.12, foot + 6], [r * 0.95, foot + 6.2]], 'zinc', { axis: 'z', bevel: 0.15 });
  sleeve(k, colour, [[foot + 2.4, r * 1.16], [foot + 6.4, r * 1.16], [foot + 8, r * 1.05], [foot + 12, r * 1.02]]);
}

// ---------------------------------------------------------------------------------------------------------------

const kept = new Map();                                     // few kinds, and small: they stay for as long as the page lives
class End {
  constructor(key, facts, draw) { Object.assign(this, facts, { key, draw }); }

  geometry(level, loose) {
    const key = `${level} ${loose ? 'loose' : ''} ${this.key}`; let g = kept.get(key);
    if (g === undefined) { const k = new Kit({ level }); k.axis = 'z'; this.draw(k, loose); g = k.finish().groups[0]?.geometry ?? null; kept.set(key, g); }
    return g;
  }

  object(loose = false, most = 'near') { return new Shown(this, loose, most); }
}

// From half a metre away nobody sees more than the middle level
class Shown extends Object3D {
  constructor(end, loose, most) {
    super(); Object.assign(this, { isLOD: true, autoUpdate: true, end, loose, most, level: 'middle' });
    this.mesh = new Mesh(end.geometry('middle', loose), stuffMaterial()); this.mesh.castShadow = this.mesh.receiveShadow = true; this.add(this.mesh);
  }

  update(camera) {
    if (this.most !== 'near') return;
    const e = this.matrixWorld.elements, c = camera.matrixWorld.elements, d = hypot(e[12] - c[12], e[13] - c[13], e[14] - c[14]) / (camera.zoom || 1),
      want = d < (this.level === 'near' ? 0.5 : 0.42) ? 'near' : 'middle';
    if (want !== this.level) { this.level = want; this.mesh.geometry = this.end.geometry(want, this.loose); }
  }
}

// ---------------------------------------------------------------------------------------------------------------

/*
 * What a wire is going to be joined to: looks along the line back from each pad into the display model and measures what lies round it.
 *   geometries, scale   what it is made of, and how many of its units make a millimetre
 *   pads, dir           in the same frame, mm        pitch   between the pads: what is further away than half of that is something else
 * → { back, bare, r, pitch }: the sleeve has to start `back` mm behind the pad, `bare` mm are metal, r is the radius of what is under it. null: nothing there
 */
export function stubOf(geometries, scale, pads, dir, pitch) {
  const DEEP = 16, wide = min(pitch ? pitch * 0.5 : 6, 6), rows = new Float32Array(DEEP), metal = new Uint8Array(DEEP), from = pads[0], p = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const g of geometries) {
    const v = g.attributes.position.array, i = g.index.array, kind = g.attributes.aKind.array;
    for (let t = 0; t < i.length; t += 3) {
      let near = false, z0 = 1e9, z1 = -1e9;
      for (let c = 0; c < 3; c++) {
        const o = i[t + c] * 3, x = v[o] * scale - from[0], y = v[o + 1] * scale - from[1], z = v[o + 2] * scale - from[2], d = x * dir[0] + y * dir[1] + z * dir[2];
        p[c * 3] = d; p[c * 3 + 1] = hypot(x - d * dir[0], y - d * dir[1], z - d * dir[2]); if (p[c * 3 + 1] < wide) near = true; z0 = min(z0, d); z1 = max(z1, d);
      }
      if (!near || z1 < -DEEP || z0 > 0.5) continue;
      for (let c = 0; c < 3; c++) {                         // where its edges cross the planes 0.5, 1.5, … behind the pad
        const a = c * 3, b = ((c + 1) % 3) * 3; if (p[a + 1] > wide || p[b + 1] > wide) continue;
        const lo = min(p[a], p[b]), hi = max(p[a], p[b]);
        for (let j = max(0, Math.ceil(-hi - 0.5)); j < DEEP && -j - 0.5 >= lo; j++) {
          const u = hi - lo < 1e-6 ? 0 : (-j - 0.5 - p[a]) / (p[b] - p[a]), away = p[a + 1] + (p[b + 1] - p[a + 1]) * u; if (away > rows[j]) { rows[j] = away; metal[j] = isMetal(kind[i[t] * 4]) ? 1 : 0; }
        }
      }
    }
  }
  if (rows[1] < 0.2 && rows[2] < 0.2) return null;
  // a bare tip and then its insulation; or a tab, and then the body it stands on, which no sleeve goes over
  const tip = max(rows[0], rows[1]); let bare = 0; while (bare < DEEP - 2 && metal[bare] && rows[bare] <= tip * 1.8 + 0.3) bare++;
  const over = max(rows[bare], rows[bare + 1]), pad = over < tip * 0.8, body = pad || over > tip * 1.8 + 0.3 || bare >= DEEP - 2, r = body ? tip : over,
    back = pad ? 2.6 : body ? max(2.6, min(bare - 0.6, 8)) : bare + 2.6;
  const q = (x) => Math.round(x * 20) / 20; return { back, bare: body ? 0 : bare, r: q(r), pitch: pitch && q(pitch) };
}
