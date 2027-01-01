// A pencil for whole robots and for things made of several parts: it writes plain design JSON (SPEC.md section 3), nothing else.
//
//   const k = new Draft({ name, about, paint });
//   k.part('thigh', 'al7075', 'hull(…)', { colour: 'trim' })      a piece one could make oneself
//   k.item('thigh_l', 'thigh', [x, y, z], { rot, link, fix })
//   k.joint({ id, use, on, held, tip, out, plugs, axis, limits, feed })   a joint drive, the link it turns, its two leads
//   k.include(other, { as, at, rot, on })                          everything of another draft, moved, with names that begin with `as`
//   k.d                                                            the design
//
// Millimetres and degrees. x forwards, y left, z up.
import { COMPONENTS } from '../catalog.js';

const RAD = Math.PI / 180;
export const tidy = (x) => Math.round(x * 100) / 100 + 0;
export const trio = (v) => v.map(tidy);
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const mul = (a, f) => a.map((v) => v * f);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** v turned by deg about the y axis: positive swings what hangs down to the back. */
export const swing = ([x, y, z], deg) => {
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
  return [c * x + s * z, y, c * z - s * x];
};

// ------------------------------------------------------------------ turning: a matrix is its three rows

export const matrixOf = ([x = 0, y = 0, z = 0] = []) => {
  const [a, b, c] = [x, y, z].map((deg) => deg * RAD), [sa, sb, sc] = [a, b, c].map(Math.sin), [ca, cb, cc] = [a, b, c].map(Math.cos);
  return [[cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa], [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa], [-sb, cb * sa, cb * ca]];
};
const times = (m, n) => m.map((row) => [0, 1, 2].map((k) => row[0] * n[0][k] + row[1] * n[1][k] + row[2] * n[2][k]));
export const turned = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);

/** The three angles of a matrix: first about x, then y, then z, as `rot` wants them. */
export function anglesOf(m) {
  const sine = -m[2][0];
  if (Math.abs(sine) < 0.99999) {
    return trio([Math.atan2(m[2][1], m[2][2]), Math.asin(sine), Math.atan2(m[1][0], m[0][0])].map((a) => a / RAD));
  }
  return trio([Math.atan2(sine > 0 ? m[0][1] : -m[0][1], m[1][1]) / RAD, sine > 0 ? 90 : -90, 0]);
}
/** rot for something whose own x is to point along `x` and whose own y (a shaft) along `y`: unit vectors at a right angle. */
export const rotOf = (x, y) => {
  const z = cross(x, y);
  return anglesOf([0, 1, 2].map((i) => [x[i], y[i], z[i]]));
};

// ------------------------------------------------------------------

const MIRROR = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];
/** An item moved as part of something larger. A mirrored one is reflected last, so its place is told as it is before that. */
function moved(item, turn, at) {
  const q = item.mirror === 'y' ? times(times(MIRROR, turn), MIRROR) : turn, t = item.mirror === 'y' ? turned(MIRROR, at) : at;
  const rot = anglesOf(times(q, matrixOf(item.rot)));
  const out = { ...item, at: trio(add(turned(q, item.at ?? [0, 0, 0]), t)) };
  delete out.rot;
  return rot.some((a) => Math.abs(a) > 0.005) ? { ...out, rot } : out;
}

export class Draft {
  constructor({ name = 'Kit', about = '', paint = {}, ...rest } = {}) {
    this.d = { format: 1, name, class: 'mech-small', about, paint, materials: {}, parts: {}, links: {}, items: [], drives: {}, wires: [], pins: [], touches: [], driver: { mode: 'house' }, ...rest };
    this.channel = 0;
  }

  part(id, material, code, more = {}) { this.d.parts[id] = { material, code, ...more }; }

  item(id, use, at, { link, ...more } = {}) { this.d.items.push({ id, use, at: trio(at), ...(link && link !== 'frame' ? { link } : {}), ...more }); }

  link(id, more) { this.d.links[id] = more; }

  drive(id, more) { this.d.drives[id] = more; }

  /** via: the points it passes, so that it lies inside a limb and not across the front of it. */
  wire(id, from, to, awg, ends = ['solder', 'solder'], via) { this.d.wires.push({ id, from, to, awg, ends, strain: true, ...(via ? { via: via.map(trio) } : {}) }); }

  /** A signal lead from the next free output of the computer. */
  signal(id, to, awg = 26, via) { this.channel += 1; this.wire(id, `brain.ch${this.channel}`, to, awg, ['servo', 'servo'], via); }

  /**
   * A joint: its drive, screwed to `held` on the link `on`, and the link it turns, which gets the name of the joint.
   * tip: the middle of the face of its flange. out: where the flange points. plugs: where its leads come out. by, sby: the points its two leads pass.
   */
  joint({ id, use, on, held, tip, out, plugs, axis, limits, feed, awg = 14, n = 6, say = true, by, sby }) {
    const { l, out: stand, d } = COMPONENTS[use].shape;
    this.link(id, { on, type: 'hinge', at: trio(tip), axis: trio(axis), limits: trio(limits) });
    this.item(`m_${id}`, use, add(tip, mul(out, -(l / 2 + stand))), {
      link: on, rot: rotOf(mul(plugs, -1), out), fix: { type: 'bolts', n, size: d > 95 ? 'M5' : 'M4', grade: '12.9', to: [held] },
    });
    this.drive(`d_${id}`, { type: 'servo', from: `m_${id}`, to: id });
    if (feed) this.wire(`p_${id}`, feed, `m_${id}.power`, awg, undefined, by);
    if (say) this.signal(`s_${id}`, `m_${id}.signal`, 26, sby);
    return `m_${id}.power`;
  }

  /** Everything of another draft, turned and moved as one piece. Its frame becomes the link `on`. */
  include(kit, { as = '', at = [0, 0, 0], rot = [0, 0, 0], on = 'frame' } = {}) {
    const made = placed(kit.d ?? kit, { as, at, rot, on });
    Object.assign(this.d.parts, made.parts); Object.assign(this.d.links, made.links); Object.assign(this.d.drives, made.drives);
    this.d.items.push(...made.items); this.d.wires.push(...made.wires); this.d.pins.push(...made.pins);
    return made.names;
  }
}

const hold = (fix, call) => (fix.to ? { ...fix, to: [fix.to].flat().map(call) } : fix);

/** Where something lies that is at `spot` in the frame of an item: { at, rot }. On a mirrored item it is turned over, so that its +y looks away from the middle there too. worn: it has a drawing for that side of its own and lies as in the mirror. */
export function spotOn(item, spot, worn = false) {
  const turn = matrixOf(item.rot), at = add(item.at ?? [0, 0, 0], turned(turn, spot));
  if (item.mirror !== 'y') return { at: trio(at), rot: anglesOf(turn) };
  const other = times(times(MIRROR, turn), MIRROR);
  return { at: trio(turned(MIRROR, at)), rot: anglesOf(worn ? other : times(other, matrixOf([180, 0, 0]))) };
}

/**
 * A kit put into its place: new names, new places, nothing else changed. Pieces to be made keep one drawing for all copies when `parts` says
 * what they are called already.
 */
export function placed(kit, { as = '', at = [0, 0, 0], rot = [0, 0, 0], on = 'frame' }) {
  const turn = matrixOf(rot), names = {}, call = (id) => (names[id] ??= `${as}${id}`);
  const link = (id) => (!id || id === 'frame' ? on : call(id)), end = (e) => { const [id, ...port] = String(e).split('.'); return [call(id), ...port].join('.'); };
  const out = { parts: {}, links: {}, items: [], drives: {}, wires: [], pins: [], names };
  for (const [id, part] of Object.entries(kit.parts ?? {})) out.parts[call(id)] = part;
  for (const [id, l] of Object.entries(kit.links ?? {})) {
    out.links[call(id)] = { ...l, on: link(l.on), at: trio(add(turned(turn, l.at), at)), axis: trio(turned(turn, l.axis)) };
  }
  for (const item of kit.items ?? []) {
    const one = { ...moved(item, turn, at), id: call(item.id), use: kit.parts?.[item.use] ? call(item.use) : item.use };
    const home = link(item.link);
    if (home === 'frame') delete one.link; else one.link = home;
    if (item.fix) one.fix = Array.isArray(item.fix) ? item.fix.map((f) => hold(f, call)) : hold(item.fix, call);
    out.items.push(one);
  }
  for (const [id, d] of Object.entries(kit.drives ?? {})) {
    const own = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, ['from', 'driver', 'driven', 'loop', 'hub', 'base', 'tip'].includes(k) && typeof v === 'string' ? call(v) : k === 'to' ? link(v) : v]));
    out.drives[call(id)] = own;
  }
  for (const w of kit.wires ?? []) out.wires.push({ ...w, id: call(w.id), from: end(w.from), to: end(w.to), ...(w.via ? { via: w.via.map((p) => trio(add(turned(turn, p), at))) } : {}) });
  for (const p of kit.pins ?? []) out.pins.push({ ...p });
  return out;
}
