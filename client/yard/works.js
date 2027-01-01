// What stands in a bay and works by itself: the gantry the hands hang from, the burner that cuts plate, the saw that cuts tube, the rollers
// that bring both to the machine, the stands under the machine, and the forklift that goes to the store.
// Everything here is measured from the machine: `o` outwards, y back. on(o) turns outwards into x of this bay, so both bays are mirrored.
import { Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { boxIn } from './grip.js';
import { clamp, mix, painted, plain, Shape, smooth } from './kit.js';
import { BOX, FLOOR, GANTRY, LANE, LINES, SPOTS } from './plan.js';
import { bent, fits, pressFrame, thickness } from './press.js';

const { burner: B, saw: S, racks: R, press: P } = LINES;

// --- what never moves -------------------------------------------------------------------------------------------------

export function furniture(out) {
  const s = new Shape(), on = (o) => o * out;
  const block = (m, [o, y, z], [w, d, h], more) => s.block(m, [on(o), y, z], [w, d, h], more);
  const rod = (m, [o, y, z], [p, q, r], thick, more) => s.rod(m, [on(o), y, z], [on(p), q, r], thick, more);
  const pipe = (m, points, r) => s.pipe(m, points.map(([o, y, z]) => [on(o), y, z]), r, { seg: 12 });
  pressFrame(block, rod, pipe);
  gantry(block, rod); rollers(block, rod); burnerTable(block, rod); sawFrame(block, rod); racks(block); timbers(block); tools(block, rod);
  return s;
}

function gantry(block, rod) {
  const { z, inner, outer, span } = GANTRY, mid = (inner + outer) / 2, long = outer - inner;
  for (const o of [inner, mid + 0.6, outer]) for (const y of [-span / 2, span / 2]) {
    block('frame', [o, y, z / 2 - 0.3], [0.36, 0.36, z - 0.9], { bevel: 0.03 });
    block('mill', [o, y, 0.03], [0.62, 0.62, 0.06], { bevel: 0.01 });
    block('yellow', [o, y, 0.62], [0.38, 0.38, 1.0], { bevel: 0.03 });
  }
  for (const y of [-span / 2, span / 2]) {
    block('frame', [mid, y, z - 0.75], [long + 0.5, 0.30, 0.70], { bevel: 0.025 });
    block('steel', [mid, y, z - 0.36], [long + 0.3, 0.09, 0.09], { bevel: 0.01 });
    for (const o of [inner - 0.1, outer + 0.1]) block('red', [o, y, z - 0.24], [0.16, 0.30, 0.26], { bevel: 0.03 });
  }
  for (const o of [inner, outer]) {
    block('frame', [o, 0, z - 0.75], [0.28, span, 0.46], { bevel: 0.025 });
    for (const q of [-1, 1]) rod('frame', [o, (q * span) / 2, z - 2.8], [o, q * (span / 2 - 1.8), z - 0.9], 0.07, { seg: 8 });
  }
}

function rollers(block, rod) {
  for (const line of [B, S, P]) {
    const [a, b] = line.rollers, z = line.high, half = line.wide / 2, n = Math.round((b - a) / 0.32);
    for (const q of [-1, 1]) block('duck', [(a + b) / 2, line.y + q * (half + 0.05), z - 0.05], [b - a, 0.08, 0.16], { bevel: 0.015 });
    for (let k = 0; k <= n; k++) { const o = mix(a + 0.1, b - 0.1, k / n); rod('steel', [o, line.y - half, z - 0.045], [o, line.y + half, z - 0.045], 0.045, { seg: 10 }); }
    for (const o of [a + 0.3, ...(b - a > 2.5 ? [(a + b) / 2] : []), b - 0.3]) for (const q of [-1, 1]) block('duck', [o, line.y + q * half, (z - 0.12) / 2], [0.10, 0.08, z - 0.12], { bevel: 0.012 });
    block('red', [a - 0.02, line.y, z + 0.03], [0.05, line.wide, 0.12], { bevel: 0.015 });
  }
}

function burnerTable(block, rod) {
  const [a, b] = B.table, mid = (a + b) / 2, long = b - a, half = B.wide / 2;
  block('duck', [mid, B.y, 0.33], [long, B.wide + 0.2, 0.60], { bevel: 0.04 });
  block('dark', [mid, B.y, 0.64], [long - 0.16, B.wide, 0.03], { bevel: 0.005 });
  for (let k = 0; k <= 22; k++) block('mill', [mix(a + 0.14, b - 0.14, k / 22), B.y, 0.70], [0.010, B.wide - 0.06, 0.07], { bevel: 0.001 });
  for (const q of [-1, 1]) {
    block('duck', [mid, B.y + q * (half + 0.24), 0.40], [long + 0.3, 0.12, 0.72], { bevel: 0.02 });
    block('steel', [mid, B.y + q * (half + 0.24), 0.79], [long + 0.2, 0.05, 0.05], { bevel: 0.008 });
  }
  // the plates that wait, on edge in a rack beside the table
  for (let k = 0; k < 6; k++) block(['mill', 'steel', 'rust'][k % 3], [b + 0.42 + k * 0.10, B.y - 0.1, 0.98], [0.018, 2.0 - (k % 3) * 0.3, 1.5 - (k % 2) * 0.24], { bevel: 0.002 });
  for (const y of [-0.85, 0.75]) {
    block('duck', [b + 0.67, B.y + y, 0.13], [0.86, 0.12, 0.18], { bevel: 0.02 });
    for (let k = 0; k <= 6; k++) rod('duck', [b + 0.37 + k * 0.10, B.y + y, 0.2], [b + 0.37 + k * 0.10, B.y + y, 0.95], 0.016, { seg: 6 });
  }
}

function sawFrame(block, rod) {
  const { at, y, high: z } = S, [a, b] = S.infeed;
  block('blue', [at, y, 0.40], [1.0, 1.5, 0.78], { bevel: 0.05 });
  block('steel', [at, y, z - 0.03], [0.7, 1.0, 0.06], { bevel: 0.01 });
  for (const q of [-1, 1]) rod('steel', [at + 0.12, y + q * 0.62, 0.8], [at + 0.12, y + q * 0.62, 2.25], 0.055, { seg: 16 });
  block('blue', [at + 0.12, y, 2.30], [0.34, 1.55, 0.16], { bevel: 0.04 });
  block('dark', [at + 0.1, y - 0.98, 0.95], [0.34, 0.28, 0.46], { bevel: 0.03 });
  for (let k = 0; k <= 8; k++) rod('steel', [mix(a + 0.15, b, k / 8), y - 0.42, z - 0.045], [mix(a + 0.15, b, k / 8), y + 0.42, z - 0.045], 0.045, { seg: 10 });
  for (const q of [-1, 1]) {
    block('blue', [(a + b) / 2, y + q * 0.46, z - 0.06], [b - a, 0.07, 0.14], { bevel: 0.012 });
    for (const o of [a + 0.4, b - 0.4]) block('blue', [o, y + q * 0.44, (z - 0.12) / 2], [0.09, 0.07, z - 0.12], { bevel: 0.01 });
  }
  // the bars that wait beside it, one size next to the other
  for (let k = 0; k < 5; k++) block(k % 2 ? 'mill' : 'steel', [(a + b) / 2 + 0.05, y + 0.62 + k * 0.105, z - 0.44], [b - a - 0.2 - k * 0.1, 0.08, 0.08], { bevel: 0.008 });
  for (const o of [a + 0.7, b - 0.7]) block('blue', [o, y + 0.83, z - 0.52], [0.07, 0.60, 0.06], { bevel: 0.01 }), block('blue', [o, y + 0.83, 0.17], [0.07, 0.07, 0.34], { bevel: 0.01 });
}

// two long bearers of timber on which the forklift sets down what it brings
function racks(block) {
  const [a, b] = R.x;
  for (const q of [-1, 0, 1]) {
    block('maple', [(a + b) / 2, R.y + q * 0.45, R.high - 0.07], [b - a, 0.14, 0.14], { bevel: 0.015 });
    for (let k = 0; k < 6; k++) block('frame', [mix(a + 0.2, b - 0.2, k / 5), R.y + q * 0.45, (R.high - 0.14) / 2], [0.16, 0.16, R.high - 0.14], { bevel: 0.01 });
  }
}

// Two timbers an old machine is set on while it is taken apart (strip.js). The forks go in between
function timbers(block) {
  const [a, y] = SPOTS.donor;
  for (const q of [-1, 1]) { block('maple', [a, y + q * 0.78, 0.21], [1.5, 0.16, 0.06], { bevel: 0.012 }); for (const x of [-0.6, 0, 0.6]) block('frame', [a + x, y + q * 0.78, 0.09], [0.18, 0.18, 0.18], { bevel: 0.012 }); }
}

// The stand of the impact driver, and a low maple table for whatever is small
function tools(block, rod) {
  const [o, y] = SPOTS.gun;
  for (const q of [-1, 1]) {
    block('red', [o + q * 0.40, y, 1.13], [0.07, 0.44, 0.10], { bevel: 0.012 });
    for (const p of [-1, 1]) { rod('red', [o + q * 0.40, y + p * 0.16, 1.10], [o + q * 0.40, y + p * 0.36, 0], 0.028, { seg: 8 }); block('dark', [o + q * 0.40, y + p * 0.14, 1.21], [0.09, 0.07, 0.12], { bevel: 0.015 }); }
  }
  block('red', [o, y, 0.30], [0.8, 0.05, 0.05], { bevel: 0.008 });
  const [p, q] = SPOTS.small;
  block('maple', [p, q, 0.56], [1.3, 0.62, 0.05], { bevel: 0.014 });
  for (const i of [-1, 1]) for (const k of [-1, 1]) block('red', [p + i * 0.55, q + k * 0.24, 0.27], [0.07, 0.07, 0.54], { bevel: 0.01 });
}

// --- the stands under the machine -------------------------------------------------------------------------------------

// Four jacks. They hold the machine up while it is built; before it drives off they go down until it stands on its wheels
export class Jacks {
  constructor(parent) {
    const foot = new Shape(), post = new Shape();
    for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) foot.rod('red', [0, 0, 0.20], [p * 0.20, q * 0.20, 0.02], 0.026, { seg: 8 });
    foot.rod('red', [0, 0, 0.03], [0, 0, 0.24], 0.062, { seg: 16 });
    post.rod('steel', [0, 0, -0.9], [0, 0, 0], 0.040, { seg: 14 });
    post.block('red', [0, 0, 0.0], [0.20, 0.20, 0.05], { bevel: 0.012 });
    post.block('pad', [0, 0, 0.035], [0.17, 0.17, 0.03], { bevel: 0.008 });
    const feet = foot.geometry(), posts = post.geometry();
    this.list = [0, 1, 2, 3].map(() => {
      const g = new Group(), p = new Mesh(posts, plain); for (const m of [p]) m.castShadow = m.receiveShadow = true;
      g.add(Object.assign(new Mesh(feet, plain), { castShadow: true, receiveShadow: true }), p); parent.add(g);
      return { g, p, high: 0.4 };
    });
  }

  // under: [[x, y, z]] four places under the frame, in the bay. Without a frame they wait low
  stand(under, dt) {
    this.list.forEach((j, k) => {
      const [x, y, z] = under?.[k] ?? [(k % 2 ? 1 : -1) * 0.5, (k > 1 ? 1 : -1) * 0.8, 0.30];
      j.high += clamp(z - 0.05 - j.high, -0.5 * dt, 0.5 * dt); j.p.position.z = Math.max(0.12, j.high); j.p.scale.z = Math.max(1, (j.high - 0.05) / 0.9);      // a hull that stands on legs is higher than the post is long: it is drawn out
      j.g.position.x += (x - j.g.position.x) * (1 - Math.exp(-dt * 5)); j.g.position.y += (y - j.g.position.y) * (1 - Math.exp(-dt * 5));
    });
  }
}

// --- burner and saw ---------------------------------------------------------------------------------------------------

// The burner: a bridge that runs along the table with one nozzle on it, a white-blue point under the nozzle, sparks below the plate
export class Burner {
  constructor(parent, bay) {
    this.bay = bay; this.on = false; this.at = [bay.on(B.table[1] - 0.2), B.y]; this.want = [...this.at];
    const bridge = new Shape(), head = new Shape(), half = B.wide / 2 + 0.24;
    for (const q of [-1, 1]) bridge.block('yellow', [0, q * half, 1.02], [0.44, 0.20, 0.42], { bevel: 0.03 });
    bridge.block('yellow', [0, 0, 1.28], [0.26, half * 2 + 0.2, 0.22], { bevel: 0.03 });
    head.block('duck', [-0.17, 0, 1.20], [0.12, 0.26, 0.42], { bevel: 0.03 });
    head.rod('brass', [-0.17, 0, 1.0], [-0.17, 0, 0.86], 0.030, { r2: 0.012, seg: 12 });
    this.bridge = new Group(); this.head = new Group(); this.bridge.add(bridge.mesh(), this.head); this.head.add(head.mesh());
    this.flame = new Mesh(new Shape().rod('lamp', [-0.17, 0, 0.76], [-0.17, 0, 0.86], 0.007, { seg: 6 }).geometry(), new MeshBasicMaterial({ color: '#9ec4ff' }));
    this.head.add(this.flame); parent.add(this.bridge);
    this.plate = new Group(); parent.add(this.plate); this.top = B.high + 0.012;
    this.sheet = new Mesh(new Shape().block('mill', [0, 0, 0], [2.6, 2.0, 0.012], { bevel: 0.002 }).geometry(), plain); this.sheet.castShadow = this.sheet.receiveShadow = true;
    this.plate.add(this.sheet); this.holes = []; this.fresh();
    this.path = null; this.along = 0;
  }

  // a new plate slides from the rack onto the grate; what was left of the old one goes under it, into the box of the table
  fresh() {
    for (const h of this.holes.splice(0)) h.removeFromParent();
    this.slide = 0;
  }

  // pieces: [{ node, x, y, w, d, show() }] in the bay, lying on the grate. The nozzle goes round each of them within the given seconds
  cut(pieces, seconds) {
    this.fresh();
    this.job = { pieces, seconds, t: -0.9, path: pieces.flatMap((p, k) => outline(p).map(([x, y], i, all) => ({ x, y, k, last: i === all.length - 1 }))) };
    let long = 0; this.job.path.forEach((p, i, all) => { const q = all[i - 1]; long += q ? Math.hypot(p.x - q.x, p.y - q.y) * (q.k === p.k ? 1 : 0.3) : 0; p.s = long; });
    this.job.long = long;
  }

  update(dt) {
    const { bay, job } = this, x0 = (B.table[0] + B.table[1]) / 2;
    this.slide = Math.min(1, this.slide + dt / 0.8);
    this.plate.position.set(bay.on(x0 + 2.4 * (1 - smooth(0, 1, this.slide))), B.y, this.top + 0.5 * Math.sin(Math.PI * smooth(0, 1, this.slide)) * 0.2);
    this.on = false;
    if (job) {
      job.t += dt;
      const s = clamp(job.t / job.seconds) * job.long, i = Math.max(1, job.path.findIndex((p) => p.s >= s)), a = job.path[i - 1], b = job.path[i], f = clamp((s - a.s) / Math.max(1e-4, b.s - a.s));
      this.want = [mix(a.x, b.x, f), mix(a.y, b.y, f)]; this.on = job.t > 0 && a.k === b.k && job.t < job.seconds;
      for (const p of job.path.slice(0, i)) if (p.last && !job.pieces[p.k].done) this.through(job.pieces[p.k]);
      if (job.t > job.seconds + 0.6) { job.pieces.forEach((p) => { if (!p.done) this.through(p); p.over(); }); this.job = null; this.want = [bay.on(B.table[1] - 0.2), B.y]; }
    }
    const k = 1 - Math.exp(-dt * (this.on ? 30 : 4)); this.at[0] += (this.want[0] - this.at[0]) * k; this.at[1] += (this.want[1] - this.at[1]) * k;
    this.bridge.position.set(this.at[0] + 0.17, B.y, 0); this.head.position.y = this.at[1] - B.y;
    this.flame.visible = this.on;
    if (this.on) this.burn(dt);
  }

  // the piece is loose: it sinks a little into its opening
  through(p) {
    p.done = true; p.show();
    const hole = new Mesh(new Shape().block('dark', [0, 0, 0], [p.w + 0.012, p.d + 0.012, 0.002], { bevel: 0 }).geometry(), plain);
    hole.position.set(p.x - this.plate.position.x, p.y - this.plate.position.y, 0.0072); this.plate.add(hole); this.holes.push(hole);
  }

  burn(dt) {
    const { sparks, dust } = this.bay.yard, p = this.bay.world([this.at[0], this.at[1], this.top - 0.02]);
    if (Math.random() < dt * 110) sparks?.fly(p, [0, 0, -0.6], 3, 2.2, 1.1);
    if (Math.random() < dt * 60) sparks?.fly([p[0], p[1], p[2] + 0.03], [0, 0, 1], 1, 1.2, 1.4);
    if (Math.random() < dt * 5) dust?.puff(p, { v: [0, 0, 0.4], spread: 0.1, size: 0.16, life: 2.4, a: 0.10, colour: '#a9b3c4' });
    this.bay.yard.glow(p, 9 + Math.random() * 4);
  }
}

const outline = ({ x, y, w, d }) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([p, q]) => [x + (p * w) / 2, y + (q * d) / 2]);

// The saw: a band in a frame that comes down through the bar. What it has cut goes on along the rollers
export class Saw {
  constructor(parent, bay) {
    this.bay = bay; this.down = 0; this.job = null;
    const arm = new Shape();
    arm.block('yellow', [0, 0, 0.62], [0.30, 1.34, 0.30], { bevel: 0.07 });
    for (const q of [-1, 1]) arm.block('yellow', [0, q * 0.56, 0.32], [0.26, 0.24, 0.72], { bevel: 0.06 });
    arm.block('steel', [0, 0, 0.0], [0.035, 1.0, 0.06], { bevel: 0.004 });
    this.arm = new Group(); this.arm.add(arm.mesh()); this.arm.scale.x = bay.out; parent.add(this.arm);
    this.bar = new Mesh(new Shape().block('mill', [0, 0, 0], [1, 1, 1], { bevel: 0.03 }).geometry(), plain); this.bar.castShadow = this.bar.receiveShadow = true; parent.add(this.bar);
    this.section(0.1, 0.08);
  }

  section(w, h) { this.wide = w; this.high = h; }

  // pieces: [{ node, long, w, h, place(x) }]: how long each is along the rollers and how to move it there. One after the other
  cut(pieces, seconds) { this.job = { pieces, each: seconds / pieces.length, t: 0, k: -1 }; }

  update(dt) {
    const { job, bay } = this, blade = S.at + 0.12, out = bay.out; let low = 0;
    if (job) {
      job.t += dt;
      const k = Math.min(job.pieces.length - 1, Math.floor(job.t / job.each)), u = clamp(job.t / job.each - k), p = job.pieces[k];
      if (k !== job.k) { job.pieces[job.k]?.over(); job.k = k; this.section(p.w, p.h); p.show(); }
      // the bar comes forward by its length, the blade goes down, the piece rolls on
      const feed = smooth(0, 0.28, u), free = smooth(0.80, 1, u);
      p.place(blade + p.long / 2 - p.long * feed - 0.25 * free); low = smooth(0.30, 0.40, u) * (1 - smooth(0.78, 0.86, u)) * (0.5 + 0.5 * smooth(0.40, 0.78, u));
      if (u > 0.40 && u < 0.78) this.spit(dt, p);
      if (job.t >= job.each * job.pieces.length) { p.over(); this.job = null; }
    }
    this.down += (low - this.down) * (1 - Math.exp(-dt * 9));
    const long = S.infeed[1] - blade - 0.1;
    this.bar.scale.set(long, this.wide, this.high); this.bar.position.set(bay.on(blade + long / 2 + 0.01), S.y, S.high + this.high / 2);
    this.arm.position.set(bay.on(blade), S.y, S.high + this.high + 0.42 - (this.high + 0.42) * this.down);
  }

  spit(dt, p) {
    if (Math.random() > dt * 70) return;
    this.bay.yard.sparks?.fly(this.bay.world([this.bay.on(S.at + 0.1), S.y - 0.05, S.high + p.h * 0.6]), [this.bay.out * 0.3, -1, 0.1], 3, 2.8, 0.35);
    if (Math.random() < 0.2) this.bay.tell('saw', { at: this.bay.world([this.bay.on(S.at), S.y, S.high]) });
  }
}

// All three together: shares out what has to be made, moves what is finished along the rollers, and gives it to the bay
export class Works {
  constructor(bay, burner, saw, press) { Object.assign(this, { bay, burner, saw, press, queue: [], rolling: new Set() }); }
  get all() { return [this.burner, this.saw, this.press]; }
  get busy() { return this.queue.length > 0 || this.all.some((by) => by.job); }

  // recs: of seen.js, what is made now. Plate is burned out of a sheet, what is folded comes out of the press, everything else is sawn off a bar
  cut(recs, seconds) {
    const { bay } = this, plates = [], bars = [], folded = [];
    for (const rec of recs) {
      const q = bay.seen.lying.turnOf(rec), s = boxIn(rec.piece.size, q), { node } = rec;
      rec.cut = true; bay.seen.theirs.add(node); bay.group.add(node); node.quaternion.copy(q); node.visible = false;
      const size = { w: s.x, d: s.y, h: s.z };
      (bent(rec) && fits(size) ? folded : Math.min(s.x, s.y) > 0.2 && s.z < 0.06 ? plates : bars).push({ rec, node, ...size });
    }
    for (const sheet of this.lay(plates)) this.queue.push({ by: this.burner, pieces: sheet, seconds: seconds / Math.max(1, Math.ceil(plates.length / 4)) });
    if (folded.length) this.queue.push({ by: this.press, pieces: folded.map((p) => this.sheet(p)), seconds: folded.length * 6.5 });
    if (bars.length) this.queue.push({ by: this.saw, pieces: bars.map((b) => this.bar(b)), seconds: Math.max(seconds, bars.length * 1.7) });
    this.next();
  }
  next() {
    for (const by of this.all) {
      const k = by.job ? -1 : this.queue.findIndex((o) => o.by === by); if (k < 0) continue;
      const [o] = this.queue.splice(k, 1); (by === this.press ? by.bend(o.pieces, o.seconds) : by.cut(o.pieces, o.seconds));
    }
  }
  sheet({ rec, node, w, d, h }, more) { return { node, q: node.quaternion.clone(), w, d, h, t: thickness(rec, h), over: () => this.rolls(rec), ...more }; }

  // side by side on as many sheets as it takes
  lay(plates) {
    const sheets = [], [a, b] = B.table, wide = B.wide - 0.24;
    let o = a + 0.2, y = 0, row = 0, sheet = null;
    for (const p of plates.sort((m, n) => n.d - m.d)) {
      if (sheet && o + p.w > b - 0.15) { o = a + 0.2; y += row + 0.07; row = 0; }
      if (!sheet || y + p.d > wide) { sheet = []; sheets.push(sheet); o = a + 0.2; y = 0; row = 0; }
      const at = [this.bay.on(o + p.w / 2), B.y - wide / 2 + y + p.d / 2];
      p.node.position.set(...at, this.burner.top + p.h / 2 - 0.006);
      sheet.push({ ...p, x: at[0], y: at[1], show: () => { p.node.visible = true; }, over: () => this.rolls(p.rec) });
      o += p.w + 0.07; row = Math.max(row, p.d);
    }
    return sheets;
  }
  bar({ rec, node, w, d, h }) { return { rec, node, long: w, w: d, h, show: () => { node.visible = true; }, place: (o) => node.position.set(this.bay.on(o), S.y, S.high + h / 2), over: () => this.rolls(rec) }; }

  // It is finished and goes along the rollers to where the hands take it
  rolls(rec) { this.bay.seen.lying.leave(rec); const spot = this.bay.seen.lying.room(rec); spot.holder.attach(rec.node); this.rolling.add(rec); rec.speed = 0; rec.goes = spot; }
  keep() {}
  // the stage knows of them now
  free(recs) { for (const rec of recs) { rec.cut = false; if (!this.rolling.has(rec)) this.bay.seen.theirs.delete(rec.node); rec.still = false; } }

  update(dt) {
    for (const by of this.all) by.update(dt);
    this.next();
    for (const rec of [...this.rolling]) {
      const { at, q } = rec.goes.slot; rec.still = false;
      this.bay.seen.settle(rec, rec.goes.holder, at, q, dt, false);
      if (rec.still) { this.rolling.delete(rec); if (!rec.cut) this.bay.seen.theirs.delete(rec.node); }
    }
  }
}

// --- the forklift -----------------------------------------------------------------------------------------------------

const TRUCK = { duck: 'duck', long: 2.3 };
export class Forklift {
  // colour: of the agent it drives for
  constructor(parent, k, bay) {
    this.group = new Group(); this.bay = bay; parent.add(this.group);
    this.paint = painted('#c8402a');
    const s = new Shape(), forks = new Shape(), wheel = new Shape();
    s.block('paint', [-0.55, 0, 0.62], [1.35, 1.0, 0.60], { bevel: 0.10 });
    s.block('dark', [-1.12, 0, 0.62], [0.34, 1.04, 0.84], { bevel: 0.08 });
    s.block('pad', [-0.55, 0, 1.00], [0.50, 0.50, 0.12], { bevel: 0.04 }); s.block('pad', [-0.80, 0, 1.28], [0.12, 0.48, 0.50], { bevel: 0.05 });
    for (const q of [-1, 1]) {
      s.rod('dark', [-1.10, q * 0.44, 1.0], [-0.92, q * 0.44, 2.05], 0.030, { seg: 8 }); s.rod('dark', [0.05, q * 0.44, 0.9], [-0.12, q * 0.44, 2.05], 0.030, { seg: 8 });
      s.block('dark', [0.34, q * 0.30, 1.15], [0.12, 0.09, 2.10], { bevel: 0.015 });
      s.rod('chrome', [0.30, q * 0.18, 0.3], [0.30, q * 0.18, 2.0], 0.030, { seg: 10 });
    }
    s.block('paint', [-0.52, 0, 2.08], [0.95, 1.0, 0.06], { bevel: 0.03 });
    s.rod('dark', [-0.18, 0, 1.0], [-0.02, 0, 1.22], 0.016, { seg: 6 }); s.turn('dark', [[0.13, -0.012], [0.155, -0.012], [0.155, 0.012], [0.13, 0.012]], { at: [-0.03, 0, 1.23], rot: [0, 28, 0], seg: 20 });
    s.block('lamp', [0.41, 0.30, 2.12], [0.04, 0.12, 0.08], { bevel: 0.01 }); s.block('lamp', [0.41, -0.30, 2.12], [0.04, 0.12, 0.08], { bevel: 0.01 });
    for (const q of [-1, 1]) { forks.block('dark', [0.95, q * 0.24, 0.025], [1.10, 0.11, 0.04], { bevel: 0.008 }); forks.block('dark', [0.42, q * 0.24, 0.32], [0.05, 0.11, 0.62], { bevel: 0.008 }); }
    forks.block('dark', [0.42, 0, 0.50], [0.05, 0.86, 0.10], { bevel: 0.01 }); forks.block('dark', [0.42, 0, 0.16], [0.05, 0.86, 0.10], { bevel: 0.01 });
    wheel.rod('rubber', [0, -0.09, 0], [0, 0.09, 0], 0.25, { seg: 24, bevel: 0.2 }); wheel.rod('linen', [0, -0.10, 0], [0, 0.10, 0], 0.13, { seg: 16 });
    this.group.add(s.mesh(this.paint)); this.forks = new Group(); this.forks.add(forks.mesh()); this.group.add(this.forks);
    this.wheels = [[0.02, 0.44], [0.02, -0.44], [-0.98, 0.40], [-0.98, -0.40]].map(([x, y]) => { const m = wheel.mesh(); m.position.set(x, y, 0.25); this.group.add(m); return m; });
    this.home = { x: bay.place.machine[0] + bay.out * 11.6, y: LANE, turn: Math.PI / 2 * (1 + bay.out) };
    Object.assign(this, { x: this.home.x, y: this.home.y, turn: this.home.turn, path: null, high: 0.05, lift: 0.05, k });
    this.place();
  }

  place() { this.group.position.set(this.x, this.y, FLOOR); this.group.rotation.z = this.turn; this.forks.position.z = this.high; }

  // along these places, and into the last one with its front to `face`. It turns where it stands and drives straight
  along(points, face, speed = 3.6) {
    if (this.behind) { this.behind = false; points = [{ x: this.side, y: this.y }, { x: this.side, y: LANE + 1.6 }, ...points]; }      // round the box
    const from = { x: this.x, y: this.y, turn: this.turn }, legs = [], hurry = Math.min(1.2, this.bay.hurry); let at = from, t = 0;
    const add = (to, seconds) => { legs.push({ ...to, t0: t, t1: t += Math.max(seconds, 0.05) }); at = to; };
    points.forEach((p, k) => {
      const last = k === points.length - 1, way = near(last ? face : Math.atan2(p.y - at.y, p.x - at.x), at.turn);
      add({ x: at.x, y: at.y, turn: way }, Math.abs(way - at.turn) * 0.62);
      add({ ...p, turn: way }, Math.hypot(p.x - at.x, p.y - at.y) / (last ? 1.9 : speed) + 0.4);
    });
    for (const l of legs) { l.t0 /= t; l.t1 /= t; }
    this.path = { from, legs, seconds: t / hurry, t: 0 };
  }

  // During a fight it stands behind the box, side on, on its owner's side: everybody knows how big a forklift is, so the machines have a size
  watch() {
    const { out } = this.bay, { side } = this, y = BOX.at[1] + BOX.size / 2 + 3.2;
    this.lift = 0.06; this.along([{ x: side, y: LANE + 1.6 }, { x: side, y }, { x: BOX.at[0] + out * 6.2, y }], Math.PI / 2 * (1 + out)); this.behind = true;
  }
  get side() { return this.bay.place.machine[0] + this.bay.on(17.6); }                  // the way along the side of the hall

  // straight on, or straight back, slowly
  creep(x, y, seconds) { this.path = { from: { x: this.x, y: this.y, turn: this.turn }, legs: [{ x, y, turn: this.turn, k: 1, t0: 0, t1: 1 }], seconds, t: 0 }; }

  get there() { return !this.path && Math.abs(this.lift - this.high) < 0.01; }

  update(dt) {
    this.high += clamp(this.lift - this.high, -0.45 * dt, 0.45 * dt);
    if (this.path) {
      const p = this.path; p.t += dt;
      const u = clamp(p.t / p.seconds), i = p.legs.findIndex((l) => u <= l.t1 + 1e-6), l = p.legs[Math.max(0, i)], a = i > 0 ? p.legs[i - 1] : p.from, k = even(clamp((u - l.t0) / (l.t1 - l.t0))), was = [this.x, this.y];
      this.x = mix(a.x, l.x, k); this.y = mix(a.y, l.y, k); this.turn = mix(a.turn, l.turn, k);
      const rolled = (this.x - was[0]) * Math.cos(this.turn) + (this.y - was[1]) * Math.sin(this.turn); for (const w of this.wheels) w.rotation.y += rolled / 0.25;
      if (u >= 1) this.path = null;
    }
    this.place();
  }
}
// gently away and gently to a stop
const even = (t) => (t < 0.25 ? 2.667 * t * t : t > 0.75 ? 1 - 2.667 * (1 - t) ** 2 : 1.3333 * (t - 0.125));
const near = (a, b) => b + Math.atan2(Math.sin(a - b), Math.cos(a - b));

export const V3 = Vector3;
export { FLOOR, TRUCK };
