// Whatever touches the floor and can push: what carries a mech, found from its design and never asked for.
//
//   wheels, tracks, rollers and casters, on the trunk or at the ends of legs; feet; the belly; hands that are put to the floor.
//   All of them at once if it has them. Each gives points on the floor, the way it rolls there, how hard and how fast its own motor pushes it.
//
//   stands by itself      its weight is inside what it stands on and stays there: nothing is balanced, nothing is spent on it. Arms and trunk move
//                         with their weight counted (whole.js), the wheels take up what they throw about
//   stands on a line      two wheels side by side: it keeps the line of its wheels under its weight by driving (pendulum.js)
//   feet beside wheels    each foot steps when it has been left behind, and only while the rest carries
//   nothing that rolls    hands go to the floor ahead of it and pull
//
// A body on feet alone is balanced by index.js, not here. Nothing here pushes a body. What comes out are torques for joints and wheels, and throttles.
//
//   ground = new Ground(mech); ground.look(first)      after every change of the machine
//   ground.rules                                       true: this body moves by what is in here
//   ground.think(dt, want)                             240 times a second, fills mech.joints and ground.throttle
//   ground.facts   ground.state   ground.tips          interface.md, 7

import { riseTick, rowFor, startRise, takeUp } from './rise.js';
import { GRAVITY, HZ, add, sub, mul, dot, cross, normalize, clamp, matVec, matTVec } from '../world.js';
import { gains, pendulum } from './pendulum.js';
import { pose, place, reachFor } from './anatomy.js';
import { byWay } from './rise.js';
import { fell, drop } from './why.js';

const { PI, abs, min, max, sqrt, exp, hypot, cos, sin, acos, atan2, sign } = Math;
const LEVEL = 0.02;                                 // m: what is no higher than this over the lowest point of the drawing stands on the floor
const TOUCH = 0.008;                                // m: nearer to the floor than this it may push on it
const CARRY = [0, 0.12, 0.24, 0.52, 0.78, 0.9, 1];         // a hand that goes over the floor: off it straight up, up, over, above its place, close to it, down
const SLIDES = 0.08;                                // m/s from where a tread that is dragged sideways counts as sliding
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const rot2 = ([x, y], a) => [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)];
const mul2 = ([x, y], s) => [x * s, y * s];
const UP = [0, 0, 1];
const n2 = (x) => Number(x.toPrecision(2));

export class Ground {
  constructor(mech) {
    this.mech = mech;
    this.throttle = mech.throttles;
    this.told = new Set();
    this.v = [0, 0]; this.w = 0;
    this.behind = [0, 0]; this.yaw = null;
    this.tips = null;
  }

  tell(key, text) { if (this.told.has(key)) return; this.told.add(key); this.mech.say(text); }

  // ---- what is there ---------------------------------------------------------------------------

  /** Finds everything that can stand on the floor. Again whenever something has come off. */
  look(first) {
    const { mech } = this, { model, legs } = mech;
    this.low = first || this.low === undefined ? lowest(model) : this.low;
    this.rolls = rollersOf(model, mech.power).filter((r) => r.low < this.low + LEVEL);
    for (const r of this.rolls) r.leg = legs.find((l) => l.chain.includes(r.piece)) ?? null;
    const feet = legs.filter((l) => !this.rolls.some((r) => r.leg === l));
    this.feet = feet;
    // the lowest corners of every piece: the belly it lies on, a bumper, a shin
    this.skins = model.links.map(({ link }, i) => skinOf(link, i, model.machine.robot.materials)).filter((s) => s.points.length);
    this.rules = this.rolls.length > 0 || !legs.length;
    if (!this.rules) { this.facts = null; return; }
    for (const h of mech.hands) straight(model, h);
    // one ring that all of them hang on steers nothing: that is a waist, and what lies under it is what goes over the floor
    const [r0] = this.rolls, slew = r0 && r0.steer !== null && !legs.length && this.rolls.every((r) => r.steer === r0.steer && r.piece === r0.piece);
    this.root = slew ? r0.piece : 0;
    if (slew) for (const r of this.rolls) r.steer = null;
    this.fixed = this.rolls.filter((r) => !r.leg);                             // carries the trunk itself, not through a leg
    this.driven = this.rolls.filter((r) => r.motor);
    this.wheelJoints = new Set(model.links.map(({ link }, i) => (this.rolls.some((r) => r.link === link.id) ? i - 1 : -1)).filter((i) => i >= 0));
    // Legs that all end in wheels are held like the frame of a cart: their joints keep their angles, or bring the trunk where the hips are asked to be.
    // Legs with feet among them step and sway, and carry the trunk while they do.
    this.cart = legs.length > 0 && !feet.length;
    this.carried = !this.fixed.length && legs.length > 0 && !this.cart;
    if (!this.carried && !(this.cart && !this.fixed.length)) this.asDrawn();
    this.legJoints = new Set(legs.flatMap((l) => l.chain.map((i) => i - 1)));
    this.squat = null; this.legsAt = null;
    this.pose0();
    this.trunk();
    this.pullers = this.rolls.some((r) => r.motor) || feet.length ? [] : mech.hands.filter((h) => h.chain.length >= 2);
    this.crawls = !this.rolls.some((r) => r.motor) && !feet.length;
    const was = this.facts;
    this.facts = this.factsOf();
    if (was && !first && (was.top !== this.facts.top || was.stands !== this.facts.stands)) mech.say(this.facts.says[0] ?? 'it goes on with what is left');
    this.K = null; this.Iz = undefined; this.lifts = null; this.presses = null;
    this.gait = null;
    this.stroke = null;
  }

  /** A trunk that itself lies on wheels or tracks stands as it was drawn: no leg can lift it. */
  asDrawn() {
    const { mech } = this, { model, legs } = mech;
    mech.q0 = new Float64Array(model.n);
    const com = this.restCom ??= drawnCom(model);
    mech.drop = 0; mech.shift = [0, 0];
    mech.h0 = max(0.03, com[2] - this.low);
    mech.w0 = sqrt(GRAVITY / mech.h0);
    for (const leg of legs) leg.spot = [leg.home[0] - com[0], leg.home[1] - com[1]];
    if (!legs.length) mech.reach = max(...mech.hands.map((h) => h.reach), 0.3 * mech.h0);
  }

  /** Where everything stands at rest, seen from the centre of mass: what it can lean on and how far. */
  pose0() {
    const { mech } = this, { model, legs } = mech, com = drawnCom(model);
    this.com0 = com;
    const pts = [];
    for (const r of this.rolls) for (const p of r.spots0(true)) pts.push([p[0] - com[0], p[1] - com[1]]);
    for (const l of this.feet) for (const c of l.corners) pts.push([c[0] - com[0], c[1] - com[1]]);
    if (!this.rolls.length && !this.feet.length) for (const s of this.skins) if (!mech.hands.some((h) => h.chain.includes(s.piece))) for (const p of s.points) if (p[2] < this.low + LEVEL) pts.push([p[0] - com[0], p[1] - com[1]]);
    // a skid, a tail or a blade that is fast on the trunk and was drawn on the floor carries as well: two wheels and a tail stand by themselves
    const limbs = new Set([...legs, ...mech.hands].flatMap((h) => h.chain)), drags = this.rolls.length ? this.skins.filter((s) => !limbs.has(s.piece)).flatMap((s) => s.points.filter((p) => p[2] < this.low + 0.004)) : [];
    for (const p of drags) pts.push([p[0] - com[0], p[1] - com[1]]);
    this.skids = drags.length > 0;
    this.skidAt = this.skids ? mul(drags.reduce(add, [0, 0, 0]), 1 / drags.length) : null;
    this.base0 = hull2(pts);
    const b = this.base0, side = (d) => (b.length ? max(...b.map((p) => p[0] * d[0] + p[1] * d[1])) : 0);
    this.room = { front: side([1, 0]), back: side([-1, 0]), left: side([0, 1]), right: side([0, -1]) };
    const thin = 0.06 * mech.h0;                                               // less than this it can lean on is as good as nothing
    this.short = { along: min(this.room.front, this.room.back) < thin, across: min(this.room.left, this.room.right) < thin };
    this.stands = b.length > 2 && !this.short.along && !this.short.across;
    this.balances = !this.stands && this.driven.length > 0 && !this.short.across && this.sameWay();
    // where unsteered treads stop scrubbing: it turns about the middle of those
    const stiff = this.rolls.filter((r) => r.steer === null && r.across > 0.3), list = stiff.length ? stiff : this.rolls;
    const mid = list.length ? mul(list.map((r) => r.centre0()).reduce(add, [0, 0, 0]), 1 / list.length) : com;
    this.pivot = [mid[0], mid[1]];
  }

  /** N on every wheel, band, foot and skid at rest, as if all of them gave alike. */
  loads() {
    const own = this.skidAt ? [this.skidAt] : [];
    return springs([...this.rolls.map((r) => r.centre0()), ...this.feet.map((l) => l.home), ...own].map((p) => ({ at: p, k: 1 })), this.com0, this.mech.model.mass * GRAVITY, 0.05 * this.mech.h0);
  }

  /** The same now, for every corner, with what speeding up and slowing down shift: on several stiff legs or wheels nobody chooses who carries how much. */
  bear(corners) {
    const { mech } = this, { model } = mech, long = (model.com[2] - this.ground()) / GRAVITY, count = new Map(), of = (c) => c.r ?? c.foot ?? c.piece;
    for (const c of corners) count.set(of(c), (count.get(of(c)) ?? 0) + 1);
    // What cannot go sideways gets no push sideways however much it wishes for one: only what its way bends by. Reckoned with the wish a wheel would count as empty that is not, and the others would push alone
    let { push } = this;
    if (!this.facts?.side && !this.feet.length && !this.crawls && !this.rising && (!this.carried || this.cart)) push = rot2([push[0] * cos(this.heading) + push[1] * sin(this.heading), this.round * this.go[0]], this.heading);
    return springs(corners.map((c) => ({ at: c.at, k: 1 / count.get(of(c)) })), [model.com[0] - push[0] * long, model.com[1] - push[1] * long], model.mass * GRAVITY, 0.05 * mech.h0);
  }

  sameWay() { const [a] = this.driven; return this.driven.every((r) => abs(r.way0[0] * a.way0[0] + r.way0[1] * a.way0[1]) > 0.95) && abs(this.driven[0].way0[0]) > 0.9; }

  /** What carries the arms, and the joints under it that turn and bend it: a slewing ring, a waist. */
  trunk() {
    const { model, hands } = this.mech;
    // the whole way from the root: the helm gives an arm without the waist it hangs on (controls/body.js), and the waist is what is looked for here
    const wayTo = (h) => { const all = [...model.paths[h.piece]].reverse(), k = all.indexOf(h.chain[0]); return k < 0 ? h.chain : [...all.slice(0, k), ...h.chain]; };
    let common = hands.length ? wayTo(hands[0]) : [];
    for (const h of hands.slice(1)) { const way = wayTo(h); common = common.filter((i) => way.includes(i)); }
    if (hands.length === 1) { const k = common.findIndex((i) => abs(model.links[i].axis[2]) < 0.7); common = k < 0 ? common.slice(0, 1) : common.slice(0, k); }
    this.waist = common.map((i) => { const { axis } = model.links[i], a = [0, 1, 2].reduce((b, k) => (abs(axis[k]) > abs(axis[b]) ? k : b), 0); return { i, does: ['lean', 'bend', 'turn'][a], way: sign(axis[a]) }; });
    this.upper = common.at(-1) ?? 0;
  }

  /** What this body can do on its wheels, tracks and feet: from motors, grip and where things stand. */
  factsOf() {
    const { mech } = this, { model, legs, hands } = mech, m = model.mass, W = m * GRAVITY, says = [], load = this.loads(), on1 = new Map([...this.rolls, ...this.feet].map((x, i) => [x, max(0, load[i])])), Wn = (x) => on1.get(x);
    this.rolls.forEach((r) => { r.N0 = Wn(r); });
    const what = [
      ...this.rolls.map((r) => ({ name: r.name, kind: r.kind, link: r.link, drive: !!r.motor, push: n2(min(r.most(), r.grip * Wn(r))), top: n2(r.top()), steers: r.steer !== null, onLeg: r.leg?.name ?? null })),
      ...this.feet.map((l) => ({ name: l.name, kind: 'foot', link: l.ids?.at(-1), drive: true, push: n2(0.55 * Wn(l)), top: 0, steers: false, onLeg: l.name })),
      ...this.pullers.map((h) => ({ name: h.name, kind: 'hand', link: h.handId, drive: true, push: n2(this.pullOf(h)), top: 0, steers: false, onLeg: null })),
    ];
    const kinds = { wheel: 'wheels', track: 'tracks', foot: 'feet', hand: 'hands', skid: 'casters' }, on = [...new Set(what.map((x) => kinds[x.kind]))];
    if (this.crawls) on.unshift('belly');
    const steers = this.driven.length > 0 && this.driven.every((r) => r.steer !== null), hard = (r) => min(r.most(), r.grip * Wn(r)), goes = (a) => { const x = this.driven.map((r) => (r.steer !== null ? r.top() : r.top() / max(0.05, abs(r.push0[a])))); return x.length ? min(...x) : 0; };
    // it goes every way by itself when nothing that only rolls one way holds it and its pushes add up to every direction and to turning
    const rows = this.driven.map((r) => [...r.push0, r.lever0(this.pivot) / max(0.05, mech.h0)]), G = [0, 1, 2].map((i) => [0, 1, 2].map((j) => rows.reduce((s, x) => s + x[i] * x[j], 0) / max(1, rows.length)));
    const det = G[0][0] * (G[1][1] * G[2][2] - G[1][2] * G[2][1]) - G[0][1] * (G[1][0] * G[2][2] - G[1][2] * G[2][0]) + G[0][2] * (G[1][0] * G[2][1] - G[1][1] * G[2][0]), rolls = (r) => r.steer !== null || r.across < 0.3;
    const anyway = this.driven.length > 0 && this.rolls.every(rolls) && !this.feet.length && (steers || det > 1e-3);
    let top = this.driven.some((r) => r.steer !== null || abs(r.push0[0]) > 0.3) ? min(...this.driven.filter((r) => r.steer !== null || abs(r.push0[0]) > 0.3).map((r) => (r.steer !== null ? r.top() : r.top() / abs(r.push0[0])))) : 0, side = anyway ? 0.8 * goes(1) : 0;
    const push = this.driven.reduce((s, r) => s + hard(r) * (r.steer !== null ? 1 : abs(r.push0[0])), 0);
    // turning on the spot: the treads push fore and aft at their arms, what is dragged sideways holds against it
    const lever = (r) => r.lever0(this.pivot);
    const turns = this.driven.map((r) => (r.steer !== null ? hypot(r.centre0()[0] - this.pivot[0], r.centre0()[1] - this.pivot[1]) : abs(lever(r)))), nm = this.driven.reduce((s, r, i) => s + turns[i] * min(r.most(), 0.95 * r.grip * Wn(r)), 0);
    // A tread that slips pushes against where it slips to: fore and aft with a motor that can spin it, and sideways only as fast as the body goes round
    // with it. What is dragged holds with the grip its motor leaves over (found by mech-control, 24 Dec 23:30)
    const across0 = (r) => { const s = r.lows0(); return s.reduce((q, p) => q + abs(p[0] - this.pivot[0]), 0) / s.length; }, hold = (r) => r.grip * Wn(r);
    for (const r of this.rolls) r.aside = r.steer === null && r.across > 0.3 ? across0(r) : 0;
    const scrub = this.rolls.filter((r) => r.steer === null && r.across > 0.3).reduce((s, r) => s + across0(r) * r.across * sqrt(max(0, hold(r) ** 2 - min(hold(r), r.motor ? r.most() : 0) ** 2)), 0);
    const way = (r) => (r.push0[0] < -1e-6 || (abs(r.push0[0]) < 1e-6 && r.push0[1] < 0) ? -1 : 1);                          // axles drawn outwards on both sides
    const both = this.driven.some((r) => way(r) * lever(r) > 0.01) && this.driven.some((r) => way(r) * lever(r) < -0.01), steered = this.driven.length > 0 && this.driven.every((r) => r.steer !== null && turns.every((t) => t > 0.02));
    const onTheSpot = (both || steered) && nm > 1.05 * scrub;
    let spin = onTheSpot ? min(...this.driven.map((r, i) => (turns[i] > 0.01 ? (r.top() * turns[i]) / (turns[i] ** 2 + (r.steer === null && r.across > 0.3 ? across0(r) ** 2 : 0)) : Infinity)), 6) : 0;
    if ((both || steered) && !onTheSpot) says.push(`Its treads are too long for how far apart they stand: turning on the spot takes ${n2(scrub)} N m against what is dragged sideways, its treads give ${n2(nm)}. It has to roll while it turns.`);
    if (this.feet.length && this.rolls.length) { const v = this.stepPace(); if (v < top) top = v; spin = min(spin, v / max(0.05, ...this.feet.map((l) => hypot(l.home[0] - this.pivot[0], l.home[1] - this.pivot[1])))); }
    this.twists = nm + this.feet.reduce((s, l) => s + 0.4 * Wn(l) * hypot(l.home[0] - this.pivot[0], l.home[1] - this.pivot[1]), 0);     // N m
    if (this.rolls.length && !this.driven.length && !this.feet.length) says.push('It stands on wheels that no motor turns: it rolls when it is pushed.');
    if (this.crawls) {
      const pull = this.pullers.reduce((s, h) => s + this.pullOf(h), 0), drag = this.bellyGrip() * W;
      if (!this.pullers.length) says.push('Nothing on it reaches the floor and pushes: it lies where it is put.');
      else { top = this.crawlPace(); spin = top / max(0.1, mech.reach); if (pull < 0.55 * drag) says.push(`Its arms press ${n2(pull)} N on the floor and its belly holds with ${n2(drag)}: it will hardly move. Stronger shoulders, less weight, or something smoother than ${this.bellyWhat()} under it.`); }
    }
    let balance = null;
    if (!this.stands && !this.crawls) {
      balance = this.balances ? 'rolls under itself' : legs.length > 1 ? 'steps' : 'none';
      if (balance === 'none') says.push(this.short.across ? 'It stands on a line from front to back: nothing it has pushes it sideways, so it falls over to a side. It needs something beside that line.' : 'What it stands on does not reach under its weight, and it has nothing that could bring it there.');
      if (this.balances) { const share = push / W; says.push(`Stands on one line of wheels and keeps itself up by driving. It comes back from a lean of ${n2(atan2(min(share, 1.2), 1) * 0.8 * 180 / PI)} degrees at most.`); if (share < 0.2) says.push(`Its wheel motors push ${n2(push)} N, ${n2(100 * share)} % of its weight: a nudge is enough and it can't get back under itself.`); }
    }
    // To brake, a body that balances has to drive its wheels out in front of its weight first: it keeps a third of their speed for that
    if (this.balances) top *= 0.7;
    const h = mech.h0, stop = (room) => (this.stands ? 0.7 * GRAVITY * room / h : 0.23 * GRAVITY);
    this.gas = max(0.2, min(stop(this.room.back), 0.6 * GRAVITY, max(0.3, 0.8 * push / m)));                    // m/s2 forwards; what tips it over its tail
    this.halt = max(0.2, min(stop(this.room.front), 0.6 * GRAVITY, max(0.3, push / m)));
    void hands;
    return { on, stands: this.stands || this.crawls, balance, top: n2(top), back: n2(top), side: n2(side), spin: n2(spin), onTheSpot, push: n2(push), what, says };
  }

  // ---- where it is and what it feels -------------------------------------------------------------

  sense() {
    const { mech } = this, { model } = mech;
    let sum = 0;
    const base = model.links[this.root].body;
    this.heading = this.root ? atan2(base.rot[3], base.rot[0]) : mech.yaw;
    for (const r of this.rolls) { r.now(); sum += r.on ? 1 : 0; }
    this.touching = null;
    const share = model.mass * GRAVITY / max(1, sum + this.feet.filter((l) => mech.feet.get(l.name).touch && !mech.feet.get(l.name).swing).length);
    for (const r of this.rolls) r.N = r.on ? (r.N > 0 ? r.N : share) : 0;
    // speed of the body over the floor in its heading, and round
    const c = model.com;
    this.at = this.pivotNow();
    const vel = base.velocityAt([this.at[0], this.at[1], this.ground()]);
    this.go = rot2(this.carried ? model.vel : vel, -this.heading);
    this.round = base.ang[2];
    const stand = this.standing();
    this.hull = hull2(stand);
    mech.margin = this.hull.length > 2 ? inside(this.hull, mech.capture) : -dist(this.hull, mech.capture);
    void c;
  }

  ground() { return this.mech.ground(); }
  pivotNow() { const b = this.mech.model.links[this.root].body, p = b.toWorld([this.pivot[0], this.pivot[1], this.low]); return [p[0], p[1]]; }

  /** Outer points of all it stands on now. */
  standing() {
    const { mech } = this, out = [];
    for (const r of this.rolls) if (r.on) for (const p of r.outer) out.push([p[0], p[1]]);
    for (const l of this.feet) { const f = mech.feet.get(l.name); if (!f.swing) for (const p of f.corners) if (p[2] < TOUCH) out.push([p[0], p[1]]); }
    if (this.crawls || this.skids || this.leaning() || out.length < 2) for (const s of this.touch()) for (const p of s.at) out.push([p[0], p[1]]);
    return out;
  }

  /** A hand on the floor carries, too. */
  leaning() { return this.touch().some((s) => this.mech.hands.some((h) => h.piece === s.piece)); }

  /** Corners of the body itself that are on the floor: [{ piece, at: [points], grip }]. */
  touch() {
    if (this.touching) return this.touching;
    const { links } = this.mech.model, out = [];
    for (const s of this.skins) {
      const { body } = links[s.piece], rolls = this.rolls.some((r) => r.piece === s.piece && r.kind === 'track');
      const at = [];
      for (const p of s.points) { const w = body.toWorld(p); if (w[2] < TOUCH) at.push(w); }
      if (at.length && !rolls) out.push({ piece: s.piece, grip: s.grip, at: at.length > 4 ? corners4(at) : at });
    }
    return (this.touching = out);
  }

  alive() {
    const { mech } = this;
    return mech.alive() || this.driven.some((r) => r.motor.ok());
  }

  judge(dt, want) {
    const { mech } = this, { model } = mech, high = model.com[2] - this.ground();
    this.askew = !this.crawls && mech.up < 0.75 && mech.mode !== 'rise' ? (this.askew ?? 0) + dt : 0;                      // leaning on something and not coming back from it is lying, too
    const lying = this.crawls ? mech.up < 0.3 : mech.up < 0.35 || high < 0.45 * mech.h0 || this.askew > 0.7;
    mech.tilted = lying ? (mech.tilted ?? 0) + dt : 0;
    if (mech.mode === 'rise') return;
    if (mech.tilted > 0.12 && mech.mode !== 'fall' && mech.mode !== 'down') { mech.mode = 'fall'; mech.since = mech.time; mech.gait = this.gait = null; fell(mech, this.crawls ? 'lies on its back' : `fell${this.tips ? ` to the ${this.tips.to}` : ''}`); }
    if (mech.mode === 'fall' && mech.time - mech.since > 0.5 && hypot(...model.vel) < 0.15) mech.mode = 'down';
    if ((mech.mode === 'down' || mech.mode === 'fall') && !lying && (this.crawls || (mech.up > 0.85 && hypot(...model.links[0].body.ang) < 3 && (this.rolls.some((r) => r.on) || this.touch().length)))) { mech.mode = 'stand'; this.fresh(); }
    if (mech.mode === 'down' && want.up) this.startRise();
  }

  /** Begins anew from how it stands and moves now. */
  fresh() {
    const { mech } = this;
    this.v = [...(this.go ?? [0, 0])]; this.w = this.round ?? 0;
    this.behind = [0, 0]; this.astray = [0, 0]; this.yaw = null; this.gait = null; this.stroke = null; this.rising = null; this.place = 0; this.before = undefined; this.previousAxle = null; this.trim = 0; this.lies0 = 0;
    mech.goal = null; mech.high = undefined; mech.home = { yaw: mech.yaw, at: null };
    for (const f of mech.feet.values()) f.swing = null;
    for (const h of mech.hands) h.leash = undefined;
  }

  think(dt, want) {
    const { mech } = this, { model } = mech;
    // A severed motor lead changes what can drive a wheel, even when the wheel itself is still there.
    if (this.rolls.some((r) => r.gone?.() || r.motor?.unplugged?.())) { mech.look(); if (this.rules) this.think(dt, want); return; }
    mech.sense();
    this.sense();
    if (!mech.home) this.fresh();
    if (!this.alive()) mech.dark(); else { mech.dim = false; mech.out = null; }
    if (want.limp || !this.alive()) { mech.mode = want.limp ? 'off' : 'down'; drop(mech, dt); mech.slack(); this.coast(); return; }
    this.judge(dt, want);
    if (mech.mode === 'fall' || mech.mode === 'down') { mech.brace(); this.coast(); return; }
    if (mech.mode === 'rise') { if (!this.rise(dt)) return; mech.takeOver(); mech.say('is up again'); }
    model.dynamics();
    mech.home.yaw = this.heading;
    mech.home.at = this.at;
    if (this.crawls) { mech.limitsNow(want); if (this.crawl(dt, want)) { this.throttle.clear(); return; } } else this.roll(dt, want);
    this.solve(dt, want);
  }

  // ---- wheels and tracks -------------------------------------------------------------------------

  top() { return this.facts.top; }

  /**
   * rad/s for a turn by e that is still to go. Treads that are dragged sideways hold like a foot until they slide: a turn slower than that is no turn, so the last bit
   * is done at the pace at which they just do.
   */
  round0(e) {
    const { facts } = this, c = cos(this.heading), s = sin(this.heading), L = max(0, ...this.rolls.filter((r) => r.on && r.steer === null && r.across > 0.3).flatMap((r) => r.spots.map((p) => abs((p[0] - this.at[0]) * c + (p[1] - this.at[1]) * s))));
    return clamp(sign(e) * max(2.6 * abs(e), L > 0.02 ? min(0.7, SLIDES / L) : 0), -facts.spin || -1, facts.spin || 1);
  }

  /** What is asked, as a speed in its own heading: [forwards, left] and round. */
  asked(want) {
    const { facts, heading } = this, go = want.go;
    if (go) {
      const v = [...(go.v ?? [0, 0])];
      if (abs(v[1]) > 0.02 && !facts.side && !this.steps()) { this.tell('side', 'it cannot go sideways on what it stands on: it has to turn first'); v[1] = 0; }
      if (abs(go.w ?? 0) > 0.02 && !facts.onTheSpot && !this.steps() && !this.crawls && hypot(...v) < 0.02) this.tell('spot', 'it cannot turn on the spot: it has to roll while it turns');
      return { v, w: go.w ?? 0, moving: hypot(...v) > 0.01 || abs(go.w ?? 0) > 0.03 };
    }
    let v = [0, 0], w = 0;
    const turnTo = (yaw) => { const e = wrap(yaw - heading); return abs(e) > (this.turning ? 0.015 : 0.05) ? this.round0(e) : 0; };
    if (want.at) {
      const e = rot2([want.at[0] - this.at[0], want.at[1] - this.at[1]], -heading), near = max(0.03, 0.08 * this.mech.h0);
      let d = hypot(...e);
      // Treads that slide turn it about a spot of their own, and not about the one that goes to the place: seen from how it swings, and reckoned with before it turns
      if (abs(this.round) > 0.5 && abs(this.v[0]) < 0.03 * facts.top && abs(this.go[0]) < 0.3 * facts.top) this.hub = clamp((this.hub ?? 0) + 0.04 * (-this.go[1] / this.round - (this.hub ?? 0)), -0.4 * this.mech.h0, 0.4 * this.mech.h0);
      if (want.yaw !== undefined && this.hub && !facts.side && !this.balances && facts.onTheSpot) {
        const turn = want.yaw - heading;
        this.close = d < (this.close ? 10 : 4) * near;                          // once it reckons with it, it stays with it: or it would stand between two places and go to each in turn
        if (this.close || this.there) { e[0] -= this.hub * (1 - cos(turn)); e[1] += this.hub * sin(turn); d = hypot(...e); }
      }
      if (!this.goal || hypot(want.at[0] - this.goal[0], want.at[1] - this.goal[1]) > near) { this.goal = [...want.at]; this.there = false; this.close = false; this.nose = null; }
      // Once it is there it turns the way it should look. What the turning shifts it by it makes good as far as it rolls that way: to turn away again for a hand's breadth would never end
      this.there = d < (this.there ? 5 : 1) * near;
      this.coming = !this.there;
      if (this.there && d > 0.6 * near) v = facts.side ? mul2(e, min(1.4, facts.top / d)) : [clamp((this.balances ? 0.7 : 1.4) * e[0], -0.3 * facts.top, 0.3 * facts.top), 0];
      if (this.coming) {
        if (facts.side || (this.feet.length && !this.rolls.length)) v = mul2(e, min(1.4, facts.top / d));
        else {
          // nose first or tail first is decided once: a place that lies right beside it would have it turn to and fro for good
          const aside = abs(atan2(e[1], e[0])), nose = this.nose = this.crawls || (this.nose === null || this.nose === undefined ? aside <= PI / 2 : aside <= (this.nose ? 0.7 : 0.3) * PI), b = nose ? atan2(e[1], e[0]) : wrap(atan2(e[1], e[0]) - PI), way = nose ? 1 : -1;
          const spin = facts.spin || 1.5;
          if (abs(b) > (this.lined ? 0.6 : 0.2) && facts.onTheSpot && d > 0.5 * near) { this.lined = false; w = clamp(2.6 * b, -spin, spin); } else {
            this.lined = true;
            const along = max(abs(e[0]), facts.onTheSpot ? 0 : 0.5 * d);
            v = [way * min(facts.top, 1.4 * along, this.balances ? 0.65 * along + 0.07 : Infinity) * max(0.2, cos(b)), 0];
            w = clamp(2.6 * b, -spin, spin) * min(1, d / (2 * near));
          }
        }
        return { v, w, moving: true };
      }
    } else this.goal = null;
    this.lined = false;
    if (want.yaw !== undefined) w = turnTo(want.yaw);
    this.turning = abs(w) > 0;
    if (w && !facts.onTheSpot && !this.steps() && !this.crawls) { this.tell('spot', 'it cannot turn on the spot: it has to roll while it turns'); w = 0; }
    return { v, w, moving: abs(w) > 0 || hypot(...v) > 0.01 };
  }

  steps() { return this.feet.length > 0 && !this.fixed.length; }

  /** Angles of legs with wheels at their ends for a trunk that is raised, shifted, bent or leaned. */
  stance(dt, hips) {
    const { mech } = this, { model } = mech, h = mech.h0, near = (x, lim) => clamp(x ?? 0, -lim, lim);
    const want = [clamp(hips.height ?? 0, -0.5 * h, 0.03 * h), near(hips.forward, 0.3 * h), near(hips.left, 0.3 * h), near(hips.bend, 0.6), near(hips.lean, 0.5)], now = this.squat ??= [0, 0, 0, 0, 0];
    let moved = false;
    want.forEach((x, k) => { const most = (k < 3 ? 0.6 * sqrt(h / 0.4) : 2.5) * dt, d = clamp(x - now[k], -most, most); if (abs(d) > 1e-6) { now[k] += d; moved = true; } });
    this.legsAt ??= Float64Array.from(mech.q0);
    if (!moved && !(this.settle > 0)) return;
    this.settle = moved ? 6 : this.settle - 1;
    this.axles ??= (() => { const P = pose(model, mech.q0); return this.rolls.filter((r) => r.leg).map((r) => ({ piece: r.piece, p: r.circles[0].at, home: place(P[r.piece], r.circles[0].at) })); })();
    const [up, fore, left, a, b] = now, c = this.com0, [cp, sp, cr, sr] = [cos(a), sin(a), cos(b), sin(b)], R = [cp, sp * sr, sp * cr, 0, cr, -sr, -sp, cp * sr, cp * cr];
    const goals = this.axles.map(({ piece, p, home }) => { const v = [home[0] - c[0] - fore, home[1] - c[1] - left, home[2] - c[2] - up]; return { piece, p, flat: false, to: [0, 1, 2].map((k) => c[k] + R[k] * v[0] + R[3 + k] * v[1] + R[6 + k] * v[2]) }; });
    this.legsAt = reachFor(model, this.legsAt, goals, { limits: mech.limits, tries: 3 }).q;
  }

  roll(dt, want) {
    const { mech, facts } = this, { model } = mech, ask = this.asked(want), was = this.moving;
    let [vx, vy] = ask.v, { w } = ask;
    // no faster than it can stop, turn and stay up: sideways force of a bend tips as well
    const top = facts.top, spin = facts.spin || top / 0.3;
    // pushed round while it stands: it turns back, but as a turn that is wanted, not by straining against its own grip
    const round = !ask.moving && this.yaw !== null && !this.balances ? wrap(this.yaw - this.heading) : 0;
    this.righting = facts.onTheSpot && abs(round) > (this.righting ? 0.015 : 0.06);
    if (this.righting) w = this.round0(round);
    // A machine on feet and bare rollers can have no driven wheels left, even for a turn.
    const k = max(1, abs(vx) / max(top, 1e-6), facts.side ? abs(vy) / max(facts.side, 1e-6) : 0, spin ? abs(w) / spin : 0);
    vx /= k; vy /= k; w = spin ? w / k : 0;
    // A lost track can leave the centre of mass outside the support. There is then no margin for
    // cornering. A negative limit would reverse the turn and divide by zero when the pilot stops.
    const margin = max(0, min(this.room.left, this.room.right, 0.8 * mech.h0));
    const bend = 0.55 * GRAVITY * margin / mech.h0;
    if (abs(vx * w) > bend) w = sign(w) * bend / abs(vx);
    if (this.legsBehind) { vx *= 1 - this.legsBehind; vy *= 1 - this.legsBehind; w *= 1 - this.legsBehind; }
    this.moving = ask.moving;
    // a speed is taken up and given back only as fast as it stays on its feet; what has been pushed goes with the push first
    const gas = this.gas, halt = this.halt, near = 0.12;
    if (!this.balances) for (const a of [0, 1]) { const slip = this.go[a] - this.v[a], most = near * max(gas, halt); if (abs(slip) > most) this.v[a] += slip - sign(slip) * most; }
    const toward = (now, goal) => { const rate = abs(goal) > abs(now) && goal * now >= 0 ? (goal > 0 ? gas : halt) : (now > 0 ? halt : gas); return now + clamp(goal - now, -rate * dt, rate * dt); };
    const v0 = [...this.v];
    this.v = [toward(this.v[0], vx), toward(this.v[1], vy)];
    this.w += clamp(w - this.w, -12 * dt, 12 * dt);
    this.speed = [(this.v[0] - v0[0]) / dt, (this.v[1] - v0[1]) / dt];
    // place and heading are kept: what it has fallen behind is made good, within reason
    const far = 0.15 * mech.h0;
    const room = this.moving ? far : 4 * mech.h0;                              // standing it remembers its place and comes back to it
    this.astray = rot2(this.astray ?? [0, 0], -this.round * dt);
    this.astray = [clamp(this.astray[0] + (this.v[0] - this.go[0]) * dt, -room, room), facts.side ? clamp(this.astray[1] + (this.v[1] - this.go[1]) * dt, -room, room) : 0];
    this.behind = this.astray.map((x) => clamp(x, -far, far));
    if (was && !this.moving) this.yaw = null;
    this.yaw ??= this.heading;
    const lost = abs(this.w) > 0.03 && !this.righting ? 0.25 : 1.5;                // the way it was told to look is kept through a slide; in a turn it does not pile up
    this.yaw = this.heading + clamp(wrap(this.yaw + (this.righting ? 0 : this.w * dt) - this.heading), -lost, lost);
    const off = this.righting ? 0 : clamp(wrap(this.yaw - this.heading), -0.25, 0.25);
    this.twist = { v: [this.v[0] + 3 * this.behind[0], this.v[1] + 3 * this.behind[1]], w: this.w + 5 * off };
    // Treads that cannot be steered hold sideways, on the move as well: a wheel a hair askew leads it off its line, and it is back on it only by a turn that is one and slides
    this.leading = this.moving && !this.righting && !this.balances && abs(this.w) < 0.03 && this.rolls.some((r) => r.on && r.motor && r.steer === null && r.across > 0.3) && abs(off) > (this.leading ? 0.006 : 0.025);
    if (this.leading) this.twist.w = this.round0(off);
    this.drift = { v: this.v, w: this.leading ? this.twist.w : this.w };
    const M = model.mass;
    if (this.balances && this.rolls.some((r) => r.on && r.motor)) this.keepUp(dt);
    else {
      const gx = clamp(this.speed[0] + 7 * (this.twist.v[0] - this.go[0]), -1.3 * halt, 1.3 * gas), gy = clamp(this.speed[1] + 7 * (this.twist.v[1] - this.go[1]), -0.4 * GRAVITY, 0.4 * GRAVITY);
      this.push = rot2([gx, gy], this.heading);
    }
    if (this.carried) {
      // on legs the trunk can sway over what it stands on: its weight is kept over the middle of that, where the wheels do not do it by rolling
      const list = [...this.rolls.filter((r) => r.on).map((r) => [r.at, r.leg.spot]), ...this.feet.filter((l) => !mech.feet.get(l.name).swing).map((l) => [mech.feet.get(l.name).at, l.spot])], k = max(1, list.length);
      const e = [0, 0];
      for (const [p, s] of list) { const q = rot2(s, this.heading); e[0] += (p[0] - q[0] - model.com[0]) / k; e[1] += (p[1] - q[1] - model.com[1]) / k; }
      const w2 = mech.w * mech.w, l = rot2(e, -this.heading), hips = want.hips ?? {}, shift = clamp(l[1] + clamp(hips.left ?? 0, -0.3 * mech.h0, 0.3 * mech.h0), -0.2 * mech.h0, 0.2 * mech.h0), side = clamp(1.6 * w2 * shift - 2.4 * mech.w * (this.go[1] - this.v[1]), -0.5 * GRAVITY, 0.5 * GRAVITY), n = [-sin(this.heading), cos(this.heading)], now = this.push[0] * n[0] + this.push[1] * n[1];
      this.push = [this.push[0] + (side - now) * n[0], this.push[1] + (side - now) * n[1]];
    }
    const hard = clamp((0.8 * this.twists) / (this.Iz ??= this.inertiaZ()), 1, 40), feetToo = this.feet.length > 0;
    if (feetToo) this.twist.w = clamp(this.twist.w, -1.15 * max(spin, abs(this.w)), 1.15 * max(spin, abs(this.w)));
    const lags = this.twist.w - this.round;
    this.wind = this.balances || (!this.moving && !this.righting) ? 0 : clamp((this.wind ?? 0) + 25 * dt * lags, -0.7 * hard, 0.7 * hard);
    this.turnBy = clamp(9 * lags + this.wind, -hard, hard);
    this.steer(dt);
    if (this.cart) this.stance(dt, want.hips ?? {});
    if (this.feet.length) this.stepOn(dt);
    void M;
    mech.mode = this.gait?.swing || this.moving ? (this.rolls.some((r) => r.on) ? 'roll' : 'walk') : this.balances ? 'balance' : 'stand';
  }

  /** Wheels on kingpins, or legs that turn: each tread is brought into the way its spot has to go. */
  steer(dt) {
    const { mech } = this, { model, limits } = mech;
    this.aims = new Map();
    for (const r of this.rolls) {
      if (r.steer === null) continue;
      const j = r.steer, V = this.speedAt(r.at), s = hypot(...V), { link } = model.links[j + 1], axis = model.links[model.links[j + 1].parent].body.dirToWorld(model.links[j + 1].axis);
      r.aim ??= 0;
      if (s > 0.02) {
        let e = wrap(atan2(V[1], V[0]) - atan2(r.u[1], r.u[0]));
        if (abs(e) > PI / 2) e = wrap(e - PI);
        const [lo, hi] = limits[j], q = model.q[j], to = q + e * sign(axis[2]);
        r.aim = clamp(to, lo, hi);
        // Past its stop it goes the other way round, half a turn on the pin, and brakes meanwhile. For a few degrees it is not worth that: at its stop it only slides a little sideways
        const round = to - sign(e * axis[2]) * PI;
        if (abs(to - r.aim) > 0.15 && round >= lo && round <= hi) r.aim = round;
        r.askew = min(1, abs(e) / 0.6);
      } else { r.aim = clamp(mech.q0[j], ...limits[j]); r.askew = 0; }
      this.aims.set(link.id, r.aim);
    }
    void dt;
  }

  /** m/s over the floor that the spot p (world) has to have for the twist that is wanted. */
  speedAt(p, twist = this.twist) { const v = rot2(twist.v, this.heading); return [v[0] - twist.w * (p[1] - this.at[1]), v[1] + twist.w * (p[0] - this.at[0])]; }

  /** Two wheels side by side. */
  keepUp(dt) {
    const { mech } = this, { model } = mech, on = this.rolls.filter((r) => r.motor), M = model.mass;
    const u = normalize([cos(this.heading), sin(this.heading), 0]), mid = mul(on.map((r) => r.c).reduce(add, [0, 0, 0]), 1 / on.length), vel = mul(on.map((r) => r.body.velocityAt(r.c)).reduce(add, [0, 0, 0]), 1 / on.length);
    const h = max(0.02, model.com[2] - this.ground()), r = on[0].r, turned = this.inertia(u), m = on.reduce((s, x) => s + x.spin.inertia / x.r ** 2, 0), spin = on.reduce((s, x) => s + (x.spin.own + 0.1 * (x.spin.inertia - x.spin.own)) / x.r, 0);
    const now = [M, turned, h, m];
    if (!this.K || now.some((x, i) => abs(x - this.K.of[i]) > 0.08 * this.K.of[i])) { const body = { M, I: turned, h, m, r, spin }; this.K = { k: gains(body), body, of: now }; }
    const e = dot(sub(model.com, mid), u), de = dot(sub(model.vel, vel), u), v = dot(vel, u);
    // the place it keeps runs ahead of it no further than it can hurry after
    const far = 0.5 * h;
    const room = this.moving ? far : 4 * h;                                    // standing it remembers its place and comes back to it
    // Velocity samples miss contact corrections and slip between control ticks.
    // Measure the actual travel of the axle along its current direction.
    const ran = this.previousAxle ? dot(sub(mid, this.previousAxle), u) : 0;
    this.previousAxle = mid;
    this.place = clamp((this.place ?? 0) + this.v[0] * dt - ran, -room, room);
    this.lag = clamp(this.place, -far, far);
    const [k0, k1, k2, k3] = this.K.k, most = 0.92 * on.reduce((s, x) => s + min(x.most(), 0.9 * x.grip * M * GRAVITY / on.length), 0);
    // What it carries, a push that lasts, a flat spot on a wheel: seen in that it leans over quicker or slower than its own weight explains. It leans against that.
    const way = pendulum(this.K.body), wn = sqrt(GRAVITY / h), was = this.before;
    if (was && on.every((x) => x.on) && abs(this.U ?? 0) < 0.9 * most) this.lies0 = clamp((this.lies0 ?? 0) + (0.25 * wn) * ((way.solve(this.U ?? 0, e - (this.lies0 ?? 0)).E * dt - (de - was)) / way.A[14]), -0.15 * h, 0.15 * h);
    this.before = de;
    // to stay up comes first: place and pace may ask for no more than the motors have at all. Without that a body that had to race to get under its weight brakes too late and goes over the other way
    // A bounded integral at rest clears residual error from rolling resistance.
    this.trim = this.moving ? 0 : clamp((this.trim ?? 0) + 0.1 * wn * dt * (this.lag - (this.trim ?? 0)), -0.2 * h, 0.2 * h);
    const U = clamp(clamp(k0 * (1.5 * this.lag + this.trim) + k1 * (this.v[0] - v), -2 * most, 2 * most) - k2 * (e - (this.lies0 ?? 0)) - k3 * de, -most, most);
    this.lean = e;
    this.full = abs(U) / most;
    const { F } = way.solve(U, e), Iz = this.Iz ??= this.inertiaZ();
    this.turnNm = (Iz + M * e * e) * clamp(14 * (this.twist.w - this.round), -25, 25) + M * e * v * this.round;
    this.U = U;
    this.push = [u[0] * F / M, u[1] * F / M];
    if (abs(e) > 0.75 * h * most / (M * GRAVITY) && this.full > 0.98) this.tips = { to: e > 0 ? 'front' : 'back', by: 'push', short: abs(e) - h * most / (M * GRAVITY) }; else if (this.tips?.by === 'push') this.tips = null;
  }

  /** kg m2 of the whole body about its centre of mass, about the axle (level, square to u). */
  inertia(u) {
    const { links, com } = this.mech.model, a = [-u[1], u[0], 0];
    let I = 0;
    for (const { body } of links) { const r = sub(body.com, com), al = dot(r, a), ax = body.dirToLocal(a); I += body.inertiaAbout(ax) + body.mass * (dot(r, r) - al * al); }
    return I;
  }

  // ---- feet beside something that rolls: each steps when it has been left behind -----------------------

  stepTime() { return this.mech.beat(); }
  strokeOf(leg) { const tall = leg.hip[2] - leg.home[2], most = 0.96 * leg.reach; return clamp(sqrt(max(0, most * most - tall * tall)), 0.12 * leg.reach, 0.45 * leg.reach); }
  stepPace() { const s = min(...this.feet.map((l) => this.strokeOf(l))); return n2(1.5 * s / (max(2, this.feet.length) * (this.stepTime() + 0.05))); }

  stepOn(dt) {
    const { mech, feet, twist } = this, T = this.stepTime(), g = this.gait ??= { swing: null, t: 0, rest: 0 };
    const spotOf = (leg, ahead = 0) => {                                       // where that foot belongs after so many seconds
      const b = mech.model.links[0].body, p = b.toWorld([leg.home[0], leg.home[1], this.low]), V = this.speedAt(p, { v: this.v, w: this.w });
      return [p[0] + ahead * V[0], p[1] + ahead * V[1]];
    };
    void twist;
    if (g.swing) {
      const leg = g.swing, f = mech.feet.get(leg.name);
      g.t += dt;
      const stand = max(1, feet.length - 1) * (T + 0.05);
      f.swing.to = spotOf(leg, max(0, T - g.t) + (this.moving ? 0.5 * stand : 0));
      if ((f.touch && g.t > 0.6 * T) || g.t > T + 0.15) { f.swing = null; g.swing = null; g.rest = 0.04; mech.steps++; }
      return;
    }
    g.rest -= dt;
    let need = 0, next = null;
    for (const leg of feet) {
      const f = mech.feet.get(leg.name), s = spotOf(leg), off = hypot(f.at[0] - s[0], f.at[1] - s[1]) + 0.08 * leg.reach * abs(wrap(f.yaw - this.heading)), x = off / this.strokeOf(leg);
      if (x > need) { need = x; next = leg; }
    }
    // left too far behind: the rest waits for it instead of dragging it along
    this.legsBehind = (this.legsBehind ?? 0) + min(1, dt / 0.15) * (clamp((need - 0.75) / 0.3, 0, 1) - (this.legsBehind ?? 0));
    this.leanTo = null;
    if (!next || g.rest > 0 || need < (this.moving ? (g.rest < -0.2 ? 0.1 : 0.3) : 0.18)) return;
    // A bare roller can be one tread thickness above the floor after a belt comes off.
    // Allow a short settling drop when planning the next step. Only actual contacts
    // contribute to corners(), normal loads and traction, here and throughout the swing.
    const landing = this.rolls.filter((r) => r.on || (this.fixed.includes(r) && r.usable && r.p[2] < min(0.025, 0.08 * mech.h0)));
    const rest = hull2([...landing.flatMap((r) => r.outer), ...feet.filter((l) => l !== next).flatMap((l) => mech.feet.get(l.name).corners.filter((c) => c[2] < TOUCH))].map((p) => [p[0], p[1]]));
    const then = rot2([mech.capture[0] - this.at[0], mech.capture[1] - this.at[1]], this.w * T), go = rot2(this.v, this.heading), later = [this.at[0] + then[0] + go[0] * T, this.at[1] + then[1] + go[1] * T];
    const moved = this.fixed.length ? hull2([...landing.flatMap((r) => r.outer).map((p) => { const d = rot2([p[0] - this.at[0], p[1] - this.at[1]], this.w * T); return [this.at[0] + d[0] + go[0] * T, this.at[1] + d[1] + go[1] * T]; }), ...feet.filter((l) => l !== next).flatMap((l) => mech.feet.get(l.name).corners.filter((c) => c[2] < TOUCH))].map((p) => [p[0], p[1]])) : rest;
    const room = rest.length > 2 ? min(inside(rest, mech.capture), inside(moved, later)) : -1, least = 0.03 * mech.h0;
    if (room > least) {
      const f = mech.feet.get(next.name);
      f.swing = { from: [...f.at], to: [f.at[0], f.at[1]], yaw0: f.yaw, high: clamp(0.13 * next.reach, 0.018, 0.09) };
      g.swing = next; g.t = 0; g.T = T;
      return;
    }
    g.waits = (g.waits ?? 0) + dt;
    this.leanTo = nearest(shrink(rest, 2.5 * least), mech.capture);
    if (g.waits > 2 && rest.length > 2) { this.tell(`lift ${next.name}`, `${next.name} can't be lifted: without it the weight hangs ${Math.round(-1000 * room)} mm beyond what it stands on`); }
  }

  // ---- nothing that rolls, nothing to stand on: hands to the floor ----------------------------------------

  bellyGrip() { const b = this.skins.filter((s) => !this.mech.hands.some((h) => h.chain.includes(s.piece)) && s.points.some((p) => p[2] < this.low + LEVEL)); return b.length ? b.reduce((a, s) => a + s.grip, 0) / b.length : 0.4; }
  bellyWhat() { return this.skins.find((s) => s.points.some((p) => p[2] < this.low + LEVEL))?.what ?? 'what is'; }

  /** An arm with these angles: where its end is, what each joint on the way gives and where it turns: { q, tip, joints: [{ at, axis, Nm }] }. */
  armAt(h, q) {
    const { mech } = this, { model } = mech, P = pose(model, q);
    let low = Infinity;                                                        // the lowest place of the arm itself: an elbow must not be under the floor
    for (const s of this.skins) if (h.chain.includes(s.piece) && !this.waist.some((w) => w.i === s.piece)) for (const p of s.points) low = min(low, place(P[s.piece], p)[2]);
    return { low, q: h.chain.filter((i) => !this.waist.some((w) => w.i === i)).map((i) => [i, q[i - 1]]), tip: place(P[h.piece], h.at), joints: h.chain.map((i) => { const l = model.links[i], R = P[l.parent]; return { at: place(R, l.at), axis: matVec(R.R, l.axis), Nm: mech.facts0?.(i - 1) ?? motorNm(mech.motors?.[i - 1]) }; }) };
  }
  rest() { const { mech } = this, { n } = mech.model; return Float64Array.from(mech.q0?.length === n ? mech.q0 : new Float64Array(n)); }
  /** Many places its end can be. */
  places(h) {
    if (h.places) return h.places;
    const { mech } = this, list = [], own = h.chain.filter((i) => !this.waist.some((w) => w.i === i)), q = this.rest();
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0, all = own.length < 2 ? 60 : 500; k < all; k++) {
      for (const i of own) { const [lo, hi] = mech.limits[i - 1], a = max(lo, -PI), b = min(hi, PI); q[i - 1] = a + (b - a) * next(); }
      list.push(this.armAt(h, q));
    }
    return (h.places = list);
  }
  /** N it can press with there along `up`, with a share of that along `along`: the first joint that gives way decides. */
  pressAt({ tip, joints }, up, most, share = 0, along = null) {
    const f = share ? add(up, mul(along, share)) : up;
    let N = most;
    for (const j of joints) { const nm = abs(dot(j.axis, cross(sub(tip, j.at), f))); if (nm > 1e-4) N = min(N, (0.9 * j.Nm) / nm); }
    return N;
  }

  /** N this hand can pull with along the floor all the way of a stroke: its grip times what its joints press it down with. */
  pullOf(hand) { return this.gripOfHand(hand) * this.line(hand).N; }
  gripOfHand(hand) { return this.skins.find((s) => s.piece === hand.piece)?.grip ?? 0.4; }
  /** Where beside the body this hand can press on the floor, from the furthest behind to the furthest ahead, and N it pulls with where that is least. */
  line(h) {
    if (h.line) return h.line;
    const { mech } = this, { model } = mech, grip = this.gripOfHand(h), W = model.mass * GRAVITY, all = this.places(h), above = all.filter((p) => p.low > this.low - 0.03 * h.reach), list = above.length > 12 ? above : all, y0 = h.shoulder[1], rest = this.rest();
    const limits = mech.limits.map((l, j) => (h.chain.includes(j + 1) && !this.waist.some((w) => w.i === j + 1) ? l : [rest[j], rest[j]])), along = [];
    for (let k = -20; k <= 20; k++) {
      const to = [h.shoulder[0] + 0.05 * k * h.reach, y0, this.low], start = list.reduce((a, p) => (hypot(...sub(p.tip, to)) < hypot(...sub(a.tip, to)) ? p : a)), q = Float64Array.from(rest);
      if (hypot(...sub(start.tip, to)) > 0.6 * h.reach) continue;
      for (const [i, x] of start.q) q[i - 1] = x;
      const { q: got, miss } = reachFor(model, q, [{ piece: h.piece, p: h.at, to, flat: false }], { limits, tries: 25 });
      const arm = miss < 0.012 * h.reach + 0.002 ? this.armAt(h, got) : null;
      if (arm && (arm.low > this.low - 0.04 * h.reach || list === all)) along.push({ k, x: to[0], q: h.chain.map((i) => got[i - 1]), N: this.pressAt(arm, UP, 0.7 * W, grip, [1, 0, 0]) });
    }
    const none = { from: h.shoulder[0], to: h.shoulder[0], y: y0, N: 0, at: [], over: null };
    if (!along.length) return (h.line = none);
    // the longest piece of it on which it presses at least a third as hard as at its best
    const most = max(...along.map((p) => p.N));
    let best = null, run = [];
    for (const p of [...along, null]) {
      if (p && p.N > 0.33 * most && (!run.length || p.k === run.at(-1).k + 1)) { run.push(p); continue; }
      if (run.length > (best?.length ?? 0)) best = run;
      run = p && p.N > 0.33 * most ? [p] : [];
    }
    if (!best) return (h.line = none);
    // and the way over the floor from the last place to the first, with the least turning of its joints
    const mid = best[best.length >> 1], up = [mid.x, y0, this.low + 0.16 * h.reach], far = (p) => p.q.reduce((s, [i, x]) => s + abs(x - mid.q[h.chain.indexOf(i)]), 0);
    let over = null, least = Infinity;
    for (const p of [...list].sort((a, b) => hypot(...sub(a.tip, up)) - hypot(...sub(b.tip, up))).slice(0, 12)) {
      const q = Float64Array.from(rest);
      for (const [i, x] of p.q) q[i - 1] = x;
      const { q: got, miss } = reachFor(model, q, [{ piece: h.piece, p: h.at, to: up, flat: false }], { limits, tries: 25 }), cost = (20 * max(0, miss - 0.02 * h.reach) + 15 * max(0, this.low + 0.05 * h.reach - this.armAt(h, got).low)) / h.reach + 0.1 * far({ q: h.chain.map((i) => [i, got[i - 1]]) });
      if (cost < least) { least = cost; over = h.chain.map((i) => got[i - 1]); }
    }
    return (h.line = { from: best[0].x, to: best.at(-1).x, y: y0, N: min(...best.map((p) => p.N)), at: best, over });
  }
  strokeLong(hand) { const { from, to } = this.line(hand); return min(0.95 * (to - from), 0.9 * hand.reach); }
  crawlPace() {
    if (!this.pullers.length) return 0;
    const ahead = { v: [1, 0], w: 0 }, ways = this.pullers.map((h) => [h, [0, 1].map((x) => this.handAt(h, this.gripSpot(h, x, ahead)))]).filter(([, way]) => way[0] && way[1]);
    return n2(min(...this.pullers.map((h) => this.strokeLong(h))) / (1.4 * this.overTime(ways, [0, 0.45]) + 2 * this.pullTime()));
  }
  /**
   * s for arms that go from one set of angles to the next (ways: hand, angles; when: at what share of the time). Arms thrown forwards throw the body back: they
   * go no quicker than the belly holds against, or it would lose in every stroke what the pull has won.
   */
  overTime(ways, when) {
    const { model } = this.mech, hold = 0.5 * this.bellyGrip() * model.mass * GRAVITY, q = Float64Array.from(model.q), parts = new Set(ways.flatMap(([h]) => h.chain));
    const at = when.map((_, n) => {
      for (const [h, way] of ways) h.chain.forEach((i, k) => { q[i - 1] = way[n][k]; });
      const P = pose(model, q), sum = [0, 0];
      for (const i of parts) { const { body } = model.links[i], o = sub(body.com, body.toWorld([0, 0, 0])), c = place(P[i], [0, 1, 2].map((k) => dot(o, body.dirToWorld([0, 1, 2].map((j) => (j === k ? 1 : 0)))))); sum[0] += body.mass * c[0]; sum[1] += body.mass * c[1]; }
      return sum;
    });
    let T = this.pullTime();
    const most = 2.5 * T;
    for (let n = 1; n < when.length; n++) T = max(T, sqrt((6 * hypot(at[n][0] - at[n - 1][0], at[n][1] - at[n - 1][1])) / max(hold, 1e-3)) / (when[n] - when[n - 1]));       // 6: the hardest moment of ease()
    return min(T, most);
  }
  pullTime() { return 0.55 * sqrt(max(0.2, this.mech.reach / 0.4)); }

  /** Where a hand goes to the floor (ahead: 1) and where it lets go (0), seen from the trunk, for the way that is wanted. */
  gripSpot(hand, ahead, move) {
    const long = this.strokeLong(hand), { from, to, y } = this.line(hand), mid = [(from + to) / 2, y];
    const d = [move.v[0] - move.w * (mid[1] - this.pivot[1]), move.v[1] + move.w * (mid[0] - this.pivot[0])], l = hypot(...d) || 1, way = mul2(d, 1 / l);
    return [mid[0] + (ahead - 0.5) * long * way[0], mid[1] + (ahead - 0.5) * long * way[1], this.low];
  }

  /**
   * The angles by which a hand gets over the floor: straight up off it (joints that turn evenly take it along an arc, and as long as it touches that shoves the
   * body back), across, and straight down. As low as it goes without touching, for an arm that folds far throws its weight about: the lowest of five heights
   * at which the whole way is clear.
   */
  overFrom(h, s, last, wide) {
    const { model, limits } = this.mech, { body } = model.links[0], start = Float64Array.from(model.q), tip = body.toLocal(this.tipOf(h).p), local = model.links[h.piece].body.toLocal(this.tipOf(h).p), pick = (q) => h.chain.map((i) => q[i - 1]);
    const with0 = (list) => { const q = Float64Array.from(start); h.chain.forEach((i, k) => { q[i - 1] = list[k]; }); return q; }, tipAt = (q) => place(pose(model, q)[h.piece], h.at);
    const to = (q, p, at) => reachFor(model, q, [{ piece: h.piece, p, to: at, flat: false }], { limits, tries: 15 }), clear = (q) => min(this.armAt(h, q).low, tipAt(q)[2]) > this.low + 0.01 * h.reach;
    for (const rise of [0.07, 0.09, 0.11, 0.14, 0.2]) {
      const off = to(start, local, [tip[0], tip[1], max(tip[2], this.low) + 0.03 * h.reach]).q, up = to(off, local, [tip[0], tip[1], max(tip[2], this.low) + rise * h.reach]).q, way = { off, up };
      if (last) {
        const q1 = with0(last), p = tipAt(q1);
        way.near = to(q1, h.at, [p[0], p[1], p[2] + 0.03 * h.reach]).q;
        way.above = to(way.near, h.at, [p[0], p[1], p[2] + min(rise, 0.14) * h.reach]).q;
        const u = tipAt(up), v = tipAt(way.above), mid = to(up, h.at, [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, max(u[2], v[2])]);
        if (mid.miss < 0.03 * h.reach && clear(mid.q) && h.chain.every((i) => abs(mid.q[i - 1] - up[i - 1]) < 1.6 && abs(way.above[i - 1] - mid.q[i - 1]) < 1.6)) way.mid = mid.q;
      }
      for (const what of ['off', 'up', 'mid', 'above', 'near']) s[`${what} ${h.name}`] = way[what] ? pick(way[what]) : undefined;
      if (!last) return;
      const list = [pick(up), way.mid ? pick(way.mid) : wide, pick(way.above)];
      if ([0, 1].every((n) => [0, 0.25, 0.5, 0.75].every((x) => clear(with0(list[n].map((q, k) => q + x * (list[n + 1][k] - q))))))) return;
    }
  }

  /** An arm from where it was, over the floor, to other angles: x from 0 to 1. */
  carry(h, s, x, last) {
    const { model } = this.mech, s0 = s[h.name], from = s0 ?? (s[h.name] = h.chain.map((i) => model.q[i - 1])), over = this.line(h).over ?? last ?? from, a = clamp(x, 0, 1);
    if (!s0) this.overFrom(h, s, last && s.phase !== 'home' ? last : null, over);
    const up = s[`up ${h.name}`] ?? from;
    last ??= from;
    const way = s[`way ${h.name}`] = [from, s[`off ${h.name}`] ?? up, up, s[`mid ${h.name}`] ?? over, s[`above ${h.name}`] ?? last, s[`near ${h.name}`] ?? last, last], when = CARRY, n = a >= 1 ? when.length - 2 : when.findIndex((t) => t > a) - 1, b = ease((a - when[n]) / (when[n + 1] - when[n]));
    h.chain.forEach((i, k) => { if (!this.waist.some((w) => w.i === i)) this.angles[model.links[i].link.id] = way[n][k] + b * (way[n + 1][k] - way[n][k]); });
  }

  /**
   * Stroke by stroke: the hands go forward over the floor, take hold, and the body is led past them. Its arms are led by their angles: the places on the floor
   * stay where they are, and the body is a little further on in what they are told than it is in truth. Returns true while the arms are at it.
   */
  crawl(dt, want) {
    const { mech, pullers } = this, { model } = mech, ask = this.asked(want), body = model.links[0].body, T = this.pullTime(), W = model.mass * GRAVITY, goal = {}, tau = new Float64Array(model.n);
    this.push = [0, 0]; this.turnBy = 0; this.holds = new Set(); this.pullTo = null; this.aims = new Map(); this.twist = { v: [0, 0], w: 0 };
    this.moving = ask.moving && pullers.length > 0;
    mech.mode = this.moving ? 'crawl' : 'stand';
    let s = this.stroke;
    if (!this.moving && !s) return false;
    const begin = (phase, move) => (s = this.stroke = { phase, t: 0, move, went: 0 });
    const top = max(this.facts.top, 0.02), move = { v: mul2(ask.v, 1 / max(1, hypot(...ask.v) / top)), w: clamp(ask.w, -this.facts.spin, this.facts.spin) };
    if (!this.moving) { if (s.phase !== 'home') begin('home', s.move); } else if (!s || s.phase === 'home') begin('over', move);
    s.t += dt;
    for (let i = 0; i < model.n; i++) tau[i] = model.h[6 + i];
    const long = min(...pullers.map((h) => this.strokeLong(h))), size = max(hypot(...s.move.v), abs(s.move.w) * mech.reach, 1e-6);
    const from = (h) => (s[`to ${h.name}`] ??= this.handAt(h, this.gripSpot(h, 1, s.move)));
    if (s.phase !== 'pull') {
      this.angles = {};
      for (const h of pullers) this.carry(h, s, s.t / (s.T ?? T), s.phase === 'home' ? h.chain.map((i) => mech.q0[i - 1]) : from(h));
      s.T ??= this.overTime(pullers.map((h) => [h, s[`way ${h.name}`]]), CARRY);
      this.overT = s.T;
      for (const h of pullers) for (const i of h.chain) { const q = this.angles[model.links[i].link.id]; if (q !== undefined) goal[i - 1] = q; }
      this.angles = null;
      if (s.phase === 'home') { if (s.t > s.T) this.stroke = null; } else if (s.t > s.T && (pullers.every((h) => this.tipOf(h).p[2] < 2 * TOUCH) || s.t > 1.5 * s.T)) begin('pull', s.move);
      this.led(goal, tau, dt);
      return true;
    }
    // pull: what is left of a stroke's time
    const time = clamp(long / size - 1.4 * (this.overT ?? T), 0.7 * T, 4 * T), k = long / size / time, V = mul2(s.move.v, k), spin = s.move.w * k, grip = this.gripOfHand(pullers[0]), drag = this.bellyGrip();
    s.at ??= [...this.at]; s.yaw ??= this.heading; s.on ??= 0;
    const there = (x) => { const yaw = s.yaw + spin * x, d = rot2(V, s.yaw + 0.5 * spin * x); return { at: [s.at[0] + d[0] * x, s.at[1] + d[1] * x], yaw }; };
    let to = there(s.on + dt);
    const lag = (p) => hypot(p.at[0] - this.at[0], p.at[1] - this.at[1]) + abs(wrap(p.yaw - this.heading)) * mech.reach;
    if (lag(to) < 0.3 * long || lag(to) < lag(there(s.on))) s.on += dt; else to = there(s.on);
    // N down for every hand: enough to hold more than the belly rubs with, and never so much that it lifts itself off
    const N = min((1.4 * W * drag) / (grip + drag), 0.45 * W) / pullers.length, turnBack = wrap(this.heading - to.yaw);
    let straight = false;
    for (const h of pullers) {
      const g = (s[h.name + ' on'] ??= (() => { const p = this.tipOf(h).p; return { at: [p[0], p[1]], local: model.links[h.piece].body.toLocal(p) }; })());
      const d = rot2([g.at[0] - to.at[0], g.at[1] - to.at[1]], turnBack), start = Float64Array.from(model.q);
      h.chain.forEach((i, j) => { if (g.q) start[i - 1] = g.q[j]; });
      const { q, miss } = reachFor(model, start, [{ piece: h.piece, p: g.local, to: body.toLocal([this.at[0] + d[0], this.at[1] + d[1], this.ground() - 0.01 * h.reach]), flat: false }], { limits: mech.limits, tries: 5 });
      if (miss > 0.06 * h.reach) straight = true;
      g.q = h.chain.map((i) => q[i - 1]);
      h.chain.forEach((i) => { if (!this.waist.some((w) => w.i === i)) goal[i - 1] = q[i - 1]; });
      const J = this.J ??= new Float64Array(6 * model.nv), p = model.links[h.piece].body.toWorld(g.local), way = [to.at[0] - this.at[0], to.at[1] - this.at[1]], l = hypot(...way), F = l > 1e-3 ? mul2(way, (min(1, l / (0.05 * long)) * (drag * (W - N * pullers.length))) / l / pullers.length) : [0, 0];
      model.point(h.piece, p, J, 0);
      for (const i of h.chain) tau[i - 1] -= F[0] * J[5 + i] + F[1] * J[model.nv + 5 + i] + N * J[2 * model.nv + 5 + i];
      if (p[2] < TOUCH) this.holds.add(h.name);
    }
    this.led(goal, tau, dt);
    const { go } = this, moves = hypot(...go) + abs(this.round) * mech.reach;
    s.went += moves * dt;
    s.still = moves < 0.1 * k * size && s.t > 0.25 * T ? (s.still ?? 0) + dt : 0;
    if (s.on > time || straight || s.still > 0.3 * T || s.t > 3 * time) {
      if (s.went < 0.1 * long) { this.stuck = (this.stuck ?? 0) + 1; if (this.stuck === 3) mech.say(`pulls and does not move: its hands hold with about ${n2(pullers.reduce((a, h) => a + this.pullOf(h), 0))} N, its belly with ${n2(drag * W)}`); } else this.stuck = 0;
      begin('over', move);
    }
    return true;
  }

  /** The angles with which a hand lies at a place of the floor, seen from the trunk. */
  handAt(h, to) {
    const { mech } = this, { model } = mech, { at } = this.line(h), start = Float64Array.from(model.q);
    if (!at.length) return null;
    const near = at.reduce((a, b) => (abs(b.x - to[0]) < abs(a.x - to[0]) ? b : a));
    h.chain.forEach((i, k) => { start[i - 1] = near.q[k]; });
    const limits = mech.limits.map((l, j) => (h.chain.includes(j + 1) && !this.waist.some((w) => w.i === j + 1) ? l : [start[j], start[j]])), { q } = reachFor(model, start, [{ piece: h.piece, p: h.at, to, flat: false }], { limits, tries: 20 });
    return h.chain.map((i) => q[i - 1]);
  }

  /** The lowest point of a hand now. */
  tipOf(hand) {
    const { body } = this.mech.model.links[hand.piece], skin = this.skins.find((s) => s.piece === hand.piece);
    let best = body.toWorld(hand.at);
    if (skin) for (const p of skin.points) { const w = body.toWorld(p); if (w[2] < best[2] - 1e-4) best = w; }
    return { p: best, v: body.velocityAt(best) };
  }

  // ---- wishes -> torques ------------------------------------------------------------------------------

  /** Every place where the floor may push, with what it may push there. */
  corners() {
    const { mech } = this, out = [], W = mech.model.mass * GRAVITY;
    for (const r of this.rolls) {
      r.first = out.length;
      r.count = 0;
      if (!r.on) continue;
      const spots = r.leg || this.rolls.length < 3 && r.kind !== 'track' ? [r.p] : r.spots, u = r.d, v = [-u[1], u[0]], load = max(r.N, 0.1 * W);
      const along = r.motor?.ok() && !(r.askew > 0.35) ? min(0.9 * r.grip, r.most(r.rate) / load) : 0.01;
      spots.forEach((at, i) => {
        // Dragged sideways it is only when the way that is wanted asks for it, as in a turn on tracks: then the floor holds against it with all its grip. A tread that
        // merely drifts may push back either way: taken for a sliding one it would push the wrong way, and the legs would let go of it
        const V = this.speedAt(at, this.drift), need = V[0] * v[0] + V[1] * v[1], drags = r.steer === null && abs(need) > 0.6 * SLIDES, g = r.grip * r.across, t = abs(r.lever(this)), hold = -0.9 * g * Math.tanh(need / SLIDES) * (r.aside ? t / hypot(t, r.aside) : 1);
        const fore = drags && r.aside ? min(along, 0.9 * r.grip * max(0.5, r.aside / hypot(t, r.aside))) : along;                       // one grip, along the slip: what holds sideways is not there for pushing
        const edges = drags ? [1, -1, 1, -1].map((s) => [s * fore * u[0] + hold * v[0], s * fore * u[1] + hold * v[1]])
          : [[along * u[0], along * u[1]], [-along * u[0], -along * u[1]], [0.85 * g * v[0], 0.85 * g * v[1]], [-0.85 * g * v[0], -0.85 * g * v[1]]];
        out.push({ piece: r.piece, at, key: `${r.name}${i}`, grip: r.grip, along: u, edges, drags, r });
        r.count++;
      });
    }
    for (const l of this.feet) {
      const f = mech.feet.get(l.name);
      if (f.swing) continue;
      f.corners.forEach((at, i) => { if (at[2] < TOUCH) out.push({ piece: l.piece, at, key: `${l.name}${i}`, grip: 0.55, along: [cos(this.heading), sin(this.heading)], foot: l }); });
    }
    if (this.crawls || this.skids || this.leaning() || out.length < 3) {
      const mine = new Map(this.pullers.map((h) => [h.piece, h]));
      for (const s of this.touch()) {
        const hand = mine.get(s.piece), holds = hand && this.holds?.has(hand.name);
        if (hand && !holds) continue;                                          // on its way: it presses on nothing
        const { body } = mech.model.links[s.piece];
        s.at.forEach((at, i) => {
          const V = holds ? [0, 0] : this.moving && this.crawls && this.twist ? this.speedAt(at) : [0, 0], is = body.velocityAt(at), slide = hypot(V[0], V[1]) > 0.01 ? V : hypot(is[0], is[1]) > SLIDES ? is : null;
          const c = { piece: s.piece, at, key: `skin${s.piece}.${i}`, grip: (holds ? 0.85 : 0.9) * s.grip, along: [cos(this.heading), sin(this.heading)], skin: true, holds };
          if (slide && !holds) { const l = hypot(slide[0], slide[1]), g = s.grip; c.edges = [0, 1, 2, 3].map(() => [-g * slide[0] / l, -g * slide[1] / l]); c.drags = true; }
          out.push(c);
        });
      }
    }
    return out;
  }

  solve(dt, want) {
    const { mech } = this, { model, whole, legs, feet, hands } = mech, { nv, n } = model;
    mech.limitsNow(want);
    const corners = this.corners(), J = this.J ??= new Float64Array(6 * nv);
    if (this.J.length < 6 * nv) this.J = new Float64Array(6 * nv);
    whole.begin(corners);
    const m = model.mass, row = new Float64Array(3 * nv);
    for (let a = 0; a < 3; a++) for (let c = 0; c < nv; c++) row[a * nv + c] = model.M[a * nv + c] / m;
    const drift = [model.h[0] / m, model.h[1] / m, model.h[2] / m - GRAVITY], hips = want.hips ?? {};
    let push = this.push;
    if (this.leanTo && this.carried) { const w2 = mech.w * mech.w; push = [push[0] + 0.9 * w2 * (this.leanTo[0] - mech.capture[0]), push[1] + 0.9 * w2 * (this.leanTo[1] - mech.capture[1])]; }
    if (this.balances || this.carried) { whole.wish(row, 0, push[0] - drift[0], 60); whole.wish(row, 1, push[1] - drift[1], 60); } else {
      // it steers what it stands on, not its weight: or it would throw its arms about to help the wheels
      const a0 = model.point(this.root, [this.at[0], this.at[1], this.ground()], J, 0);
      for (const a of [0, 1]) whole.wish(J, a, push[a] - a0[a], 60);
    }
    if (this.root) { const r0 = model.turn(this.root, J, 0); whole.wish(J, 2, this.turnBy - r0[2], 6); }
    const frame = model.links[0].body, d0 = model.turn(0, J, 0);
    if (!this.root) whole.wish(J, 2, this.turnBy - d0[2], 6);
    if (this.carried) {
      // a trunk on legs is held upright and at its height by them
      const base = min(...legs.map((l) => mech.feet.get(l.name).at[2])), high = base + mech.h0 + clamp(hips.height ?? 0, -0.5 * mech.h0, 0.03 * mech.h0);
      mech.high = mech.high === undefined ? model.com[2] : mech.high + clamp(high - mech.high, -0.6 * dt, 0.6 * dt);
      whole.wish(row, 2, clamp(90 * (mech.high - model.com[2]) - 17 * model.vel[2], -6, 9) - drift[2], 30);
      const e = turnTo(frame.rot, mech.lean({ hips: { bend: hips.bend, lean: hips.lean } })), tight = 140;
      // on one line of wheels the pitch of the trunk gives way to balance: legs bring it upright as far as that leaves them room
      const ways = this.balances ? [[cos(this.heading), sin(this.heading), 2.2], [-sin(this.heading), cos(this.heading), 0.2]] : [[1, 0, 2.2], [0, 1, 2.2]];
      for (const [x, y, weight] of ways) {
        const R = new Float64Array(nv);
        for (let c = 0; c < nv; c++) R[c] = x * J[c] + y * J[nv + c];
        whole.wish(R, 0, tight * (x * e[0] + y * e[1]) - 2 * sqrt(tight) * (x * frame.ang[0] + y * frame.ang[1]) - x * d0[0] - y * d0[1], weight);
      }
    } else if (this.crawls) {
      const e = turnTo(frame.rot, flatAt(this.heading));                         // arms that pull hard would lift it off its belly
      for (const a of [0, 1]) whole.wish(J, a, clamp(60 * e[a], -15, 15) - 12 * frame.ang[a] - d0[a], 6);
    } else if (this.balances && !this.cart) {
      const e = turnTo(frame.rot, flatAt(this.heading)), side = [cos(this.heading), sin(this.heading)], roll = e[0] * side[0] + e[1] * side[1], rate = frame.ang[0] * side[0] + frame.ang[1] * side[1];
      const R = new Float64Array(nv);
      for (let c = 0; c < nv; c++) R[c] = side[0] * J[c] + side[1] * J[nv + c];
      whole.wish(R, 0, 100 * roll - 20 * rate - side[0] * d0[0] - side[1] * d0[1], 2);
    }
    this.contacts(corners, J, dt);
    this.reach(want, J, dt);
    this.posture(want, dt);
    whole.thrift(2e-7 * (400 / m) ** 2);
    if (!this.crawls && !this.feet.length && corners.length > 1) {                    // who steps decides himself which foot carries
      const N = this.bear(corners), dear = 60 / (0.075 * m * GRAVITY) ** 2;
      corners.forEach((c, k) => whole.share(k, N[k], dear));
      for (const r of this.rolls) if (r.on) r.N = max(0.02 * m * GRAVITY, N.slice(r.first, r.first + r.count).reduce((s, x) => s + x, 0));
    }
    const out = whole.solve({ lo: mech.lo, hi: mech.hi });
    mech.solved = out;
    if (!out) { mech.bad = (mech.bad ?? 0) + 1; this.roller(dt, null); return; }
    for (const f of mech.feet.values()) f.N = 0;
    for (const r of this.rolls) { r.F = 0; r.load = 0; }
    corners.forEach((c, k) => {
      const x = (d) => out.acc[n + 4 * k + d], N = out.push[k];
      if (c.foot) mech.feet.get(c.foot.name).N += N;
      if (!c.r) return;
      let F = 0;
      c.edges.forEach((e, d) => { F += x(d) * (e[0] * c.along[0] + e[1] * c.along[1]); });
      c.r.F += F; c.r.load += N;
    });
    if (this.feet.length) for (const r of this.rolls) if (r.on) r.N += 0.2 * (max(r.load, 0.02 * m * GRAVITY) - r.N);
    const joints = {};
    for (let i = 0; i < n; i++) {
      const { link } = model.links[i + 1];
      // the legs of a cart are stiff: what the floor does to them that nobody reckoned with does not bend them
      joints[link.index] = this.cart && this.legJoints.has(i) ? this.stiff(i, out.tau[i]) : { tau: clamp(out.tau[i] + this.loose(i, out.acc[i]), mech.lo[i], mech.hi[i]), q: model.q[i], w: model.w[i] + 0.5 * dt * clamp(out.acc[i], -500, 500), kp: 0, kd: 0.004 * (mech.hi[i] || 0) };
    }
    mech.joints = joints;
    mech.effort = out.tau;
    this.roller(dt, joints);
    void feet; void hands;
  }

  // The planner already accounted for the mass carried at each joint. Compensate only
  // for the drive's own implicit damping. A second correction based on carried mass
  // fought the solver, especially at the hip where the motor itself has little inertia.
  stiff(i, tau) {
    const { mech } = this, most = mech.hi[i] || 0, kp = most / 0.08, kd = 0.06 * kp;
    return { tau: clamp(tau, -most, most) * (1 + (kp / HZ + kd) * this.easyOf(i)), q: mech.goal[i], w: 0, kp, kd };
  }
  /** rad/s a drive gives its own link for every N m within a step. */
  easyOf(i) { const s = this.mech.motors[i]; return (s?.node?.g?.gain ?? 0) * (s?.node?.s ?? 1) ** 2; }
  /** N m that get a joint going which stands still: a drive makes up for its own friction only once it turns. */
  loose(i, acc) { const dry = this.mech.motors[i]?.node?.baseCoul ?? 0, w = abs(this.mech.model.w[i]); return dry && w < 0.15 ? 0.8 * dry * (1 - w / 0.15) * clamp(acc / 25, -1, 1) : 0; }

  /** What stands stays where it stands, what rolls keeps to its line, what is in the air goes where it should. */
  contacts(corners, J, dt) {
    const { mech } = this, { model, whole, legs } = mech;
    for (const c of corners) {
      if (c.foot) continue;
      const { body } = model.links[c.piece], a0 = model.point(c.piece, c.at, J, 0), v = body.velocityAt(c.at), nv = model.nv;
      if (c.skin && !c.holds) { if (v[2] < 0.02) whole.wish(J, 2, -20 * v[2] - a0[2], this.crawls ? 0.5 : 20); continue; }
      // A leg with a wheel can move under load. Dampen normal and lateral motion
      // at the contact as on every other wheel, leaving rolling unconstrained.
      whole.wish(J, 2, -clamp(60 * max(0, c.at[2] - 0.004), 0, 3) - 25 * v[2] - a0[2], c.holds ? 60 : 400);
      if (c.holds) { for (let a = 0; a < 2; a++) whole.wish(J, a, -25 * v[a] - a0[a], 200); continue; }
      if (c.drags || c.r.across < 0.3) continue;
      const s = [-c.along[1], c.along[0]], R = new Float64Array(nv);
      for (let k = 0; k < nv; k++) R[k] = s[0] * J[k] + s[1] * J[nv + k];
      whole.wish(R, 0, -25 * (s[0] * v[0] + s[1] * v[1]) - s[0] * a0[0] - s[1] * a0[1], 200);
    }
    // Wheels at the ends of legs keep their place under the trunk. It is the axle that goes there: the floor is always touched right under it, however the shin turns
    for (const r of this.rolls) {
      if (!r.leg || !r.on || !this.carried) continue;
      const a0 = model.point(r.piece, r.c, J, 0), v = r.body.velocityAt(r.c), c = model.com, cv = model.vel, yaw = this.heading, spot = rot2(r.leg.spot, yaw);
      const u = r.u, e = (c[0] + spot[0] - r.p[0]) * u[0] + (c[1] + spot[1] - r.p[1]) * u[1], turn = -this.round * spot[1] * u[0] + this.round * spot[0] * u[1], de = cv[0] * u[0] + cv[1] * u[1] + turn - v[0] * u[0] - v[1] * u[1], R = new Float64Array(model.nv);
      for (let k = 0; k < model.nv; k++) R[k] = u[0] * J[k] + u[1] * J[model.nv + k];
      r.back = 5 * e;                                                          // m/s the wheel itself goes faster to be back under the trunk
      whole.wish(R, 0, this.push[0] * u[0] + this.push[1] * u[1] + 90 * e + 18 * de - u[0] * a0[0] - u[1] * a0[1], 8);
    }
    for (const leg of this.feet) this.foot(leg, mech.feet.get(leg.name), J, dt);
    void legs;
  }

  foot(leg, f, J, dt) {
    const ways = (leg.turns ??= leg.chain.some((i) => abs(this.mech.model.links[i].axis[2]) > 0.5) ? 3 : 2) === 3 ? [0, 1, 2] : [0, 1];              // without an upright joint a sole turns with the body
    const { mech } = this, { model, whole } = mech, { body } = model.links[leg.piece];
    // A leg without an ankle tips its sole as it swings: it stands on an edge of it, and that edge is what stays where it is
    leg.ankles ??= leg.chain.filter((i) => abs(this.mech.model.links[i].axis[2]) < 0.5 && abs(this.mech.model.links[i].axis[leg.across ??= acrossOf(this.mech.model, leg)]) > 0.7).length > 2;
    if (!f.swing) {
      const low = min(...f.corners.map((c) => c[2])), on = f.corners.filter((c) => c[2] < low + 0.004), p = on.length > 2 ? f.at : mul(on.reduce(add, [0, 0, 0]), 1 / on.length);
      const a0 = model.point(leg.piece, p, J, 0), v = body.velocityAt(p), up = low > TOUCH;
      for (let a = 0; a < 3; a++) whole.wish(J, a, (a === 2 ? -clamp((up ? 250 : 60) * max(0, low - 0.004), 0, up ? 14 : 3) : 0) - 25 * v[a] - a0[a], up ? 30 : 300);
      if (leg.corners.length < 3 || (!leg.ankles && on.length < 3)) return;
      const b0 = model.turn(leg.piece, J, 3), e = turnTo(body.rot, flatAt(f.yaw)), flat = f.corners.filter((c) => c[2] < TOUCH).length < 3;
      for (const a of ways) whole.wish(J, 3 + a, (flat ? 160 * e[a] : 0) - 25 * body.ang[a] - b0[a], leg.ankles ? 6 : 0.5);
      return;
    }
    const s = f.swing, { t, T } = this.gait, x = clamp(t / (0.94 * T), 0, 1), k = 1 / (0.94 * T), c = ease(x), c1 = easeRate(x) * k;
    s.now ??= [...s.to];
    const quick = 1 - exp(-dt / 0.03);
    s.now = [s.now[0] + quick * (s.to[0] - s.now[0]), s.now[1] + quick * (s.to[1] - s.now[1])];
    const bump = 64 * (x * (1 - x)) ** 3, bump1 = 192 * (x * (1 - x)) ** 2 * (1 - 2 * x) * k, late = t > T ? -0.25 * (t - T) : 0;
    const goal = [s.from[0] + c * (s.now[0] - s.from[0]), s.from[1] + c * (s.now[1] - s.from[1]), s.from[2] * (1 - c) + s.high * bump + late], rate = [c1 * (s.now[0] - s.from[0]), c1 * (s.now[1] - s.from[1]), -s.from[2] * c1 + s.high * bump1 + (late ? -0.25 : 0)];
    const a0 = model.point(leg.piece, f.at, J, 0);
    for (let a = 0; a < 3; a++) whole.wish(J, a, clamp(420 * (goal[a] - f.at[a]) + 38 * (rate[a] - f.vel[a]), -60, 60) - a0[a], 12);
    if (leg.corners.length < 3 || !leg.ankles) return;
    const b0 = model.turn(leg.piece, J, 3), e = turnTo(body.rot, flatAt(s.yaw0 + c * wrap(this.heading - s.yaw0)));
    for (const a of ways) whole.wish(J, 3 + a, clamp(300 * e[a] - 32 * body.ang[a], -300, 300) - b0[a], 0.25);
  }

  /**
   * Where its weight will lie over what it stands on, as far as that decides whether it stays up: where it is now, and how it tips already. Not how fast it rolls,
   * and not what its arms throw about, for they take that back when they stop. With the speed of the whole weight instead every quick arm looked like a fall:
   * the hand was held where it was, its joints were sent on, and the two of them threw the body over (Kit, 25 Dec).
   */
  tipping() {
    const { mech } = this, { model } = mech, { ang } = model.links[this.root].body, k = max(0.02, model.com[2] - this.ground()) / mech.w;
    const tilt = clamp((acos(clamp(mech.up, -1, 1)) - 0.015) / 0.05, 0, 1);         // flat on its treads it only shivers when an arm starts
    return [model.com[0] + tilt * k * ang[1], model.com[1] - tilt * k * ang[0]];
  }

  /** kg of an arm with all that hangs on it, from the joint after the waist on. */
  armMass(hand) {
    const { links } = this.mech.model, first = hand.chain.find((i) => !this.waist?.some((x) => x.i === i)) ?? hand.piece;
    return links.reduce((sum, l, i) => { for (let k = i; k > 0; k = links[k].parent) if (k === first) return sum + l.body.mass; return sum; }, 0) || 0.1;
  }

  /** Hands go where they are told, as far as the body stays up: a reach that would tip it is stopped short, and told. */
  reach(want, J, dt) {
    const { mech } = this, { model, hands } = mech, asks = this.pullTo ?? want.hands ?? {};
    let edge = null;
    if (this.stands && this.hull.length > 2 && !this.crawls) {
      edge = nearestEdge(this.hull, this.carried ? mech.capture : this.tipping());
      const rest = this.restRoom ??= max(0.012, 0.3 * min(this.room.front, this.room.back, this.room.left, this.room.right));
      edge.want = rest;
    }
    let held = null;
    for (const hand of hands) {
      let goal = this.pullTo ? (this.pullTo[hand.name] ? { at: this.pullTo[hand.name], hard: 0.6, tip: true } : null) : asks[hand.name];
      if (this.holds?.has(hand.name)) goal = null;
      if (goal?.at && edge && !goal.tip) {
        const body = model.links[hand.piece].body, p = body.toWorld(hand.at), out = mul2(edge.n, -1), x = p[0] * out[0] + p[1] * out[1], g = goal.at[0] * out[0] + goal.at[1] * out[1], base = this.at[0] * out[0] + this.at[1] * out[1];
        // The weight of the arm goes out with the hand, about 0.6 of the way: as far as that leaves the whole of it over what it stands on, and back when it is past that
        const heavy = hand.heavy ??= this.armMass(hand), room = x - base + clamp((edge.d - edge.want) * model.mass / (0.6 * heavy), -0.5 * hand.reach, 2 * hand.reach);
        if (hand.leash !== undefined && hypot(hand.leashTo[0] - out[0], hand.leashTo[1] - out[1]) > 0.6) hand.leash = undefined;
        hand.leash = hand.leash === undefined ? room : hand.leash + (1 - exp(-dt / 0.03)) * (room - hand.leash); hand.leashTo = out;
        if (g - base > hand.leash) {
          const short = g - base - hand.leash;
          goal = { ...goal, at: [goal.at[0] - short * out[0], goal.at[1] - short * out[1], goal.at[2]], vel: goal.vel?.map((q, a) => (a < 2 ? q - max(0, goal.vel[0] * out[0] + goal.vel[1] * out[1]) * out[a] : q)) };
          held = { to: this.nameOf(out), by: 'reach', short, hand: hand.name };
        }
      } else if (hand.leash !== undefined) hand.leash = undefined;
      hand.short = false;
      hand.goal = goal ?? (this.holds?.has(hand.name) || !!this.angles && this.pullers.includes(hand));                         // whoever is at work is not held at rest
      if (hand.goal === true) { mech.reachOut(hand, null, J); continue; }
      if (goal?.tip) { this.tipTo(hand, goal, J); continue; }
      if ((goal?.hard ?? 0) > 0.75 && goal.vel) this.blow(hand, goal, J);
      mech.reachOut(hand, goal, J, this.stands && !this.balances && !this.carried ? 12 : 1);
      hand.short = held?.hand === hand.name;
      if (hand.short) hand.miss = held.short;
    }
    if (held) { if (this.tips?.by !== 'reach') mech.say(`${held.hand} is stopped ${Math.round(1000 * held.short)} mm short: further out and it would tip over to the ${held.to}`); this.tips = held; } else if (this.tips?.by === 'reach') this.tips = null;
  }

  /** Before a blow lands: would what comes back through the arm throw it over? */
  blow(hand, goal, J) {
    const { mech } = this, { model } = mech, v = goal.vel, s = hypot(...v);
    if (s < 1 || mech.time - (hand.weighed ?? -9) < 0.5) return;
    hand.weighed = mech.time;
    const d = mul(v, 1 / s), { body } = model.links[hand.piece], at = body.toWorld(hand.at), r = sub(at, body.com), turn = cross(r, d);
    const heft = 1 / (1 / body.mass + dot(turn, body.invI(turn))), Ns = heft * s, h = max(0.02, model.com[2]), back = [-d[0], -d[1]], l = hypot(...back);
    if (l < 0.3 || !this.hull.length) return;
    const way = mul2(back, 1 / l), room = max(...this.hull.map((p) => (p[0] - mech.capture[0]) * way[0] + (p[1] - mech.capture[1]) * way[1]));
    // it goes back with Ns / M at the height of its weight and turns with Ns (z - h): both shift where it would come to rest
    const shift = Ns * l * (1 + max(0, (at[2] - h) / h)) / (model.mass * mech.w);
    if (shift > room) { this.tips = { to: this.nameOf(way), by: 'blow', short: shift - room }; mech.say(`that blow with ${hand.name} (${n2(Ns)} N s at ${n2(at[2])} m) throws it over to the ${this.tips.to} if it meets something solid: strike lower, softer, or from a wider base`); } else if (this.tips?.by === 'blow') this.tips = null;
    void J;
  }

  nameOf(d) { const [x, y] = rot2(d, -this.heading); return abs(x) >= abs(y) ? (x > 0 ? 'front' : 'back') : y > 0 ? 'left' : 'right'; }

  /** The lowest point of a hand to a place, as a foot would go. */
  tipTo(hand, goal, J) {
    const { model, whole } = this.mech, { p, v } = this.tipOf(hand), a0 = model.point(hand.piece, p, J, 0);
    hand.now = p; hand.vel = v; hand.miss = 0;
    for (let a = 0; a < 3; a++) whole.wish(J, a, clamp(260 * (goal.at[a] - p[a]) - 28 * v[a], -80, 80) - a0[a], goal.down && a < 2 ? 0.15 : 3);
  }

  /** Every joint that nobody asked for something goes back to how it was drawn. */
  posture(want, dt) {
    const { mech } = this, { model, whole, limits, hands } = mech, { n } = model, tone = want.tone ?? 0.8, hips = want.hips ?? {}, asked = { ...want.joints };
    for (const h of hands) if (h.short) for (const i of h.chain) delete asked[model.links[i].link.id];         // its hand is stopped short: its joints are not sent on alone
    for (const [id, q] of this.aims ?? []) asked[id] ??= q;
    Object.assign(asked, this.angles);
    for (const does of ['turn', 'bend', 'lean']) {
      if (!hips[does] || ((this.carried || this.cart) && does !== 'turn')) continue;
      const j = this.waist.filter((x) => x.does === does);
      if (!j.length) { this.tell(`hips ${does}`, does === 'turn' ? 'it has no waist: it turns as a whole' : `it has no joint that would let its trunk ${does}`); continue; }
      for (const x of j) { const { id } = model.links[x.i].link; asked[id] ??= mech.q0[x.i - 1] + x.way * hips[does] / j.length; }
    }
    if ((hips.forward || hips.left || hips.height) && !this.carried && !this.cart) this.tell('hips', 'its trunk has no legs under it: it can turn and bend, not shift or duck');
    const busy = new Set(hands.flatMap((h) => (h.goal ? h.chain.map((i) => i - 1) : []))), rest = this.carried ? 0.1 : this.balances ? 0.3 : 1;
    const legJoint = this.legJoints;
    mech.goal ??= Float64Array.from(model.q);
    if (mech.goal.length !== n) mech.goal = Float64Array.from(model.q);
    mech.tilt(dt);
    for (let i = 0; i < n; i++) {
      if (mech.gyros.some((g) => g.i === i + 1)) continue;
      if (this.wheelJoints.has(i)) { whole.joint(i, 0, 1e-3); continue; }
      const { id } = model.links[i + 1].link, given = asked[id], led = typeof given === 'object' && given ? given : null, q = model.q[i], w = model.w[i], [a0, b0] = limits[i];
      // the end of its way: brake before it
      if (q + 0.05 * w > b0 - 0.015) whole.joint(i, clamp(500 * (b0 - 0.015 - q) - 45 * w, -400, 60), 0.4);
      else if (q + 0.05 * w < a0 + 0.015) whole.joint(i, clamp(500 * (a0 + 0.015 - q) - 45 * w, -60, 400), 0.4);
      // mech-a: an arm on its way comes as { q, w, hard }: angle and speed of each joint, already within stops and motor speed
      if (led && !legJoint.has(i)) {
        const k = 250 + 650 * (led.hard ?? 0.4), at = 6 + i, can = (0.9 * min(mech.hi[i], -mech.lo[i])) / max(model.M[at * model.nv + at], 1e-4), much = clamp(can, 20, 600);
        mech.goal[i] = led.q;
        whole.joint(i, clamp(k * (led.q - q) + 2 * sqrt(k) * (led.w - w), -much, much), 0.04 + 0.06 * (led.hard ?? 0.4));
        continue;
      }
      const held = this.cart && legJoint.has(i) && !!this.legsAt, to = (led ? led.q : given) ?? (held ? this.legsAt[i] : undefined), inLeg = legJoint.has(i), k = to !== undefined ? 200 : inLeg ? 40 : 60 + 120 * tone, most = 7 * dt;
      const goal = clamp(to ?? mech.q0[i], limits[i][0] + 0.01, limits[i][1] - 0.01);
      mech.goal[i] += clamp(goal - mech.goal[i], -most, most);
      if (held) { whole.joint(i, clamp(1600 * (mech.goal[i] - q) - 80 * w, -400, 400), 4); continue; }
      whole.joint(i, clamp(k * (mech.goal[i] - model.q[i]) - 2 * sqrt(k) * model.w[i], -400, 400), inLeg ? (to !== undefined ? 0.05 : 0.0012) : to !== undefined ? 4 : busy.has(i) ? 0.0006 : rest);            // an angle that is named wins over a place for the same arm
    }
  }

  /** The motors of wheels and tracks: the push the body needs there, and the speed the floor goes by with. */
  roller(dt, joints) {
    const { mech } = this, M = mech.model.mass, n = max(1, this.driven.length), axle = this.balances && this.rolls.some((r) => r.on);
    this.throttle.clear();
    const u = [cos(this.heading), sin(this.heading)], way = (r) => (r.u[0] * u[0] + r.u[1] * u[1] < 0 ? -1 : 1);                    // some are put on the other way round
    const mean = axle ? this.driven.reduce((s, r) => s + way(r) * r.lever(this), 0) / n : 0, arm = (r) => r.lever(this) - way(r) * mean, grip = axle ? this.driven.reduce((s, r) => s + arm(r) ** 2, 0) : 0;
    const sum = axle ? this.driven.reduce((s, r) => s + way(r) * r.F, 0) : 0;
    for (const r of this.driven) {
      if (!r.motor.ok()) continue;
      const V = this.speedAt(r.at), own = r.spin.inertia, share = r.on ? M / n : 0;
      let goal = ((V[0] * r.d[0] + V[1] * r.d[1]) / r.gear0 + (r.leg && r.on ? r.back ?? 0 : 0) + this.scrubs(r)) * (r.askew ? 1 - r.askew : 1) - r.r * dot(r.body.ang, r.body.dirToWorld(r.axis));
      let tau, kd, w = goal / r.r;
      if (axle) {
        // balance has the push; turning takes some from one side and gives it to the other
        const side = grip > 1e-4 ? ((this.turnNm ?? 0) * arm(r)) / grip : 0;
        const given = this.carried && joints ? r.F + (way(r) * (this.U - sum)) / n : (way(r) * this.U) / n + side;
        tau = r.r * clamp(given, -r.most(r.rate), r.most(r.rate)); kd = 0; w = r.rate;
        if (!r.on) { tau = 0; kd = own / 0.05; w = goal / r.r; }
      } else { tau = r.on && joints ? r.r * r.F * r.gear0 : 0; kd = min((share * r.r ** 2 + own) / 0.05, 0.8 * own * HZ); }
      if (r.on) {                                                             // a rim runs ahead of the floor no further than grip can use
        const v = r.body.velocityAt(r.p), by = (v[0] * r.d[0] + v[1] * r.d[1]) / r.gear0 - r.r * dot(r.body.ang, r.body.dirToWorld(r.axis)), most = 0.25 + 0.12 * abs(by) + 1.5 * abs(this.scrubs(r));
        goal = clamp(goal, by - most, by + most); w = goal / r.r;
      }
      r.goal = goal;
      // A drive takes off what the wheel would run ahead within a step if it stood in the air. On the floor it does not: that much more is asked
      if (kd) tau = (tau + kd * (w - r.rate)) * (1 + kd / HZ / own) - kd * (w - r.rate);
      r.motor.order(tau, w, kd, this, joints ?? mech.joints);
    }
  }

  /** m/s its rim has to go faster in a turn. What is dragged sideways holds along the way it slips: to bring the body round it has to slip fore and aft as well, as x : t. */
  scrubs(r) { const w = this.drift?.w ?? 0, t = r.lever(this); return r.aside && r.on && abs(w) > 0.02 && abs(t) > 0.2 * r.aside ? (w * r.aside ** 2) / t : 0; }

  inertiaZ() { const { links, com } = this.mech.model; let I = 0; for (const { body } of links) { const r = sub(body.com, com); I += body.inertiaAbout(body.dirToLocal(UP)) + body.mass * (r[0] * r[0] + r[1] * r[1]); } return I; }

  coast() {
    this.throttle.clear();
    for (const r of this.driven) if (r.motor.ok()) r.motor.order(0, 0, 0, this, this.mech.joints);
    this.v = [0, 0]; this.w = 0;
  }

  // ---- getting up with whatever pushes -----------------------------------------------------------------

  /** Everything that can press on the floor when it lies there: arms, and legs as well. */
  pushers() {
    return this.presses ??= [...this.mech.hands, ...this.mech.legs.map((l) => ({ name: l.name, chain: l.chain, piece: l.piece, shoulder: l.hip, reach: l.reach, at: [l.home[0], l.home[1], l.home[2]] }))];
  }

  /**
   * Lying on that side (front, back, left, right): can what it has turn it up again, and by which way? By statics alone, for a row of angles between lying and
   * standing. The body turns over the edge nearest to its feet, or over wheels it can roll; the hands press on the floor so far (d) from there and push along the
   * floor as far as they grip, the first joint that gives way says how hard. An edge stays where it is, so d is the same all the way; wheels roll, so it may
   * change. Of all ways the one that has most to spare where it is tightest. share: what is given there of what the weight asks: below 1 the build cannot.
   */
  lift(side, from = null) {
    const key = from === null ? side : `${side} ${Math.round(from / 0.2)}`, found = (this.lifts ??= {})[key];
    if (found) return found;
    const { mech } = this, q0 = this.rest(), ring = this.waist.find((w) => abs(this.mech.model.links[w.i].axis[2]) > 0.9), better = (a, b) => (b.share > 1.2 * a.share + 0.05 ? b : a);
    let best = this.liftWith(side, q0, from);
    if (best.share === Infinity && best.on !== null) return (this.lifts[key] = this.lift(side, best.on));                        // it would fall on by itself, and lies: then on the next edge already
    // legs that carry wheels are drawn in: its weight comes near them, and it stands up on them afterwards
    if (this.cart && best.share < 1.3) for (const part of [0.5, 0.3]) { const q = this.drawnIn(q0, part * mech.h0); if (q) { best = better(best, Object.assign(this.liftWith(side, q, from), { squat: -part * mech.h0 })); if (best.share > 1.2) break; } }
    // arms that do not reach round to that side come round with the waist
    if (ring && best.share < 1.3 && this.turnsLying(side, ring, best.rows[0])) for (const turn of [PI, -PI, PI / 2, -PI / 2]) {
      const [lo, hi] = mech.limits[ring.i - 1], q = Float64Array.from(q0), to = q0[ring.i - 1] + turn;
      if (to < lo - 0.2 || to > hi + 0.2) continue;
      q[ring.i - 1] = clamp(to, lo, hi);
      best = better(best, this.liftWith(side, q, from));
    }
    this.lifts[key] = best;
    // over one edge it may only have come to lie on the next
    if (best.on !== null && best.share > 0) { const next = this.lift(side, best.on); if (next.share < best.share) best.share = next.share; }
    return best;
  }
  /** Angles that bring the axles nearer to the trunk by up m, if the legs can. */
  drawnIn(q0, up) {
    const { model, limits } = this.mech, P = pose(model, q0), goals = this.rolls.filter((r) => r.leg).map((r) => { const at = place(P[r.piece], r.circles[0].at); return { piece: r.piece, p: r.circles[0].at, to: [at[0], at[1], at[2] + up], flat: false }; });
    const { q, miss } = reachFor(model, q0, goals, { limits, tries: 40 });
    return goals.length && miss < 0.03 * this.mech.h0 ? q : null;
  }
  /** Can the waist turn while it lies there? What is above it and lies on the floor has to be rolled over its edge for that. */
  turnsLying(side, ring, { up, across, floor }) {
    const { model, motors } = this.mech, on = this.skins.filter((x) => model.paths[x.piece].includes(ring.i) && !this.lifters().some((h) => this.freeOf(h).includes(x.piece))).flatMap((x) => x.points).filter((p) => dot(p, up) < floor + 0.02);
    return !on.length || 0.8 * motorNm(motors?.[ring.i - 1]) > 0.5 * model.mass * GRAVITY * max(...on.map((p) => abs(dot(p, across))));
  }
  liftWith(side, q0, from) {
    const { mech } = this, { model } = mech, W = model.mass * GRAVITY, s = { front: [1, 0, 0], back: [-1, 0, 0], left: [0, 1, 0], right: [0, -1, 0] }[side], hands = this.lifters(), rows = [], end = this.balances ? this.catches() : 0;
    const own = new Set(hands.flatMap((h) => this.freeOf(h))), P0 = pose(model, q0), solid = this.skins.filter((x) => !own.has(x.piece)).flatMap((x) => x.points.map((p) => place(P0[x.piece], p))), rings = this.rolls.flatMap((r) => r.circles.map((c) => ({ at: place(P0[r.piece], c.at), axis: matVec(P0[r.piece].R, r.axis), out: c.out })));
    const com = mul(model.links.reduce((x, { body }, i) => add(x, mul(place(P0[i], body.comLocal), body.mass)), [0, 0, 0]), 1 / model.links.reduce((x, { body }) => x + body.mass, 0));
    const seen = (f) => {
      const up = [-sin(f) * s[0], -sin(f) * s[1], cos(f)], along = [cos(f) * s[0], cos(f) * s[1], sin(f)], under = rings.map((c) => { const flat = sub(mul(up, -1), mul(c.axis, -dot(up, c.axis))), l = hypot(...flat) || 1; return add(c.at, mul(flat, c.out / l)); });
      return { up, along, under };
    };
    const lowest = (f) => { const { up, along, under } = seen(f), p = [...solid, ...under].reduce((a, b) => (dot(b, up) < dot(a, up) ? b : a)); return { ahead: dot(p, along) - dot(com, along), high: dot(com, up) - dot(p, up) }; };
    // It lies where its weight is lowest
    let lies = from;
    if (lies === null) { let least = Infinity; for (let f = 1.2; f < 3.1; f += 0.05) { const { high } = lowest(f); if (high < least) { least = high; lies = f; } } }
    const angles = [170, 160, 150, 140, 130, 120, 110, 100, 90, 80, 70, 60, 50, 40, 30, 20].map((x) => (x * PI) / 180).filter((x) => x > end + 0.06 && x < lies - 0.05);
    angles.unshift(lies);
    if (end) angles.push(end);
    let falls = null;
    for (const f of angles) {
      const { up, along, under } = seen(f);
      // what the body rests on at that angle, and the edge of it that it turns over: the one nearest to its feet
      const pts = this.balances ? under : [...solid, ...under], floor = min(...pts.map((p) => dot(p, up))), edge = min(...pts.filter((p) => dot(p, up) < floor + 0.006).map((p) => dot(p, along)));
      const asks = W * (dot(com, along) - edge);
      rows.push({ f, up, along, across: cross(up, along), floor, edge, asks, share: Infinity, d: undefined, hands: null });
      if (asks <= 0) { falls = f; break; }                                     // from here it falls on by itself
    }
    // onto its feet, or onto the next edge
    let on = null;
    if (falls !== null && !this.balances) { let f = falls - 0.05; while (f > 0.25 && lowest(f).ahead > 0) f -= 0.05; if (f > 0.25) on = f; }
    const all = falls === rows[0].f ? [] : rows, out = { side, rows, share: all.length ? 0 : Infinity, hands, q0, on, squat: undefined, pace: 0 };
    if (!all.length || !hands.length) return out;
    // the hands go along until it is over the edge and not just up to there
    for (const r of all) r.asks = max(r.asks, 0.02 * W * mech.h0);
    const least = (1.05 * max(...all.map((r) => r.asks))) / W, far = max(...hands.map((h) => dot(this.carried0(h, q0)(this.armOf(h).shoulder), all[0].along) - all[0].edge + 0.9 * this.armOf(h).reach)), D = Array.from({ length: 14 }, (_, k) => (this.balances ? 0.3 * least : least) + (k / 13) * max(0.05, far - least));
    const cells = hands.map((h) => this.pressing(h, all, D, W, q0));
    // one hand looks for its best way, the others go along with it as well as they can
    let best = null, work = all;
    for (let n = all.length; n > 0 && !best; n--) {
      // the last bit no hand reaches: it may come over that by the pace it has
      const rest = all.slice(n), e = rest.reduce((x, r, i) => x + r.asks * (all[n + i - 1].f - r.f), 0), arm = hypot(dot(com, all[n - 1].along) - all[n - 1].edge, dot(com, all[n - 1].up) - all[n - 1].floor), pace = sqrt((2 * e * GRAVITY) / (W * arm * arm));
      if (pace > 2) break;
      work = all.slice(0, n);
      out.pace = pace;
      hands.forEach((h, k) => {
        const lead = this.wayOf(cells[k], work, D, null);
        if (!lead) return;
        const ways = hands.map((_, j) => (j === k ? lead : this.wayOf(cells[j], work, D, lead.map((c) => c.k)))), shares = work.map((r, i) => { const d = D[lead[i].k], C = ways.reduce((x, w) => x + (w ? w[i].N : 0), 0); return (min(C, 0.95 * W) * d) / r.asks; }), share = min(...shares);
        if (!best || share > best.share + 1e-6) best = { share, shares, ways, lead };
      });
    }
    if (!best) { out.pace = 0; return out; }
    out.share = best.share;
    work.forEach((r, i) => {
      r.share = best.shares[i]; r.d = D[best.lead[i].k];
      const C = best.ways.reduce((x, w) => x + (w ? w[i].N : 0), 0), need = min(r.asks / r.d, C);
      r.hands = best.ways.map((w) => (w ? { q: w[i].q, N: (need * w[i].N) / C, F: (need * w[i].N * w[i].phi) / C } : null));
    });
    // past the last of them nothing presses any more: the hands stay where they were
    for (const r of rows) if (!r.hands) { const l = work[work.length - 1]; r.d = l.d; r.hands = l.hands?.map((x) => x && { ...x, N: 0, F: 0 }); }
    return out;
  }
  /** From which lean on two wheels get under it by themselves. */
  catches() { return atan2(0.85 * min(1, this.facts.push / (this.mech.model.mass * GRAVITY)), 1); }
  /** What it can press with: arms, and legs unless they are the frame of a cart. */
  lifters() { return this.pushers().filter((h) => !(this.cart && this.mech.legs.some((x) => x.piece === h.piece))); }
  freeOf(h) { return h.chain.filter((i) => !this.waist.some((w) => w.i === i)); }
  /** Its shoulder and reach without the waist it hangs on. */
  armOf(h) {
    if (h.arm) return h.arm;
    const { model } = this.mech, q0 = this.rest(), P = pose(model, q0), l = model.links[this.freeOf(h)[0]], at = place(P[l.parent], l.at), tip = place(P[h.piece], h.at), ax = matVec(P[l.parent].R, l.axis), side = dot(sub(tip, at), ax), shoulder = add(at, mul(ax, side));     // where along its axis a joint sits says nothing: the arm hangs beside its middle
    return (h.arm = { shoulder, reach: max(...this.places(h).map((p) => hypot(...sub(p.tip, shoulder)))) });
  }

  /** Where a place of the arm at rest is when the waist is turned as in q0. */
  carried0(h, q0) { const b = this.mech.model.links[this.freeOf(h)[0]].parent, A = pose(this.mech.model, this.rest())[b], B = pose(this.mech.model, q0)[b]; return (p) => place(B, matTVec(A.R, sub(p, A.d))); }

  /** For every angle and every distance: up to three ways to hold the hand there, and N each can press with. */
  pressing(h, rows, D, W, q0) {
    const { mech } = this, { model } = mech, { shoulder: s0, reach } = this.armOf(h), turned = this.carried0(h, q0), shoulder = turned(s0), free = new Set(this.freeOf(h)), all = this.places(h).map((p) => ({ q: p.q, tip: turned(p.tip) })), grip = 0.7 * this.gripOfHand(h), limits = mech.limits.map((l, j) => (free.has(j + 1) ? l : [q0[j], q0[j]])), skins = this.skins.filter((x) => free.has(x.piece) && x.piece !== h.piece);
    let before = null;
    return rows.map((r) => {
      const y = dot(shoulder, r.across), sh = [dot(shoulder, r.along), y, dot(shoulder, r.up)], tips = all.map((p) => [dot(p.tip, r.along), dot(p.tip, r.across), dot(p.tip, r.up)]);
      return (before = D.map((d, kd) => {
        const to3 = [r.edge + d, y, r.floor], ways = [];
        if (hypot(to3[0] - sh[0], to3[2] - sh[2]) > 0.97 * reach) return ways;
        const near = tips.map((t, i) => [hypot(t[0] - to3[0], t[2] - to3[2]) + 0.25 * abs(t[1] - y), i]).sort((a, b) => a[0] - b[0]);          // beside the shoulder it may press as well
        const starts = [];
        for (const [l, i] of near.slice(0, 40)) { if (starts.length > 2 || l > 0.6 * reach) break; if (starts.every((o) => all[o].q.some(([, a], j) => abs(a - all[i].q[j][1]) > 0.8))) starts.push(i); }
        const w = sqrt(max(0, (0.97 * reach) ** 2 - (to3[0] - sh[0]) ** 2 - (to3[2] - sh[2]) ** 2)), tried = [...(before?.[kd] ?? []).map((o) => ({ q: o.q, y: o.y })), ...starts.map((i) => ({ i, y: tips[i][1] }))];
        for (const { i, q: known, y: beside } of tried) {
          const start = Float64Array.from(q0), y1 = clamp(beside, y - w, y + w), to = add(add(mul(r.along, to3[0]), mul(r.across, y1)), mul(r.up, r.floor));
          if (known) h.chain.forEach((c, j) => { start[c - 1] = known[j]; }); else for (const [j, a] of all[i].q) start[j - 1] = a;
          const { q, miss } = reachFor(model, start, [{ piece: h.piece, p: h.at, to, flat: false }], { limits, tries: 9 });
          if (miss > 0.02 * reach || ways.some((o) => o.q.every((x, j) => abs(x - q[h.chain[j] - 1]) < 0.35))) continue;
          const P = pose(model, q);
          if (skins.some((x) => x.points.some((p) => dot(place(P[x.piece], p), r.up) < r.floor - 0.03 * reach))) continue;          // an elbow through the floor
          const js = h.chain.map((c) => { const l = model.links[c], R = P[l.parent], arm = sub(to, place(R, l.at)), ax = matVec(R.R, l.axis); return [dot(ax, cross(arm, r.up)), dot(ax, cross(arm, r.along)), motorNm(mech.motors?.[c - 1]) || mech.facts0?.(c - 1) || 1e-3]; });
          let N = 0, phi = 0;
          for (let g = -4; g <= 4; g++) { const f = (grip * g) / 4, n = min(W, ...js.map(([a, b, Nm]) => (0.85 * Nm) / max(1e-6, abs(a + f * b)))) * (1 - 0.01 * abs(g)); if (n > N) { N = n; phi = f; } }
          ways.push({ q: h.chain.map((c) => q[c - 1]), N, phi, y: y1 });
        }
        return ways;
      }));
    });
  }

  /** The way through those cells that has most to spare where it is tightest. fixed: the distances another hand has chosen. */
  wayOf(cells, rows, D, fixed) {
    let now = [];
    for (let i = 0; i < rows.length; i++) {
      const next = [];
      cells[i].forEach((ways, k) => {
        if (fixed && fixed[i] !== k) return;
        for (const w of ways) {
          const has = min(4, (w.N * D[k]) / rows[i].asks);
          if (i === 0) { next.push({ k, w, least: has, sum: has, from: null }); continue; }
          let top = null, most = -Infinity;
          for (const p of now) {
            if (!fixed && (this.balances ? abs(p.k - k) > 3 : p.k !== k)) continue;
            const turn = max(...w.q.map((x, j) => abs(x - p.w.q[j])));
            if (turn > 1.2) continue;                                          // the elbow would have to snap over to the other side
            const least = min(p.least, has), sum = p.sum + has - 0.3 * turn - 0.1 * abs(p.k - k), v = 10 * min(1.5, least) + sum;
            if (v > most) { most = v; top = { k, w, least, sum, from: p }; }
          }
          if (top) next.push(top);
        }
      });
      now = next;
      if (!now.length) return null;
    }
    const last = now.reduce((a, b) => (10 * min(1.5, b.least) + b.sum > 10 * min(1.5, a.least) + a.sum ? b : a)), out = [];
    for (let c = last; c; c = c.from) out.unshift({ k: c.k, q: c.w.q, N: c.w.N, phi: c.w.phi });
    return out;
  }

  /** The plan at a lean of f: what each hand does there. */
  liftAt(plan, f) {
    const { rows } = plan;
    let i = 0;
    while (i < rows.length - 2 && rows[i + 1].f > f) i++;
    const a = rows[i], b = rows[min(i + 1, rows.length - 1)], x = a === b ? 0 : clamp((a.f - f) / (a.f - b.f), 0, 1), mix = (p, q) => p + x * (q - p);
    return { d: mix(a.d, b.d), hands: a.hands?.map((h, k) => { const o = b.hands[k]; return h && o ? { q: h.q.map((q, j) => mix(q, o.q[j])), N: mix(h.N, o.N), F: mix(h.F, o.F) } : null; }) ?? [] };
  }

  /** On which side it lies, and by how much. */
  lies() {
    const u = this.mech.model.links[0].body.dirToLocal(UP), side = abs(u[0]) >= abs(u[1]) ? (u[0] < 0 ? 'front' : 'back') : u[1] < 0 ? 'left' : 'right';
    return { side, f: Math.acos(clamp(u[2], -1, 1)) };
  }

  startRise() {
    const { mech } = this;
    if (mech.time < (mech.breath ?? 0)) return;
    if (rowFor(mech).keys) { startRise(mech); this.rising = null; return; }                    // its own way, found on the bench (search.js)
    if (!mech.machine.robot.ways && !this.pushers().length && !this.balances) { this.tell('up', 'it has nothing to push itself up with'); return; }
    mech.mode = 'rise';
    this.rising = { t: 0, best: mech.up, last: mech.time, tries: (this.rising?.tries ?? 0) + 1 };
    // Two ways to get up: over an edge with what presses (lift), reckoned here and led by how it comes; or a row of moves that it has
    // learned at the bench (practice.js), which also shifts its weight about. The second is tried first: it knows the whole way and not only the next edge; when it has failed twice, the other
    const { ways } = mech.machine.robot, { side } = this.lies();
    if (ways && (this.rose = (this.rose ?? 0) + 1) % 3 !== 0 && takeUp(mech, this.rising.tries < 3 && this.pushers().length > 0)) { this.rising.way = mech.way; this.rising.how = side; return; }
    mech.goal = null;
  }

  /** Joints led to angles: a stiff drive on each, and what it has to carry (tau) given with it. Without a goal a joint goes back to how it was drawn. */
  led(goal, tau, dt, force = 1) {
    const { mech } = this, { model } = mech, { n } = model, joints = {}, legs = this.legJoints;
    if (mech.effort?.length !== n || mech.effort === mech.whole.tau) mech.effort = new Float64Array(n);
    if (mech.goal?.length !== n) mech.goal = Float64Array.from(model.q);
    for (let i = 0; i < n; i++) {
      const { link } = model.links[i + 1], most = min(mech.hi[i], -mech.lo[i]), to = goal[i] ?? (legs.has(i) && this.cart ? this.legsAt?.[i] : undefined) ?? mech.q0[i], kp = (force * most) / 0.12;
      if (this.wheelJoints.has(i)) { joints[link.index] = { tau: 0, q: 0, w: 0, kp: 0, kd: 0 }; continue; }
      mech.goal[i] = goal[i] !== undefined ? goal[i] : mech.goal[i] + clamp(to - mech.goal[i], -3 * dt, 3 * dt);
      const ff = clamp(tau[i] + this.loose(i, mech.goal[i] - model.q[i]), mech.lo[i], mech.hi[i]);
      joints[link.index] = { tau: ff, q: mech.goal[i], w: 0, kp, kd: 0.05 * kp };
      mech.effort[i] = clamp(ff + kp * (mech.goal[i] - model.q[i]) - 0.05 * kp * model.w[i], mech.lo[i], mech.hi[i]);
    }
    mech.joints = joints;
  }

  /**
   * Lying: the hands go to the floor where the plan of lift() has them, over the floor and not through it. Then the arms are led through the plan a little ahead
   * of where the body is, with the force the plan reckons with; wheels that balance roll towards the hands as the plan has it, others hold their spot. When it does
   * not come any further it lets itself down and begins anew.
   */
  rise(dt) {
    if (this.mech.rise) { this.coast(); const done = riseTick(this.mech, dt); if (done || this.mech.mode !== 'rise') this.mech.rise = null; return done; }
    const { mech } = this, { model } = mech, r = this.rising ?? (this.rising = { t: 0, best: mech.up, last: mech.time, tries: 1 }), frame = model.links[0].body, W = model.mass * GRAVITY;
    if (r.way) { this.throttle.clear(); return byWay(mech, r, dt); }
    r.t += dt;
    if (mech.up > r.best + 0.02) { r.best = mech.up; r.last = mech.time; }
    const { side, f } = this.lies();
    if (this.balances) {
      // the hands have done theirs when it is as far up as wheels can catch it, and still coming; or stands there on straight arms
      const w = dot(cross(frame.ang, normalize([...frame.dirToWorld(UP).slice(0, 2), 0])), UP), end = this.catches();
      if (f < 0.75 * end || (f < end + 0.15 && f - 0.8 * w * sqrt(model.com[2] / GRAVITY) < 0.8 * end) || (f < end + 0.03 && r.stuck > 0.25)) return true;
    } else if (mech.up > (this.crawls ? 0.7 : 0.94) && hypot(...frame.ang) < 2.5) return true;
    if (r.phase && r.side !== side && f > 1 && f < 2.1 && r.phase === 'place') r.phase = null;
    if (!r.phase) {
      // upside down it may go any way: the one that asks least
      const u = frame.dirToLocal(UP), leans = { front: -u[0], back: u[0], left: -u[1], right: u[1] }, worth = (x) => { const l = this.lift(x, f); return (l.rows.some((o) => o.hands) || l.share === Infinity ? min(1.5, l.share) : 0) + 0.6 * leans[x]; };
      r.side = f > 2.35 ? Object.keys(leans).reduce((a, b) => (worth(b) > worth(a) ? b : a)) : side;
      r.plan = this.lift(r.side, f);
      if (r.plan.squat !== undefined) { this.squat = [r.plan.squat, 0, 0, 0, 0]; this.legsAt = Float64Array.from(r.plan.q0); this.settle = 0; }
    }
    const { plan } = r, { hands } = plan;
    if (mech.time - r.last > 5) {
      mech.mode = 'down'; mech.tilted = 1;
      const gives = Math.round(100 * min(99, plan.share)), swing = plan.pace > 0.6;
      mech.say(gives < 100 || !hands.length ? `did not get up from its ${r.side}: its arms, legs and wheels give ${gives} % of what turning it over its edge takes` : `did not get up from its ${r.side}, though its arms, legs and wheels give ${gives} % of what turning it over its edge takes${swing ? '; the last bit no hand reaches, that wants a swing' : ''}`);
      return false;
    }
    model.dynamics();
    mech.limitsNow({});
    // low: the way its head points along the floor
    const nose = frame.dirToWorld(UP), l = hypot(nose[0], nose[1]), low = l > 0.05 ? [nose[0] / l, nose[1] / l] : (r.low ?? [1, 0]), { n } = model, along = (p) => p[0] * low[0] + p[1] * low[1];
    r.low = low;
    const goal = {}, J = this.J ??= new Float64Array(6 * model.nv), tau = new Float64Array(n);
    for (let i = 0; i < n; i++) tau[i] = model.h[6 + i];
    if (!r.phase) { r.phase = 'place'; r.t = 0; r.ways = null; r.tries++; }
    let push = 0, reach = 0, on = 0;
    if (r.phase === 'place') {
      // over the floor to where they press
      const at = this.liftAt(plan, f);
      r.ways ??= hands.map((h, k) => { const to = at.hands[k]; return to && this.overFloor(h, to.q); });
      const T = 1.1 * sqrt(max(0.15, mech.reach / 0.4)), x = r.t / T;
      hands.forEach((h, k) => {
        const w = r.ways[k];
        if (!w) return;
        const m = w.length - 1, i = min(m - 1, Math.floor(clamp(x, 0, 0.9999) * m)), b = ease(clamp(x * m - i, 0, 1));
        h.chain.forEach((c, j) => { goal[c - 1] = w[i][j] + b * (w[i + 1][j] - w[i][j]); });
        if (this.tipOf(h).p[2] < 1.5 * TOUCH) on++;
      });
      const drawn = plan.squat === undefined || r.t > 2.5 || model.q.every((q, i) => !this.legJoints.has(i) || this.wheelJoints.has(i) || abs(q - plan.q0[i]) < 0.15);
      if (drawn && x > 1.05 && (on === r.ways.filter(Boolean).length || x > 1.6)) { r.phase = 'press'; r.lead = min(f, plan.rows[0].f); r.t = 0; r.stuck = 0; r.f0 = f; r.low = low; }
    }
    if (r.phase === 'press') {
      const rate = max(min(1.6, 0.4 + 2 * r.t), 1.4 * plan.pace), slack = 0.4;
      r.lead = clamp(r.lead - rate * dt, f - slack, max(f, r.lead));
      const go = this.liftAt(plan, r.lead), here = this.liftAt(plan, f), J3 = 2 * model.nv + 5;
      hands.forEach((h, k) => {
        const to = go.hands[k], p = here.hands[k];
        if (!to) return;
        h.chain.forEach((c, j) => { goal[c - 1] = to.q[j]; });
        const tip = this.tipOf(h).p;
        if (tip[2] > 3 * TOUCH) return;
        on++; reach += along(tip);
        model.point(h.piece, model.links[h.piece].body.toWorld(h.at), J, 0);
        for (const c of h.chain) tau[c - 1] -= p.N * J[J3 + c] + p.F * (low[0] * J[5 + c] + low[1] * J[model.nv + 5 + c]);
        push += p.F;
      });
      const v = dot(cross(frame.ang, [low[0], low[1], 0]), UP);                  // rad/s it comes up with
      r.stuck = v < 0.05 ? r.stuck + dt : max(0, r.stuck - 2 * dt);
      if (r.stuck > 0.8 || f > r.f0 + 0.35 || (!on && r.t > 0.5)) { r.phase = null; }
      r.d = go.d;
    }
    for (const { i } of this.waist) if (!(i - 1 in goal)) goal[i - 1] = mech.goal ? mech.goal[i - 1] + clamp(plan.q0[i - 1] - mech.goal[i - 1], -2 * dt, 2 * dt) : model.q[i - 1];
    this.led(goal, tau, dt, r.phase === 'press' ? 1 : min(1, 0.35 * r.tries));
    this.coast();
    const wheels = this.driven.filter((w) => w.on && w.motor.ok()), rolls = this.balances && r.phase === 'press' && on > 0;
    const base = wheels.length ? wheels.reduce((x, w) => x + along(w.p ?? w.spots[0]), 0) / wheels.length : 0, v = rolls ? clamp(5 * (reach / on - base - r.d), -0.8, 0.8) : 0;
    for (const w of wheels) {
      const way = w.d[0] * low[0] + w.d[1] * low[1], own = -dot(w.body.ang, w.body.dirToWorld(w.axis)), kd = (model.mass / this.driven.length) * w.r ** 2 / 0.05;
      w.motor.order(rolls ? (-push / wheels.length) * way * w.r : 0, own + (v * way) / w.r, rolls ? kd : min(kd, 0.8 * w.spin.inertia * HZ), this, mech.joints);
    }
    r.holds = on; r.share = plan.share; r.off = hands.map((h) => n2(this.tipOf(h).p[2])); r.note = [r.phase, n2(r.lead ?? 0), n2(f), n2(r.d ?? 0), n2(on ? reach / on - base : 0), n2(v), n2(push)];
    void W;
    return false;
  }
  /** Ways of the arm from where it is to those angles that do not lead through the floor, if there are any: straight, or by way of a place in the air. */
  overFloor(h, q) {
    const { mech } = this, { model } = mech, frame = model.links[0].body, skins = this.skins.filter((x) => this.freeOf(h).includes(x.piece)), from = h.chain.map((i) => model.q[i - 1]), test = Float64Array.from(model.q);
    const deep = (a, b, steps) => { let sum = 0; for (let k = 1; k <= steps; k++) { h.chain.forEach((i, j) => { test[i - 1] = a[j] + (k / (steps + 1)) * (b[j] - a[j]); }); const P = pose(model, test); let low = 0; for (const x of skins) for (const p of x.points) low = min(low, frame.toWorld(place(P[x.piece], p))[2]); sum += max(0, -low - 0.004); } return sum / steps; };
    // it comes down onto its spot from above
    const start = Float64Array.from(model.q);
    h.chain.forEach((i, j) => { start[i - 1] = q[j]; });
    const tip = place(pose(model, start)[h.piece], h.at), up = frame.dirToLocal(UP), lifted = reachFor(model, start, [{ piece: h.piece, p: h.at, to: add(tip, mul(up, 0.18 * h.reach)), flat: false }], { limits: mech.limits, tries: 20 }).q, over = h.chain.map((i) => lifted[i - 1]);
    const span = (a, b) => max(...a.map((x, j) => abs(x - b[j]))), cost = (via) => (via ? deep(from, via, 5) + deep(via, over, 5) : deep(from, over, 9)) * 40 / h.reach + 0.12 * (via ? span(from, via) + span(via, over) : span(from, over));
    let best = null, least = cost(null);
    this.places(h).forEach((p, k) => { if (k % 9) return; const via = h.chain.map((i, j) => p.q.find(([c]) => c === i)?.[1] ?? from[j]), c = cost(via); if (c < least) { least = c; best = via; } });
    return best ? [from, best, over, q] : [from, over, q];
  }

  get state() {
    const out = {};
    for (const r of this.rolls) out[r.name] = { on: r.on, N: r.on ? r.N : 0, at: r.p, rim: r.rate * r.r, slip: r.slip };
    for (const l of this.feet) { const f = this.mech.feet.get(l.name); out[l.name] = { on: !f.swing && f.touch, N: f.N, at: f.at, rim: 0, slip: 0 }; }
    return out;
  }
}

// ---- things that roll ------------------------------------------------------------------------------

/** One wheel, or one band. */
class Roll {
  constructor({ name, kind, link, piece, body, spin, axis, r, w, grip, type, roller = null, circles, motor, steer, gone = null }) {
    Object.assign(this, { gone, name, kind, link, piece, body, spin, axis, r, w, grip, type, roller, circles, motor, steer });
    const u = cross(axis, UP), l = hypot(...u);
    this.way0 = l > 0.3 ? [u[0] / l, u[1] / l] : [1, 0];
    this.low = min(...circles.map((c) => c.at[2] - c.out * l));
    // Which way it pushes, and how much of its rim's way that is. A mecanum wheel pushes along the axles of its rollers and gives way across them.
    const hold = (axle) => { const h = [axle[0], axle[1]], k = hypot(...h); return k > 0.1 ? mul2(h, 1 / k) : this.way0; };
    this.push0 = type === 'mecanum' && roller ? hold(roller) : this.way0;
    this.gear0 = this.way0[0] * this.push0[0] + this.way0[1] * this.push0[1];
    if (this.gear0 < 0) { this.push0 = mul2(this.push0, -1); this.gear0 = -this.gear0; }
    // of the grip it has, this share holds across that: an omni wheel slides there on its rollers
    this.across = type !== 'plain' || kind === 'skid' ? 0.08 : 1;
    this.N = 0; this.F = 0; this.on = false;
  }

  get rate() { return this.spin?.rate ?? 0; }
  /** N along the way it pushes, and m/s the floor goes by that way at full speed. */
  most(rate = 0) { return this.motor ? this.motor.most(rate) / this.r / this.gear0 : 0; }
  top() { return this.motor ? 0.85 * this.motor.free * this.r * this.gear0 : 0; }
  centre0() { const s = this.spots0(); return mul(s.reduce(add, [0, 0, 0]), 1 / s.length); }

  /** Every place of the drawing where it stands: of a band each roller. */
  lows0() { return this.circles.filter((c) => c.at[2] - c.out < this.low + 0.012).map((c) => [c.at[0], c.at[1], this.low]); }
  /** The first and the last of them. outer: with its width. */
  spots0(outer = false) {
    const low = this.lows0();
    const along = (p) => p[0] * this.way0[0] + p[1] * this.way0[1], ends = low.length < 2 ? low : [low.reduce((a, b) => (along(b) > along(a) ? b : a)), low.reduce((a, b) => (along(b) < along(a) ? b : a))];
    if (!outer) return ends;
    const s = [-this.way0[1] * 0.42 * this.w, this.way0[0] * 0.42 * this.w];
    return ends.flatMap((p) => [[p[0] + s[0], p[1] + s[1], p[2]], [p[0] - s[0], p[1] - s[1], p[2]]]);
  }

  /** Reads where it is. */
  now() {
    const { body } = this, a = body.dirToWorld(this.axis), u = cross(a, UP), flat = hypot(...u);
    this.usable = flat > 0.3;
    this.u = this.usable ? [u[0] / flat, u[1] / flat] : [1, 0];
    if (this.push0 === this.way0) this.d = this.u;
    else { const p = body.dirToWorld([this.push0[0], this.push0[1], 0]), k = hypot(p[0], p[1]) || 1; this.d = [p[0] / k, p[1] / k]; }
    const down = this.usable ? mul([-UP[0] + a[2] * a[0], -UP[1] + a[2] * a[1], -1 + a[2] * a[2]], 1 / flat) : [0, 0, -1];
    const pts = this.circles.map((c) => { const at = body.toWorld(c.at); return { c: at, p: add(at, mul(down, c.out)) }; }), low = min(...pts.map((x) => x.p[2]));
    const near = pts.filter((x) => x.p[2] < low + 0.01), along = (x) => x.p[0] * this.u[0] + x.p[1] * this.u[1];
    const ends = near.length < 2 ? near : [near.reduce((x, y) => (along(y) > along(x) ? y : x)), near.reduce((x, y) => (along(y) < along(x) ? y : x))];
    this.spots = ends.map((x) => [x.p[0], x.p[1], x.p[2]]);
    this.p = mul(this.spots.reduce(add, [0, 0, 0]), 1 / this.spots.length);
    this.at = [this.p[0], this.p[1]];
    this.c = pts[0].c;
    const s = [-this.u[1] * 0.42 * this.w, this.u[0] * 0.42 * this.w];
    this.outer = this.spots.flatMap((p) => [[p[0] + s[0], p[1] + s[1]], [p[0] - s[0], p[1] - s[1]]]);
    this.on = this.usable && low < TOUCH + (this.kind === 'track' ? 0.004 : 0) && !this.spin?.body.loose;
    const v = body.velocityAt(this.p);
    this.slip = v[0] * this.d[0] + v[1] * this.d[1] - this.rate * this.r * this.gear0;
  }

  /** How far beside the pivot it pushes: + turns the body to the left. */
  lever(ground) { return -(this.at[1] - ground.at[1]) * this.d[0] + (this.at[0] - ground.at[0]) * this.d[1]; }
  lever0([x, y]) { const c = this.centre0(); return -(c[1] - y) * this.push0[0] + (c[0] - x) * this.push0[1]; }
}

/** Every wheel, roller and band of the machine that still hangs on it. */
export function rollersOf(model, power = null) {
  const { machine } = model, { robot } = machine, piece = new Map(model.links.map((l, i) => [l.body, i])), out = [], inBand = new Set();
  const steerOf = (i) => { for (const k of model.paths[i]) if (abs(model.links[k].axis[2]) > 0.85 && model.links[k].link.def.limits !== undefined) return k - 1; return null; };
  for (const d of robot.drives ?? []) {
    if (d.type !== 'track' || !d.circles?.length || d.works === false) continue;
    const link = machine.links[d.to], item = machine.byIndex?.get(d.use) ?? null, body = link?.spin?.body ?? link?.body;
    if (!link) continue;
    if (item?.off) {                                                           // the band is gone: what it ran over stands on the floor itself
      for (const c of d.circles) {
        const l = machine.links[c.link], b = l?.spin?.body, i = l?.items.find((x) => !x.off);
        if (!l || l.loose || !l.spin || !piece.has(b) || !i) continue;
        inBand.add(c.link);
        out.push(new Roll({ name: l.id, kind: 'wheel', link: l.id, piece: piece.get(b), body: b, spin: l.spin, axis: l.axis, r: c.r, w: widthOf(l), grip: i.material?.grip ?? robot.materials?.[i.def.material]?.grip ?? 0.3, type: 'plain', circles: [{ at: l.at, out: c.r, link: c.link }], motor: motorOf(machine, power, l), steer: steerOf(piece.get(b)), gone: () => l.loose }));
      }
      continue;
    }
    if (!piece.has(body)) continue;
    const thick = d.thick ?? 0.02, circles = d.circles.map((c) => ({ at: c.at ?? machine.links[c.link].at, out: c.r + thick, link: c.link }));
    for (const c of d.circles) inBand.add(c.link);
    const axis = d.circles[0].axis && dot(d.circles[0].axis, link.axis) < 0 ? link.axis : link.axis;
    out.push(new Roll({ name: d.id, kind: 'track', link: link.id, piece: piece.get(body), body, spin: link.spin, axis, r: d.circles[0].r + (d.cord ?? thick / 2), w: d.width ?? 0.05, grip: d.grip ?? 0.45, type: 'plain', circles, motor: motorOf(machine, power, link), steer: steerOf(piece.get(body)), gone: () => !!item?.off || link.loose }));
  }
  for (const link of machine.links) {
    if (!link.def.wheel || link.loose || inBand.has(link.index)) continue;
    // a wheel that carries something is a body of its own: what holds its axle is what the floor carries
    const body = link.spin?.body ?? (link.joint ? link.parentBody ?? link.parent.body : link.body), spin = link.spin ?? (link.joint ? ownBody(machine, link, body) : null);
    if (!piece.has(body) || !spin) continue;
    const tyre = link.items.find((i) => i.def.kind === 'wheel' && !i.off) ?? link.items.find((i) => !i.off);
    if (!tyre) continue;
    const spec = tyre.def.spec ?? {}, r = link.def.radius || (spec.radius ?? 50) / 1000, w = (spec.width ?? spec.w ?? 1000 * widthOf(link)) / 1000;
    out.push(new Roll({ name: link.id, kind: 'wheel', link: link.id, piece: piece.get(body), body, spin, axis: link.axis, r, w, grip: spec.grip ?? tyre.def.grip ?? tyre.material?.grip ?? robot.materials?.[tyre.def.material]?.grip ?? 0.6, type: spec.type ?? 'plain', roller: machine.wheels?.find((x) => x.link === link)?.roller ?? null, circles: [{ at: link.at, out: r, link: link.index }], motor: motorOf(machine, power, link), steer: steerOf(piece.get(body)), gone: () => link.loose || tyre.off }));
  }
  // balls in cups and gliders: they carry and push nothing
  for (const [i, l] of model.links.entries()) for (const item of l.link.items) {
    if (item.off || item.body !== l.body || item.def.spec?.type !== 'caster') continue;
    const r = (item.def.spec.radius ?? 10) / 1000, low = min(...(item.hulls ?? []).flatMap((h) => { const z = []; for (let k = 2; k < h.points.length; k += 3) z.push(h.points[k]); return z; })), c = item.com ?? mul(item.def.com, 0.001);
    if (Number.isFinite(low)) out.push(new Roll({ name: item.id ?? item.def.id, kind: 'skid', link: l.link.id, piece: i, body: l.body, spin: null, axis: [0, 1, 0], r, w: 0.01, grip: item.def.spec.grip ?? 0.12, type: 'plain', circles: [{ at: [c[0], c[1], low + r], out: r }], motor: null, steer: null }));
  }
  return out;
}

const ownBody = (machine, link, body) => ({
  link, body, at: link.at, axis: link.axis,
  get own() { return link.body.inertiaAbout(link.axis); }, get inertia() { return this.own + (link.extra ?? 0); }, get w() { return machine.w[link.index]; }, get rate() { return dot(sub(link.body.ang, body.ang), body.dirToWorld(link.axis)); },
});
const widthOf = (link) => { const s = link.def.sweep?.slabs; return s?.length ? abs(max(...s.map((x) => max(x.from, x.to))) - min(...s.map((x) => min(x.from, x.to)))) : 0.03; };
const motorNm = (s) => (s ? (s.kt * s.maxA) / (1 + (s.node?.phi ?? 0.09)) : 0);

/** What turns a wheel: a joint drive that takes a torque, or motors behind a controller. null: nothing. */
function motorOf(machine, power, link) {
  if (power?.still) return onPaper(power.still, link.def);
  const servo = power?.servos?.find((s) => s.link === link.index && s.torque);
  if (servo) {
    const Nm = motorNm(servo);
    return {
      Nm, free: servo.rated / servo.ke, ok: () => servo.ok && (servo.radio?.alive ?? true),
      most: (rate) => { const eff = 1 / (1 + (servo.node?.phi ?? 0.09)), volts = max(0, (servo.volts || servo.rated) * 0.96); return 0.95 * servo.kt * eff * clamp((volts - servo.ke * abs(rate)) / servo.R, 0, servo.maxA * clamp((0.95 - servo.temp) / 0.25, 0.3, 1)); },
      order(tau, w, kd, ground, joints) {
        // it makes up for its own friction once it turns: to get it going from standing is for us to do, or a small wish does nothing at all
        const rate = machine.w[link.index], dry = servo.node?.baseCoul ?? 0, wish = tau + kd * (w - rate), slow = max(0, 1 - abs(rate) / 0.3);
        joints[link.index] = { tau: tau + (dry ? 0.8 * dry * slow * clamp(wish / (0.3 * dry), -1, 1) : 0), q: 0, w, kp: 0, kd };
      },
    };
  }
  const oil = oilMotorOf(machine, power, link);
  if (oil) return oil;
  const motors = (power?.motors ?? []).filter((m) => m.driver && m.orders?.some((o) => o.link === link.index));
  if (!motors.length) return null;
  const drives = machine.robot.drives, [m] = motors, k = motors.length;
  let ratio = 1, eff = 1;
  for (let d = drives.find((x) => x.to === link.index && x.type !== 'track' && (x.from === m.item || x.from === null)), n = 0; d && n < 6; n++) { ratio *= abs(d.ratio) || 1; eff *= clamp(d.eff ?? 0.97, 0.3, 1); d = d.from === null ? drives.find((x) => x.to === d.fromLink) : null; }
  const lost = () => (1 + (m.node?.phi ?? 0)) / eff - 1;                       // N m of friction for every N m that goes through
  let before = null;
  const volts = () => max(1, m.driver.volts || m.driver.usual || 1), ohm = () => m.R + (m.path ?? 0) + (m.driver.ohm ?? 0), amps = () => m.driver.now || m.driver.limit;
  return {
    get Nm() { return k * m.kt0 * ratio / (1 + lost()) * min(m.driver.limit, 60 * m.maxA); }, get free() { return (link.def.topRpm ? link.def.topRpm * PI / 30 : volts() / (m.ke * ratio)); },
    unplugged: () => motors.some((x) => !x.driver),
    ok: () => motors.some((x) => x.ok && !x.lost && x.driver?.radio?.alive),
    most: (rate) => k * 0.95 * m.kt * ratio / (1 + lost()) * clamp((volts() - m.ke * ratio * abs(rate)) / ohm(), 0, amps()),
    order(tau, w, kd, ground) {
      const rate = machine.w[link.index], t = clamp(tau + kd * (w - rate), -this.most(0), this.most(0)), each = t / k / ratio, dry = m.node?.baseCoul ?? 0;
      const slow = clamp(1 - abs(rate) * ratio / 0.3, 0, 1), way = clamp(rate * ratio / 0.3, -1, 1) + slow * clamp(each / (0.3 * dry + 1e-6), -1, 1);               // the way it turns; standing still the way it is meant to
      const amps = (each + 0.9 * way * (dry + lost() * abs(each))) / m.kt, next = rate + 0.75 * (before === null ? 0 : clamp(rate - before, -3, 3)), u = (amps * ohm() + m.ke * ratio * next) / volts();
      before = rate;
      ground.throttle.set(link.index, clamp(m.driver.oneWay ? max(0, u) : u, -1, 1));
    },
  };
}

/** An oil motor behind a section of a valve. A valve is told how far to open and gives a speed: what it carries is read off its two gauges. */
function oilMotorOf(machine, power, link) {
  const movers = power?.oil?.movers?.filter((m) => m.motor) ?? [];
  if (!movers.length) return null;
  let drive = null, mover = null, r = 1;
  for (let at = (d) => d.to === link.index && d.type !== 'track', n = 0; n < 6; n++) {
    drive = machine.robot.drives.find(at);
    if (!drive) return null;
    r *= abs(drive.ratio) || 1;
    if ((mover = movers.find((m) => m.item === drive.from))) break;
    const from = drive.fromLink;
    if (from === undefined || from === null) return null;
    at = (d) => d.to === from && d.type !== 'track';
  }
  if (!mover) return null;
  const { oil } = power, D = mover.D * r, bank = () => oil.banks.find((b) => b.sections.some((s) => s.feeds?.some((f) => f.item === mover.item))), b = bank(), spec = machine.robot.items[mover.item]?.spec ?? {};
  const flow = (machine.robot.items[b?.item]?.spec?.lMin || 60) / 6e4, bar = b?.bar ?? 2e7, Nm = 0.85 * D * bar, free = min(flow / D, spec.maxRpm ? (spec.maxRpm * PI) / 30 / r : Infinity), carried = () => (mover.node?.em ?? 0) * r * (Math.sign(drive.ratio) || 1);
  return {
    Nm, free, oil: true, ok: () => !power.off?.[mover.item] && !!b && !oil.dry,
    most: (rate) => Nm * clamp(3 * (1 - abs(rate) / free), 0, 1),
    order(tau, w, kd, ground) { ground.throttle.set(link.index, clamp((w + 0.08 * free * clamp((tau - carried()) / Nm, -1, 1)) / free, -1, 1)); },
  };
}

/** The same from the compiled design alone, for the card. */
function onPaper(robot, def) {
  const into = (i) => robot.drives.filter((d) => d.to === i && d.type !== 'track' && d.type !== 'brake');
  let free = (def.freeRpm || def.topRpm || 0) * PI / 30;
  let Nm = 0;
  const follow = (i, ratio, n) => {
    for (const d of into(i)) {
      const k = ratio * (abs(d.ratio) || 1), item = robot.items[d.from], s = item?.spec ?? {};
      if (!item) { if (d.fromLink !== undefined && n < 6) follow(d.fromLink, k, n + 1); continue; }
      if (s.group === 'oilmotor' || s.ccm) { const D = ((s.ccm ?? 80) * 1e-6 * (s.gear ?? 1) * k) / (2 * PI); Nm += 0.85 * D * (s.bar ?? 200) * 1e5; free = min(free || Infinity, ((s.maxRpm ?? 1500 / (s.gear ?? 1)) * PI) / 30 / k); continue; }
      if (item.kind === 'servo') { const g = d.type === 'servo' ? 1 : k; if (s.torque) Nm += (s.Nm ?? 0) * g; if (s.degPerSec) free = min(free || Infinity, (s.degPerSec * PI) / 180 / g); continue; }
      const kv = s.rpmV ?? (s.kv ?? 500) / (s.ratio ?? 1), amps = 1.25 * (s.maxA ?? 30);
      Nm += amps * (30 / (PI * kv)) * k * 0.8;
      if (!free && s.volts) free = (kv * s.volts * PI) / 30 / k;
    }
  };
  follow(def.index, 1, 0);
  return Nm > 0 ? { Nm, free: free || 40, ok: () => true, most: (rate = 0) => Nm * clamp(1 - abs(rate) / (free || 40), 0, 1), order() {} } : null;
}

/** The lowest point of the machine as it was drawn, m. */
export function lowest(model) {
  let low = Infinity;
  for (const r of rollersOf(model)) low = min(low, r.low);
  for (const { link, body } of model.links) for (const item of link.items) if (item.body === body && !item.off) for (const h of item.hulls ?? []) for (let i = 2; i < h.points.length; i += 3) low = min(low, h.points[i]);
  return Number.isFinite(low) ? low : 0;
}

/** The centre of mass in the drawing. Pieces are drawn in the frame of the machine, so their own centres add up. */
function drawnCom(model) { let m = 0, c = [0, 0, 0]; for (const { body } of model.links) { m += body.mass; c = add(c, mul(body.comLocal, body.mass)); } return mul(c, 1 / m); }

/** The points of a piece that stick out furthest in 26 ways: what can touch the floor when it lies about. */
function skinOf(link, piece, materials) {
  const all = [], out = new Map();
  let grip = 0.4, what = 'metal', most = -Infinity;
  for (const item of link.items) {
    if (item.off || item.body !== link.body || item.def.sticker || item.def.kind === 'track') continue;
    for (const h of item.hulls ?? []) for (let i = 0; i < h.points.length; i += 3) all.push([h.points[i], h.points[i + 1], h.points[i + 2], item]);
  }
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    let best = null, far = -Infinity;
    for (const p of all) { const d = p[0] * (x + 0.013) + p[1] * (y + 0.007) + p[2] * z; if (d > far) { far = d; best = p; } }
    if (best) out.set(best.slice(0, 3).join(), best);
    if (best && -best[2] > most) { most = -best[2]; const { def, material } = best[3], stuff = material ?? materials?.[def.material]; grip = def.spec?.grip ?? stuff?.grip ?? 0.4; what = stuff?.name ?? def.material ?? what; }
  }
  return { piece, grip, what, points: [...out.values()].map((p) => p.slice(0, 3)) };
}

/** What each of some places carries of a weight W over c, if all give alike (k: how stiff) and none can pull. soft: m, how far apart they have to be to hold against tipping. */
function springs(list, c, W, soft) {
  if (!list.length) return [];
  let use = list.map(() => true), N = list.map(() => 0);
  for (let round = 0; round < list.length; round++) {
    let K = 0, x = 0, y = 0;
    list.forEach(({ at, k }, i) => { if (use[i]) { K += k; x += k * at[0]; y += k * at[1]; } });
    x /= K; y /= K;
    let xx = K * soft * soft, yy = xx, xy = 0;
    list.forEach(({ at, k }, i) => { if (use[i]) { const a = at[0] - x, b = at[1] - y; xx += k * a * a; yy += k * b * b; xy += k * a * b; } });
    const mx = W * (c[0] - x), my = W * (c[1] - y), det = xx * yy - xy * xy, sx = (mx * yy - my * xy) / det, sy = (my * xx - mx * xy) / det;
    N = list.map(({ at, k }, i) => (use[i] ? k * (W / K + sx * (at[0] - x) + sy * (at[1] - y)) : 0));
    const worst = N.reduce((a, n, i) => (n < N[a] ? i : a), 0);
    if (N[worst] >= 0 || use.filter(Boolean).length < 2) break;
    use[worst] = false; N[worst] = 0;
  }
  return N.map((n) => max(0, n));
}

/** How far an arm reaches and where it begins: from joint to joint square to their axes. Where along its axis a joint was drawn (often in the middle of the body) says nothing. */
function straight(model, hand) {
  const to = [];
  let p = hand.at, reach = 0;
  for (const i of [...hand.chain].reverse()) { const { at, axis } = model.links[i], q = add(at, mul(axis, dot(sub(p, at), axis))); reach += hypot(...sub(p, q)); to.unshift(q); p = q; }
  hand.shoulder = to[0]; hand.reach = max(reach, 0.02);
}

/** Which way the axes of the joints lie that stretch and fold a leg: 0 or 1. */
function acrossOf(model, leg) { const n = [0, 1].map((a) => leg.chain.filter((i) => abs(model.links[i].axis[a]) > 0.7).length); return n[1] >= n[0] ? 1 : 0; }

// ---- small geometry --------------------------------------------------------------------------------

const ease = (s) => s * s * s * (10 + s * (6 * s - 15));
const easeRate = (s) => 30 * s * s * (1 - s) ** 2;
const flatAt = (yaw) => [cos(yaw), -sin(yaw), 0, sin(yaw), cos(yaw), 0, 0, 0, 1];
function turnTo(R, G) {
  const e = [0, 0, 0];
  for (let c = 0; c < 3; c++) { const x = cross([R[c], R[3 + c], R[6 + c]], [G[c], G[3 + c], G[6 + c]]); for (let k = 0; k < 3; k++) e[k] += 0.5 * x[k]; }
  return e;
}
export function hull2(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}
/** The edge of the outline that p is nearest to: { d: m inside it, n: the way in }. */
function nearestEdge(h, [x, y]) {
  let best = { d: Infinity, n: [1, 0] };
  h.forEach((a, i) => { const b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy) || 1, d = (dx * (y - a[1]) - dy * (x - a[0])) / l; if (d < best.d) best = { d, n: [-dy / l, dx / l] }; });
  return best;
}
export function inside(h, p) { if (h.length < 3) return -dist(h, p); const { d } = nearestEdge(h, p); return d >= 0 ? d : -dist(h, p); }
const dist = (h, p) => { const n = nearest(h, p); return hypot(p[0] - n[0], p[1] - n[1]); };
function nearest(h, [x, y]) {
  if (!h.length) return [x, y];
  if (h.length === 1) return [...h[0]];
  if (h.length > 2 && nearestEdge(h, [x, y]).d >= 0) return [x, y];
  let best = null, least = Infinity;
  h.forEach((a, i) => {
    const b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), q = [a[0] + t * dx, a[1] + t * dy], d = hypot(q[0] - x, q[1] - y);
    if (d < least) { least = d; best = q; }
  });
  return best;
}
function shrink(h, by) {
  if (h.length < 3) return h;
  const m = mul2(h.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]), 1 / h.length);
  return h.map((p) => { const d = [p[0] - m[0], p[1] - m[1]], l = hypot(...d) || 1, k = max(0, 1 - by / l); return [m[0] + d[0] * k, m[1] + d[1] * k]; });
}
/** The four of many points that lie furthest out. */
function corners4(points) {
  const best = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => points.reduce((a, b) => (b[0] * (x + 0.01) + b[1] * y > a[0] * (x + 0.01) + a[1] * y ? b : a)));
  return [...new Set(best)];
}
