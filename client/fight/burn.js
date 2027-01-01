// Things that smoke and burn, as they do it in the box.
// A motor or a board that has had enough gives wisps first, then more. A lithium pack that has been holed vents: hard jets of pale
// vapour, quicker and thicker. Then it lights, and one cell after the other goes off like a flare: a roaring jet with a crimson edge,
// molten specks in it and thick smoke that glows from below. After that it is only a dirty fire.
//
//   const burning = new Burning(arena)
//   burning.step(dt)             once per picture, with the tape time that has passed
import { Vector3 } from 'three';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), rnd = (a, b) => a + Math.random() * (b - a);
const PACK = /battery|pack|cell/, CELLS = 6, EACH = 1.15, NEXT = 0.42;      // cells that go off, how long each roars, how long until the next one lights (s)
const CRIMSON = [1.25, 0.62, 0.5], ORANGE = [1.1, 0.9, 0.75];

export class Burning {
  constructor(arena) { this.arena = arena; this.dirs = new Map(); }

  step(dt) {
    if (!(dt > 0)) return;
    this.dt = dt; this.light = { power: 0, at: null, colour: '#ff9a48' };
    for (const f of this.arena.fighters) for (const b of f.burning) this.one(f, b);
    this.lamp();
  }

  // how many of something that comes at `rate` per second fall into this picture
  some(rate) { const n = rate * this.dt * this.arena.effects.much; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); }

  one(f, b) {
    const { t } = this.arena, age = t - b.t, s = f.built.byId.get(b.item);
    if (age < 0 || !s || !s.node.visible) return;
    if (!b.fire && f.burning.some((x) => x.fire && x.item === b.item && x.t <= t)) return;      // it is past smoking
    const pack = PACK.test(s.spec.kind ?? '') || s.spec.cells, at = f.itemAt(b.item, _at).clone(), big = clamp(Math.cbrt((s.spec.mass ?? 0.3) / 0.45), 0.5, 2.2);
    f.built.burn(b.item, clamp(age * (b.fire ? 0.45 : 0.12), 0, b.fire ? 1 : 0.5));
    if (b.fire) this.fire(f, b, s, at, age, big, pack); else if (pack) this.vent(f, b, s, at, age, big); else this.wisp(f, at, age, big);
  }

  // How fast the thing itself is moving: a flame goes along with what it comes out of
  pace(b, at) {
    if (b.last && this.dt > 0) (b.v ??= new Vector3()).subVectors(at, b.last).divideScalar(this.dt).clampLength(0, 9); else b.v = new Vector3();
    (b.last ??= new Vector3()).copy(at); return b.v;
  }

  // Each cell opens somewhere else, the same place every time
  way(s, k) {
    const key = `${s.id}:${k}`; let d = this.dirs.get(key);
    if (!d) { const a = s.seed * 40 + k * 2.4, up = 0.25 + 0.75 * Math.abs(Math.sin(a * 1.7)); this.dirs.set(key, (d = new Vector3(Math.cos(a), Math.sin(a), up).normalize())); }
    _way.copy(d).transformDirection(s.node.matrixWorld);
    if (_way.z < -0.1) _way.z *= -0.6;                       // down there is the floor: it comes back up
    return _way.normalize();
  }

  wisp(f, at, age, big) {
    const { effects: fx } = this.arena, out = f.lid(at), much = age < 1.5 ? 4 : age < 9 ? 11 : 3, thick = clamp(0.10 + age * 0.05, 0.1, 0.3);
    for (let k = this.some(much); k > 0; k--) fx.puff(out, { colour: '#a7a7ab', thick, from: 0.016, to: 0.16 + 0.12 * clamp(age / 3), life: 2.4, speed: [0, 0, 0.55], spread: 0.02 * big });
  }

  vent(f, b, s, at, age, big) {
    const { effects: fx, t } = this.arena, k = Math.floor(age / 0.55) % CELLS, grow = clamp(0.35 + age * 0.5, 0.35, 1), beat = 0.45 + 0.55 * Math.abs(Math.sin(t * 7.3 + k)), way = this.way(s, k), v = (1.6 + 1.9 * beat) * big;
    if (age > 14) return this.wisp(f, at, age, big);
    for (let n = this.some(170 * grow * beat); n > 0; n--) { const q = v * rnd(0.35, 1.25); fx.puff(at, { colour: '#b9b7b4', thick: 0.15 * grow, from: 0.010, to: (0.05 + 0.07 * q) * rnd(0.7, 1.2) * big, life: rnd(0.6, 1.6), spread: 0.010, speed: [way.x * q, way.y * q, way.z * q + 0.35] }); }
  }

  fire(f, b, s, at, age, big, pack) {
    const { effects: fx, t } = this.arena, out = f.lid(at), go = this.pace(b, at), short = 1 / (1 + go.length() * 0.35); let roar = 0;
    if (pack) for (let k = 0; k < CELLS; k++) {
      const on = age - k * NEXT; if (on < 0 || on > EACH) continue;
      const power = Math.min(1, on * 9) * (1 - clamp((on - 0.5) / (EACH - 0.5)) ** 2) * (0.75 + 0.25 * Math.sin(t * 43 + k * 2)), way = this.way(s, k + 7), v = (2.4 + 2.8 * power) * big; roar += power;
      for (let n = this.some(230 * power); n > 0; n--) { const q = v * rnd(0.7, 1.15); fx.flame(at, big * rnd(0.8, 1.7), { way: _v.set(way.x * q + rnd(-0.35, 0.35), way.y * q + rnd(-0.35, 0.35), way.z * q).add(go), tint: Math.random() < 0.4 ? CRIMSON : ORANGE, life: 0.75 * short, spread: 0.012 }); }
      if (Math.random() < this.dt * 60 * power) fx.fan(at, way, null, 5 * big, { speed: 7, colour: '#ffb868', fork: 0.1, heat: 2.6, drops: 0.35, wide: 2.2, late: 0.02 });
      for (let n = this.some(16 * power); n > 0; n--) fx.puff(_v.copy(at).addScaledVector(way, 0.28 * big), { colour: '#4a4642', thick: 0.44, from: 0.05, to: rnd(0.45, 0.8) * big, life: rnd(2.2, 3.8), speed: [way.x * 1.6, way.y * 1.6, 1.3] });
    }
    // what burns inside comes out where the machine is open: at the top
    const calm = clamp(age * 1.6, 0.2, 1) * (age > 13 ? 0.35 : 1) * (pack && age < CELLS * NEXT ? 0.55 : 1);
    for (let n = this.some(150 * calm); n > 0; n--) fx.flame(n % 3 ? out : at, big * (n % 3 ? 1.5 : 1.1), { tint: ORANGE, way: go, life: 1.15 * short });
    for (let n = this.some((age > 13 ? 5 : 13) * calm); n > 0; n--) fx.puff(_v.copy(out).setZ(out.z + 0.12), { colour: '#2b2a2a', thick: 0.42, from: 0.04, to: 0.62 * big, life: 3, speed: [0, 0, 1.0] });
    if (Math.random() < this.dt * 6 * calm) fx.sparks(at, _up, 3, { speed: 2.4, colour: '#ff9a3c', wide: 0.5, life: 1, fork: 0 });
    const flicker = 0.72 + 0.16 * Math.sin(t * 23) + 0.12 * Math.sin(t * 61 + 1), power = (1.1 * calm + 3 * Math.min(1.5, roar)) * flicker * big;
    if (power > this.light.power) this.light = { power, at: out.clone().setZ(out.z + 0.14 + 0.1 * roar), colour: roar > 0.3 ? '#ff7a35' : '#ff8a30' };
  }

  lamp() {                                                  // the strongest fire lights the box
    const { light } = this.arena.effects.hearth, l = this.light; light.intensity = l.power; if (!l.at) return;
    light.color.set(l.colour); light.position.copy(l.at);
  }
}

const _at = new Vector3(), _way = new Vector3(), _v = new Vector3(), _up = new Vector3(0, 0, 1);
