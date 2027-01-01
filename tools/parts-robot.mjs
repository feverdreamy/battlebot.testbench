// Writes a house robot for the parts page (public/parts.html?robot), with a piece cut out of its components the way the simulation would do it.
//   node tools/parts-robot.mjs rolling-pin          → public/parts-robot.json { model, cuts: [{ item, mesh }] }
//   node tools/parts-robot.mjs all                  → public/parts-robots/<name>.json for every house robot: parts.html?robot=<name>
//   node tools/parts-robot.mjs some/design.json …   the same for any design kept in a file (as it is, or under `design`)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { compile, edit, emptyDesign, initCore, model } from '../core/index.js';
import * as cad from '../core/cad.js';
import * as geometry from '../core/geometry.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
await initCore();
const house = new URL('../robots/house/', import.meta.url), words = process.argv.slice(2), { Manifold } = cad.wasm();
const names = words[0] === 'all' ? fs.readdirSync(house).map((file) => file.replace('.json', '')) : words.length ? words : ['rolling-pin'];

// A saw cut slantwise into the upper corner that looks at the camera, and what it leaves
function sawn({ solid, min, max }) {
  const size = max.map((x, k) => x - min[k]), at = [min[0] + size[0] * 0.2, min[1] + size[1] * 0.12, max[2] - size[2] * 0.1],
    wide = Math.min(...size) * 0.34;
  const saw = Manifold.cube([wide, 400, 400], true).rotate([0, -35, 28]).translate(at).asOriginal(), left = solid.subtract(saw),
    mesh = left.getMesh();
  const fresh = new Uint8Array(mesh.triVerts.length / 3);
  mesh.runOriginalID.forEach((id, k) => { if (id === saw.originalID()) fresh.fill(1, mesh.runIndex[k] / 3, mesh.runIndex[k + 1] / 3); });
  return geometry.packMesh({ ...geometry.meshOf(left), fresh });
}
function write(name, file) {
  const kept = JSON.parse(fs.readFileSync(/[\\/.]/.test(name) ? name : new URL(`${name}.json`, house), 'utf8'));
  const robot = compile(edit(emptyDesign(), { design: kept.design ?? kept }).design);
  const cuts = robot.items.filter((i) => i.part).map((i) => ({ item: i.id, mesh: sawn(i) }));
  fs.writeFileSync(file, JSON.stringify({ model: model(robot), cuts }));
  console.log(`${name}: ${robot.items.length} items, ${cuts.length} of them components, ${Math.round(fs.statSync(file).size / 1024)} kB`);
}
const many = new URL('../public/parts-robots/', import.meta.url);
if (names.length === 1 && !/[\\/.]/.test(names[0])) write(names[0], new URL('../public/parts-robot.json', import.meta.url));
else {
  fs.mkdirSync(many, { recursive: true });
  for (const name of names) write(name, new URL(`${path.basename(name, '.json')}.json`, many));
}
