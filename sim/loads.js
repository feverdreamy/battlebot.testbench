// The forces inside a machine while it is being hit.
//
// Every item has to be sped up by its share of the blow, and that share can only reach it through what holds it
// and through what it runs into. Joints are springs that hold both ways. Faces only push. What holds by friction
// (a press fit, set screws, a strap) carries as much as its friction does; with the rest it slides, until
// something stands in the way. So a bearing between a shoulder and a collar stays where it is, however loose its
// seat, and the same bearing with nothing beside it walks out.
//
// Lengths are in mm here and forces in N, in the frame of the body.

import {
  add, sub, mul, addScaled, dot, cross, length, distance, clamp, normalize, reject, matVec, quatFromAxis, quatToMat,
} from './world.js';
import { islandsOf } from './machine.js';

// How far a joint has given by the time it carries all it can, mm. What is stiff and strong takes the most of a
// load. Bolts sit in holes a few tenths wider than they are, straps and rubber stretch.
const GIVE = { bolts: 0.5, weld: 0.3, glue: 0.3, print: 0.3, press: 0.2, clamp: 0.2, strap: 3, rubber: 5 };
const FACE_GIVE = 0.1;            // the same for two faces pressed together
const STIFFEST = 1e6;             // N/mm. Beyond this only the arithmetic would notice
const AXLE = 2e5;                 // N/mm, bearings on their axle: loadAxle() in damage.js judges those

const FRICTION = new Set(['press', 'clamp', 'strap']);
const OUT_OF_SEAT = 0.6;          // share of its width a bearing may walk before it falls out of its bore
const OUT_OF_STRAP = 8;           // mm

const NONE = 0, ALONG = 1, ANY = 2;                // which way a joint is sliding

/**
 * The network of one body. f, at: the blow in the frame of the item it lands on. turned: how far the rotor of that
 * item had turned at that moment (rad); the rest of the machine does not turn with it.
 */
export class Net {
  constructor(machine, body, item, f, at, ms, turned = null) {
    Object.assign(this, { machine, body, item, ms });
    const plan = planOf(machine, body, item);
    this.nodes = plan.nodes;
    this.struck = plan.index.get(item) ?? -1;
    this.turns = turnsOf(machine, body, item, turned);
    const mine = this.turns.get(machine.spinOf(item, body));
    const fb = mine ? matVec(mine.R, f) : f;
    const atb = mine ? placed(mine, at) : at;
    this.pushOn(fb, atb);
    this.joints = plan.joints.map((e) => this.jointEdge(e, at, f));
    this.faces = plan.faces.map((e) => this.faceEdge(e));
    this.axles = plan.axles;
    this.solve();
  }

  // The blow, and against it the inertia of everything that has to follow.
  pushOn(f, at) {
    const { nodes, body } = this;
    const n = nodes.length;
    const mass = nodes.reduce((s, i) => s + i.mass, 0);
    const a = mul(f, 1 / mass);
    const swing = matVec(body.invInertia, cross(sub(at, body.comLocal), f));
    this.load = new Float64Array(3 * n);
    this.accel = nodes.map((node, i) => {
      const turn = this.turns.get(this.machine.spinOf(node, body));
      const com = turn ? placed(turn, node.com) : node.com;
      const here = add(a, cross(swing, sub(com, body.comLocal)));
      for (let k = 0; k < 3; k++) this.load[3 * i + k] = -node.mass * here[k];
      return here;
    });
    if (this.struck >= 0) for (let k = 0; k < 3; k++) this.load[3 * this.struck + k] += f[k];
    balance(this.load, n);
  }

  wayOf(n, node) {
    const turn = this.turns.get(this.machine.spinOf(node, this.body));
    return turn ? matVec(turn.R, n) : n;
  }

  jointEdge({ i, j, joint }, at, f) {
    const { a, b, type, tired, soft } = joint;
    // From a to b: what presses them together doesn't pull at the bolts. A bolt goes in from either side, so its direction
    // says nothing; a hub in its wheel has its middle where the wheel has its own, and there the joint knows best.
    const outward = dot(joint.dir, sub(b.com, a.com)) < -0.003 ? mul(joint.dir, -1) : joint.dir;
    const lean = a === this.item || b === this.item ? leverage(joint, this.item, at, f) : 1;
    // Rubber and straps spread a blow over a longer time, and what has been overloaded before holds less.
    const mild = this.ms / (this.ms + soft) * lean / (1 - 0.5 * tired);
    const most = { pull: joint.tensileN / mild, shear: joint.shearN / mild };
    const give = GIVE[type] ?? 0.5;
    return {
      i, j, joint, n: this.wayOf(outward, a), most, seat: !!joint.def?.seat, sliding: NONE, force: [0, 0, 0], first: 0, travel: 0,
      slides: FRICTION.has(type) && !joint.implied,
      ka: Math.min(joint.tensileN / give, STIFFEST), ks: Math.min(joint.shearN / give, STIFFEST),
    };
  }

  faceEdge({ i, j, stop }) {
    return { i, j, stop, n: this.wayOf(stop.n, stop.a), gap: stop.gap, holds: stop.holds, k: Math.min(stop.holds / FACE_GIVE, STIFFEST), on: false, crushed: false };
  }

  // Finds out which faces have met and which seats are sliding by trying: solve, look, solve again.
  solve() {
    const n = this.nodes.length;
    this.u = new Float64Array(3 * n);
    if (n < 2) return;
    let faces = 0;
    for (let round = 0; round < 14; round++) {
      this.relax();
      const met = this.lookAtFaces(round < 9);
      if (met && ++faces % 4) continue;
      if (!this.lookAtSeats() && !met) break;
    }
    for (const e of this.joints) this.passes(e);
  }

  lookAtFaces(mayOpen) {
    let changed = false;
    for (const e of this.faces) {
      const over = this.apart(e) - e.gap;
      if (e.crushed) { if (over < -1e-6 && mayOpen) { e.on = e.crushed = false; changed = true; } }      // it gives way, it does not push on
      else if (!e.on && over > 1e-6) { e.on = true; changed = true; }
      else if (e.on && over < -1e-6 && mayOpen) { e.on = false; changed = true; }
    }
    // Two stops that face each other are both taken for met at times, and then seem to carry far more than there is. So which
    // face gives way is looked at once it is settled which have met (found by Stock: a gas bottle flew out of its cradle).
    if (changed && mayOpen) return true;
    for (const e of this.faces) if (e.on && !e.crushed && e.k * (this.apart(e) - e.gap) > 1.02 * e.holds) e.crushed = changed = true;
    return changed;
  }

  lookAtSeats() {
    let worst = 1;
    const over = [];
    for (const e of this.joints) {
      if (!e.slides || e.sliding) continue;
      this.passes(e);
      const share = e.seat ? Math.abs(e.along) / e.most.pull : this.shareOf(e);
      if (share > 1.001) { over.push([e, share]); worst = Math.max(worst, share); }
    }
    let changed = false;
    for (const [e, share] of over) {
      // The worst go first: once they slide, the others may find that something else has taken the load.
      if (share < 0.6 * worst) continue;
      e.sliding = e.seat ? ALONG : ANY;
      e.first = share;
      e.hold = e.seat ? mul(e.n, Math.sign(e.along) * e.most.pull) : mul(e.force, 1 / share);
      changed = true;
    }
    if (changed) this.setLoose();
    return changed;
  }

  /**
   * What slides is held back by its friction and otherwise only by its inertia. In the time of the blow a force F
   * moves a mass m by F t² / 2m, which is a spring of 2m / t².
   */
  setLoose() {
    const group = new Int32Array(this.nodes.length).map((_, i) => i);
    const top = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
    for (const e of [...this.joints, ...this.axles]) if (!e.sliding) group[top(e.i)] = top(e.j);
    this.group = Array.from(group, (_, i) => top(i));
    const mass = new Map();
    this.nodes.forEach((node, i) => mass.set(top(i), (mass.get(top(i)) ?? 0) + node.mass));
    const between = new Map();
    const loose = this.joints.filter((e) => e.sliding);
    for (const e of loose) {
      const [p, q] = [top(e.i), top(e.j)];
      e.pair = p < q ? `${p} ${q}` : `${q} ${p}`;
      e.apart = p !== q;
      between.set(e.pair, (between.get(e.pair) ?? 0) + 1);
      e.m = e.apart ? mass.get(p) * mass.get(q) / (mass.get(p) + mass.get(q)) : 0;
    }
    for (const e of loose) e.kl = e.apart ? Math.max(1, 2000 * e.m / (this.ms + e.joint.soft) ** 2 / between.get(e.pair)) : 10;
  }

  /** How far the first end of an edge has moved towards the second, along its normal. */
  apart({ i, j, n }) {
    const { u } = this;
    return (u[3 * i] - u[3 * j]) * n[0] + (u[3 * i + 1] - u[3 * j + 1]) * n[1] + (u[3 * i + 2] - u[3 * j + 2]) * n[2];
  }

  /** The force the first item of a joint gives the second. */
  passes(e) {
    const { u } = this;
    const d = [0, 1, 2].map((k) => u[3 * e.i + k] - u[3 * e.j + k]);
    const dn = dot(d, e.n);
    if (e.sliding === ANY) e.force = addScaled(e.hold, d, e.kl);
    else {
      const along = e.sliding ? dot(e.hold, e.n) + e.kl * dn : e.ka * dn;
      e.force = addScaled(mul(addScaled(d, e.n, -dn), e.ks), e.n, along);
    }
    e.along = dot(e.force, e.n);
    e.shear = length(addScaled(e.force, e.n, -e.along));
    e.moved = e.sliding === ALONG ? dn : length(d);
  }

  // A pushes b away from it: faces carry that, not bolts. A seat on a shaft slides either way.
  pullOf(e) { return e.seat ? Math.abs(e.along) : Math.max(0, -e.along); }

  shareOf(e) { return Math.hypot(this.pullOf(e) / e.most.pull, e.shear / e.most.shear); }

  /** Newtons: what a joint got, and what it holds in that direction, both without leverage and rubber counted in. */
  loadOn(e) {
    const { pull, shear } = this.meets(e);
    const share = e.sliding ? e.first : this.shareOf(e);
    const worn = 1 - 0.5 * e.joint.tired;
    const holds = Math.hypot(pull, shear) * worn / Math.max(Math.hypot(pull / e.joint.tensileN, shear / e.joint.shearN), 1e-9);
    const along = e.sliding === ALONG || pull / e.most.pull > shear / e.most.shear;
    return { load: share * holds, holds, weakest: (along ? e.joint.def?.weakestTension : e.joint.def?.weakestShear) ?? e.joint.weakest };
  }

  meets(e) { return e.sliding === ALONG ? { pull: 1, shear: 0 } : { pull: this.pullOf(e), shear: e.shear }; }

  /**
   * Is it out? Adds up how far a seat has walked, and tells what it got and what it holds.
   * Where something stands in its way it can't get further than that, however often it is hit.
   */
  walk(e) {
    const { joint } = e;
    const stopped = e.apart && this.faces.some((x) => x.on && this.group[x.i] !== this.group[x.j] && Math.abs(dot(x.n, e.n)) > 0.7);
    const coast = stopped ? 1 : 1 + clamp(Math.abs(e.moved) * e.kl / Math.min(e.most.pull, e.most.shear), 0, 5);
    const by = e.moved * coast;
    joint.slid = stopped ? Math.max(Math.abs(joint.slid ?? 0), Math.min(Math.abs(by), 2.5)) * Math.sign(by || 1) : (joint.slid ?? 0) + by;
    const room = joint.type === 'press' ? OUT_OF_SEAT * joint.def.seat : e.seat ? Math.max(OUT_OF_STRAP, OUT_OF_SEAT * joint.def.seat) : OUT_OF_STRAP;
    return !stopped && Math.abs(joint.slid) > room;
  }

  // u for which everything is in balance. Conjugate gradient, starting from the last answer.
  relax() {
    const n = this.nodes.length;
    const edges = [];
    const b = Float64Array.from(this.load);
    const put = (i, j, v) => { for (let k = 0; k < 3; k++) { b[3 * i + k] -= v[k]; b[3 * j + k] += v[k]; } };
    for (const e of this.joints) {
      if (e.sliding === ANY) { edges.push(e.i, e.j, e.kl, 0, 0, 0, 0); put(e.i, e.j, e.hold); continue; }
      const along = e.sliding ? e.kl : e.ka;
      edges.push(e.i, e.j, e.ks, along - e.ks, ...e.n);
      if (e.sliding) put(e.i, e.j, e.hold);
    }
    for (const e of this.axles) edges.push(e.i, e.j, AXLE, 0, 0, 0, 0);
    for (const e of this.faces) {
      if (e.crushed) put(e.i, e.j, mul(e.n, e.holds));
      else if (e.on) { edges.push(e.i, e.j, 0, e.k, ...e.n); put(e.i, e.j, mul(e.n, -e.k * e.gap)); }
    }
    settle(n, Float64Array.from(edges), b, this.u);
  }
}

// ---------------------------------------------------------------------------------------------

// Which items hang together on a body, by what. It only changes when something breaks, and a drum lands a hundred
// blows a second, so it is kept until machine.build says that something has.
function planOf(machine, body, item) {
  const known = body.plan;
  if (known?.build === machine.build && known.index.has(item)) return known;
  const [nodes] = islandsOf([item, ...body.items], (i) => [...i.joints, ...machine.mountsOf(i, body)]);
  const index = new Map(nodes.map((node, i) => [node, i]));
  const ends = (x) => ({ i: index.get(x.a) ?? -1, j: index.get(x.b) ?? -1 });
  const both = (e) => e.i >= 0 && e.j >= 0;
  const joints = [...new Set(nodes.flatMap((node) => [...node.joints]))].filter((x) => !x.broken).map((joint) => ({ ...ends(joint), joint })).filter(both);
  const faces = [...new Set(nodes.flatMap((node) => [...node.stops]))].map((stop) => ({ ...ends(stop), stop })).filter(both);
  const axles = body.spins.flatMap((spin) => (spin.link.mounts ?? []).map(([a, b]) => ends({ a, b }))).filter(both);
  body.plan = { build: machine.build, nodes, index, joints, faces, axles };
  return body.plan;
}

function turnsOf(machine, body, item, turned) {
  const mine = machine.spinOf(item, body);
  const out = new Map();
  for (const spin of body.spins) {
    const angle = spin === mine && turned !== null ? turned : spin.angle;
    out.set(spin, { at: spin.at, R: quatToMat(quatFromAxis(spin.axis, angle)) });
  }
  return out;
}

const placed = ({ at, R }, p) => add(at, matVec(R, sub(p, at)));

// The forces add up to nothing except for rounding (a body speeds up as a whole), and the solver
// needs that to be exact.
function balance(load, n) {
  for (let k = 0; k < 3; k++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += load[3 * i + k];
    for (let i = 0; i < n; i++) load[3 * i + k] -= sum / n;
  }
}

// edges: i, j, k in every direction, k on top of that along n, n. Seven numbers each.
function settle(n, edges, b, u) {
  const diag = new Float64Array(3 * n).fill(1e-6);
  for (let e = 0; e < edges.length; e += 7) {
    for (let c = 0; c < 3; c++) {
      const k = edges[e + 2] + edges[e + 3] * edges[e + 4 + c] ** 2;
      diag[3 * edges[e] + c] += k;
      diag[3 * edges[e + 1] + c] += k;
    }
  }
  const r = new Float64Array(3 * n), z = new Float64Array(3 * n), ap = new Float64Array(3 * n);
  through(edges, u, ap);
  for (let i = 0; i < 3 * n; i++) r[i] = b[i] - ap[i];
  for (let i = 0; i < 3 * n; i++) z[i] = r[i] / diag[i];
  const p = Float64Array.from(z);
  let rz = inner(r, z);
  let scale = 0;
  for (let i = 0; i < 3 * n; i++) scale += b[i] * b[i] / diag[i];
  const goal = 1e-8 * scale;
  for (let k = 0; k < 6 * n + 40 && rz > goal && rz > 1e-12; k++) {
    through(edges, p, ap);
    const pap = inner(p, ap);
    if (!(pap > 0)) break;
    const step = rz / pap;
    for (let i = 0; i < 3 * n; i++) { u[i] += step * p[i]; r[i] -= step * ap[i]; z[i] = r[i] / diag[i]; }
    const next = inner(r, z);
    for (let i = 0; i < 3 * n; i++) p[i] = z[i] + (next / rz) * p[i];
    rz = next;
  }
}

/** The forces that go with a set of displacements. */
function through(edges, p, out) {
  out.fill(0);
  for (let e = 0; e < edges.length; e += 7) {
    const i = 3 * edges[e], j = 3 * edges[e + 1], k = edges[e + 2], nx = edges[e + 4], ny = edges[e + 5], nz = edges[e + 6];
    const x = p[i] - p[j], y = p[i + 1] - p[j + 1], z = p[i + 2] - p[j + 2];
    const along = edges[e + 3] * (x * nx + y * ny + z * nz);
    const fx = k * x + along * nx, fy = k * y + along * ny, fz = k * z + along * nz;
    out[i] += fx; out[i + 1] += fy; out[i + 2] += fz;
    out[j] -= fx; out[j + 1] -= fy; out[j + 2] -= fz;
  }
}

function inner(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

// A plate held at one end and struck at the other pries its bolts loose: how much more they feel,
// from how far the blow lands outside the bolts compared with how far the bolts are apart.
function leverage(joint, item, at, f) {
  let mid = [0, 0, 0], n = 0;
  const spots = [];
  for (const j of item.joints) {
    if (j.broken) continue;
    const bolts = j.def?.bolts?.length ? j.def.bolts.map((b) => mul(b.at, 0.001)) : [j.at];
    for (const p of bolts) { spots.push(p); mid = add(mid, p); n++; }
  }
  if (!n) return 1;
  mid = mul(mid, 1 / n);
  // Welds and glue hold over an area; anything else at least over the width of a washer or two.
  const area = Math.max(...[...item.joints].filter((j) => !j.broken).map((j) => j.def?.area ?? 0));
  const wide = Math.max(0.015, Math.sqrt(area) / 2000);
  const apart = Math.hypot(wide, Math.sqrt(spots.reduce((s, p) => s + distance(p, mid) ** 2, 0) / n));
  const arm = length(reject(sub(at, mid), normalize(f)));
  return 1 + clamp(0.35 * (arm / apart - 1), 0, 1.5);
}
