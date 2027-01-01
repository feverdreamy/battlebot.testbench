// A whole robot or a set taken apart and laid out on the floor, every part of it, for a picture with parts.html?robot=<id>-parts.
//   node tools/laid-out.mjs humanoid [width in mm]
// Equal things lie side by side, each on its flat side, in rows that are centred. Writes public/parts-robots/<id>-parts.json.
import fs from 'node:fs';
import { COMPONENTS, compile, edit, emptyDesign, fabricate, initCore, kitDesign, model } from '../core/index.js';
import { matrixOf, tidy, turned } from '../core/kits/draft.js';

const [id = 'humanoid', width = 1420] = process.argv.slice(2), GAP = 22;
await initCore();
const own = kitDesign(id), corners = ([lo, hi]) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => lo.map((v, i) => ((k >> i) & 1 ? hi[i] : v)));
const boxOf = (use) => {
  if (!own.parts[use]) return COMPONENTS[use].box;
  const r = fabricate({ ...own.parts[use], id: use, name: use });
  if (!r.ok) throw new Error(`${use}: ${r.error}`);
  return [r.min, r.max];
};

// flat side down, long side away from the one who looks
const kinds = [...new Set(own.items.map((i) => i.use))].map((use) => {
  const box = boxOf(use), size = box[1].map((v, i) => v - box[0][i]), thin = size.indexOf(Math.min(...size));
  const flat = [[0, -90, 0], [90, 0, 0], [0, 0, 0]][thin], spanOf = (rot) => {
    const all = corners(box).map((p) => turned(matrixOf(rot), p)); return [0, 1, 2].map((i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))]);
  };
  let rot = flat, span = spanOf(rot);
  if (span[0][1] - span[0][0] > span[1][1] - span[1][0]) { rot = [flat[0], flat[1], 90]; span = spanOf(rot); }
  return { use, rot, span, wide: span[0][1] - span[0][0], deep: span[1][1] - span[1][0], of: own.items.filter((i) => i.use === use) };
}).sort((a, b) => b.deep - a.deep || b.wide - a.wide);

const rows = [];
for (const kind of kinds) for (const item of kind.of) {
  let row = rows.find((r) => r.wide + GAP + kind.wide <= Number(width) && r.deep < 1.9 * kind.deep);
  if (!row) rows.push(row = { wide: -GAP, deep: kind.deep, all: [] });
  row.all.push({ kind, item }); row.wide += GAP + kind.wide;
}
const items = []; let away = 0;
for (const row of rows) {
  let x = -row.wide / 2;
  for (const { kind: { use, rot, span, wide }, item } of row.all) {
    items.push({ id: item.id, use, at: [tidy(x - span[0][0]), tidy(away - row.deep / 2 - (span[1][0] + span[1][1]) / 2), tidy(-span[2][0])], rot, ...(item.cut ? { cut: item.cut } : {}) });
    x += wide + GAP;
  }
  away -= row.deep + GAP + 6;
}
for (const item of items) item.at[1] = tidy(item.at[1] - away / 2);
const design = edit(emptyDesign(), { name: `${own.name}, in parts`, paint: own.paint, parts: own.parts, items }).design, robot = compile(design);
fs.mkdirSync(new URL('../public/parts-robots/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`../public/parts-robots/${id}-parts.json`, import.meta.url), JSON.stringify({ model: model(robot), cuts: [] }));
console.log(`${items.length} parts in ${rows.length} rows, ${Math.round(Math.max(...rows.map((r) => r.wide)))} x ${Math.round(-away)} mm`);
for (const row of rows) console.log(`  ${row.all.length}: ${[...new Set(row.all.map((a) => a.kind.use))].join(', ')}`);
process.exit(0);
