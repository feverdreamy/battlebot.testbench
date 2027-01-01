// Whoever holds the camera at a bench. It knows three pictures: the whole bench with its owner, the two of them a little nearer, and
// the hands at fine work with the face above them. It stands still nearly all the time. It moves when the work has moved, or when
// something is in the way of what one wants to see, slowly, and never twice in ten seconds. The first touch of the mouse ends it;
// only ask() brings it back.
//
//   const shots = new Shots(eye, bench); shots.ask({ cut: true }); every frame: shots.tick(dt); lens at shots.focus
import { Vector3 } from 'three';
import { placeOf } from '../eye.js';
import { VIEWS } from '../things.js';
import { HOME, TOOLS, TOP } from './floor.js';

const LEAST = 10, SOONER = 6;              // seconds a picture stands; and when it shows nothing of what happens
const SURE = 1.6;                          // seconds something has to be true before the camera believes it
const MOVE = 2.6, HOP = 1.05;              // seconds a move takes, and one from one thing the robot is dressed with to the next
const ROUND = [-0.7, -0.45, -0.2, 0, 0.2, 0.45, 0.7], OVER = [0.16, 0.30, 0.46, 0.64], SIDE = 1.15;     // ways of looking at such a thing; and how far round the robot the camera goes for it
const ASIDE = [-0.62, -0.45, -0.32, -0.20, -0.08, 0.06, 0.18, 0.32, 0.46], ABOVE = [0.21, 0.27, 0.34, 0.42], USUAL = { az: -0.20, el: 0.23 };
const HAND = 0.11, SOON = 12;              // m from the place where a tool works to the hand that holds it; and how many seconds ahead the camera thinks
const MACHINES = placeOf(VIEWS.machines.eye, VIEWS.machines.at);          // from there one sees the machines, and the bench in front
const FINE = new Set([
  'bolt', 'solder', 'weld', 'wire', 'press', 'glue', 'plug', 'belt', 'measure', 'file', 'probe', 'drill', 'undo', 'check', 'pullOut', 'smoothOver', 'trace', 'knock', 'offer',
]);
const JOINING = new Set(['bolt', 'weld', 'solder']), AT_IT = new Set(['place', 'solder', 'plug', 'press', 'setscrew']);
const WHY = {
  blind: 'something was in the way', nearer: 'nearer', far: 'they are at the machine', close: 'fine work', bench: 'the whole bench', wear: 'what it wears',
};
const smooth = (x) => x * x * (3 - 2 * x), mix = (a, b, k) => a + (b - a) * k, v = new Vector3();

export class Shots {
  constructor(eye, bench) {
    Object.assign(this, { eye, bench, on: false, held: 0, wrong: 0, now: null, from: null, u: 1, why: '', moves: 0, kind: 'bench' });
    this.focus = new Vector3(0, 0, 0.76);
    this.goal = this.focus.clone();
    this.work = new Vector3(0, 0, 0.70);
  }

  ask({ cut = false } = {}) { this.on = true; this.held = this.wrong = 0; this.go(this.best('bench'), 'the bench', cut); }
  letGo() { this.on = false; this.u = 1; }

  // ---- what there is to see

  // What the hands are putting on: close to it, from the side it looks to. The next one often is in the same picture
  dressing(dt) {
    const { showing } = this.bench.dressed;
    if (showing && showing !== this.worn) {
      this.worn = showing;
      const next = this.best('wear'), { now } = this;
      if (this.kind === 'wear' && this.u >= 1 && this.shows(showing.at, 0.6, 0.6) && this.cost('wear', now.az, now.el, now.at) < next.cost + 0.35 && Math.abs(Math.log(now.at.distanceTo(showing.at) / next.at.distanceTo(showing.at))) < 0.4) return;
      this.go(next, WHY.wear, false, HOP);
    } else if (!showing && this.worn && (this.rested = (this.rested ?? 0) + dt) > 0.6) { this.worn = null; this.go(this.best('bench'), WHY.bench); }
    if (showing) this.rested = 0;
  }

  // Where hands are busy now, and with what
  look() {
    const { owner, stage, standing } = this.bench, { you } = stage.pace;
    const job = owner.queue.find((j) => !j.act.idle), act = job?.act, list = act?.points ?? act?.path;
    this.away = Math.hypot(owner.figure.pos.x - HOME[0], owner.figure.pos.y - HOME[1]) > 0.7;
    const at = typeof act?.edge?.[0] === 'object' ? act.edge[0] : list?.length ? list[Math.min(list.length - 1, Math.max(0, job.taken - 1))] : act?.at ?? act?.from ?? act?.a?.at ?? act?.a;
    if (at) {
      v.set(...(Array.isArray(at) ? at : toList(at.at ?? at)));       // a list has an at() of its own
      // not what is done under the bench (an empty tray goes there): the camera went back for that and showed the dark below
      if (v.z > TOP - 0.05 && v.z < 1.1 && v.x > (standing.mount.left ?? -1) && v.x < 1 && v.y > (standing.mount.front ?? -0.6) && v.y < 0.6) this.work.copy(v);
    } else this.work.lerp(v.set(...(standing.mount.centre ?? standing.mount.at), standing.highest() + 0.01), 0.05);
    // seconds of fine work that are still to come in this job
    const coming = you.job && you.act ? you.job.acts.slice(you.i).filter((x) => JOINING.has(x.act)) : null;
    const left = coming ? coming.reduce((s, x) => s + x.seconds, you.act.seconds - you.t) : 0;
    this.long = this.away && you.job?.do !== 'trip' && stage.pace.remaining(you) > 7;
    this.fine = !this.away && Boolean(act) && FINE.has(act.act) && left > 3.5;
  }

  face(out = new Vector3()) { const { figure } = this.bench.owner; return out.copy(figure.head ?? figure.pos); }

  // How much of the two eyes is hidden from there: a thin bow across one of them is enough to spoil a picture
  unseeing(from) {
    const { space, owner: { figure: f } } = this.bench;
    if (!f.forward) return 0;
    return [-1, 1].reduce((sum, s) => sum + space.covers(from, v.copy(f.pos).addScaledVector(f.forward, 0.115).addScaledVector(f.up, 0.045).addScaledVector(f.right, s * 0.055), 0.018), 0) / 2;
  }

  // Where the hands of the owner will be in the next seconds, and what they work at: [where the hand is, the place]. The work of a job is
  // often on the side that is turned away, and then one sees a robot and somebody behind it who does something
  ahead() {
    const { you } = this.bench.stage.pace, { standing } = this.bench, out = [], { job } = you;
    if (!job?.acts || standing.over || standing.busy) return out;
    let t = -you.t;
    for (const a of job.acts.slice(Math.max(0, you.i - 1))) {
      if (t > SOON) break;
      t += a.seconds;
      const list = a.points ?? (a.path ? [a.path[0], a.path[Math.floor(a.path.length / 2)], a.path.at(-1)].map((at) => ({ at })) : Array.isArray(a.at) && AT_IT.has(a.act) ? [a] : []);
      const beside = list.length ? this.bench.frameOf(a) : null;
      for (const p of list.filter((_, i) => i % Math.ceil(list.length / 4) === 0)) {
        const at = beside ? new Vector3(...beside.point(p.at)) : standing.toRoom(p.at), dir = beside ? v.set(...beside.way(p.dir ?? [0, 0, -1])) : v.set(...(p.dir ?? [0, 0, -1])).applyQuaternion(standing.root.quaternion);
        const hand = at.clone().addScaledVector(Math.abs(dir.z) > 0.35 || a.act === 'place' ? v.set(0, 0, -1) : dir, a.act === 'place' ? -0.05 : -HAND);
        out.push([hand, at]);
      }
    }
    return out.slice(0, 9);
  }

  // How much of the hands is hidden from there: of those that work now, and of those that will
  hidden(from) {
    const { space, owner } = this.bench, now = owner.lanes[0].pair.hands.filter((hand) => hand.on), row = this.next ?? [];
    let all = 0, n = 0;
    for (const hand of now) { all += space.covers(from, hand.p, 0.025); n++; }
    for (const [hand, at] of row) { all += 0.75 * space.covers(from, hand, 0.025) + 0.25 * space.covers(from, v.copy(at).setZ(at.z + 0.012), 0.012); n++; }
    return n ? all / n : 0;
  }

  // How bad a picture is from there: 0 is best
  cost(kind, az, el, at) {
    const { space } = this.bench, face = this.face();
    if (kind === 'wear') {
      const { at: spot, out } = this.bench.dressed.showing, back = v.copy(at).sub(spot).normalize(), facing = back.dot(out), top = spot.clone().addScaledVector(out, 0.012);
      // a hat that is on already stands before the flag behind it
      const past = this.bench.dressed.stand.some((s) => {
        const way = top.clone().sub(at), far = way.length(), mid = s.at.clone().sub(at), t = mid.dot(way) / far;
        return s !== this.bench.dressed.showing && t > 0 && t < far && mid.addScaledVector(way, -t / far).length() < Math.max(...s.size) * 0.45;
      });
      return 1.6 * (1 - facing) + (past ? 0.8 : 0) + 1.9 * space.covers(at, top, 0.02) + 0.8 * this.hidden(at) + 0.5 * Math.abs(el - 0.38) + (this.now ? 0.22 * Math.abs(az - this.now.az) : 0);
    }
    let cost = 0.8 * Math.abs(az - USUAL.az) + 0.9 * Math.abs(el - USUAL.el);
    cost += 1.8 * space.covers(at, face, 0.045) + 1.4 * this.unseeing(at) + 0.7 * space.covers(at, v.copy(this.work).setZ(this.work.z + 0.012), 0.012) + 1.8 * this.hidden(at);
    if (this.now && this.now.kind !== 'far') cost += 0.45 * (Math.abs(az - this.now.az) + Math.abs(el - this.now.el));
    return cost;
  }

  // What has to be in the picture: [point, how much room round it, true for what belongs in the middle]
  points(kind) {
    if (kind === 'wear') { const { at, size, all } = this.bench.dressed.showing; return all ? this.corners().map((p) => [p, 0.05, true]) : [[at.clone(), Math.min(0.30, Math.hypot(...size) / 2 + 0.075), true]]; }
    const [hx, hy, hz] = HOME, owner = [[new Vector3(hx, hy, hz + 0.22), 0.13, true], [new Vector3(hx, hy, hz + 0.42), 0.03]];
    const robot = this.corners().map((p) => [p, 0.02, true]);
    // near: the face and the work, and of the machine only what is round it
    const here = this.bench.lying.carriers.filter((c) => c.where === 'bench' && !c.empty && !c.spot.low), large = here.filter((c) => c.w > 0.33), trays = here.filter((c) => !large.includes(c) && Math.abs(c.spot.x) < 0.62);
    const tools = [new Vector3(TOOLS.left, TOOLS.at[1], TOP + 0.10), 0.01];                      // the box with the tools is in it as a whole, or it looks cut off
    // what is as big as the robot is in every picture as a whole: half a tub in the foreground looks like a mistake
    const whole = large.flatMap(({ spot: { x, y }, w, d, high }) => [-1, 1].flatMap((i) => [-1, 1].flatMap((k) => [TOP, TOP + high].map((z) => [new Vector3(x + (i * w) / 2, y + (k * d) / 2, z), 0.015]))));
    if (kind === 'close') {
      for (const [p] of robot) p.lerp(this.work, 0.1);
      return [...owner, [this.work.clone(), 0.09], ...robot, ...whole];
    }
    return [...owner, tools, ...robot, ...whole, ...trays.map((c) => [new Vector3(c.spot.x, c.spot.y, TOP), Math.min(0.14, c.w / 2)])];
  }

  // The robot as it is now, but never less than what it would need to look like something
  corners() {
    const { standing } = this.bench, { at, turn } = standing.mount, c = Math.cos(turn), s = Math.sin(turn), out = [];
    const lo = [0, 1, 2].map((k) => Math.min(standing.lo?.[k] ?? 0, k < 2 ? -0.11 : 0));
    const hi = [0, 1, 2].map((k) => Math.max(standing.hi?.[k] ?? 0, k < 2 ? 0.11 : 0.06));
    const high = standing.busy ? TOP + hi[2] - lo[2] + 0.04 : standing.highest();     // while it is turned over, as high as it will be again
    for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [TOP, high]) {
      out.push(new Vector3(at[0] + c * x - s * y, at[1] + s * x + c * y, z));
    }
    return out;
  }

  // The part of the window that no paper covers, as the camera counts: -1 to 1 across and from bottom to top. fill: how much of it is used
  free(fill = 1) {
    const { width, height, free: f } = this.eye.size, half = (a, b) => [(a + b) / 2 - ((b - a) / 2) * fill, (a + b) / 2 + ((b - a) / 2) * fill];
    if (!f || f.right - f.left < 0.25 * width || f.bottom - f.top < 0.25 * height) return { x: [-fill, fill], y: [-fill, fill] };
    return { x: half((2 * f.left) / width - 1, (2 * f.right) / width - 1), y: half(1 - (2 * f.bottom) / height, 1 - (2 * f.top) / height) };
  }

  // The nearest place from which all of it is in the free part of the picture, for one way of looking
  fit(points, az, el, fill) {
    const back = new Vector3(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
    const right = new Vector3(Math.cos(az), Math.sin(az), 0), up = new Vector3().crossVectors(back, right);
    const { size } = this.eye, half = (this.eye.lens(this.now?.at ?? this.eye.now.at) * Math.PI) / 360;
    const free = this.free(fill), y = free.y.map((k) => k * Math.tan(half)), x = free.x.map((k) => (k * Math.tan(half) * size.width) / size.height);
    const reach = (way, [lo, hi], list = points) => list.reduce(([a, b], [p, r]) => {
      const s = p.dot(way), z = p.dot(back);
      return [Math.max(a, s + z * hi + r * Math.hypot(1, hi)), Math.max(b, -s - z * lo + r * Math.hypot(1, lo))];
    }, [-Infinity, -Infinity]);
    const [xa, xb] = reach(right, x), [ya, yb] = reach(up, y), far = Math.max((xa + xb) / (x[1] - x[0]), (ya + yb) / (y[1] - y[0]));
    // across there is mostly room to spare: then the face and the robot are in the middle, and the rest only has to be inside
    const [ma, mb] = reach(right, x, points.filter((p) => p[2])), spare = (far * (x[1] - x[0]) - (xa + xb)) / 2;
    const over = (xa - xb) / 2 + Math.max(-spare, Math.min(spare, (ma - mb) / 2 - (xa - xb) / 2)) - (far * (x[0] + x[1])) / 2;
    return new Vector3().addScaledVector(back, far).addScaledVector(right, over).addScaledVector(up, (ya - yb) / 2 - (far * (y[0] + y[1])) / 2);
  }

  best(kind) {
    this.next = this.ahead();
    if (kind === 'far') return { at: new Vector3(...MACHINES), az: MACHINES[3], el: MACHINES[4], cost: 0, kind };
    const points = this.points(kind), wear = kind === 'wear', { out } = (wear && this.bench.dressed.showing) || {};
    let best = null;
    // round to the side it looks to. What is on the back is seen from beside the robot: behind it stands its owner
    const from = wear ? Math.max(-SIDE, Math.min(SIDE, Math.hypot(out.x, out.y) < 0.3 ? USUAL.az : Math.atan2(out.x, -out.y))) : 0;
    for (const az of wear ? ROUND.map((d) => Math.max(-SIDE - 0.15, Math.min(SIDE + 0.15, from + d))) : ASIDE) for (const el of wear ? OVER : ABOVE) {
      const at = this.fit(points, az, el, wear ? 0.8 : kind === 'close' ? 0.9 : 0.92), cost = this.cost(kind, az, el, at);
      if (!best || cost < best.cost) best = { at, az, el, cost, kind };
    }
    return best;
  }

  // ---- moving

  go(next, why, cut = false, takes = MOVE) {
    if (!next) return;
    Object.assign(this, { takes, from: this.now ?? next, to: next, u: cut || !this.now ? 1 : 0, held: 0, wrong: 0, why, kind: next.kind });
    this.moves++;
    if (this.u === 1) { this.now = { ...next }; this.show(); }
  }

  show() { const { at, az, el } = this.now; this.eye.goBackTo([...at.toArray(), az, el], { cut: true }); }

  tick(dt) {
    this.look();
    this.sharpen(dt);
    if (!this.on) return;
    this.dressing(dt);
    if (this.u < 1) {
      const k = smooth(this.u = Math.min(1, this.u + dt / this.takes)), { from, to } = this;
      this.now = { at: from.at.clone().lerp(to.at, k), az: mix(from.az, to.az, k), el: mix(from.el, to.el, k), kind: to.kind };
      this.show();
      return;
    }
    this.held += dt;
    if (this.worn) return;                                                 // it stays with what is put on
    if (this.bench.standing.busy) return;                                  // it is being turned over: in a moment it stands again
    const reason = this.reason();
    this.wrong = reason ? this.wrong + dt : Math.max(0, this.wrong - dt * 2);
    if (this.wrong < SURE || this.held < (reason === 'blind' || reason === 'outside' || this.away ? SOONER : LEAST)) return;
    this.wrong = 0;
    const next = this.best(this.away ? 'far' : this.fine ? 'close' : 'bench');
    if (reason === 'nearer' && !this.worthIt(next)) { this.held = LEAST; return; }
    const { az, el, at } = this.now, better = next.cost < this.cost(this.kind, az, el, at) - 0.45;
    if (next.kind !== this.kind || reason === 'nearer' || better || !this.inside()) this.go(next, WHY[reason] ?? WHY[next.kind]);
  }

  // Nearer, or more in the middle: only when one sees the difference
  worthIt(next) {
    const far = this.now.at.distanceTo(this.focus);
    return next.at.distanceTo(this.focus) <= far * 0.88 || next.at.distanceTo(this.now.at) >= far * 0.16;
  }

  // Why another picture would be better, or null
  reason() {
    if (this.away) return this.long && this.kind !== 'far' && !this.shows(this.face()) ? 'gone' : null;      // else they are back in a moment
    if (this.kind === 'far') return 'back';
    const { space } = this.bench, { at } = this.now;
    this.next = this.ahead();
    if (space.covers(at, this.face(), 0.045) > 0.5 || this.unseeing(at) > 0.35 || (this.fine && space.covers(at, this.work, 0.012) > 0.7) || this.hidden(at) > 0.45) return 'blind';
    if (!this.inside()) return 'outside';
    if (this.fine !== (this.kind === 'close') && this.fine) return 'other work';
    return this.held > 2 * LEAST ? 'nearer' : null;
  }

  // Are the face and the work well inside the picture, and is the robot in it as a whole? It grows: a first plate as big as a tray lay half under the paper
  inside() { return this.shows(this.face()) && this.shows(this.work) && (this.away || this.corners().every((p) => this.shows(p, 1.02, 1.02))); }
  shows(p, wide = 0.9, high = 0.88) {
    const { x: [l, r], y: [b, t] } = this.free();
    v.copy(p).project(this.eye.camera);
    return Math.abs(v.x - (l + r) / 2) < (wide * (r - l)) / 2 && Math.abs(v.y - (b + t) / 2) < (high * (t - b)) / 2 && v.z < 1;
  }

  // Sharp is the work, and the face as far as it goes
  sharpen(dt) {
    if (this.worn) { this.focus.lerp(this.goal.copy(this.worn.at), 1 - Math.exp(-dt * 5)); return; }
    if (!this.away) this.goal.copy(this.work).lerp(this.face(v), this.fine ? 0.3 : 0.45);
    else if (this.long) this.goal.copy(this.face(v));
    this.focus.lerp(this.goal, 1 - Math.exp(-dt * 1.4));
  }
}

const toList = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]);
