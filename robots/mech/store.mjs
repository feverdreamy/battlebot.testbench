// Compiled mechs, kept on disk without their solids, so that a test on this busy computer costs a simulation and not a workshop.
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), CACHE = path.resolve(here, '../../../r3/mech-b/cache');
export async function designOf(name) {
  const all = { ...await import('./more.mjs'), ...await import('../../../r3/mechs/designs.mjs') };
  if (!all[name]) throw new Error(`no design ${name}`);
  return all[name]();
}
/** A copy without anything that lives in the CAD kernel or is a function. */
function plainCopy(x, seen = new Map()) {
  if (typeof x === 'function') return undefined;
  if (x === null || typeof x !== 'object') return x;
  if (ArrayBuffer.isView(x)) return x.slice ? x.slice() : x;
  if (seen.has(x)) return seen.get(x);
  if (typeof x.isEmpty === 'function' || typeof x.delete === 'function' && !(x instanceof Map) && !(x instanceof Set)) return null;
  if (x instanceof Map) { const m = new Map(); seen.set(x, m); for (const [k, v] of x) m.set(plainCopy(k, seen), plainCopy(v, seen)); return m; }
  if (x instanceof Set) { const m = new Set(); seen.set(x, m); for (const v of x) m.add(plainCopy(v, seen)); return m; }
  const out = Array.isArray(x) ? [] : {};
  seen.set(x, out);
  for (const k of Object.keys(x)) { const v = plainCopy(x[k], seen); if (v !== undefined) out[k] = v; }
  return out;
}
/** Physics ready, and the compiled robot of that name. The workshop is only started when the design has changed. */
export async function robotOf(name) {
  const sim = await import('../../sim/index.js'), design = await designOf(name);
  const key = crypto.createHash('sha1').update(JSON.stringify(design)).update(fs.readFileSync(path.join(here, '../../core/catalog/joints.js'))).digest('hex').slice(0, 10), file = path.join(CACHE, `${name}-${key}.v8`);
  if (fs.existsSync(file)) {
    const { initPhysics } = await import('../../sim/world.js'), { initGeometry } = await import('../../core/geometry.js');
    await Promise.all([initPhysics(), initGeometry()]);
    sim.loadedParts.Power = (await import('../../sim/power.js')).Power;
    return { design, robot: v8.deserialize(fs.readFileSync(file)), sim, fresh: false };
  }
  await sim.initSim();
  const { compile, apart } = sim.loadedParts.core, robot = compile(design, design.limits ? { limits: design.limits } : undefined);
  const flat = plainCopy(apart?.(robot) ?? robot);
  fs.writeFileSync(`${file}.${process.pid}`, v8.serialize(flat)); fs.renameSync(`${file}.${process.pid}`, file);
  return { design, robot, sim, fresh: true };
}
