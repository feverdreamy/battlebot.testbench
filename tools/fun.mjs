// Files for the lab page of looks (public/fun.html), made by the workshop's own code.
//   node tools/fun.mjs robots/dressed/rubber-duck.json …     compiles and dresses robots       → public/fun/on-<name>.json
//   node tools/fun.mjs --again robots/dressed/x.json         only the looks: the robot itself is taken from the last run, which is far quicker
//   node tools/fun.mjs eyes hats …   or   all                shelves, one thing on each stand  → public/fun/sheet-<family>.json
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { compile, initCore, model } from '../core/index.js';
import { packMesh, unpackMesh } from '../core/geometry.js';
import { classOf } from '../core/rules.js';
import { colourIn } from '../core/tints.js';
import { FAMILIES, LOOKS, artOf, dressUp, tell } from '../core/fun/index.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const root = fileURLToPath(new URL('..', import.meta.url)), out = path.join(root, 'public/fun');
fs.mkdirSync(out, { recursive: true });
function save(name, data) {
  const text = JSON.stringify(data);
  fs.writeFileSync(path.join(out, `${name}.json`), text);
  console.log(`${name}: ${Math.round(text.length / 1024)} kB`);
}

// What stands to be looked at from the front; the rest is made for a lid
const UPRIGHT = new Set(
  ['strips', 'mouths', 'eyes', 'screens', 'lettering', 'stickers', 'patterns', 'weather', 'lasers', 'finishes']
);
// somebody's own drawing: a fried egg with a grudge
const EGG = [
  ['#f7f4ea', 'M12 40 C2 22 20 4 40 10 C58 0 84 8 88 26 C102 38 92 62 72 60 C60 74 32 72 26 60 C12 60 8 50 12 40 Z'],
  ['#f0a51e', 'M34 38 A17 17 0 1 0 68 38 A17 17 0 1 0 34 38 Z'],
  [
    '#141414',
    'M40 29 L49 34 L47 37 L39 32 Z M62 29 L53 34 L55 37 L63 32 Z M44 38 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z M53 38 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 Z M43 49 Q51 42 60 49 L58 51 Q51 46 45 51 Z'
  ]
];
const WORDS = {
  lettering: 'CRUNCH', 'lettering-outlined': 'BONK', 'lettering-block': 'TANK', number: '86', 'brush-lettering': 'Lucky',
  'stencil-lettering': 'NO STEP', chalk: 'wash me'
};
const TURNED = new Set(['wings', 'tails', 'mascots']); // are flat, or look ahead: turned a little one sees what they are
const PAINTS = ['#6d7f94', '#7d8a72', '#a08c74', '#8a7480'];
// Large enough for what stands on it, so that small things can be looked at from near by
function roomFor(family, id) {
  const r = LOOKS[id];
  if (r.words || family === 'finishes' || family === 'patterns' || r.lies === 'print') return { w: 160, high: 112 };
  const size = id === 'cape' ? 110 : r.lies === 'path' ? 140 : r.size[1], up = UPRIGHT.has(family);
  return {
    w: Math.min(190, Math.max(56, size * (up ? 1.35 : 1.25))),
    high: up ? Math.min(120, Math.max(48, size * (/wide/.test(r.of) ? 0.75 : 1.2))) : 26, tall: up ? 0 : size
  };
}

// Rows of stands, the ones behind higher up
function rows(family, ids) {
  const rooms = ids.map((id) => ({ id, ...roomFor(family, id) })), gap = 18, whole = rooms.reduce((s, r) => s + r.w + gap, 0),
    tall = Math.max(...rooms.map((r) => r.high + (r.tall ?? 0) * 0.8)),
    n = Math.max(1, Math.round(Math.sqrt(whole / (tall * 2.4)))), out = [[]];
  let used = 0;
  for (const r of rooms) {
    if (used + r.w / 2 > whole / n && out.length < n) { out.push([]); used = 0; }
    out.at(-1).push(r);
    used += r.w + gap;
  }
  return out;
}

// Corners in the same place are one corner: the core wants closed bodies
function meshOf(geometry) {
  const p = geometry.attributes.position.array, idx = geometry.index.array, seen = new Map(), v = [], map = [];
  for (let k = 0; k < p.length; k += 3) {
    const at = [p[k], p[k + 1], p[k + 2]], key = at.map((x) => Math.round(x * 1000)).join();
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

function standOf(family, k, [x, y, z], deep, high, w) {
  if (family === 'finishes') return new SphereGeometry(62, 64, 40).scale(0.7, 1.25, 1).translate(x, y, z + 62);
  if (family === 'patterns' && k % 2)
    return new CylinderGeometry(70, 70, high, 64).rotateX(Math.PI / 2).translate(x - 40, y, z + high / 2);
  return new BoxGeometry(deep, w, high).translate(x, y, z + high / 2);
}

function sheet({ family, ids, name }) {
  const items = [], looks = [], labels = [], up = UPRIGHT.has(family), deep = up ? 44 : 100; let back = 0, base = 0, k = -1;
  for (const row of rows(family, ids)) {
   let left = (row.reduce((s, r) => s + r.w + 18, 0) - 18) / 2;
   const highest = Math.max(...row.map((r) => r.high)), tallest = Math.max(...row.map((r) => r.tall ?? 0));
   for (const { id, w, high } of row) {
    k++; const at = [-back, left - w / 2, base], [x, y, z] = at, item = `s${k}`, r = LOOKS[id]; left -= w + 18;
    items.push({ id: item, name: item, label: item, kind: 'part', use: item, link: 0, material: 'aluminium', look: 'aluminium', colour: PAINTS[k % 4], finish: 'painted', mass: 1, com: at,
      box: {
        min: [x - deep / 2, y - w / 2, z], max: [x + deep / 2, y + w / 2, z + high + (up ? 0 : r.size?.[1] ?? 0) * 0.8]
      }, on: null, plan: [], mesh: meshOf(standOf(family, k, at, deep, high, w)) });
    looks.push({ id, use: id, on: item, ...(r.lies === 'finish' ? {} : { face: up ? 'front' : 'top' }), ...(r.lies === 'path' ? { along: up && family !== 'strips' ? 'the top edge' : 'the middle, left to right', size: Math.min(140, w * 0.86) } : {}),
      ...(
        id === 'own-drawing' ? { paths: EGG } : id === 'own-picture' ? { picture: 'pic-900x760-0000000000000000' } : {}
      ), ...(WORDS[id] ? { text: WORDS[id] } : {}), ...(id === 'cape' ? { size: 110 } : {}), ...(
        TURNED.has(family) ? { turn: 62 } : {}
      ) });
    labels.push({ text: id, at: [x + deep / 2 + 4, y, z + 4] });
   }
   back += up ? 60 : 120; base += highest + (up ? 22 : Math.max(24, tallest * 0.55));
  }
  const links = [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0] }],
    done = dressUp({ items, links, paint: {}, limits: { mass: 13.6, budget: 9000 } }, looks, { artOf });
  for (const p of done.problems) console.log(`  !! ${p.id}: ${p.say}`);
  const min = [0, 1, 2].map((k) => Math.min(...items.map((i) => i.box.min[k]))),
    max = [0, 1, 2].map((k) => Math.max(...items.map((i) => i.box.max[k])));
  save(
    `sheet-${family}`,
    {
      name, paint: {}, links, min, max, com: [0, 0, 0], items: items.map(
        (i) => ({ ...i, box: undefined, mesh: packMesh(i.mesh) })
      ), bolts: [], wires: [], loops: [], welds: [], looks: done.looks, labels
    }
  );
}

function report({ said, problems, looks }) {
  console.log(said);
  for (const p of problems) console.log(`  !! ${p.id}: ${p.say}`);
  for (const group of Map.groupBy(looks, (l) => l.of).values()) console.log(`  ${tell(group)}`);
}

function again(file) {
  const design = JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8')), name = `on-${path.basename(file, '.json')}`,
    last = JSON.parse(fs.readFileSync(path.join(out, `${name}.json`), 'utf8'));
  const items = last.items.filter((i) => !i.sticker).map((i) => ({ ...i, mesh: unpackMesh(i.mesh) })),
    paint = Object.fromEntries(Object.keys(design.paint).map((k) => [k, colourIn(design.paint, k)]));
  const done = dressUp({ items, links: last.links, paint: design.paint, limits: classOf(design.class) }, design.looks, { artOf });
  report(done);
  save(name, { ...last, paint, looks: done.looks, dim: done.dim });
}

function robotFile(file) {
  const design = JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8')), started = performance.now(),
    robot = compile(design);
  console.log(`${robot.name}: ${Math.round(performance.now() - started)} ms, ${robot.ok ? 'may fight' : 'may NOT fight'}, ${robot.mass.toFixed(2)} kg, $${Math.round(robot.price)}`);
  for (const p of robot.problems.filter((q) => q.level === 'stop')) console.log(`  STOP ${JSON.stringify(p).slice(0, 300)}`);
  if (robot.worn) report({ ...robot.worn, looks: robot.looks });
  save(`on-${path.basename(file, '.json')}`, model(robot));
}

await initCore();
const words = process.argv.slice(2), quick = words.includes('--again');
for (const word of words.filter((w) => w !== '--again')) {
  if (/\.json$/.test(word)) { (quick ? again : robotFile)(word); continue; }
  const chosen = word === 'all' ? FAMILIES : FAMILIES.filter((f) => f.family === word);
  if (!chosen.length) throw new Error(`There is no family "${word}". There is ${FAMILIES.map((f) => f.family).join(', ')}.`);
  chosen.forEach(sheet);
}
