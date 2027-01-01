// The motor layer of the language (../command/motor.js: channels, eases, postures) for bodies it was not written for: one that rolls, one that stays
// where it is, one whose trunk turns on a waist. Bodies on legs go through unchanged.

import { Chan, Motor, pushOut } from '../command/motor.js';
import { pointsOf } from '../anatomy.js';
import { sub, dot } from '../../world.js';
import { Arm } from '../command/arm.js';
import { D2R, R2D, clamp, wrapPi } from '../command/turns.js';

const { abs, min, max, hypot, atan2, cos, sin, sqrt } = Math;

export class BodyMotor extends Motor {
  constructor(mech, body) {
    super(mech, body.names); this.body = body;
    // Whoever fights stands with one shoulder forward (stand()): feet and trunk are turned by `blade` out of the way he looks, and the own frame stays the way he looks
    this.blade = 0; this.bladeTo = 0; this.bladeRest = 0; this.toes = null; this.fighting = false; this.named = false;
    this.twist = new Chan(1, () => [0]);                                    // degrees a blow turns the trunk beyond what was told (fists.js)
    this.into = new Chan(1, () => [this.fighting && this.leans ? 0.35 : 0]);   // how far the weight goes into a blow: 1 all of it, below nought: drawn back for it. Who fights leans in a little all the time
    const { turn } = this.hips; turn.auto = turn.target = () => [this.fighting && this.carried ? this.blade * R2D : this.post.turn];
  }

  // ---- the stance of a fight, and what a blow asks of the trunk ---------------------------------------

  /** yaw: radians the feet are turned out of the way it looks, 0: square. on: it has somebody before it, so the hands that have nothing to do are up. */
  stand(on, yaw = 0) { this.fighting = on; this.bladeRest = on ? yaw : 0; this.bladeTo = on ? this.toes ?? yaw : 0; }
  get guarding() { return this.fighting && !this.named; }
  /** Degrees in the own frame: where the trunk was told to look without the blow, and where it looks. */
  told() { return this.carried ? clamp(this.hips.turn.target()[0], -90, 90) : this.looks() - this.twist.target()[0]; }
  looks() { const { rot } = this.mech.model.links[this.waistJoint?.i ?? 0].body; return wrapPi(atan2(rot[3], rot[0]) - this.base.yaw) * R2D; }
  /** deg: the trunk turns by so much more than it was told to, as fast as the feet bear (or the waist, or what it rolls on). null: back again. */
  swing(deg) { if (deg === null) this.twist.release(0.35); else this.twist.to(() => [deg], 0.12, 'smooth'); }
  /** The weight goes with a blow: back while the fist is drawn, into it when it flies. The balance does it as it does hips that are told a place; null: it stands upright again. */
  weight(x) { if (x === null) this.into.release(0.3); else this.into.to(() => [x], x > 0 ? 0.13 : 0.2, x > 0 ? 'out' : 'smooth'); }
  /** Who stands on two legs and has motors in them can lean into a blow. On oil that is a matter of the balance (tonnes), on four there is nothing to lean with. */
  get leans() { return this.carried && this.mech.legs.length === 2 && ![...this.arms.values()].some((a) => a.oil); }
  /** Nothing is told to walk. */
  stops() { return !this.go && !this.vel; }
  /** A place of the drawing at the trunk this arm hangs on, in the own frame. */
  onTrunk(name, p) { return this.toMe(this.mech.model.links[this.arms.get(name).root].body.toWorld(p)); }
  /** Where a fist waits for its blow: before its own shoulder, the elbow bent. */
  chamber(name, drawn = false) { const h = this.mech.hands.find((x) => x.name === name), side = h.shoulder[1] < 0 ? -1 : 1, p = [h.shoulder[0] + 0.45 * h.reach, h.shoulder[1] - side * 0.05 * h.reach, h.shoulder[2]]; return drawn ? p : this.onTrunk(name, p); }

  tick(dt) {
    const { post } = this, hands = post.hands;
    if (this.guarding) post.hands = 'guard';
    const want = super.tick(dt);
    if (this.guarding) post.hands = hands;
    if (want && this.them) want.them = this.them;
    return want;
  }

  /** The feet turn under the way it looks, and what it was told to walk is told to the feet in their own heading. */
  turned(go, dt) {
    const e = this.bladeTo - this.blade;
    let r = 0;
    if (abs(e) > 0.01) { r = clamp(4 * e, -1.1, 1.1); this.blade += r * dt; } else if (abs(e) <= 0.01) this.blade = this.bladeTo;
    if (!this.blade && !r) return go;
    const [x, y] = go?.v ?? [0, 0], c = cos(this.blade), s = sin(this.blade), out = { v: [c * x + s * y, c * y - s * x], w: (go?.w ?? 0) + r };
    return out.v[0] || out.v[1] || out.w ? out : null;
  }

  /** The balance has read the machine anew, because something came off. Names stay as they are through a whole fight: what is gone has the number -1. */
  take() {
    const { mech, names } = this, at = new Map(mech.model.links.map((l, i) => [l.link.id, i])), left = new Set([...mech.hands, ...mech.legs].map((l) => l.name));
    this.model = mech.model;
    for (const j of Object.values(names.byId)) j.i = at.get(j.id) ?? -1;
    for (const [id, c] of this.single ?? []) if (!at.has(id)) this.single.delete(id); else c.j.i = at.get(id);
    for (const group of [this.hand, this.foot]) for (const name in group) if (!left.has(name)) delete group[name];
    this.arms = new Map(mech.hands.map((h) => [h.name, this.armOf(h)]));
    for (const c of Object.values(this.hand)) c.sent = c.pace = undefined;
  }

  /** The arm as built: its stops, its drives. A joint that others turn too, or nobody, is taken as it stands. */
  armOf(h) {
    const { mech, names } = this, arm = new Arm(mech, h), shared = new Set((names.joints.waist ?? []).map((j) => j.i));
    for (const j of arm.joints) { const own = names.byId[j.id]; [j.lo, j.hi] = mech.limits[j.i - 1]; j.rate = 0.8 * (own?.rate ?? 0) * D2R; j.Nm = own?.Nm || 0; j.still = shared.has(j.i) || !j.rate || !j.Nm; }
    arm.reset();
    return arm;
  }

  /** s this hand needs from where it is to a place in the own frame, with all its drives give. */
  needs(name, p) {
    const arm = this.arms.get(name);
    if (!arm || !arm.joints.some((j) => !j.still)) return 0;
    if (!this.hand[name].sent) arm.reset();
    return arm.takes(this.seen(arm, p).at).seconds;
  }

  /** A place in the own frame as the arm will have it when the trunk is turned as far as it was told to, and that turn in degrees: hips that go with a blow belong to it. */
  seen(arm, p) {
    const { body } = this.mech.model.links[arm.root], { rot } = body, now = wrapPi(atan2(rot[3], rot[0]) - this.base.yaw), told = this.carried ? this.toldTurn() : now, c = cos(now - told), s = sin(now - told);
    return { at: body.toLocal(this.toWorld([c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]])), turned: told * R2D };
  }

  /** Radians the trunk was told to turn, as far as it can over the feet as they stand. */
  toldTurn() { const t = clamp(this.hips.turn.target()[0] + this.twist.target()[0], -90, 90) * D2R, { mech } = this; return mech.canTurn ? wrapPi(mech.canTurn(this.base.yaw + t) - this.base.yaw) : t; }

  /** m by which this hand stays short of a place because the arm folds no further that way, and how far the trunk is turned meanwhile, degrees. */
  short(name, p) {
    const arm = this.arms.get(name);
    if (!arm) return { miss: 0, turned: 0 };
    const { at, turned } = this.seen(arm, p);
    return { miss: hypot(...sub(arm.pose(arm.reachFor(at)).at, at)), turned };
  }

  within(name, at, dt, hard) {
    const arm = this.arms.get(name);
    if (!arm?.swing) at = this.apart(name, at);
    arm?.joints.forEach((j, n) => { if (j.still) { arm.q[n] = arm.aim[n] = j.lo = j.hi = this.mech.model.q[j.i - 1]; arm.w[n] = arm.pace[n] = 0; } });
    return super.within(name, at, dt, hard);
  }

  /**
   * A hand that is sent through another limb goes round it, as it goes round the trunk: every limb is a chain of thick lines, as thick as its parts
   * are drawn. Only the goal gives way; when two limbs meet all the same (a blow knocks an arm aside) that is up to the engine.
   */
  apart(name, at) {
    const own = this.bonesOf(name), mine = own?.at(-1)?.r ?? 0;
    const lines = [...this.mech.hands, ...this.mech.legs].flatMap((l) => (l.name === name ? [] : (this.bonesOf(l.name) ?? []).map(({ body, a, b, r }) => [body.toWorld(a), body.toWorld(b), r + mine])));
    for (let round = 0; round < 6; round++) {                                   // out of one may be into the next
      const was = at;
      for (const [a, b, r] of lines) at = pushOut(at, a, b, r);
      if (at === was) break;
    }
    return at;
  }
  bonesOf(name) {
    const { model, hands, legs } = this.mech;
    if (this.bones?.model !== model) this.bones = Object.assign(new Map(), { model });
    if (this.bones.has(name)) return this.bones.get(name);
    const l = [...hands, ...legs].find((x) => x.name === name), shared = new Set((this.names.joints.waist ?? []).map((j) => j.i)), out = [];
    if (l) {
      const chain = l.chain.filter((i) => !shared.has(i)), ends = [...chain.map((i) => model.links[i].at), l.at ?? l.ankle ?? l.home];
      chain.forEach((i, k) => {
        const a = ends[k], b = ends[k + 1], d = sub(b, a), n = hypot(...d);
        if (n < 0.12 * l.reach) return;                                        // two axles of one joint are no bone
        const off = pointsOf(model.links[i].link).map((p) => { const e = sub(p, a), t = clamp(dot(e, d) / (n * n), 0, 1); return hypot(e[0] - t * d[0], e[1] - t * d[1], e[2] - t * d[2]); }).sort((x, y) => x - y);
        out.push({ body: model.links[i].body, a, b, r: min(off[Math.floor(0.7 * off.length)] ?? 0, 0.15 * l.reach) });
      });
    }
    this.bones.set(name, out);
    return out;
  }

  /** A joint that does not belong to the arm alone keeps the angle somebody else gave it. */
  limbs(dt, want) {
    const before = { ...want.joints };
    super.limbs(dt, want);
    for (const arm of this.arms.values()) for (const j of arm.joints) if (j.still && typeof want.joints?.[j.id] === 'object') { if (j.id in before) want.joints[j.id] = before[j.id]; else delete want.joints[j.id]; }
  }

  get waistJoint() { return this.names.joints.waist?.find((j) => j.kind === 'twist') ?? null; }

  get carried() { return (this.body ?? this.mech.body).ground.carried; }                       // asked before this.body is there
  floor() { return this.floor0 ??= this.mech.legs.length ? min(...this.mech.legs.map((l) => l.home[2])) : this.body.floor; }

  /**
   * Without feet the body stands where its hips are, and looks where its frame looks. Legs that cannot turn over the floor leave the pelvis as it
   * stands, and the waist turns the rest: then the trunk is what looks somewhere, what the language calls facing, what the arms hang on and what a
   * turn is asked of. (With the pelvis in its place the waist went on turning for ever, and the legs walked to wherever it had got to.)
   */
  place() {
    // Legs in the pilot's own hands (run): nobody else sets them down, so nobody kept count of how far they turned it. Then the hips say where it stands and looks,
    // or it goes on being told the heading it had when it took the legs
    const { mech: m0 } = this, own = m0.want?.motors;
    if (own && m0.home && m0.legs.length && m0.legs.every((l) => l.ids?.some((id) => id in own))) { const { rot } = m0.model.links[m0.root ?? 0].body; m0.home.yaw = atan2(rot[3], rot[0]); }
    if (this.carried) { super.place(); const { mech } = this; if (mech.turns === false && mech.waist != null) this.stood[2] = mech.yaw; else if (this.blade) this.stood[2] = wrapPi(this.stood[2] - this.blade); return; }
    const { body } = this.mech.model.links[0], p = body.toWorld(this.names.parts.hips.at);
    this.stood = [p[0], p[1], atan2(body.rot[3], body.rot[0])];
  }

  depth() { return max(0.02, super.depth()); }

  /**
   * Three seconds of pushing without getting 5 cm or 5 degrees further: something is in the way. The walk is over then and the program goes on, or it stands there
   * for the 12 s a walk may take. What goes on legs has to have set down five feet in vain as well: two tonnes take longer than that for one step, and to the side they go six centimetres with two of them.
   */
  blocked(dt) {
    const gz = this.go;
    if (!gz || gz.hold || gz.there) return;
    const [x, y, yaw] = this.stood, m = gz.mark;
    if (!m || hypot(x - m[0], y - m[1]) > 0.05 || abs(wrapPi(yaw - m[2])) > 0.09) { gz.mark = [x, y, yaw, this.mech.steps]; gz.held = 0; return; }
    if ((gz.held += dt) < 3 || (this.carried && this.mech.steps < m[3] + 5)) return;
    const to = typeof gz.to === 'function' ? gz.to() : gz.to;
    this.go = null; this.walkDone = gz.id;
    this.tell?.(hypot(to[0] - x, to[1] - y), gz.near ?? 0);
  }

  locomote(dt) {
    this.blocked(dt);
    const g = this.body.ground;
    if (g.on === 'legs' || g.side) {
      // whoever wants to walk off after a blow does it when the blow is over
      // and a blow has its step: it is carried in to where it strikes
      const step = !this.go && !this.vel || this.held?.() ? this.steps?.() ?? null : null;
      if (!step && !this.held?.()) return this.turned(super.locomote(dt), dt);
      const { go, vel } = this; this.go = null; this.vel = step;
      const out = this.turned(super.locomote(dt), dt);
      Object.assign(this, { go, vel });
      return out;
    }
    this.waistTo = 0;
    const waits = this.held?.(), gz = waits ? null : this.go, vel = waits || !this.go && !this.vel ? this.steps?.() ?? null : this.vel, { base: b } = this, [x, y, yaw] = this.stood, most = max(0.2, g.spin * D2R), A = 7;
    let v = 0, w = 0;
    if (gz && g.driven) {
      gz.t += dt;
      const to = typeof gz.to === 'function' ? gz.to() : gz.to, dx = to[0] - x, dy = to[1] - y, d = hypot(dx, dy), near = gz.near ?? 0.05;
      const face = gz.face == null ? null : typeof gz.face === 'function' ? gz.face() : gz.face, rate = min(gz.turnRate || most, most);
      let done = true;
      if (d > (gz.there ? near + 0.06 : near + 0.02)) {
        const err = wrapPi(atan2(dy, dx) - yaw), back = abs(err) > (gz.back ? 1.4 : 1.75), e = back ? wrapPi(err - Math.PI) : err;
        gz.back = back;
        // it slows down in time, and drives only as fast as its nose is near the way it has to go
        const pace = min(gz.speed || 0.5 * g.top, g.top, 0.05 + sqrt(2 * 2.2 * max(0, d - near)) * 0.9);
        v = (back ? -1 : 1) * pace * max(0, cos(e)) ** 3;
        w = clamp(5 * e, -rate, rate);
        done = false; gz.there = false;
      } else {
        gz.there = true;
        if (face != null) { const e = wrapPi(face - yaw); if (abs(e) > (gz.turned ? 0.12 : 0.06)) { w = clamp(5 * e, -rate, rate); done = false; gz.turned = false; } else gz.turned = true; }
      }
      if (face != null && this.waistJoint) this.waistTo = wrapPi(face - yaw) * R2D;
      if (done) { gz.still = (gz.still ?? 0) + dt; if (!gz.hold && gz.still > 0.05) { this.go = null; this.walkDone = gz.id; } } else gz.still = 0;
    } else if (gz) {                                                      // nothing drives it: a waist can still turn to where it should look
      const face = gz.face == null ? null : typeof gz.face === 'function' ? gz.face() : gz.face;
      if (face != null && this.waistJoint) this.waistTo = wrapPi(face - yaw) * R2D;
      if ((gz.t += dt) > 0.6 && !gz.hold) { this.go = null; this.walkDone = gz.id; }
    } else if (vel) { v = clamp(vel[0], -g.top, g.top); w = clamp(vel[2] || 0, -most, most); }
    // no waist: the whole machine turns into its blow
    const more = this.twist.tick(dt)[0];
    if (this.waistJoint || g.on === 'nothing' || !g.spin) this.more = more; else { this.more = 0; const e = more * D2R - (this.turnedBy ?? 0); if (abs(e) > 0.02) { const r = clamp(5 * e, -most, most); w = clamp(w + r, -most, most); this.turnedBy = (this.turnedBy ?? 0) + r * dt; } }
    b.vx += clamp(v - b.vx, -A * dt, A * dt); b.vy = 0; b.w += clamp(w - b.w, -40 * dt, 40 * dt);
    if (abs(b.vx) < 0.01 && !v) b.vx = 0;
    if (abs(b.w) < 0.02 && !w) b.w = 0;
    return b.vx || b.w ? { v: [b.vx, 0], w: b.w } : null;
  }

  /** Without legs the hips are the waist, as far as there is one. */
  trunk(dt, want) {
    if (this.carried) {
      super.trunk(dt, want);
      const t = (want.hips?.turn ?? 0) + this.twist.tick(dt)[0] * D2R - this.blade;          // the balance counts from the feet
      const x = this.into.tick(dt)[0];
      if (abs(x) > 0.01) { const h = (want.hips ??= {}); h.forward = (h.forward ?? 0) + 0.11 * this.k * x; h.bend = (h.bend ?? 0) + 10 * D2R * x; }
      if (abs(t) > 1e-4) (want.hips ??= {}).turn = t; else if (want.hips) { delete want.hips.turn; if (!Object.keys(want.hips).length) delete want.hips; }
      return;
    }
    const H = this.hips, S = this.spine, val = (c) => c.tick(dt)[0], bend = val(H.bend) + val(S.bend), lean = val(H.lean) + val(S.lean), twist = val(H.turn) + val(S.twist);
    // a waist follows what it is told to look at, no faster than it can: that is the joint's business
    this.turnTo = (this.turnTo ?? 0) + clamp((this.waistTo ?? 0) - (this.turnTo ?? 0), -400 * dt, 400 * dt);
    for (const f of ['forward', 'left', 'height']) val(H[f]);
    for (const j of this.names.joints.waist ?? []) { const deg = j.kind === 'twist' ? twist + this.turnTo + (this.more ?? 0) : j.kind === 'out' ? lean : bend; if (deg || this.wasTurned) { this.set(want, j, deg); this.wasTurned = true; } }
    const C = this.headC, turnHead = val(C.turn), nod = val(C.nod), tilt = val(C.tilt);
    for (const j of this.names.joints.neck ?? []) { const deg = j.kind === 'twist' ? turnHead : j.kind === 'out' ? tilt : nod; if (deg) this.set(want, j, deg); }
  }

  /**
   * The nearest to that place its joints let the hand come: an arm that cannot go inwards holds it before its own side. null: an arm of less than three joints (a boom, a fork),
   * or one that gets neither so high nor so near, has no guard; it would only shake the body with trying.
   */
  guardAt(name, p) {
    const known = (this.guardsOf ??= new Map()), arm = this.arms.get(name), key = `${name} ${p.map((x) => x.toFixed(2)).join()}`;
    if (!known.has(key)) { const { at } = arm.pose(arm.reachFor(p, arm.joints.map((j) => j.home))); known.set(key, arm.joints.length > 2 && hypot(at[0] - p[0], at[2] - p[2]) < 0.3 * arm.long ? at : null); }
    return known.get(key);
  }

  /** A guard belongs to the shoulders: it turns with the waist. */
  guardOf(name) {
    // Before somebody it hangs on the shoulders whatever they do: the hand that leads further out and a little lower, the one behind it at the chin. Both high and far out before him, nothing ever came through but knuckles on knuckles
    if (this.fighting) { const h = this.mech.hands.find((x) => x.name === name), side = h.shoulder[1] < 0 ? -1 : 1, r = h.reach, leads = this.blade * side < 0, p = [h.shoulder[0] + r * (leads ? 0.46 : 0.3), h.shoulder[1] - side * (leads ? 0.05 : 0.1) * r, h.shoulder[2] + r * (leads ? -0.12 : 0.08)]; const q = this.guardAt(name, p); return q ? this.onTrunk(name, q) : this.homeOf(name); }
    const p = super.guardOf(name), j = this.waistJoint;
    if (!j || this.carried) return p;
    const a = this.mech.model.q[j.i - 1] * Math.sign(j.axis[2] || 1), c = cos(a), s = sin(a), o = this.names.parts.hips.at, x = p[0] - (j.at[0] - o[0]), y = p[1] - (j.at[1] - o[1]);
    return [j.at[0] - o[0] + c * x - s * y, j.at[1] - o[1] + s * x + c * y, p[2]];
  }
}
