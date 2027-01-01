// Mechs written as designs, for trying balance on: real plates, joint drives, a pack, a computer and every wire between them.
//   plain(k)  human proportions, 0.9 m, about 20 kg       squat()  0.6 m, 25 kg, one arm a hammer       odd()  knees that bend backwards, four arms, a saw
// Millimetres in the robot's frame, everything at rest. s is +1 for the left side, -1 for the right.
import { COMPONENTS } from '../../core/catalog.js';

const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const TURN = { '+y': [0, 0, 0], '-y': [0, 0, 180], '+z': [90, 0, 0], '-z': [-90, 0, 0], '+x': [0, 0, -90], '-x': [0, 0, 90] };
const r1 = (x) => Math.round(x * 10) / 10;

export class Maker {
  constructor(name, about, limits) {
    this.d = {
      format: 1, name, class: 'heavy', about, limits, paint: { base: '#c9552f', accent: '#2f6f73', trim: '#e9e4d8' }, materials: {}, parts: {}, links: {}, items: [], drives: {}, wires: [],
      driver: { mode: 'house', front: 0 }, mech: {},
    };
    this.wired = [];
  }

  /** A part drawn where it sits: `code` in the robot's frame. */
  part(id, link, material, code, o = {}) {
    this.d.parts[id] = { material, code: `return ${code}`, ...o.part };
    this.d.items.push({ id, use: id, link, at: [0, 0, 0], ...(o.fix ? { fix: o.fix } : null) });
    return this;
  }

  /**
   * A joint with its drive. at: a point on the axis. way: '+x' … where the flange looks. face: how far along `way` from `at` the end of the flange is.
   * The drive sits on `on`; what turns begins at the flange.
   */
  joint(id, on, use, at, way, face, limits, o = {}) {
    const { l, out } = COMPONENTS[use].shape, sign = way[0] === '-' ? -1 : 1, axis = AXES[way[1]];
    const mid = face - out - l / 2;
    this.d.links[id] = { on, type: 'hinge', at: at.map(r1), axis, limits };
    this.d.items.push({ id: `m_${id}`, use, link: on, at: at.map((x, i) => r1(x + axis[i] * sign * mid)), rot: TURN[way], fix: o.fix ?? { type: 'bolts', n: 8, size: COMPONENTS[use].shape.d > 95 ? 'M5' : 'M4' } });
    this.d.drives[id] = { type: 'servo', from: `m_${id}`, to: id };
    this.wired.push(`m_${id}`);
    return this;
  }

  item(id, use, at, o = {}) { this.d.items.push({ id, use, at, ...o }); return this; }

  /** Supply and orders for every joint drive: straight from the switch, and one channel each. */
  wire(extra = []) {
    const w = this.d.wires, awg = (use) => (COMPONENTS[use].spec.stallA > 60 ? 8 : COMPONENTS[use].spec.stallA > 30 ? 12 : 16);
    w.push({ id: 'main', from: 'pack.out', to: 'kill.in', awg: 8, ends: ['xt90', 'solder'], strain: true });
    w.push({ id: 'five', from: 'kill.out', to: 'reg.in', awg: 18, ends: ['solder', 'solder'], strain: true });
    w.push({ id: 'five_brain', from: 'reg.out', to: 'brain.power', awg: 22, ends: ['solder', 'servo'], strain: true });
    this.wired.forEach((m, i) => {
      const { use } = this.d.items.find((x) => x.id === m);
      w.push({ id: `p_${m}`, from: 'kill.out', to: `${m}.power`, awg: awg(use), ends: ['solder', 'solder'], strain: true });
      w.push({ id: `s_${m}`, from: `brain.ch${i + 1}`, to: `${m}.signal`, awg: 26, ends: ['servo', 'servo'], strain: true });
    });
    w.push(...extra.map((f) => (typeof f === 'function' ? f(this.wired.length + 1) : f)));
    return this;
  }
}

const slab = (x0, y0, z0, x1, y1, z1, r = 3) => {
  const [a, b, c] = [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)];
  return `box(${r1(a)}, ${r1(b)}, ${r1(c)}, {chamfer: ${Math.min(r, a / 4, b / 4, c / 4).toFixed(1)}}).move(${r1((x0 + x1) / 2)}, ${r1((y0 + y1) / 2)}, ${r1((z0 + z1) / 2)})`;
};
/** A flat bone between two joints that turn about y, y0 to y1 thick, with holes to save weight. */
const bone = ([x0, z0], [x1, z1], r0, r1_, y0, y1) => {
  const t = Math.abs(y1 - y0), y = (y0 + y1) / 2, c = (x, z, r) => `cyl(${r1(r)}, ${r1(t)}, {axis: 'y'}).move(${r1(x)}, ${r1(y)}, ${r1(z)})`;
  const mid = [0.36, 0.64].map((f) => `cyl(${r1(0.5 * Math.min(r0, r1_))}, ${r1(t + 4)}, {axis: 'y'}).move(${r1(x0 + f * (x1 - x0))}, ${r1(y)}, ${r1(z0 + f * (z1 - z0))})`);
  return `hull(${c(x0, z0, r0)}, ${c(x1, z1, r1_)}).sub(${mid.join(', ')})`;
};

/**
 * A leg with six joints: hip about z, x and y, knee about y, ankle about y and x.
 * hip, knee, ankle: [x, z]. y: of the hip. drives: { yaw, roll, pitch, knee, ankle, foot }. sole: [back, front, half width]
 */
export function leg(m, s, { side = s > 0 ? 'l' : 'r', on = 'frame', hip, knee, ankle, y, use, t = 7, sole, soleY = 0, knees = [-5, 140], lift = 10 }) {
  const size = (u) => COMPONENTS[u].shape, Y = y * s, out = s > 0 ? '+y' : '-y', into = s > 0 ? '-y' : '+y';
  const P = size(use.pitch), R = size(use.roll), K = size(use.knee), A = size(use.ankle), F = size(use.foot);
  const id = (n) => `${n}_${side}`;
  // hip: yaw drive above, flange down; roll drive behind, flange forwards; pitch drive between, flange outwards
  const top = Math.max(R.d, P.d) / 2 + t + 3;
  m.joint(id('yaw'), on, use.yaw, [hip[0], Y, hip[1]], '-z', -top, [-50, 50]);
  const back = P.d / 2 + t;                                                     // the roll flange ends here, behind the pitch drive
  m.joint(id('roll'), id('yaw'), use.roll, [hip[0], Y, hip[1]], '+x', -back, [-45, 45]);
  const rollBack = hip[0] - back - R.out - R.l;
  m.part(id('hipz'), id('yaw'), 'al7075', slab(rollBack, Y - 0.32 * R.d, hip[1] + R.d / 2 - 0.4, hip[0] + size(use.yaw).flange / 2, Y + 0.32 * R.d, hip[1] + top));
  const half = P.l / 2, face = half + P.out;                                    // the pitch drive sits in the middle of the leg
  m.joint(id('hip'), id('roll'), use.pitch, [hip[0], Y, hip[1]], out, face, [-110, 60]);
  m.part(id('hipx'), id('roll'), 'al7075', slab(hip[0] - back, Y - half, hip[1] - 0.3 * P.d, hip[0] - back + t, Y + half, hip[1] + 0.3 * P.d));
  // thigh outside, shin inside, foot outside again: each plate lies on the flange that turns it and on the back of the next drive
  const yOut = Y + s * face, kneeFace = K.l + K.out - face;
  m.part(id('thigh'), id('hip'), 'al7075', bone(hip, knee, 0.4 * P.d, 0.4 * K.d, yOut, yOut + s * t));
  m.joint(id('knee'), id('hip'), use.knee, [knee[0], Y, knee[1]], into, kneeFace, knees);
  const yIn = Y - s * kneeFace;
  m.part(id('shin'), id('knee'), 'al7075', bone(knee, ankle, 0.36 * K.d, 0.36 * A.d, yIn, yIn - s * t));
  const ankleFace = A.l + A.out - kneeFace;
  m.joint(id('ankle'), id('knee'), use.ankle, [ankle[0], Y, ankle[1]], out, ankleFace, [-60, 60]);
  const yFoot = Y + s * ankleFace, front = ankle[0] + A.d / 2 + 1;
  m.part(id('hock'), id('ankle'), 'al7075', `union(${slab(ankle[0] - 0.25 * A.d, yFoot, ankle[1] - 0.25 * A.d, front + t, yFoot + s * t, ankle[1] + 0.25 * A.d)}, ${slab(front, Y - 0.35 * F.d, ankle[1] - 0.25 * A.d, front + t, yFoot + s * t, ankle[1] + 0.25 * A.d)})`);
  m.joint(id('foot'), id('ankle'), use.foot, [ankle[0], Y, ankle[1]], '+x', A.d / 2 + 1 + t + F.l + F.out, [-35, 35]);
  const toe = front + t + F.l + F.out, [b, f, w] = sole, sy = Y + s * soleY;
  m.part(id('plate'), id('foot'), 'al7075', `union(${slab(b, sy - w, lift, Math.max(f, toe + t), sy + w, lift + t - 1)}, ${slab(toe, Y - 0.34 * F.d, lift, toe + t, Y + 0.34 * F.d, ankle[1] + 0.3 * F.d)})`);
  m.part(id('sole'), id('foot'), 'rubber', slab(b, sy - w, 0, f, sy + w, lift, 2), { fix: { type: 'bolts', n: 6, size: 'M4', to: [id('plate')] } });
  return m;
}

/** An arm with three joints: shoulder about y and x, elbow about y. from: [x, z] of the shoulder, y0: where it bolts on. hand(m, link, [x, y, z]) makes what it ends in. */
export function arm(m, s, { side = s > 0 ? 'l' : 'r', on, from, y0, use, upper, fore, t = 6, hand, elbow = [-150, 5], swing = [-190, 60], bend = 0 }) {
  const size = (u) => COMPONENTS[u].shape, P = size(use.pitch), R = size(use.roll), E = size(use.elbow), id = (n) => `${n}_${side}`, out = s > 0 ? '+y' : '-y';
  const [x, z] = from, y1 = y0 + P.l + P.out, Y = s * (y1 + t + R.d / 2);
  m.joint(id('shoulder'), on, use.pitch, [x, s * y0, z], out, P.l + P.out, swing);
  m.joint(id('spread'), id('shoulder'), use.roll, [x, Y, z], '+x', R.l / 2 + R.out, s > 0 ? [-15, 120] : [-120, 15]);
  m.part(id('yoke'), id('shoulder'), 'al7075', slab(x - Math.max(R.l / 2, 0.45 * P.flange), s * y1, z - 0.3 * R.d, x + Math.max(R.l / 2, 0.45 * P.flange), s * (y1 + t + 0.3), z + 0.3 * R.d));
  const xf = x + R.l / 2 + R.out, ze = z - upper;
  m.joint(id('elbow'), id('spread'), use.elbow, [x, Y, ze], out, E.l / 2 + E.out, elbow);
  m.part(id('upper'), id('spread'), 'al7075', `union(${slab(xf, Y - 0.3 * R.d, ze + E.d / 2 - 0.4, xf + t, Y + 0.3 * R.d, z + 0.3 * R.d)}, ${slab(x - 0.3 * E.l, Y - 0.3 * E.l, ze + E.d / 2 - 0.4, xf + t, Y + 0.3 * E.l, ze + E.d / 2 + t)})`);
  const yf = Y + s * (E.l / 2 + E.out), end = [x + bend, Y, ze - fore];
  m.part(id('fore'), id('elbow'), 'al7075', `union(${bone([x, ze], [end[0], end[2]], 0.36 * E.d, 0.3 * E.d, yf, yf + s * t)}, ${slab(end[0] - 0.3 * E.d, Y - 0.25 * E.l, end[2] - t / 2, end[0] + 0.3 * E.d, yf + s * t, end[2] + t / 2)})`);
  hand(m, id('elbow'), [end[0], Y, end[2] - t / 2], s, id);
  return m;
}

const fist = (material, a, b, c) => (m, link, [x, y, z], s, id) => m.part(id('hand'), link, material, slab(x - a / 2, y - b / 2, z - c, x + a / 2, y + b / 2, z, 6));
const LIMITS = (mass, size) => ({ mass, money: 100000, size, volts: 105, arena: { place: 'shop', box: 7, lid: 3 } });

/** Pack, switch, supply and computer, stacked on a floor plate at z. */
function guts(m, link, { pack, z, x = 0, t }) {
  const p = COMPONENTS[pack].shape;
  m.item('pack', pack, [x, 0, z + p.h / 2 + 0.2], { link, rot: [0, 0, 90], fix: { type: 'strap', n: 4 } });
  return z + p.h + t;
}

export function plain(k = 1) {
  const big = k > 1.3, m = new Maker(big ? 'Plain, four times' : 'Plain', 'Human proportions, two legs with six joints each, two fists.', LIMITS(big ? 130 : 30, big ? [900, 900, 1600] : [600, 600, 1000]));
  const L = (x) => x * k, t = big ? 11 : 7;
  const J = big ? { leg: 'joint-200', foot: 'joint-50', arm: 'joint-50', neck: 'joint-25', pack: 'lipo-12s-5000' } : { leg: 'joint-25', foot: 'joint-9', arm: 'joint-9', neck: 'joint-9', pack: 'lipo-12s-2200' };
  const D = COMPONENTS[J.leg].shape;
  const hipZ = L(470), y = Math.max(L(88), D.d / 2 + 8), ankleZ = D.d / 2 + 12 + t + 4;
  for (const s of [1, -1]) leg(m, s, { hip: [0, hipZ], knee: [L(8), L(264)], ankle: [0, ankleZ], y, t, use: { yaw: J.leg, roll: J.leg, pitch: J.leg, knee: J.leg, ankle: J.leg, foot: J.foot }, sole: [-L(72), L(118), L(45)] });
  // pelvis: a plate on both yaw drives, and the waist drive on top of it
  const zp = hipZ + D.d / 2 + t + 3 + D.out + D.l;
  m.part('pelvis', 'frame', 'al7075', `${slab(-0.55 * D.d, -y - D.d / 2, zp, 0.55 * D.d, y + D.d / 2, zp + t + 1, 3)}`);
  m.joint('waist', 'frame', J.leg, [0, 0, zp], '+z', t + 1 + D.l + D.out, [-70, 70]);
  const z0 = zp + t + 1 + D.l + D.out, w = L(62), high = L(150);
  m.part('floor', 'waist', 'al7075', slab(-L(60), -w, z0, L(60), w, z0 + t, 2));
  for (const s of [1, -1]) m.part(s > 0 ? 'side_l' : 'side_r', 'waist', 'al7075', slab(-L(45), s * w, z0, L(45), s * (w + t), z0 + high, 2), { fix: { type: 'bolts', n: 4, size: 'M5', to: ['floor'] } });
  m.part('roof', 'waist', 'al7075', slab(-L(45), -w, z0 + high - t, L(45), w, z0 + high, 2), { fix: { type: 'bolts', n: 6, size: 'M4', to: ['side_l', 'side_r'] } });
  guts(m, 'waist', { pack: J.pack, z: z0 + t, t });
  const A = COMPONENTS[J.arm].shape, zs = z0 + high - A.d / 2 - 2;
  for (const s of [1, -1]) arm(m, s, { on: 'waist', from: [0, zs], y0: w + t, use: { pitch: J.arm, roll: J.arm, elbow: J.arm }, upper: L(140), fore: L(130), t: t - 1, hand: fist('al7075', L(46), L(46), L(52)) });
  const N = COMPONENTS[J.neck].shape, zn = z0 + high;
  m.joint('neck', 'waist', J.neck, [0, 0, zn], '+z', N.l + N.out, [-80, 80]);
  m.part('head', 'neck', 'pa12', `sphere(${L(48).toFixed(1)}).scale([1, 0.9, 1.1]).move(0, 0, ${r1(zn + N.l + N.out + L(48))}).trim([0, 0, 1], ${r1(zn + N.l + N.out)})`, { part: { infill: 0.3 } });
  back(m, 'waist', { x: -L(45), z: z0 + high / 2, w, t });
  return m.wire().d;
}

/** Computer, supply and switch on a board behind the chest. */
function back(m, link, { x, z, w, t }) {
  m.part('board', link, 'g10', slab(x - 4, -w - t, z - 55, x, w + t, z + 55, 1), { fix: { type: 'bolts', n: 4, size: 'M4' } });
  m.item('brain', 'body-computer-32', [x - 4 - 7.6, 0, z + 16], { link, rot: [0, -90, 0], fix: { type: 'bolts', n: 4, size: 'M3', to: ['board'] } });
  m.item('kill', 'link-xt90', [x - 4 - 5.4, -30, z - 40], { link, rot: [90, 0, 90], fix: { type: 'bolts', n: 2, size: 'M3', to: ['board'] } });
  m.item('reg', 'bec-5v-6a-hv', [x - 4 - 6.8, 30, z - 40], { link, rot: [90, 0, 90], fix: { type: 'bolts', n: 2, size: 'M3', to: ['board'] } });
}
