// Whoever drives a mech, at the ring: headset over the eyes, a controller in each glove, making every movement their mech is told to make.
//
//   const pilot = new Pilot(worker, { mech: facts, mark: [x, y, floor], yaw, clear, colour })     clear: metres from the mark to the glass of the box
//        homing: a turn of the mech is made at once and all the way; then the pilot comes round to the box again, so much of it a second (0: never)
//   pilot.command(pose, t)      what the program has asked of its mech at this moment, not what the mech then managed (see POSE)
//                               for a mech on a tape: new Moves(tape, side, model).at(t, what was asked), which is what it then does, arms and trunk
//   pilot.event({ e: 'hit', dv: 0.9, dir: [-1, 0, 0] })          what has happened to the mech (see EVENTS)
//   pilot.mood('fight')         'stare' 'fight' 'break' 'won' 'lost'; ('fight', { now: true }) for a fight that is on already
//   crew.update(dt)             moves the pilot with everybody else (one line in crew/worker.js); without a Crew: pilot.step(dt)
//   pilot.dispose()             the worker is an ordinary one again
//
// The pilot moves and the mech follows. Nothing is made up here: hands, lean, turn, duck, step, hop and kick come from the pose,
// brought to the size of somebody without arms and legs. What is their own is how they bear it: breath, eyes, a jolt when the mech is hit,
// and struggling while it lies there. How somebody is (their manner) changes the bounce, never where a glove goes or when.
//
// POSE, in the frame of the mech: metres [forward, left, up from the floor], degrees, plus is left. Testbench's words; whatever is not there is at rest
//   { at: [x, y], yaw,                          the frame itself in the box (metres, radians): where the program wants the mech to stand
//     hips:  { forward, left, height, bend, lean, turn },    height: 0 standing, -0.4 a deep squat
//     spine: { bend, lean, twist }, head: { nod, tilt, turn },
//     hands: { handL: [f, l, u] | { at, roll, elbow, grip }, handR, hand3 … }, feet: { footL: [f, l, u], footR, foot3 … },
//     go: [forward, left, turning]              m/s and rad/s, what it is told to walk. Who sends it once is moved by it alone, never by `at` and `yaw`
//     tools: { saw: 1 } }                       whatever else it switches: a trigger is pulled
// FACTS of the mech (model.mech.facts on the head of a tape, sim/mech/controls/helm.js figure): { mass, k, trunk, hands: { name: { shoulder, reach, links, at } }, legs: ['footL', …], feet: { footL: { links, at } } }
// EVENTS
//   { e: 'hit', dv | Ns, dir: [f, l, u], at }   the mech was hit: the change of its speed in m/s (or the blow in newton seconds; `J` of a tape is energy
//                                               and is not looked at), and which way it was pushed, in its own frame. at: 'head' throws the head back
//   { e: 'land', dv | Ns }                      a blow of its own arrived         { e: 'lost', part: 'handR' }   that arm is gone: the glove hangs, its light
//                                               is out. Not needed when the pose leaves the arm out from then on, as helm.shown() does
//   { e: 'down', dir: [f, l] }  { e: 'up', seconds }                              it lies there; it gets up again. Or pilot.leans(q, dt) every picture
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { HANDSIZE, UNIT } from '../crew/sizes.js';
import { Controller, Headset } from './headset.js';

const { PI, sin, cos, abs, min, max, hypot, exp, sign } = Math, RAD = PI / 180;
const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const near = (rate, dt) => 1 - exp(-rate * dt), wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

// The body the language was made for. Every mech is brought to its size first, then to that of a pilot
const MAN = { hip: 0.905, reach: 0.62, shoulder: 0.2, chest: 1.3 };
// Where the shoulders of somebody without any would be, from the middle of the body, and how far a glove goes for a metre of arm
const SHOULDER = [0.115, 0.165, -0.05], REACH = 0.76, BOX = 0.26;        // BOX: metres a pilot goes from its mark
const SIDES = { L: 1, R: -1 };

// How somebody does it. w: how quick the body is, z: how little it swings on, sway: how much of a lean and a turn is seen, hop, bob, breath
const MANNERS = {
  easy:   { w: 25, z: 0.72, sway: 1.00, hop: 1.0, squash: 1.0, bob: 0.007, hz: 1.2, loose: 0.10 },
  bouncy: { w: 27, z: 0.52, sway: 1.08, hop: 1.5, squash: 1.5, bob: 0.015, hz: 2.2, loose: 0.12 },
  dreamy: { w: 21, z: 0.66, sway: 1.05, hop: 0.9, squash: 0.9, bob: 0.013, hz: 0.7, loose: 0.24 },
  lively: { w: 32, z: 0.62, sway: 1.15, hop: 1.2, squash: 1.1, bob: 0.007, hz: 1.9, loose: 0.08 },
  grand:  { w: 21, z: 0.86, sway: 0.85, hop: 0.7, squash: 0.6, bob: 0.006, hz: 0.8, loose: 0.04 },
};

// ---- small tools

// several numbers on springs at once
class Springs {
  constructor(n) { this.x = new Float64Array(n); this.v = new Float64Array(n); }
  to(i, goal, w, z, dt) {
    const steps = max(1, Math.ceil(dt / 0.004)), e = dt / steps;
    for (let k = 0; k < steps; k++) { this.v[i] += ((goal - this.x[i]) * w * w - 2 * z * w * this.v[i]) * e; this.x[i] += this.v[i] * e; }
    return this.x[i];
  }
}
// Quiet when somebody holds still, out of the way when they hit: the faster it goes, the less is smoothed
class Calm {
  constructor() { this.x = null; this.v = [0, 0, 0]; }
  to(goal, dt) {
    if (!this.x) { this.x = goal.slice(); return this.x; }
    const e = max(dt, 1e-4);
    for (let i = 0; i < 3; i++) this.v[i] += ((goal[i] - this.x[i]) / e - this.v[i]) * near(40, dt);
    const k = near(2 * PI * (4.5 + 5 * hypot(...this.v)), dt);
    for (let i = 0; i < 3; i++) this.x[i] += (goal[i] - this.x[i]) * k;
    return this.x;
  }
}
const turned = ([f, l], yaw) => [cos(yaw) * f - sin(yaw) * l, sin(yaw) * f + cos(yaw) * l];
const flat = (h) => (Array.isArray(h) ? { at: h } : h);

/** Between two commanded poses, for a tape that has fewer of them than there are pictures. */
export function mixPose(a, b, k) {
  if (!a || !b) return b ?? a;
  const both = (x, y) => {
    if (typeof x === 'number' || typeof y === 'number') return lerp(x ?? 0, y ?? 0, k);
    if (Array.isArray(x) && Array.isArray(y)) return y.map((v, i) => both(x[i], v));
    if (x && y && typeof x === 'object' && typeof y === 'object') return Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((n) => [n, both(x[n], y[n])]));
    return k < 0.5 ? x ?? y : y ?? x;
  };
  const p = both(a, b);
  if (a.yaw != null && b.yaw != null) p.yaw = a.yaw + wrap(b.yaw - a.yaw) * k;
  return p;
}

// Of everything that is on a link, the place farthest from there, m: the end of an arm whose hand nobody has named
function farthest(items, link, from) {
  let best = null, most = 0;
  for (const { mesh } of items.filter((i) => i.link === link && typeof i.mesh?.v === 'string')) { const v = new Float32Array(Uint8Array.from(atob(mesh.v), (c) => c.charCodeAt(0)).buffer); for (let i = 0; i + 2 < v.length; i += 3) { const d = hypot(v[i] / 1000 - from[0], v[i + 1] / 1000 - from[1], v[i + 2] / 1000 - from[2]); if (d > most) { most = d; best = [v[i] / 1000, v[i + 1] / 1000, v[i + 2] / 1000]; } } }
  return best;
}

/** From the wishes of a mech (mech.want of sim/mech: places in the box, radians) and the frame they were made in ({ x, y, yaw, z }) to a POSE. */
export function poseOf(want, base, { neck = null } = {}) {
  const own = ([x, y, z]) => [...turned([x - base.x, y - base.y], -base.yaw), z - (base.z ?? 0)], h = want?.hips ?? {}, deg = 1 / RAD;
  const many = (list) => (list ? Object.fromEntries(Object.entries(list).map(([n, w]) => [n, own(w.at)])) : undefined);
  return {
    at: [base.x, base.y], yaw: base.yaw,
    hips: { forward: h.forward ?? 0, left: h.left ?? 0, height: h.height ?? 0, bend: (h.bend ?? 0) * deg, lean: -(h.lean ?? 0) * deg, turn: (h.turn ?? 0) * deg },
    ...(neck ? { head: { turn: neck } } : {}), hands: many(want?.hands), feet: many(want?.feet), go: want?.go ? [...want.go.v, want.go.w] : undefined,
  };
}

// Where the arms of a mech begin and end, when the head of its tape does not say (tapes before 26 Dec 2026): read off its links and the names it gives its limbs
export function bodyOf({ links = [], items = [], mech = {}, mass = 24 }) {
  if (mech.facts) return mech.facts;
  const at = (l) => l.at.map((x) => x / 1000), index = new Map(links.map((l, i) => [l.id, i])), up = (id) => { const out = []; for (let i = index.get(id) ?? 0; i > 0; i = links[i].parent) out.unshift(i); return out; };
  const all = Object.entries({ ...mech.hands, ...mech.feet }).map(([name, h]) => ({ name, said: h?.at, chain: up(h?.link ?? h) })).filter((l) => l.chain.length > 1), shared = (l, i) => all.some((x) => x !== l && x.chain.includes(i));
  for (const l of all) {
    l.own = l.chain.filter((i) => !shared(l, i)); const p = l.own.map((i) => at(links[i])), a = p.at(-1), b = p.at(-2) ?? a; l.root = p[0]; l.end = l.said ? l.said.map((x) => x / 1000) : farthest(items, l.own.at(-1), l.root) ?? a.map((x, k) => x + 0.5 * (x - b[k]));
    l.reach = [...p.slice(1), l.end].reduce((s, q, k) => s + hypot(...q.map((x, c) => x - p[k][c])), 0);
  }
  const legs = all.filter((l) => l.own.length && mech.feet?.[l.name]), arms = all.filter((l) => l.own.length && mech.hands?.[l.name]), ends = (l) => ({ links: l.own.map((i) => links[i].id), at: l.end });
  return {
    mass, k: legs.length ? max(...legs.map((l) => l.root[2])) / MAN.hip : arms.length ? max(...arms.map((l) => l.reach)) / MAN.reach : null, trunk: links[arms[0] ? links[arms[0].own[0]].parent : 0]?.id, legs: legs.map((l) => l.name),
    feet: Object.fromEntries(legs.map((l) => [l.name, ends(l)])), hands: Object.fromEntries(arms.map((l) => [l.name, { shoulder: l.root, reach: l.reach, ...ends(l) }])),
  };
}

/**
 * What a mech does, as a POSE: where its hands and its feet are on the tape and how its trunk stands. The program orders less than that: it names a place on the other
 * one, and the body computer winds up, turns the trunk into it, throws the arm and takes it back. Whoever stands at the ring makes all of it, LEAD s before the mech.
 *   const moves = new Moves(tape, side, model); pilot.command(moves.at(t, told.pose), t)
 */
export class Moves {
  static LEAD = 0.1;
  constructor(tape, side, model) {
    this.facts = bodyOf(model); const { links = [] } = model, body = (i) => `${side}:${links[i]?.id}`, index = new Map(links.map((l, i) => [l.id, i])), mm = (l) => l.at.map((x) => x / 1000);
    this.tape = tape; this.o = new Float64Array(7); this.q = new Quaternion(); this.trunk = body(index.get(this.facts.trunk) ?? 0);
    const limb = ([name, h]) => { const c = (h.links ?? []).map((id) => index.get(id)), root = links[c[0]]; return !root || c.includes(undefined) ? null : { name, h, end: body(c.at(-1)), from: body(max(0, root.parent)), root: mm(root), mid: c.slice(1).map((i) => [body(i), mm(links[i])]) }; };
    this.hands = Object.entries(this.facts.hands ?? {}).map(limb).filter(Boolean); this.feet = Object.entries(this.facts.feet ?? {}).map(limb).filter(Boolean);
    this.rest = null;
  }

  // a point of a link, m in the machine at rest → in the box
  point(name, at, t) { const { o } = this; return this.tape.pose(name, t, o) ? V(...at).applyQuaternion(this.q.set(o[3], o[4], o[5], o[6])).add(_u.set(o[0], o[1], o[2])) : null; }

  at(time, order = null) {
    const { tape, o, facts } = this, t = min(time + Moves.LEAD, max(0, tape.until - 0.02)), k = facts.k || 1; this.rest ??= { up: this.high(0), feet: this.feet.map((f) => this.point(f.end, f.h.at, 0)?.z ?? 0) };
    if (!tape.pose(this.trunk, t, o)) return order;                                              // nothing left to follow
    const [x, y] = o, up = V(0, 0, 1).applyQuaternion(this.q.set(o[3], o[4], o[5], o[6])), ahead = V(1, 0, 0).applyQuaternion(this.q), looks = Math.atan2(ahead.y, ahead.x), yaw = order?.yaw ?? looks, own = (v) => { const [f, l] = turned([v.x, v.y], -yaw); return [f, l, v.z]; };
    const [f, l, u] = own(up), stands = u > 0.35, tilt = (x) => clamp(Math.atan2(x, max(u, 0.2)) / RAD, -50, 50), height = this.rest.up === null ? 0 : (this.high(t) ?? this.rest.up) - this.rest.up;
    const pose = { ...order, yaw, hips: { ...order?.hips, height, turn: stands ? wrap(looks - yaw) / RAD : 0, bend: tilt(f), lean: tilt(l) }, spine: undefined, hands: {}, feet: {} };
    for (const { name, h, end, from, root, mid } of this.hands) {
      const S = this.point(from, root, t), H = this.point(end, h.at, t); if (!S || !H) continue;      // it has come off
      const rel = own(H.sub(S)); let elbow = 20, far = 0.06 * h.reach; const d = V(...rel).normalize();
      for (const [link, at] of mid) { const e = this.point(link, at, t); if (!e) continue; const p = V(...own(e.sub(S))); p.addScaledVector(d, -p.dot(d)); if (p.length() > far) { far = p.length(); elbow = Math.atan2(p.y * (h.shoulder[1] < 0 || /R$/.test(name) ? -1 : 1), -p.z) / RAD; } }
      const duck = (height / k) * 0.95 * (h.reach / MAN.reach) / REACH;                               // the gloves go down with the body
      pose.hands[name] = { ...flat(order?.hands?.[name]), at: [h.shoulder[0] + rel[0], h.shoulder[1] + rel[1], h.shoulder[2] + rel[2] + duck], elbow };
    }
    this.feet.forEach(({ name, h, end }, i) => { const p = this.point(end, h.at, t); if (p) pose.feet[name] = [...turned([p.x - x, p.y - y], -yaw), stands ? p.z - this.rest.feet[i] : 0]; });
    return pose;
  }

  // How the trunk stood when the bell rang: whoever comes in while the mech lies there has to see that it lies (Pilot, leans)
  stood() { return this.tape.pose(this.trunk, 0, this.o) ? this.q.fromArray(this.o, 3) : null; }

  // the shoulders, or the middle of what has none, over the floor
  high(t) { const [h] = this.hands, p = h ? this.point(h.from, h.root, t) : this.point(this.trunk, [0, 0, 0], t); return p?.z ?? null; }
}

// one matrix on its way to another, without going flat on it
const _p = [V(), V()], _r = [new Quaternion(), new Quaternion()], _s = [V(), V()];
function blend(a, b, k) { if (k <= 0) return a; a.decompose(_p[0], _r[0], _s[0]); b.decompose(_p[1], _r[1], _s[1]); return a.compose(_p[0].lerp(_p[1], k), _r[0].slerp(_r[1], k), _s[0].lerp(_s[1], k)); }

const _a = V(), _b = V(), _c = V(), _x = V(), _y = V(), _z = V(), _m = new Matrix4(), _q = new Quaternion(), _there = new Matrix4(), _back = new Matrix4(), _u = V(), _w = V();      // _u and _w: for what glove() calls, its own are in use
// What a glove takes with it, seen from the middle of its fist: so far along the bar towards the thumb, so far the way the knuckles go, how thick (m).
// 0: the fist itself
const BULK = [[0, 0, 0], [0.056, 0, 0.021], [-0.064, 0, 0.020], [0.034, 0.054, 0.012], [-0.034, 0.054, 0.012]];

export class Pilot {
  // seconds from mood(…) until the glass is before the eyes, on the forehead, or in the hand. The glove needs 0.26 more to get back to its place
  static WEARS = { down: 0.54, up: 0.54, off: 0.86 };

  constructor(worker, { mech = {}, mark = [0, 0, 0], high = 1.08, colour = null, glow = null, yaw = 0, clear = 0.75, homing = 0.85 } = {}) {
    Object.assign(this, { worker, crew: worker.crew, figure: worker.figure, high, clear, homing, facing: [cos(yaw), sin(yaw)], aside: 0 });
    this.mark = V(...mark);
    this.manner = MANNERS[worker.figure.look?.manner] ?? MANNERS.easy;
    this.gear = new Group(); this.gear.name = 'pilot'; this.crew.group.add(this.gear);
    this.learn(mech);
    this.colour = colour ?? worker.figure.look?.color ?? '#c8402a';
    this.headset = null; this.controllers = null;
    this.ready = worker.figure.ready.then(() => {
      if (this.gone) return;
      this.headset = new Headset(this.figure.body, { colour, glow });
      const o = { colour: this.colour, glow: `#${this.headset.glow.getHexString()}` };
      this.controllers = { R: new Controller(o), L: new Controller(o) };
      this.gear.add(this.headset.group, this.controllers.R.group, this.controllers.L.group);
    });
    this.body = new Springs(8);                                    // forward, left, up, yaw, pitch, roll, squash, the frame's yaw
    this.jolt = new Springs(6);                                    // the same six, from being hit
    this.off = [0, 0]; this.wasAt = null; this.pace = [0, 0]; this.walked = 0; this.stepped = 0;
    this.hands = Object.fromEntries(['R', 'L'].map((s) => [s, { calm: new Calm(), q: new Quaternion(), from: null, name: null, since: 9, idle: 0, speed: 0, press: 0, was: null, at: V(), v: V(), seen: V(), given: null, trail: V() }]));
    Object.assign(this, { clock: 0, noise: 0, flinch: 0, breath: 0, effort: 0, glee: 0, fallen: null, lost: {}, look: null, own: 1, name: 'stare', since: 0, on: null, yaw: yaw, words: null });
    this.body.x[7] = yaw; this.away = 0; this.mechYaw = null;             // away: how far it is turned from the box
    this.wearing = 'up'; this.act = null; this.hang = 0; this.up = 1;
    this.lies = new Matrix4(); this.hangs = new Matrix4(); this.held = null;
    this.pose = {};
    worker.pilot = this;                                           // from here on crew/worker.js leaves this one to us
    this.figure.put(this.mark.clone().setZ(this.mark.z + high));
  }

  learn({ hip = MAN.hip, k = null, hands = null, legs = null, mass = 58 } = {}) {
    this.k = k ?? hip / MAN.hip; this.mass = mass;
    const std = (s) => ({ shoulder: [0, s * MAN.shoulder * this.k, MAN.chest * this.k], reach: MAN.reach * this.k });
    this.arms = hands ?? { handL: std(1), handR: std(-1) };
    this.legs = (legs ?? ['footL', 'footR']).map((l) => l.name ?? l);
    this.busy = Object.fromEntries(Object.keys(this.arms).map((n) => [n, { was: null, v: 0 }]));
    // which glove does which arm: by its shoulder, or by its name where all sit on one post in the middle. A lone one is for the right glove
    const names = Object.keys(this.arms), of = (n) => { const y = this.arms[n].shoulder[1], end = this.arms[n].at?.[1] ?? 0; return abs(y) > 0.02 * (this.arms[n].reach || 1) ? sign(y) : names.length < 2 ? -1 : /R$/.test(n) ? -1 : /L$/.test(n) ? 1 : sign(end) || -1; };
    this.sides = Object.fromEntries(names.map((n) => [n, of(n)]));
  }

  command(pose, t = null) { this.pose = pose ?? {}; this.told = t; }

  // now: at once, for whoever comes in the middle of a fight. The headset is down already
  mood(name, { at = null, say = null, seconds = 4, now = false } = {}) {
    if (name !== this.name) { this.name = name; this.since = 0; }
    this.on = at ? (at.isVector3 ? at : V(...at)) : name === 'fight' ? null : this.on;
    this.wear(name === 'fight' ? 'down' : name === 'lost' ? 'off' : 'up');
    if (now && name === 'fight') { Object.assign(this, { act: null, wearing: 'down', up: 0, own: 0, held: null, hang: 0, fallen: null }); if (this.headset) this.headset.off = 0; }
    if (say) this.worker.say(say, { seconds });
    if (name === 'won') this.figure.glad = 1;
    if (name !== 'fight' && this.fallen && !this.fallen.rise) this.event({ e: 'up', seconds: 0.8 });      // the fight is over while the mech lies there: its pilot gets up, not in one jump
  }

  event(ev) {
    const { jolt } = this, dv = ev.dv ?? (ev.Ns ?? 0) / this.mass, a = clamp(dv / 1.5, 0, 1.25);
    switch (ev.e) {
      case 'hit': {
        const [f, l, u = 0] = ev.dir ?? [-1, 0, 0], n = hypot(f, l, u) || 1, high = ev.at === 'head' ? 1.3 : 0.8;
        jolt.v[0] += (f / n) * a * 2.2; jolt.v[1] += (l / n) * a * 2.2; jolt.v[2] += ((u / n) * 1.1 - 0.12) * a;
        jolt.v[4] += -(f / n) * a * 8.5 * high; jolt.v[5] += -(l / n) * a * 9 * high; jolt.v[3] += (l / n) * a * 5 * (ev.at === 'head' ? 1 : 0.4);
        this.figure.sqv -= a * 2.2 * this.manner.squash;
        this.noise = max(this.noise, clamp(a * 1.35, 0, 1.2)); this.flinch = max(this.flinch, a < 0.12 ? 0 : 0.12 + 0.24 * a);
        if (a > 0.3) this.figure.wide = max(this.figure.wide, 0.5 + 0.5 * a);
        this.effort = 0;
        break;
      }
      case 'land': this.buzz = max(this.buzz ?? 0, clamp(a + 0.25)); if (a > 0.45) this.glee = max(this.glee, a); break;
      case 'lost': this.lost[ev.part] = true; break;
      case 'down': { const [f, l] = ev.dir ?? [-1, 0], n = hypot(f, l) || 1; this.fallen = { t: 0, f: f / n, l: l / n, rise: null }; this.noise = 1.1; this.flinch = 0.35; break; }
      case 'up': if (this.fallen) this.fallen.rise = { t: 0, long: ev.seconds ?? 1.1 }; break;
      default:
    }
  }

  /**
   * Is it on its feet? For tapes that say nothing about falls: q = how the trunk of the mech is turned in the box just now (a Quaternion or [x, y, z, w]),
   * every picture, the first time while it stands. Its pilot goes over with it (event 'down') and stands again (event 'up') by itself then.
   */
  leans(quat) {
    const q = quat.isQuaternion ? quat : _q.set(...quat), l = this.lean ??= { rest: q.clone().invert(), up: V(), way: V(), yaw: 0, over: 0, stands: 0, t: this.clock }, now = _q.copy(q).multiply(l.rest), dt = min(0.1, this.clock - l.t); l.t = this.clock;
    const up = l.up.set(0, 0, 1).applyQuaternion(now), way = l.way.set(...this.facing, 0).applyQuaternion(now);
    if (up.z > 0.8) l.yaw = Math.atan2(way.y, way.x);
    l.over = up.z < 0.55 ? l.over + dt : 0; l.stands = up.z > 0.82 ? l.stands + dt : 0;
    if (!this.fallen && l.over > 0.08 && this.name === 'fight') this.event({ e: 'down', dir: turned([up.x, up.y], -l.yaw) });
    else if (this.fallen && !this.fallen.rise && l.stands > 0.2) this.event({ e: 'up', seconds: 0.5 });
  }

  // ---- what is asked of the mech, in numbers of a pilot -----------------------------------------------

  // Two gloves for as many arms as there are: on each side the arm that does the most. It keeps the glove for a moment, so nothing flickers
  chosen(side, dt) {
    const names = Object.keys(this.arms).filter((n) => this.sides[n] === SIDES[side]), h = this.hands[side];
    for (const n of names) {
      const at = flat(this.pose.hands?.[n])?.at, b = this.busy[n];
      if (!at) { b.v = 0; b.was = null; continue; }
      const v = b.was && dt > 0 ? hypot(...at.map((x, i) => x - b.was[i])) / dt : 0;
      b.v += (v - b.v) * near(v > b.v ? 25 : 2.2, dt); b.was = at.slice(); b.told = true;
    }
    h.since += dt;
    const best = names.reduce((a, b) => ((this.busy[b]?.v ?? 0) > (this.busy[a]?.v ?? 0) ? b : a), h.name && names.includes(h.name) ? h.name : names[0]);
    if (best !== h.name && (h.name === null || (h.since > 0.35 && this.busy[best].v > (this.busy[h.name]?.v ?? 0) * 1.4 + 0.25))) { h.name = best; h.since = 0; }
    return h.name;
  }

  // a commanded hand as seen from its shoulder, in metres of the language's own body
  hand(side, dt) {
    const s = SIDES[side], name = this.chosen(side, dt), arm = this.arms[name], order = flat(this.pose.hands?.[name]);
    if (!arm) return { rel: this.steers(s, dt), elbow: 25, roll: null, name: null };
    if (!order || this.lost[name]) return { rel: [0.06, s * 0.05, -0.50], elbow: 10, roll: null, name, gone: Boolean(this.lost[name]) || Boolean(this.busy[name]?.told) };       // the arm has come off: nothing answers any more
    const k = MAN.reach / arm.reach, rel = order.at.map((x, i) => (x - arm.shoulder[i]) * k), far = hypot(...rel) / MAN.reach, most = 1 / max(far, 1);      // it may aim further than an arm is long
    return { far, rel: rel.map((x) => x * most), elbow: order.elbow ?? 20, roll: order.roll ?? null, grip: order.grip ?? 0, name };
  }

  // No arm on this side: that glove steers. Ahead and back it pushes and pulls, a turn is one glove before the other, and it goes along with the feet, or trembles with what
  // drives the tracks. What it switches on is a trigger, held out before it
  steers(s, dt) {
    const { k } = this, [f = 0, l = 0, w = 0] = this.pose.go ?? (this.paced ? [] : [...turned(this.pace, -this.body.x[7]).map((v) => v * k), this.pivot]), push = Math.tanh((1.6 * f) / k), turn = Math.tanh(0.9 * w), legs = this.legs.length > 0, foot = this.foot ?? 0, tool = min(1, max(0, ...Object.values(this.pose.tools ?? {}).map(abs)));
    this.stir = (this.stir ?? 0) + dt * 5 * min(1, abs(push) + abs(turn));
    const beat = legs ? foot * s * 0.10 : sin(this.stir + (s > 0 ? 0 : 1.6)) * 0.03 * min(1, abs(push) + abs(turn));
    return [0.17 + 0.17 * push - s * 0.13 * turn + 0.10 * tool, -s * 0.03 + 0.10 * Math.tanh((1.6 * l) / k), -0.04 + 0.06 * tool + beat];
  }

  // feet: how high the one in the air is, whether both are, and whether one of them kicks. A mech that walks by itself (sim/mech) is told a pace and no
  // steps, its feet stay at rest in the pose: then the steps are in time with the pace
  steps(dt) {
    const { pose, k } = this, out = { lift: 0, side: 0, air: 0, kick: 0, kicker: 0 }, given = this.legs.map((n) => [n, flat(pose.feet?.[n])?.at]).filter(([, at]) => at);
    if (given.length) {
      const high = given.map(([, at]) => max(0, at[2] / k));
      out.lift = max(...high); out.air = given.length === this.legs.length ? min(...high) : 0;
      given.forEach(([n, at], i) => {
        const s = n === 'footL' ? 1 : n === 'footR' ? -1 : sign(at[1]) || 1, kick = smooth(0.22, 0.62, high[i]) * smooth(-0.1, 0.25, hypot(at[0], at[1]) / k);
        if (high[i] === out.lift) out.side = s;
        if (kick > out.kick) { out.kick = kick; out.kicker = s; }
      });
      if (out.lift > 0.02) this.footed = 1;
    }
    this.footed = max(0, (this.footed ?? 0) - dt / 0.5);                                             // its feet have been told where to go a moment ago
    if (this.legs.length) {                                                                         // tracks, wheels and rollers: a slide, no steps
      const v = min(2.2, hypot(...this.pace) + 0.25 * abs(this.pivot ?? 0)), way = (1 - this.footed) * smooth(0.08, 0.30, v);
      this.walked += v > 0.06 ? dt * (1.5 + 0.9 * v) * PI : 0;
      const lift = abs(sin(this.walked)) * 0.11 * min(1, 0.45 + v) * way;
      if (lift > out.lift) { out.lift = lift; out.side = sign(sin(this.walked)) || 1; }
    }
    this.foot = out.side * clamp(out.lift / 0.1);
    return out;
  }

  // Whoever stands at the ring can't walk along: a step is a slide that way, and then it comes back to its mark
  slide(dt) {
    const { pose, k } = this;
    let v = [0, 0];
    if (pose.go) this.paced = true;                                      // a pace is what was commanded. `at` of a real mech is where it got to, shoves and all
    if (this.paced) v = turned([(pose.go?.[0] ?? 0) / k, (pose.go?.[1] ?? 0) / k], this.body.x[7]);
    else if (pose.at) {
      if (this.wasAt && dt > 0) { v = [(pose.at[0] - this.wasAt[0]) / dt / k, (pose.at[1] - this.wasAt[1]) / dt / k]; if (hypot(...v) > 6) v = [0, 0]; v = turned(v, this.body.x[7] - (pose.yaw ?? 0)); }      // forward for the mech is forward for whoever drives it
      this.wasAt = pose.at.slice();
    }
    for (const i of [0, 1]) {
      this.pace[i] += (v[i] - this.pace[i]) * near(16, dt);
      this.off[i] += (this.pace[i] * 0.95 - this.off[i] * lerp(1.3, 1.9, min(1, hypot(...this.pace) * 2))) * dt;      // quick to go, and back again without anybody noticing
    }
    const far = hypot(...this.off), soft = far > 1e-5 ? BOX * Math.tanh(far / BOX) / far : 1;
    // towards the box only a hand's length, or its gloves would stand at the glass when it hits
    const [fx, fy] = this.facing, out = [this.off[0] * soft, this.off[1] * soft], ahead = out[0] * fx + out[1] * fy, less = ahead > 0 ? ahead - 0.12 * Math.tanh(ahead / 0.12) : 0;
    return [out[0] - fx * less, out[1] - fy * less];
  }

  // Everything the body is to do, from the pose
  asked(dt) {
    const { pose, manner } = this, { forward = 0, left = 0, height = 0, bend = 0, lean = 0, turn = 0 } = pose.hips ?? {}, sp = pose.spine ?? {}, head = pose.head ?? {}, k = this.k;
    const low = max(height, -0.5 * MAN.hip * k);                                                       // it may be told to duck deeper than its knees go (sim/mech/ground.js: half its hips)
    const trunk = turn + (sp.twist ?? 0), faces = trunk + (head.turn ?? -trunk * 0.85), step = this.steps(dt), way = manner.sway;
    const kick = step.kick, lift = step.lift - step.air;
    return {
      f: (forward / k) * 1.25 + kick * 0.05, l: (left / k) * 1.25, u: (low / k) * 0.95 + step.air * 1.0 + kick * 0.10 * manner.hop + min(0.10, lift * 0.55) * manner.hop * (1 - kick),
      yaw: (lerp(0.60, 1, kick) * trunk + lerp(0.40, 0, kick) * faces) * RAD * lerp(way, 1, 0.5),
      pitch: -(0.62 * (bend + (sp.bend ?? 0)) + 0.55 * (head.nod ?? 0)) * RAD * way + kick * 0.30,
      roll: -(lean + (sp.lean ?? 0) + 0.4 * (head.tilt ?? 0)) * RAD * 0.95 * way + kick * step.kicker * 0.22 - (1 - kick) * step.side * min(0.05, lift * 0.5) * manner.hop,
      sq: clamp((low / k) * 0.55, -0.20, 0.06) * manner.squash * 0.9 + clamp(step.air * 0.3, 0, 0.06), step, faces: faces * RAD, trunk: trunk * RAD,
    };
  }

  // ---- every picture ---------------------------------------------------------------------------------

  step(dt) {
    const { figure: f, body: b, jolt: j, manner } = this, { x } = b;
    dt = min(dt, 0.1);
    this.gear.visible = true;                                      // whoever hides the gloves for one picture hides this with them
    this.dt = dt; this.clock += dt; this.since += dt; f.time += dt;
    for (const [n, rate] of [['noise', 2.6], ['flinch', 1], ['breath', 1], ['glee', 0.7], ['buzz', 4]]) this[n] = max(0, (this[n] ?? 0) - dt * rate);
    const mine = this.name === 'fight' ? 0 : 1;
    this.own += (mine - this.own) * near(7, dt); if (abs(mine - this.own) < 0.002) this.own = mine;

    // the frame: it turns as the mech is told to turn, all the way round
    // and then comes back to the box: both mechs face each other all the time, and so do the two who drive them
    const told = this.pose.yaw ?? this.mechYaw ?? this.yaw;
    const round = this.paced ? (this.pose.go?.[2] ?? 0) * dt : wrap(told - (this.mechYaw ?? told)); this.pivot = dt > 0 ? round / dt : 0;
    this.away = wrap(this.away + round) * exp(-this.homing * dt); this.mechYaw = told;
    x[7] += wrap(this.yaw + this.away - x[7]) * near(16, dt);
    const at = this.slid = this.slide(dt), ask = this.asked(dt), bear = this.bears(), own = this.own, w = manner.w, z = manner.z;
    this.fall(ask, dt);
    const mix = (n) => lerp(ask[n], bear[n], own);
    b.to(0, mix('f'), w, z, dt); b.to(1, mix('l'), w, z, dt); b.to(2, mix('u'), w * 1.05, z, dt);
    b.to(3, mix('yaw'), w * 0.92, z, dt); b.to(4, mix('pitch'), w * 0.8, z, dt); b.to(5, mix('roll'), w * 0.8, z, dt); b.to(6, mix('sq'), w * 0.9, z, dt);
    for (let i = 0; i < 6; i++) j.to(i, 0, i < 3 ? 15 : 13, 0.36 + 0.2 * (z - 0.5), dt);

    // the frame of the mech, or of whatever it looks at when it is not driving
    const on = this.sees(); if (on) this.aside = wrap(Math.atan2(on.y - f.pos.y, on.x - f.pos.x) - x[7]);
    const base = this.base = x[7] + this.aside * own;
    const [dx, dy] = turned([x[0] + j.x[0] * 0.10, x[1] + j.x[1] * 0.10], base), old = _a.copy(f.pos), wasV = _b.copy(f.vel);
    // breathing, and the little bounce of somebody who is awake; hardly any of it while there is something to do
    const calm = own > 0.5 ? 1 : 0.45, bob = manner.bob * calm * (f.way.hop ? abs(sin(this.clock * manner.hz * 2.1)) * 1.4 - 0.5 : sin(this.clock * manner.hz * 2 * PI * 0.35 + f.seed));
    f.pos.set(this.mark.x + at[0] * (1 - own) + dx, this.mark.y + at[1] * (1 - own) + dy, this.mark.z + max(0.2, this.high + x[2] + j.x[2] * 0.10 + bob));
    if (dt > 0) { f.vel.lerp(_c.copy(f.pos).sub(old).divideScalar(dt), near(45, dt)); f.acc.lerp(_c.copy(f.vel).sub(wasV).divideScalar(dt), near(14, dt)); }
    const yaw = base + x[3] + j.x[3] * 0.55;
    f.yawV = dt > 0 ? clamp(wrap(yaw - f.yaw) / dt, -14, 14) : 0; f.yaw = wrap(yaw); f.pitch = x[4] + j.x[4] * 0.55; f.tilt = x[5] + j.x[5] * 0.55 - f.yawV * 0.045;
    f.spin.set(0, f.yawV, 0); f.lean.set(this.pace[0] * 0.20, this.pace[1] * 0.20, 0).multiplyScalar(1 - own).clampLength(0, 0.26);      // into the step: that is what one sees of it from afar
    f.frame();
    f.springs(dt); f.sq = clamp(f.sq, -0.12, 0.12);
    const sq = f.sq; f.sq = clamp(sq + x[6], -0.24, 0.2);                      // what is asked for comes on top of what it does by itself
    this.feels(ask, dt);
    const state = f.state(); state.smile = lerp(state.smile, -0.75, this.name === 'lost' ? f.sad : 0); state.squash = clamp(state.squash, 0.74, 1.24);
    f.body?.move(dt, state);
    f.sq = sq;

    const lane = this.worker.lanes[0], { pair } = lane;
    pair.shown = true; pair.follow(f, null); pair.step(dt);
    this.dresses(dt);
    for (const side of ['R', 'L']) this.glove(side, pair[side], dt);
    this.apart(pair);
    for (const side of ['R', 'L']) this.holds(side, pair[side], pair, dt);
    pair.settle(dt, this.worker.boil);
    if (this.headset) this.wears();
  }

  // What it looks at while it is not driving: mood(…, { at }), or else whatever worker.look(…) said last
  sees() { const w = this.worker.watch; if (this.name === 'fight') return null; return this.on ?? (w?.figure ? w.figure.pos : w?.isVector3 ? w : Array.isArray(w) ? V(...w) : w === 'camera' ? this.crew.eye : null); }

  // How it stands when nobody asks anything of the mech
  bears() {
    const t = this.clock, s = this.since, slow = 0.012 * sin(t * 1.9);
    switch (this.name) {
      case 'stare': return { f: 0.05, l: 0, u: -0.02, yaw: 0, pitch: -0.05, roll: 0.02 * sin(t * 0.8), sq: -0.03 + slow * 0.6 };
      case 'break': { const pant = 0.5 + 0.5 * sin(t * 6.4), tired = 1 - smooth(2, 12, s) * 0.7; return { f: 0, l: 0, u: -0.03 + 0.012 * pant * tired, yaw: 0, pitch: -0.02, roll: 0.03 * sin(t * 0.9), sq: 0.045 * (pant - 0.5) * tired }; }
      case 'won': { const hop = max(0, sin(t * 7.2)) * (0.45 + 0.55 * exp(-s * 0.22)); return { f: 0, l: 0, u: 0.02 + 0.13 * hop * this.manner.hop, yaw: 0.22 * sin(t * 3.6), pitch: 0.16, roll: 0.12 * sin(t * 3.6), sq: 0.05 * hop }; }
      case 'lost': return { f: 0.02, l: 0, u: -0.10 - 0.05 * smooth(0, 1.2, s), yaw: 0, pitch: -0.18, roll: 0.05, sq: -0.07 + 0.012 * sin(t * 1.5) };
      default: return { f: 0, l: 0, u: 0, yaw: 0, pitch: 0, roll: 0, sq: 0 };
    }
  }

  // The mech lies there. Its pilot has gone over with it, and heaves until it stands again
  fall(ask, dt) {
    const d = this.fallen;
    if (!d) return;
    d.t += dt;
    let up = 0;
    if (d.rise) { d.rise.t += dt; up = clamp(d.rise.t / d.rise.long); }
    const lies = smooth(0, 0.42, d.t) * (1 - smooth(0.1, 0.92, up)), t = d.t, tries = smooth(0.6, 1.0, t) * (1 - smooth(0.5, 1, up));
    const heave = this.heave = tries * max(0, sin((t - 0.6) * 4.4)) ** 1.5, side = sin((t - 0.6) * 2.2 + 0.6);
    ask.u = lerp(ask.u, -(this.high - 0.27) + 0.10 * heave, lies); ask.f = lerp(ask.f, d.f * 0.16, lies); ask.l = lerp(ask.l, d.l * 0.16 + 0.03 * side * tries, lies);
    ask.pitch = lerp(ask.pitch, -d.f * (1.15 - 0.42 * heave) + 0.10 * tries * sin(t * 9), lies); ask.roll = lerp(ask.roll, -d.l * (1.1 - 0.4 * heave) + 0.24 * side * tries, lies);
    ask.yaw = lerp(ask.yaw, 0.16 * side * tries, lies); ask.sq = lerp(ask.sq, -0.05 + 0.10 * heave, lies);
    d.lies = lies; d.tries = tries; d.side = side;
    this.effort = max(this.effort, heave);
    if (up >= 1) { this.fallen = null; this.figure.sqv += 1.2; }
  }

  // Eyes, lids and mouth. Under the headset nobody sees the eyes themselves, but the glass shows them
  feels(ask, dt) {
    const f = this.figure, { name } = this, fight = name === 'fight', strike = max(this.hands.R.speed, this.hands.L.speed);
    f.busy = fight; f.eyesOn.copy(this.sees() ?? _a.copy(f.pos).addScaledVector(f.forward, 3));
    if (fight) {
      if (strike > 3.4) this.breath = 0.13;
      this.effort = max(0, this.effort - dt * 3, smooth(2.4, 5.5, strike));
      f.sad = max(0, f.sad - dt); if (this.glee > 0.4) f.glad = max(f.glad, 0.35);
    } else if (name === 'won') { f.glad = 1; f.squint = 0; } else if (name === 'lost') { f.sad = min(1, f.sad + dt * 2); f.glad = 0; }
    f.feel(dt); f.look_(dt);
    if (!fight) return;
    // it looks where the mech is told to look, past the turn of its own body
    const k = near(20, dt);
    f.gaze[0] += (clamp((ask.faces - this.body.x[3]) * 1.3, -0.9, 0.9) - f.gaze[0]) * k; f.gaze[1] += (clamp(-f.pitch * 0.9, -0.7, 0.7) - f.gaze[1]) * k;
    f.shut = max(f.blinkT > 0 ? f.shut : 0, this.flinch > 0 ? 1 : 0);
    // a short breath out with every blow, teeth together while it lies there
    f.mouth = max(f.mouth * (1 - near(18, dt)), this.breath > 0 ? 0.62 : 0, this.flinch > 0 ? 0.75 : 0, 0.30 * (this.heave ?? 0) * (this.fallen ? 1 : 0));
  }

  // ---- the gloves ------------------------------------------------------------------------------------

  // where a glove rests when nobody drives: [forward, left, up] from the middle of the body, and which way its fingers point
  rests(side) {
    const s = SIDES[side], t = this.clock;
    switch (this.name) {
      case 'won': { const pump = sin(t * 7.2 + (s > 0 ? 0 : 0.5)); return { at: [0.06, s * (0.25 + 0.02 * pump), 0.33 + 0.045 * pump], y: [0.1, s * 0.22, 1], th: [-0.6, -s * 0.6, 0.1] }; }
      case 'lost': return side === 'R' ? { at: [0.13, -0.265, -0.15 + 0.004 * sin(t * 1.5)], y: [0.15, 0.12, -1], th: [1, 0, -0.1] } : { at: [0.05, 0.24, -0.25], y: [0.25, 0.05, -1], th: [1, 0, 0.2] };
      case 'break': return { at: [0.13, s * 0.245, -0.19 + 0.01 * sin(t * 6.4 + 0.5)], y: [0.85, -s * 0.2, -0.45], th: [0.4, 0, 1] };
      default: return { at: [0.19, s * 0.215, -0.135 + 0.006 * sin(t * 1.9 + s)], y: [0.75, -s * 0.18, 0.5], th: [-0.55, 0, 1] };
    }
  }

  // A glove goes where the hand of the mech is told to go, one to one
  glove(side, hand, dt) {
    const s = SIDES[side], h = this.hands[side], want = this.hand(side, dt), own = this.own, { base } = this;
    if (!hand.born) { hand.born = true; hand.show = 0.05; hand.showV = 0; }
    const d = this.fallen, lies = d?.lies ?? 0, rest = this.rests(side);
    // in metres of the pilot, from the middle of the body as it stands (the hand has its own way: it does not swing with the body)
    let p = [SHOULDER[0] + want.rel[0] * REACH, s * SHOULDER[1] + want.rel[1] * REACH, SHOULDER[2] + want.rel[2] * REACH], { rel } = want;
    if (p[2] < -0.24) p[2] = -0.24 - 0.17 * (1 - exp(-(-0.24 - p[2]) / 0.17));                    // no arm hangs down here
    if (lies > 0) {                                                                                // hands on the floor, one after the other, and push
      const push = d.tries * smooth(-0.2, 0.6, s * d.side), paddle = 0.10 * sin(d.t * 7 + s) * (1 - d.tries);
      const down = [d.f * 0.05 + 0.20 + paddle, s * (0.27 + 0.03 * push) + d.l * 0.1, -(this.high) + 0.13 + 0.16 * (1 - push) * d.tries + 0.20 * (1 - d.tries)];
      p = p.map((v, i) => lerp(v, down[i], lies)); rel = rel.map((v, i) => lerp(v, [0.25, 0, -0.5][i], lies));
    }
    p = p.map((v, i) => lerp(v, rest.at[i], own));
    h.seen.set(...h.calm.to(p, dt));

    // which way the fist goes: along the forearm of an arm that isn't there
    const L = 0.31, far = hypot(...rel), e = (want.elbow ?? 20) * RAD, dir = _x.set(...rel).normalize(), pole = _y.set(-0.25, s * sin(e), -cos(e));
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const half = far / 2, bow = Math.sqrt(max(0.0004, L * L - half * half)), y = _z.copy(dir).multiplyScalar(half).addScaledVector(pole, -bow).normalize();      // from the elbow to the hand
    const roll = (want.roll ?? (e > 0.8 ? 80 : 84 * smooth(0.36, 0.58, far))) * RAD, th = _a.set(-0.5, 0, 1).addScaledVector(y, 0); th.addScaledVector(y, -th.dot(y)).normalize();
    const inward = _b.crossVectors(y, th); if (inward.y * -s < 0) inward.negate();
    th.multiplyScalar(cos(roll)).addScaledVector(inward, sin(roll));
    if (own > 0) { y.lerp(_c.set(...rest.y).normalize(), own).normalize(); th.lerp(_c.set(...rest.th).normalize(), own); }

    // into the hall. While it drives the frame is the mech's; the body leans and turns inside of it
    const [wx, wy] = turned([h.seen.x, h.seen.y], base), up = this.mark.z + this.high + (own > 0 ? own * this.body.x[2] : 0) + h.seen.z;
    const o = this.slid, soft = 1 - own, at = _c.set(this.mark.x + o[0] * soft + wx, this.mark.y + o[1] * soft + wy, up);
    if (this.jolt) { const [jx, jy] = turned([this.jolt.x[0] * 0.05, this.jolt.x[1] * 0.05], base); at.x += jx; at.y += jy; }
    this.spin(y, base); this.spin(th, base);
    this.reaches(side, at, y, th);
    this.outOfBody(at, th, y, side);
    const near_ = (at.x - this.mark.x) * this.facing[0] + (at.y - this.mark.y) * this.facing[1] - (this.clear - 0.075);      // never through the glass
    h.cut = max(0, near_);
    if (near_ > 0) { at.x -= this.facing[0] * near_; at.y -= this.facing[1] * near_; }
    if (at.z < this.mark.z + 0.075) at.z = this.mark.z + 0.075;
    h.at.copy(at);
    const X = _x.copy(th).multiplyScalar(hand.side), Z = _b.crossVectors(X, y);
    if (Z.lengthSq() < 1e-5) Z.set(0, 0, 1).applyQuaternion(h.q); Z.normalize(); X.crossVectors(y, Z);
    _q.setFromRotationMatrix(_m.makeBasis(X, y, Z));
    if (h.was === null) h.q.copy(_q); else h.q.slerp(_q, near(34, dt));
    h.want = want;
  }

  spin(v, yaw) { const { x, y } = v; v.x = cos(yaw) * x - sin(yaw) * y; v.y = sin(yaw) * x + cos(yaw) * y; return v; }

  // Out of the body and off the headset, softly: a glove that is sent through them goes round. Not only the fist needs room but also what it holds,
  // both ends of the controller and its bow. Bodies are round, a headset is a box, wherever it is on the head just now
  outOfBody(at, th, y, side) {
    const f = this.figure; if (!f.body) return;                                      // still being made
    const u = UNIT * (f.look?.size ?? 1), set = this.headset, fit = set?.fit, takes = this.act?.side === side ? this.act.w ?? 0 : 0;
    const shove = (cx, cy, cz, ax, ay, az, power) => {
      for (const [t, k, r] of BULK) {
        const pad = r ? r / u : lerp(2.5, 1.7, takes), rx = ax + pad, ry = ay + pad * 0.9, rz = az + pad;
        _u.copy(at).addScaledVector(th, t).addScaledVector(y, k).applyMatrix4(_back); _u.x -= cx; _u.y -= cy; _u.z -= cz;
        const d = (abs(_u.x / rx) ** power + abs(_u.y / ry) ** power + abs(_u.z / rz) ** power) ** (1 / power);
        if (d > 1.3) continue;
        const m = 0.055, out = 1 + m * Math.log(1 + exp((d - 1) / m)), e = out / max(d, 0.05) - 1;
        at.addScaledVector(_w.setFromMatrixColumn(_there, 0), _u.x * e).addScaledVector(_w.setFromMatrixColumn(_there, 1), _u.y * e).addScaledVector(_w.setFromMatrixColumn(_there, 2), _u.z * e);
      }
    };
    Headset.frame(f, fit?.yc ?? 0, _there); _back.copy(_there).invert();
    if (!fit) return shove(0, 0, 0, 7, 7, 7, 2);
    const { plan, zc } = fit, wide = fit.reach(PI / 2), deep = (fit.reach(0) + fit.reach(PI)) / 2;
    const tall = (min(plan.top, 8) - plan.bottom) / 2;
    shove(0, (min(plan.top, 8) + plan.bottom) / 2, zc, wide, tall, deep, clamp(2 + 2.5 * (tall / wide - 1), 2, 3.4));      // a ball is a ball, but who is tall and slim is a column: its lower edge stands out of an egg
    if (set.off > 0) return;
    set.boxAt(this.up, _m); _there.multiply(_m); _back.copy(_there).invert();
    const back = fit.axis + fit.R - 1.5, front = fit.axis + fit.R + fit.front + 0.3;
    shove(0, fit.yc, (back + front) / 2, fit.w + 0.1, fit.h + 0.1, (front - back) / 2, 4);
  }

  // two gloves need some room between them
  apart() {
    const { R, L } = this.hands, d = _a.copy(R.at).sub(L.at), far = d.length(), room = 0.122;
    if (far >= room || far < 1e-4) return;
    d.multiplyScalar((room - far) / far / 2); R.at.add(d); L.at.sub(d);
  }

  holds(side, hand, pair, dt) {
    const h = this.hands[side], old = _a.copy(hand.p);
    hand.on = true; hand.stick = 1; hand.still = true; hand.touch = 1;
    hand.q.copy(h.q); hand.p.set(0, 0, 0); hand.grip(_b); hand.p.copy(h.at).sub(_b);
    if (h.was === null) { h.was = V(); old.copy(hand.p); }
    _c.copy(hand.p).sub(old).divideScalar(max(dt, 0.004)); if (dt > 0) hand.v.lerp(_c, near(40, dt));
    h.speed = hand.v.distanceTo(this.figure.vel); hand.fast = clamp((h.speed - 3) * 0.028, 0, 0.10);
    const strike = max(h.want?.grip >= 0.9 && this.name === 'fight' ? 0.8 : 0, smooth(1.6, 3.6, h.speed), ...Object.values(this.pose.tools ?? {}).map((x) => (side === 'R' ? abs(x) : 0)));
    h.press += (strike - h.press) * near(strike > h.press ? 40 : 10, dt);
    const open = this.act?.side === side ? this.act.open ?? 0 : 0;
    pair.fingers(hand, { pose: open > 0.5 ? 'flat' : 'grip', thick: 0.0115, trigger: open > 0.5 ? 0 : 0.5 - 0.42 * h.press }, 1.6, dt, true);
    this.controllers?.[side].place(hand, h.press, h.want?.gone ? 0.06 : 0.55 + 1.5 * h.press + 1.2 * (this.buzz ?? 0), side === 'R' ? this.hang : 0);
  }

  // ---- the headset -----------------------------------------------------------------------------------

  // down, up on the forehead, or off in one hand. A glove does it
  wear(to) { if (to === this.wearing && !this.act) return; if (this.act?.to === to) return; this.act = { side: 'R', from: this.act?.to ?? this.wearing, to, t: 0, start: this.up, open: 0 }; }

  dresses(dt) {
    const a = this.act, set = this.headset;
    if (!set) return;
    if (!a) return;
    a.t += dt;
    const REACHES = 0.24, CARRY = Pilot.WEARS[a.to] - REACHES, BACK = 0.26, t = a.t;
    a.w = t < REACHES ? smooth(0, REACHES, t) : t < REACHES + CARRY ? 1 : a.to === 'off' ? 1 - smooth(0, CARRY, t - REACHES) : 1 - smooth(0, BACK, t - REACHES - CARRY);
    const k = smooth(REACHES, REACHES + CARRY, t);
    if (a.to === 'off') {
      a.open = t > REACHES * 0.6 ? 1 : 0;
      this.up = lerp(a.start, max(0.55, a.start), smooth(REACHES, REACHES + 0.2, t));
      if (t > REACHES + 0.1 && !a.taken) { a.taken = true; this.takeOff(); }
      if (a.taken) a.w = 1 - smooth(REACHES + 0.1, REACHES + CARRY, t);
      if (t > REACHES + CARRY) { this.wearing = 'off'; a.done = true; a.open = 0; }
    } else {
      if (a.from === 'off') { a.open = t < REACHES + CARRY ? 1 : 0; set.off = 1 - smooth(REACHES * 0.5, REACHES + CARRY * 0.7, t); }
      this.up = lerp(a.start, a.to === 'up' ? 1 : 0, k);
      if (t > REACHES + CARRY + BACK) { this.wearing = a.to; this.up = a.to === 'up' ? 1 : 0; set.off = 0; this.held = null; a.done = true; }
    }
    this.hang += ((a.open && !a.done) || (a.done && a.to === 'off') ? 1 : -1) * dt / 0.18; this.hang = clamp(this.hang);
    if (a.done && a.to !== 'off') this.act = null;
    if (a.done && a.to === 'off') a.w = 0;
  }

  // from here on the headset hangs on the glove, just as it is
  takeOff() {
    const set = this.headset, hand = this.worker.lanes[0].pair.R;
    set.off = 1; this.held = 0;
    _m.compose(hand.p, hand.q, _a.set(1, 1, 1)).invert(); this.lies.copy(_m).multiply(set.group.matrix);
  }

  // At its side it hangs on the glove by one of its arms, the glass to the front, the far end lower
  carries() {
    this.held += this.dt; if (this.name === 'lost') this.up *= exp(-7 * this.dt);          // its arms slide in again
    const set = this.headset, { base } = this, u = UNIT * (this.figure.look?.size ?? 1), down = 0.42, roll = 0.42 + 0.02 * sin(this.clock * 1.7);
    const z = this.spin(_a.set(cos(down), 0, -sin(down)), base), x = this.spin(_b.set(0, cos(roll), sin(roll)), base); x.addScaledVector(z, -x.dot(z)).normalize();
    this.hangs.makeBasis(x, _c.crossVectors(z, x), z).scale(_x.set(u, u, u)).setPosition(this.hands.R.at).multiply(_m.makeTranslation(-set.handle.x, -set.handle.y, -set.handle.z));
  }

  // While the glove goes from the corner of the headset back to its arm, the headset gives way to the side, or its rim would go through the fingers
  round(held, room) {
    const e = held.elements, h = this.hands.R.at, x = _a.set(e[0], e[1], e[2]), side = x.x * (e[12] - h.x) + x.y * (e[13] - h.y) + x.z * (e[14] - h.z);
    x.setLength(side < 0 ? -room : room); e[12] += x.x; e[13] += x.y; e[14] += x.z; return held;
  }

  // the glove at the corner of the headset while it moves it
  reaches(side, at, y, th) {
    const a = this.act, set = this.headset;
    if (!a || !set || a.side !== side || !(a.w > 0)) return;
    set.boxAt(this.up, _m); _u.copy(set.grab).applyMatrix4(_m); Headset.frame(this.figure, set.fit.yc, _m); _u.applyMatrix4(_m);
    const f = this.figure;
    _u.addScaledVector(f.right, 0.030).addScaledVector(f.up, -0.026);
    at.lerp(_u, a.w);
    y.lerp(_w.copy(f.up).addScaledVector(f.right, -0.25).addScaledVector(f.forward, 0.2).normalize(), a.w).normalize(); th.lerp(_w.copy(f.forward).multiplyScalar(-1).addScaledVector(f.right, -0.2), a.w).normalize();
  }

  wears() {
    const set = this.headset, f = this.figure, u = set.uniforms;
    set.up = this.up;
    if (this.held != null && set.off > 0) { this.carries(); const hand = this.worker.lanes[0].pair.R; _m.compose(hand.p, hand.q, _a.set(1, 1, 1)); set.held.copy(_m).multiply(this.lies); this.round(blend(set.held, this.hangs, smooth(0.05, 0.55, this.held)), 0.0135 * set.fit.w * exp(-(((this.held - 0.22) / 0.08) ** 2))); }
    set.place(f, this.dt);
    const there = 1 - smooth(0.15, 0.5, max(this.up, set.off));
    u.uShutting.value = f.shut; u.uOpenWide.value = clamp(f.wide); u.uTight.value = clamp(this.effort * 0.9); u.uLook.value.x = f.gaze[0]; u.uLook.value.y = f.gaze[1];
    u.uNoise.value = this.noise; u.uClock.value = this.clock; u.uThin.value = 1 - there; u.uOn.value = lerp(0.45, 1, there) * (1 + 0.5 * (this.buzz ?? 0));
  }

  // ---- for a camera -----------------------------------------------------------------------------------

  /** Between the eyes, whether the headset is before them or not. */
  eye(out = V()) {
    const { figure: f } = this, fit = this.headset?.fit;
    return fit ? out.set(0, fit.yc, fit.axis + fit.R).applyMatrix4(Headset.frame(f, fit.yc, _m)) : out.copy(f.pos).addScaledVector(f.forward, 0.16);
  }

  /** The corners of the headset, wherever it is: before the eyes, on the forehead, in a hand. */
  glass(out = []) {
    const set = this.headset; if (!set) return out;
    const { w, h, yc, axis, R, front } = set.fit; _m.multiplyMatrices(set.group.matrix, set.box.matrix); for (const x of [-w, w]) for (const y of [-h, h]) out.push(V(x, yc + y, axis + R + front * 0.6).applyMatrix4(_m));
    return out;
  }

  /** Points round everything of it that must not be cut off: body, headset wherever it is, both gloves with what they hold. */
  outline(out = []) {
    const { figure: f } = this, r = f.radius ?? 0.19;
    for (const u of [-1, 1]) for (const s of [-1, 1]) out.push(f.pos.clone().addScaledVector(f.up, u * r).addScaledVector(f.right, s * r));
    this.glass(out);
    for (const s of ['R', 'L']) for (const d of [-0.07, 0.07]) out.push(this.hands[s].at.clone().add(V(d, 0, d)), this.hands[s].at.clone().add(V(0, d, -d)));
    return out;
  }

  dispose() {
    this.gone = true; this.worker.pilot = null;
    this.headset?.dispose(); if (this.controllers) for (const c of Object.values(this.controllers)) c.dispose();
    this.gear.removeFromParent();
  }
}
