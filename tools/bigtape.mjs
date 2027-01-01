// A made-up fight of two machines the size of a car, so that the page can be worked on without the simulation. The motion and the
// crushing are scripted, the solids, the cells and the form of the tape are real (BIG.md 4.1 and 4.2, SPEC.md section 7).
//   node tools/bigtape.mjs [out.ndjson]
// What happens: 3.0 s the red car hits the wall at 48 km/h. 7.5 s the truck drives into its left side. 12.2 s the car falls from a metre.
// In between everything else a big machine can suffer once: a burst hose, oil and water on the floor, a flat tyre, steam, a stalled engine.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as geometry from '../core/geometry.js';
import * as shapes from './bigshapes.mjs';
import { cellsUnder, extent, gridOf } from './bigcells.mjs';

const FPS = 60, CHUNK = 30, SOFT = 240;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const round = (x, n = 3) => Math.round(x * 10 ** n) / 10 ** n;

// ------------------------------------------------------------------------------------------------ the machines

const STEEL = { material: 'steel-mild', look: 'steel-scale' }, SKIN = { material: 'steel-mild', look: 'steel-scale', wall: 1.0 };
function hatch(kit) {
  const c = { ...shapes.HATCH, paint: '#a63226' }, out = [], add = (id, solid, o) => out.push({ id, solid, ...o });
  const box = (a, b) => kit.block(a, b), L = 5000;
  const grids = { bonnet: [6, 4], door_front_l: [5, 4], door_front_r: [5, 4], door_rear_l: [4, 4], door_rear_r: [4, 4], tailgate: [4, 3], bumper_front: [7, 2], bumper_rear: [5, 2], grille: [3, 1] };
  for (const p of shapes.carPanels(kit, c)) {
    if (['glass', 'lamps', 'lamps_rear'].includes(p.id)) { if (p.id !== 'glass') add(p.id, p.solid, { material: 'polycarbonate', look: 'polycarbonate', colour: p.colour }); continue; }
    if (p.id === 'shell') {
      const s = p.solid, part = (id, a, b, g) => { const one = kit.both(s, box(a, b)); if (!one.isEmpty()) add(id, one, { ...SKIN, colour: c.paint, grid: g }); };
      part('wing_l', [838, 0, -L], [L, L, L], [6, 3]); part('wing_r', [838, -L, -L], [L, 0, L], [6, 3]);
      part('roof', [-L, -L, 1290], [838, L, L], [6, 4]);
      part('sill_l', [-300, 0, -L], [838, L, 1290], [5, 2]); part('sill_r', [-300, -L, -L], [838, 0, 1290], [5, 2]);
      part('quarter_l', [-L, 0, -L], [-300, L, 1290], [6, 4]); part('quarter_r', [-L, -L, -L], [-300, 0, 1290], [6, 4]);
      continue;
    }
    const abs = p.look === 'abs'; add(p.id, p.solid, { material: abs ? 'abs' : 'steel-mild', look: abs ? 'abs' : 'steel-scale', colour: p.colour, wall: abs ? 3 : 1, grid: grids[p.id] });
  }
  const tube = (id, a, b, w, t, axis, g) => add(id, kit.cut(kit.block(a, b, 4, axis), kit.block(a.map((x, k) => x + ('xyz'[k] === axis ? -9 : t)), b.map((x, k) => x + ('xyz'[k] === axis ? 9 : -t)), 0, axis)), { ...STEEL, colour: w, wall: t, hollow: true, grid: [g, 1] });
  const frame = '#d9d7d0';
  tube('rail_l', [-1700, 430, 330], [1700, 510, 410], frame, 4, 'x', 10); tube('rail_r', [-1700, -510, 330], [1700, -430, 410], frame, 4, 'x', 10);
  tube('cross_front', [1700, -640, 330], [1760, 640, 410], frame, 3, 'y', 6); tube('cross_mid', [560, -430, 330], [620, 430, 410], frame, 3, 'y', 4); tube('cross_rear', [-1640, -430, 330], [-1580, 430, 410], frame, 3, 'y', 4);
  tube('hoop_l', [-300, 560, 410], [-250, 610, 1240], frame, 3, 'z', 4); tube('hoop_r', [-300, -610, 410], [-250, -560, 1240], frame, 3, 'z', 4); tube('hoop_top', [-300, -610, 1240], [-250, 610, 1290], frame, 3, 'y', 5);
  add('floor', kit.block([-1500, -640, 318], [560, 640, 320.5]), { ...STEEL, colour: null, wall: 2.5, grid: [7, 4] });
  add('tray', kit.block([620, -430, 420], [1690, 430, 422.5]), { ...STEEL, colour: null, wall: 2.5, grid: [5, 3] });
  const eng = shapes.engine(kit, {}).map((p) => ({ ...p, solid: kit.move(kit.turn(p.solid, 0, 0, 90), 1150, 0, 560) }));
  eng.forEach((p, k) => add(k ? `engine_${k}` : 'engine', p.solid, { material: 'steel-mild', look: p.look, colour: p.colour }));
  add('radiator', kit.cut(kit.block([1560, -330, 420], [1610, 330, 780], 6, 'x'), ...Array.from({ length: 21 }, (_, k) => kit.block([1500, -300, 446 + 15 * k], [1590, 300, 455 + 15 * k]))), { material: 'al6061', look: 'aluminium', colour: null, wall: 3, grid: [4, 3] });
  add('tank', kit.block([-1250, -330, 330], [-850, 330, 560], 40, 'y'), { material: 'abs', look: 'abs', colour: '#2c2f33' });
  add('battery', kit.block([-650, 200, 322], [-400, 380, 520], 8), { material: 'abs', look: 'abs', colour: '#1f2226' });
  for (const [n, x] of [['f', 1280], ['r', -1200]]) for (const s of [1, -1]) shapes.roadWheel(kit, { r: 300, w: 185, rim: 190 }).forEach((p, k) => add(`${k ? 'rim' : 'wheel'}_${n}${s > 0 ? 'l' : 'r'}`, kit.move(s > 0 ? p.solid : kit.turn(p.solid, 0, 0, 180), x, s * 715, 300), { material: k ? 'steel-mild' : 'rubber', look: p.look, colour: p.colour, wheel: [x, s * 715, 300, 0.3] }));
  return { name: 'Scrapheap Hatch', items: out, mass: 1240, com: [0.12, 0, 0.52] };
}

function truck(kit) {
  const out = [], add = (id, solid, o) => out.push({ id, solid, ...o }), yellow = '#d39a16', dark = '#3a3d42';
  const tube = (id, a, b, t, axis, g) => add(id, kit.cut(kit.block(a, b, 5, axis), kit.block(a.map((x, k) => x + ('xyz'[k] === axis ? -9 : t)), b.map((x, k) => x + ('xyz'[k] === axis ? 9 : -t)), 0, axis)), { ...STEEL, colour: dark, wall: t, hollow: true, grid: [g, 1] });
  tube('rail_l', [-1500, 400, 480], [1500, 500, 580], 5, 'x', 8); tube('rail_r', [-1500, -500, 480], [1500, -400, 580], 5, 'x', 8);
  tube('cross_front', [1400, -400, 480], [1500, 400, 580], 5, 'y', 4); tube('cross_mid', [-50, -400, 480], [50, 400, 580], 5, 'y', 4); tube('cross_rear', [-1500, -400, 480], [-1400, 400, 580], 5, 'y', 4);
  add('floor', kit.block([-1500, -500, 580], [1400, 500, 584]), { ...STEEL, colour: null, wall: 4, grid: [8, 3] });
  add('plough', kit.prism([[1500, 300], [1560, 180], [1760, 120], [1766, 126], [1572, 190], [1512, 304], [1512, 760], [1580, 980], [1572, 984], [1500, 764]], -900, 900), { ...STEEL, colour: yellow, wall: 10, grid: [6, 2] });
  add('lip', kit.prism([[1740, 112], [1900, 104], [1900, 116], [1760, 134]], -900, 900), { material: 'ar500', look: 'steel-ground', colour: null });
  for (const s of [1, -1]) add(`side_${s > 0 ? 'l' : 'r'}`, kit.prism([[-1380, 590], [1300, 590], [1300, 900], [700, 1180], [-900, 1180], [-1380, 940]], s > 0 ? 500 : -505, s > 0 ? 505 : -500), { ...STEEL, colour: yellow, wall: 5, grid: [7, 3] });
  add('lid', kit.block([-900, -500, 1180], [700, 500, 1184]), { ...STEEL, colour: yellow, wall: 4, grid: [5, 3] });
  add('screen', kit.block([-5, -500, -3], [600, 500, 3]).rotate(0, 25, 0).translate(704, 0, 1180), { ...STEEL, colour: yellow, wall: 5, grid: [4, 2] });
  const eng = shapes.engine(kit, {}).map((p) => ({ ...p, solid: kit.move(p.solid, -500, 0, 720) }));
  eng.forEach((p, k) => add(k ? `engine_${k}` : 'engine', p.solid, { material: 'steel-mild', look: p.look, colour: p.colour }));
  add('oil_tank', kit.add(kit.rod(150, -330, 330, { u: -1230, v: 760, n: 48 }), kit.rod(24, 900, 940, { axis: 'z', u: -1230, v: 120, n: 24 })), { ...STEEL, colour: '#5b6470', wall: 2 });
  for (const [n, x] of [['f', 950], ['r', -950]]) for (const s of [1, -1]) shapes.roadWheel(kit, { r: 430, w: 300, rim: 215, lug: 34, lugs: 19, chevron: 32, holes: 8, rimColour: '#b9bcc0', disc: 'steel-scale' }).forEach((p, k) => add(`${k ? 'rim' : 'wheel'}_${n}${s > 0 ? 'l' : 'r'}`, kit.move(s > 0 ? p.solid : kit.turn(p.solid, 0, 0, 180), x, s * 690, 464), { material: k ? 'steel-mild' : 'rubber', look: p.look, colour: p.colour, wheel: [x, s * 690, 464, 0.464] }));
  return { name: 'Plough', items: out, mass: 2350, com: [0.05, 0, 0.68] };
}

function modelOf(m) {
  const links = [{ id: 'frame', label: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1], wheel: false, limits: null }], items = [];
  for (const it of m.items) {
    const mesh = geometry.meshOf(it.solid), box = { lo: [0, 1, 2].map((k) => extent(mesh.v, [0, 1, 2].map((c) => +(c === k)))[0]), hi: [0, 1, 2].map((k) => extent(mesh.v, [0, 1, 2].map((c) => +(c === k)))[1]) };
    let link = 0;
    if (it.wheel) { const [x, y, z] = it.wheel, id = 'wheel_' + it.id.slice(-2); link = links.findIndex((l) => l.id === id); if (link < 0) { link = links.length; links.push({ id, label: id, parent: 0, type: 'spin', at: [x, y, z], axis: [0, 1, 0], wheel: true, limits: null }); } }
    it.link = link; it.box = box; it.mesh = mesh; it.cells = it.grid ? gridOf(mesh, { na: it.grid[0], nb: it.grid[1], wall: it.wall, hollow: it.hollow }) : null;
    items.push({ id: it.id, label: it.id.replaceAll('_', ' '), name: it.id, kind: 'part', use: null, link, material: it.material, look: it.look, colour: it.colour ?? null, finish: it.colour ? 'paint' : null, mass: 10, sticker: null, on: null, plan: null, mesh: geometry.packMesh(mesh), tints: undefined, auto: false,
      cells: it.cells && { ...it.cells, axes: it.cells.axes.map((a) => a.map((x) => round(x, 6))) } });
  }
  return { name: m.name, class: 'car', paint: { base: '#a63226', accent: '#e8e5dc', trim: '#222222' }, mass: m.mass, price: 0, size: [3.9, 1.7, 1.4], com: m.com, min: [-1.95, -0.85, 0], max: [1.95, 0.85, 1.43], links, items, bolts: [], wires: [], loops: [], welds: [], drives: [], ropes: [], pins: [] };
}

// ------------------------------------------------------------------------------------------------ what the blows do (mm, frame of the machine)

const bump = (x, c, w) => { const d = Math.abs(x - c) / w; return d < 1 ? (1 + Math.cos(Math.PI * d)) / 2 : 0; };
const fold = (x, c, w) => Math.max(0, 1 - Math.abs(x - c) / w);
/** Into the wall with the nose, a little more on the left. k 0..1 how far it has gone. */
function nose(k) {
  const D = 430 * k;
  return ([x, y, z], it) => {
    const id = it.id, more = 0.82 + 0.24 * clamp(y / 800, -1, 1), hard = /^engine/.test(id) ? 0 : 1, from = /^rail|tray/.test(id) ? 900 : 780;
    let G = clamp((x - from) / (1930 - from)); if (!hard) G = 0.16;
    if (/bumper_front|cross_front|^lamps$|grille|radiator/.test(id)) G = Math.max(G, 0.8);
    let dx = -D * more * G, dy = 0, dz = 0; const a = Math.sqrt(k);
    if (id === 'bonnet') { dz += a * (330 * fold(x, 1330, 470) + 40 * fold(x, 1640, 180) * Math.sign(y + 80)); dy += a * 30 * fold(x, 1500, 300); }
    if (/^wing/.test(id)) { const s = id.endsWith('l') ? 1 : -1; dy += s * a * (120 * fold(x, 1500, 330) - 46 * fold(x, 1120, 200)) * clamp((z - 260) / 350); dz += a * 60 * fold(x, 1400, 380); }
    if (/^rail/.test(id)) { const s = id.endsWith('l') ? 1 : -1; dy += s * a * (90 * fold(x, 1210, 340)) ; dz -= a * 70 * fold(x, 1360, 340); }
    if (id === 'tray') dz += a * 105 * fold(x, 1250, 430);
    if (/bumper_front|cross_front|grille/.test(id)) { dx -= a * 85 * fold(y, 260, 420); dz -= a * 50 * clamp((y + 200) / 800); }
    if (id === 'radiator') { dx += a * 60 * fold(y, 40, 260); }
    if (/^sill/.test(id)) { dx -= a * 36 * clamp((x - 300) / 530); dy += (id.endsWith('l') ? 1 : -1) * a * 26 * fold(x, 600, 300) * clamp((z - 500) / 500); }
    if (/^door_front/.test(id)) { const s = id.endsWith('l') ? 1 : -1; dx -= a * 26 * clamp((x + 100) / 900); dy += s * a * 48 * clamp((x - 100) / 700); }
    if (id === 'roof') dz += a * 34 * fold(x, -300, 420);
    if (id === 'floor') dz += a * 26 * fold(x, 240, 330);
    if (/^lamps$/.test(id)) dx += 0;
    return [x + dx, y + dy, z + dz];
  };
}
/** The plough into the left side, behind the front door. */
function flank(k) {
  const D = 340 * k, a = Math.sqrt(k);
  return ([x, y, z], it) => {
    const id = it.id, wide = Math.max(bump(x, 120, 1050), 0.96 * clamp(1 - (Math.abs(x - 120) - 560) / 420)), into = clamp((y + 500) / 1300), low = z < 1250 ? 1 - 0.25 * clamp((z - 300) / 900) : 0.45;
    let dy = -D * wide * into ** 1.4 * low, dz = 0, dx = 0;
    if (/^engine|tank|battery/.test(id)) dy *= 0.35;
    if (/^wheel|^rim|^lamps/.test(id)) dy = 0;
    if (id === 'roof') dz += a * 210 * fold(y, 120, 560) * wide;
    if (id === 'floor') dz += a * 120 * fold(y, 210, 330) * wide;
    if (/^cross_mid|^cross_rear/.test(id)) dz -= a * 80 * fold(y, 120, 320) * (id === 'cross_mid' ? 1 : 0.2);
    if (id === 'hoop_top') dz += a * 90 * fold(y, 100, 420);
    if (/^door_\w+_l/.test(id)) { dy += a * 60 * fold(z, 640, 260) * (1 - 0.5 * wide); dx += a * 30 * Math.sign(x - 120); }
    return [x + dx, y + dy, z + dz];
  };
}
/** From a metre down on its left wheels. */
function drop(k) { return ([x, y, z], it) => [x, y - (/^door_front_l|^sill_l/.test(it.id) ? 60 * k * clamp((z - 400) / 600) : 0), z - 70 * k * bump(x, 0, 1500) * (/^wheel|^rim/.test(it.id) ? 0 : 1)]; }
/** What the truck keeps of it. */
function shove(k) { return ([x, y, z], it) => { let dx = 0, dz = 0; if (/^plough|^lip/.test(it.id)) { dx -= k * 120 * bump(y, 240, 620); } if (/^rail/.test(it.id)) dz += k * 45 * fold(x, 700, 520); if (/^cross_front/.test(it.id)) dx -= k * 70 * bump(y, 200, 420); if (/^side/.test(it.id)) { dz += k * 26 * fold(x, 800, 500); } return [x + dx, y, z + dz]; }; }
const after = (f, g) => (g ? (p, it) => g(f(p, it), it) : f);

// ------------------------------------------------------------------------------------------------ the fight

export async function write(emit) {
  await geometry.initGeometry();
  const kit = new shapes.Kit(geometry.wasm()), sides = [hatch(kit), truck(kit)], models = sides.map(modelOf);
  emit({ k: 'head', v: 1, id: 'big-lab', fps: FPS, arena: { box: 24, lid: 9, class: 'car', place: 'yard' }, seconds: 20, robots: models, sides: models.map((m, k) => ({ robot: m.name, by: 'nobody', model: '', colour: ['#a63226', '#d39a16'][k] })) });

  const T1 = 2.977, T2 = 7.5, T3 = 12.2, END = 20, events = [], push = (t, e, more) => events.push({ t: round(t, 4), e, ...more });
  // where the two machines are. Frame: on the floor under the middle, x ahead
  const q = (yaw, pitch = 0, roll = 0) => { const [a, b, c] = [yaw / 2, pitch / 2, roll / 2], [cy, sy, cp, sp, cr, sr] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; return [sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy]; };
  const slide = (v, mu, t) => { const s = Math.max(0, Math.min(t, v / mu)); return v * s - mu * s * s / 2; };
  const poses = [
    (t) => {
      let x = -7.3, y = 1.2, z = 0, yaw = 0, pitch = 0, roll = 0;
      if (t < T1) { const s = Math.max(0, t - 0.4); x += 2.6 * s * s; } else { const s = t - T1, d = 0.066; x = 10.05 + (s < d ? 13.4 * s - 13.4 * s * s / (2 * d) : 0.442 - slide(1.5, 2.2, s - d)); yaw = 0.07 * smooth(s / 0.5); pitch = s < 0.6 ? 0.055 * Math.sin(Math.PI * clamp(s / 0.42)) * Math.exp(-3 * s) : 0; }
      if (t > T2) { const s = t - T2, d = 0.09; const v = 4.4, w = 0.32 * Math.min(1, s / d); y -= (s < d ? v * s * s / (2 * d) : v * d / 2 + slide(v, 6.6, s - d)) - 0 * w; yaw += 0.22 * smooth(s / 0.8); roll = -0.07 * Math.sin(Math.PI * clamp(s / 0.5)); }
      if (t > 10.3) { const up = smooth((t - 10.3) / 1.3), s = t - 11.75; roll += 0.35 * up; z = up * 1.0; if (s > 0) { const T = Math.sqrt(2 * 1.0 / 9.81); z = s < T ? 1.0 - 4.905 * s * s : 0.10 * bump(s, T + 0.14, 0.14); roll = s < T ? 0.35 : 0.35 * Math.max(0, 1 - (s - T) / 0.28); } }
      if (z < 0.3 && roll) z += Math.sin(Math.abs(roll)) * 0.72;
      return [x, y, z, ...q(yaw, pitch, roll)];
    },
    (t) => { let y = 9.7, pitch = 0; const s0 = T2 - Math.sqrt(2 * 5.2 / 4.9); if (t > s0 && t < T2) { const s = t - s0; y -= 2.45 * s * s; } if (t >= T2) { const s = t - T2; y = 4.5 - (s < 0.09 ? 7.1 * s - 15 * s * s : 0.5175 + slide(4.4, 6.6, s - 0.09)); pitch = 0.03 * bump(s, 0.15, 0.2); if (t > 9.2) y += 2.5 * smooth((t - 9.2) / 1.6); } return [9.75, y, 0, ...q(-Math.PI / 2, pitch, 0)]; },
  ];
  const spin = (side, l, t) => { const p = poses[side], h = 1 / 240, a = p(t - h), b = p(t + h), yaw = side ? -Math.PI / 2 : 0, v = ((b[0] - a[0]) * Math.cos(yaw) + (b[1] - a[1]) * Math.sin(yaw)) / (2 * h), r = l.at[2] / 1000; return Math.abs(p(t)[2]) > 0.1 ? 0 : v / r; };

  // forms and the frames while the metal is soft
  const items = sides.map((s) => s.items), done = [null, null];
  const middle = (it) => { const g = it.cells; return g ? g.grid.map(([a, b]) => { const x = (g.at[a] + g.at[a + 1]) / 2, y = (g.bt[b] + g.bt[b + 1]) / 2, z = (g.lo[2] + g.hi[2]) / 2; return [0, 1, 2].map((c) => g.axes[0][c] * x + g.axes[1][c] * y + g.axes[2][c] * z); }) : [it.box.lo.map((x, k) => (x + it.box.hi[k]) / 2)]; };
  const turn = ([x, y, z, w], v) => { const t = cross([x, y, z], v).map((a) => 2 * a), u = cross([x, y, z], t); return v.map((a, k) => a + w * t[k] + u[k]); };
  const bake = (side, t, field, { ms, spent, dents = [], torn = [], soft = 0 }) => {
    const mine = items[side].filter((it) => !it.wheel);
    if (soft) {
      const frames = Math.round(soft * SOFT), cells = mine.filter((it) => it.cells), n = cells.reduce((s, it) => s + it.cells.grid.length, 0);
      for (let f0 = 0; f0 < frames; f0 += 12) {
        const some = Math.min(12, frames - f0), out = new Int16Array(some * n * 7); let k = 0;
        for (let f = 0; f < some; f++) { const x = (f0 + f + 1) / frames, go = 1 - (1 - Math.min(1, x / 0.72)) ** 2, back = x > 0.72 ? 0.045 * Math.sin(Math.PI * (x - 0.72) / 0.28) * Math.exp(-2 * (x - 0.72)) : 0; for (const it of cells) { const c = cellsUnder(it, after(done[side] ?? ((p) => p), field(go * (1 - back)))); middle(it).forEach((m, j) => { const Q = [...c.slice(7 * j, 7 * j + 4)], p = turn(Q, m); for (let r = 0; r < 4; r++) out[k++] = Math.round(Q[r] * 32767); for (let r = 0; r < 3; r++) out[k++] = Math.max(-32768, Math.min(32767, Math.round((p[r] + 1000 * c[7 * j + 4 + r] - m[r]) * 10))); }); } }
        push(t - soft + (f0 + 1) / SOFT, 'soft', { side, step: round(1 / SOFT, 7), frames: b64(out) });
      }
    }
    const all = after(done[side] ?? ((p) => p), field(1)); done[side] = all;
    const rows = items[side].map((it, i) => ({ it, i })).filter(({ it }) => !it.wheel).map(({ it, i }) => ({ i, c: cellsUnder(it, all) })).filter(({ c }) => c.some((x, k) => Math.abs(x - (k % 7 === 3 ? 1 : 0)) > 2e-4));
    const at = (id) => items[side].findIndex((it) => it.id === id);
    push(t, 'form', { side, ms, spent, items: rows.map(({ i, c }) => ({ i, cells: b64(c) })), dents: dents.map(({ of, ...d }) => ({ i: at(of), ...d })), torn: torn.flatMap(({ of, line, way = 0, rows: some }) => { const it = items[side][at(of)]; return it.cells.seams.map((s, seam) => ({ s, seam })).filter(({ s }) => { const [a, b] = it.cells.grid[s.i], along = it.cells.grid[s.j][0] !== a; return along === !way && (way ? b : a) === line && (!some || some.includes(way ? a : b)); }).map(({ seam }) => ({ i: at(of), seam })); }) });
  };
  const dentOn = (side, id, p, n, o) => ({ of: id, at: p, n, t: 1.2, a: 30, R: 210, deep: 34, ...o });

  push(0.05, 'start', { side: 0, item: 'engine' }); push(0.1, 'start', { side: 1, item: 'engine' });
  push(T1, 'hit', { by: null, on: 0, item: 'bumper_front', with: null, at: [12, 1.3, 0.5], dir: [-1, 0, 0], J: 111000, Ns: 18400, how: 'wall', sparks: 40, ms: 66, N: 279000 });
  bake(0, T1 + 0.092, nose, { ms: 92, spent: 104000, soft: 0.092, torn: [{ of: 'wing_l', line: 3, rows: [1, 2] }, { of: 'bumper_front', line: 4 }, { of: 'bonnet', line: 3, way: 1, rows: [0, 1] }],
    dents: [dentOn(0, 'bonnet', [1180, 250, 868], [0.12, 0, 0.99], { deep: -26, a: 60, R: 230 })] });
  push(T1 + 0.05, 'burst', { side: 0, item: 'radiator', bar: 1.4 }); push(T1 + 0.1, 'steam', { side: 0, item: 'radiator', on: true });
  push(T1 + 0.3, 'wet', { at: [11.2, 1.35, 0], r: 0.55, of: 'water' }); push(T1 + 0.4, 'stall', { side: 0, item: 'engine' });
  push(5.2, 'start', { side: 0, item: 'engine' }); push(6.2, 'clutch', { side: 0, id: 'clutch', why: 'slips' });
  push(T2, 'hit', { by: 1, on: 0, item: 'door_front_l', with: 'plough', at: [9.75, 2.62, 0.55], dir: [0, -1, 0], J: 61000, Ns: 15800, how: 'crush', sparks: 30, ms: 88, N: 180000 });
  bake(0, T2 + 0.1, flank, { ms: 100, spent: 52000, soft: 0.1, torn: [{ of: 'door_front_l', line: 1, way: 1, rows: [1, 2, 3] }, { of: 'sill_l', line: 2 }],
    dents: [dentOn(0, 'door_rear_l', [-420, 838, 620], [0, -1, 0], { a: 45, deep: 46, R: 260 }), dentOn(0, 'quarter_l', [-900, 822, 780], [0, -1, 0], { deep: 30 }), dentOn(0, 'roof', [-600, -180, 1428], [0, 0, -1], { deep: 30, a: 75, R: 260 })] });
  bake(1, T2 + 0.102, shove, { ms: 100, spent: 9000, soft: 0.1, dents: [dentOn(1, 'side_l', [300, 505, 860], [0, -1, 0], { t: 5, a: 40, deep: 24, R: 190 })] });
  push(T2 + 0.12, 'tyre', { side: 0, item: 'wheel_rl', off: false });
  push(T2 + 0.2, 'wet', { at: [9.3, 1.2, 0], r: 0.4, of: 'fuel' });
  const T4 = 11.75 + Math.sqrt(2 / 9.81);
  push(T4, 'hit', { by: null, on: 0, item: 'wheel_fl', with: null, at: [9.9, -0.2, 0], dir: [0, 0, 1], J: 12200, Ns: 5490, how: 'floor', floor: true, sparks: 6, ms: 24, N: 240000 });
  push(T4 + 0.004, 'crater', { at: [9.9, -0.25, 0], r: 0.13, deep: 18, mm3: 402000 });
  push(T4 + 0.004, 'crack', { at: [9.9, -0.25, 0], r: 0.13, rays: [[0.3, 1.1], [1.2, 0.7], [2.2, 1.5], [3.3, 0.9], [4.1, 1.3], [5.4, 0.8], [5.9, 0.5]] });
  bake(0, T4 + 0.06, drop, { ms: 40, spent: 7100, soft: 0.05 });
  push(14.0, 'burst', { side: 1, item: 'oil_tank', bar: 180 }); push(14.0, 'spray', { side: 1, item: 'oil_tank', at: [-1230, 330, 760], dir: [-0.2, 0.9, 0.35], of: 'oil', on: true }); push(16.4, 'spray', { side: 1, item: 'oil_tank', at: [-1230, 330, 760], dir: [-0.2, 0.9, 0.35], of: 'oil', on: false });
  push(14.5, 'wet', { at: [10.7, 6.6, 0], r: 0.3, of: 'oil' }); push(15.5, 'wet', { at: [10.75, 6.6, 0], r: 0.75, of: 'oil' }); push(16.4, 'wet', { at: [10.8, 6.6, 0], r: 1.05, of: 'oil' });
  push(17, 'stall', { side: 1, item: 'engine' }); push(17.4, 'steam', { side: 0, item: 'radiator', on: false }); push(19.5, 'bell', {});
  events.sort((a, b) => a.t - b.t);

  const wheels = models.flatMap((m, side) => m.links.filter((l) => l.wheel).map((l) => ({ side, l, a: 0 })));
  for (let f0 = 0; f0 < END * FPS; f0 += CHUNK) {
    const pose = new Float32Array(CHUNK * 14), turns = new Float32Array(CHUNK * wheels.length * 2), t0 = f0 / FPS, gauges = [];
    for (let f = 0; f < CHUNK; f++) { const t = (f0 + f) / FPS; poses.forEach((p, k) => pose.set(p(t), (2 * f + k) * 7)); wheels.forEach((w, k) => { const v = spin(w.side, w.l, t); w.a += v / FPS; turns[(f * wheels.length + k) * 2] = w.a; turns[(f * wheels.length + k) * 2 + 1] = v; }); }
    for (let k = 0; k < 5; k++) { const t = t0 + k / 10; gauges.push([0, 1].map((side) => { const off = side ? t > 17 : t > T1 + 0.4 && t < 5.2, go = side ? t > 6 && t < 7.5 : t < T1; return { volts: 12.6, amps: 20, hurt: 0, engines: [{ item: 'engine', rpm: off ? 0 : go ? 4600 : 850, load: off ? 0 : go ? 0.9 : 0.1, C: side ? 88 : t > 3 ? 118 : 90 }], oil: side ? { bar: t > 14 ? 0 : 175, l: 60 - 12 * clamp((t - 14) / 2.4), C: 55 } : null, tyres: side ? [2, 2, 2, 2] : [2.2, 2.2, t > T2 + 0.1 ? 0 : 2.2, 2.2], fuel: 9 }; })); }
    emit({ k: 'chunk', t0, n: CHUNK, bodies: ['0:frame', '1:frame'], pose: b64(pose), spins: wheels.map((w) => `${w.side}:${w.l.id}`), spin: b64(turns), gauges, events: events.filter((e) => e.t >= t0 && e.t < t0 + CHUNK / FPS) });
  }
  emit({ k: 'end', t: END, result: { winner: 1, how: 'judges', t: END, say: '', score: [], stats: [], report: ['', ''] } });
  kit.free();
  return { sides, events };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2] ?? 'big.ndjson', lines = []; const t = Date.now();
  const { sides, events } = await write((l) => lines.push(JSON.stringify(l)));
  fs.writeFileSync(out, lines.join('\n') + '\n');
  const tris = sides.map((s) => s.items.reduce((n, i) => n + i.mesh.i.length / 3, 0)), cells = sides.map((s) => s.items.reduce((n, i) => n + (i.cells?.grid.length ?? 0), 0));
  console.log(`${out}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB, ${events.length} events, ${sides.map((s, k) => `${s.items.length} parts, ${tris[k]} triangles, ${cells[k]} cells`).join(' | ')}, ${Date.now() - t} ms`);
}
