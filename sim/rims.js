// Tyres that are torn off their rims.
//
// A tyre is glued or moulded round a core. A tooth that gets hold of it pulls along the seam, and rubber holds there
// with about a seventh of what it stands itself. Once it is through the whole ring comes off and lies in the arena;
// the wheel goes on turning on a bare core, smaller, and with next to nothing to grip the floor.
//
//   tearTyre(damage, machine, item, N, p)   a tooth that bit into this wheel pulled with N newtons. true when it came off

import * as geometry from '../core/geometry.js';
import { COMPONENTS } from '../core/catalog.js';
import { mul, dot, sub, normalize, perpendicular, cross } from './world.js';

const SEAM = 0.15;               // of the strength of the rubber
const BARE = 0.25;               // grip of a nylon or aluminium core against that of the tyre

/** Radius of the core, m, from the drawing of the wheel. */
const coreOf = (def) => (COMPONENTS[def.use]?.shape?.form === 'wheel' ? COMPONENTS[def.use].shape.rim / 1000 : 0);

/** N that the seam between tyre and core holds. */
export function seamOf(item) {
  const core = coreOf(item.def), width = (item.def.spec?.width ?? 0) / 1000;
  return SEAM * (item.material.uts ?? 10) * 1e6 * 2 * Math.PI * core * width;
}

export function tearTyre(damage, machine, item, N, p) {
  const core = coreOf(item.def), { link } = item;
  if (!core || item.bare || item.piece || item.off || !item.solid || !link.spin) return false;
  const holds = seamOf(item), share = N / Math.max(holds, 1);
  if (share > 0.4) item.seam = (item.seam ?? 0) + 0.5 * share * share;
  if (share < 1 && (item.seam ?? 0) < 1) return false;
  const parts = split(item, link, core);
  if (!parts) return false;
  item.bare = true;
  const { hurt } = damage;
  const say = `${item.id}: the tyre was torn off ${hurt.how(item)}, ${(N / 1000).toFixed(0)} kN on a seam that holds ${(holds / 1000).toFixed(1)}. It runs on its bare core`;
  damage.emit({ e: 'hurt', side: machine.side, item: item.id, part: 'tyre', how: 'torn off', by: hurt.cause.by ?? undefined, say });
  hurt.note(item, { part: 'tyre', how: 'torn off', say });
  damage.partInto(machine, item, parts, p, 'broke');
  if (link.spin) link.spin.worn = Math.min(link.spin.worn ?? 1, BARE);
  return true;
}

/** [core, tyre] as solids, or null when so little is left of either that it isn't worth it. */
function split(item, link, core) {
  const { Manifold } = geometry.wasm();
  const z = normalize(link.axis), x = perpendicular(z), y = cross(z, x);
  const c = mul(link.at, 1000), r = 1000 * core + 0.2;
  const long = Math.abs(dot(sub(item.def.max, item.def.min), z)) + 40;
  const raw = Manifold.cylinder(2 * long, r, r, 40, true);
  const rod = raw.transform([...x, 0, ...y, 0, ...z, 0, ...c.map((v, k) => v + z[k] * dot(sub(mul(item.com, 1000), c), z)), 1]);
  const inner = item.solid.intersect(rod), outer = item.solid.subtract(rod);
  raw.delete();
  rod.delete();
  if (inner.volume() > 200 && outer.volume() > 200) return [inner, outer];
  inner.delete();
  outer.delete();
  return null;
}
