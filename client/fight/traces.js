// Everything the fight leaves behind that stays: scratches, scuffs, grooves, soot and dirt on the machines, lines and grooves in the
// floor, scars on the walls. Read from the tape in its own order and with its own dice, so a jump to any second shows the same marks.
//
//   const traces = new Traces(arena)          after the machines are there
//   traces.dress(fighter)                     whenever a machine has been made anew
//   traces.to(t)                              all marks until this moment; once per picture
//   traces.restart()                          back to a clean box, before a jump back
//   traces.touch(side, item, at, way, t)      the place on a part's skin nearest to a point of the world, or null
//   traces.velocity(side, item, at, t, out)   how fast that part moved there just before t
import { Matrix4, Triangle, Vector3 } from 'three';
import { into, Wear } from './wear.js';
import { Witness } from './witness.js';
import { isMetal, stockColour } from '../look/surface.js';

const FPS = 60;
const SOFT = new Set(['rubber', 'foam', 'tpu']);
const FLOOR_DYE = '#3a3f7c', KICK_DIRT = '#241f1c';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

function dice(seed) {                                       // the same numbers for the same event, whenever it is worked out
  let a = (seed * 4294967.29) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Traces {
  constructor(arena) {
    Object.assign(this, { arena, tape: arena.tape, room: arena.room });
    this.wear = new Wear(arena.renderer, { quality: arena.quality });
    this.known = new Map();                                 // event → its marks on the machines, once worked out
    this.sides = arena.fighters.map((f) => ({ f, model: f.model, witness: new Witness(arena.tape, f.side, f.model), feet: feetOf(f), wheels: wheelsOf(f), low: (f.model.min?.[2] ?? 0) / 1000 }));
    for (const f of arena.fighters) this.dress(f);
    this.begin();
  }

  dress(fighter) { this.wear.dress(fighter.built, fighter.side); }

  begin() {
    this.frame = 0; this.next = 0; this.later = [];
    for (const s of this.sides) {
      s.witness.forget(); s.gone = 0; s.last = null;
      for (const foot of s.feet) Object.assign(foot, { from: null, wall: null, slid: 0, next: 0.05 });
      for (const w of s.wheels) { w.was = null; w.slip = 0; }
    }
    this.dirty();
  }

  restart() { this.wear.wipe(); this.room.marks.wipe(); this.room.scars.wipe(); this.begin(); }

  to(t) {
    const { events } = this.tape, last = Math.floor(t * FPS + 1e-6);
    for (; this.frame <= last; this.frame++) {
      const now = this.frame / FPS;
      this.happen(events, now);
      for (const s of this.sides) this.drag(s, now);
    }
    this.happen(events, t);
    this.dirty();
    this.wear.flush();
  }

  happen(events, now) {
    while (this.next < events.length && events[this.next].t <= now + 1e-6) this.read(events[this.next++]);
    if (this.later.length) { const due = this.later.filter((x) => x.t <= now); if (due.length) { this.later = this.later.filter((x) => x.t > now); for (const x of due) x.work(x.t); } }
  }

  read(e) {
    try {
      if (e.e === 'hit') this.blow(e);
      else if (e.e === 'edge') this.once(e, () => this.dulled(e));
      else if (e.e === 'off') this.sides[e.side]?.witness.left(e.items ?? [], e.body ?? '', e.t);
      else if (e.e === 'fire') this.fire(e);
      else if (e.e === 'hurt' && e.at) this.once(e, () => { const spot = this.touch(e.side, e.item, new Vector3().fromArray(e.at), _back.set(0, 0, 1), e.t); if (spot) this.wear.paint(spot, 'dent', { long: 22, strength: 0.6, seed: (e.t * 7.3) % 1 }); });      // the part behind the cover carries it too
      else if (e.e === 'spark' && e.big) this.once(e, () => this.burnMark(e));
    } catch (error) { console.warn('A mark could not be made.', e, error); }
  }

  once(e, work) {
    const kept = this.known.get(e);
    if (kept) this.wear.again(kept); else this.known.set(e, this.wear.record(work));
  }

  // --- where a blow landed on a part -----------------------------------------------------------------------------------

  velocity(side, id, at, t, out) { return this.sides[side] && id != null ? this.sides[side].witness.velocity(id, at, t, out) : out.set(0, 0, 0); }

  touch(side, id, at, way, t) {
    const part = this.wear.part(side, id), witness = this.sides[side]?.witness;
    if (!part || !witness?.matrix(id, t, _m)) return null;
    const back = _inv.copy(_m).invert(), p = _at.copy(at).applyMatrix4(back).multiplyScalar(1000), d = _way.copy(way).transformDirection(back);
    const link = witness.links[witness.linkOf.get(id) ?? 0], spins = link?.type === 'spin' && !link.wheel && !witness.isLoose(id, t), near = spins ? onRing(part.raw, link, p, d) : nearest(part.raw, p);
    if (!near || near.far > 70) return null;
    const m = part.frame.matrix.elements;
    return { part, p: into(near.p.clone().sub(part.frame.origin), m), n: into(near.n.clone(), m).normalize(), way: into(d.clone(), m).normalize(), far: near.far };
  }

  // --- blows ------------------------------------------------------------------------------------------------------------

  blow(e) {
    if (!(e.J > 2)) return;
    const at = new Vector3().fromArray(e.at), way = this.slide(e, at);
    this.once(e, () => { const rand = dice(e.t + (e.J % 7)); if (e.how === 'floor' || e.how === 'wall') this.scrapeSelf(e, at, way, rand); else this.scarBoth(e, at, way, rand); });
    if (e.how === 'floor' || (at.z < 0.012 && e.sparks)) this.scarFloor(e, at, way);
    if (e.how === 'wall') this.scarWall(e, at, way);
  }

  // Which way one ran over the other: a tooth goes along its path, everything else as the two moved against each other
  slide(e, at) {
    const dir = new Vector3().fromArray(e.dir ?? [0, 0, 1]);
    if (e.how === 'bite' || e.how === 'skid') return dir;
    const v = this.velocity(e.by ?? e.on, e.by == null ? e.item : e.with, at, e.t, new Vector3());
    if (e.by != null) v.sub(this.velocity(e.on, e.item, at, e.t, new Vector3()));
    return v.lengthSq() > 1 ? v.normalize() : dir;
  }

  scarBoth(e, at, way, rand) {
    const size = Math.sqrt(e.J), struck = this.touch(e.on, e.item, at, way, e.t), tool = e.by != null ? this.touch(e.by, e.with, at, _back.copy(way).negate(), e.t) : null;
    // e.r: how round the corner is that hit, e.w: how wide (sim/damage.js). A sharp one leaves a clean narrow cut, a blunt one a dent with a smear round it.
    const wide = e.w ? clamp(e.w / 1.7, 2, 40) : tool ? edgeOf(tool.part) : 10, keen = e.r ? clamp(0.55 - (e.r < 0.35 ? 0.53 : 1.2) * Math.log10(e.r / 0.35)) : 0.55, tooth = e.how === 'bite' || e.how === 'skid', paint = this.wear.paint.bind(this.wear);
    if (struck) {
      const colour = tool ? rubOf(tool.part) : null, hard = /steel|titanium/.test(struck.part.spec.look);
      if (e.how === 'bite' || e.how === 'pierce') {
        const long = clamp(10 + size * 1.7, 12, 78) * (0.7 + 0.55 * keen);
        paint(struck, 'gouge', { long, wide: clamp(wide * (2.1 - 0.7 * keen), 5, 34), strength: clamp((0.2 + size / 26) * (0.5 + 0.9 * keen), 0.2, 1), seed: rand() });
        paint(struck, 'scrape', { long: long * 2.1, wide: wide * (2.4 - 1.1 * keen), strength: clamp((0.3 + size / 34) * (1.4 - 0.73 * keen)), seed: rand() });
      } else if (e.how === 'crush') {
        // pushed in, nothing slid: a hole with a bright rim
        paint(struck, 'gouge', { long: clamp(e.w * 1.6, 5, 40), wide: clamp(e.w * 1.4, 5, 36), strength: 0.9, seed: rand() });
        paint(struck, 'dent', { long: clamp(e.w * 3, 10, 70), strength: clamp(size / 20, 0.2, 0.7), seed: rand() });
      } else if (e.how === 'skid') {
        const long = clamp(28 + size * 5, 30, 200);
        paint(struck, 'scrape', { long, wide: clamp(wide * 1.7, 6, 40), strength: clamp(0.35 + size / 30), seed: rand() });
        if (size > 8) paint(struck, 'gouge', { long: long * 0.6, wide: clamp(wide * 0.6, 3, 12), strength: clamp(size / 45, 0.15, 0.6), seed: rand() });
      } else {
        paint(struck, 'scrape', { long: clamp(22 + size * 4, 24, 110), wide: clamp(14 + size * 2.6, 16, 80), strength: clamp(0.14 + size / 30, 0.15, 0.7), seed: rand() });
      }
      if (size > 4) paint(struck, 'dent', { long: clamp(12 + size * 2.0, 16, 95), strength: clamp(size / (tooth ? 90 - 60 * (1 - keen) : 26), 0.05, 0.95), seed: rand() });
      if (colour) paint(struck, 'scuff', { long: clamp(26 + size * 3.4, 26, 130), wide: clamp(wide * 1.4 + size * 0.7, 10, 60), strength: clamp(0.25 + size / 50, 0.25, 0.7), seed: rand(), colour });
      if (hard && e.sparks) paint(struck, 'heat', { long: clamp(14 + size * 1.8, 18, 80), strength: clamp(size / 55, 0.1, 0.7), seed: rand() });
    }
    if (tool) {
      paint(tool, 'scrape', { long: clamp(16 + size * 1.2, 18, 60), wide: clamp(wide * 1.6, 8, 44), strength: clamp(0.3 + size / 26), seed: rand() });
      if (size > 9) paint(tool, 'dent', { long: clamp(8 + size * 0.7, 12, 40), strength: clamp(size / 60, 0.1, 0.6), seed: rand() });
      if (tooth && size > 7) paint(tool, 'heat', { long: clamp(12 + size, 16, 60), strength: clamp(size / 120, 0.05, 0.3), seed: rand() });
      const rub = struck ? rubOf(struck.part) : null;
      if (rub) paint(tool, 'scuff', { long: 34, wide: clamp(wide * 1.5, 10, 40), strength: clamp(size / 50, 0.12, 0.5), seed: rand(), colour: rub });
    }
    if (e.sparks && e.J > 60) this.spatter(e, at, way, rand);
  }

  // An edge that chipped, rolled over or was crushed: bright metal where it was sharp
  dulled(e) {
    if (e.how === 'worn') return;
    const spot = this.touch(e.side, e.item, new Vector3().fromArray(e.at), _back.set(0, 0, 1), e.t), wide = clamp(6 + e.radius * 9, 6, 30);
    if (spot) this.wear.paint(spot, e.how === 'chipped' ? 'gouge' : 'scrape', { long: wide * 1.3, wide, strength: clamp(0.4 + e.radius / 2, 0.4, 1), seed: (e.t * 7.3) % 1 });
  }

  // What flew off hot and stuck to whatever was near
  spatter(e, at, way, rand) {
    const reach = clamp(0.05 + Math.sqrt(e.J) * 0.004, 0.06, 0.18), from = at.clone().addScaledVector(way, reach * 0.35), list = [];
    for (const s of this.sides) for (const i of s.model.items) {
      const part = this.wear.part(s.f.side, i.id);
      if (!part || i.sticker || !s.witness.matrix(i.id, e.t, _m)) continue;
      const p = into(_u.copy(from).applyMatrix4(_inv.copy(_m).invert()).multiplyScalar(1000).sub(part.frame.origin), part.frame.matrix.elements), far = _v.copy(p).clamp(part.lo, part.hi).distanceTo(p) / 1000;
      if (far < reach) list.push([far, s.f.side, i.id]);
    }
    for (const [far, side, id] of list.sort((a, b) => a[0] - b[0]).slice(0, 7)) {
      const spot = this.touch(side, id, from, way, e.t), size = Math.sqrt(e.J);
      if (spot) this.wear.paint(spot, 'specks', { long: clamp(50 + size * 3.2, 55, 170), wide: clamp(36 + size * 2, 40, 110), strength: clamp((1 - far / reach) * (0.35 + size / 45), 0, 0.95), seed: rand() });
    }
  }

  // A machine that slides along the floor or into the wall
  scrapeSelf(e, at, way, rand) {
    const spot = this.touch(e.on, e.item, at, _back.copy(way).negate(), e.t), size = Math.sqrt(e.J);
    if (!spot) return;
    const wide = clamp(Math.min(edgeOf(spot.part) * 1.5, 12 + size * 1.6), 6, 60), steel = e.how === 'floor' || at.z < 0.3;
    this.wear.paint(spot, 'scrape', { long: clamp(20 + size * 4.5, 22, 150), wide, strength: clamp((steel ? 0.24 : 0.1) + size / 30, 0.12, 0.95), seed: rand() });
    if (size > 5) this.wear.paint(spot, 'dent', { long: clamp(10 + size * 1.5, 14, 70), strength: clamp(size / 40, 0.1, 0.8), seed: rand() });
    this.wear.paint(spot, 'scuff', { long: clamp(24 + size * 3, 26, 110), wide: wide * 1.2, strength: clamp(0.16 + size / 60, 0.16, 0.5), seed: rand(), colour: e.how === 'floor' ? FLOOR_DYE : steel ? KICK_DIRT : '#b9c4c8' });
    if (e.sparks && e.J > 60) { this.wear.paint(spot, 'heat', { long: clamp(12 + size, 16, 50), strength: clamp(size / 90, 0.06, 0.4), seed: rand() }); this.spatter(e, at, way, rand); }
  }

  scarFloor(e, at, way) {
    const { marks } = this.room, rand = dice(e.t * 3 + 1), size = Math.sqrt(e.J), k = this.arena.scale, flat = Math.hypot(way.x, way.y), a = flat > 0.2 ? Math.atan2(way.y, way.x) : rand() * 6.283;
    if (e.sparks) {
      marks.add('gouge', at.x, at.y, { angle: a, length: clamp(0.03 + size * 0.0065, 0.035, 0.26) * k, width: clamp(0.006 + size * 0.0004, 0.006, 0.02) * k, strength: clamp(0.35 + size / 25), seed: rand() });
      for (let n = 0; n < 2 + size * 0.10; n++) this.line(at, a + (rand() - 0.5) * 0.16, clamp(0.05 + size * 0.009, 0.05, 0.4) * k * (0.35 + rand()), (rand() - 0.5) * 0.034 * k, (rand() - 0.5) * 0.12 * k, 0.35 + 0.6 * rand(), rand);
      if (e.J > 120) marks.add('soot', at.x + Math.cos(a) * 0.05, at.y + Math.sin(a) * 0.05, { angle: a, length: (0.14 + size * 0.009) * k, width: (0.08 + size * 0.005) * k, strength: clamp(0.06 + size / 260, 0.06, 0.2), seed: rand() });
    } else for (let n = 0; n < 1 + size * 0.22; n++) this.line(at, a + (rand() - 0.5) * 0.3, clamp(0.03 + size * 0.012, 0.03, 0.25) * k * (0.3 + rand()), (rand() - 0.5) * 0.05 * k, (rand() - 0.5) * 0.06 * k, 0.2 + 0.5 * rand(), rand);
  }

  line(at, angle, length, aside, on, strength, rand) { const c = Math.cos(angle), s = Math.sin(angle); this.room.marks.add('scratch', at.x - s * aside + c * on, at.y + c * aside + s * on, { angle, length, width: 0.0016 + 0.0026 * rand(), strength, seed: rand() }); }

  // The walls: steel along the foot takes grooves, the clear sheets above it go white, and both keep some of what hit them
  scarWall(e, at, way) {
    const { scars, half } = this.room, spot = this.room.onWall(at);
    if (!spot) return;
    const rand = dice(e.t * 5 + 2), size = Math.sqrt(e.J), v = spot.along(way), a = Math.hypot(v[0], v[1]) > 0.25 ? Math.atan2(v[1], v[0]) : rand() * 6.283, steel = at.z < 0.3, k = Math.min(1.4, half / 3.5);
    const add = (kind, more) => scars.add(kind, spot.x, spot.y, { angle: a, seed: rand(), ...more });
    add('gouge', { length: clamp(0.03 + size * 0.006, 0.04, 0.24) * k, width: clamp(0.008 + size * 0.0007, 0.008, 0.035) * k, strength: clamp((steel ? 0.3 : 0.15) + size / 30) });
    for (let n = 0; n < 3 + size * 0.3; n++) scars.add('scratch', spot.x + (rand() - 0.5) * 0.11 * k, spot.y + (rand() - 0.5) * 0.07 * k, { angle: a + (rand() - 0.5) * 0.6, length: clamp(0.04 + size * 0.009, 0.04, 0.32) * k * (0.3 + rand()), width: 0.0018 + 0.0035 * rand() ** 2, strength: 0.15 + 0.75 * rand() ** 2, seed: rand() });
    add('rubber', { length: (0.07 + size * 0.004) * k, width: (0.02 + size * 0.0014) * k, strength: clamp(0.12 + size / 90, 0.12, 0.5) });
    if (e.sparks) add('soot', { length: (0.12 + size * 0.006) * k, width: (0.08 + size * 0.004) * k, strength: clamp(size / 130, 0.05, 0.3) });
  }

  // --- fire and arcs --------------------------------------------------------------------------------------------------------

  // Soot settles on everything near a burning part, a little more every moment
  fire(e) {
    [0.25, 0.7, 1.4, 2.4, 3.8, 5.6, 8, 11].forEach((after, k) => this.later.push({ t: e.t + after, work: (t) => {
      const witness = this.sides[e.side].witness, part = this.wear.part(e.side, e.item);
      if (!part || !witness.matrix(e.item, t, _m)) return;
      const at = part.frame.origin.clone().multiplyScalar(0.001).applyMatrix4(_m), key = `${e.side}${e.item}${k}`;
      this.once(e.soot?.[key] ?? ((e.soot ??= {})[key] = {}), () => this.soot(e.side, at, t, 0.16 + 0.05 * k, 0.5));
      if (at.z < 0.25) this.room.marks.add('soot', at.x, at.y, { angle: k * 2.1, length: (0.22 + 0.05 * k) * this.arena.scale, strength: 0.2, seed: k * 0.13 });
    } }));
  }

  soot(side, at, t, reach, strength) {
    const s = this.sides[side], rand = dice(t), list = [];
    for (const i of s.model.items) {
      const spot = i.sticker ? null : this.touch(side, i.id, at, _back.set(0, 0, 1), t);
      if (spot && spot.far < reach * 1000) list.push(spot);
    }
    for (const spot of list) this.wear.paint(spot, 'cloud', { long: 90 + 90 * rand(), wide: 70 + 60 * rand(), strength: strength * (1 - spot.far / (reach * 1000)) * (0.5 + 0.6 * rand()), seed: rand(), colour: '#0a0908' });
  }

  burnMark(e) {                                             // where a thick wire touched: melted copper and a black bloom
    const at = new Vector3().fromArray(e.at);
    this.spatter({ ...e, J: 200 }, at, _back.set(0, 0, 1).clone(), dice(e.t));
    this.soot(e.side, at, e.t, 0.07, 0.6);
  }

  // --- driving and sliding ------------------------------------------------------------------------------------------------------

  // Forks, wedges and corners that touch the floor scribe it, as a scriber does; tyres that slip leave rubber
  drag(s, now) {
    const main = s.witness.linkMatrix(0, now, _m) ? _u.setFromMatrixPosition(_m) : null;
    if (main) { if (s.last) s.gone += Math.min(0.3, s.last.distanceTo(main)); (s.last ??= new Vector3()).copy(main); }
    let link = -1, there = false;
    for (const foot of s.feet) {
      if (foot.link !== link) { link = foot.link; there = s.witness.linkMatrix(link, now, _m); }
      if (!there || s.witness.isLoose(foot.item, now)) { foot.from = null; continue; }
      const p = _v.copy(foot.p).applyMatrix4(_m);
      if (p.z > 0.0045) { foot.from = null; continue; }
      if (!foot.from) { foot.from = p.clone(); continue; }
      const dx = p.x - foot.from.x, dy = p.y - foot.from.y, far = Math.hypot(dx, dy);
      if (far < 0.055) continue;
      if (far < 0.4) {
        this.room.marks.add('drag', (p.x + foot.from.x) / 2, (p.y + foot.from.y) / 2, { angle: Math.atan2(dy, dx), length: far * 1.01, width: foot.wide, strength: foot.deep, seed: foot.wide * 97 });
        this.rub(s, foot, far, _way2.set(dx, dy, 0), FLOOR_DYE, now);
      }
      foot.from.copy(p);
    }
    this.along(s, now);
    for (const w of s.wheels) this.roll(s, w, now);
  }

  // What slides is ground down where it touches, a little more every hand's breadth, and takes some of the dye along
  rub(s, foot, far, way, colour, now) {
    if ((foot.slid += far) < foot.next) return;
    foot.next = foot.slid + 0.16 + foot.slid * 0.10;
    if (!s.witness.matrix(foot.item, now, _inv)) return;
    const spot = this.spotAt(s, foot, way), k = clamp(0.16 + foot.slid * 0.05, 0.16, 0.5), seed = (foot.slid * 3.7) % 1, long = 26 + 60 * seed;
    if (!spot) return;
    this.wear.paint(spot, 'scrape', { long, wide: 9 + 16 * ((seed * 7) % 1), strength: k, seed });
    if (seed < 0.6) this.wear.paint(spot, 'scuff', { long: long * 1.1, wide: 14, strength: 0.16 + k * 0.4, seed: 1 - seed, colour });
  }

  // The same corner in the frame of its part. _inv holds where the part stands
  spotAt(s, foot, way) {
    const part = this.wear.part(s.f.side, foot.item); if (!part) return null;
    const m = part.frame.matrix.elements, back = _inv.invert();
    return { part, p: into(foot.p.clone().multiplyScalar(1000).sub(part.frame.origin), m), n: into(foot.n.clone(), m).normalize(), way: into(way.clone().negate().normalize().transformDirection(back), m).normalize() };
  }

  // Along a wall: the same, and the wall remembers it as well
  along(s, now) {
    const { half } = this.room; let link = -1, there = false;
    if (s.last && half - Math.max(Math.abs(s.last.x), Math.abs(s.last.y)) > s.f.size + 0.15) return;
    for (const foot of s.feet) {
      if (foot.link !== link) { link = foot.link; there = s.witness.linkMatrix(link, now, _m); }
      const p = there && !s.witness.isLoose(foot.item, now) ? _v.copy(foot.p).applyMatrix4(_m) : null;
      if (!p || half - Math.max(Math.abs(p.x), Math.abs(p.y)) > 0.006) { foot.wall = null; continue; }
      if (!foot.wall) { foot.wall = p.clone(); continue; }
      const far = foot.wall.distanceTo(p); if (far < 0.04) continue;
      const spot = far < 0.4 ? this.room.onWall(p) : null, way = _way2.subVectors(p, foot.wall);
      if (spot) { const v = spot.along(way); this.room.scars.add('scratch', spot.x - v[0] / 2, spot.y - v[1] / 2, { angle: Math.atan2(v[1], v[0]), length: far * 1.1, width: foot.wide * 1.6, strength: foot.deep, seed: foot.wide * 97 }); this.rub(s, foot, far, way, KICK_DIRT, now); }
      foot.wall.copy(p);
    }
  }

  roll(s, w, now) {
    if (!s.witness.linkMatrix(w.parent, now, _m)) { w.was = null; return; }
    const at = _v.copy(w.at).applyMatrix4(_m), speed = Math.abs(this.tape.turn(w.name, now)?.[1] ?? 0) * w.radius;
    if (at.z > w.radius * 1.25 || at.z < w.radius * 0.5) { w.was = null; return; }
    if (w.was) {
      const dx = at.x - w.was.x, dy = at.y - w.was.y, gone = Math.hypot(dx, dy), slip = Math.abs(speed - gone * FPS);
      if (slip > 1.0 && speed < 14) {
        w.slip += Math.max(gone, slip / FPS * 0.25);
        if (w.slip > 0.035) { w.slip = 0; this.room.marks.add('rubber', at.x, at.y, { angle: gone > 0.0005 ? Math.atan2(dy, dx) : now * 7, length: Math.max(0.05, gone * 2.4), width: w.radius * 0.55, strength: clamp(slip * 0.03, 0.03, 0.13), seed: now % 1 }); }
      }
    }
    (w.was ??= new Vector3()).copy(at);
  }

  dirty() { for (const s of this.sides) { const k = 1 - Math.exp(-s.gone / 16); for (const i of s.model.items) this.wear.part(s.f.side, i.id)?.dirt.value.setX(k).setY(s.low); } }

  dispose() { this.wear.dispose(); }
}

const _m = new Matrix4(), _inv = new Matrix4(), _at = new Vector3(), _way = new Vector3(), _back = new Vector3(), _u = new Vector3(), _v = new Vector3(), _w = new Vector3(), _way2 = new Vector3();
const _tri = new Triangle(), _best = new Vector3(), _n = new Vector3();

// What comes off a part when something rubs on it: its colour if it has one, black from tyres, nothing from bare metal
function rubOf(part) {
  const { spec } = part;
  if (spec.colour) return spec.colour;
  if (isMetal(spec.look)) return null;
  const c = stockColour(spec.look);
  return `rgb(${c.map((x) => Math.round(255 * Math.sqrt((x / 255) ** 2))).join(',')})`;
}

// How wide the edge is that a part hits with (mm): its thinnest side
function edgeOf(part) { return clamp(Math.min(part.hi.x - part.lo.x, part.hi.y - part.lo.y, part.hi.z - part.lo.z), 3, 26); }

// The nearest place on a mesh (mm). { p, n, far }
function nearest({ v, i }, at) {
  let best = 80 * 80, found = false; const { x, y, z } = at;
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3, r = Math.sqrt(best);
    if (Math.min(v[a], v[b], v[c]) > x + r || Math.max(v[a], v[b], v[c]) < x - r || Math.min(v[a + 1], v[b + 1], v[c + 1]) > y + r || Math.max(v[a + 1], v[b + 1], v[c + 1]) < y - r || Math.min(v[a + 2], v[b + 2], v[c + 2]) > z + r || Math.max(v[a + 2], v[b + 2], v[c + 2]) < z - r) continue;
    _tri.a.fromArray(v, a); _tri.b.fromArray(v, b); _tri.c.fromArray(v, c);
    const d = _tri.closestPointToPoint(at, _w).distanceToSquared(at);
    if (d >= best) continue;
    if (_tri.getArea() < 1e-4) continue;
    best = d; found = true; _best.copy(_w); _tri.getNormal(_n);
  }
  return found ? { p: _best, n: _n, far: Math.sqrt(best) } : null;
}

// The same on something that spins: which tooth it was nobody saw, so any place at that distance from the axis will do. The way it
// was scraped runs round the axis.
function onRing({ v, i }, link, at, way) {
  const axis = _u.fromArray(link.axis ?? [0, 1, 0]).normalize(), o = link.at ?? [0, 0, 0], h0 = (at.x - o[0]) * axis.x + (at.y - o[1]) * axis.y + (at.z - o[2]) * axis.z;
  const r0 = Math.sqrt(Math.max(0, (at.x - o[0]) ** 2 + (at.y - o[1]) ** 2 + (at.z - o[2]) ** 2 - h0 * h0)); let best = 1e9, found = -1;
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3, x = (v[a] + v[b] + v[c]) / 3 - o[0], y = (v[a + 1] + v[b + 1] + v[c + 1]) / 3 - o[1], z = (v[a + 2] + v[b + 2] + v[c + 2]) / 3 - o[2];
    const h = x * axis.x + y * axis.y + z * axis.z, r = Math.sqrt(Math.max(0, x * x + y * y + z * z - h * h)), far = (r - r0) ** 2 + (h - h0) ** 2 + ((t * 7919) % 97) * 0.12;
    if (far < best) { best = far; found = t; }
  }
  if (found < 0) return null;
  const [a, b, c] = [0, 1, 2].map((k) => i[found + k] * 3);
  _tri.a.fromArray(v, a); _tri.b.fromArray(v, b); _tri.c.fromArray(v, c);
  _tri.getMidpoint(_best); _tri.getNormal(_n);
  way.crossVectors(axis, _w.copy(_best).sub(_v.fromArray(o))).normalize();
  return { p: _best, n: _n, far: Math.min(60, Math.sqrt(best)) };
}

// The corners a machine can touch the floor with, a few for every body that has a place of its own on the tape
function feetOf(f) {
  const ways = [], feet = [];
  for (let k = 0; k < 14; k++) { const a = k * 2.39996, z = 1 - (2 * (k + 0.5)) / 14, r = Math.sqrt(1 - z * z); ways.push([Math.cos(a) * r, Math.sin(a) * r, z]); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-3, 3]) ways.push([x, y, z]);
  const rolls = (l) => { for (let k = l, n = 0; k > 0 && n < 9; k = f.links[k]?.parent ?? 0, n++) if (f.links[k]?.type === 'spin') return true; return false; };
  const groups = new Map();
  for (const s of f.built.states) { const { spec } = s; if (spec.sticker || SOFT.has(spec.look) || rolls(spec.link ?? 0)) continue; const k = spec.link ?? 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  for (const [link, list] of groups) {
    const best = ways.map(() => ({ d: -1e9, at: null, s: null }));
    for (const s of list) { const { v } = s.raw, step = Math.max(1, Math.floor(v.length / 3 / 2500)) * 3; for (let k = 0; k < v.length; k += step) ways.forEach((w, n) => { const d = v[k] * w[0] + v[k + 1] * w[1] + v[k + 2] * w[2]; if (d > best[n].d) { best[n].d = d; best[n].at = k; best[n].s = s; } }); }
    const seen = new Set();
    for (const b of best) {
      if (!b.s) continue;
      const p = new Vector3().fromArray(b.s.raw.v, b.at).multiplyScalar(0.001), key = p.toArray().map((x) => Math.round(x * 200)).join();
      if (seen.has(key)) continue;
      seen.add(key);
      const own = (feet.length * 0.618) % 1, metal = isMetal(b.s.spec.look);
      feet.push({ link, item: b.s.id, p, n: new Vector3().fromArray(ways[best.indexOf(b)]).normalize(), from: null, wide: 0.0014 + 0.0026 * own, deep: metal ? 0.10 + 0.26 * own * own : 0.04 + 0.06 * own });
    }
  }
  return feet;
}

function wheelsOf(f) { return f.spins.filter((s) => s.wheel && s.radius).map((s) => ({ name: s.name, parent: s.link.parent, at: new Vector3().fromArray(s.link.at).multiplyScalar(0.001), radius: s.radius, was: null, slip: 0 })); }
