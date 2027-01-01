// The two steel hands of a bay at work. Everything here is a generator that is called once per picture (const dt = yield) and is over when the
// hands are where they should be, so a job reads from top to bottom: reach, close, lift, travel, set down, let go.
//
// A thing that is held hangs on the hand and goes where the hand really is, a little late and swinging, and not where it was told to be. What is
// told is a path for the thing; each hand is sent to its own grip on it.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { FLAT, gripOf, onBar } from './grip.js';
import { clamp } from './kit.js';
import { POSES } from './pose.js';
import { sheetOf } from './press.js';
import { HOME } from './rest.js';

const TOP = 1.75, MOST = 1.75, ONE = new Vector3(1, 1, 1), UP = new Vector3(0, 0, 1), NEAR = 0.015;
// TOP: m/s in the middle of a way, MOST: when there is a hurry. SAFE: what a palm may be told to do, turning and climbing included; it swings
// a little on top of that, and the steel never does more than 2. NEAR: m
const SAFE = 1.78;
// a way that starts and ends at rest and is even in between, and how long it takes when that is no quicker than top
const RAMP = 0.27, EVEN = 1 / (1 - RAMP);
const even = (t) => (t < RAMP ? (EVEN * t * t) / (2 * RAMP) : t > 1 - RAMP ? 1 - (EVEN * (1 - t) ** 2) / (2 * RAMP) : EVEN * (t - RAMP / 2));
const secondsFor = (m, top, hurry) => Math.max(0.4, (EVEN * m) / Math.min(MOST, top * hurry));
// longer, if a palm would be too quick somewhere on the way. palms(k): where they are at the part k of it
function calm(seconds, palms, n = 24) {
  let most = 0, last = palms(0);
  for (let i = 1; i <= n; i++) { const now = palms(i / n); now.forEach((p, h) => { most = Math.max(most, p.distanceTo(last[h]) * n); }); last = now; }
  return Math.max(seconds, (most * EVEN) / SAFE);
}

export class Hands {
  constructor(bay) { Object.assign(this, { bay, load: null, tool: null, gone: { R: 0, L: 0 } }); }
  of(s) { return this.bay.hands[s]; }

  // ---- one hand

  // from where it is to there: first off what it was at, over whatever stands in between, and down again
  * fly(goals, { clear = 0, top = TOP } = {}) {
    const ways = goals.map((g) => {
      const h = this.of(g.side), from = h.want.at.clone(), to = new Vector3(...g.at), flat = Math.hypot(to.x - from.x, to.y - from.y), peak = Math.max(from.z, to.z, flat > 0.7 ? clear : 0) - Math.max(from.z, to.z);
      return { g, h, from, to, peak, up0: h.want.up.clone(), up1: g.up ? new Vector3(...g.up).normalize() : h.want.up.clone(), palm0: h.want.palm.clone(), palm1: g.palm ? new Vector3(...g.palm).normalize() : h.want.palm.clone(), long: from.distanceTo(to) + peak * 1.3 };
    });
    const place = (w, k) => {
      const at = w.from.clone().lerp(w.to, k); at.z += w.peak * Math.sin(Math.PI * k);
      return { at: at.toArray(), up: turnTo(w.up0, w.up1, k), palm: turnTo(w.palm0, w.palm1, k), hold: w.g.hold };
    };
    const seconds = calm(Math.max(...ways.map((w) => secondsFor(w.long, top, this.bay.hurry))), (k) => ways.map((w) => w.h.palmFor(place(w, k))));
    for (let t = 0; t < seconds;) {
      t += yield;
      const k = even(clamp(t / seconds));
      for (const w of ways) w.h.steer({ ...place(w, k), pose: k > 0.4 ? w.g.pose : undefined, lean: w.g.lean ?? null });
    }
  }

  * wait(seconds) { for (let t = 0; t < seconds;) t += (yield) * this.bay.hurry; }

  // until the steel has come after what it was told
  * arrive(sides, near = NEAR, most = 1.6) {
    for (let t = 0; t < most; t += yield) if (sides.every((s) => { const h = this.of(s); return h.at.x.distanceTo(h.want.at) + h.flex.length() + (h.late ?? 0) < near && h.at.v.length() < 0.12; })) return;
  }

  * home(sides = ['R', 'L']) {
    const left = sides.filter((s) => !this.load?.grips.some((g) => g.side === s) && this.tool?.side !== s);
    if (left.length) yield* this.fly(left.map((s) => ({ side: s, at: HOME[s], up: [0, 0.6, -0.8], palm: [0, -0.8, -0.6], pose: 'loose' })), { clear: this.clear() });
  }

  // so high that nothing standing on the machine is touched
  clear(more = 0) { return Math.max(2.3, this.bay.stands.top + 0.45) + more; }

  // ---- a thing

  // rec: of seen.js. goes: { p, q } its place in the bay when it is where it belongs, out: the way back out of it
  // Afterwards it hangs on the hands (this.load)
  // face: it has to be taken from this side, flat on it. first: how it leaves the place where it is
  * take(rec, { goes = null, out = UP, side = null, face = null, first = [0, 0, 0.16] } = {}) {
    const { bay } = this, node = rec.node, at = placeIn(bay.group, node), size = rec.piece.size, kg = rec.of?.mass ?? 20, x = goes ? goes.p.x - bay.stands.root.position.x : 0;
    const one = side ?? this.sideFor(at.p, goes?.p ?? at.p), thing = { size, kg, kind: rec.of?.kind, hold: holdsOf(rec), sheet: sheetOf(rec) };
    const grip = gripOf(thing, at.q, goes?.q ?? at.q, { x, out, side: one, face }), sides = grip.sides.map((g) => g.side);
    if (this.tool && sides.includes(this.tool.side)) yield* this.putTool();
    for (const s of sides) this.gone[s]++;
    const open = grip.sides.map((g) => ({ ...this.aim(g, at.p, at.q, 0.34), pose: g.hold.open })), on = grip.sides.map((g) => ({ ...this.aim(g, at.p, at.q, 0), pose: g.hold.open }));
    yield* this.fly(open, { clear: Math.max(at.p.z + size.length() / 2 + 0.5, 1.9) });
    yield* this.arrive(sides, 0.06);
    yield* this.fly(on, { top: 0.8 });
    yield* this.arrive(sides);
    for (const g of grip.sides) this.of(g.side).steer({ pose: g.hold.pose });
    yield* this.wait(0.5);
    bay.seen.theirs.add(node); bay.works.rolling.delete(rec);
    bay.group.attach(node); bay.seen.lying.leave(rec);
    this.load = { rec, node, kg, size, thing, grips: grip.sides, name: grip.name, p: at.p.clone(), q: at.q.clone(), offs: grip.sides.map((g) => offset(this.of(g.side).frame(), node)) };
    for (const s of sides) this.of(s).load = kg / sides.length / 220;
    bay.tell('take', { at: bay.world(at.p), kg });
    yield* this.move([{ p: at.p.clone().add(new Vector3(...first)) }], { top: 0.6 });
  }

  // a hand's place on a thing that is at p, turned q. off: how far it is away from it still, straight out of the palm
  aim({ side, p, q, hold, lean }, P, Q, off) {
    const turn = Q.clone().multiply(q), up = new Vector3(0, 1, 0).applyQuaternion(turn), palm = UP.clone().applyQuaternion(turn), at = p.clone().applyQuaternion(Q).add(P).addScaledVector(palm, -off);
    return { side, at: at.toArray(), up: up.toArray(), palm: palm.toArray(), hold: hold.at, lean };
  }

  // Which hand: the one on whose side it lies and goes. Neither reaches past the other one
  sideFor(a, b) { const x = b.x * 0.6 + a.x * 0.4; return Math.abs(x) < 0.25 ? (this.bay.out > 0 ? 'R' : 'L') : x > 0 ? 'R' : 'L'; }

  // legs: [{ p, q?, over? }], the thing goes from one to the next. over: at least that high in between
  * move(legs, { top = TOP } = {}) {
    const { load, bay } = this, heavy = 1 + load.kg / 900;
    for (const { p, q = load.q, over = 0, slow = 1 } of legs) {
      const from = load.p.clone(), turn = load.q.clone(), high = Math.max(0, over - Math.max(from.z, p.z)), long = from.distanceTo(p) + high * 1.3 + turn.angleTo(q) * 0.35;
      const place = (k) => { const at = from.clone().lerp(p, k); at.z += high * Math.sin(Math.PI * k); return [at, turn.clone().slerp(q, k)]; };
      const palms = (k) => load.grips.map((g) => this.of(g.side).palmFor(this.aim(g, ...place(k), 0)));
      const seconds = calm(secondsFor(long, (top * slow) / heavy, bay.hurry), palms);
      for (let t = 0; t < seconds;) {
        t += yield;
        [load.p, load.q] = place(even(clamp(t / seconds)));
        this.send();
      }
    }
  }

  send() { for (const g of this.load.grips) this.of(g.side).steer({ ...this.aim(g, this.load.p, this.load.q, 0), pose: g.hold.pose }); }

  // Into its place: over the machine, in along the way it goes in, and down on what holds it
  * bring({ p, q }, out) {
    const { load, bay } = this, back = out.clone().multiplyScalar(out.z > 0.7 ? 0.34 : 0.50), before = p.clone().add(back), high = Math.max(this.clear() + load.size.length() * 0.35, before.z), far = Math.hypot(before.x - load.p.x, before.y - load.p.y);
    yield* this.move([{ p: before, q, over: far > 0.6 ? high : 0 }]);
    yield* this.arrive(load.grips.map((g) => g.side), 0.03, 1.2);
    yield* this.move([{ p: p.clone(), q }], { top: 0.55 });
    yield* this.arrive(load.grips.map((g) => g.side));
  }

  // It rests where it is now. keep: the hands stay on it, because nothing else holds it yet. stay: they only open, and stay where they are
  * drop({ keep = false, stay = false, weight = true } = {}) {
    const { load, bay } = this;
    if (!load) return;
    if (!load.down) { load.down = true; bay.seen.theirs.delete(load.node); load.rec.still = false; if (weight) bay.landed(load); }
    if (keep) return;
    this.load = null;
    for (const g of load.grips) { const h = this.of(g.side); h.load = 0; h.steer({ pose: g.hold.open }); }
    yield* this.wait(0.25);
    if (stay) return;
    yield* this.fly(load.grips.map((g) => ({ ...this.aim(g, load.p, load.q, 0.45), pose: g.hold.open })), { top: 1.2 });
  }

  // At once: whoever was at work is needed for something else. What hangs on the hands stays there: whatever comes next begins with it (play.js, free)
  stop() { for (const s of ['R', 'L']) this.of(s).steer({ spin: 0 }); }

  // Open, wherever they are. Only when nobody sees it: what they held goes where it belongs by itself (seen.js, settle)
  letGo() {
    const { load } = this;
    this.stop();
    if (!load) return;
    this.bay.seen.theirs.delete(load.node); load.rec.still = false; this.load = null;
    for (const g of load.grips) { const h = this.of(g.side); h.load = 0; h.steer({ pose: g.hold.open }); }
  }

  // ---- the impact driver

  toolIn(side) { return this.tool?.side === side; }

  // where a hand has to be so that the nose of the driver is at p, driving along dir. off: how far it is off the head still
  driving(side, p, dir, off) {
    const { reach, high } = this.bay.gun, level = Math.abs(dir.z) < 0.6, t = level ? (p.z > 1.55 ? DOWN2 : UP).clone() : new Vector3(side === 'R' ? -1 : 1, 0, 0), q = side === 'R' ? 1 : -1;
    t.addScaledVector(dir, -t.dot(dir)).normalize();
    const at = p.clone().addScaledVector(dir, -reach - off).addScaledVector(t, -high), palm = new Vector3().crossVectors(t, dir).multiplyScalar(q);
    return { side, at: at.toArray(), up: dir.toArray(), palm: palm.toArray(), hold: GRIP.at, pose: GRIP.pose };
  }

  * fetchTool(side) {
    if (this.toolIn(side)) return;
    const { gun } = this.bay, g = gun.rest, q = side === 'R' ? 1 : -1, dir = g.dir, palm = new Vector3().crossVectors(UP, dir).multiplyScalar(q), at = { side, at: g.at.toArray(), up: dir.toArray(), palm: palm.toArray(), hold: GRIP.at };
    this.gone[side]++;
    yield* this.fly([{ ...at, at: g.at.clone().addScaledVector(palm, -0.34).toArray(), pose: GRIP.open }], { clear: 1.9 });
    yield* this.arrive([side], 0.05);
    yield* this.fly([{ ...at, pose: GRIP.open }], { top: 0.8 });
    yield* this.arrive([side], NEAR, 1);
    this.of(side).steer({ pose: GRIP.pose }); yield* this.wait(0.4);
    this.tool = { side, off: offset(this.of(side).frame(), gun.node) };
    yield* this.fly([{ ...at, at: g.at.clone().add(new Vector3(0, 0, 0.4)).toArray(), pose: GRIP.pose }], { top: 1.1 });
  }

  * putTool() {
    if (!this.tool) return;
    const { side } = this.tool, { gun } = this.bay, g = gun.rest, q = side === 'R' ? 1 : -1, palm = new Vector3().crossVectors(UP, g.dir).multiplyScalar(q), at = { side, up: g.dir.toArray(), palm: palm.toArray(), hold: GRIP.at, pose: GRIP.pose };
    yield* this.fly([{ ...at, at: g.at.clone().add(new Vector3(0, 0, 0.4)).toArray() }], { clear: 1.9 });
    yield* this.arrive([side], 0.04);
    yield* this.fly([{ ...at, at: g.at.toArray() }], { top: 0.5 });
    yield* this.arrive([side]);
    this.tool = null; gun.home();
    this.of(side).steer({ pose: GRIP.open }); yield* this.wait(0.3);
    yield* this.fly([{ ...at, at: g.at.clone().addScaledVector(palm, -0.34).toArray(), pose: GRIP.open }], { top: 0.8 });
  }

  // ---- every picture, after the hands have moved: what they hold comes along

  follow() {
    const { load, tool } = this;
    if (load && !load.down) {
      const got = load.grips.map((g, k) => new Matrix4().multiplyMatrices(matrixOf(this.of(g.side).frame()), load.offs[k])), p = got.map((m) => new Vector3().setFromMatrixPosition(m)), q = got.map((m) => new Quaternion().setFromRotationMatrix(m));
      load.node.position.copy(p[0]); load.node.quaternion.copy(q[0]);
      if (got[1]) {
        // two hands: the middle between what each of them says, and the line from one to the other
        const [a, b] = load.grips.map((g) => this.of(g.side).frame().at), l = load.grips.map((g) => g.p.clone().applyQuaternion(load.q)), told = l[1].clone().sub(l[0]).normalize(), now = b.clone().sub(a).normalize();
        load.node.quaternion.copy(new Quaternion().setFromUnitVectors(told, now).multiply(load.q));
        load.node.position.copy(a.clone().add(b).multiplyScalar(0.5)).sub(load.grips[0].p.clone().add(load.grips[1].p).multiplyScalar(0.5).applyQuaternion(load.node.quaternion));
      }
    }
    if (tool) { const m = new Matrix4().multiplyMatrices(matrixOf(this.of(tool.side).frame()), tool.off); m.decompose(this.bay.gun.node.position, this.bay.gun.node.quaternion, new Vector3()); }
  }

  // how far each closed hand is from its hold, in m (for the test)
  slips() {
    const { load } = this;
    if (!load || load.down) return [];
    return load.grips.map((g) => this.of(g.side).frame().at.distanceTo(g.p.clone().applyQuaternion(load.node.quaternion).add(load.node.position)));
  }
}

const GRIP = onBar(0.074), DOWN2 = new Vector3(0, 0, -1);
const matrixOf = ({ at, turn }) => new Matrix4().compose(at, turn, ONE);
const offset = (frame, node) => { node.updateMatrix(); return matrixOf(frame).invert().multiply(node.matrix); };
const turnTo = (a, b, k) => { const q = new Quaternion().setFromUnitVectors(a, b), s = new Quaternion().slerp(q, k); return a.clone().applyQuaternion(s).toArray(); };
export const placeIn = (group, node) => { node.updateWorldMatrix(true, false); const p = new Vector3(), q = new Quaternion(); new Matrix4().copy(group.matrixWorld).invert().multiply(node.matrixWorld).decompose(p, q, new Vector3()); return { p, q }; };
// `hold` of its row stands in the frame of the machine, in mm (BIG.md 4.4); here in that of the thing, in m
const holdsOf = (rec) => rec.of?.hold?.map((h) => ({ at: h.at.map((v, k) => v * 0.001 - rec.piece.mid.getComponent(k)), along: h.along, r: h.r * 0.001 }));
export { FLAT, POSES };
