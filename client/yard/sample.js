// A machine for the page /yard.html and for the test: a field mower with a drum in front, 1.2 t, in the form that GET /bench has (SPEC.md, 7).
// It only has to be as heavy, as large and as well fitted as what agents build. In a match nothing of this file is used.
// Millimetres in the frame of the robot: x forward, y to the left, z up. steps(): how it comes into being, one change after the other.
import { wheel } from './donors.js';
import { Shape } from './kit.js';

const M = 0.001, STEEL = 7.85e-6;                                  // kg in a mm3
const LOOKS = { rubber: ['rubber', '#26272a'], dark: ['steel', '#33383c'], mill: ['steel', null], steel: ['steel', null], frame: ['paint', '#1f5b4c'], red: ['paint', '#c8402a'], yellow: ['paint', '#e8a92c'], duck: ['paint', '#a9c4b0'], blue: ['paint', '#2f6f86'], brass: ['brass', null], linen: ['paint', '#ece4d2'], chrome: ['chrome', null], copper: ['copper', null], rust: ['steel-scale', null] };

const text = (list) => { const b = new Uint8Array(list.buffer); let s = ''; for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192)); return btoa(s); };

// The triangles of a Shape (metres) as a mesh of the model (mm), one run of colour after the other
function meshOf(shape, names) {
  const v = Float32Array.from(shape.v, (x) => Math.round(x / M * 100) / 100), runs = new Map();
  for (let k = 0; k < shape.i.length; k += 3) {
    const a = shape.i[k], key = shape.c.slice(a * 3, a * 3 + 3).map((x) => x.toFixed(3)).join();
    if (!runs.has(key)) runs.set(key, []);
    runs.get(key).push(shape.i[k], shape.i[k + 1], shape.i[k + 2]);
  }
  const index = [], tints = [];
  for (const [key, list] of runs) { const [look, colour] = LOOKS[names.get(key)] ?? LOOKS.steel; tints.push({ from: index.length / 3, to: (index.length + list.length) / 3, look, colour, moves: null }); index.push(...list); }
  return { mesh: { v: text(v), i: text(Uint32Array.from(index)) }, tints };
}
const names = new Map();
for (const name of Object.keys(LOOKS)) { const s = new Shape(); try { s.block(name, [0, 0, 0], [1, 1, 1]); names.set(s.c.slice(0, 3).map((x) => x.toFixed(3)).join(), name); } catch { /* not a surface of the yard */ } }

const LINKS = ['frame', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'drum'];
const items = [], joints = [], bolts = [], made = {};

// draw(shape): in metres, in the frame of the robot
function item(id, kind, mass, draw, more = {}) {
  const shape = new Shape(); draw(shape);
  const { mesh, tints } = meshOf(shape, names), { use = id, link = 'frame', process = null, ...rest } = more;
  items.push({ id, label: id.replaceAll('_', ' '), name: rest.name ?? id.replaceAll('_', ' '), kind, use, link: LINKS.indexOf(link), material: 'steel-s355', look: 'steel', colour: null, finish: 'raw', mass, sticker: false, on: null, plan: null, mesh, auto: false, tints, ...rest });
  if (kind === 'part') made[use] = { process: process ?? 'cut', material: 'steel-s355', thickness: rest.thick ?? 10 };
}
const tubeKg = (w, h, t, l) => STEEL * (w * h - (w - 2 * t) * (h - 2 * t)) * l;
const mm = (list) => list.map((x) => x * M);
const box = (s, look, at, size, bevel = 6) => s.block(look, mm(at), mm(size), { bevel: bevel * M });
function bolted(a, b, size, places, dir, length = 40, grade = '8.8') {
  joints.push({ a, b, type: 'bolts', size, grade, bolts: [bolts.length, places.length] });
  for (const at of places) bolts.push({ item: b, to: a, size, grade, at, dir, length, nut: false });
}
const welded = (a, b, path) => joints.push({ a, b, type: 'weld', at: path[0], path });

// ---- the frame: two rails, four cross members between them, welded all round
for (const [q, s] of [[1, 'l'], [-1, 'r']]) item(`rail_${s}`, 'part', tubeKg(80, 120, 6, 2200), (o) => { box(o, 'frame', [0, q * 340, 470], [2200, 80, 120], 8); for (const x of [-1, 1]) box(o, 'dark', [x * 1098, q * 340, 470], [5, 66, 106], 1); }, { use: 'rail', process: 'mill', thick: 80 });
for (const [k, x] of [-1040, -330, 330, 1040].entries()) {
  item(`cross_${k + 1}`, 'part', tubeKg(80, 100, 6, 600), (o) => box(o, 'frame', [x, 0, 470], [80, 600, 100], 8), { use: 'cross', process: 'mill', thick: 80 });
  for (const [q, s] of [[1, 'l'], [-1, 'r']]) welded(`rail_${s}`, `cross_${k + 1}`, [[x - 40, q * 300, 520], [x + 40, q * 300, 520], [x + 40, q * 300, 420], [x - 40, q * 300, 420], [x - 40, q * 300, 520]]);
}
// ---- axles in blocks under the rails, wheels
for (const [x, e] of [[780, 'f'], [-780, 'r']]) {
  for (const [q, s] of [[1, 'l'], [-1, 'r']]) {
    item(`block_${e}${s}`, 'part', 9.2, (o) => { box(o, 'red', [x, q * 340, 345], [170, 76, 130], 14); o.rod('dark', mm([x, q * 378, 320]), mm([x, q * 384, 320]), 0.062, { seg: 28 }); }, { use: 'block', process: 'mill', thick: 76 });
    bolted(`rail_${s}`, `block_${e}${s}`, 'M16', [[x - 60, q * 340, 280], [x + 60, q * 340, 280]], [0, 0, 1], 150);
  }
  item(`axle_${e}`, 'shaft', 41, (o) => { o.rod('steel', mm([x, -470, 320]), mm([x, 470, 320]), 0.042, { seg: 32, bevel: 0.1 }); for (const q of [-1, 1]) { o.rod('steel', mm([x, q * 440, 320]), mm([x, q * 462, 320]), 0.105, { seg: 36, bevel: 0.06 }); } }, { use: 'axle-84', name: 'Axle, 84 mm' });
  joints.push({ a: `block_${e}l`, b: `axle_${e}`, type: 'press', at: [x, 340, 320], dir: [0, 1, 0] });
  for (const [q, s] of [[1, 'l'], [-1, 'r']]) {
    const id = `wheel_${e}${s}`;
    item(id, 'wheel', 62, (o) => wheel(o, mm([x, q * 580, 320]), 0.30, 0.235, { rim: 0.52, lugs: 16, colour: 'linen', deep: 0.42 }), { use: 'wheel-tractor-640', name: 'Tractor wheel, 640 mm', link: id });
    bolted(`axle_${e}`, id, 'M20', Array.from({ length: 6 }, (_, k) => [x + 78 * Math.cos((k / 6) * 6.283), q * 634, 320 + 78 * Math.sin((k / 6) * 6.283)]), [0, -q, 0], 60);
  }
}
// ---- the engine across the back of the frame, with two lifting bars; its gearbox, tank and battery
item('engine', 'motor', 236, (o) => {
  box(o, 'red', [-420, 0, 700], [560, 330, 260], 26); box(o, 'dark', [-420, 0, 575], [520, 420, 90], 16);
  for (let k = 0; k < 9; k++) box(o, 'mill', [-640 + k * 55, 0, 905], [16, 300, 170], 4);
  box(o, 'red', [-420, 0, 1005], [470, 220, 60], 22);
  for (const q of [-1, 1]) { o.rod('yellow', mm([-590, q * 200, 1072]), mm([-250, q * 200, 1072]), 0.024, { seg: 20 }); for (const x of [-590, -250]) box(o, 'yellow', [x, q * 200, 940], [30, 24, 290], 6); }
  o.turn('dark', [[0, 0], [0.20, 0], [0.21, 0.01], [0.21, 0.06], [0.05, 0.07], [0, 0.07]], { at: mm([-140, 0, 700]), rot: [0, 90, 0], seg: 40 });
  o.pipe('rust', [[-0.56, 0.17, 0.90], [-0.56, 0.255, 0.92], [-0.66, 0.27, 0.98], [-0.72, 0.27, 1.10], [-0.72, 0.27, 1.26]], 0.034, { seg: 16 });
  o.rod('brass', mm([-300, 212, 640]), mm([-300, 232, 640]), 0.03, { seg: 6 });
}, { use: 'diesel-2', name: 'Two-cylinder diesel, 24 kW', hold: [-200, 200].map((y) => ({ kind: 'bar', at: [-420, y, 1072], along: [1, 0, 0], r: 24 })) });
bolted('cross_2', 'engine', 'M16', [[-660, 170, 620], [-660, -170, 620], [-180, 170, 620], [-180, -170, 620]], [0, 0, -1], 90);
item('gearbox', 'gearmotor', 88, (o) => { box(o, 'blue', [90, 0, 690], [260, 290, 310], 30); box(o, 'blue', [90, 0, 545], [320, 350, 34], 8); for (const q of [-1, 1]) o.turn('steel', [[0, 0], [0.09, 0], [0.09, 0.016], [0.045, 0.02], [0.045, 0.06], [0, 0.06]], { at: mm([90, q * 145, 690]), rot: [q * -90, 0, 0], seg: 32 }); o.rod('dark', mm([-60, 0, 700]), mm([-30, 0, 700]), 0.07, { seg: 28 }); }, { use: 'gear-angle-30', name: 'Angle gearbox' });
bolted('cross_3', 'gearbox', 'M12', [[-40, 150, 562], [-40, -150, 562], [220, 150, 562], [220, -150, 562]], [0, 0, -1], 50);
item('tank', 'tank', 46, (o) => { o.rod('linen', mm([-900, -290, 665]), mm([-900, 290, 665]), 0.135, { seg: 40, bevel: 0.18 }); for (const q of [-1, 1]) { box(o, 'dark', [-900, q * 190, 540], [220, 40, 20], 4); o.turn('dark', [[0.136, -0.02], [0.142, -0.02], [0.142, 0.02], [0.136, 0.02]], { at: mm([-900, q * 190, 665]), rot: [90, 0, 0], seg: 40 }); } o.rod('red', mm([-900, 90, 795]), mm([-900, 90, 822]), 0.035, { seg: 24 }); }, { use: 'tank-fuel-30', name: 'Fuel tank, 30 l' });
bolted('cross_1', 'tank', 'M12', [[-985, 190, 550], [-985, -190, 550], [-815, 190, 550], [-815, -190, 550]], [0, 0, -1], 40);
item('battery', 'battery', 43, (o) => { box(o, 'dark', [470, 0, 635], [240, 340, 210], 12); box(o, 'duck', [470, 0, 745], [236, 336, 20], 6); for (const q of [-1, 1]) o.rod('brass', mm([540, q * 110, 750]), mm([540, q * 110, 778]), 0.011, { seg: 16 }); }, { use: 'battery-12-180', name: 'Lorry battery, 12 V' });
joints.push({ a: 'cross_3', b: 'battery', type: 'strap', at: [470, 0, 640], dir: [0, 0, 1], n: 2 });
// ---- the drum on two arms
for (const [q, s] of [[1, 'l'], [-1, 'r']]) {
  item(`arm_${s}`, 'part', 45, (o) => o.slab('yellow', [[0.70, 0.40], [1.10, 0.38], [1.58, 0.32], [1.64, 0.37], [1.64, 0.49], [1.58, 0.54], [1.12, 0.60], [0.70, 0.56]], 0.03, { at: [0, q > 0 ? 0.41 : -0.38, 0], rot: [90, 0, 0], bevel: 0.004 }), { use: 'arm', process: 'cut', thick: 30 });
  bolted(`rail_${s}`, `arm_${s}`, 'M20', [[760, q * 412, 440], [760, q * 412, 505], [1020, q * 412, 440], [1020, q * 412, 505]], [0, -q, 0], 130, '10.9');
}
item('drum', 'roller', 318, (o) => {
  o.rod('steel', mm([1500, -376, 430]), mm([1500, 376, 430]), 0.045, { seg: 32 });
  o.rod('rust', mm([1500, -255, 430]), mm([1500, 255, 430]), 0.165, { seg: 48, bevel: 0.05 });
  for (let k = 0; k < 24; k++) { const a = k * 1.31, y = -222 + (k % 12) * 40.4, c = Math.cos(a), d = Math.sin(a); o.place(mm([1500 + c * 178, y, 430 + d * 178]), [0, (-a * 180) / Math.PI, 0], () => { o.block('red', [0, 0, 0], [0.044, 0.036, 0.055], { bevel: 0.004 }); o.block('steel', [0.026, 0, 0], [0.014, 0.036, 0.055], { bevel: 0.002 }); }); }
}, { use: 'drum-mulch-540', name: 'Mulching drum, 540 mm', link: 'drum', hold: [-316, 316].map((y) => ({ kind: 'bar', at: [1500, y, 430], along: [0, 1, 0], r: 45 })) });
for (const [q, s] of [[1, 'l'], [-1, 'r']]) bolted(`arm_${s}`, 'drum', 'M16', [0, 1, 2, 3].map((k) => [1500 + 66 * Math.cos(0.785 + k * 1.571), q * 414, 430 + 66 * Math.sin(0.785 + k * 1.571)]), [0, -q, 0], 60);
// ---- posts and plates
for (const [x, e] of [[640, 'f'], [-60, 'm']]) for (const [q, s] of [[1, 'l'], [-1, 'r']]) { item(`post_${e}${s}`, 'part', 4.4, (o) => box(o, 'frame', [x, q * 350, 735], [60, 60, 410], 6), { use: 'post', process: 'mill', thick: 60 }); welded(`rail_${s}`, `post_${e}${s}`, [[x - 30, q * 380, 531], [x + 30, q * 380, 531], [x + 30, q * 320, 531]]); }
for (const [q, s] of [[1, 'l'], [-1, 'r']]) { item(`side_${s}`, 'part', 47, (o) => o.slab('duck', [[-0.98, 0.56], [0.62, 0.56], [0.70, 0.64], [0.70, 0.94], [-0.80, 0.94], [-0.98, 0.80]], 0.01, { at: [0, q > 0 ? 0.391 : -0.381, 0], rot: [90, 0, 0], bevel: 0.002 }), { use: 'side', process: 'cut', thick: 10 }); bolted(`post_f${s}`, `side_${s}`, 'M12', [[640, q * 392, 620], [640, q * 392, 880], [-60, q * 392, 620], [-60, q * 392, 880]], [0, -q, 0], 40); }
// folded: its front edge goes down before the engine, a short lip at the back
item('lid', 'part', 56, (o) => { box(o, 'duck', [300, 0, 946], [850, 770, 10], 3); box(o, 'duck', [720, 0, 906], [10, 740, 80], 3); box(o, 'duck', [-120, 0, 930], [10, 740, 24], 3); },
  { use: 'lid', process: 'cut', thick: 10, work: { bends: [{ angle: -90, radius: 10, t: 10, length: 740 }, { angle: -90, radius: 10, t: 10, length: 740 }] } });
bolted('post_fl', 'lid', 'M12', [[640, 350, 952], [640, -350, 952], [-60, 350, 952], [-60, -350, 952]], [0, 0, -1], 40);

// ---- the hood over the drum. In crafted() it is made step by step out of a flat sheet
const HOOD = { use: 'hood', process: 'cut', thick: 5, work: { bends: [{ angle: -90, radius: 5, t: 5, length: 420 }, { angle: -90, radius: 5, t: 5, length: 420 }] } };
item('hood', 'part', 19, (o) => { box(o, 'yellow', [1500, 0, 665], [420, 906, 5], 2); for (const q of [-1, 1]) box(o, 'yellow', [1500, q * 450.5, 602], [420, 5, 126], 2); }, HOOD);
for (const [q, s] of [[1, 'l'], [-1, 'r']]) bolted(`arm_${s}`, 'hood', 'M12', [[1360, q * 453, 552], [1560, q * 453, 520]].map(([x, y, z]) => [x, y, Math.max(z, 545)]), [0, -q, 0], 40);

const wire = (id, label, from, to, path, od, colour, kind = 'power') => ({ id, label, from, to, path, od, conductors: 1, colours: [colour], sleeve: null, ties: [path[2]], slack: 60, awg: 2, kind, ends: [{ type: 'ring', at: path[0], dir: [0, 0, 1], strain: true }, { type: 'ring', at: path.at(-1), dir: [-1, 0, 0], strain: true }] });
const wires = [
  wire('starter', 'starter cable', 'battery.plus', 'engine.starter', [[540, 110, 780], [480, 190, 800], [360, 240, 700], [240, 262, 575], [0, 268, 560], [-120, 268, 575], [-200, 245, 640], [-300, 226, 640]], 12, '#c8281e'),
  wire('ground', 'ground strap', 'battery.minus', 'engine.block', [[540, -110, 780], [480, -190, 800], [360, -240, 700], [240, -262, 575], [0, -268, 560], [-120, -268, 575], [-160, -240, 600], [-190, -200, 590]], 12, '#1b1b1d'),
];

const LINK = (id, at, axis, wheel_) => ({ id, label: id.replaceAll('_', ' '), parent: id === 'frame' ? -1 : 0, type: id === 'frame' ? 'frame' : 'spin', at, axis, wheel: wheel_, limits: null });
const links = [LINK('frame', [0, 0, 0], [0, 0, 1], false), ...[['fl', 780, 1], ['fr', 780, -1], ['rl', -780, 1], ['rr', -780, -1]].map(([s, x, q]) => LINK(`wheel_${s}`, [x, q * 580, 320], [0, q, 0], true)), LINK('drum', [1500, 0, 430], [0, 1, 0], false)];

// The machine as far as these parts of it exist. Bolts keep their places in the list of joints
export function machine(ids = items.map((i) => i.id)) {
  const has = new Set(ids), list = items.filter((i) => has.has(i.id)), js = [], bs = [];
  for (const j of joints) { if (!has.has(j.a) || !has.has(j.b)) continue; if (!j.bolts) { js.push(j); continue; } js.push({ ...j, bolts: [bs.length, j.bolts[1]] }); bs.push(...bolts.slice(j.bolts[0], j.bolts[0] + j.bolts[1])); }
  const mass = list.reduce((s, i) => s + i.mass, 0);
  return { name: 'Haymaker', class: 'yard', mass, price: 0, size: [2660, 1400, 960], com: [0, 0, 560], min: [-1100, -700, 0], max: [1700, 700, 1260], paint: { base: '#e8a92c', accent: '#a9c4b0', trim: '#1f5b4c' }, links, items: list, joints: js, bolts: bs, welds: [], wires: wires.filter((w) => [w.from, w.to].every((p) => has.has(p.split('.')[0]))), loops: [], drives: [], ropes: [], pins: [], made, loose: [] };
}

const pick = (re) => items.filter((i) => re.test(i.id)).map((i) => i.id);
export const STEPS = [
  ['cuts two rails and four cross members', pick(/^(rail|cross)/)], ['puts the axles under it', pick(/^(block|axle)/)], ['takes four wheels off the tractor', pick(/^wheel/)],
  ['sets the engine', ['engine', 'gearbox']], ['tank and battery', ['tank', 'battery']], ['arms and drum', pick(/^(arm|drum)/)], ['plates', pick(/^(post|side|lid)/)],
];
// The same machine, but engine, gearbox, battery and two wheels come out of an old car (strip.js)
const OLD = { engine: { mid: [1400, -60, 640] }, battery: { mid: [1420, 480, 800] }, gearbox: { mid: [1330, 400, 560] }, wheel_fl: { mid: [1280, 775, 315], out: [0, 1, 0] }, wheel_fr: { mid: [1280, -775, 315], out: [0, -1, 0] } };
export function second(model) { model.donors = [{ id: 'hatchback', parts: Object.fromEntries(Object.entries(OLD).filter(([id]) => model.items.some((i) => i.id === id))) }]; return model; }

// The hood as an agent makes it by hand: a sheet, two holes, two bends, and onto the machine. → [{ model, change }] (a 'bench' message each)
export function crafted() {
  const hood = items.find((i) => i.id === 'hood'), rest = items.map((i) => i.id).filter((id) => id !== 'hood'), flat = new Shape(); box(flat, 'yellow', [1500, 0, 665], [420, 1146, 5], 2);
  const loose = (more) => ({ ...hood, link: undefined, size: undefined, ...more }), sheet = loose({ ...meshOf(flat, names), work: null }), on = (list) => ({ ...machine(rest), loose: list });
  const step = (model, what) => ({ model, change: { kind: 'part', ids: ['hood'], step: what } });
  return [step(on([sheet]), { do: 'stock' }), step(on([sheet]), { do: 'drill' }), step(on([loose({})]), { do: 'bend', angle: -90, radius: 5 }), { model: machine(), change: { kind: 'item', ids: ['hood'] } }];
}

// → [{ say, ids, model }], each with everything that came before
export function steps() { const all = []; return STEPS.map(([say, ids]) => { all.push(...ids); return { say, ids, model: machine([...all]) }; }); }
