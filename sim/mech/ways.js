// Getting up by what this very body has learned at the bench (practice.js): rows of moves that lead from lying to standing, tried out in the game's own physics.
// It goes for every body, whatever it stands on: nothing here knows legs, wheels or arms.
//
//   robot.ways: [{ from, row: [{ up: [x, y, z], high, q: { joint: rad }, to: { joint: rad }, T, drive }, …] }]
//     up     how far each axis of the trunk looks up; high: height of its weight, standing is 1; q: where its joints were. So it lay after that move
//     to, T  the move that led there: where the joints were sent, and in how many seconds; drive: [left, right] -1 … 1 for what rolls. The first place has none
//     on     the next move follows at once and uses the swing; without it the body gets a moment to lie still first, and then the next one begins as at the bench
//     over   its soles are on the floor and its weight goes over them: the ankles are not led to an angle but press so that it comes there and stays there (Lead, press)
//
// It gets up with open eyes. A body never lies as it did at the bench: it takes the row up at the place that is nearest to how it lies. After every move it looks
// whether that has brought it where it should be; if not it looks again from there, at all rows, and leaves alone what has just failed.
import { clamp, cross, dot, normalize, sub } from '../world.js';

const { abs, max, min, hypot } = Math;
const smooth = (s) => { s = clamp(s, 0, 1); return s * s * (3 - 2 * s); };
const apart = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** s at most that a body gets after a move until it lies still. */
export const REST = 0.35, LONG = 0.9;                      // the second where its weight is on the way over its soles
export const calm = (mech) => { const { model, h0 } = mech, { ang } = model.links[0].body; return hypot(...ang) + hypot(...model.vel) / h0 < 0.35; };

/** Leads all joints from where they were sent last to other angles, together and without a jerk, each with the drive it has. At the bench and in the fight the same. */
export class Lead {
  constructor(mech) { this.mech = mech; this.fresh(); }

  /** From where its joints are, not from where they were sent. */
  fresh() { const { model } = this.mech; this.goal = Float64Array.from(model.q); this.more = new Float64Array(model.n); this.a = this.goal; this.b = this.goal; this.t = 0; this.T = 1; this.drive = null; this.over = false; this.miss = 0; }

  toward(to, T, drive = null, over = false) { this.a = Float64Array.from(this.goal); this.b = to; this.t = 0; this.T = T; this.drive = drive; this.over = over; this.from = null; this.miss = 0; }

  /** → { [link index]: { tau, q, w, kp, kd } } */
  tick(dt) {
    const { mech } = this, { model, motors, hi, lo, under } = mech, joints = {};
    mech.limitsNow({});
    this.t += dt;
    const s = smooth(this.t / this.T), was = smooth((this.t - dt) / this.T);
    for (let i = 0; i < model.n; i++) {
      const { link } = model.links[i + 1];
      if (!motors[i] || (under.rules && under.wheelJoints.has(i))) continue;
      const most = max(hi[i], -lo[i]), q = this.goal[i] = this.a[i] + s * (this.b[i] - this.a[i]), w = ((s - was) / dt) * (this.b[i] - this.a[i]);
      // What it carries bends every joint a few degrees out of the pose, and all of them together put the weight beside the feet: what is missing is asked for on top
      const more = this.more[i] = clamp(this.more[i] + 5 * dt * (q - model.q[i]), -0.12, 0.12);
      joints[link.index] = { tau: 0, q: q + more, w, kp: 10 * most, kd: 0.35 * most };
    }
    if (under.rules) for (const r of under.driven) if (r.motor.ok()) { const x = this.drive && this.t <= this.T ? this.drive[r.centre0()[1] < 0 ? 1 : 0] : 0; r.motor.order(0, 0.6 * x * r.motor.free * (r.way0[0] < 0 ? -1 : 1), x ? 0.3 * r.motor.Nm / max(1, 0.2 * r.motor.free) : 0, under, joints); }
    if (this.over) this.press(joints, s);
    return joints;
  }

  /**
   * Eyes open while it comes up with its soles on the floor. A degree more or less in an ankle that is held stiff moves the weight by two centimetres, and no two bodies and no two
   * falls are alike to a degree. So the ankles are not told an angle: they press on the floor a little beyond the place the weight is heading for, and that brings it over the middle
   * of the soles, whatever it carries and however its trunk and its arms are led meanwhile. No force but that of its own ankles.
   */
  press(joints, s) {
    const { mech } = this, { model, legs, hi, lo, motors } = mech;
    model.read();
    const { com, vel, mass } = model, w = Math.sqrt(9.81 / max(0.3 * mech.h0, com[2])), at = [com[0] + vel[0] / w, com[1] + vel[1] / w, 0], stand = legs.filter((l) => !l.wheel && !l.stump && l.corners.length > 2), now = [];
    for (const leg of stand) {
      const i = leg.chain.findLast((j) => abs(model.links[j].axis[1]) > 0.9), { body } = model.links[leg.piece];
      if (!i || !motors[i - 1]) continue;
      const pts = leg.corners.map((c) => body.toWorld(c));
      if (pts.filter((c) => c[2] < 0.012).length < 2) continue;                                // this one is in the air, or on one corner: led like the others
      const { link, body: shin, axis, at: from } = model.links[i], hinge = shin.toWorld(from), ahead = normalize(cross(shin.dirToWorld(axis), [0, 0, 1]));
      const u = pts.map((c) => dot(sub(c, hinge), ahead)), x = dot(sub(at, hinge), ahead);
      // a heel that comes up carries nothing: the hands still have the weight, so press less far ahead until the sole lies flat again
      const mid = u.reduce((t, v) => t + v, 0) / u.length, rise = u.reduce((t, v, k) => t + (v - mid) * pts[k][2], 0) / u.reduce((t, v) => t + (v - mid) ** 2, 0), low = min(...u), high = max(...u);
      now.push({ i, link, x, low, high, lifts: 4 * rise * (high - low) });
    }
    if (!now.length) return;
    this.from ??= new Map(now.map((f) => [f.i, f.x - (f.low + f.high) / 2]));
    for (const { i, link, x, low, high, lifts } of now) {
      const mid = (low + high) / 2, goal = mid + (1 - s) * clamp(this.from.get(i) ?? 0, low - mid, high - mid), edge = 0.05 * (high - low), p = clamp(clamp(x + 1.5 * (x - goal), low + edge, high - edge) + lifts, low + edge, high - edge), most = max(hi[i - 1], -lo[i - 1]);
      joints[link.index] = { tau: clamp((9.81 * mass * p) / now.length, -most, most), q: model.q[i - 1], w: 0, kp: 0, kd: 0.03 * most };
      this.goal[i - 1] = model.q[i - 1]; this.more[i - 1] = 0;                                 // from here it goes on
    }
    this.miss = now.reduce((t, f) => t + f.x - (f.low + f.high) / 2, 0) / now.length / (now[0].high - now[0].low);
  }

  /** With its weight over its soles it goes on at once; if it is not there yet it gets a little longer to bring it there. */
  there() { return !this.over || abs(this.miss) < 0.25; }

  /** rad the joint that is furthest from where it was sent is off. */
  late() { const { model, motors } = this.mech; let x = 0; for (let i = 0; i < model.n; i++) if (motors[i]) x = max(x, abs(this.b[i] - model.q[i])); return x; }
}

/** s from a place of a row to its end. */
const left = (row, k) => { let t = 0; for (let i = k + 1; i < row.length; i++) t += (row[i].T ?? 0.5) + (row[i].on ? 0 : 0.5 * REST); return t; };

export class Way {
  /** mech: the balance, for its model, motors and limits. marks: where it will be after each move, as it went when it thought it through (practice.js, plan). */
  constructor(mech, ways, marks = null) {
    this.mech = mech; this.ways = ways; this.marks = marks; this.seen = []; this.tries = 0; this.failed = new Map(); this.lead = new Lead(mech); this.n = mech.model.n;
  }

  now() { const { model, h0 } = this.mech, { rot } = model.links[0].body; return { up: [rot[6], rot[7], rot[8]], high: model.com[2] / h0 }; }

  /** The same with its joints, as a place of a row has them. */
  place() { return { ...this.now(), q: Object.fromEntries(this.mech.model.links.slice(1).map(({ link }, i) => [link.id, this.mech.model.q[i]])) }; }


  /** How unlike that place is to how it lies now. */
  off(p, now, at) {
    let sum = 0, n = 0;
    for (const id in p.q) if (at.has(id)) { sum += min(1.2, abs(p.q[id] - at.get(id))); n++; }
    return apart(p.up, now.up) + 0.8 * abs((p.high ?? now.high) - now.high) + 0.45 * (n ? sum / n : 0);
  }

  /** The places in its rows that are most like how it lies now, one of each row, the nearest first. wide: lying another way round as well. → [{ n, k, cost }] */
  nearest(most = 1, wide = false) {
    const { model } = this.mech, now = this.now(), at = new Map(model.links.slice(1).map(({ link }, i) => [link.id, model.q[i]])), out = [];
    this.ways.forEach((w, n) => {
      let best = null;
      w.row.slice(0, wide ? 1 : -1).forEach((p, k) => {
        if (!wide && apart(p.up, now.up) > 0.7) return;
        const cost = this.off(p, now, at) + 0.35 * (this.failed.get(`${n}.${k}`) ?? 0) + 0.05 * left(w.row, k) + 0.4 * (1 - (w.holds ?? 0.5));                          // and what holds best first
        if (!best || cost < best.cost) best = { cost, n, k };
      });
      if (best) out.push(best);
    });
    return out.sort((a, b) => a.cost - b.cost).slice(0, most);
  }

  /** Takes a row up: at the place that pick = { n, k } says, or at the one nearest to how it lies now. false: it knows none from here. */
  begin(pick = null) {
    // where it knows nothing for lying like this, it first puts its limbs as they were at the beginning of some way: that often turns it over, and it looks again
    const best = pick ?? this.nearest()[0] ?? this.nearest(1, true)[0], strange = best && !pick && apart(this.ways[best.n].row[best.k].up, this.now().up) > 0.7;
    if (!best) return false;
    this.sure = !!pick;
    this.key = `${best.n}.${best.k}`;
    this.row = this.ways[best.n].row; this.from = this.ways[best.n].from; this.n0 = best.n; this.k = best.k; this.tries++;
    this.lead.fresh();
    // At the beginning of a way it lay still. If it went wrong from here before, it puts its limbs as they were then, and from there it goes as at the bench
    if (this.k === 0 && (strange || this.failed.has(this.key))) this.go(this.row[0].q, 0, null); else this.next(this.off(this.row[this.k], this.now(), new Map(this.mech.model.links.slice(1).map(({ link }, i) => [link.id, this.mech.model.q[i]]))) > 0.12);
    return true;
  }

  next(first = false) { const p = this.row[++this.k]; this.go(p.to ?? p.q, p.T ?? 0, p.drive ?? null, first || !p.T, !!p.over); }

  /** All joints there, in T s as at the bench. more: they begin from other angles than there, and get as long as their drives need. */
  go(way, least, drive, more = true, over = false) {
    const { mech, lead } = this, { model, facts } = mech, to = Float64Array.from(lead.goal);
    let T = 0.2;
    model.links.slice(1).forEach(({ link }, i) => { const q = way[link.id]; if (q === undefined) return; to[i] = q; T = max(T, (1.5 * abs(q - lead.goal[i])) / (0.85 * (facts.joints?.[link.id]?.rate || 6))); });
    lead.toward(to, more ? max(least, least ? min(T, 1.6 * least) : 1.3 * T) : least, drive, over);
    this.t = 0; this.T = lead.T;
  }

  /**
   * One tick: orders for the joints. → 'on', 'up' (the row is at its end), 'lost', or 'look': the move is over and it lies otherwise than it thought it would.
   * Whoever leads it thinks again from here, or lets it go on with next()
   */
  tick(dt) {
    const { mech, lead } = this;
    if (mech.model.n !== this.n) { this.n = mech.model.n; return 'lost'; }                   // something has come off
    const is = this.t < this.T - 1e-6 ? 'on' : this.over();
    if (is !== 'on') return is;
    this.t += dt;
    mech.joints = lead.tick(dt);
    return 'on';
  }

  /** The time of a move is over: where is it? Everything here falls on the same tick as at the bench (practice.js, move). */
  over() {
    const { mech, lead } = this, p = this.row[this.k], now = this.now(), off = apart(now.up, p.up) + 0.8 * abs((p.high ?? now.high) - now.high), last = this.k === this.row.length - 1, late = this.t - this.T;
    // On four feet it stands without anybody's balance: that gets it only when the body is still, or it begins with a step to catch what is no fall
    const rest = last && mech.crawls ? 2 * REST : p.on ? 0 : p.over ? LONG : REST;
    if (late < rest - 1e-6 && (abs(late - 0.05 * Math.round(late / 0.05)) > 1e-6 || !calm(mech) || !lead.there())) return 'on';
    if (last) return off < 0.3 || (now.up[2] > 0.85 && now.high > 0.85 * (p.high ?? 0.7)) ? 'up' : late > 2 * REST ? 'lost' : 'on';
    if (off > 0.5) return p.on || late > REST + 0.15 ? 'lost' : 'on';
    const at = this.seen[this.k] = this.place(), mark = this.marks?.[this.k];                  // near enough: the next move begins when it did at the bench, a swing without a break
    if (this.marks && !p.on && !(mark && this.off(mark, at, new Map(Object.entries(at.q))) < 0.05)) return 'look';
    this.next();
    return 'on';
  }

  /** What holds a move up that does not get to its end: the joint that is furthest from where it should be. In words, or null. */
  stuck() {
    const { mech, lead } = this, { model, motors } = mech;
    let worst = null;
    model.links.slice(1).forEach(({ link }, i) => { const to = abs((lead.b[i] ?? model.q[i]) - model.q[i]); if (motors[i] && to > 0.25 && (!worst || to > worst.to)) worst = { to, i, link }; });
    if (!worst) return this.k === this.row.length - 1 && this.now().up[2] > 0.8 ? 'it came up and did not stay on what it stands on' : 'it rolled over to another side on the way';
    const deg = (x) => Math.round((x * 180) / Math.PI), { i, link } = worst, slides = link.def.type === 'slide';
    return `${link.id} stops at ${slides ? Math.round(1000 * model.q[i]) : deg(model.q[i])} instead of ${slides ? `${Math.round(1000 * lead.b[i])} mm` : `${deg(lead.b[i])} degrees`} with all its drive gives`;
  }

  /** After a move that went wrong: again from how it lies now, by another way if there is one. */
  again() { this.failed.set(this.key, (this.failed.get(this.key) ?? 0) + 1); return this.begin(); }
}

const LIES = { front: 'front', back: 'back', left: 'left side', right: 'right side' };
/** In words for its builder. Not finding a way says something about us, never that the build cannot. */
export function sayWays(kept) {
  if (!kept) return null;
  const all = Object.keys(LIES), up = all.filter((s) => kept.sides[s]), late = all.filter((s) => !kept.sides[s] && kept.untried?.includes(s)), not = all.filter((s) => !kept.sides[s] && !late.includes(s)), list = (x) => x.map((s) => LIES[s]).join(', ').replace(/, ([^,]*)$/, ' and $1');
  const tried = late.length ? ` From its ${list(late)} it will do as the one it was made of does it; there was no time to try whether that holds for this body too.` : '';
  if (!up.length && late.length) return `It has practised at the bench.${tried}${not.length ? ` From its ${list(not)} we found no way.` : ''}`;
  if (!up.length) return 'We found no way for it to get up from the floor. That may be us: we tried what we could think of, and a way may exist. Your own poses go into mech.rise; a hand or a foot that reaches the floor beside the body, and a joint strong enough to press there, help most.';
  return `It has practised at the bench and gets up when it lies on its ${list(up)}${kept.of ? `; of ${kept.of} falls at random it got up from ${kept.up}` : ''}.${tried}${not.length ? ` From its ${list(not)} we found no way.` : ''}`;
}
