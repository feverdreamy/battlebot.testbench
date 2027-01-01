// The floor of the place. In the workshop it is a steel plate and nothing here ever does anything. In the yard it is a concrete
// slab: it cracks under a corner that comes down hard, chips fly where steel digs into it, and what runs out of a machine makes
// it slippery. Numbers in core/slab.js. A plane without end carries everything (world.js), so there is no hole to fall into.
//
//   floor = new Floor(limits.arena, { emit(event), seed })
//   floor.concrete                     false on a steel floor
//   floor.surface                      what a tooth or a corner meets there, like world.js SURFACES
//   floor.hit({ at, n, N, J, ms, a, E })  something came down on it: N newtons over a patch of radius a (m) for ms, J = N s, E joules
//                                      if known. N may be left out: then it follows from J and ms
//   floor.spill({ at, l, of })         l litres more of 'oil' | 'water' | 'fuel' have run out there
//   floor.slick(p) → 0..1              share of the grip that is left there
//   floor.dip(x, y) → m                how much lower the ground is under a wheel
//   floor.after(dt)
//   blocks(arena, propRobot) → props   the four loose blocks of the yard, for Bout({ props })
//
// Events: crack { id, at, r, rays: [[angle, length], …] }    the same id again: that crack has grown
//         crater { at, r, deep, mm3 }      wet { id, at, r, of }      r, length in m, deep in mm

import { makeRandom, clamp } from './world.js';
import { SLAB, crackLoad, crackReach, crater, spread } from '../core/slab.js';
import * as geometry from '../core/geometry.js';

const { PI, sqrt, hypot, max, min } = Math;

export const CONCRETE = { id: 'floor', name: 'the concrete', hardness: 45, cut: 0.03, bounce: 0.15, contact: 1.5, grip: 0.5, sparks: true, dust: true };

const MOST_CRACKS = 40, MOST_CRATERS = 120, MOST_WET = 24;
const NEAR = 0.45;                         // m: a blow this near to a crack makes that one longer
const SLICK = { oil: 0.25, fuel: 0.55, water: 0.75 };
const PATCH = 0.09;                        // m, half the length a car tyre has on the ground: smaller holes it bridges

const round = (x, d = 3) => Number(x.toFixed(d));

export class Floor {
  constructor(arena = {}, { emit = () => {}, seed = 1, time = () => 0 } = {}) {
    this.concrete = (arena?.place ?? 'shop') === 'yard';
    this.surface = this.concrete ? CONCRETE : null;
    this.half = (arena?.box ?? 7) / 2;
    this.emit = emit;
    this.time = time;
    this.random = makeRandom((seed ^ 0x51ab) >>> 0);
    this.cracks = [];
    this.craters = [];
    this.wet = [];
    this.stats = { hits: 0, hardest: 0 };
  }

  event(e) { this.emit({ t: this.time(), ...e }); }

  hit({ at, N = null, J = 0, ms = 0, a = 0.05, E = null, n = null }) {
    if (!this.concrete || !at || (n && Math.abs(n[2]) < 0.7)) return null;
    const force = N ?? (ms > 0 ? 1570 * J / ms : 0);                          // the top of half a sine
    if (!(force > 0)) return null;
    this.stats.hits++;
    this.stats.hardest = max(this.stats.hardest, force);
    const crack = this.split(at, force, a);
    // What goes into the concrete is the soft half of the blow. Without a figure: the force times the way it can have come.
    const hole = crater(E ?? force * ms / 1000 * 0.05, force, a);
    if (hole && hole.mm3 > 200) this.dig(at, hole);
    return crack || hole;
  }

  split(at, N, a) {
    const reach = crackReach(N, a);
    if (!reach) return null;
    let crack = null, least = NEAR;
    for (const c of this.cracks) { const d = hypot(c.at[0] - at[0], c.at[1] - at[1]); if (d < least) { least = d; crack = c; } }
    if (crack) {
      if (reach < 1.1 * crack.r) return crack;                                 // no longer than it is already
      const k = reach / crack.r;
      crack.rays = crack.rays.map(([angle, length]) => [angle, round(length * k)]);
      crack.r = round(reach);
    } else {
      if (this.cracks.length >= MOST_CRACKS) return null;
      const { random } = this, count = 5 + Math.floor(random() * 5), turn = random() * 2 * PI;
      const rays = Array.from({ length: count }, (_, k) => [round(turn + (k + 0.7 * (random() - 0.5)) * 2 * PI / count), round(reach * (0.55 + 0.45 * random()))]);
      crack = { id: this.cracks.length, at: [round(at[0]), round(at[1])], r: round(reach), rays };
      this.cracks.push(crack);
    }
    this.event({ e: 'crack', id: crack.id, at: crack.at, r: crack.r, rays: crack.rays, kN: round(N / 1000, 0) });
    return crack;
  }

  dig(at, { r, deep, mm3 }) {
    const old = this.craters.find((c) => hypot(c.at[0] - at[0], c.at[1] - at[1]) < 0.7 * c.r);
    if (old) {
      if (mm3 < 0.3 * old.mm3) return;                                         // crumbs in a hole that is there
      const all = old.mm3 + mm3, k = Math.cbrt(all / old.mm3);
      Object.assign(old, { mm3: round(all, 0), deep: round(min(25, old.deep * k), 1), r: round(old.r * k * (old.deep * k > 25 ? sqrt(old.deep * k / 25) : 1)) });
      this.event({ e: 'crater', ...old });
      return;
    }
    if (this.craters.length >= MOST_CRATERS) return;
    const hole = { at: [round(at[0]), round(at[1])], r: round(r), deep: round(deep, 1), mm3: round(mm3, 0) };
    this.craters.push(hole);
    this.event({ e: 'crater', ...hole });
  }

  /** What comes out of a cut hose is told litre by litre: the pool grows, and is told again when one can see that. */
  spill({ at, l, of = 'oil' }) {
    if (!at || !(l > 0)) return;
    const x = clamp(at[0], -this.half, this.half), y = clamp(at[1], -this.half, this.half);
    let pool = this.wet.find((w) => w.of === of && hypot(w.at[0] - x, w.at[1] - y) < max(0.15, 0.8 * w.r));
    if (!pool) {
      if (this.wet.length >= MOST_WET) pool = this.wet.reduce((a, b) => (hypot(a.at[0] - x, a.at[1] - y) < hypot(b.at[0] - x, b.at[1] - y) ? a : b));
      else this.wet.push(pool = { id: this.wet.length, of, at: [round(x), round(y)], l: 0, r: 0, told: 0 });
    }
    pool.l += l;
    pool.r = spread(pool.l, of === 'oil' ? 1.5 : 0.8);
    if (pool.r < 0.04 || pool.r < 1.1 * pool.told) return;
    pool.told = pool.r;
    this.event({ e: 'wet', id: pool.id, at: pool.at, r: round(pool.r), of: pool.of });
  }

  slick(p) {
    let left = 1;
    for (const w of this.wet) if (w.r > 0.04 && hypot(p[0] - w.at[0], p[1] - w.at[1]) < w.r) left = min(left, SLICK[w.of] ?? 1);
    return left;
  }

  dip(x, y) {
    let down = 0;
    for (const c of this.craters) {
      const d = hypot(x - c.at[0], y - c.at[1]);
      if (d < c.r) down = max(down, c.deep / 1000 * (1 - (d / c.r) ** 2) * min(1, (c.r / PATCH) ** 2));
    }
    return down;
  }

  after() { /* a slab does nothing by itself */ }
}

/** Four blocks of 2 t that nothing holds: to hide behind, to be pushed into, to push. Placed the same way for both sides. */
export function blocks(arena, propRobot) {
  if (arena?.place !== 'yard' || !(arena.box >= 16)) return [];
  const [x, y, z] = [1500, 750, 740], c = 40, { Manifold } = geometry.wasm();
  const solid = Manifold.hull([-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].flatMap((k) => [
    [i * x / 2, j * (y / 2 - c), k * (z / 2 - c)], [i * (x / 2 - c), j * y / 2, k * (z / 2 - c)], [i * (x / 2 - c), j * (y / 2 - c), k * z / 2],
  ])))).translate([0, 0, z / 2]);
  const s = 0.29 * arena.box;
  // damage.js looks at the 30 mm round the place that was struck and gives it its share of what the whole block stands.
  const tough = STANDS * solid.volume() / (2 / 3 * PI * 30 ** 3);
  return [[0.42, 1, 0.35], [-0.42, -1, 0.35], [-0.62, 1, -0.5], [0.62, -1, -0.5]].map(([a, b, heading], k) => ({
    robot: propRobot({ id: `block_${k + 1}`, solid, material: 'concrete', materials: { concrete: STUFF }, mass: 2000, tough, colour: '#8d8f8c' }),
    x: a * s, y: b * s, z: 0.0005, heading,
  }));
}

// J into one place until a piece breaks off: a block that falls three metres on to a corner. A car at 30 km/h only knocks chips
// out of it (1 MN on 0.3 m2 are 3 MPa, concrete stands 30), but the third or fourth time in the same place it gives.
const STANDS = 60e3;
const STUFF = {
  id: 'concrete', name: 'concrete', family: 'stone', density: 2.4, modulus: 30000, yield: 3, uts: 3, hardness: CONCRETE.hardness, cut: CONCRETE.cut, tough: 0.05, brittle: 0.9,
  bounce: 0.05, contact: 1.5, grip: 0.5, sparks: false, look: 'concrete',
};

export { SLAB, crackLoad };
