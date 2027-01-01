// Three pieces of metal on their own, folded, for looking at the metal and nothing else: big.html?sample=0..1. No solids needed.
import { cellsUnder, gridOf } from '../../tools/bigcells.mjs';
import { along, outline } from './bands.js';

const b64 = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192)); return btoa(s); };
function slab(nx, ny, at) {                                   // a thin closed sheet over a grid: at(u, v) → [middle, normal], both sides and the rim
  const v = [], i = [], q = (x, y, s) => (s * (nx + 1) * (ny + 1)) + y * (nx + 1) + x;
  for (const s of [0.5, -0.5]) for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { const [p, n, t] = at(x / nx, y / ny); v.push(...p.map((a, k) => a + n[k] * t * s)); }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { i.push(q(x, y, 0), q(x + 1, y, 0), q(x + 1, y + 1, 0), q(x, y, 0), q(x + 1, y + 1, 0), q(x, y + 1, 0), q(x, y, 1), q(x + 1, y + 1, 1), q(x + 1, y, 1), q(x, y, 1), q(x, y + 1, 1), q(x + 1, y + 1, 1)); }
  const rim = (a, b) => i.push(a, a + (nx + 1) * (ny + 1), b, b, a + (nx + 1) * (ny + 1), b + (nx + 1) * (ny + 1));
  for (let x = 0; x < nx; x++) { rim(q(x, 0, 0), q(x + 1, 0, 0)); rim(q(x + 1, ny, 0), q(x, ny, 0)); } for (let y = 0; y < ny; y++) { rim(q(0, y + 1, 0), q(0, y, 0)); rim(q(nx, y, 0), q(nx, y + 1, 0)); }
  const m = { v: Float32Array.from(v), i: Uint32Array.from(i) }; for (let k = 0; k < i.length; k += 3) { /* outwards */ const t = m.i[k + 1]; void t; } return m;
}
function tube([x0, y0, z0], [x1, y1, z1], t) {                // a square tube along x
  const v = [], i = [], ring = (x, d) => [[x, y0 + d, z0 + d], [x, y1 - d, z0 + d], [x, y1 - d, z1 - d], [x, y0 + d, z1 - d]]; for (const [x, d] of [[x0, 0], [x1, 0], [x0, t], [x1, t]]) for (const p of ring(x, d)) v.push(...p);
  for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; i.push(k, 4 + n, 4 + k, k, n, 4 + n); i.push(8 + k, 12 + k, 12 + n, 8 + k, 12 + n, 8 + n); i.push(k, 8 + k, 8 + n, k, 8 + n, n); i.push(4 + k, 12 + n, 12 + k, 4 + k, 4 + n, 12 + n); }
  return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}
function loop(circles, { t, lug, w, pitch }, [cx, cy, cz]) {      // a rubber band round circles in the plane of x and z: smooth inside, lugs outside, left and right half a step apart
  const line = outline(circles), v = [], i = [], count = 2 * Math.round(line.length / (2 * pitch)), P = line.length / count, halves = [[-w / 2, 0], [0, w / 2]];
  halves.forEach(([y0, y1], h) => {
    const ring = []; for (let k = 0; k < count; k++) { const up = (k + h) % 2 === 0; for (const [f, o] of up ? [[0.05, t - 10], [0.2, t - 10 + lug], [0.8, t - 10 + lug], [0.95, t - 10]] : [[0.3, t - 10], [0.7, t - 10]]) ring.push([(k + f) * P, o]); }
    const base = v.length / 3, n = ring.length, put = (s, o, y) => { const [x, z] = along(line, s, o); v.push(cx + x, cy + y, cz + z); };
    for (const y of [y0, y1]) for (const o of [0, 1]) for (const r of ring) put(r[0], o ? r[1] : -10, y);
    for (let k = 0; k < n; k++) { const m = (k + 1) % n, q = (side, o, a) => base + (2 * side + o) * n + a; i.push(q(0, 1, k), q(1, 1, m), q(0, 1, m), q(0, 1, k), q(1, 1, k), q(1, 1, m), q(0, 0, k), q(0, 0, m), q(1, 0, m), q(0, 0, k), q(1, 0, m), q(1, 0, k), q(0, 0, k), q(0, 1, k), q(0, 1, m), q(0, 0, k), q(0, 1, m), q(0, 0, m), q(1, 0, k), q(1, 1, m), q(1, 1, k), q(1, 0, k), q(1, 0, m), q(1, 1, m)); }
  });
  return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}
function drum(r, w, [cx, cy, cz], spokes = 0) {                // a wheel about y; with spokes one sees that it turns
  const v = [], i = [], n = 48, at = (k, rr, y) => v.push(cx + rr * Math.cos((2 * Math.PI * k) / n), cy + y, cz + rr * Math.sin((2 * Math.PI * k) / n)); for (const y of [-w / 2, w / 2]) { for (let k = 0; k < n; k++) at(k, spokes && (k * spokes) % n < spokes * 2 ? r * 0.86 : r, y); v.push(cx, cy + y, cz); }
  for (let k = 0; k < n; k++) { const m = (k + 1) % n, B = n + 1; i.push(k, B + m, m, k, B + k, B + m, n, k, m, B + n, B + m, B + k); } return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}
const fold = (x, c, w) => Math.max(0, 1 - Math.abs(x - c) / w), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function sample(k = 1) {
  const bonnet = slab(10, 10, (u, v) => { const x = -500 + 1000 * u, y = -640 + 1280 * v, z = 900 - 0.00013 * x * x - 0.00006 * y * y, n = [0.00026 * x, 0.00012 * y, 1], l = Math.hypot(...n); return [[x, y, z], n.map((a) => a / l), 1]; });
  const door = slab(8, 8, (u, v) => { const x = -520 + 1040 * u, z = 80 + 620 * v, y = 1250 + 24 * Math.sin(v * 2.6); return [[x, y, z], [0, 1, 0], -1]; });
  const rail = tube([-800, -1150, 120], [800, -1050, 220], 4), beam = tube([-800, -1550, 120], [800, -1470, 200], 3);
  const wing = slab(6, 6, (u, v) => { const x = 700 + 900 * u, z = 60 + 760 * v; return [[x, 700 + 70 * Math.sin(v * 1.9), z], [0, 1, 0], -1]; });
  const parts = [
    { id: 'bonnet', mesh: bonnet, grid: { na: 6, nb: 4, wall: 1 }, colour: '#a63226', field: ([x, y, z]) => [x - 0.24 * k * 420 * clamp((x + 100) / 600) * (0.8 + 0.3 * y / 640), y, z + Math.sqrt(k) * (300 * fold(x, 0, 480) + 60 * fold(x, 330, 160) * Math.sign(y + 80))] },
    { id: 'door', mesh: door, grid: { na: 5, nb: 4, wall: 1 }, colour: '#d8d4c8', field: ([x, y, z]) => [x, y - Math.sqrt(k) * 210 * Math.max(0, 1 - Math.hypot(x - 90, (z - 330) * 1.3) / 520), z], dents: [{ at: [-300, 1274, 420], n: [0, -1, 0], a: 55, R: 210, deep: 34, t: 1.2 }] },
    { id: 'rail', mesh: rail, grid: { na: 6, nb: 1, wall: 4, hollow: true }, colour: '#c9c6bd', field: ([x, y, z]) => [x - 300 * k * clamp((x - 100) / 700), y + 170 * k * fold(x, 260, 540), z + 90 * k * fold(x, 260, 540)] },
    { id: 'beam', mesh: beam, grid: { na: 5, nb: 1, wall: 3, hollow: true }, colour: null, field: ([x, y, z]) => [x, y - 330 * k * fold(x, 0, 800), z] },
    { id: 'wing', mesh: wing, grid: { na: 5, nb: 3, wall: 1 }, colour: '#a63226', field: ([x, y, z]) => [x - 190 * k * clamp((x - 900) / 600), y + Math.sqrt(k) * (140 * fold(x, 1180, 300) - 60 * fold(x, 1420, 180)) + (x > 1150 && z > 440 ? 90 * k * (z - 440) / 380 : 0), z], torn: (s, a, b, along) => along && a === 2 && b >= 1 },
  ];
  const links = [{ id: 'frame', label: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1], wheel: false, limits: null }], items = [], form = { t: 0.5, e: 'form', side: 0, ms: 60, spent: 60000, items: [], dents: [], torn: [] };
  parts.forEach((p, i) => {
    const cells = gridOf(p.mesh, p.grid); items.push({ id: p.id, label: p.id, name: p.id, kind: 'part', link: 0, material: 'steel-mild', look: 'steel-scale', colour: p.colour, finish: p.colour ? 'paint' : null, mass: 10, mesh: { v: b64(p.mesh.v), i: b64(p.mesh.i) }, cells });
    form.items.push({ i, cells: b64(cellsUnder({ cells }, p.field)) }); for (const d of p.dents ?? []) form.dents.push({ i, ...d, deep: d.deep * k });
    if (p.torn && k > 0.3) cells.seams.forEach((s, seam) => { const [a, b] = cells.grid[s.i]; if (p.torn(s, a, b, cells.grid[s.j][0] !== a)) form.torn.push({ i, seam }); });
  });
  // a band as that of a digger: sprocket with teeth at the back, idler at the front, three rollers on the ground
  const AT = [-3300, -900, 252], wheels = [[0, 0, 170], [1240, -8, 162], [310, -92, 78], [620, -92, 78], [930, -92, 78]], round = wheels.map(([x, z, r]) => [x, z, r + 10]), whole = (id, mesh, more) => ({ id, label: id, name: id, kind: 'part', link: 0, material: 'steel-mild', look: 'steel-scale', colour: null, finish: null, mass: 30, mesh: { v: b64(mesh.v), i: b64(mesh.i) }, ...more });
  links.push({ id: 'sprocket', label: 'sprocket', parent: 0, type: 'spin', at: AT, axis: [0, 1, 0], wheel: false, limits: null });
  items.push(whole('track', loop(round, { t: 24, lug: 22, w: 230, pitch: 48 }, AT), { material: 'rubber', look: 'rubber', mass: 45 }));
  wheels.forEach(([x, z, r], k) => items.push(whole(k ? `roller_${k}` : 'sprocket', drum(r - 1, k > 1 ? 150 : 60, [AT[0] + x, AT[1], AT[2] + z], k ? 0 : 12), k ? {} : { link: 1 })));
  const drives = [{ id: 'band', type: 'track', works: true, band: { item: 'track', link: 'sprocket', axis: [0, -1, 0], cord: 10, circles: wheels.map(([x, z, r]) => [AT[0] + x, AT[1], AT[2] + z, r]) } }];
  // a battery lead along the beam: what is tied to metal goes where the metal goes
  const lead = Array.from({ length: 24 }, (_, n) => [-760 + (1520 * n) / 23, -1510 + 6 * Math.sin(n), 208]), beamAt = parts.find((p) => p.id === 'beam').field; form.wires = [{ i: 0, path: lead.map((p) => beamAt(p).map((x) => Math.round(x * 10) / 10)) }];
  const wires = [{ id: 'lead', kind: 'power', from: 'beam', to: 'beam', path: lead, od: 15, conductors: 1, colours: ['#b3261e'], ends: [{ type: 'ring', at: lead[0], dir: [1, 0, 0] }, { type: 'ring', at: lead[23], dir: [-1, 0, 0] }] }];
  const marks = [
    { t: 0.5, e: 'hit', by: null, on: 0, item: 'rail', at: [-2.4, -2.2, 0], dir: [0, 0, 1], J: 12200, Ns: 5490, how: 'floor', floor: true, ms: 24, N: 240000 },
    { t: 0.5, e: 'crater', at: [-2.4, -2.2, 0], r: 0.14, deep: 20, mm3: 430000 }, { t: 0.5, e: 'crack', at: [-2.4, -2.2, 0], r: 0.14, rays: [[0.3, 1.1], [1.2, 0.7], [2.2, 1.5], [3.3, 0.9], [4.1, 1.3], [5.4, 0.8]] },
    { t: 0.4, e: 'wet', at: [-4.2, 0.4, 0], r: 0.8, of: 'oil' }, { t: 0.4, e: 'wet', at: [-2.6, 1.8, 0], r: 0.7, of: 'water' }, { t: 0.4, e: 'wet', at: [-4.6, 2.8, 0], r: 0.55, of: 'fuel' },
    { t: 0.2, e: 'steam', side: 0, item: 'rail', on: true }, { t: 0.3, e: 'spray', side: 0, item: 'beam', at: [-700, -1510, 160], dir: [-0.6, 0.3, 0.75], of: 'oil', on: true },
  ].sort((a, b) => a.t - b.t);
  const robot = { name: 'Sample', class: 'car', paint: {}, mass: 1200, com: [0, 0, 0.4], min: [-1, -1.6, 0], max: [1.6, 1.3, 1], size: [2, 3, 1], links, items, bolts: [], wires, loops: [], welds: [], drives, ropes: [], pins: [] };
  const pose = new Float32Array(120 * 7); for (let f = 0; f < 120; f++) pose[7 * f + 6] = 1;
  const turns = new Float32Array(240); for (let f = 0; f < 120; f++) turns.set([(f / 60) * 6, 6], 2 * f);
  return [{ k: 'head', v: 1, id: 'sample', fps: 60, arena: { box: 24, lid: 9, class: 'car' }, seconds: 2, robots: [robot], sides: [{}] }, { k: 'chunk', t0: 0, n: 120, bodies: ['0:frame'], pose: b64(pose), spins: ['0:sprocket'], spin: b64(turns), gauges: [], events: [form, ...marks] }, { k: 'end', t: 2, result: {} }];
}
