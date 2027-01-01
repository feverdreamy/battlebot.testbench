// Pressing without a blow: jaws, a spike on an arm, a ram that crushes, a machine that stands on another with its claws.
//
// The engine says how hard two machines are pushed together and where. Once that has been so for three steps running, and is
// not a knock, whatever goes in deeper is the tool (imprint.js): it is pushed into the other as far as the force carries it,
// and the other keeps the hole. The work comes out of whoever pushes: while the hole is made the two move together slower.
// Pressing is slow. How far a thing sinks in is a question of force alone, and a flat leaves nothing where a point goes right through.
//
//   leastPush(mass)   N from which on the engine tells of a push (machine.js sets it on every shape)
//   .feel(parts)      contact.js: [{ a, b, j, p, n }] of two bodies that touch
//   .struck(one, two) contact.js: a tooth of one body has struck the other
//   .soft()           the same of machines that are bending while they push: form.js has their contacts then, not the engine
//   .after(dt)        once a step. Emits { e: 'hit', how: 'crush', J, N, … }

import { STEP, add, sub, mul, dot, normalize, distance } from './world.js';
import { wayIn, seenBy, tipOf, resist, depthAt, workAt, printOf, thickAt } from './imprint.js';
import { scaleOf } from './scale.js';

const PUSH = 300;                  // N, for 13.6 kg. Less than that is leaning
const STEPS = 3;                   // running: a knock is over by then
const REST = 0.1;                  // s after a blow between the same two: what holds them apart then is how deep the blow went in, and nobody pushes
const EVERY = 0.2;                 // s from one look at the same two to the next
const INTO = 0.6;                  // of what a ram has goes into the hole at most, as with a knock (damage.js, pierce)
const RAM = 12;                    // J: a ram with less leaves no mark, as with a knock
const SPOT = 0.005;                // m: nearer than that it is the same hole
const THROUGH = 3;                 // mm out of the other side at most in one go: the push that broke through has nothing to push on then
const LEAST = 0.15;                // mm deeper than before, or it is not worth a cut

export const leastPush = (mass) => PUSH * scaleOf(mass).N;

export class Press {
  constructor({ machines, damage, contacts, emit }) {
    Object.assign(this, { machines, damage, contacts, emit });
    this.pairs = new Map();
    this.step = 0;
    if (contacts) contacts.press = this;
  }

  feel(parts) {
    if (!parts.length) return;
    const { a, b } = parts[0];
    if (!a.machine || !b.machine || a.machine === b.machine || a.body.loose || b.body.loose) return;
    // Where it is pressed hardest, and with everything that pushes the same way there.
    const most = parts.reduce((x, y) => (y.j > x.j ? y : x));
    let N = 0, p = [0, 0, 0];
    for (const part of parts) {
      const along = part.j / STEP * dot(part.n, most.n);
      if (!(along > 0) || distance(part.p, most.p) > 0.03 * Math.max(1, scaleOf(a.machine.robot.mass).L)) continue;
      N += along;
      p = add(p, mul(part.p, along));
    }
    const small = Math.min(a.machine.robot.mass, b.machine.robot.mass);
    if (!(N > leastPush(small))) return;
    const key = `${a.body.name}|${b.body.name}`;
    let it = this.pairs.get(key);
    if (!it) this.pairs.set(key, it = { list: [], seen: -9, next: 0, holes: [], owed: 0 });
    if (it.seen !== this.step - 1) it.list.length = 0;
    it.seen = this.step;
    it.list.push(N);
    if (it.list.length > STEPS) it.list.shift();
    Object.assign(it, { a: most.a, b: most.b, p: mul(p, 1 / N), n: most.n });
  }

  /** contact.js: a tooth of one body has struck the other, or they have knocked together. */
  struck(one, two) {
    const now = this.damage.box.time;
    for (const key of [`${one.name}|${two.name}`, `${two.name}|${one.name}`]) {
      const it = this.pairs.get(key) ?? { list: [], seen: -9, next: 0, holes: [], owed: 0 };
      it.next = Math.max(it.next, now + REST);
      this.pairs.set(key, it);
    }
  }

  soft() {
    const met = this.damage.forming?.touch?.met, now = this.damage.box.time;
    if (!met) return;
    const of = new Map(), owner = ([s, c]) => ({ machine: s.machine, body: s.body, item: s.cells[c].item, spin: s.cells[c].spin });
    for (const { a, b, j, v, n, p } of met.values()) {
      const key = `${a[0].body.name}|${b[0].body.name}`;
      if (!of.has(key)) of.set(key, []);
      of.get(key).push({ a: owner(a), b: owner(b), j, v, n: normalize(n), p: mul(p, 1 / j) });
    }
    met.clear();
    // A ram is over in a few steps, and the force is what the metal really stood: the edge goes in once that is past its height, and
    // with no more work than the two had when they met.
    for (const [key, parts] of of) {
      this.feel(parts);
      const it = this.pairs.get(key), { m } = it?.seen === this.step ? bothOf(it) : { m: 0 }, N = it?.list.at(-1);
      if (!(m > 0)) continue;
      if (it.list.length === 1) {
        const left = INTO * 0.5 * m * Math.max(...parts.map((x) => x.v)) ** 2;
        it.ram = left > RAM ? { most: 0, left, until: now + EVERY } : null;
      }
      if (it.ram) it.ram.most = Math.max(it.ram.most, N);
    }
    for (const it of this.pairs.values()) {
      const { ram } = it;
      if (!ram || (it.seen === this.step && now < ram.until && it.list.at(-1) > 0.9 * ram.most)) continue;
      it.ram = null;
      it.next = now + EVERY;
      if (!it.a.body.gone && !it.b.body.gone) this.sink(it, ram.most, ram);
    }
  }

  after() {
    const now = this.damage.box.time;
    this.soft();
    for (const it of this.pairs.values()) {
      if (it.owed > 0) this.pay(it);
      if (it.seen !== this.step || it.list.length < STEPS || now < it.next || it.ram) continue;
      it.next = now + EVERY;
      this.sink(it, Math.min(...it.list));
    }
    this.step++;
  }

  /** N: what has been there for three steps. ram: when they ran into each other, with .left J to go in with. */
  sink(it, N, ram = null) {
    const { damage } = this, { a, b, p, n } = it;
    const itemA = damage.itemOf(a, p), itemB = damage.itemOf(b, p);
    if (!itemA?.solid || !itemB?.solid) return;
    const L = scaleOf(Math.min(a.machine.robot.mass, b.machine.robot.mass)).L;
    const hole = it.holes.find((h) => distance(h.at, itemB.body.toLocal(p)) < SPOT * L);
    if (hole && N < 1.1 * hole.N) return;                                    // as hard as that it has been pushed there already
    const best = deeper(damage, { p, n, itemA, itemB, L }, { N });
    const at = itemB.body.toLocal(p);
    if (hole) hole.N = N; else it.holes.push({ at, N, x: 0 });
    if (it.holes.length > 40) it.holes.shift();
    if (!best) return;
    if (ram) best.x = Math.min(best.x, depthAt(best.table, { J: best.share * ram.left }));
    const mine = hole ?? it.holes.at(-1), old = mine.x;
    if (best.x < old + LEAST * L) return;
    mine.x = best.x;
    const { tool, wall, way, tip, table, x } = best, J = workAt(table, x) - workAt(table, old);
    damage.hurt.because({ by: tool.machine.side, tool: tool.id, J, at: p, through: [] });
    const lost = damage.subtract(wall.machine, wall, printOf(tool, tip, seenBy(damage.frameOf(tool), way), seenBy(damage.frameOf(wall), way), x, L), { by: tool.machine.side, p });
    if (lost > 0) {
      damage.wearPoint(tool, tip.edge, wall.material, J, x, p);
      damage.behind(wall, add(p, mul(way.z, x / 1000)), 0.4 * J, tool.machine.side, x / 1000);
      damage.reportPress({ tool, wall, p, dir: way.z, J, N, x });
      it.owed += J;
    }
    damage.hurt.because(null);
  }

  // The hole gives them room to come together, and whoever pushes speeds up into it. What the metal took is taken from that.
  pay(it) {
    const { p, n } = it, { one, two, m } = bothOf(it);
    if (one.gone || two.gone || it.seen < this.step - 24) { it.owed = 0; return; }
    const closing = -dot(sub(one.velocityAt(p), two.velocityAt(p)), n);
    if (!(closing > 1e-4)) return;
    const has = 0.5 * m * closing * closing, take = Math.min(it.owed, 0.9 * has);
    const j = m * closing * (1 - Math.sqrt(1 - take / has));
    one.impulse(mul(n, j), p);
    two.impulse(mul(n, -j), p);
    one.write?.();
    two.write?.();
    it.owed -= take;
  }
}

/** The two bodies that push, and with how many kg they do it there. */
function bothOf({ a, b, p, n }) {
  const one = a.spin?.body ?? a.body, two = b.spin?.body ?? b.body;
  return { one, two, m: one.gone || two.gone ? 0 : 1 / (dot(n, one.give(n, p)) + dot(n, two.give(n, p))) };
}

/**
 * Which of two things that are pushed together goes into the other, and how far. n: out of B into A. how: { N } | { J }.
 * → { tool, wall, way, tip, table, x (mm) } or null when neither does. table: force and work against depth
 */
export function deeper(damage, { p, n, itemA, itemB, L }, how) {
  let best = null;
  for (const [tool, wall, dir] of [[itemA, itemB, mul(n, -1)], [itemB, itemA, n]]) {
    if (!tool?.solid || !wall?.solid) continue;
    // What is softer than the other by that much is squashed before it leaves a mark there.
    if (wall.material.hardness > 1.6 * tool.material.hardness) continue;
    const way = wayIn(p, normalize(dir)), tip = tipOf(tool, seenBy(damage.frameOf(tool), way), L);
    if (!tip) continue;
    const thick = thickAt(wall, seenBy(damage.frameOf(wall), way)), table = resist(tip, wall.material, thick);
    const share = tool.material.hardness / (tool.material.hardness + wall.material.hardness);
    const x = Math.min(depthAt(table, how.N ? how : { J: how.J * share }), how.N ? thick + THROUGH * L : Infinity);
    if (x > (best?.x ?? 0)) best = { tool, wall, way, tip, table, x, share };
  }
  return best;
}

