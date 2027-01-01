// A pencil for bodies: parts drawn where they sit, joint drives by the face of their flange, wires from joint to joint.
// It writes plain design JSON and knows no rule of its own. Millimetres, degrees; x forwards, y left, z up, everything at rest.
import { COMPONENTS } from '../../../core/catalog.js';
import { anglesOf, cross, rotOf } from '../../../core/kits/draft.js';

const WAY = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
export const way = (w) => (Array.isArray(w) ? w : WAY[w]);
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const r1 = (x) => Math.round(x * 10) / 10 + 0;
const r2 = (x) => Math.round(x * 100) / 100 + 0;
const trio = (v) => v.map(r2);
const plus = (a, b, f = 1) => a.map((x, i) => x + b[i] * f);
/** Size of a joint drive: length of its body, stand of its flange, and its three diameters */
export const J = (use) => { const { d, l, out, flange } = COMPONENTS[use].shape; return { d, l, out, flange, r: COMPONENTS[use].box[1][0], reach: l + out }; };

// ---------------------------------------------------------------- drawing words, all in the frame of the robot

export const slab = (x0, y0, z0, x1, y1, z1, r = 2) => {
  const s = [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)], c = Math.min(r, ...s.map((a) => a / 4));
  return `box(${s.map(r1).join(', ')}${c >= 0.5 ? `, {chamfer: ${r1(c)}}` : ''}).move(${r1((x0 + x1) / 2)}, ${r1((y0 + y1) / 2)}, ${r1((z0 + z1) / 2)})`;
};
/** A round plate: axis 'x' | 'y' | 'z', from a to b along it */
export const disc = (axis, [x, y, z], r, a, b) => {
  const at = { x: [(a + b) / 2, y, z], y: [x, (a + b) / 2, z], z: [x, y, (a + b) / 2] }[axis];
  return `cyl(${r1(r)}, ${r1(Math.abs(b - a))}${axis === 'z' ? '' : `, {axis: '${axis}'}`}).move(${at.map(r1).join(', ')})`;
};
export const union = (...codes) => (codes.length > 1 ? `union(${codes.join(', ')})` : codes[0]);
export const hull = (...codes) => `hull(${codes.join(', ')})`;
export const less = (code, ...cuts) => `${code}.sub(${cuts.join(', ')})`;
/** A flat bone across y: [x, z] and radius at both ends, y0 to y1 thick. holes: how many */
export const bone = ([x0, z0], [x1, z1], ra, rb, y0, y1, holes = 2) => {
  const at = (f) => [x0 + f * (x1 - x0), 0, z0 + f * (z1 - z0)], small = Math.min(ra, rb), body = hull(disc('y', at(0), ra, y0, y1), disc('y', at(1), rb, y0, y1));
  const far = Math.abs(y1 - y0) / 2 + 2, mid = (y0 + y1) / 2, cuts = Array.from({ length: holes }, (_, i) => disc('y', at((i + 1) / (holes + 1)), 0.5 * small, mid - far, mid + far));
  return holes ? less(body, ...cuts) : body;
};
/** The same across x: ends as [y, z] */
export const boneX = ([y0, z0], [y1, z1], ra, rb, x0, x1) => hull(disc('x', [0, y0, z0], ra, x0, x1), disc('x', [0, y1, z1], rb, x0, x1));
/** A round bar or tube from p to q */
export const rod = (p, q, r, wall = 0) => {
  const v = q.map((x, i) => x - p[i]), l = Math.hypot(...v), mid = p.map((x, i) => (x + q[i]) / 2), c = (rr, ll) => `cyl(${r1(rr)}, ${r1(ll)}, {axis: [${v.map((x) => r2(x / l)).join(', ')}]})`;
  return `${wall ? less(c(r, l), c(r - wall, l + 2)) : c(r, l)}.move(${mid.map(r1).join(', ')})`;
};

// ---------------------------------------------------------------- the design

const PAINTS = [['#b8452f', '#30434f', '#e8dfcf'], ['#2f6f73', '#d9a441', '#efe9dc'], ['#3d5a80', '#ee6c4d', '#e0fbfc'], ['#6a7b3a', '#2c2f26', '#e6dfc3'], ['#8a4f7d', '#33312e', '#eadfe6'], ['#d08c2b', '#28363d', '#f3ead8'], ['#4c4a48', '#c8553d', '#d8d2c8'], ['#5b8e7d', '#8c2f39', '#f4f1de']];
const BIG = 95;

export class Body {
  constructor(name, about, { limits, paint = 0, front = 0 } = {}) {
    const [base, accent, trim] = PAINTS[paint % PAINTS.length];
    this.d = {
      format: 1, name, class: 'heavy', about, limits: { mass: 110, money: 60000, size: [1800, 1800, 1300], volts: 105, ...limits },
      paint: { base, accent, trim }, materials: {}, parts: {}, links: {}, items: [], drives: {}, wires: [], pins: [], touches: [], driver: { mode: 'house', front }, mech: {},
    };
    this.channel = 0;
    this.spot = null;
  }

  /** Everything fn draws is drawn in a frame of its own, `at` in the robot and turned by yaw; its names end in _tag. Legs round a body. */
  within(at, yaw, tag, fn) { this.spot = { at, yaw, tag }; fn(this); this.spot = null; return this; }
  name(id) { return this.spot ? `${id}_${this.spot.tag}` : id; }
  known(id) { const own = this.name(id); return this.d.links[own] || this.d.items.some((i) => i.id === own) ? own : id; }
  turn([x, y, z]) { if (!this.spot) return [x, y, z]; const a = (this.spot.yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [c * x - s * y, s * x + c * y, z].map((v) => Math.round(v * 1e6) / 1e6 + 0); }
  set(p) { return this.spot ? plus(this.turn(p), this.spot.at) : p; }
  hold(fix) { return fix?.to ? { ...fix, to: [fix.to].flat().map((x) => this.known(x)) } : fix; }

  /** A part drawn where it sits. o: { fix, colour, … of the part } */
  part(id, link, material, code, { fix, to, n = 6, size = 'M5', type = 'bolts', colour, ...rest } = {}) {
    this.d.parts[id] = { material, code: `return ${code}`, ...rest };
    const hold = fix ?? (to ? { type, ...(type === 'bolts' ? { n, size, grade: '12.9' } : null), to: [to].flat() } : undefined);
    const on = this.known(link);
    this.d.items.push({ id: this.name(id), use: id, ...(on === 'frame' ? null : { link: on }), at: this.spot ? trio(this.spot.at) : [0, 0, 0], ...(this.spot?.yaw ? { rot: [0, 0, this.spot.yaw] } : null), ...(hold ? { fix: this.hold(hold) } : null), ...(colour ? { colour } : null) });
    return this.name(id);
  }

  item(id, use, at, { link = 'frame', fix, ...o } = {}) {
    const on = this.known(link);
    this.d.items.push({ id: this.name(id), use, ...(on === 'frame' ? null : { link: on }), at: trio(this.set(at)), ...o, ...(fix ? { fix: this.hold(fix) } : null) });
    return this.name(id);
  }

  /** x: where its own x looks, y: where its own y (its shaft) looks */
  put(id, use, at, x, y, o = {}) { return this.item(id, use, at, { rot: rotOf(this.turn(way(x)), this.turn(way(y))), ...o }); }
  /** z: where its own z looks (boards: up from the plate), x: where its own x looks */
  lay(id, use, at, z, x, o = {}) { const Z = way(z), X = way(x); return this.put(id, use, at, X, cross(Z, X), o); }

  link(id, on, p, axis, limits, more = {}) { const under = this.known(on); this.d.links[this.name(id)] = { on: under, type: 'hinge', at: trio(this.set(p)), axis: trio(this.turn(AXES[axis])), limits, ...more }; }

  /**
   * A hinge with its joint drive. on: the link that holds the drive, held: the part it is screwed to. p: a point on the axis,
   * out: where the flange looks, face: how far along `out` from p the face of the flange is. plug: where its leads leave.
   * Plus is a turn about the axis `about` (x, y or z, always the positive one).
   */
  joint(id, on, use, p, out, face, limits, { held, plug = '-x', n = 8 } = {}) {
    const o = way(out), { l, out: stand } = J(use), k = o.findIndex((x) => x), axis = 'xyz'[k];
    this.link(id, on, p, axis, limits);
    this.put(`m_${id}`, use, plus(p, o, face - stand - l / 2), way(plug).map((x) => -x + 0), o, {
      link: on, fix: { type: 'bolts', n, size: COMPONENTS[use].shape.d > BIG ? 'M5' : 'M4', grade: '12.9', ...(held ? { to: [held].flat() } : null) },
    });
    this.d.drives[`d_${this.name(id)}`] = { type: 'servo', from: this.name(`m_${id}`), to: this.name(id) };
    return this.name(`m_${id}`);
  }

  /** A square servo with its own lead (servo-450): its body lies towards `body`, its flange looks along out */
  block(id, on, p, out, face, limits, { held, body = '-x', use = 'servo-450', n = 4 } = {}) {
    const o = way(out), { h, out: stand } = COMPONENTS[use].shape, axis = 'xyz'[o.findIndex((x) => x)];
    this.link(id, on, p, axis, limits);
    this.put(`m_${id}`, use, plus(p, o, face - stand - h / 2), way(body).map((x) => -x + 0), o, { link: on, fix: { type: 'bolts', n, size: 'M5', grade: '12.9', to: [held].flat() } });
    this.d.drives[`d_${this.name(id)}`] = { type: 'servo', from: this.name(`m_${id}`), to: this.name(id) };
    return this.name(`m_${id}`);
  }

  /** A wheel out of the store on the shaft of a gearmotor that is screwed to `held` with its face. at: middle of the wheel, out: '+y' | '-y' | … */
  wheel(id, use, motor, at, out, { held, on = 'frame', hub = 'hub-10', plug = '-x', beyond = 2, n = 4 } = {}) {
    const o = way(out), c = COMPONENTS[motor], tip = c.axis.to;
    this.put(`m_${id}`, motor, plus(at, o, -tip - beyond), way(plug).map((x) => -x + 0), o, { link: on, fix: { type: 'bolts', n, size: `M${c.shape.thread}`, grade: '12.9', to: [held].flat() } });
    this.put(id, use, at, way(plug).map((x) => -x + 0), o, { link: on, drive: { type: 'direct', from: this.name(`m_${id}`), ...(hub ? { hub } : null) } });
    return this.name(`m_${id}`);
  }

  // ---- electricity

  lead(id, from, to, awg = 14, ends = ['solder', 'solder'], more = {}) { this.d.wires.push({ id, from, to, awg, ends, strain: true, ...more }); return this; }
  signal(to, more) { this.channel += 1; return this.lead(`s_${to.replace('m_', '').replace('.', '_')}`, `brain.ch${this.channel}`, to.includes('.') ? to : `${to}.signal`, 26, ['servo', 'servo'], more); }
  /** Power from joint to joint, starting at an output of the board, and a signal lead to each. joints: ids of links */
  feed(from, joints, awg = 14, more = {}) {
    let last = from;
    for (const id of joints) {
      this.lead(`p_${id}`, last, `m_${id}.power`, awg, ['solder', 'solder'], more[id]);
      this.signal(`m_${id}`, more[id] && { slack: more[id].slack });
      last = `m_${id}.power`;
    }
    return this;
  }

  /** A controller for one gearmotor: supply, three (or two) phases, its signal */
  drive(esc, motor, from, awg = 14, port = 'motor', signal = 'signal') {
    if (port === 'motor') this.lead(`p_${esc}`, from, `${esc}.in`, awg);
    this.lead(`ph_${motor.replace('m_', '')}`, `${esc}.${port}`, `${motor}.leads`, awg);
    return this.signal(`${esc}.${signal}`);
  }

  /**
   * Switch, distribution board, 5 V supply and computer on one flat plate. at: the middle of the computer on the plate, z: away from the plate, x: where the
   * computer's long side looks; places as [along x, across] from there.
   */
  guts(held, at, z, x, { link = 'frame', kill = [20, -90], board = [-37, -75], reg = [20, -63], brain = [0, 0], pack = 'pack', xt = 'xt90', awg = 10, sw = 'link-xt90' } = {}) {
    const Z = way(z), X = way(x), Y = cross(Z, X), on = ([u, v], h) => plus(plus(plus(at, X, u), Y, v), Z, h), fix = (n) => ({ type: 'bolts', n, size: 'M3', to: [held].flat() });
    this.lay('brain', 'body-computer-32', on(brain, 7.6), Z, X, { link, fix: fix(4) });
    this.lay('board', 'pdb-6', on(board, 1.9), Z, X, { link, fix: fix(4) });
    this.lay('reg', 'bec-5v-6a-hv', on(reg, 5.6), Z, X, { link, fix: { type: 'strap', n: 2 } });
    this.lay('kill', sw, on(kill, sw === 'link-xt60' ? 4.4 : 5.4), Z, X, { link, fix: { type: 'strap', n: 2 } });
    this.lead('main', `${pack}.out`, 'kill.in', awg, [xt, 'solder']);
    this.lead('bus', 'kill.out', 'board.in', awg);
    this.lead('five', 'board.in', 'reg.in', 20);
    return this.lead('five_brain', 'reg.out', 'brain.power', 22, ['solder', 'servo']);
  }

  /** A rubber sole under a plate and the plate: a foot. x0 … x1, y0 … y1, lift: how thick the rubber is */
  sole(id, link, [x0, x1], [y0, y1], { lift = 10, t = 6, more = [], material = 'al7075', z = 0 } = {}) {
    this.part(`${id}_plate`, link, material, union(slab(x0, y0, z + lift, x1, y1, z + lift + t), ...more));
    return this.part(id, link, 'rubber', slab(x0, y0, z, x1, y1, z + lift), { to: `${id}_plate`, size: 'M4', n: 6 });
  }

  done(mech) { Object.assign(this.d.mech, mech); return JSON.parse(JSON.stringify(this.d)); }
}
export { anglesOf, cross, rotOf };
