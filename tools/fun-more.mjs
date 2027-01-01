// Contact sheets: one thing in many ways, side by side, for whoever models or wants to see what the words of a row do.
//   node tools/fun-more.mjs trim                      every thing of a family with every choice it has   → /fun.html?sheet=more-trim
//   node tools/fun-more.mjs gears-deco key            one row for each of these                          → ?sheet=more-gears-deco
//   node tools/fun-more.mjs --file x.json --name x    rows of looks as in a design                       → ?sheet=x
//        [[{ "use": "key", "stand": "drum", "label": "on a drum", … }, …], …]
//   --on wall|lid|drum|ball|wheel                     what they sit on; without it what suits them
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { initCore } from '../core/index.js';
import { packMesh } from '../core/geometry.js';
import { FAMILIES, LOOKS, artOf, dressUp } from '../core/fun/index.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const root = fileURLToPath(new URL('..', import.meta.url)), out = path.join(root, 'public/fun');
const PAINTS = ['#6d7f94', '#7d8a72', '#a08c74', '#8a7480'], GAP = 14;
const args = process.argv.slice(2), opt = (name) => {
  const k = args.indexOf(`--${name}`);
  return k < 0 ? null : args.splice(k, 2)[1];
};
const file = opt('file'), stand = opt('on'), given = opt('name');

// ---- which ways there are

/** The usual one, then one for each thing that can be said about it */
function ways(id) {
  const row = LOOKS[id], list = [{ use: id, label: row.name }];
  for (const [key, usual] of Object.entries(row.takes)) {
    if (key === 'seed') { list.push({ use: id, seed: 2, label: 'seed 2' }); continue; }
    if (key === 'face') continue;
    if (Array.isArray(usual)) usual.slice(1).forEach((v) => list.push({ use: id, [key]: v, label: `${key}: ${v}` }));
    else if (typeof usual === 'boolean') list.push({ use: id, [key]: !usual, label: `${key}: ${!usual}` });
    else if (typeof usual === 'number') for (const k of [0.5, 1.7]) {
      const v = Number.isInteger(usual) ? Math.max(usual > 1 ? 1 : 0, Math.round(usual * k)) : Math.round(usual * k * 100) / 100;
      if (v !== usual) list.push({ use: id, [key]: v, label: `${key}: ${v}` });
    }
  }
  return list;
}

// ---- what they stand on

// What stands to be looked at from the front; the rest is made for a lid
const WALL = new Set(['strips', 'mouths', 'eyes', 'screens', 'lettering', 'stickers', 'patterns', 'weather', 'lasers', 'plates']);
const roundOf = (r) => (/drum|wheel|ball/.test(r) ? r : null);

function cellOf(look) {
  const r = LOOKS[look.use], on = look.stand ?? stand ?? (WALL.has(r.family) ? 'wall' : 'lid'), print = r.lies === 'print',
    size = look.size ?? (r.lies === 'path' ? 140 : r.size[1]), high = /high/.test(r.of ?? '');
  const w = Math.max(56, Math.min(210, size * (print ? 1.25 : high ? 1 : 1.3)));
  return { look, on, w: roundOf(on) === 'ball' ? Math.max(w, 120) : w,
    high: on === 'lid' ? 16 : Math.max(44, Math.min(190, size * (print ? 0.85 : 1.05))), tall: on === 'lid' ? size : 0 };
}

function bodyOf({ on, w, high }, [x, y, z]) {
  if (on === 'drum') return new CylinderGeometry(high / 2, high / 2, w, 72).translate(x - high / 2 + 20, y, z + high / 2);
  if (on === 'post')
    return new CylinderGeometry(w / 2, w / 2, high, 72).rotateX(Math.PI / 2).translate(x - w / 2 + 20, y, z + high / 2);
  if (on === 'wheel') return new CylinderGeometry(high / 2, high / 2, 34, 72).rotateZ(Math.PI / 2).translate(x, y, z + high / 2);
  if (on === 'ball') return new SphereGeometry(w / 2, 64, 40).translate(x - w / 2 + 20, y, z + w / 2);
  return new BoxGeometry(on === 'lid' ? 96 : 36, w, high).translate(x, y, z + high / 2);
}

// Corners in the same place are one corner: the core wants closed bodies
function meshOf(geometry) {
  const p = geometry.attributes.position.array, idx = geometry.index.array, seen = new Map(), v = [], map = [];
  for (let k = 0; k < p.length; k += 3) {
    const at = [p[k], p[k + 1], p[k + 2]], key = at.map((q) => Math.round(q * 1000)).join();
    if (!seen.has(key)) { seen.set(key, v.length / 3); v.push(...at); }
    map.push(seen.get(key));
  }
  const i = [];
  for (let k = 0; k < idx.length; k += 3) {
    const t = [0, 1, 2].map((c) => map[idx[k + c]]);
    if (new Set(t).size === 3) i.push(...t);
  }
  return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}

const said = ({ use, ...more }) => [use, ...Object.values(more).filter((v) => typeof v !== 'object')].join(' ');

function sheet(name, rows) {
  const items = [], looks = [], labels = [];
  let base = 0, back = 0, k = 0;
  for (const row of rows) {
    const cells = row.map(cellOf), wide = cells.reduce((s, c) => s + c.w + GAP, -GAP), lid = cells.every((c) => c.on === 'lid');
    let left = wide / 2;
    for (const cell of cells) {
      const at = [-back, left - cell.w / 2, base], id = `s${k}`, { label, stand: _, ...look } = cell.look,
        mesh = meshOf(bodyOf(cell, at)), lies = LOOKS[look.use].lies, box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
      left -= cell.w + GAP;
      mesh.v.forEach((x, j) => { box.min[j % 3] = Math.min(box.min[j % 3], x); box.max[j % 3] = Math.max(box.max[j % 3], x); });
      items.push({ id, name: id, label: id, kind: 'part', use: id, link: 0, material: 'aluminium', look: 'aluminium', mesh, box,
        colour: look.wall ?? PAINTS[k % 4], finish: 'painted', mass: 1, com: at, on: null, plan: [] });
      delete look.wall;
      looks.push({ face: cell.on === 'lid' ? 'top' : 'front', ...(lies === 'path' ? { size: Math.min(150, cell.w * 0.9),
        along: 'the middle, left to right' } : {}), ...look, id: `${look.use}-${k}`, on: id });
      labels.push({ text: label ?? said(look), at: [at[0] + (cell.on === 'lid' ? 50 : 24), at[1], base + 3] });
      k++;
    }
    const tall = Math.max(...cells.map((c) => c.high)), up = Math.max(...cells.map((c) => c.tall));
    base += tall + (lid ? Math.max(20, up * 0.75) : 20);
    back += lid ? 110 : 46;
  }
  const links = [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0] }],
    done = dressUp({ items, links, paint: {}, limits: { mass: 13.6, budget: 9000 } }, looks, { artOf });
  for (const p of done.problems) console.log(`  !! ${p.id}: ${p.say}`);
  const min = [0, 1, 2].map((j) => Math.min(...items.map((i) => i.box.min[j]))),
    max = [0, 1, 2].map((j) => Math.max(...items.map((i) => i.box.max[j])));
  const text =
    JSON.stringify({ name, paint: {}, links, min, max, com: [0, 0, 0], bolts: [], wires: [], loops: [], welds: [], labels,
    items: items.map((i) => ({ ...i, box: undefined, mesh: packMesh(i.mesh) })), looks: done.looks });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `sheet-${name}.json`), text);
  console.log(`sheet-${name}: ${looks.length} things, ${Math.round(text.length / 1024)} kB, ${Math.round(done.kg * 1000)} g, $${Math.round(done.price)}`);
}

// no more than so many beside each other
const broken = (rows, most) => rows.flatMap(
  (r) => Array.from({ length: Math.ceil(r.length / most) }, (_, k) => r.slice(k * most, (k + 1) * most))
);

await initCore();
if (file) sheet(given ?? path.basename(file, '.json'), JSON.parse(fs.readFileSync(file, 'utf8')));
else {
  const ids = args.flatMap((word) => FAMILIES.find((f) => f.family === word)?.ids ?? [word]);
  for (const id of ids) if (!LOOKS[id]) throw new Error(`There is no "${id}" in the aisle, and no such family.`);
  if (!ids.length) throw new Error('Say which: a family or the ids of some things.');
  sheet(given ?? `more-${args[0]}`, broken(ids.map(ways), 9));
}
