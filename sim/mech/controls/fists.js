// How a blow goes, on any body. A pilot who says to(0.3, { handR: 'foe.chest' }, 'strike') means all of it, as somebody who says "jab" to a boxer does:
//
//   wind    the trunk turns until this arm reaches the mark at all (most arms go ahead and outwards, never inwards: their stops say so, span()), the fist
//           is held or drawn back to where its way begins, and a walk that was going on comes to its end
//   fly     the hand is thrown: with everything its motors give and the feet bear, without braking for the place it is meant for, at where the other one
//           will be when it gets there. If the mark is further than the arm the balance steps out with it (Mech.lunge)
//   back    as soon as it has met something, or is past, nobody pushes on: it goes home into the guard, or on to what it was asked for next
//
// One blow at a time: two that want the trunk on two sides wait for each other. Nothing here moves a body; it is all orders for the drives.
// Whoever does something of it by hand has it his way: a hand that was led somewhere starts from there, hips that were told a turn keep it as far as the arm can use it.

import { wrapPi, clamp, R2D, D2R } from '../command/turns.js';

const { abs, min, max, hypot, atan2, cos, sin } = Math;
const WIND = 0.4;                                    // s a blow waits at most until trunk and feet are where they should be
const AHEAD = 0.75;                                  // of the way the other one goes meanwhile: how fast he moves is only guessed at (sim/glass.js)
const GRID = 3;                                      // degrees between two tries of span()
const NEARLY = 0.62;                                                        // of the way an arm gets ahead: from there on it is only stretched
const BESIDE = 0.07;                                 // arms' lengths beside the middle that are still a hit

export class Fists {
  constructor(helm) { this.helm = helm; this.line = []; this.now = null; this.spans = new Map(); this.said = 0; }

  /** Nothing of the last program is left. */
  clear() { this.line = []; if (this.now) this.over(this.now, true); this.now = null; }
  /** A blow is under way: whoever wants to walk off waits for it. */
  get busy() { return !!this.now && this.now.phase !== 'back'; }
  has(name) { return this.now?.name === name || this.line.some((b) => b.name === name); }

  /** world(): { at, vel } of the mark. T: s it was given. free: the hand is where it rests and may be drawn back. done(): it is over, whatever came of it. */
  order({ name, c, world, T, free, done }) {
    this.line.push({ name, c, world, T, free, done, t0: this.helm.clock, phase: 'wait' });
    while (this.line.length > 2) this.line.shift().done();
    this.next();
  }

  next() {
    if (this.busy) return;
    const b = this.line.shift();
    if (!b) return;
    this.now = b; b.phase = 'wind'; b.t1 = this.helm.clock; b.top = 0;
  }

  // ---- where the trunk has to look ------------------------------------------------------------------

  /**
   * Degrees the trunk may look beside a mark, plus: to its left, so that this arm gets there: { lo, hi, miss }, or null when it never comes near. far: m from the middle of the body, z: in the
   * trunk's own frame. Made of nothing but the arm's own joints and their stops: one that folds inwards has a wide span with 0 in it, one that only goes ahead and outwards a narrow one beside it.
   */
  span(name, far, z) {
    const m = this.helm.motor, arm = m.arms.get(name), long = arm?.long ?? 1, cell = 0.06 * long, D = Math.round(far / cell), Z = Math.round(z / cell), key = `${name} ${D} ${Z}`;
    if (this.model !== m.mech.model) { this.model = m.mech.model; this.spans.clear(); }
    if (this.spans.has(key)) return this.spans.get(key);
    let best = null;
    if (arm) {
      const o = this.helm.names.parts.hips.at, home = arm.joints.map((j) => j.home), miss = [], root = arm.joints[0]?.at ?? [0, 0, 0];
      for (let a = -90; a <= 90; a += GRID) {
        let p = [o[0] + D * cell * cos(a * D2R), o[1] - D * cell * sin(a * D2R), Z * cell];
        const d = p.map((x, i) => x - root[i]), l = hypot(...d);
        if (l > 0.96 * long) p = root.map((x, i) => x + (d[i] * 0.96 * long) / l);                      // too far is a matter of steps, not of turning
        const at = arm.pose(arm.reachFor(p, home)).at;
        miss.push(hypot(at[0] - p[0], at[1] - p[1], at[2] - p[2]));
      }
      const least = min(...miss), good = miss.map((x) => x < max(BESIDE * long, least + 0.03 * long));
      // the longest run of headings that do, and of two the one nearer to straight ahead
      if (least < 0.4 * long) for (let i = 0; i < good.length; i++) { if (!good[i]) continue; let k = i; while (good[k + 1]) k++; const r = { lo: -90 + i * GRID, hi: -90 + k * GRID, miss: least }, off = max(0, r.lo, -r.hi); if (!best || off < best.off - 1) best = { ...r, off }; i = k; }
    }
    this.spans.set(key, best);
    return best;
  }

  /** Degrees the trunk turns over the feet as they stand. */
  get can() {
    const { mech } = this.helm.motor;
    if (!mech.canTurn || !mech.home) return 60;
    const of = (a) => abs(wrapPi(mech.canTurn(mech.home.yaw + a) - mech.home.yaw)) * R2D, c = min(of(1.2), of(-1.2), 60);
    return (this.most = max(this.most ?? 0, c));
  }

  /** m from the middle of a body to where a fist meets it: the other one's is not known, one's own is, and they come in the same sizes. */
  skin(arm) { return min(0.7 * (this.helm.body.front || 0.4 * arm.long), 0.3 * arm.long) + 0.04 * arm.long; }

  /** How far this arm gets straight ahead of the trunk by its joints, and how far beside its middle that is: { x, y } in the drawing, from the middle of the body. The links added up say more than that. */
  ahead(name) {
    const { body, names } = this.helm, l = body.limbs[name], arm = this.helm.motor.arms.get(name), key = `ahead ${name}`, o = names.parts.hips.at;
    this.span(name, 0.5 * arm.long, l.root[2]);
    if (this.spans.has(key)) return this.spans.get(key);
    const root = arm.joints[0]?.at ?? l.root, home = arm.joints.map((j) => j.home), z = names.parts.chest.at[2]; let y = root[1], at = root;
    for (let k = 0; k < 3; k++) { at = arm.pose(arm.reachFor([root[0] + 1.1 * arm.long, y, max(root[2] - 0.3 * arm.long, min(root[2] + 0.3 * arm.long, z))], home)).at; y = at[1]; }
    const out = { x: at[0] - o[0], y: at[1] - o[1] };
    this.spans.set(key, out);
    return out;
  }

  /** Where this arm strikes best: { at: m from the middle of the body to the middle of the mark, look: degrees the trunk looks beside it then }. As far off as it can be without a turn that would have to be a dance. */
  best(name) {
    const { body } = this.helm, l = body.limbs[name], arm = this.helm.motor.arms.get(name), key = `best ${name}`;
    if (!l?.reach || !arm) return { at: 0, look: 0 };
    this.span(name, 0.5 * arm.long, l.root[2]);
    if (this.spans.has(key)) return this.spans.get(key);
    const can = this.can, skin = this.skin(arm), a = this.ahead(name); let best = null;
    for (let k = NEARLY; k > 0.5; k -= 0.08) {
      const far = hypot(k * a.x, a.y), s = this.span(name, far, l.root[2]);
      if (!s) continue;
      const cost = max(0, s.off - can) + 60 * (NEARLY - k) + 200 * max(0, s.miss / arm.long - BESIDE);
      if (!best || cost < best.cost) best = { cost, at: far + skin, look: clamp(0, s.lo, s.hi) };
    }
    best ??= { at: hypot(a.x, a.y) + skin, look: 0 };
    if (this.helm.mode === 'stand' || this.helm.mode === 'walk' || !this.helm.motor.mech.canTurn) this.spans.set(key, best);
    return best;
  }

  /** Degrees in the own frame the trunk should look for this blow, as near as it can be to where it was told to look; null: this arm never gets there. */
  look(name, p, told, as = false) {
    const m = this.helm.motor, arm = m.arms.get(name), { body } = m.mech.model.links[arm.root], z = body.toLocal(m.toWorld(p))[2], bear = atan2(p[1], p[0]) * R2D, far = min(hypot(p[0], p[1]), this.best(name).at) - this.skin(arm);
    const s = this.span(name, max(far, 0.5 * arm.long), z);
    if (!s) return null;
    const lo = bear + s.lo, hi = bear + s.hi, in0 = min(6, 0.5 * (hi - lo));
    // further than trunk and a small turn of the feet get is a dance and no blow: then it comes in from the side
    const rest = m.bladeRest * R2D, most = this.can + 12, own = !as && (!m.carried || m.hips.turn.isAuto);
    // Nobody has told the hips where to look: then this shoulder goes behind the blow, straight in line with the mark, as far as the feet let it. One, two: the trunk turns through between them
    const o = this.helm.names.parts.hips.at, side = arm.joints[0] ? arm.joints[0].at[1] - o[1] : 0, line = own ? bear - Math.asin(clamp(side / max(far, 0.5 * arm.long), -0.7, 0.7)) * R2D : told;
    return clamp(clamp(line, lo + in0, hi - in0), rest - (own ? (line < rest ? 0.4 : 0.85) * this.can : most), rest + (own ? (line > rest ? 0.85 : 0.4) * this.can : most));
  }

  /**
   * From where the arm throws best at a place p (in the drawing, as the trunk stands when it strikes): { from, hit: angles, square: m/s, kg: what is behind it, J, seconds, wind: s }. All ways its
   * joints allow are thrown in thought, with its own motors, its own weight and what the feet bear, and the one that arrives with most within about T seconds is taken: short and straight for a jab,
   * from above or from the side if there is time, or if this arm can nothing else. from: where the pilot has put the hand himself, then only the throw is looked for.
   */
  plan(name, p, T, from = null) {
    const m = this.helm.motor, arm = m.arms.get(name), { long, joints } = arm, cell = 0.1 * long, key = `plan ${name} ${p.map((x) => Math.round(x / cell)).join()} ${Math.round(T / 0.1)}`;
    if (!from && this.spans.has(key)) return this.spans.get(key);
    const R = this.skin(arm), hit = arm.reachFor(this.beyond(joints[0].at, p, long), joints.map((j) => j.home)), rest = arm.reachFor(m.chamber(name, true), hit);
    // the other one, as far as one can say: a column with a round top, up to a little over the place that is meant
    const own = this.helm.names.parts.hips.at, thick = m.depth() + 0.12 * long, top = max(joints[0].at[2], this.helm.names.parts.head.at[2]) + 0.25 * long;
    let own1 = false;                                                             // the fist has met its own head or trunk on the way
    const there = (at) => { if (hypot(at[0] - own[0], at[1] - own[1]) < thick && at[2] < top) own1 = true; const d = [at[0] - p[0], at[1] - p[1], max(0, at[2] - p[2])], l = hypot(...d); return l < R ? d.map((x) => x / (l || 1)) : null; };
    const inside = (q) => { const { at } = arm.pose(q); return at[2] < own[2] + 0.2 * long || (hypot(at[0] - own[0], at[1] - own[1]) < thick && at[2] < top); };
    const winds = (q) => Math.max(...q.map((x, n) => 2.7 * Math.sqrt(abs(x - rest[n]) / arm.pull(n, 0.6))));
    let best = null;
    const look = (q) => {
      own1 = false; const x = arm.thrown(q, hit, there); if (!x || own1) return;
      const kg = arm.behind(x.q, there(x.at).map((y) => -y)), J = 0.5 * kg * max(0, x.square) ** 2, wind = from ? 0 : winds(q), worth = Math.sqrt(J) * (1 - min(0.9, 2 * max(0, wind + x.seconds - T - 0.1)));
      if (!best || worth > best.worth) best = { worth, from: q, hit, square: x.square, speed: x.speed, seconds: x.seconds, wind, kg, J };
    };
    if (from) look(from); else {
      // Straight ahead and from above first. Out to the side goes only an arm that can nothing else: the other one's arms are there, and feet that a swing round the body turns away
      for (const wide of [false, true]) {
        const offs = joints.map((j, n) => (n === joints.length - 1 ? [0, j.lo - hit[n], j.hi - hit[n]] : n === 0 ? [0, -0.8, 0.8, -1.4, 1.4, -2, 2] : n === 1 ? (wide ? [0, -1, 1, -1.8, 1.8] : [0, -0.35, 0.35]) : [0, -0.6, 0.6]).map((o) => clamp(hit[n] + o, j.lo, j.hi)).filter((x, i, all) => all.findIndex((y) => abs(x - y) < 0.2) === i));
        const all = offs.reduce((l, o) => l.flatMap((q) => o.map((x) => [...q, x])), [[]]);
        for (const q of all) if (Math.max(...q.map((x, n) => abs(x - hit[n]))) > 0.3 && !inside(q)) look(q);
        if (best && best.square > 2 * Math.sqrt(long)) break;
      }
      this.spans.set(key, best);
    }
    return best;
  }

  // ---- the blow, 240 times a second -------------------------------------------------------------------

  tick(dt) {
    const b = this.now;
    if (!b) { this.next(); return; }
    const { helm } = this, m = helm.motor, arm = m.arms.get(b.name), hand = m.mech.hands.find((h) => h.name === b.name), l = helm.body.limbs[b.name];
    if (!arm || !hand || !l || l.lost || m.limp || ['fall', 'down', 'rise', 'off'].includes(m.mech.mode)) { this.end(b); return; }
    const w = b.world(), body = m.mech.model.links[hand.piece].body, here = body.toWorld(hand.at), v = body.velocityAt(here), own = m.mech.model.vel ?? [0, 0, 0];
    const gap = hypot(w.at[0] - here[0], w.at[1] - here[1], w.at[2] - here[2]), pace = max(hypot(...v), 0.55 * (l.speed || 3)), ahead = AHEAD * min(0.35, gap / pace + (b.phase === 'wind' ? 0.1 : 0));
    const at = w.at.map((x, a) => x + ahead * ((w.vel?.[a] ?? 0) - (a < 2 ? own[a] : 0))), soft = b.at0 ? min(1, dt / 0.05) : 1;       // seen through a glass, it trembles
    b.at0 = b.at0 ? b.at0.map((x, a) => x + (at[a] - x) * soft) : at; b.at = [...b.at0];
    // it is the skin that is struck, not the middle
    const base = m.stood, wx = b.at[0] - base[0], wy = b.at[1] - base[1], wl = hypot(wx, wy) || 1, in1 = min(0.4 * this.skin(arm), 0.5 * wl);
    b.at[0] -= (wx / wl) * in1; b.at[1] -= (wy / wl) * in1;
    const p = m.toMe(b.at), root = this.rootOf(arm), clock = helm.clock;
    if (b.phase === 'wind') {
      // Whoever hangs back over his heels does not take an arm behind his head as well: it comes home first, before him, and helps to catch him
      const back = m.leans ? this.back() : 0;
      if (back > 0.2 && b.plan) { b.how = 'bent'; this.end(b); return; }
      // and what the last blow gave him back, or the other one's, he catches first: with an arm on its way behind the head he would not
      b.reels = m.leans && !b.plan && clock - b.t1 < 0.6 && (back > 0.1 || this.recoil() > 0.2);
      if (b.reels) return;
      if (b.look === undefined || (b.asked = (b.asked ?? 0) + 1) % 12 === 0) {
        // It has had its time and the trunk does not come round (feet in the middle of a step, somebody leaning on it): then the blow is thrown from how it stands
        b.as ||= clock - b.t1 > 0.7 * WIND && b.look !== undefined && b.look !== null && abs(b.look - m.looks()) > 18;
        b.look = b.as ? this.look(b.name, p, m.looks(), true) : this.look(b.name, p, m.told());
        if (b.look !== null) this.turn(b.look); else if (!this.said++) helm.no(`${b.name}: this arm does not get to a place straight ahead of the body, however it turns. It strikes at what lies on its own side.`, `never ${b.name}`);
        b.need ??= m.needs(b.name, p) || 0.2;
        // the mark as it will lie before the trunk when it has turned
        const t = (b.look === null ? m.looks() : b.look) * D2R, far = max(1e-3, min(hypot(p[0], p[1]), this.best(b.name).at)), a = atan2(p[1], p[0]) - t, o = helm.names.parts.hips.at, z = m.mech.model.links[arm.root].body.toLocal(m.toWorld(p))[2];
        // whoever has begun to draw back stays with it: the mark trembles, and a new thought every moment is none
        const to = [o[0] + far * cos(a), o[1] + far * sin(a), z], moved = !b.plan || hypot(...to.map((x, i) => x - b.to[i])) > 0.3 * arm.long;
        if (moved) { b.plan = this.plan(b.name, to, b.T, b.free ? null : [...arm.q]); b.to = to; }
        if (b.free && b.plan && moved) {
          if (m.leans) m.weight(0.7);                                              // an arm that goes up and back behind the head is held against by the trunk before it
          b.c.back = false; b.c.to(b.c.target, 0.12, 'smooth'); arm.swing = { from: b.plan.from, hit: null }; b.need = b.plan.seconds; }
      }
      // off it goes when the trunk will be there with the hand: what it turns meanwhile counts
      const yaw = m.looks(), rate = (m.mech.model.links[arm.root].body.ang?.[2] ?? 0) * R2D, off = b.look === null ? 0 : abs(wrapPi((b.look - yaw - 0.6 * b.need * rate) * D2R)) * R2D, waited = clock - b.t1;
      const far = hypot(...p.map((x, a) => x - root[a])) > 0.95 * l.reach, walks = far && !this.step() && m.stops?.() && m.mech.mode !== 'stand';
      const comes = this.missing(b) > 0.08 * this.best(b.name).at;             // still stepping in: the arm waits, drawn
      // Its feet are saving it from falling: a throw now would take away what they win. It waits for them, drawn, as long as that takes and no longer than half a second
      if (m.mech.saves && clock - (b.saved ??= clock) < 0.5) return;
      // He has gone, and a step does not bring this arm to him: the fist comes home. Whoever strikes at the air stands open, and who watches sees two that flail
      const { at } = this.best(b.name), gone = helm.body.ground.driven && b.look !== null && hypot(p[0], p[1]) > 1.55 * at;
      if (gone && waited > WIND + 0.2) { b.how = 'far'; this.end(b); return; }
      if (gone && waited > 0.1) return;
      if ((off < 18 && !walks && !comes && (!b.free || waited > max(0.25, (b.plan?.wind ?? 0) + 0.08) || (waited > 0.06 && this.wound(b))) && clock > b.t0 + min(b.T, WIND) - b.need) || waited > WIND + (comes ? 0.4 : 0)) { b.phase = 'fly'; b.t2 = clock; b.c.back = false; b.c.to(() => this.through(b), b.plan ? 0.001 : 0.1, 'strike');         // where it is thrown at is there at once: led there slowly, the arm would throw itself at where it is now
         b.dir = null; if (b.plan) arm.swing = { from: [...arm.q], hit: b.plan.hit }; else arm.flies = true; if (m.leans) m.weight(1.3); }
      return;
    }
    if (b.phase === 'fly') {
      const t = clock - b.t2, d = b.at.map((x, a) => x - here[a]);
      b.least = min(b.least ?? 9, gap);
      if (b.plan && !arm.swing) { b.how = 'cut'; this.end(b); return; }                 // the arm was made anew (something came off it) or given something else: this throw is over
      if (b.plan) {
        // the way the hand should be going now, and how fast it goes that way: it stays behind when it has met something
        const { swing: s } = arm, k = arm.pose(arm.q).moves.reduce((o, m1, n) => o.map((x, a) => x + m1[a] * arm.w[n]), [0, 0, 0]), pace1 = hypot(...k) || 1e-6, dir = m.mech.model.links[arm.root].body.dirToWorld(k), along = (dir[0] * (v[0] - own[0]) + dir[1] * (v[1] - own[1]) + dir[2] * (v[2] - own[2])) / pace1;
        if (t > 0.03) b.top = max(b.top, along);
        const e = s.hit.map((x, n) => x - s.from[n]), l2 = e.reduce((o, x) => o + x * x, 0) || 1, gone = arm.q.reduce((o, x, n) => o + (x - s.from[n]) * e[n], 0) / l2;
        b.how = b.top > 1.5 && along < 0.5 * b.top && gone > 0.4 ? 'met' : gone > 1 + 0.3 / Math.sqrt(l2) ? 'past' : t > 2 * b.need + 0.12 ? 'out' : null;
      } else {
        const way = b.dir ??= d.map((x) => x / (gap || 1)), left = d[0] * way[0] + d[1] * way[1] + d[2] * way[2], fast = hypot(...v);
        b.top = max(b.top, fast);
        b.how = left < -0.12 * l.reach ? 'past' : b.top > 1 && fast < 0.6 * b.top ? 'met' : t > 1.5 * b.need + 0.12 ? 'out' : null;
      }
      if (b.how) this.end(b);
      return;
    }
    if (b.phase === 'back' && (clock > b.t3 + 0.3 || this.line.length)) { this.now = null; this.next(); }
  }

  /** m that are missing to where this arm strikes, below nought: too near. 0: so far off that no step helps. */
  missing(b) { const p = this.helm.motor.toMe(b.at), { at } = this.best(b.name), miss = hypot(p[0], p[1]) - 0.97 * at; return miss > 0.6 * at || !this.helm.body.ground.driven ? 0 : miss; }
  /** The step that goes with a blow, m/s in the own frame: as much as is missing to where this arm strikes, and back when the other one is so near that legs meet legs and no arm has its way. null: it stands well. */
  step() {
    const b = this.now, m = this.helm.motor, g = this.helm.body.ground;
    if (!b?.at || b.phase === 'back' || b.reels) return null;
    const p = m.toMe(b.at), d = hypot(p[0], p[1]) || 1, { at } = this.best(b.name), miss = this.missing(b), top = 0.8 * (g.steady ?? g.top);
    if (miss < 0.02 && miss > -0.12 * at || !miss) return null;
    const v = clamp(7 * miss, -0.45 * top, top);                                  // back only slowly: an arm that is drawn hangs behind
    return g.on === 'legs' || g.side ? [(p[0] / d) * v, (p[1] / d) * v, 0] : [p[0] > 0 ? v : -v, 0, 0];
  }

  /** rad the trunk hangs back from upright, seen the way it looks. */
  back() { const m = this.helm.motor, up = m.mech.model.links[0].body.dirToWorld([0, 0, 1]), yaw = m.looks() * D2R + m.base.yaw; return -(up[0] * cos(yaw) + up[1] * sin(yaw)); }
  /** m/s the weight goes backwards, seen the way it looks. */
  recoil() { const m = this.helm.motor, v = m.mech.model.vel ?? [0, 0, 0], yaw = m.looks() * D2R + m.base.yaw; return -(v[0] * cos(yaw) + v[1] * sin(yaw)); }
  /** The fist is where its way begins. */
  wound(b) { const arm = this.helm.motor.arms.get(b.name); return !b.plan || b.plan.from.every((x, n) => abs(x - arm.q[n]) < 0.15); }

  /** The trunk looks there, deg in the own frame: over the feet as far as it goes, and the feet turn by what is missing. */
  turn(deg) { const m = this.helm.motor, rest = m.bladeRest * R2D, can = 0.85 * this.can; m.swing(deg - m.told()); m.toes = m.fighting ? (deg - clamp(deg - rest, -can, can)) * D2R : null; }

  /** The place the hand is sent to: through the mark and on, as far as the arm goes, so that nothing brakes before it is there. */
  through(b) {
    const m = this.helm.motor, arm = m.arms.get(b.name), p = m.toMe(b.at ?? b.world().at), root = this.rootOf(arm), d = p.map((x, a) => x - root[a]), l = hypot(...d) || 1e-6, to = b.plan ? 0 : max(l, min(l + 0.3 * arm.long, 0.98 * arm.long));
    return b.plan ? this.beyond(root, p, arm.long) : root.map((x, a) => x + (d[a] * to) / l);
  }
  /** Where an arm of this length is stretched to when its fist goes through p: a blow meets its mark on the way there, with the arm not yet straight, and is not over before. */
  beyond(root, p, long) { const d = p.map((x, a) => x - root[a]), l = hypot(...d) || 1e-6, to = max(l, min(l + 0.18 * long, 0.95 * long)); return root.map((x, a) => x + (d[a] * to) / l); }
  /** The first joint of the arm, in the own frame. */
  rootOf(arm) { const m = this.helm.motor; return m.toMe(m.mech.model.links[arm.root].body.toWorld(arm.joints[0].at)); }

  end(b) {
    const { helm } = this;
    if (b.phase === 'back') { this.now = null; return; }
    b.phase = 'back'; b.t3 = helm.clock; this.heard?.(b);
    this.over(b);
    this.next();
  }
  /** The hand is given back: home into the guard, quietly, or on to what it was told meanwhile. */
  over(b, silent = false) {
    const m = this.helm.motor, arm = m.arms.get(b.name);
    if (arm) { arm.flies = false; arm.swing = null; arm.round = null; }
    b.c.back = true;
    b.c.to(b.c.auto, 0.3, 'out');
    if (m.leans) m.weight(null);
    if (!this.line.length) { m.swing(null); m.toes = null; }
    if (!silent) b.done();
  }
}
