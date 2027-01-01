// The judge that knows only mechanics: what can this machine do, whoever drives it?
//
//   viable(robot) → { name, kg, stand, move, turn, up, last, limbs: { <id>: { name, reach, strike } }, says: [ … ], tally, notes, ms }
//
// Each answer: { verdict: 'can' | 'borderline' | 'cannot', say, needed, there, unit, at: link id or null, sure: 0..1, why }.
// needed and there are the two numbers that decide it. `sure` says how much this judge trusts itself: a pose it has found is a proof,
// a pose it has not found is not: such a "cannot" has `open: true`, and must not be told as a fault of the build.
//
// Worked out from the compiled design alone. It has never seen our balance, our walkers or any other controller, and must not: when it
// says "can" and the machine does not, the mistake is ours; when it says "cannot" and the machine does, either it is wrong or something
// helps in secret (r3/mechs/viable.md).

import { Body, G, add, sub, mul, dot, cross, len, unit, clamp } from './viable/body.js';
import { Pose, about, balance, close, copy, matMul, drawn, inside, land, near, outline, random, seek, settle, turn, back as turnBack } from './viable/statics.js';
import { limbsOf, nameLimbs } from './viable/limbs.js';
import { meets, meetsDrawn } from './viable/meet.js';

const { abs, max, min, sqrt, hypot, PI, cos, sin, round } = Math;
const DEG = PI / 180;

/** Mechanics on paper are good to about this much: gears rub more or less, a floor is not level, a pack sags. */
export const BAND = 0.15;
const LANDS = 0.75;                                                    // J for each kilogram: what the referee counts as a blow (sim/judge.js LANDED)
const LEANS = 1 * DEG;                                                 // a floor, a build and a drive are true to about a degree together
const FIGHT = 120;                                                     // s

const num = (x, d = 2) => { const v = abs(x); return v >= 1000 ? Math.round(x).toLocaleString('en') : v >= 100 ? String(round(x)) : v >= 10 ? String(round(x)) : String(Number(x.toPrecision(d))); };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const mm = (x) => { const v = abs(x) * 1000; return `${v >= 1000 ? `${num(v / 1000)} m` : `${num(v)} mm`}`; };

/** From how much of what is there is needed: under 1 it is enough. */
const verdictOf = (share) => (share <= 1 / (1 + BAND) ? 'can' : share <= 1 + BAND ? 'borderline' : 'cannot');
const worse = (a, b) => ({ can: 0, borderline: 1, cannot: 2 }[a] >= { can: 0, borderline: 1, cannot: 2 }[b] ? a : b);

export function viable(robot, options = {}) {
  const from = performance.now(), judge = new Judge(robot, options);
  const out = judge.all();
  out.ms = Math.round(performance.now() - from);
  return out;
}

export class Judge {
  constructor(robot, { seed = 1, effort = 1, quick = false } = {}) {
    this.brief = quick;                                              // without the ways up, which take most of the time: up is null then
    this.body = new Body(robot);
    this.rng = random(seed);
    this.effort = effort;
    Object.assign(this, limbsOf(this.body));
    const { body } = this, rest = this.rest = settle(body, drawn(body));
    this.tilt = rest.rolled;
    // What carries it: what is down as it was drawn, if its weight lies over that, else what it comes to rest on
    const low = min(...body.links.map((_, k) => (body.mine[k] ? new Pose(body, drawn(body)).lowest(k)?.x[2] ?? Infinity : Infinity)));
    const flat = { ...drawn(body), z: -low }, P = new Pose(body, flat), tol = 4 * near(body);
    const asDrawn = body.links.map((_, k) => k).filter((k) => body.mine[k] && (P.lowest(k)?.x[2] ?? 1) < tol);
    this.fell = this.tilt > 20 * DEG;
    this.base = this.fell ? flat : rest.c;
    this.on = this.fell ? asDrawn : rest.on.filter((k) => new Pose(body, rest.c).touching(k, near(body)).length);
    if (!this.on.length) this.on = asDrawn;
    this.feet = this.feetOf(this.on, this.base);
    this.legs = this.limbs.filter((l) => l.joints.length && l.links.some((k) => this.on.includes(k)));
    nameLimbs(body, this.limbs, new Set(this.legs));
    this.hip = max(0.05 * body.size, ...this.legs.map((l) => body.at[l.root][2] - low));
    this.rolling = this.on.filter((k) => this.rollers.includes(k));
    this.least = body.size / 30;                                                         // m/s: its own length in a quarter of a fight. Slower than that is no way of moving
  }

  /** The links that stand on the floor in a pose; `flat`: with a whole sole that wants to stay down. */
  feetOf(on, c) {
    const { body } = this, P = new Pose(body, c);
    return on.map((k) => {
      const pts = body.rings[k] ? [] : P.touching(k, 2 * near(body), 12);
      if (pts.length < 3) return { k, flat: null };
      const far = (from) => pts.reduce((a, b) => (from(b) > from(a) ? b : a)), a = far((p) => p.x[0] + 0.3 * p.x[1]), b = far((p) => len(sub(p.x, a.x))), line = unit(sub(b.x, a.x));
      const c3 = far((p) => len(cross(sub(p.x, a.x), line))), wide = len(cross(sub(c3.x, a.x), line));
      return { k, flat: wide > 0.012 * body.size ? [a, b, c3].map((p) => p.ref.p) : null };
    });
  }

  /** Can this foot stay flat while the trunk leans any way it likes? Then a flat sole is the pose to look for. */
  loose(feet) { return feet.map((f) => ({ k: f.k, flat: null })); }

  // ---------------------------------------------------------------- words

  joint(T) { return T?.act ? this.body.names[T.act.joints[0].k] : 'a joint'; }
  idOf(T) { return T?.act ? this.body.links[T.act.joints[0].k].id : null; }
  unitOf(T) { return T?.act && this.body.type[T.act.joints[0].k] === 'slide' ? 'N' : 'N m'; }

  /** "The left knee needs 61 N m to …, its drive gives 43." */
  sayTorque(T, s, to) {
    const need = s * T.most, has = T.most, ram = T.act.sources.find((x) => x.kind === 'oil' || x.kind === 'gas' || x.kind === 'screw')?.what;
    return `The ${this.joint(T)} needs ${num(need)} ${this.unitOf(T)} ${to}, its ${ram ?? T.act.sources.find((x) => x.kind !== 'latch')?.what ?? 'latch'} gives ${num(has)}.`;
  }

  /** The drive that decides: the one whose limit counts most in the balance, not only the one that is full. */
  decider(r) { return r.T.find((t) => t.says > 0.05 && t.share > 0.9 * r.s) ?? [...r.T].sort((a, b) => b.share - a.share)[0] ?? null; }

  answer(verdict, say, needed, there, unitName, more = {}) { return { verdict, say, needed, there, unit: unitName, at: null, sure: 0.8, why: null, ...more }; }

  // ---------------------------------------------------------------- standing

  /** How good a stance is: the share of the hardest drive, the weight left in the air, how far inside its feet the weight is. */
  stance(P, on, { how = 'move', want = LEANS, limit = Infinity } = {}) {
    const { body } = this, feet = on.flatMap((k) => P.touching(k, near(body), 12).map((c) => c.x)), shape = outline(feet), { deep, away } = inside(shape, P.com);
    const h = max(P.com[2] - min(...feet.map((x) => x[2]), P.com[2]), 1e-3), need = h * Math.tan(want), leans = 2 * max(0, 1 - deep / need), at = { deep, away, h, need, shape };
    // With its weight beside its feet it falls whatever its drives do: for looking on, only how far beside counts
    if (Number.isFinite(limit) && (leans >= limit || deep < 0)) return deep < 0 && 50 + leans < limit ? { ...at, value: 50 + leans, s: Infinity, short: 1, T: [], contacts: [], free: [], load: new Map(), rough: true } : null;
    const r = balance(body, P, { on, how });
    return { ...r, ...at, value: r.s + 100 * r.short + leans + (deep < 0 ? 50 : 0) };
  }

  /** The best stance on these feet, from the ones at hand. */
  best(feet, starts, { high = null, tries = 150, how = 'move', stop = 0.35, wants = [] } = {}) {
    const { body } = this, on = feet.map((f) => f.k), worth = (P, limit) => this.stance(P, on, { how, limit });
    const over = this.weightOver(feet), first = [...starts, ...starts.map((c) => land(body, c, feet, { high, tries: 40, wants: [over] })).filter(Boolean)];
    const go = (f) => seek(body, first, f, worth, { tries: tries * this.effort, high, rng: this.rng, stop, wants });
    let a = go(feet);
    if ((!a || a.value > stop) && feet.some((f) => f.flat) && body.bend.length) { const b = go(this.loose(feet)); if (b && (!a || b.value < a.value)) a = b; }
    return a?.rough ? { ...a, ...this.stance(a.P, on, { how }) } : a;
  }

  /** Wants the weight over the middle of the feet, or `shift` (m) beside it. */
  weightOver(feet, shift = [0, 0]) {
    const { body } = this;
    return (P, rows, at, m) => {
      const mid0 = add(body.middle, [0, 0, P.c.z]), refs = feet.flatMap((f) => (f.flat ? f.flat.map((p) => ({ k: f.k, x: P.world(f.k, p) })) : [P.lowest(f.k)].filter(Boolean).map((l) => ({ k: f.k, x: l.x }))));
      let worst = 0;
      for (const dir of [0, 1]) {
        const J = new Float64Array(m), one = (k, x, w) => {
          const r = sub(x, mid0);
          if (dir === 0) J[2] += w * r[2]; else J[1] -= w * r[2];
          P.moves(k, x, (j, d) => { J[at.get(j)] += w * d[dir]; });
        };
        body.mass.forEach((mk, k) => { if (mk > 0) one(k, P.coms[k], mk / body.M); });
        for (const q of refs) one(q.k, q.x, -1 / refs.length);
        const miss = P.com[dir] - refs.reduce((s, q) => s + q.x[dir], 0) / refs.length - shift[dir];
        rows.push({ J, miss: clamp(miss, -0.15 * body.size, 0.15 * body.size) });
        worst = max(worst, abs(miss) > 3e-3 * body.size ? abs(miss) : 0);
      }
      return worst;
    };
  }

  stand() {
    const { body } = this, starts = [this.base];
    // Straighter and deeper in the knees: what a leg has to hold depends on that more than on anything else
    for (const f of [0, 0.5, 1]) { const c = copy(this.base); for (const l of this.legs) for (const k of l.joints) { const to = Number.isFinite(body.lo[k]) ? clamp(0, body.lo[k], body.hi[k]) : 0; c.q[k] = c.q[k] + f * (this.straight(l, k) - c.q[k]) * 0.6 + 0 * to; } if (f) starts.push(c); }
    const b = this.stood = this.best(this.feet, starts, { tries: 220 }), on = this.on;
    const lack = this.missing(this.legs.flatMap((l) => l.joints));
    if (!b) return this.answer('cannot', 'No stance was found in which what carries it reaches the floor.', null, null, '', { sure: 0.5, why: 'pose', open: true });
    const hold = this.stance(b.P, on, { how: 'hold' }), T = this.decider(b), first = this.stance(new Pose(body, this.base), on);
    this.standing = b;
    if (b.short > 1e-4 || b.deep < 0) {
      if (b.free.length) return this.answer('cannot', `Nothing holds the ${body.names[b.free[0]]}: ${lack.get(b.free[0]) ?? 'it has no drive, latch or spring'}, and it folds under the weight.`, 1, 0, 'drive', { at: body.links[b.free[0]].id, sure: 0.9, why: 'joint' });
      if (this.rolling.length && this.balancer(b)) return this.balancer(b);
      const way = this.wayOf(b.away), out = max(0, -b.deep);
      if (out > 1e-4) return this.answer('cannot', `Its weight lies ${mm(out)} ${way} what it stands on, in every stance that was tried.`, 0, -round(1000 * out), 'mm inside its feet', { sure: 0.8, why: 'balance' });
      return this.answer('cannot', T ? this.sayTorque(T, b.s, 'to hold it up') : 'What it stands on cannot carry it without slipping.', T ? b.s * T.most : null, T?.most ?? null, 'N m', { at: this.idOf(T), sure: 0.7, why: 'torque' });
    }
    const v = verdictOf(b.s), stays = b.deep / b.need;
    if (v !== 'can') {
      const only = hold.s <= 1 && b.s > 1;
      const say = v === 'borderline' && only ? `${this.sayTorque(T, b.s, 'to hold it up').slice(0, -1)}: it stays up because its gears rub, and cannot lift itself again once it sinks.` : this.sayTorque(T, b.s, 'to hold it up');
      return this.answer(v === 'cannot' && hold.s <= 1 ? 'borderline' : v, say, b.s * T.most, T.most, this.unitOf(T), { at: this.idOf(T), sure: v === 'cannot' ? 0.85 : 0.6, why: 'torque' });
    }
    if (stays < 1) return this.answer('borderline', `Its weight is only ${mm(b.deep)} inside its feet and ${mm(b.h)} up: one degree of lean moves it ${mm(b.need)}.`, round(1000 * b.need), round(1000 * b.deep), 'mm inside its feet', { sure: 0.6, why: 'balance' });
    const hard = T && T.share > 0.03 ? `The ${this.joint(T)} works hardest, ${num(b.s * T.most)} of ${num(T.most)} ${this.unitOf(T)}, and its` : 'Its';
    const weak = first.short < 1e-4 && first.s > 1 ? this.decider(first) : null;
    const as = this.fell ? ' Not as it is drawn, though: in that pose it falls over.' : weak ? ` Not as it is drawn, though: there the ${this.joint(weak)} needs ${num(first.s * weak.most)} ${this.unitOf(weak)} and has ${num(weak.most)}.` : '';
    return this.answer('can', `${hard} weight is ${mm(b.deep)} inside what it stands on.${as}`, T ? b.s * T.most : round(1000 * b.need), T ? T.most : round(1000 * b.deep), T ? this.unitOf(T) : 'mm inside its feet', { at: this.idOf(T), sure: this.sureOf(b, 0.9), why: T ? 'torque' : 'balance', asDrawn: first.short < 1e-4 && first.s <= 1 });
  }

  /** Joints that nothing moves, with the reason. */
  missing(list) { return new Map(this.body.lacks.filter((l) => list.includes(l.k)).map((l) => [l.k, l.why])); }

  sureOf(r, most) { return r.T?.some((t) => t.share > 0.3 && t.act.sources.some((s) => s.rough)) ? 0.6 * most : most; }

  straight(l, k) {
    // The angle at which the limb is longest: tried out, joint by joint
    const { body } = this;
    l.long ??= new Map();
    if (l.long.has(k)) return l.long.get(k);
    const c = drawn(body), at = (q) => { c.q[k] = q; const P = new Pose(body, c), end = P.lowest(l.end); return end ? len(sub(end.x, body.at[l.root])) : 0; };
    const [lo, hi] = [max(body.lo[k], -PI), min(body.hi[k], PI)];
    let best = 0, most = at(0);
    for (let i = 0; i <= 12; i++) { const q = lo + ((hi - lo) * i) / 12, x = at(q); if (x > most + 1e-4) { most = x; best = q; } }
    l.long.set(k, best);
    return best;
  }

  wayOf([x, y]) { return abs(x) >= abs(y) ? (x > 0 ? 'in front of' : 'behind') : y > 0 ? 'to the left of' : 'to the right of'; }

  /** Two wheels, or one line of feet: it stands only as long as a drive keeps moving the floor back under its weight. */
  balancer(b) {
    const { body } = this, driven = this.rolling.filter((k) => body.actOf.has(k));
    if (!driven.length || b.deep < -0.02 * body.size) return null;
    const h = b.h, T = sqrt((h * 1.3) / G), late = 1 / 60 + max(...driven.map((k) => body.back(body.actOf.get(k)))) + 0.02;
    // From five degrees off it has to be able to get its wheels back under itself
    const push = driven.reduce((s, k) => { const act = body.actOf.get(k), [, hi] = body.cap(act, b.P.c.q, 'move'), n = act.joints.length; return s + hi / n / this.radius(k); }, 0), need = body.M * G * Math.tan(5 * DEG) * 1.3;
    const slow = late / (0.35 * T), weak = need / max(push, 1e-6), v = verdictOf(max(slow, weak));
    const say = weak >= slow ? `It balances on a line and needs ${num(need)} N at its wheels to come back from five degrees, they give ${num(push)}.`
      : `It balances on a line: falling doubles every ${num(0.69 * T)} s and its wheels answer after ${num(late)}.`;
    this.balances = true;
    return this.answer(v, say, weak >= slow ? need : late, weak >= slow ? push : 0.35 * T, weak >= slow ? 'N' : 's', { sure: 0.5, why: 'balance', at: body.links[driven[0]].id });
  }

  radius(k) { return this.body.links[k].track?.r ?? max(...(this.body.rings[k] ?? [{ r: this.body.links[k].radius || 0.05 }]).map((g) => g.r)); }

  // ---------------------------------------------------------------- getting about

  move() {
    const ways = [this.rolls(), this.cranks(), this.steps(), this.crawls()].filter(Boolean), order = { can: 0, borderline: 1, cannot: 2 };
    this.ways = ways;
    if (!ways.length) return this.answer('cannot', 'Nothing it has can push it along: no driven wheel, track or limb reaches the floor.', 1, 0, 'things that push', { sure: 0.85, why: 'nothing' });
    return ways.sort((a, b) => order[a.verdict] - order[b.verdict] || (a.verdict === 'cannot' ? 0 : b.speed - a.speed))[0];
  }

  /** Every pose worth trying to roll, push or crawl in. */
  poses() { return [this.base, this.standing?.c].filter(Boolean).filter((c, i, a) => a.indexOf(c) === i); }

  rolls() {
    const { body } = this;
    if (!this.rolling.length) return null;
    const driven = this.rolling.filter((k) => body.actOf.has(k)), on = this.on;
    if (!driven.length) {
      const why = body.lacks.find((l) => this.rolling.includes(l.k));
      return this.legs.length ? null : this.answer('cannot', `It stands on ${this.rolling.length} wheel${this.rolling.length > 1 ? 's' : ''} that nothing turns${why ? `: ${why.why}` : ''}.`, 1, 0, 'driven wheels', { sure: 0.9, why: 'joint', how: 'rolls', speed: 0 });
    }
    let best = null;
    for (const c of this.poses()) {
      const P = new Pose(body, c);
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const slip = (q) => (q.wheel ? null : d), r = balance(body, P, { on, s: 1, most: { a: d }, slip });
        if (r.short > 1e-3) continue;
        const rubs = r.contacts.filter((q) => !q.wheel).length ? [...r.load].reduce((s, [k, N]) => s + (this.rolling.includes(k) ? 0 : N * r.contacts.find((q) => q.k === k).mu), 0) : 0;
        const roll = [...r.load].reduce((s, [k, N]) => s + (this.rolling.includes(k) ? 0.03 * N : 0), 0), one = { r, d, need: rubs + roll + 0.02 * body.M * G, has: rubs + r.extra * body.M * G, P };
        if (!best || one.has / one.need > best.has / best.need * 1.05) best = one;
      }
    }
    if (!best) {
      if (!this.balances) return this.answer('cannot', 'It cannot put weight on its wheels and stay upright.', null, null, '', { sure: 0.6, why: 'balance', how: 'rolls', speed: 0 });
      const v = min(...driven.map((k) => body.rate(body.actOf.get(k), this.base.q) * this.radius(k)));
      return this.answer(verdictOf(this.least / max(v, 1e-9)), `It rolls as long as it balances, up to ${num(v)} m/s.`, this.least, v, 'm/s', { sure: 0.5, why: 'speed', how: 'rolls', speed: v, grip: min(0.7 * body.M * G, driven.reduce((s, k) => { const act = body.actOf.get(k); return s + body.cap(act, this.base.q, 'move')[1] / act.joints.length / this.radius(k); }, 0)) });
    }
    const v = 0.92 * min(...driven.map((k) => body.rate(body.actOf.get(k), best.P.c.q) * this.radius(k))), share = best.need / max(best.has, 1e-9), slow = this.least / max(v, 1e-6), what = driven.some((k) => body.links[k].track) ? 'tracks' : 'wheels';
    const free = best.r.T.some((t) => t.share > 0.97 && driven.includes(t.act.joints[0].k)), say = share > slow
      ? `Its ${what} push with ${num(best.has)} N${free ? '' : ', all their grip,'} and it takes ${num(best.need)} N to move it; up to ${num(v)} m/s.` : `Its ${what} push with ${num(best.has)} N where ${num(best.need)} N move it, up to ${num(v)} m/s.`;
    return this.answer(verdictOf(max(share, slow)), say, share > slow ? best.need : this.least, share > slow ? best.has : v, share > slow ? 'N' : 'm/s', { at: body.links[driven[0]].id, sure: 0.85, why: share > slow ? 'push' : 'speed', how: 'rolls', speed: v, grip: best.has });
  }

  /** Legs on crankshafts: turned once round, the feet that carry change by themselves. Does it stay up all the way round, and how far does it get? */
  cranks() {
    const { body } = this, acts = body.acts.filter((a) => a.joints.some(({ k }) => body.loop.has(k) && !Number.isFinite(body.hi[k])) && this.legs.some((l) => a.joints.some(({ k }) => l.links.includes(k) || body.loop.has(k))));
    if (!acts.length || !this.legs.some((l) => l.links.some((k) => body.loop.has(k)))) return null;
    const N = 36, fixed = new Set(acts.flatMap((a) => a.joints.map((j) => j.k)));
    let c = copy(this.base), P = new Pose(body, c), last = this.on, way = [0, 0], worst = { s: 0, T: null }, tips = 0;
    for (let i = 0; i < N; i++) {
      const n = copy(c);
      for (const a of acts) for (const { k, r } of a.joints) n.q[k] += (2 * PI) / N / (r / a.joints[0].r);
      const shut = close(body, n, fixed);
      if (!shut) return this.answer('cannot', `Its cranks lock: after ${round((360 * i) / N)} degrees nothing lets them turn on.`, 360, round((360 * i) / N), 'degrees', { sure: 0.6, why: 'binds', how: 'cranks', speed: 0, at: body.links[acts[0].joints[0].k].id });
      const now = settle(body, shut), Q = new Pose(body, now.c);
      tips = max(tips, Math.acos(clamp(now.c.R[8], -1, 1)));
      // The feet that stay down go back under it: that is the way it makes
      const both = last.filter((k) => now.on.includes(k)), step = [0, 0];
      for (const k of both) { const p = P.lowest(k); if (!p?.ref?.p) continue; const a = sub(P.world(k, p.ref.p), P.com), b = sub(Q.world(k, p.ref.p), Q.com); for (const x of [0, 1]) step[x] -= (b[x] - a[x]) / both.length; }
      way = [way[0] + step[0], way[1] + step[1]];
      const r = balance(body, Q, { on: now.on, wide: 2 });
      if (r.short < 0.05 && r.s > worst.s) worst = { s: r.s, T: this.decider(r) };
      [c, P, last] = [now.c, Q, now.on];
    }
    const far = hypot(...way), speed = 0.9 * (far / (2 * PI)) * min(...acts.map((a) => body.rate(a, c.q))), T = worst.T, id = body.links[acts[0].joints[0].k].id;
    if (tips > 35 * DEG) return this.answer('cannot', `Going round, its legs let it fall over by ${round(tips / DEG)} degrees.`, 35, round(tips / DEG), 'degrees of tilt', { sure: 0.6, why: 'balance', how: 'cranks', speed: 0, at: id });
    if (worst.s > 1 / (1 + BAND)) return this.answer(verdictOf(worst.s), this.sayTorque(T, worst.s, 'to turn its cranks under the weight'), worst.s * T.most, T.most, this.unitOf(T), { sure: 0.7, why: 'torque', how: 'cranks', speed, at: this.idOf(T) });
    const slow = this.least / max(speed, 1e-9);
    return this.answer(verdictOf(slow), `Its legs go round on cranks: ${mm(far)} a turn, up to ${num(speed)} m/s.`, this.least, speed, 'm/s', { sure: 0.65, why: 'speed', how: 'cranks', speed, at: id });
  }

  /** Each leg in turn off the floor, the others carry; then the lifted one has to get somewhere. */
  steps() {
    const { body, legs } = this;
    if (!legs.length || (this.rolling.length && legs.every((l) => l.rolls.length)) || legs.some((l) => l.links.some((k) => body.loop.has(k) && !Number.isFinite(body.hi[k])))) return null;
    const stand = this.standing;
    if (!stand) return null;
    const clear = this.clear = clamp(0.035 * this.hip, 0.004, 0.06), list = [];
    // What stands on the floor besides the legs and cannot be lifted: a belly, a skid, a tail
    const rest = this.feet.filter((f) => !legs.some((l) => l.links.includes(f.k)));
    this.lifted = new Map();
    for (const leg of legs) {
      const feet = this.feet.filter((f) => !leg.links.includes(f.k)), high = new Map(leg.links.filter((k) => body.pts[k].length || body.rings[k]).map((k) => [k, clear]));
      if (!feet.length) { list.push({ leg, value: Infinity, none: true }); continue; }
      // the same machine mirrored is the same question: only one side is worked out
      const twin = list.find((o) => !o.none && this.alike(o.leg, leg));
      if (twin) { list.push({ ...twin, leg: twin.leg, twin: true }); this.lifted.set(leg, twin.b && { ...twin.b, of: twin.leg }); continue; }        // of: the leg that is in the air in this pose
      const c = copy(stand.c), up = copy(this.base);
      for (const k of leg.joints) { const s = this.straight(leg, k); for (const x of [c, up]) x.q[k] = clamp(x.q[k] - 0.5 * (s - x.q[k]) || (body.hi[k] + body.lo[k]) / 2 || 0, body.lo[k], body.hi[k]); }
      const b = this.best(feet, [stand.c, this.base, c, up], { high, tries: 260, stop: 0.5 });
      this.lifted.set(leg, b);
      list.push({ leg, b, feet, value: b?.value ?? Infinity });
    }
    const one = legs.length === 1 && !rest.length;
    if (one) return this.answer('cannot', 'It stands on one leg, and nothing holds it while that leg is in the air.', 2, 1, 'things to stand on', { sure: 0.6, why: 'balance', how: 'steps', speed: 0 });
    const hard = list.reduce((a, b) => (b.value > a.value ? b : a));
    if (!hard.b) return this.answer('cannot', `With the ${hard.leg.name} off the floor no stance was found that keeps the others on it: it needs ${mm(clear)} of room under that foot.`, round(1000 * clear), 0, 'mm under the foot', { sure: 0.55, why: 'room', open: true, how: 'steps', speed: 0, at: body.links[hard.leg.root].id });
    const { b, leg } = hard, T = this.decider(b), carries = legs.length === 2 && !rest.length ? 'on one leg' : `with the ${leg.name} in the air`;
    if (b.short > 1e-4 || b.deep < 0) return this.quick(hard, list);
    const share = b.s, v = verdictOf(share), stays = b.deep / b.need;
    if (v === 'cannot' || (v === 'borderline' && share > 1)) return this.answer(v, this.sayTorque(T, share, `to carry it ${carries}`), share * T.most, T.most, this.unitOf(T), { at: this.idOf(T), sure: v === 'cannot' ? 0.8 : 0.6, why: 'torque', how: 'steps', speed: 0 });
    // Room to swing, and how long a step takes
    const far = this.stride(leg, b), needs = 0.05 * this.hip;
    if (!far || far.D < needs) return this.answer('cannot', `The ${leg.name} can go up but not along: it reaches ${mm(far?.D ?? 0)} from where it stood${this.bump ? `, then its ${this.bump.p.name} runs into its ${this.bump.q.name}` : ''}, and a step takes ${mm(needs)}.`, round(1000 * needs), round(1000 * (far?.D ?? 0)), 'mm of step', { at: body.links[leg.root].id, sure: 0.65, why: 'room', how: 'steps', speed: 0 });
    const t = this.stepTime(leg, b, far), speed = (far.D * (legs.length > 3 ? 2 : 1)) / (t * (legs.length > 3 ? 2 : 1)), slow = this.least / max(speed, 1e-9), oil = this.drinks > 0 ? ` It takes ${num(this.drinks)} l of oil, and its pumps give ${num(body.oil.gives)} l/s.` : '';
    const aside = far.dir[1] ? ` to the side (ahead it finds none longer than ${mm(max(far.ahead, 0))}${far.bump ? `: its ${far.bump.p.name} runs into its ${far.bump.q.name}` : ''})` : '';
    const verdict = worse(v, stays < 1 ? 'borderline' : verdictOf(slow));
    const say = stays < 1 ? `${cap(carries)} its weight is only ${mm(b.deep)} inside the foot and ${mm(b.h)} up: one degree of lean moves it ${mm(b.need)}.`
      : verdict !== 'can' && v === 'can' ? `A step of ${mm(far.D)} takes it ${num(t)} s: ${num(speed)} m/s, and under ${num(this.least)} it gets nowhere in a fight.${oil}`
        : `${T ? `The ${this.joint(T)} carries it ${carries} with ${num(share * T.most)} of ${num(T.most)} ${this.unitOf(T)}` : `It stands ${carries}`}, and a step of ${mm(far.D)}${aside} takes about ${num(t)} s.${oil}`;
    return this.answer(verdict, say, stays < 1 ? round(1000 * b.need) : T ? share * T.most : 0, stays < 1 ? round(1000 * b.deep) : T?.most ?? 0, stays < 1 ? 'mm inside its foot' : this.unitOf(T), { at: this.idOf(T), sure: this.sureOf(b, stays < 1 ? 0.55 : 0.75), why: stays < 1 ? 'balance' : 'torque', how: 'steps', speed, step: far.D, aside: !!far.dir[1], time: t });
  }

  alike(a, b) {
    const { body } = this;
    if (a.joints.length !== b.joints.length) return false;
    const same = (x, y, tol) => abs(x - y) < tol;
    return a.joints.every((k, i) => {
      const j = b.joints[i], [p, q] = [body.at[k], body.at[j]], A = body.actOf.get(k), B = body.actOf.get(j);
      return same(p[0], q[0], 0.01 * body.size) && same(p[1], -q[1], 0.01 * body.size) && same(p[2], q[2], 0.01 * body.size) && same(body.mass[k], body.mass[j], 0.05 * body.mass[k] + 0.01)
        && same(A?.sources[0]?.most ?? 0, B?.sources[0]?.most ?? 0, 0.02 * (A?.sources[0]?.most ?? 0) + 1e-6);
    }) && same(body.com[0][1], 0, 0.02 * body.size);
  }

  /** No stance holds it while this leg is up. Then it has to be down again before the machine has fallen: a quick step. */
  quick({ leg, b, feet }, list) {
    const { body, legs } = this, on = feet.map((f) => f.k), P = b.P, r = balance(body, P, { on, fall: true }), T = this.decider(r);
    const name = legs.length === 2 ? 'on one leg' : `with the ${leg.name} in the air`, more = { how: 'steps', speed: 0, at: body.links[leg.root].id };
    if (r.free.length) return this.answer('cannot', `Nothing holds the ${body.names[r.free[0]]}: ${this.missing(r.free).get(r.free[0]) ?? 'it has no drive'}, so it folds ${name}.`, 1, 0, 'drive', { ...more, at: body.links[r.free[0]].id, sure: 0.85, why: 'joint' });
    if (r.short > 1e-3) return this.answer('cannot', `Its weight lies ${mm(max(0, -b.deep))} ${this.wayOf(b.away)} what is left on the floor ${name}, too far to slip through in one step.`, 0, -round(1000 * max(0, -b.deep)), 'mm inside its feet', { ...more, sure: 0.7, why: 'balance' });
    const share = r.s;
    if (share > 1 + BAND) return this.answer('cannot', this.sayTorque(T, share, `to carry it ${name}`), share * T.most, T.most, this.unitOf(T), { ...more, at: this.idOf(T), sure: 0.75, why: 'torque' });
    const fall = sqrt(b.h / G), far = this.stride(leg, b, true), t = this.swingTime(leg, b, max(far?.D ?? 0, 0.1 * this.hip) / this.hip), ratio = t / (0.8 * fall), v = worse(verdictOf(ratio), verdictOf(share));
    const speed = (far?.D ?? 0.05 * this.hip) / max(t, 0.6 * fall);
    return this.answer(v, `It cannot rest ${name}: it has to be quick. The leg takes ${num(t)} s to come forward, and it has ${num(0.8 * fall)} s before it has fallen too far.`, t, 0.8 * fall, 's', { ...more, sure: v === 'cannot' ? 0.6 : 0.45, why: 'time', speed, step: far?.D ?? 0 });
  }

  /** How far (m) a lifted foot can be put down ahead of where the others stand, with the weight still held. */
  stride(leg, b, falling = false) {
    const ahead = this.strideTo([1, 0], leg, falling, b);
    if (ahead && ahead.D >= 0.05 * this.hip) return ahead;
    const bump = this.bump, aside = this.strideTo([0, 1], leg, falling, b);
    return aside && aside.D > (ahead?.D ?? 0) ? { ...aside, ahead: ahead?.D ?? 0, bump } : (this.bump = bump, ahead);
  }

  strideTo(dir, leg, falling, from) {
    // The other legs, and what of them lies in this one as drawn
    const rest = this.legs.filter((l) => l !== leg).flatMap((l) => l.links), free = (this.apart ??= new Map()).get(leg) ?? this.apart.set(leg, meetsDrawn(this.body, leg.links, rest)).get(leg);
    this.bump = null;
    const { body } = this, feet = this.feet.filter((f) => !leg.links.includes(f.k)), foot = this.feet.find((f) => leg.links.includes(f.k)), hip = this.hip;
    const where = (P, f) => (f.flat ? mul(f.flat.map((p) => P.world(f.k, p)).reduce(add), 1 / 3) : P.lowest(f.k).x), now = new Pose(body, this.base), before = where(now, foot), others = feet.map((f) => where(now, f)), mid = mul(others.reduce(add, [0, 0, 0]), 1 / others.length);
    const at0 = turnBack(this.base.R, sub(before, mid));
    let best = null;
    const over = this.weightOver(this.feet);
    {
      for (const share of [0.5, 0.3, 0.18, 0.1, 0.05]) {
        const D = share * hip;
        if (best && best.D >= D) break;
        const want = (P, rows, at, m) => {                                    // that foot so far from the others, along the way it goes
          const f = where(P, foot), o = feet.map((g) => where(P, g)), mean = mul(o.reduce(add, [0, 0, 0]), 1 / o.length), mid0 = add(body.middle, [0, 0, P.c.z]), k = dir[0] ? 0 : 1, J = new Float64Array(m), miss = f[k] - mean[k] - (at0[k] + D);
          const one = (l, x, w) => { const r = sub(x, mid0); if (k === 0) J[2] += w * r[2]; else J[1] -= w * r[2]; P.moves(l, x, (j, d) => { J[at.get(j)] += w * d[k]; }); };
          one(foot.k, f, 1);
          feet.forEach((g, i) => one(g.k, o[i], -1 / feet.length));
          rows.push({ J, miss: clamp(miss, -0.1 * hip, 0.1 * hip) });
          return abs(miss) > 0.01 * hip ? abs(miss) : 0;
        };
        // Put down there with both on the floor: soles flat or on their edges, as it stands or with its weight brought over them
        let c = null;
        for (const [set, wants] of [[this.feet, [want]], [this.feet, [want, over]], [this.loose(this.feet), [want, over]]]) {
          const g = land(body, this.standing.c, set, { tries: 40, wants });
          if (!g) continue;
          const P = new Pose(body, g), f = where(P, foot), o = feet.map((x) => where(P, x)), mean = mul(o.reduce(add, [0, 0, 0]), 1 / o.length), k = dir[0] ? 0 : 1;
          if (abs(f[k] - mean[k] - at0[k] - D) > 0.03 * hip) continue;
          const r = this.stance(P, this.on);
          // On the edges of two feet it stands on a line: it goes over that in the middle of a step, so a weight right above the line will do
          if ((r.s > 1.05 || (r.short > 1e-3 && !(r.short < 0.05 && r.deep > -0.01 * hip))) && !falling) continue;
          // Room for it: put down there, and half on the way from where it was lifted
          const half = copy(g); for (let j = 0; j < half.q.length; j++) half.q[j] = (g.q[j] + from.c.q[j]) / 2;
          const hit = meets(body, P, leg.links, rest, free) ?? meets(body, new Pose(body, half), leg.links, rest, free);
          if (hit) { this.bump = { ...hit, D }; continue; }
          c = g;
          break;
        }
        if (!c) continue;
        best = { D, dir, c };
        break;
      }
    }
    return best;
  }

  /** s to swing a limb by an angle and stop it again, with the motors it has. */
  swingTime(limb, b, angle) {
    const { body } = this;
    let worst = 0;
    // the joint that carries the leg forward: of those that swing it along, the strongest
    const P = b.P, tip = P.lowest(limb.end)?.x ?? P.coms[limb.end];
    let who = null, most = 0;
    for (const k of limb.joints) { const act = body.actOf.get(k); if (!act) continue; const d = body.type[k] === 'slide' ? P.a[k] : cross(P.a[k], sub(tip, P.o[k])), x = hypot(d[0], d[1]) * (body.type[k] === 'slide' ? 0.3 : 1); if (x > most) { most = x; who = k; } }
    if (who === null) return Infinity;
    const act = body.actOf.get(who), [lo, hi] = body.cap(act, P.c.q, 'move'), torque = max(min(-lo, hi), 1e-6), I = this.inertiaAbout(P, who) + act.sources.reduce((s, x) => s + (x.inertia ?? 0), 0), fast = body.rate(act, P.c.q), slide = body.type[who] === 'slide', way = slide ? angle * this.hip : angle;
    const quick = 2 * sqrt((way * I) / torque), t = (quick / 2) * (torque / I) > fast ? way / fast + (fast * I) / torque : quick;
    worst = t + body.back(act) + 1 / 60;
    if (act.sources.some((s) => s.kind === 'oil')) worst = max(worst, this.oilTime(limb, angle));
    return worst;
  }

  inertiaAbout(P, k) {
    const { body } = this;
    if (body.type[k] === 'slide') return body.below[k].reduce((s, l) => s + body.mass[l], 0);
    let I = 0;
    for (const l of body.below[k]) {
      const r = sub(P.coms[l], P.o[k]), a = P.a[k], c = cross(a, r), own = turnBack(P.R[l], a), J = body.inertia[l];
      I += body.mass[l] * dot(c, c) + own[0] * (J[0] * own[0] + J[1] * own[1] + J[2] * own[2]) + own[1] * (J[3] * own[0] + J[4] * own[1] + J[5] * own[2]) + own[2] * (J[6] * own[0] + J[7] * own[1] + J[8] * own[2]);
    }
    return I;
  }

  /** s the pumps need for all rams of a limb to swing by `angle`, up, forward and down. */
  oilTime(limb, angle) {
    const { body } = this, oil = body.oil;
    let m3 = 0;
    for (const k of limb.joints) for (const s of body.actOf.get(k)?.sources ?? []) if (s.kind === 'oil') m3 += s.area(0) * angle;
    return oil.flow > 0 ? (2 * m3) / oil.flow : Infinity;
  }

  /** From one pose to another as fast as drives and pumps can: { t, litres }. All rams drink from the same pumps. */
  between(a, b) {
    const { body } = this;
    let t = 0, litres = 0;
    for (const act of body.acts) {
      const k = act.joints[0].k, d = abs(b.q[k] - a.q[k]);
      if (d < 1e-4 || !Number.isFinite(d)) continue;
      const rate = min(body.rate(act, a.q), body.rate(act, b.q));
      if (rate > 0) t = max(t, d / (0.8 * rate));
      for (const s of act.sources) if (s.litres) litres += s.litres(a.q[k], b.q[k]);
    }
    return { t: max(t, litres > 0 ? litres / max(body.oil.gives, 1e-9) : 0), litres };
  }

  stepTime(leg, b, far) {
    const { body } = this, air = this.between(this.standing.c, b.c), put = this.between(b.c, far.c), swing = max(put.t, this.swingTime(leg, b, far.D / this.hip) + this.swingTime(leg, b, this.clear / this.hip * 2));
    // The weight goes over from one side to the other as fast as the feet can push it and stop it again
    const stand = this.standing.P.com, one = b.P.com, way = hypot(one[0] - stand[0], one[1] - stand[1]) + far.D / 2, a = max(0.3, (G * max(b.deep, b.need)) / b.h), shift = max(air.t, 2 * sqrt((2 * way) / a));
    this.drinks = air.litres + put.litres;
    return swing + (this.legs.length > 3 && b.deep > b.need && way < 0.05 * body.size ? 0.5 * shift : shift);
  }

  /** It lies on something and pulls itself along with limbs that hold on to the floor while the rest slides. */
  crawls() {
    const { body } = this, limbs = this.limbs.filter((l) => l.joints.length && !l.rolls.length);
    if (!limbs.length || this.rolling.some((k) => body.actOf.has(k))) return null;
    // it must be able to lie there while the limbs go back for the next pull
    const sets = [limbs, ...limbs.map((l) => [l])], tried = [];
    if (limbs.length > 2) for (const a of limbs) for (const b of limbs) if (a.root < b.root && this.alike(a, b)) sets.push([a, b]);
    for (const set of sets.slice(0, 7)) {
      const mine = set.flatMap((l) => l.links), belly = this.on.filter((k) => !mine.includes(k));
      if (!belly.length || !belly.some((k) => k === 0 || !limbs.some((l) => l.links.includes(k)))) continue;
      const feet = this.feet.filter((f) => belly.includes(f.k)), rests = this.stance(new Pose(body, this.base), belly);
      if (rests.short > 1e-3) continue;
      for (const d of [[1, 0], [-1, 0], [0, 1]]) {
        const ends = set.map((l) => ({ k: l.end, flat: null })), all = [...feet, ...ends], on = all.map((f) => f.k), slip = (q) => (mine.includes(q.k) ? null : d);
        const worth = (P) => { const r = balance(body, P, { on, s: 1, most: { a: d }, slip }); return { ...r, value: 100 * r.short - r.extra }; };
        const starts = [this.base, ...[0.3, 0.7].map((x) => { const c = copy(this.base); for (const l of set) for (const k of l.joints) if (Number.isFinite(body.lo[k])) c.q[k] = body.lo[k] + x * (body.hi[k] - body.lo[k]); return c; })];
        const b = seek(body, starts, all, worth, { tries: 90 * this.effort, rng: this.rng, stop: -0.08, free: (k) => mine.includes(k) });
        if (b) tried.push({ b, d, set });
        if (b && b.value < -0.08) break;
      }
      if (tried.some((t) => t.b.value < -0.08)) break;
    }
    if (!tried.length) return this.legs.length ? null : this.answer('cannot', 'None of its limbs reaches the floor beside it, so nothing can pull it along.', 1, 0, 'limbs on the floor', { sure: 0.6, why: 'room', how: 'crawls', speed: 0 });
    const t = tried.reduce((x, y) => (y.b.value < x.b.value ? y : x)), { r = t.b } = {}, W = body.M * G, belly = [...r.load].reduce((s, [k, N]) => s + (t.set.some((l) => l.links.includes(k)) ? 0 : N * (r.contacts.find((q) => q.k === k)?.mu ?? 0.4)), 0);
    const has = belly + max(0, r.extra) * W - (r.short > 1e-3 ? W * 0.3 : 0), need = belly + 0.01 * W, share = r.short > 1e-3 ? 2 : need / max(has, 1e-6), names = and(t.set.map((l) => l.name));
    return this.answer(verdictOf(share), share <= 1 ? `The ${names} can hold on to the floor with ${num(has)} N and drag the rest along, which takes ${num(need)}.` : `Dragging itself along takes ${num(need)} N, and the ${names} can pull with ${num(max(0, has))}.`, need, max(0, has), 'N', { sure: 0.5, why: 'push', how: 'crawls', speed: 0.05, at: body.links[t.set[0].root].id });
  }

  // ---------------------------------------------------------------- turning

  turns() {
    const { body } = this, way = this.ways?.find((w) => w.verdict !== 'cannot');
    const roll = this.rolling.some((k) => body.actOf.has(k)) ? this.turnsRolling() : null;
    if (roll && roll.verdict === 'can') return roll;
    const step = way?.how === 'steps' ? this.turnsStepping(way) : null;
    if (step && (!roll || roll.verdict === 'cannot')) return step;
    if (roll) return roll;
    if (way?.how === 'cranks') { const two = body.acts.filter((a) => a.joints.some(({ k }) => body.loop.has(k) && !Number.isFinite(body.hi[k]))).length; return two > 1 ? this.answer(way.verdict, 'Its cranks turn against each other and it skids round.', 2, two, 'cranks of their own', { sure: 0.5, why: 'push' }) : this.answer('cannot', 'One motor turns all its cranks: both sides always go the same way.', 2, two, 'cranks of their own', { sure: 0.7, why: 'nothing' }); }
    if (way?.how === 'crawls') return this.answer(way.verdict, 'It can drag itself round as it drags itself along, by pulling more on one side.', way.needed, way.there, way.unit, { sure: 0.4, why: 'push' });
    const waist = this.waist();
    if (waist) return this.answer('borderline', `It cannot turn as a whole, only what is above its ${body.names[waist.k]}, by ${num(waist.deg)} degrees.`, 360, waist.deg, 'degrees', { sure: 0.7, why: 'nothing', at: body.links[waist.k].id });
    return this.answer('cannot', 'What cannot get away from its place cannot turn round on it either: nothing it has can push the floor to one side.', 1, 0, 'things that push', { sure: 0.7, why: 'nothing' });
  }

  waist() {
    const { body } = this;
    for (const k of this.trunk) if (k > 0 && body.type[k] === 'hinge' && abs(body.axis[k][2]) > 0.8 && body.actOf.has(k)) return { k, deg: min(360, ((body.hi[k] - body.lo[k]) * 180) / PI || 360) };
    return null;
  }

  turnsRolling() {
    const { body } = this, on = this.on, L = body.size;
    let best = null;
    // Wheels that something steers are tried straight and to both sides
    const steer = body.bend.filter((k) => abs(body.axis[k][2]) > 0.7 && body.actOf.has(k) && body.below[k].some((l) => this.rolling.includes(l)));
    const poses = this.poses().flatMap((c) => [c, ...(steer.length ? [1, -1].map((e) => { const x = copy(c); for (const k of steer) x.q[k] = clamp(e * 0.6, body.lo[k], body.hi[k]); return x; }) : [])]);
    for (const c of poses) {
      const P = new Pose(body, c), xs = this.rolling.map((k) => P.o[k][0]), at = [...new Set([P.com[0], min(...xs), max(...xs), (min(...xs) + max(...xs)) / 2])];
      for (const x of at) for (const y of [0, 0.25, 0.6, 1.2, 2.5, 6, -0.25, -0.6, -1.2, -2.5, -6]) {
        const C = [x, P.com[1] + y * L], slip = (q) => {
          const v = [-(q.x[1] - C[1]), q.x[0] - C[0]];
          if (!q.wheel) return v;
          const a = P.a[q.k], l = hypot(a[0], a[1]);
          if (l < 0.3) return v;
          const across = [a[0] / l, a[1] / l], s = v[0] * across[0] + v[1] * across[1];
          return { rolls: [-across[1], across[0]], side: abs(s) < 0.02 * hypot(...v) + 1e-9 ? [0, 0] : [across[0] * s, across[1] * s] };
        };
        const r = balance(body, P, { on, s: 1, most: { yaw: 1 }, slip });
        if (r.short > 1e-3) continue;
        const scrub = r.contacts.reduce((s, q) => { const w = slip(q), v = w.rolls ? w.side : w, N = (r.load.get(q.k) ?? 0) / r.contacts.filter((p) => p.k === q.k).length; return s + q.mu * N * hypot(q.x[0] - C[0], q.x[1] - C[1]) * (hypot(...v) > 1e-9 && !(w.rolls && hypot(...v) < 0.05 * hypot(q.x[0] - C[0], q.x[1] - C[1])) ? hypot(...v) / hypot(q.x[0] - C[0], q.x[1] - C[1]) : 0); }, 0);
        const one = { r, C, y, scrub, extra: r.extra * body.M * G * L };
        if (!best || one.extra > best.extra * (abs(one.y) > abs(best.y) ? 1.3 : 1)) best = one;
      }
    }
    if (!best) return this.balances ? this.answer(this.rolling.length > 1 ? 'can' : 'cannot', this.rolling.length > 1 ? 'Its two wheels turn against each other.' : 'One wheel cannot turn it.', 2, this.rolling.length, 'wheels', { sure: 0.5, why: 'push' }) : this.answer('cannot', 'With its wheels as they stand it cannot turn without tipping.', null, null, '', { sure: 0.5, why: 'balance' });
    const need = best.scrub + 0.01 * body.M * G * L, has = best.scrub + best.extra, share = need / max(has, 1e-9), wide = abs(best.y) * L;
    return this.answer(verdictOf(share), share <= 1 + BAND ? `Turning ${wide < 0.4 * L ? 'on the spot' : `in a curve of ${mm(wide)}`} takes ${num(need)} N m and its wheels give ${num(has)}.` : `Turning takes ${num(need)} N m against the grip of what it stands on, and its wheels give ${num(has)}.`, need, has, 'N m', { sure: 0.7, why: 'push', radius: wide });
  }

  /** A leg that can twist sets its foot down turned. One that can't has to skid round on its soles. */
  turnsStepping(way) {
    const { body, legs } = this, P = this.standing.P, twist = legs.map((l) => ({ l, k: l.joints.filter((k) => body.type[k] === 'hinge' && abs(P.a[k][2]) > 0.7 && body.actOf.has(k)).sort((a, b) => body.hi[b] - body.lo[b] - body.hi[a] + body.lo[a])[0] }));
    if (twist.every((t) => t.k !== undefined)) {
      const least = twist.reduce((a, b) => (body.hi[b.k] - body.lo[b.k] < body.hi[a.k] - body.lo[a.k] ? b : a)), deg = min(180, (body.hi[least.k] - body.lo[least.k]) / DEG);
      const share = 5 / max(deg, 1e-6);
      return this.answer(worse(verdictOf(share), way.verdict), `The ${body.names[least.k]} sets the foot down turned by up to ${num(deg / 2)} degrees either way, so it turns as it steps.`, 5, deg, 'degrees a step', { sure: 0.7, why: 'room', at: body.links[least.k].id });
    }
    // The trunk goes round while the soles stay where they are and twist on the floor. Each turns about a point a little beside its middle:
    // that leaves the couple of forward and backward push that turns the lot. How far beside is for the balance to say
    let best = null;
    const on = this.on;
    for (let i = -20; i <= 20; i++) {
      const e = i / 20, centres = new Map(on.map((k) => { const pts = P.touching(k, near(body)), m = mul(pts.reduce((s, p) => add(s, p.x), [0, 0, 0]), 1 / max(1, pts.length)), r = max(0.004, ...pts.map((p) => hypot(p.x[0] - m[0], p.x[1] - m[1]))); return [k, { m, r }]; }));
      const slip = (q) => { const { m, r } = centres.get(q.k), side = m[1] > P.com[1] ? 1 : -1; return [-(q.x[1] - m[1] - side * e * r), q.x[0] - m[0]]; };
      const r = balance(body, P, { on, slip });
      if (!best || r.s + 100 * r.short < best.v) best = { v: r.s + 100 * r.short, r };
    }
    if (best.r.short > 0.02) return this.answer('borderline', 'No joint twists its feet, and no way was found to push itself round on its soles: it turns only as far as it slips while it steps.', 1, 0, 'joints that twist a foot', { sure: 0.35, why: 'push' });
    const T = this.decider(best.r), share = best.r.s, v = worse(verdictOf(share), way.verdict);
    const say = T && share > 1 ? this.sayTorque(T, share, 'to skid round on its feet, which have no joint to twist them') : `No joint twists its feet, so it turns by skidding on them${T ? `: ${num(share * T.most)} of ${num(T.most)} ${this.unitOf(T)} at the ${this.joint(T)}` : ''}.`;
    return this.answer(v, say, T ? share * T.most : null, T?.most ?? null, 'N m', { at: this.idOf(T), sure: 0.5, why: 'torque' });
  }

  // ---------------------------------------------------------------- limbs

  /** Angles a limb is tried in: all its joints and the waist below them, spread evenly, plus its ends. */
  reaches(limb) {
    const { body, rng } = this, base = this.standing?.c ?? this.base, joints = [...limb.waist.filter((k) => body.actOf.has(k)), ...limb.joints], out = [];
    limb.leads ??= new Set(limb.joints.filter((k) => body.actOf.has(k)));
    const span = (k) => this.span(k);
    const add1 = (f) => { const c = copy(base); for (const k of joints) { const [lo, hi] = span(k); c.q[k] = body.actOf.has(k) || !limb.joints.includes(k) ? f(k, lo, hi) : c.q[k]; } const g = close(body, c, limb.leads); if (!g) return; const P = new Pose(body, g), x = P.world(limb.end, limb.tip); out.push({ c: g, P, x }); };
    add1((k) => base.q[k]);
    add1((k, lo, hi) => clamp(this.straight(limb, k), lo, hi));
    for (let i = 0; i < 260 * this.effort; i++) {
      if (i % 3 === 0) { const s = out[1 + floor(rng() * min(out.length - 1, 40))] ?? out[0] ?? { c: base }; add1((k, lo, hi) => clamp(s.c.q[k] + 0.35 * rng.bell(), lo, hi)); } else add1((k, lo, hi) => { const u = rng(); return u < 0.12 ? lo : u > 0.88 ? hi : lo + rng() * (hi - lo); });
    }
    return out;
  }

  /** How far a joint may go: to its stops, and no further than the leads across it are long. */
  span(k) {
    const { body } = this;
    if (!this.taut) {
      this.taut = new Map();
      for (const w of this.across()) for (const j of w.between) {
        const gap = (v) => { const c = drawn(body); c.q[j] = v; const P = new Pose(body, c); return len(sub(P.world(w.a, w.p), P.world(w.b, w.q))); };
        if (gap(0) > w.length + 0.002) continue;                                        // too short as drawn already: a note, nothing about the swing
        const at = [-1, 1].map((e) => { const end = e < 0 ? max(body.lo[j], -PI) : min(body.hi[j], PI); for (let i = 1; i <= 24; i++) if (gap((end * i) / 24) > w.length + 0.002) { let [p, q] = [(end * (i - 1)) / 24, (end * i) / 24]; for (let h = 0; h < 6; h++) { const m = (p + q) / 2; if (gap(m) > w.length + 0.002) q = m; else p = m; } return { v: p, torn: true }; } return { v: end }; }), had = this.taut.get(j) ?? { lo: -Infinity, hi: Infinity };
        if (at[0].torn && at[0].v > had.lo) Object.assign(had, { lo: at[0].v, w, end: at[0].v });
        if (at[1].torn && at[1].v < had.hi) Object.assign(had, { hi: at[1].v, w, end: at[1].v });
        if (had.w) this.taut.set(j, had);
      }
    }
    const t = this.taut.get(k);
    return [max(body.lo[k], -PI, t?.lo ?? -Infinity), min(body.hi[k], PI, t?.hi ?? Infinity)];
  }

  /** Every lead that goes from one link to another, and the joints between its ends. */
  across() {
    const { body } = this, out = [];
    for (const w of body.robot.circuit?.wires ?? []) {
      if (!w.path?.length || !(w.length > 0)) continue;
      const [a, b] = [w.from, w.to].map((e) => body.items[e.item]?.link ?? 0);
      if (a === b || !body.mine[a] || !body.mine[b]) continue;
      const [p, q] = [w.path[0], w.path.at(-1)].map((x) => mul(x, 0.001));
      out.push({ id: w.id, length: w.length, a, b, p, q, between: [...body.up[a].filter((k) => !body.up[b].includes(k)), ...body.up[b].filter((k) => !body.up[a].includes(k))].filter((k) => body.type[k] !== 'spin' && Number.isFinite(body.lo[k])) });
    }
    return out;
  }

  /** What gravity asks of the joints of a limb held in the air: the hardest worked. */
  weighsOn(P, limb) {
    const { body } = this;
    let worst = { share: 0, k: null, T: 0, most: 1 };
    if (limb.links.some((k) => body.loop.has(k))) {                                      // tied together by pins: only the balance of all of it says who carries what
      const r = balance(body, P, { on: this.on }), T = r.T.filter((t) => limb.links.includes(t.act.joints[0].k)).sort((a, b) => b.share - a.share)[0];
      return r.free.some((k) => limb.links.includes(k)) ? { share: 9, k: r.free[0], T: 1, most: 0 } : T ? { share: T.share, k: T.act.joints[0].k, T: abs(T.T), most: T.most } : worst;
    }
    for (const k of limb.joints) {
      const a = P.a[k];
      let T = 0;
      for (const l of body.below[k]) T += body.type[k] === 'slide' ? body.mass[l] * G * a[2] : body.mass[l] * G * (a[0] * (P.coms[l][1] - P.o[k][1]) - a[1] * (P.coms[l][0] - P.o[k][0]));
      for (const s of body.passive) if (s.k === k) T -= s.at(P.c.q[k]);
      const act = body.actOf.get(k);
      if (!act) { if (abs(T) > 1e-3 * body.M * G * body.size && !(P.c.q[k] < body.lo[k] + 0.01 || P.c.q[k] > body.hi[k] - 0.01)) return { share: 9, k, T, most: 0 }; continue; }
      const [lo, hi] = body.cap(act, P.c.q, 'move'), most = T > 0 ? hi : -lo, share = abs(T) / max(most, 1e-9);
      if (share > worst.share) worst = { share, k, T: abs(T), most };
    }
    return worst;
  }

  reach(limb) {
    const says = this.reachTo(limb), k = [...limb.joints, ...(limb.waist ?? [])].find((j) => this.taut?.has(j));
    if (k === undefined) return says;
    const { w, end } = this.taut.get(k);
    return { ...says, ...(says.verdict === 'cannot' ? { why: 'lead', at: this.body.links[k].id } : {}), say: `${says.say} That is as far as its lead ${w.id} lets it: ${mm(w.length)} long, it tears when the ${this.body.names[k]} goes past ${round(end / DEG)} degrees.` };
  }

  reachTo(limb) {
    const { body } = this, dead = limb.joints.filter((k) => !body.actOf.has(k) && !body.loop.has(k) && !body.passive.some((s) => s.k === k)), why = this.missing(limb.joints);
    const dangles = limb.joints.length && dead.length === limb.joints.length && !why.size;
    if (dangles) return this.answer('cannot', `The ${limb.name} only dangles: its hinge has no drive.`, 1, 0, 'driven joints', { at: body.links[dead[0]].id, sure: 0.9, why: 'joint', dangles: true });
    if (limb.joints.length && dead.length === limb.joints.length) return this.answer('cannot', `Nothing moves the ${limb.name}: ${why.get(dead[0]) ?? 'its joints have no drive'}.`, 1, 0, 'driven joints', { at: body.links[dead[0]].id, sure: 0.9, why: 'joint' });
    const base = new Pose(body, this.standing?.c ?? this.base), mine = new Set(limb.links), rest = [];
    for (let k = 0; k < body.n; k++) if (body.mine[k] && !mine.has(k)) for (const p of body.shell(k)) rest.push(base.world(k, p));
    const shape = outline(rest), carries = limb.links.some((k) => this.on.includes(k));
    if (!limb.joints.length) {
      const pts = body.shell(limb.root).map((p) => base.world(limb.root, p)), out = max(...pts.map((p) => -inside(shape, p).deep));
      limb.out = out;
      return this.answer(out > 0.005 * body.size ? 'can' : out > -0.02 * body.size ? 'borderline' : 'cannot', out > 0 ? `The ${limb.name} sticks out ${mm(out)} beyond the rest of it.` : `The ${limb.name} stays ${mm(out)} inside its own outline and touches nothing first.`, 0, round(1000 * out), 'mm beyond itself', { sure: 0.85, why: 'room', out });
    }
    const all = this.tries ??= new Map();
    if (!all.has(limb)) all.set(limb, this.reaches(limb));
    const list = all.get(limb).filter((s) => s.x[2] > -0.02 * body.size).map((s) => ({ ...s, out: -inside(shape, s.x).deep, load: this.weighsOn(s.P, limb) })).sort((a, b) => b.out - a.out), far = list[0];
    if (!far) return this.answer('cannot', `The ${limb.name} stays below the floor line in every pose tried.`, null, null, '', { sure: 0.4, why: 'room' });
    const needs = 0.03 * body.size, held = list.find((s) => s.load.share <= 1), at = held ?? far;
    limb.poses = list;
    // Does it tip over with the limb held out there?
    let on = null, sway = null;
    if (this.balances) on = held;                                                          // it leans against it
    else if (!carries && held && this.standing) for (const s of [held, list.find((x) => x.load.share <= 1 && x.out < 0.75 * held.out), list.find((x) => x.load.share <= 1 && x.out < 0.5 * held.out)].filter(Boolean)) {
      const r = this.stance(s.P, this.on);
      if (r.short < 1e-4 && r.s <= 1) { on = s; break; }
      sway ??= r;
      const b = seek(body, [s.c], this.feet, (P, limit) => this.stance(P, this.on, { limit }), { tries: 50 * this.effort, rng: this.rng, stop: 0.95, free: (k) => !mine.has(k) });
      if (b && b.short < 1e-4 && b.s <= 1) { on = { ...s, out: s.out }; break; }
    }
    limb.held = on ?? held ?? null;
    limb.out = limb.held?.out ?? 0;
    const good = limb.held ? list.filter((s) => s.load.share <= 1 && s.out > 0.5 * limb.held.out) : [], low = good.length ? max(0, min(...good.map((s) => s.x[2]))) : 0, high = good.length ? max(...good.map((s) => s.x[2])) : 0;
    const L = far.load, name = (k) => body.names[k];
    if (dead.length && L.share === 9) return this.answer('cannot', `The ${name(L.k)} hangs loose: ${why.get(L.k) ?? 'nothing drives it'}, so the ${limb.name} drops.`, 1, 0, 'driven joints', { at: body.links[L.k].id, sure: 0.85, why: 'joint' });
    if (far.out < needs) return this.answer(far.out > 0 ? 'borderline' : 'cannot', far.out > 0 ? `The ${limb.name} gets no more than ${mm(far.out)} beyond its own body.` : `The ${limb.name} never gets beyond its own body: it ends ${mm(far.out)} inside.`, round(1000 * needs), round(1000 * far.out), 'mm beyond itself', { at: body.links[limb.root].id, sure: 0.75, why: 'room', out: far.out });
    if (!held || held.out < needs) return this.answer(verdictOf(max(1.001, min(...list.filter((s) => s.out > needs).map((s) => s.load.share)))), `The ${name(L.k)} needs ${num(L.T)} N m to hold the ${limb.name} out, its drive gives ${num(L.most)}.`, L.T, L.most, 'N m', { at: body.links[L.k].id, sure: 0.85, why: 'torque', out: 0 });
    if (!carries && this.standing && !on) return this.answer('borderline', `Holding the ${limb.name} out ${mm(at.out)} moves its weight ${sway.deep < 0 ? `${mm(sway.deep)} beyond its feet` : 'too far'}, and it tips.`, 0, round(1000 * sway.deep), 'mm inside its feet', { sure: 0.55, why: 'balance', out: at.out });
    const only = held.out < 0.8 * far.out ? ` Further out, up to ${mm(far.out)}, the ${name(L.k)} would need ${num(L.T)} N m and has ${num(L.most)}.` : '';
    return this.answer('can', `The ${limb.name} reaches ${mm(limb.out)} beyond its own body, from ${mm(low)} to ${mm(high)} up.${only}`, round(1000 * needs), round(1000 * limb.out), 'mm beyond itself', { sure: 0.8, why: 'room', out: limb.out, low, high, at: body.links[limb.root].id });
  }

  /** The hardest blow: run from one pose to another as hard as the motors can, and what the end of it weighs when it lands. */
  strike(limb) {
    const { body } = this, need = LANDS * body.M;
    if (limb.reachSays.verdict === 'cannot') return this.answer('cannot', limb.reachSays.why === 'room' ? `What cannot reach beyond its own body hits nothing.` : limb.reachSays.dangles ? `The ${limb.name} hits nothing by itself: what only dangles lands as hard as the rest of the machine throws it.` : `Without holding itself up the ${limb.name} hits nothing.`, limb.reachSays.needed, limb.reachSays.there, limb.reachSays.unit, { at: limb.reachSays.at, sure: limb.reachSays.sure, why: limb.reachSays.why });
    let best = { J: 0, v: 0, m: 0, z: body.middle[2], dir: [1, 0, 0] };
    for (const k of limb.links.filter((j) => body.type[j] === 'spin' && body.actOf.has(j))) {
      const l = body.links[k], act = body.actOf.get(k), w = min(body.rate(act, this.base.q), l.topRpm ? (l.topRpm * PI) / 30 : Infinity) * 0.9, I = max(l.axisInertia, 1e-9), J = 0.5 * I * w * w, torque = body.cap(act, this.base.q, 'move')[1];
      if (J > best.J) best = { J, v: w * max(l.radius, 0.001), m: I / max(l.radius, 1e-3) ** 2, z: this.base.z + body.at[k][2], dir: [1, 0, 0], spins: true, time: (I * w) / max(0.5 * torque, 1e-9), k };
    }
    const hits = best.J > 0 ? [best] : [];
    let above = 0;                                                                         // the lowest it gets at, when that is over a machine of its own size
    if (limb.joints.length) {
      const list = limb.poses.filter((s) => s.x[2] > 0), tall = max(...Array.from({ length: body.n }, (_, k) => k).filter((k) => body.mine[k] && !limb.links.includes(k)).map((k) => (this.standing?.P ?? new Pose(body, this.base)).highest(k))), all = list.filter((s) => s.out > 0.3 * max(limb.out, 0.02)), low = all.filter((s) => s.x[2] <= tall), near1 = low.length ? low : all, mid = (this.standing?.P ?? new Pose(body, this.base)).com[0], ahead = near1.filter((s) => s.x[0] > mid), ends = ahead.length > 4 ? ahead : near1, n = 90 * this.effort;
      if (!low.length && all.length) above = min(...all.map((s) => s.x[2]));
      // Springs are wound at the end of the way where they push hardest
      const springs = body.passive.filter((s) => limb.joints.includes(s.k) && Number.isFinite(body.hi[s.k])), wound = copy(this.base);
      for (const s of springs) wound.q[s.k] = [body.lo[s.k], body.hi[s.k]].reduce((a, b) => (abs(s.at(b)) > abs(s.at(a)) ? b : a));
      for (let i = 0; i < n && ends.length; i++) {
        const to = ends[floor(this.rng() * ends.length)], from = i % 2 ? list[floor(this.rng() * list.length)] : this.wound(limb, to);
        for (const sprung of springs.length ? [false, true] : [false]) {
          const hit = this.swing(limb, sprung ? wound : from.c, to, sprung);
          if (hit.J > 0) hits.push({ ...hit, sprung, z: to.x[2], from: sprung ? wound : from.c, to: to.c });
          if (hit.J > best.J) best = hits.at(-1);
        }
      }
    }
    // Its own blow pushes back on it, at the height where it lands. Is there one that counts and leaves it on its feet?
    if (this.standing) for (const h of hits) h.own = h.spins || !h.x ? { share: 0 } : this.kick(h, limb);
    const safe = 1 / (1 + BAND), counts = hits.filter((h) => h.J >= need * (1 + BAND)), stays = counts.filter((h) => h.own && h.own.share <= safe && !h.own.over);
    const hit = stays.length ? stays.reduce((a, b) => (b.J > a.J ? b : a)) : counts.length && this.standing ? counts.reduce((a, b) => (b.own.share + (b.own.over ? 1e3 : 0) < a.own.share + (a.own.over ? 1e3 : 0) ? b : a)) : best;
    limb.hit = hit;
    const share = need / max(hit.J, 1e-9), v = verdictOf(share), what = hit.spins ? `The ${body.names[hit.k]} carries ${num(hit.J)} J at its edge after ${num(hit.time)} s of spinning up` : `The ${limb.name}${hit.sprung ? ', thrown by its springs,' : ''} lands ${num(hit.J)} J, ${hit.m < body.M ? `${num(hit.m)} kg ` : ''}at ${num(hit.v)} m/s`;       // geared down hard, the rotor weighs more than the machine: no number for a reader
    if (v === 'cannot' || !this.standing) return this.answer(v, `${what}; against a machine of its own weight a blow counts from ${num(need)} J.`, need, hit.J, 'J', { sure: 0.7, why: 'energy', at: body.links[limb.root].id, v: hit.v, J: hit.J, hardest: best.J });
    if (hit.bare !== undefined && hit.bare < need / (1 + BAND)) return this.answer(v === 'can' ? 'borderline' : v, `${what}, but only ${num(hit.bare)} J of that are in the limb, the rest turns in its drive: more of a push than a blow, and ${num(need)} J count.`, need, hit.bare, 'J', { sure: 0.5, why: 'speed', at: body.links[limb.root].id, v: hit.v, J: hit.J, hardest: best.J });
    const own = hit.own ?? { share: 0 };
    if (own.over && own.share <= 1 + BAND) {
      const steps = this.ways?.some((w) => w.how === 'steps' && w.verdict !== 'cannot');
      return this.answer(steps ? 'borderline' : 'cannot', `${what}, but with the ${limb.name} out there its weight hangs ${mm(-own.at)} beyond what it stands on: it goes over after its own blow${steps ? ' unless it steps' : ''}.`, 0, round(1000 * own.at), 'mm inside its feet', { sure: 0.55, why: 'tips', at: body.links[limb.root].id, J: hit.J, v: hit.v, hardest: best.J });
    }
    if (own.share > safe && own.wheels) return this.answer(own.share > 1 + BAND ? 'cannot' : 'borderline', `${what}, but that throws its weight ${mm(own.has)} ${own.way}, and its wheels catch ${mm(own.need)}, leaning into it first.`, round(1000 * own.has), round(1000 * own.need), 'mm its wheels catch', { sure: 0.45, why: 'tips', at: body.links[limb.root].id, J: hit.J, v: hit.v, hardest: best.J });
    if (own.none) return this.answer('borderline', `${what}, but with that leg in the air it does not stay up: the blow has to land before it has fallen.`, need, hit.J, 'J', { sure: 0.4, why: 'tips', at: body.links[limb.root].id, J: hit.J, v: hit.v, hardest: best.J });
    if (own.share > safe) {
      const walks = this.ways?.some((w) => w.how === 'steps' && w.verdict !== 'cannot') || this.legs.length > 1;
      return this.answer(own.share > 1 + BAND && !walks ? 'cannot' : 'borderline', `${what}, but that throws it over ${own.way}: the push back is worth ${num(own.has)} J, and ${num(own.need)} J tip it${walks ? ' unless it leans into the blow or steps' : ''}.`, own.has, own.need, 'J to tip it', { sure: 0.5, why: 'tips', at: body.links[limb.root].id, J: hit.J, v: hit.v, hardest: best.J });
    }
    if (above && !hit.spins) return this.answer('borderline', `${what}, but only ${mm(above)} up and higher: that goes over the head of a machine as low as itself.`, round(1000 * (this.standing?.P.com[2] ?? 0)), round(1000 * above), 'mm up', { sure: 0.5, why: 'room', at: body.links[limb.root].id, v: hit.v, J: hit.J, hardest: best.J });
    return this.answer(v, `${what}, and ${num(need)} J count.`, need, hit.J, 'J', { sure: 0.7, why: 'energy', at: body.links[limb.root].id, v: hit.v, J: hit.J, hardest: best.J });
  }

  /** Back as far as it goes, every joint against the way it will swing. */
  wound(limb, to) {
    const { body, rng } = this, c = copy(to.c);
    for (const k of limb.joints) if (body.actOf.has(k) && rng() < 0.7) { const [lo, hi] = this.span(k); c.q[k] = rng() < 0.5 ? lo + 0.05 * (hi - lo) : hi - 0.05 * (hi - lo); }
    return { c };
  }

  /** sprung: a latch lets go and the springs alone throw it; the winch that wound them pays out. */
  swing(limb, from, to, sprung = false) {
    if (limb.links.some((k) => this.body.loop.has(k))) return this.swingTied(limb, from, to);
    const { body } = this, springs = (k, q) => body.passive.reduce((s, x) => (x.k === k ? s + x.at(q) : s), 0), joints = limb.joints.filter((k) => abs(to.c.q[k] - from.q[k]) > 0.02 && (sprung ? body.passive.some((x) => x.k === k) : body.actOf.has(k))), steps = 14;
    if (!joints.length) return { J: 0 };
    const u = joints.map((k) => to.c.q[k] - from.q[k]), slides = joints.map((k) => body.type[k] === 'slide'), c = copy(to.c);
    let s2 = 0, last = null;
    const clock = [0];                                                                   // s at each of the steps
    for (let i = 0; i < steps; i++) {
      joints.forEach((k, j) => { c.q[k] = from.q[k] + (u[j] * (i + 0.5)) / steps; });
      const P = new Pose(body, c), M = this.massOf(P, joints, !sprung), now = sqrt(s2);
      let push = Infinity, fast = Infinity, left = 1;
      // All drives of the limb hang on one pack: what they take together leaves each of them fewer volts
      for (let round = 0; round < 5; round++) {
        let watt = 0;
        const does = [];
        push = Infinity; fast = Infinity;
        joints.forEach((k, j) => {
          const act = sprung ? null : body.actOf.get(k), pull = springs(k, c.q[k]), [lo, hi] = act ? body.cap(act, c.q, 'move') : [0, 0], way = Math.sign(u[j]), rate = act ? body.rate(act, c.q) : Infinity, w = now * abs(u[j]);
          let share = 1;
          for (const x of act?.sources ?? []) if (x.amps) share = min(share, clamp(((left - (0.94 * w) / max(rate, 1e-9)) * x.volts) / (x.R * x.amps), 0, 1));
          let grav = 0;
          for (const l of body.below[k]) grav -= slides[j] ? body.mass[l] * G * P.a[k][2] : body.mass[l] * G * (P.a[k][0] * (P.coms[l][1] - P.o[k][1]) - P.a[k][1] * (P.coms[l][0] - P.o[k][0]));
          const own = way > 0 ? hi : -lo, force = own * share + way * (grav + pull), mass = way * M[j].reduce((s, m, a) => s + m * u[a], 0);
          if (mass > 1e-9) push = min(push, force / mass);
          fast = min(fast, rate / abs(u[j]));
          does.push({ act, own, mass, other: way * (grav + pull), turns: w / max(rate, 1e-9) });
        });
        if (!(body.packR > 0) || sprung) break;
        for (const { act, own, mass, other, turns } of does) for (const x of act?.sources ?? []) if (x.amps) { const I = x.amps * clamp((mass * max(push, 0) - other) / max(own, 1e-9), 0, 1); watt += I * (I * x.R + 0.94 * turns * x.volts); }
        const now2 = body.loaded(watt) / max(body.volts, 1e-9);
        if (abs(now2 - left) < 0.01) break;
        left = 0.5 * (left + now2);
      }
      s2 = clamp(s2 + (2 * push) / steps, 0, fast * fast);
      clock.push(clock.at(-1) + 2 / steps / max(now + sqrt(s2), 1e-6));
      last = { P, M };
      if (i < steps - 1 && s2 <= 0 && i > 1) return { J: 0 };
    }
    // What the end of it weighs in the direction it comes: from all joints together
    const x = last.P.world(limb.end, limb.tip), J = joints.map((k, j) => (slides[j] ? last.P.a[k] : cross(last.P.a[k], sub(x, last.P.o[k])))), s = sqrt(max(0, s2)), v = [0, 1, 2].map((i) => J.reduce((t, d, j) => t + d[i] * u[j] * s, 0)), speed = len(v);
    if (speed < 1e-3) return { J: 0 };
    const d = mul(v, 1 / speed), g = J.map((a) => dot(a, d)), y = gauss(last.M, g), m = 1 / max(g.reduce((t, a, j) => t + a * y[j], 0), 1e-9), whole = 0.5 * s * s * u.reduce((t, a, j) => t + a * last.M[j].reduce((q, b, i) => q + b * u[i], 0), 0);
    // How much of it sits in the limb, and not in the rotors behind its gears: only that comes in one blow
    const limbs = this.massOf(last.P, joints, false), own = 0.5 * s * s * u.reduce((t, a, j) => t + a * limbs[j].reduce((q, b, i) => q + b * u[i], 0), 0);
    return { J: min(0.5 * m * speed * speed, whole), v: speed, m, dir: d, x, bare: own, clock };
  }

  /** The same for a limb tied up in pins: its drives lead, the rest of it follows, and what they put in is what comes out. */
  swingTied(limb, from, to) {
    const { body } = this, leads = limb.joints.filter((k) => body.actOf.has(k)), all = limb.joints, steps = 14, way = [];
    for (let i = 0; i <= steps; i++) {
      const c = copy(way.at(-1) ?? to.c);
      for (const k of leads) c.q[k] = from.q[k] + ((to.c.q[k] - from.q[k]) * i) / steps;
      const g = close(body, c, limb.leads);
      if (!g) return { J: 0 };
      way.push(g);
    }
    const slides = all.map((k) => body.type[k] === 'slide');
    let E = 0, s = 0, last = null, u = null;
    for (let i = 0; i < steps; i++) {
      u = all.map((k) => (way[i + 1].q[k] - way[i].q[k]) * steps);
      const P = new Pose(body, way[i]), M = this.massOf(P, all), m = u.reduce((t, a, j) => t + a * M[j].reduce((q, b, x) => q + b * u[x], 0), 0);
      let fast = Infinity, work = 0;
      all.forEach((k, j) => {
        for (const l of body.below[k]) work -= (u[j] / steps) * body.mass[l] * G * (slides[j] ? P.a[k][2] : P.a[k][0] * (P.coms[l][1] - P.o[k][1]) - P.a[k][1] * (P.coms[l][0] - P.o[k][0]));
        const act = body.actOf.get(k);
        if (!act || abs(u[j]) < 1e-9) return;
        const [lo, hi] = body.cap(act, way[i].q, 'move'), rate = body.rate(act, way[i].q);
        work += (abs(u[j]) / steps) * (u[j] > 0 ? hi : -lo) * clamp(1 - (s * abs(u[j])) / max(rate, 1e-9), 0, 1) ** (act.sources[0].amps ? 1 : 0);
        fast = min(fast, rate / abs(u[j]));
      });
      E = max(0, E + work);
      if (m > 1e-12) { s = min(sqrt((2 * E) / m), fast); E = 0.5 * m * s * s; }
      last = { P, M };
    }
    const x = last.P.world(limb.end, limb.tip), v = [0, 0, 0];
    all.forEach((k, j) => { const d = slides[j] ? last.P.a[k] : cross(last.P.a[k], sub(x, last.P.o[k])); for (let i = 0; i < 3; i++) v[i] += d[i] * u[j] * s; });
    const speed = len(v);
    if (speed < 1e-3) return { J: 0 };
    const limbs = this.massOf(last.P, all, false);
    return { J: E, v: speed, m: (2 * E) / speed ** 2, dir: mul(v, 1 / speed), x, bare: 0.5 * s * s * u.reduce((t, a, j) => t + a * limbs[j].reduce((q, y, i) => q + y * u[i], 0), 0) };
  }

  massOf(P, joints, rotors = true) {
    const { body } = this;
    return joints.map((a, i) => joints.map((b, j) => {
      let m = i === j && rotors ? (body.actOf.get(a)?.sources.reduce((s, x) => s + (x.inertia ?? 0), 0) ?? 0) : 0;
      const top = body.under(a, b) ? a : body.under(b, a) ? b : null;
      if (top === null) return m;
      for (const l of body.below[top]) {
        const va = body.type[a] === 'slide' ? P.a[a] : cross(P.a[a], sub(P.coms[l], P.o[a])), vb = body.type[b] === 'slide' ? P.a[b] : cross(P.a[b], sub(P.coms[l], P.o[b]));
        m += body.mass[l] * dot(va, vb);
        if (body.type[a] === 'slide' || body.type[b] === 'slide') continue;
        const wa = turnBack(P.R[l], P.a[a]), wb = turnBack(P.R[l], P.a[b]), I = body.inertia[l];
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) m += wa[p] * I[3 * p + q] * wb[q];
      }
      return m;
    }));
  }

  /**
   * What a blow does to the machine that gave it. While the limb is thrown the rest is pushed the other way, the floor holds against that with no
   * more than the weight at its lever, and what the limb had is gone when it lands: so the machine is left with the push back of the blow less what
   * the floor held. Told about every edge of what it stands on: J it has to go over it against J that take it over.
   * One that stands on legs can lean into the blow first. at: how far its weight is inside its feet with the limb out there.
   */
  kick(hit, limb) {
    const { x, dir, to } = hit, { body } = this, b = this.without(limb);
    if (!b) return { share: 1e3, has: 0, need: 0, way: 'over', at: Infinity, over: false, none: true };
    // Balancing on wheels: they have to get back under it, and pull no harder than they grip. Leaning into it first doubles what it can take
    if (this.balances) {
      const w = (1.1 * hit.m * hit.v * abs(dir[0]) * x[2]) / (body.M * b.h * b.h * 1.25), off = w * sqrt(b.h / G) * b.h, pull = (this.ways?.find((o) => o.how === 'rolls')?.grip ?? 0) / (body.M * G), can = 2 * pull * b.h;
      return { share: off / max(can, 1e-9), has: off, need: can, way: dir[0] > 0 ? 'backwards' : 'forwards', at: Infinity, over: false, wheels: true };
    }
    // Nobody hits to the degree: up to ten higher or lower, and the worst of the three counts
    const flat = hypot(dir[0], dir[1]), dirs = flat < 1e-3 ? [dir] : [-0.17, 0, 0.17].map((e) => { const c = cos(e), t = sin(e); return [dir[0] * c - (dir[0] / flat) * dir[2] * t, dir[1] * c - (dir[1] / flat) * dir[2] * t, dir[2] * c + flat * t]; });
    const moved = b === this.standing ? [0, 0] : sub([...b.P.com], this.standing.P.com), on = [x[0] + moved[0], x[1] + moved[1], x[2]];                 // on one leg its weight is somewhere else
    const worst = dirs.map((d) => this.tips({ ...hit, x: on, dir: d }, b)).reduce((p, q) => (q.share > p.share ? q : p)), leans = b === this.standing && this.legs.length > 0 && !this.on.includes(0) && this.legs.some((l) => !l.rolls.length);
    const at = to ? inside(b.shape, new Pose(body, to).com.map((v, i) => v + (moved[i] ?? 0))).deep + (leans ? 0.7 * max(0, b.deep) : 0) : Infinity;
    return { ...worst, at, over: at < 0 };
  }

  /** What it stands on while this limb hits: a leg that kicks doesn't stand. null: it can't stand without it. */
  without(limb) {
    const b = this.standing;
    if (!limb || !b || !limb.links.some((k) => this.on.includes(k)) || limb.rolls?.length) return b;
    const l = this.lifted?.get(limb);
    // A mirrored leg: the pose is that of the other one
    if (l) return l.of ? { ...l, shape: l.shape.map(([p, q]) => [p, -q]).reverse(), P: { com: [l.P.com[0], -l.P.com[1], l.P.com[2]] } } : l;
    const on = this.on.filter((k) => !limb.links.includes(k)), rest = on.length ? this.stance(b.P, on) : null;
    return l === undefined && rest && rest.deep > 0 ? { ...rest, P: b.P } : null;
  }

  tips({ m, v, x, dir, clock }, b = this.standing) {
    const { body } = this, C = b.P.com, h = b.h, W = body.M * G, J = mul(dir, -1.1 * m * v), leans = b === this.standing && this.legs.length > 0 && !this.on.includes(0) && this.legs.some((l) => !l.rolls.length), n = b.shape.length, mid = mul(b.shape.reduce((s, q) => [s[0] + q[0], s[1] + q[1], 0], [0, 0, 0]), 1 / max(n, 1));
    let worst = { share: 0, has: 0, need: 0, way: '' };
    for (let i = 0; i < n && n > 1; i++) {
      const p = b.shape[i], q = b.shape[(i + 1) % n], l = hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 1e-3 * body.size) continue;
      let out = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
      if ((p[0] - mid[0]) * out[0] + (p[1] - mid[1]) * out[1] < 0) out = [-out[0], -out[1]];
      const far = max(...b.shape.map((e) => (C[0] - e[0]) * out[0] + (C[1] - e[1]) * out[1])), d = max(0, (p[0] - C[0]) * out[0] + (p[1] - C[1]) * out[1]) + (leans ? 0.7 * max(0, far) : 0);
      const L = dot(cross(sub(x, [p[0], p[1], 0]), J), [-out[1], out[0], 0]) - W * d * (clock?.at(-1) ?? 0.05);
      if (L <= 0) continue;
      const I = body.M * (h * h + d * d) * 1.25, has = (L * L) / (2 * I), need = W * (hypot(h, d) - h), share = has / max(need, 1e-9);
      if (share > worst.share) worst = { share, has, need, way: abs(out[0]) > abs(out[1]) ? (out[0] < 0 ? 'backwards' : 'forwards') : 'sideways' };
    }
    return worst;
  }

  // ---------------------------------------------------------------- getting up

  up() {
    const { body, rng } = this, home = this.standing?.c ?? this.base, set = new Set(this.on), L = body.size;
    const upright = (c) => c.R[8], tall = 0.8 * this.heightOf(home);
    // Up is: upright, its weight as high as when it stands, and its trunk off the floor if it stands that way
    const isUp = (s) => upright(s.c) > cos(30 * DEG) && (set.has(0) || !s.on.includes(0)) && this.heightOf(s.c) > tall;
    const starts = [];
    for (const [name, a, x] of [['on its back', [0, 1, 0], -PI / 2], ['on its front', [0, 1, 0], PI / 2], ['on its left side', [1, 0, 0], -PI / 2], ['on its right side', [1, 0, 0], PI / 2], ['on its head', [1, 0, 0], PI]]) {
      const c = copy(home), R = rot(a, x);
      c.R = R;
      const s = settle(body, c);
      if (isUp(s)) continue;
      // A machine that is the same on both sides gets up from the right as it does from the left
      if (name === 'on its right side' && starts.some((o) => o.name === 'on its left side') && this.even()) continue;
      const same = starts.find((o) => len(sub([o.c.R[6], o.c.R[7], o.c.R[8]], [s.c.R[6], s.c.R[7], s.c.R[8]])) < 0.15);
      if (!same) starts.push({ name, ...s });
    }
    if (!starts.length) return this.answer('can', 'However it falls, it rolls back on to what it stands on by itself.', 0, 0, 'degrees', { sure: 0.7, why: 'shape' });
    const joints = body.bend.filter((k) => body.actOf.has(k) && Number.isFinite(body.hi[k]));
    this.movers = new Set(body.bend.filter((k) => body.actOf.has(k)));
    void L; void rng;
    // Upside down on wheels that still reach the floor it drives on: that way of lying is no fall
    const over = (s) => s.c.R[8] < -0.8 && s.on.some((k) => this.rolling.includes(k) && body.actOf.has(k)), falls = starts.filter((s) => !over(s)), also = falls.length < starts.length ? ' Upside down it drives on, its wheels reach the floor there too.' : '';
    if (!falls.length) return this.answer('can', `However it falls, it lands on its wheels.${also}`, 0, 0, 'degrees', { sure: 0.7, why: 'shape' });
    if (!joints.length) return this.answer('cannot', `Nothing it has can push it back up when it lies ${falls[0].name}.${also}`, 1, 0, 'joints that push', { sure: 0.85, why: 'nothing' });
    const results = this.ups = this.risings(falls, home, joints, isUp), bad = results.filter((r) => !r.done || r.share > 1 / (1 + BAND)).sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (b.share ?? 0) - (a.share ?? 0));
    if (!bad.length) { const w = results.reduce((a, b) => (b.share > a.share ? b : a)); return this.answer('can', `From ${and(falls.map((s) => s.name.replace('on ', '')))} there is a way up${w.T ? `; the ${this.joint(w.T)} works hardest at it, ${num(w.T.share * w.T.most)} of ${num(w.T.most)} ${this.unitOf(w.T)}` : ''}.${also}`, w.T ? w.T.share * w.T.most : 0, w.T?.most ?? 0, 'N m', { sure: 0.55, why: 'torque', at: this.idOf(w.T) }); }
    const w = bad[0], name = w.s.name;
    if (w.done) return this.answer(verdictOf(w.share), `${this.sayTorque(w.T, w.share, `to get it up when it lies ${name}`)}${also}`, w.share * w.T.most, w.T.most, this.unitOf(w.T), { sure: 0.5, why: 'torque', at: this.idOf(w.T) });
    // A way that was not found is no proof that there is none: said as what it is, and not surer than that
    const got = round(Math.acos(clamp(w.high?.c.R[8] ?? -1, -1, 1)) / DEG), some = results.filter((r) => r.done).map((r) => r.s.name.replace('on ', '')), but = `${some.length ? ` From ${and(some)} it gets up.` : ''}${also}`, sure = joints.length < 3 ? 0.7 : 0.4;
    if (got > 30) return this.answer('cannot', `No way up was found from lying ${name}: the best try ends ${got} degrees from upright.${but}`, 30, got, 'degrees from upright', { sure, why: 'room', high: got, open: joints.length > 2 });
    const h = this.heightOf(w.high.c), full = this.heightOf(home);
    if (h > tall) return this.answer('cannot', `No way up was found from lying ${name}: the best try ends upright, but with its trunk on the floor and not on ${this.rolling.length ? 'its wheels' : 'its feet'}.${but}`, 0, 1, 'trunks on the floor', { sure, why: 'room', high: got, open: joints.length > 2 });
    return this.answer('cannot', `No way up was found from lying ${name}: the best try ends sitting, with its weight ${mm(h)} up, and standing it is ${mm(full)} up.${but}`, round(1000 * tall), round(1000 * h), 'mm its weight has to come up', { sure, why: 'room', high: got, open: joints.length > 2 });
  }

  /**
   * From every side. Whoever knows a way from its back only has to get on to its back: a way that was found helps the other sides. And a search that
   * goes by luck gets two more chances where it came as far as sitting or found a way from another side.
   */
  risings(falls, home, joints, isUp) {
    const out = falls.map((s) => ({ s, ...this.rise(s, home, joints, isUp) })), good = (r) => r.done && r.share <= 0.87, told = new Set();
    this.known = [];
    for (let round = 0; round < 3; round++) {
      for (let more = true; more;) {
        more = false;
        for (const r of out) if (r.done && !told.has(r)) {
          told.add(r); more = true;
          const row = [];
          for (let x = r.end; x; x = x.before) row.unshift(x);
          let up = null;
          for (const x of row.reverse()) { up = { c: x.c, on: x.on, tall: this.heightOf(x.c), up }; this.known.push(up); }
        }
        if (more) for (const r of out) if (!r.done) { const end = this.joinUp(r.lying, home, joints, isUp, true); if (end) Object.assign(r, { done: true, share: end.share, T: end.T, end }); }
      }
      if (round === 2 || out.every(good) || !out.some((r) => r.done || acosDeg(r.high?.c.R[8]) < 30)) break;
      this.sunk = undefined;
      for (const r of out) if (!good(r)) { const n = this.rise(r.s, home, joints, isUp); if (n.done && (!r.done || n.share < r.share)) Object.assign(r, n); else r.lying.push(...n.lying); }
    }
    return out;
  }

  /** The deepest squat it holds: the last thing before standing on every way up. */
  squat() {
    if (this.low !== undefined) return this.low;
    const { body } = this, home = this.standing?.c;
    if (!home) return (this.low = null);
    const worth = (P, limit) => { const r = this.stance(P, this.on, { limit: limit + 2 }); return r && { ...r, value: 100 * r.short + 3 * max(0, r.s - 0.87) + (r.deep < r.need ? 1 : 0) + (r.deep < 0 ? 50 : 0) + P.com[2] / body.size }; };
    const b = seek(body, [home], this.feet, worth, { tries: 90 * this.effort, rng: this.rng, stop: 0 });
    return (this.low = b && b.deep > 0 && b.s < 1 && b.short < 1e-3 ? b.c : null);
  }

  heightOf(c) { return new Pose(this.body, c).com[2]; }

  even() { return this.limbs.every((l) => abs(l.shoulder[1]) < 0.02 * this.body.size || this.limbs.some((o) => o !== l && o.joints.length === l.joints.length && this.alike(o, l))); }

  /** Moves limbs one pose after another and lets the machine roll as its weight wants: is there a row of poses that ends on its feet? */
  rise(start, home, joints, isUp) {
    const { body, rng } = this;
    const worth = (s) => s.c.R[8] + 0.5 * (this.heightOf(s.c) / body.size) - 0.15 * max(0, s.share - 1);
    // How far it came: by its lean while it lies, by the height of its weight once it is upright
    const full = this.heightOf(home), came = (s) => (s.c.R[8] < cos(30 * DEG) ? s.c.R[8] - 1 : this.heightOf(s.c) / full), low = this.squat()?.q ?? home.q;
    let beam = [{ ...start, share: 0, T: null, way: 0 }], high = null, best = null;
    const lying = [...beam];
    const targets = () => this.angles(joints, home, low);
    const depth = 6, wide = 5, kids = floor(18 * this.effort), far = (a, b) => len(sub([a.c.R[6], a.c.R[7], a.c.R[8]], [b.c.R[6], b.c.R[7], b.c.R[8]])) > 0.08 || a.on.join() !== b.on.join();
    for (let d = 0; d < depth && !(best && best.share <= 0.87); d++) {
      const next = [];
      for (const s of beam) for (let i = 0; i < kids; i++) {
        const to = i === 0 ? Float64Array.from(home.q) : i === 1 ? Float64Array.from(low) : targets();
        for (let k = 0; k < to.length; k++) if (Number.isNaN(to[k])) to[k] = s.c.q[k];
        next.push(this.roll(s, to));
      }
      // The most upright first: only for those the forces are worked out
      next.sort((a, b) => (isUp(b) ? 10 : 0) + worth(b) - (isUp(a) ? 10 : 0) - worth(a));
      const kept = [];
      let weighed = 0;
      for (const s of next) {
        if (kept.length >= wide || weighed > 40) break;
        if (!kept.every((o) => far(o, s))) continue;
        weighed++;
        if (!this.bears(s)) continue;
        if (!high || came(s) > came(high)) high = s;
        if (!isUp(s)) { kept.push(s); continue; }
        // Found in five steps a move. Does it still get there when it goes slowly, and when it lies a little differently at every step?
        const slow = [];
        for (const shake of [0, 0.03]) { const x = this.again(s, shake); if (!x || !isUp(x) || !this.bears(x)) break; slow.push(x); }
        if (slow.length < 2) { kept.push(s); continue; }
        const way = slow[0];
        way.h0 = this.heightOf(way.c);
        if (!best || way.share < best.share) best = way;
        if (best.share <= 0.87) break;
      }
      if (!kept.length) break;
      lying.push(...kept);
      beam = kept;
    }
    if (!best && this.standing) best = this.joinUp(lying, home, joints, isUp);
    return best ? { done: true, share: best.share, T: best.T, end: best, lying } : { done: false, high: high ?? start, lying };
  }

  /** Angles to try next: home, the squat, one limb somewhere else, or all of them, the left as the right more often than not. NaN: stays as it is. */
  angles(joints, home, low) {
    const c = Float64Array.from(home.q), { body, rng } = this, u = rng();
    if (u < 0.1) return c;
    if (u < 0.2) return Float64Array.from(low);
    const pick = u < 0.5 ? null : this.limbs[floor(rng() * this.limbs.length)], side = rng() < 0.6, vals = new Map();
    for (const k of joints) {
      if (pick && !pick.joints.includes(k)) { c[k] = NaN; continue; }
      const [lo, hi] = [max(body.lo[k], -PI), min(body.hi[k], PI)], twin = side ? joints.find((j) => vals.has(j) && abs(body.at[j][1] + body.at[k][1]) < 0.01 * body.size && abs(body.at[j][0] - body.at[k][0]) < 0.01 * body.size && abs(body.at[j][2] - body.at[k][2]) < 0.01 * body.size && abs(body.axis[j][1]) > 0.7) : undefined;
      const v = twin !== undefined ? vals.get(twin) : rng() < 0.25 ? 0 : rng() < 0.3 ? (rng() < 0.5 ? 0 : 1) : rng();
      vals.set(k, v);
      c[k] = lo + v * (hi - lo);
    }
    return c;
  }

  /**
   * The same way walked from its end: from standing down, and only by moves that can be taken back. What lies still in every pose and comes back to where
   * it was when its joints come back is a way up as much as a way down. A list of poses; each knows the one above it.
   */
  sinks(home, joints) {
    if (this.sunk) return this.sunk;
    const { body, rng } = this, low = this.squat()?.q ?? home.q, dir = (s) => [s.c.R[6], s.c.R[7], s.c.R[8]], top = { ...settle(body, copy(home), { rough: true }), share: 0, T: null, way: 0, up: null, tall: this.heightOf(home) }, all = [top];
    const near = (a, b, by) => len(sub(dir(a), dir(b))) < by && abs(a.tall - b.tall) < 0.4 * by * body.size;
    // Joints that move together: the left with the right one, or each by itself
    const pairs = joints.map((k) => [k, joints.find((j) => j !== k && abs(body.at[j][1] + body.at[k][1]) < 0.01 * body.size && abs(body.at[j][0] - body.at[k][0]) < 0.01 * body.size && abs(body.at[j][2] - body.at[k][2]) < 0.01 * body.size)]);
    for (let i = 0; i < 2400 * this.effort; i++) {
      // From one of the lowest so far, or from anywhere
      if (i % 40 === 0) { const lean = 0.3 * body.size * ((i / 40) % 2), low = (x) => x.tall + lean * x.c.R[8]; all.sort((a, b) => low(a) - low(b)); }      // lowest, or lowest and most over: both ways down
      const s = all[floor(rng() * (rng() < 0.7 ? min(all.length, 10) : all.length))], to = Float64Array.from(i === 0 ? low : s.c.q), both = rng() < 0.7, limb = rng() < 0.6 ? this.limbs[floor(rng() * this.limbs.length)] : null, from = pairs.filter(([k]) => !limb || limb.joints.includes(k));
      if (i && !from.length) continue;
      for (let h = i ? 1 + floor(rng() * 3) : 0; h > 0; h--) {
        const [k, twin] = from[floor(rng() * from.length)], step = (rng() + rng() - 1) * (rng() < 0.3 ? 2 : 0.7), set = (j, v) => { to[j] = clamp(v, max(body.lo[j], -PI), min(body.hi[j], PI)); };
        set(k, to[k] + step);
        // Mirrored: about the axis across the same way, about the others the other way round
        if (both && twin !== undefined) set(twin, s.c.q[twin] + (to[k] - s.c.q[k]) * (Math.sign(body.axis[k][1] * body.axis[twin][1]) || -Math.sign(body.axis[k][0] * body.axis[twin][0] + body.axis[k][2] * body.axis[twin][2]) || 1));
      }
      const x = this.roll(s, to, i ? 2 : 5);
      x.tall = this.heightOf(x.c);
      if (x.tall > s.tall + 0.02 * body.size && rng() < 0.8) continue;
      const back = this.roll({ ...x, share: 0 }, s.c.q, i ? 2 : 5);
      back.tall = this.heightOf(back.c);
      if (!near(back, s, 0.12)) continue;
      x.up = s;
      if (all.every((o) => !near(o, x, 0.05) || o.on.join() !== x.on.join())) all.push(x);
    }
    return (this.sunk = all.filter((x) => x.up).sort((a, b) => a.tall - b.tall));
  }

  /** From poses it can lie in to one of those that lead up: does it get on to that row, and to its end? */
  joinUp(lying, home, joints, isUp, known = false) {
    const { body } = this, dir = (s) => [s.c.R[6], s.c.R[7], s.c.R[8]], pairs = [];
    for (const s of lying) for (const n of [...(this.known ?? []), ...(known ? [] : this.sinks(home, joints))]) { const turn = len(sub(dir(s), dir(n))); if (turn < 0.7) pairs.push({ s, n, bad: turn + 2 * abs(this.heightOf(s.c) - n.tall) / body.size }); }
    pairs.sort((a, b) => a.bad - b.bad);
    let best = null;
    for (const { s, n } of pairs.slice(0, floor(60 * this.effort))) {
      let x = this.roll(s, n.c.q);
      if (len(sub(dir(x), dir(n))) > 0.2) continue;
      for (let m = n.up; m; m = m.up) x = this.roll(x, m.c.q);
      if (!isUp(x)) continue;
      const slow = [];
      for (const shake of [0, 0.03]) { const y = this.again(x, shake); if (!y || !isUp(y) || !this.follows(y)) break; slow.push(y); }
      if (slow.length < 2) continue;
      slow[0].h0 = this.heightOf(slow[0].c);
      if (!best || slow[0].share < best.share) best = slow[0];
      if (best.share <= 0.87) break;
    }
    return best;
  }

  /** Is it carried in every pose of the whole row? */
  follows(s) { let share = 0, T = null; for (let x = s; x.before; x = x.before) { x.share = 0; if (!this.bears(x)) return false; if (x.share > share) { share = x.share; T = x.T; } } s.share = share; s.T = T; return true; }

  /** From one lying pose to other angles in small steps, lying still in each of them: where does it end? */
  roll(s, to, steps = 5, shake = 0, sure = false) {
    const { body, rng } = this, path = [];
    let now = s, luck = false;
    for (let i = 1; i <= steps; i++) {
      const c = copy(now.c);
      for (let k = 0; k < c.q.length; k++) c.q[k] = s.c.q[k] + ((to[k] - s.c.q[k]) * i) / steps;
      if (shake) { const a = 2 * PI * rng(); c.R = matMul(about([cos(a), sin(a), 0], shake * rng()), c.R); }
      const shut = close(body, c, this.movers);
      if (!shut) return { ...s, c: s.c, path: Array(steps).fill(s), to, before: s };
      now = settle(body, shut, { most: 14, rough: true });
      path.push(now);
      // It topples over there. On to the same side every time, or on to another when it lies a hair differently? The engine showed it: a crawler
      // on its front fell to the other side of an edge than here, and lay on its back ever after
      if (sure && now.rolled > 0.35) for (let t = 0; t < 6 && !luck; t++) {
        const e = copy(shut), a = 2 * PI * rng();
        e.R = matMul(about([cos(a), sin(a), 0], 0.05 * (0.3 + 0.7 * rng())), e.R);
        const other = settle(body, e, { most: 14, rough: true }).c.R;
        luck = len(sub([other[6], other[7], other[8]], [now.c.R[6], now.c.R[7], now.c.R[8]])) > 0.25;
      }
      if (luck) break;
    }
    return { ...now, to, path, before: s, share: s.share, T: s.T, way: s.way + 1, luck };
  }

  /** The same row of poses again, in small steps. null: it topples on the way, and on to which side is luck. */
  again(s, shake) {
    const row = [];
    for (let x = s; x.before; x = x.before) row.unshift(x);
    let now = { ...row[0].before, share: 0, T: null, way: 0 };
    for (const x of row) {
      now = this.roll(now, x.to, 20, shake, !shake);
      if (now.luck) return null;
    }
    return now;
  }

  /** Do its drives carry it all along that way? Keeps the hardest share. */
  bears(s) {
    const { body } = this, m = s.path.length;
    for (const i of m > 5 ? [3, 7, 11, 15, 19] : [1, 3, 4]) {
      const n = s.path[i], P = new Pose(body, n.c), r = balance(body, P, { on: n.on, wide: 4 });
      if (r.short <= 0.03 && r.s > s.share) { const T = this.decider(r); s.share = r.s; if (T) s.T = { ...T, share: r.s }; }
      if (s.share > 1 + 2 * BAND) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- the whole fight

  last() {
    const { body } = this, b = this.standing;
    if (!b) return this.answer('cannot', 'It has to stand before it can last.', null, null, '', { sure: 0.6, why: 'stand' });
    // Heat: what a winding takes for two minutes on end, not for a push
    const stays = (s) => { if (!s.amps || !s.heatJ) return Infinity; const watt = s.heatJ * 0.9 / (s.cools * (1 - Math.exp(-FIGHT / s.cools))); return s.most * min(1, sqrt(watt / (s.R * 1.25)) / s.amps); };
    const own = (act, [lo, hi]) => { let k = 1; for (const s of act.sources) if (Number.isFinite(stays(s)) && s.most > 0 && !s.self) k = min(k, stays(s) / s.most); return [lo * k, hi * k]; };
    const hot = balance(body, b.P, { on: this.on, own }), walks = this.ways?.some((w) => w.how === 'steps' && w.verdict !== 'cannot') ? [...(this.lifted?.values() ?? [])].filter(Boolean) : [];
    let T = this.decider(hot), heat = hot.short > 1e-3 ? 0 : hot.s;
    // Half the fight it stands, half it walks, each leg in turn: what warms a winding is the mean of the squares
    if (walks.length) {
      const poses = [{ part: 0.5, r: hot }], known = new Map();
      for (const [leg, w] of this.lifted) {
        if (!w) continue;
        const air = w.of ?? leg;
        if (!known.has(air)) known.set(air, balance(body, w.P, { on: this.on.filter((k) => !air.links.includes(k)), own }));
        // A mirrored leg: what one side carries there, the other side carries here
        poses.push({ part: 0.5 / walks.length, r: known.get(air), swap: w.of ? [...air.joints.map((k, i) => [k, leg.joints[i]]), ...leg.joints.map((k, i) => [k, air.joints[i]])] : [] });
      }
      const shareOf = ({ r, swap = [] }, act) => { const k = act.joints[0].k, at = swap.find(([x]) => x === k)?.[1] ?? k; return r.T.find((x) => x.act.joints[0].k === at)?.share ?? 0; };
      for (const act of body.acts) {
        const mean = sqrt(poses.reduce((s, p) => s + p.part * shareOf(p, act) ** 2, 0));
        if (mean > heat) { heat = mean; T = poses.map((p) => p.r.T.find((x) => x.act === act)).find(Boolean) ?? T; }
      }
    }
    const lost = (r) => r.T.reduce((sum, t) => sum + t.act.sources.reduce((q, s) => q + (s.amps && !s.self ? (min(1.2, t.share) * s.amps) ** 2 * s.R : 0), 0), 0);
    const still = lost(b), step = this.legs.length && this.ways?.some((w) => w.how === 'steps' && w.verdict !== 'cannot') ? max(still, ...[...this.lifted.values()].filter(Boolean).map(lost)) : still, speed = this.ways?.find((w) => w.verdict !== 'cannot')?.speed ?? 0;
    const blows = Object.values(this.blows ?? {}).filter((x) => x.verdict !== 'cannot'), blow = blows.length ? max(...blows.map((x) => x.J ?? x.there ?? 0)) : 0;
    // Half the time it moves, half it stands, and every three seconds it strikes
    const J = 60 * still + 60 * (step + 0.25 * body.M * G * speed / 0.6) + (40 * blow) / 0.35 + 120 * 0.8 * body.acts.filter((a) => a.sources.some((s) => s.amps)).length, Wh = J / 3600, usesPack = body.acts.some((a) => a.sources.some((s) => s.amps)), empty = usesPack ? Wh / max(0.9 * body.Wh, 1e-9) : 0;
    if (heat > 1 / (1 + BAND) && heat >= empty) return this.answer(verdictOf(heat), `Two minutes on its feet heat the ${this.joint(T)}: it needs ${num(heat * T.most)} N m all the time, and its winding takes ${num(T.most)} that long.`, heat * T.most, T.most, 'N m for 120 s', { at: this.idOf(T), sure: 0.75, why: 'heat' });
    // All windings at once, in the hardest pose it stands or steps in, through the pack: W / V
    const amps = body.volts > 0 ? max(still, step) / body.volts : 0;
    if (usesPack && amps > body.packA / (1 + BAND)) return this.answer(verdictOf(amps / body.packA), `Holding itself up takes ${num(amps)} A, and its battery gives ${num(body.packA)}.`, amps, body.packA, 'A', { sure: 0.6, why: 'battery' });
    if (usesPack && empty > 1 / (1 + BAND)) return this.answer(verdictOf(empty), `Two minutes take about ${num(Wh)} Wh, and its battery holds ${num(0.9 * body.Wh)}.`, Wh, 0.9 * body.Wh, 'Wh', { sure: 0.6, why: 'battery' });
    const oil = body.oil, fuel = this.fuel();
    if (oil.pumps.length && fuel.need > 0 && fuel.need > fuel.has / (1 + BAND)) return this.answer(verdictOf(fuel.need / max(fuel.has, 1e-6)), `Its engine burns ${num(fuel.need)} l in two minutes, and there are ${num(fuel.has)} l in the tank.`, fuel.need, fuel.has, 'l', { sure: 0.6, why: 'fuel' });
    if (usesPack) return this.answer('can', `Two minutes take about ${num(Wh)} of its ${num(0.9 * body.Wh)} Wh${T && T.share > 0.05 ? `, and the hardest worked winding, at the ${this.joint(T)}, is at ${round(100 * heat)}% of the torque it can keep up` : ''}.`, Wh, 0.9 * body.Wh, 'Wh', { sure: 0.65, why: 'battery' });
    if (fuel.need > 0) return this.answer('can', `Its engine burns ${num(fuel.need)} of ${num(fuel.has)} l in two minutes.`, fuel.need, fuel.has, 'l', { sure: 0.6, why: 'fuel' });
    return this.answer('can', 'Nothing in it runs hot or empty in two minutes.', 0, 1, '', { sure: 0.5, why: 'battery' });
  }

  fuel() {
    const { body } = this, engines = body.items.filter((i) => i.spec?.group === 'engine'), tanks = body.items.filter((i) => i.spec?.group === 'fuel');
    const W = engines.reduce((s, e) => s + max(...(e.spec.curve ?? [[3000, 80]]).map(([n, T]) => (n * T) / 9.549)), 0);
    return { need: (0.5 * W * FIGHT) / 0.38 / 43e6 / 0.75, has: tanks.reduce((s, t) => s + (t.spec.filled ?? t.spec.litres ?? 0), 0) };
  }

  // ---------------------------------------------------------------- leads over joints

  /** Leads and hoses that are shorter than the way their ends go apart. */
  leads() {
    const { body } = this, out = [];
    for (const w of this.across()) for (const k of w.between) {
      const worst = [body.lo[k], body.hi[k]].map((v) => { const c = drawn(body); c.q[k] = v; const P = new Pose(body, c); return { v, gap: len(sub(P.world(w.a, w.p), P.world(w.b, w.q))) }; }).reduce((x, y) => (y.gap > x.gap ? y : x));
      if (worst.gap > w.length + 0.002) out.push({ id: w.id, k, gap: worst.gap, has: w.length, say: `${w.id} is ${mm(w.length)} long and has to span ${mm(worst.gap)} when the ${body.names[k]} is at ${round(worst.v / DEG)} degrees.` });
    }
    return out;
  }

  // ---------------------------------------------------------------- all of it

  all() {
    const { body } = this, stand = this.stand(), move = this.move(), turnsRound = this.turns(), limbs = {};
    this.blows = {};
    for (const l of this.limbs) {
      if (l.rolls.length && !l.tools.length) continue;
      // Legs that go round on cranks are nobody's hands: nothing to aim, so no answer
      if (!l.tools.length && l.joints.some((k) => body.loop.has(k)) && l.joints.every((k) => body.loop.has(k) || !body.actOf.has(k))) continue;
      l.reachSays = this.reach(l);
      limbs[l.id] = { name: l.name, carries: this.legs.includes(l), reach: l.reachSays };
      limbs[l.id].strike = this.blows[l.id] = this.strike(l);
      if (l.tools.length || l.joints.length) limbs[l.id].joints = l.joints.map((k) => body.links[k].id);
    }
    const up = this.brief ? null : this.up(), last = this.last(), notes = [];
    for (const l of body.lacks) notes.push(`Nothing moves the ${body.names[l.k]}: ${l.why}.`);
    for (const k of body.bend) if (!body.actOf.has(k) && !body.loop.has(k) && !body.passive.some((s) => s.k === k) && !body.lacks.some((l) => l.k === k)) notes.push(`The ${body.names[k]} hangs on a hinge that nothing drives: it swings loose.`);
    for (const m of body.robot.mechanisms ?? []) if (m.dof === 0) notes.push(`${and(m.names)} are locked solid by ${and(m.pins)}.`);
    notes.push(...this.leads().map((l) => l.say));
    const every = [stand, move, turnsRound, ...(up ? [up] : []), last, ...Object.values(limbs).flatMap((l) => [l.reach, l.strike])], tally = { can: 0, borderline: 0, cannot: 0, open: 0 };            // open: of the cannots, those where a search found nothing, which proves nothing
    for (const a of every) { tally[a.verdict]++; if (a.open) tally.open++; }
    const says = [stand, move, turnsRound, up, last].filter((a) => a && a.verdict !== 'can').map((a) => a.say);
    return { name: body.robot.name, kg: Number(body.M.toFixed(2)), high: Number((this.standing?.h ?? body.middle[2]).toFixed(3)), stand, move, turn: turnsRound, up, last, limbs, says: [...new Set(says)], tally, notes };
  }
}

const floor = Math.floor, acosDeg = (x) => Math.acos(clamp(x ?? -1, -1, 1)) / DEG;
function rot([x, y, z], a) {
  const c = cos(a), s = sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}

function gauss(M, b) {
  const n = b.length, A = M.map((r, i) => [...r, b[i]]);
  for (let k = 0; k < n; k++) for (let i = k + 1; i < n; i++) { const f = A[i][k] / (A[k][k] || 1e-12); for (let j = k; j <= n; j++) A[i][j] -= f * A[k][j]; }
  const y = new Array(n).fill(0);
  for (let k = n - 1; k >= 0; k--) { let s = A[k][n]; for (let j = k + 1; j < n; j++) s -= A[k][j] * y[j]; y[k] = s / (A[k][k] || 1e-12); }
  return y;
}
void turn;
