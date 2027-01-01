// Parts of one machine that have come to touch each other.
//
// On the drawing nothing of a machine rubs, and the engine never looks: a wheel and the plate beside it sit on the same
// body. A blow changes that. A plate bent onto a tyre presses on it and brakes it, a guard bent into the way of a rotor
// stops it, a bent blade meets its own frame. How hard follows from how far the part would stand in the other and from
// how stiff it is: E w t³ / 4 L³ for a strip of thickness t and width w held L away, and no more than what bends it
// on. It ends when the part has been bent back, has come off, or has been ground away, which takes work / cut mm³.
//
//   machine.rubs.look(item)     its shape (item.hulls) or its place has changed. damage.refreshColliders calls it, so
//                               whoever bends, dents or cuts and then refreshes the colliders is done
//   .rows(rows, dt)             friction rows for contact.js
//   .inTeeth(zone)              items that stand in the way of the machine's own teeth: targets for contact.js
//   .list                       [{ item, spin, zone, depth (m), N, p, n (body frame) }]
//
// Arms and other links with a body of their own are the engine's business: once a part has left its outline they may
// collide (letMeet).

import * as geometry from '../core/geometry.js';
import {
  Hull, TOUCH_BIT, TOUCH_MAX, sub, mul, add, addScaled, dot, cross, distance, normalize, perpendicular, clamp, reject,
} from './world.js';

const MATTERS = 0.0005;        // m deeper than on the drawing. Less is slack
const TYRE = 1.5e5;            // N/m, a rubber tread 30 mm wide pressed in
const HARD = 2e7;              // N/m, metal on metal
const LEFT = 0.002;            // m outside its outline: it has been bent
const HOLDS = 0.03;            // m from a bolt, less than that a plate doesn't bend

export class Rubs {
  constructor(machine) {
    this.machine = machine;
    this.list = [];
    this.drawn = new Map();
  }

  /** → what rubs since then and didn't before, as in .list */
  look(item) {
    const { machine } = this, { body } = item;
    const had = new Set(this.list.map((r) => `${r.item.id}|${r.spin.link.id}`));
    this.list = this.list.filter((r) => r.item !== item && r.spin.link !== item.link);
    if (!body || body.loose || item.shredded || item.def.sticker) return [];
    const own = machine.spinOf(item, body);
    for (const spin of body.spins) {
      const others = !own ? [item] : own === spin ? [...body.items].filter((i) => !i.def.sticker && machine.spinOf(i, body) !== own) : [];
      for (const one of others) this.meet(one, spin);
    }
    if (!own) this.letMeet(item);
    return this.list.filter((r) => !had.has(`${r.item.id}|${r.spin.link.id}`));
  }

  /** Does an item that is fixed to the body stand in a wheel, or in the way of teeth? */
  meet(item, spin) {
    if (turnsWith(this.machine, item, spin)) return;
    for (const collider of spin.colliders) {
      const { hull, material, zone } = this.machine.box.owners.get(collider.handle) ?? {};
      if (!hull) continue;
      const now = inside(item.hulls, hull, spin);
      if (!now) continue;
      const deeper = now.depth - this.before(item, spin, hull, zone);
      if (deeper < MATTERS) continue;
      this.list.push({ item, spin, zone: zone ?? null, material, ...now, depth: deeper, ...stiffness(item, now, material) });
    }
  }

  // Parts of one machine pass through each other, or every hinge would be stuck in its own bore. A part that now stands
  // somewhere else meets those parts of other links that it doesn't overlap on the drawing.
  letMeet(item) {
    const { machine } = this;
    const links = machine.links.filter((l) => !l.virtual && !l.loose && l.body !== item.body && l.body && !l.body.loose);
    if (item.touch || !links.length || !hasLeft(item)) return;
    const used = new Set([...machine.touchBits.values(), ...machine.items.map((i) => i.touch ?? 0)]);
    const all = [...used].reduce((sum, b) => sum | b, 0);
    let bit = 0;
    for (let k = TOUCH_MAX - 1; k >= 0 && !bit; k--) if (!(all & (1 << (TOUCH_BIT + k)))) bit = 1 << (TOUCH_BIT + k);
    if (!bit) return;
    const theirs = links.flatMap((l) => l.items.filter((i) => i.body === l.body && !i.off && !i.def.sticker && !share(i.def, item.def)));
    for (const one of [item, ...theirs]) {
      one.touch = (one.touch ?? 0) | bit;
      for (const c of one.colliders) c.setCollisionGroups(machine.groupsFor(one.link, one));
      one.body.bits = null;                                                  // the shelf (shelf.js) looks again who may meet it
    }
  }

  // What stands in what on the drawing already: the bearing in its seat, the hub in its closed bore.
  before(item, spin, hull, zone) {
    const key = `${item.id}|${spin.link.id}|${zone ? 'teeth' : 'rim'}|${hull.centre.map((x) => Math.round(x * 500))}`;
    if (!this.drawn.has(key)) {
      const hulls = (item.def.hulls ?? []).map((p) => new Hull(p)).filter((h) => h.ok);
      this.drawn.set(key, inside(hulls, hull, spin)?.depth ?? 0);
    }
    return this.drawn.get(key);
  }

  holds(r) { return !r.item.off && r.item.body === r.spin.body && !r.spin.body.loose && r.spin.body.spins.includes(r.spin) && r.depth > 0; }

  rows(rows, dt) {
    if (!this.list.length) return;
    this.list = this.list.filter((r) => this.holds(r));
    for (const r of this.list) {
      if (r.zone) continue;
      this.grind(r, dt);
      const { spin } = r, { body } = spin;
      const p = body.toWorld(r.p), n = body.dirToWorld(r.n);
      const t1 = normalize(reject(cross(spin.worldAxis, sub(p, spin.centre)), n), perpendicular(n));
      const slip = Math.abs(spin.rate) * distance(r.p, spin.at);
      const mu = gripOf(r.material, r.item.material) * (0.5 + 0.5 / (1 + (slip / 5) ** 2));
      r.N = Math.min(r.k * r.depth, r.most);
      r.row = { kind: 'rub', a: spin, b: body, p, n, t1, t2: cross(n, t1), load: r.N * dt, mu1: mu, mu2: mu, j1: 0, j2: 0 };
      rows.push(r.row);
    }
  }

  /** What the last step rubbed off, from the softer of the two. */
  grind(r) {
    if (!r.row) return;
    const { row, spin, item, material } = r;
    const slip = Math.abs(spin.rate) * distance(r.p, spin.at);
    const work = Math.abs(row.j1) * slip;
    if (!(work > 0)) return;
    const softer = material.hardness < item.material.hardness;
    const round = softer ? 2 * Math.PI * distance(r.p, spin.at) * r.wide : r.area;
    r.depth -= work / ((softer ? material : item.material).cut * 1e9) / Math.max(round, 1e-6);
  }

  inTeeth(zone) {
    if (!this.list.length) return [];
    return this.list.filter((r) => r.zone === zone && this.holds(r)).map(({ item }) => {
      const { machine } = this, { body } = item;
      const pieces = item.hulls.map((hull) => ({ machine, item, hull, body, material: item.material, kind: 'item' }));
      return { key: item, owner: pieces[0], mover: body, body, pieces, own: true };
    });
  }
}

/** Does it reach anywhere it did not on the drawing? */
function hasLeft(item) {
  const drawn = (item.def.hulls ?? []).map((p) => new Hull(p)).filter((h) => h.ok);
  return item.hulls.some(({ points }) => {
    for (let k = 0; k < points.length; k += 3) if (drawn.every((h) => h.depth(points[k], points[k + 1], points[k + 2]) > LEFT)) return true;
    return false;
  });
}

function share(one, two) {
  const solids = (def) => (def.hulls ?? []).map((p) => geometry.wasm().Manifold.hull(trios(p)));
  const a = solids(one), b = solids(two);
  const yes = a.some((x) => b.some((y) => x.minGap(y, 1) < 0.5));
  for (const x of [...a, ...b]) x.delete();
  return yes;
}

const turnsWith = (machine, item, spin) => machine.spinOf(item, spin.body) === spin;

const gripOf = (one, two) => (one.grip > 0.6 ? 0.9 * one.grip : Math.min(one.grip ?? 0.3, two?.grip ?? 0.3));

/**
 * How far convex pieces stand in a round one, all in the frame of the body: { depth m, p, n (out of the round thing),
 * wide, area }. Whichever way out is shorter counts: a plate can lie on the tread or against the side of a wheel.
 */
function inside(hulls, round, spin) {
  const { Manifold } = geometry.wasm();
  let best = null, disc = null;
  for (const hull of hulls) {
    if ([0, 1, 2].some((k) => hull.min[k] > round.max[k] || hull.max[k] < round.min[k])) continue;
    disc ??= Manifold.hull(trios(round.points));
    const own = Manifold.hull(trios(hull.points)), both = own.intersect(disc);
    if (both.volume() > 2) {
      const it = extent(geometry.meshOf(both).v, spin, round);
      if (it.depth > (best?.depth ?? 0)) best = it;
    }
    own.delete();
    both.delete();
  }
  disc?.delete();
  return best;
}

function extent(v, spin, round) {
  let mid = [0, 0, 0];
  const n = v.length / 3, at = (k) => [v[3 * k] / 1000, v[3 * k + 1] / 1000, v[3 * k + 2] / 1000];
  for (let k = 0; k < n; k++) mid = addScaled(mid, at(k), 1 / n);
  const { axis } = spin;
  const out = normalize(reject(sub(mid, spin.at), axis), perpendicular(axis)), side = cross(axis, out);
  const span = (of, dir) => {
    let lo = Infinity, hi = -Infinity;
    for (const x of of) { const d = dot(sub(x, spin.at), dir); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return [lo, hi];
  };
  const mine = Array.from({ length: n }, (_, k) => at(k)), rim = [];
  for (let k = 0; k < round.points.length; k += 3) rim.push([round.points[k], round.points[k + 1], round.points[k + 2]]);
  const [r0, r1] = span(mine, out), [z0, z1] = span(mine, axis), [s0, s1] = span(mine, side), [w0, w1] = span(rim, axis);
  const fromTop = w1 - z0, fromBottom = z1 - w0, along = Math.min(fromTop, fromBottom);
  const p = add(spin.at, add(mul(out, r1), mul(axis, (z0 + z1) / 2)));
  if (r1 - r0 <= along) return { depth: r1 - r0, p, n: out, wide: z1 - z0, area: (z1 - z0) * (s1 - s0) };
  return { depth: along, p, n: mul(axis, fromTop < fromBottom ? 1 : -1), wide: r1 - r0, area: (r1 - r0) * (s1 - s0) };
}

/** N per m, and the N at which it bends on: a strip held at the nearest joint. */
function stiffness(item, { p }, against) {
  const t = item.solid ? 2 * item.solid.volume() / item.solid.surfaceArea() / 1000 : 0.003;
  const joints = [...item.joints].filter((j) => !j.broken && j.at).map((j) => distance(j.at, p));
  const long = Math.max(HOLDS, joints.length ? Math.min(...joints) : HOLDS);
  const wide = Math.min(2 * long, item.hulls.reduce((s, h) => Math.max(s, h.reach), 0.01));
  const { modulus = 70000, yield: flows = 250 } = item.material;
  const plate = modulus * 1e6 * wide * t ** 3 / (4 * long ** 3), other = against.grip > 0.6 ? TYRE : HARD;
  return { k: 1 / (1 / plate + 1 / other), most: clamp(flows * 1e6 * wide * t * t / (4 * long), 5, 20000) };
}

function trios(flat) {
  const out = [];
  for (let i = 0; i < flat.length; i += 3) out.push([flat[i] * 1000, flat[i + 1] * 1000, flat[i + 2] * 1000]);
  return out;
}
