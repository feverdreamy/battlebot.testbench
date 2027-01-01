// The film of two mechs, cut the way a fight is cut: from near and low, on what happens, and into the pilot between two blows.
//
//   const close = new Close(track, film, { size, fighters, eyes })     film: show/shots.js, for the wide pictures. eyes: whoever drives from beside the box, [x, y, z] each, or null; there(side): is that one there yet
//   close.work(t, ms)     plans on for so many ms, until it is AHEAD s before the picture. What is needed at once is worked out at once, however long it takes
//   close.at(t)           → { tier, who, t0, t1, path, ride } or null: then the film of show/shots.js has the picture (the first seconds, and a tape that ends too soon)
//   shot.path.at(t, out)  → out.from, out.to, out.fov, out.focus as show/operator.js gives them. shot.ride: a camera bolted into a cab (show/riding.js), it has no path
//   close.jump()          the tape was cut back or the window has changed: what lies ahead is planned anew
//
// One shot follows the other from the bell on, each worked out from what the tape says about its seconds, never from the pictures drawn: a slow computer sees the same cuts.
//   hit     a blow, a part that tears off: the lens stands beside the place before it happens, sees the wind up, and holds on to it afterwards
//   fall    somebody goes over: whole in the picture, from where it comes down
//   rise    somebody who lies there gets up, or tries to: whole in the picture until it stands
//   low     at the feet of one of them, looking up along its legs         over    behind the shoulder of one of them, at the other
//   track   beside what carries it, while it pushes and walks             arm     what moves most, as large as the picture
//   pilot   small: the robot in front and whoever makes its movements behind it, in one picture          glove   small: only the pilot, a second, before a blow or after it
//   cab     large: the pilot at its levers, a second before a blow and the second after one               wide    where the two stand
// A blow is never cut away from: no shot ends in the 0.9 s before one that counts nor in the second after it.
import { blowOf } from '../../sim/scale.js';
import { followed } from './operator.js';
import { FILM } from './lamps.js';
import { comesDown } from './falling.js';
import { STEP, clamp } from './track.js';

const { hypot, atan2, sin, cos, tan, atan, abs, PI, min, max } = Math, DEG = PI / 180, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, lerp = (a, b, k) => a + (b - a) * k;
const AHEAD = 9, KNOWN = 5, SHORT = 1.3;                                  // s that are planned before they are seen; s of tape that have to lie behind a cut, and how many are enough when the tape is not worked out further and the shot is over
// pre: s before a blow in which the lens already stands there, hold: s it stays afterwards, least … most: a shot between two blows, insert: a look at the pilot, first: when the film begins,
// margin: m from the glass, clear: m that nothing of a machine comes nearer, rest: s from one look at the pilot to the next, far: s from one wide picture to the next, z: m over the floor
const WAY = {
  large: { pre: 0.95, hold: 1.25, least: 1.7, usual: 2.9, most: 4.1, insert: 1.05, first: 1.5, margin: 0.55, clear: 0.62, rest: 5.5, far: 17, low: [0.28, 0.55], lens: [26, 62] },
  small: { pre: 0.92, hold: 1.05, least: 1.5, usual: 2.6, most: 3.7, insert: 0.75, first: 1.8, margin: 0.14, clear: 0.17, rest: 5.0, far: 15, low: [0.10, 0.20], lens: [22, 54] },
};

export class Close {
  constructor(track, film, { size = 'small', fighters = [], eyes = null, there = () => true } = {}) {
    Object.assign(this, { track, film, size, fighters, eyes, there, big: size === 'large', way: WAY[size] }); this.H = max(...track.machines.map((m) => m.tall)); this.felt = blowOf(min(...track.machines.map((m) => m.mass || 13.6)));
    this.shots = []; this.last = {}; this.turn = 0;
  }

  jump() { this.job = null; this.shots.length = 0; this.last = {}; this.turn = 0; this.moments = null; this.start = null; }
  // the tape was cut back to t: what was planned beyond it is gone
  cut(t) { this.job = null; this.worlds?.clear(); const k = this.shots.findIndex((s) => s.t1 > t - 1.5); if (k >= 0) { this.shots.length = k; this.last = {}; for (const s of this.shots) this.note(s); } this.moments = null; }

  get until() { return this.shots.at(-1)?.t1 ?? this.start ?? this.way.first; }
  // Somebody has jumped far in the fight: what lies between is not planned, that would take seconds. From near the bell on it is always the same film
  begin(t) { this.job = null; this.shots.length = 0; this.last = {}; this.turn = 0; this.start = t < this.way.first + 6 ? this.way.first : t; }

  work(t, ms = 1) {
    const { track } = this, end = performance.now() + ms; let hurry = false; track.read(); if (!track.pair) return;
    if (t >= this.way.first && (t > this.until + 6 || t < (this.shots[0]?.t0 ?? 0) - 1e-6)) this.begin(t);
    while (this.until < t + AHEAD) {
      const { value: s, done } = (this.job ??= this.next(this.until)).next(); if (done) { this.job = null; if (!s) { if (hurry || this.until > t + 0.25) return; hurry = true; this.job = this.next(this.until, SHORT); continue; } s.near = true; s.hand = this.hand(s); this.shots.push(s); this.note(s); }
      if (performance.now() > end && this.until > t + 0.3) return;
    }
  }
  at(t) {
    if (!this.track.pair || t < this.way.first) return null; if (t >= this.until - 1e-6 || t < (this.shots[0]?.t0 ?? 0) - 1e-6) this.work(t, 0);
    for (let k = this.shots.length - 1; k >= 0; k--) { const s = this.shots[k]; if (t >= s.t0 - 1e-6) return t < s.t1 ? s : null; } return null;
  }
  note(s) { this.last[s.tier] = s.t0; if (s.tier === 'pilot') this.last[`back ${s.who}`] = s.back; if (s.tier === 'cab' || s.tier === 'glove') this.last.inside = s.t1; else { this.last.shot = s; this.turn++; } this.last[`${s.tier} ${s.who}`] = s.t0; }

  // --- what happens ---------------------------------------------------------------------------------------------------------

  // blows that count, parts that come off, somebody who goes over: [{ kind, t0, t, t1, … }], blows that follow each other at once are one
  events() {
    const { track, felt } = this, key = `${track.blows.length} ${track.falls.length} ${track.losses.length} ${track.rises.length} ${track.rises.at(-1)?.t1}`; if (this.moments?.key === key) return this.moments; const list = [];
    for (const b of track.blows) if (b.by != null && b.on != null && b.by < 2 && b.on < 2 && b.J >= felt * 0.9 && !this.lies(b.on, b.t)) list.push({ kind: 'hit', t0: b.t, t: b.t, t1: b.t, by: b.by, on: b.on, at: b.at, J: b.J });
    for (const l of track.losses) if (l.body && l.items?.length && this.weight(l) > 0.004) list.push({ kind: 'off', t0: l.t, t: l.t, t1: l.t + 0.5, by: 1 - l.side, on: l.side, at: [...track.where(l.side, l.items[0], max(0, l.t - 0.02))], J: felt * 3, item: l.items[0] });
    list.sort((a, b) => a.t - b.t); const out = [];
    for (const m of list) { const was = out.at(-1); if (was && m.t - was.t1 < 1.0 && m.t1 - was.t0 < 3.2) { was.t1 = max(was.t1, m.t1); (was.all ??= [{ ...was }]).push(m); if (m.J > was.J * 1.3 || (m.item && !was.item)) Object.assign(was, { t: m.t, by: m.by, on: m.on, at: m.at, J: m.J, kind: m.kind, item: m.item }); } else out.push({ ...m }); }
    for (const f of track.falls) { const k = out.findIndex((m) => m.t1 > f.t0 - 0.2 && m.t0 < f.t1); if (k >= 0 && out[k].t0 > f.t0 - 0.4) out.splice(k, 1); out.push({ kind: 'fall', t0: f.t0, t: f.t, t1: f.t1, side: f.side, on: f.side, by: 1 - f.side, J: felt * 6 }); }
    // what hits somebody who gets up is in that picture; and when a small one goes over again at once, that is too
    for (const r of track.rises) {
      // the referee has stood it up in the dark: the picture is cut there, and the first one with light shows it on its feet
      if (r.put) { for (let k = out.length - 1; k >= 0; k--) if (out[k].t0 < r.t && out[k].t1 > r.t) { if (out[k].t0 > r.t - 0.3) out.splice(k, 1); else out[k].t1 = r.t; } out.push({ kind: 'rise', put: true, t0: r.t, t: r.t, t1: r.t1, side: r.side, on: r.side, by: 1 - r.side, J: felt * 5 }); continue; }
      const m = { kind: 'rise', t0: r.t0, t: r.t, t1: r.t1, side: r.side, on: r.side, by: 1 - r.side, J: felt * 5 }, again = out.find((x) => x.kind === 'fall' && x.side === r.side && x.t0 > r.t0 && x.t0 < r.t1 + 1.6); if (again && this.big) m.t1 = max(r.t, min(m.t1, again.t0 - 0.6)); else if (again) { m.t1 = again.t1; out.splice(out.indexOf(again), 1); }
      for (let k = out.length - 1; k >= 0; k--) if (out[k].kind !== 'fall' && !out[k].item && out[k].t0 > m.t0 - 0.3 && out[k].t0 < m.t1) out.splice(k, 1); const was = out.find((x) => x.kind === 'rise' && !x.put && x.side === r.side && m.t0 - x.t1 < 1.2 && m.t0 >= x.t0); if (was) was.t1 = max(was.t1, m.t1); else out.push(m);
    }
    out.sort((a, b) => a.t0 - b.t0); out.key = key; return (this.moments = out);
  }
  weight(l) { const m = this.track.machines[l.side]; return l.items.reduce((a, id) => a + (m.byId.get(id)?.mass ?? 0), 0) / m.mass; }
  lies(side, t) { return !this.track.stands(side, t) && this.track.falls.some((f) => f.side === side && f.t < t + 0.05); }

  // The shot that begins at T
  * next(T, known = KNOWN) {
    const { track, way } = this, whole = track.tape.ended, end = track.known - (whole ? 0.02 : known); if (T > end - (whole ? 0.5 : 0)) return whole && T < track.known - 0.05 && this.shots.length ? this.stretch(track.known) : null;
    const all = this.events(), m = all.find((x) => (x.side != null ? x.t1 > T + 0.4 : x.t0 > T + 0.12)), starts = m ? (m.put ? m.t0 : m.side != null ? m.t0 - 0.5 : m.t0 - way.pre) : Infinity, gap = starts - T, was = this.last.shot, inside = T - (this.last.inside ?? -9);
    if (m?.put && gap <= way.least) return gap > 0.02 ? (yield* this.between(T, m.t0, gap)) ?? (yield* this.wide(T, m.t0)) : (yield* this.happening(T, m)) ?? (yield* this.wide(T, m.t1 + way.hold));
    // right after a blow: how the one who was hit takes it
    if (gap > way.insert + 0.05 && was && (was.tier === 'hit' || was.tier === 'fall' || was.tier === 'rise') && was.t1 > T - 0.05 && inside > way.rest * (was.tier === 'hit' ? 1 : 0)) { const s = this.inside(was.on, T, T + min(gap, way.insert * (this.big ? 1.2 : 1.1)), 'after'); if (s) return s; }
    if (gap <= (inside > way.rest ? 0.75 : way.least * 0.8)) return (yield* this.happening(T, m)) ?? (yield* this.wide(T, m.t1 + way.hold));
    // the second before it: the pilot who throws it, the levers, the gloves
    if (gap <= way.insert * 1.5 && inside > way.rest && m.side == null) { const s = this.inside(m.by, T, T + gap, 'before'); if (s) return s; }
    if (gap <= way.least) return (yield* this.happening(T, m)) ?? (yield* this.wide(T, m.t1 + way.hold));
    let long = way.usual * (1 + 0.18 * sin(this.turn * 2.4)); if (gap < way.most) long = gap; else if (gap - long < way.least) long = gap / 2;
    if (gap < way.most && gap - way.insert > way.least && inside > way.rest && m.side == null) long = gap - way.insert;
    return (yield* this.between(T, min(T + long, whole ? track.known : known === SHORT ? track.known - 0.1 : Infinity), gap)) ?? (yield* this.wide(T, T + long));
  }
  stretch(t) { const s = this.shots.pop(); s.t1 = t + 1; return s; }

  /** What is worth a slow look: every part that tears off, and the hardest blow of the fight. [{ t, k }] k: how slow. Never two within eight seconds */
  slows() {
    const all = this.events(); if (this.slowly?.of === all) return this.slowly; const { felt, big, track } = this, hits = all.filter((m) => m.kind === 'hit'), top = track.tape.ended ? hits.reduce((a, m) => (m.J > (a?.J ?? 0) ? m : a), null) : hits.find((m) => m.J > felt * 7), out = [];
    for (const m of [...all.filter((x) => x.item), ...(top && top.J >= felt * 2.4 ? [top] : [])]) if (out.length < 4 && !out.some((x) => abs(x.t - m.t) < 8)) out.push({ t: m.t, k: big ? (m.item ? 0.34 : 0.5) : m.item ? 0.28 : 0.3 });
    out.of = all; return (this.slowly = out);
  }

  // --- the shots -------------------------------------------------------------------------------------------------------------

  * happening(T, m) {
    const { way, track } = this, t1 = m.t1 + way.hold; if (m.kind === 'fall') return yield* this.fall(T, m); if (m.kind === 'rise') return yield* this.rise(T, m);
    // the way of the lens: from the one who winds up to where it lands, and then to the one who has to take it
    const { H } = this, by = (t) => this.top(m.by, t), on = (t) => this.top(m.on, t), aims = this.path(T, t1, (t) => {
      const a = by(t), b = on(t), k = (this.big ? 0.62 : 0.8) * smooth(t, m.t - 1.0, m.t - 0.22), gone = m.item && t > m.t ? track.where(m.on, m.item, min(t, m.t + 0.9)) : null, to = gone ?? m.at, after = gone ? 0 : 0.35 * smooth(t, m.t + 0.45, m.t + 1.3);
      return [0, 1, 2].map((c) => lerp(lerp((a[c] + b[c]) / 2, to[c], k), b[c], after));
    }, this.big ? 0.22 : 0.16);
    const tight = this.turn % 3 === 1 && !m.item, high = H * (tight ? (this.big ? 1.0 : 0.66) : this.big ? 1.24 : 0.92), k = this.big ? 1 : 0.31, all = (m.all ?? [m]).filter((x) => x.J >= this.felt * 0.9);
    const s = yield* this.stand({ t0: T, t1, at: m.at, radii: (this.big ? [2.9, 3.6, 4.4, 5.4] : [2.3, 2.9, 3.6, 4.4].map((r) => r * k * 1.12)), heights: this.big ? [[0.5, 1.1, 1.7], [0.9, 1.5, 2.1], [0.3, 0.7, 1.4]][this.turn % 3] : [[0.18, 0.36, 0.6], [0.4, 0.55, 0.72]][this.turn % 2], high, aims, value: (from, d) => {
      let q = 0; for (const x of this.big ? [] : all) q += (x === m || x.t === m.t ? 3 : 1.2) * (smooth(track.seen(from, x.at, max(0, x.t - 0.02)), 0.2, 0.75) - 0.6) * (this.central(from, aims, high, d, x) ? 1 : 0.3); q += 1.5 * (1 - track.covered(from, m.on, m.t)) + 1.3 * (1 - track.covered(from, m.by, max(0, m.t - 0.5)));
      return this.big ? q + this.both(from, aims, high, d, m) : q;
    }, most: this.big ? 110 : 56, cheap: (from) => (this.big ? this.lands(from, all, m) : 0) + 3.0 * this.beside(from, m.t, 0.15, 0.6) - 2.6 * max(this.behind(m.on, from, m.t), this.behind(m.by, from, m.t)) });
    return s && { ...s, tier: 'hit', who: 'both', on: m.on, moment: m };
  }

  // Is it seen where the metal meets? Asked of every place first, because from most of them it is not
  lands(from, all, m) { let q = 0; for (const x of all) q += (x === m || x.t === m.t ? 4.6 : 0.9) * (smooth(this.track.seen(from, x.at, max(0, x.t - 0.02)), 0.1, 0.8) - 0.5); return q; }

  // Two tonnes against two tonnes are only understood when one sees both: where it lands and what strikes, neither behind the other nor cut down to a wall of metal
  both(from, aims, high, d, m) {
    const { track } = this, t = max(0, m.t - 0.06), at = aims.at(m.t), k = high / 2 / d; let q = 0;
    for (const [side, worth] of [[m.on, 1], [m.by, 0.9]]) q += worth * (1.5 * smooth(this.within(from, at, k, side, t), 0.3, 0.72) - 2.2 * smooth(track.covered(from, side, t), 0.12, 0.6)); return q;
  }
  // share of a machine that is in the picture. k: tangent of half its height
  within(from, at, k, side, t) {
    const { p, n } = this.track.at(side, t), zx = at[0] - from[0], zy = at[1] - from[1], zz = at[2] - from[2], l = hypot(zx, zy, zz) || 1, f = hypot(zx, zy) || 1e-6; let all = 0;
    for (let i = 0; i < n; i++) { const x = p[i * 3] - from[0], y = p[i * 3 + 1] - from[1], z = p[i * 3 + 2] - from[2], deep = (x * zx + y * zy + z * zz) / l; if (deep > 0.1 && abs((x * zy - y * zx) / f) < deep * k * this.film.aspect && abs((z * f - ((x * zx + y * zy) / f) * zz) / l) < deep * k) all++; } return all / max(1, n);
  }

  // Whoever goes over comes down towards the lens and beside it, whole in the picture all the way, and lies there large
  * fall(T, m) {
    const { track, way } = this, { side } = m, t1 = m.t1 + (this.big ? 1.7 : 1.2), lies = track.at(side, m.t1), k = this.big ? 1 : 0.31, area = this.film.area; let best = null, n = 0;
    if (this.big) { const s = yield* comesDown(this, m, T, t1); if (s) return { ...s, tier: 'fall', who: side, on: side, t0: T, t1 }; }
    for (const { from, d } of this.ring(lies.mid, [2.9, 3.6, 4.4, 5.4].map((r) => r * k), this.big ? [0.5, 1.0] : [0.16, 0.36])) {
      if (++n % 8 === 0) yield; if (!this.free(from, T, t1, way.clear * 1.2)) continue; const up = track.at(side, m.t0), wide = max(atan(up.r / max(0.1, hypot(up.mid[0] - from[0], up.mid[1] - from[1]))) * 2, atan(lies.r / d) * 2) / DEG; let q = -abs(wide - 58) / 22; if (wide > 88) continue;
      for (const t of [m.t0, m.t, m.t1, t1]) q -= 1.3 * track.covered(from, side, t); q += this.differs(from, lies.mid, T) + 0.5 * this.left(from, m.t); if (!best || q > best.q) best = { q, from };
    }
    if (!best) return null; const style = { ...this.film.style, wide: 74, lens: this.film.style.lens }, path = followed(track, { from: best.from, who: side, t0: T, t1, tier: 'floor' }, { aspect: this.film.aspect, area, style, until: t1 + 0.2, push: 0.01, room: 1.06, least: 24 });
    return { tier: 'fall', who: side, on: side, from: best.from, t0: T, t1, path };
  }

  // Whoever lies there and gets up has the picture, from the floor until it stands. The other one, who waits for it, may stand behind
  * rise(T, m) {
    let high = 0;
    const { track, big } = this, { side } = m, all = m.t1 + (big ? 0.9 : 0.7), t1 = all - T > 6.4 ? T + min(4.8, (all - T) / 2) : all, k = big ? 1 : 0.31, tall = track.machines[side].tall, t0 = max(T, m.t0), ts = [t0 + 0.2, (t0 + t1) / 2, m.t1 > t1 ? t1 - 0.2 : m.t1 - 0.6, min(m.t1, t1)], up = (this.film.area.y0 + this.film.area.y1) / 2, at = track.at(side, ts[1]).mid, aims = this.path(T, t1, (t) => { const { mid, lo, hi } = track.at(side, t); return [mid[0], mid[1], (max(0, lo[2]) + hi[2]) / 2]; }, 0.4);
    const s = yield* this.stand({ t0: T, t1, at, radii: (big ? [3.0, 3.7, 4.5, 5.4] : [2.6, 3.2, 3.9, 4.7]).map((r) => r * k), heights: big ? [0.45, 0.9, 1.5] : [0.13, 0.28, 0.5], high: (high = max(tall * 1.2, ...ts.map((t) => { const { lo, hi } = track.at(side, t); return max(hi[2] - lo[2], hypot(hi[0] - lo[0], hi[1] - lo[1]) / 1.5) * 1.12; }))), aims, value: (from, d) => {
      const o = track.at(1 - side, ts[1]).mid, b = abs(wrap(atan2(o[1] - from[1], o[0] - from[0]) - atan2(at[1] - from[1], at[0] - from[0]))), far = hypot(o[0] - from[0], o[1] - from[1]); let q = 1.2 + (far > d ? 0.9 * (1 - smooth(b, 0.3, 0.8)) : 0); const h = clamp(high / 2 / d, 0, tan((this.way.lens[1] * 0.54 * PI) / 180));
      for (const t of ts) { const to = aims.at(t); q -= 1.5 * smooth(track.covered(from, side, t), 0.05, 0.6) + 5 * (1 - this.within(from, [to[0], to[1], to[2] - up * h * hypot(to[0] - from[0], to[1] - from[1])], h, side, t)); } return q;
    } });
    if (!s) return null; const { film } = this, style = { ...film.style, wide: 74 };      // the lens opens as far as it needs, and no further
    return { ...s, tier: 'rise', who: side, on: side, path: followed(track, { from: s.from, who: side, t0: T, t1, tier: 'floor' }, { aspect: film.aspect, area: film.area, style, until: t1 + 0.2, push: 0.01, room: 1.06, least: 20 }) };
  }

  // Between two blows: whatever of all this gives the best picture now and has not just been seen
  * between(T, t1, gap) {
    const { track, way, big, last } = this, tm = (T + t1) / 2, out = [], calm = gap > 3, near = track.gap(tm) < (big ? 1.4 : 0.6), speed = [0, 1].map((s) => { const v = track.speed(s, tm); return hypot(v[0], v[1]); }), fresh = (name, rest) => 1.6 * smooth(T - (last[name] ?? -99), rest * 0.4, rest * 1.6);
    const say = (s, worth) => { if (s) out.push({ s, q: s.q + worth }); }, down = [0, 1].map((s) => this.lies(s, tm));
    for (const s of [0, 1]) {
      if (down[s]) { say(yield* this.lone(s, T, t1), 3.0 + 1.4 * fresh(`lone ${s}`, 4) + (track.count(T)?.side === s ? 2 : 0)); if (big && T - (last.inside ?? -9) > 9) say(this.inside(s, T, T + min(1.5, t1 - T), 'after'), 2.2); continue; }
      say(yield* this.low(s, T, t1), 0.6 + fresh('low', 6) + fresh(`low ${s}`, 11) - (down[1 - s] ? 0 : 0));
      if (!down[1 - s] || big) say(yield* this.over(s, T, t1), 0.2 + fresh('over', 8) + fresh(`over ${s}`, 13));
      if (speed[s] > (big ? 0.10 : 0.12) || near) say(yield* this.track_(s, T, t1), -0.5 + fresh('track', 12) + 1.2 * smooth(speed[s], big ? 0.1 : 0.1, big ? 0.7 : 0.4));
      say(yield* this.arm(s, T, t1), -0.2 + fresh('arm', 9) + fresh(`arm ${s}`, 14));
      if (!big) say(yield* this.pilot(s, T, t1), 1.5 + fresh('pilot', 7) + fresh(`pilot ${s}`, 12));
      if (big && calm && T - (last.inside ?? -9) > 11) say(this.inside(s, T, T + min(1.7, t1 - T), 'over'), 1.6 + (speed[s] > 0.2 ? 0.6 : 0));
    }
    if (T - (last.wide ?? 0) > way.far * 0.7 || !near) say(yield* this.wide(T, min(t1, T + (big ? 2.4 : 2.0))), (near ? -1.2 : 0.6) + 9 * smooth(T - (last.wide ?? 0), way.far * 0.75, way.far * 1.25));
    if (!out.length) return null; out.sort((a, b) => b.q - a.q); const { s } = out[0]; if (gap < way.most && s.t1 < t1) s.t1 = t1 - s.t1 < way.least ? (s.ride ? s.t1 : t1) : s.t1; return s;
  }

  // At its feet, looking up along its legs, and the other one behind it or over it
  * low(side, t0, t1) {
    const { track, big, way } = this, tm = (t0 + t1) / 2, m = track.at(side, tm), o = track.at(1 - side, tm), tall = m.hi[2] - m.lo[2], k = big ? 1 : 0.31, face = this.facing(side, tm), aims = this.path(t0, t1, (t) => { const s = track.at(side, t), a = track.at(1 - side, t); return [lerp(s.mid[0], a.mid[0], 0.16), lerp(s.mid[1], a.mid[1], 0.16), s.lo[2] + tall * 0.53]; }, 0.5);
    const s = yield* this.stand({ t0, t1, at: m.mid, radii: [2.3, 2.8, 3.4, 4.1].map((r) => r * k * (big ? 1 : 1.1)), heights: way.low, high: tall * 1.06, aims, value: (from, d) => {
      const a = abs(wrap(atan2(from[1] - m.mid[1], from[0] - m.mid[0]) - face)), b = abs(wrap(atan2(o.mid[1] - from[1], o.mid[0] - from[0]) - atan2(m.mid[1] - from[1], m.mid[0] - from[0]))), far = hypot(o.mid[0] - from[0], o.mid[1] - from[1]);
      return 1.3 - 2.6 * smooth(a, 1.4, 2.2) - 1.6 * track.covered(from, side, tm) + (far > d ? 1.0 * (1 - smooth(b, 0.35, 0.85)) : -0.8) - 0.5 * smooth(d, 3.2 * k, 4.6 * k);
    } });
    return s && { ...s, tier: 'low', who: side };
  }

  // From behind its shoulder at the other one. The tripod goes with it
  * over(side, t0, t1) {
    const { track, big, way } = this, tm = (t0 + t1) / 2, k = big ? 1 : 0.31, was = [t0, tm, t1].map((t) => [track.at(side, t), track.at(1 - side, t)]), [m, o] = was[1], w = atan2(o.mid[1] - m.mid[1], o.mid[0] - m.mid[0]), tall = o.hi[2] - o.lo[2]; let best = null;
    if (hypot(o.mid[0] - m.mid[0], o.mid[1] - m.mid[1]) > (big ? 6.5 : 2.4)) return null; const base = this.path(t0, t1, (t) => track.at(side, t).mid, big ? 0.9 : 0.6), aims = this.path(t0, t1, (t) => { const x = track.at(1 - side, t); return [x.mid[0], x.mid[1], x.lo[2] + (x.hi[2] - x.lo[2]) * 0.58]; }, 0.4);
    for (const r of [1.5, 2.0, 2.6, 3.2]) for (const a of [-0.95, -0.7, -0.5, -0.32, 0.32, 0.5, 0.7, 0.95]) for (const z of big ? [1.9, 2.5, 3.1] : [0.62, 0.82, 1.0]) {
      if (z === (big ? 1.9 : 0.62)) yield; const off = [cos(w + PI + a) * r * k, sin(w + PI + a) * r * k, z], at = (t) => { const p = base.at(t); return [p[0] + off[0], p[1] + off[1], off[2]]; }; if (![t0, tm, t1].every((t) => this.inBox(at(t)) && this.room(at(t), t) > way.clear * 0.55)) continue;
      const from = at(tm), hid = [t0, tm, t1].reduce((q, t) => q + track.covered(at(t), 1 - side, t) / 3, 0), d = hypot(o.mid[0] - from[0], o.mid[1] - from[1]); if (hid > 0.45) continue;
      const q = 1.7 - 3.0 * max(0, hid - 0.12) + 0.9 * smooth(this.shareOf(from, side, tm, aims, tall, d), 0.02, 0.14) - 1.6 * smooth(this.shareOf(from, side, tm, aims, tall, d), 0.3, 0.5) + this.differs(from, o.mid, t0) + 0.4 * this.left(from, tm) + this.full(from, aims.at(tm), (2 * atan((tall * 1.12) / 2 / d)) / DEG, tm); if (!best || q > best.q) best = { q, off, d, from };
    }
    if (!best) return null; const { off } = best, froms = this.path(t0, t1, (t) => { const p = base.at(t); return [p[0] + off[0], p[1] + off[1], off[2]]; }, 0.2), fov = clamp((2 * atan((tall * 1.12) / 2 / best.d)) / DEG, ...way.lens);
    return { q: best.q, tier: 'over', who: 1 - side, by: side, from: best.from, t0, t1, path: this.lens(t0, froms, aims, () => fov) };
  }

  // Beside what carries it
  * track_(side, t0, t1) {
    const { track, big } = this, tm = (t0 + t1) / 2, m = track.at(side, tm), k = big ? 1 : 0.31, aims = this.path(t0, t1, (t) => { const s = track.at(side, t), o = track.at(1 - side, t); return [lerp(s.mid[0], o.mid[0], 0.2), lerp(s.mid[1], o.mid[1], 0.2), 0.62 * k]; }, 0.5);
    const s = yield* this.stand({ t0, t1, at: m.mid, radii: [1.9, 2.3, 2.8, 3.3].map((r) => r * k), heights: big ? [0.22, 0.4] : [0.07, 0.14], high: 1.75 * k, aims, value: (from) => 1.2 - 1.2 * track.covered(from, side, tm), cheap: (from) => 1.2 * this.beside(from, tm) - 2 * this.behind(side, from, tm) });
    return s && { ...s, tier: 'track', who: side };
  }

  // What moves most of its arms, as large as the picture
  * arm(side, t0, t1) {
    const { track, big } = this, tm = (t0 + t1) / 2, m = track.machines[side], own = m.out, hulls = (m.era(tm).hulls[0] ?? []).filter((h) => h.name !== m.first), k = big ? 1 : 0.31; let best = null;
    for (const h of hulls) {
      const c = [0, 1, 2].map((a) => (h.lo[a] + h.hi[a]) / 2); let long = 0, was = null, z = 0; for (let t = t0; t <= t1; t += 0.2) { if (!track.tape.pose(h.name, t, own)) continue; const p = spot(own, c), q = track.tape.pose(m.first, t, own) ? [own[0], own[1], own[2]] : p, d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]]; if (was) long += hypot(d[0] - was[0], d[1] - was[1], d[2] - was[2]); was = d; z = max(z, p[2]); }
      if (z < this.H * 0.42) continue; if (!best || long > best.long) best = { h, c, long, z };
    }
    if (!best || best.long < 0.5 * k) return null; const at = (t) => (track.tape.pose(best.h.name, t, own) ? spot(own, best.c) : track.at(side, t).mid), aims = this.path(t0, t1, (t) => { const p = at(t), q = this.top(side, t); return p.map((x, c) => lerp(x, q[c], 0.38)); }, big ? 0.4 : 0.3), high = max(1.9 * k, 0.9 * hypot(...[0, 1, 2].map((a) => best.h.hi[a] - best.h.lo[a])));
    const s = yield* this.stand({ t0, t1, at: at(tm), radii: [2.0, 2.6, 3.3, 4.0].map((r) => r * k), heights: big ? [0.9, 1.5, 2.1] : [0.34, 0.52, 0.75], high, aims, value: (from) => { let q = 0.6 + 0.9 * smooth(best.long, 0.5 * k, 2.4 * k); for (const t of [t0 + 0.1, tm, t1 - 0.1]) q += 0.5 * (track.crossed(from, at(t), t, high * 0.4) ? -1 : 0.6); return q; }, cheap: (from) => 1.0 * this.beside(from, tm) - 2.4 * this.behind(side, from, tm) });
    return s && { ...s, tier: 'arm', who: side };
  }

  // It lies there: near its head, and the other one stands behind it
  * lone(side, t0, t1) {
    const { track, big, way } = this, tm = (t0 + t1) / 2, m = track.at(side, tm), o = track.at(1 - side, tm), k = big ? 1 : 0.31, r = max(1, m.r / (3 * k)), aims = this.path(t0, t1, (t) => { const s = track.at(side, t); return [s.mid[0], s.mid[1], lerp(s.lo[2], s.hi[2], 0.55)]; }, 0.6), near = hypot(o.mid[0] - m.mid[0], o.mid[1] - m.mid[1]) < (big ? 6 : 2);
    const s = yield* this.stand({ t0, t1, at: m.mid, radii: [2.7, 3.3, 4.0].map((x) => x * k * r), heights: big ? [0.4, 0.9, 1.5] : [0.13, 0.3, 0.55], high: max(m.hi[2] - m.lo[2], m.r * 1.15) * 1.15, aims, value: (from, d) => { const b = abs(wrap(atan2(o.mid[1] - from[1], o.mid[0] - from[0]) - atan2(m.mid[1] - from[1], m.mid[0] - from[0]))), far = hypot(o.mid[0] - from[0], o.mid[1] - from[1]); return 1.2 - 1.8 * track.covered(from, side, tm) + (near && far > d ? 1.1 * (1 - smooth(b, 0.3, 0.8)) : 0); } });
    void way; return s && { ...s, tier: 'lone', who: side };
  }

  // Where the two stand
  * wide(t0, t1) {
    const { film, track } = this, beats = [t0 + 0.1, (t0 + t1) / 2, t1 - 0.1].map((t) => max(0, Math.round(t / 0.2))).filter((k) => k <= film.end); if (!beats.length) return null; for (const k of beats) { const it = film.row(k); while (!it.next().done) yield; }
    let best = null; for (let p = 0; p < film.many; p++) { const { tier, at } = film.places[p]; if (tier === 'stare' || tier === 'crew' || tier === 'high' || (this.big && at[2] > 2)) continue; const q = min(...beats.map((k) => film.rows[k][p * 4])) + this.differs(at, null, t0) + 1.4 * this.left(at, t0); if (!best || q > best.q) best = { q, p, at }; }
    if (!best || best.q < -8) return null; const shot = { p: best.p, tier: 'floor', wall: film.places[best.p].wall, from: best.at, who: 'both', t0, t1 }; return { ...shot, q: 2.6, tier: 'wide', path: followed(track, shot, { aspect: film.aspect, area: film.area, style: film.style, until: t1 + 0.2 }) };
  }

  // The robot in front, large, and behind it, outside the glass, whoever makes the same movement
  * pilot(side, t0, t1) {
    const { track, film, way } = this, eye = this.eyes?.[side]; if (!eye || !this.there(side) || t0 < 3.5 || this.lies(side, t1)) return null; const tm = (t0 + t1) / 2, m = track.at(side, tm), o = track.at(1 - side, tm), [ex, ey, ez] = eye, w = atan2(m.mid[1] - ey, m.mid[0] - ex), far = hypot(m.mid[0] - ex, m.mid[1] - ey); let best = null;
    for (const r of [1.5, 1.9, 2.4, 3.0, 3.6]) for (const a of [-0.5, -0.38, -0.28, -0.19, -0.11, 0.11, 0.19, 0.28, 0.38, 0.5]) for (const z of [0.3, 0.55, 0.85]) {
      if (z === 0.3) yield; const from = [m.mid[0] + cos(w + a) * r, m.mid[1] + sin(w + a) * r, z]; if (!this.inBox(from) || !this.free(from, t0, t1, way.clear)) continue;
      const u = wrap(atan2(ey - from[1], ex - from[0]) - atan2(m.mid[1] - from[1], m.mid[0] - from[0])), l = hypot(ex - from[0], ey - from[1]); if (abs(u) > 0.42 || abs(u) < 0.05) continue; let hid = 0; for (const t of [t0 + 0.05, tm, t1 - 0.05]) { for (const dz of [0.08, -0.2]) if (track.crossed(from, [ex, ey, ez + dz], t, 0.01)) hid += 1 / 6; hid += track.covered(from, side, t) * 0.4; } if (hid > 0.5) continue;
      const wall = { at: from, wall: abs(ex) > abs(ey) ? 'x' : 'y' }, post = film.posts ? this.posted(from, eye, wall.wall) : 0; const q = 1.9 + 1.1 * smooth(r / l, 0.25, 0.5) - 2.2 * hid - 1.6 * post - 1.4 * smooth(abs(u), 0.15, 0.36) - 0.4 * (hypot(o.mid[0] - from[0], o.mid[1] - from[1]) < r * 0.8 ? 1 : 0) + this.differs(from, m.mid, t0); if (!best || q > best.q) best = { q, from };
    }
    // or, for each of them every other time, from behind the shoulder of whoever drives, outside the glass: both as large as each other, both seen the way they look, and the gloves in front of the pilot do what the arms behind them do
    const out = Math.sign(ex); for (const b of [1.0, 0.85, 1.2]) for (const v of [-1.0, -0.8, -0.62, 0.62, 0.8, 1.0]) for (const h of [0.12, 0.32]) {
      if (h < 0.2) yield; const from = [ex + out * b, ey + v, ez + h], l = hypot(b, v), r = hypot(m.mid[0] - from[0], m.mid[1] - from[1]), at = atan2(ey - from[1], ex - from[0]); if (r < 1.6) continue; let hid = 0, u = 0, free = 9;
      for (const t of [t0 + 0.05, tm, t1 - 0.05]) { const { mid } = track.at(side, t), a = abs(wrap(at - atan2(mid[1] - from[1], mid[0] - from[0]))); u = max(u, a); free = min(free, a - atan(0.27 / l) - atan(m.r / r)); hid += track.covered(from, side, t) / 3; } if (hid > 0.4 || u > 0.75) continue;
      const q = 3.1 + (this.last[`back ${side}`] ? -0.6 : 1.4) - 2.2 * hid - 3 * smooth(-free, -0.08, 0.12) - 0.9 * smooth(r, 4.2, 7) - 1.8 * smooth(u, 0.3, 0.7) - (film.posts ? 1.2 * this.posted(from, [out * 0.9 * track.half, lerp(from[1], m.mid[1], (from[0] - out * 0.9 * track.half) / (from[0] - m.mid[0]))], 'x') : 0) + 0.5 * this.differs(from, m.mid, t0); if (!best || q > best.q) best = { q, from, back: true };
    }
    if (!best) return null; void far; const path = followed(track, { from: best.from, who: side, t0, t1, tier: 'floor', eye: [ex, ey, ez, ex > 0 ? -0.3 : 0.3, 0] }, { aspect: film.aspect, area: film.area, style: { ...film.style, wide: 46 }, until: t1 + 0.2, push: 0.015, room: best.back ? 0.92 : 0.86, least: 14 });
    return { q: best.q + 2.4, tier: 'pilot', back: Boolean(best.back), who: side, eye, from: best.from, t0, t1, path };
  }

  // Only the pilot, for as long as it takes to understand it. Large: through the windscreen of its own cab
  inside(side, t0, t1, when) {
    const { big, track, fighters, way } = this; if (t1 - t0 < way.insert * 0.55 || !this.there(side)) return null;
    if (big) { if (!fighters[side]?.cab || fighters[side].cab.off?.(track, side, t1) || (when === 'over' && !track.stands(side, t0))) return null; return { q: 0.4, tier: 'cab', who: side, t0, t1, ride: { side, view: when === 'over' && this.turn % 2 ? 'over' : 'dash' } }; }
    const eye = this.eyes?.[side]; if (!eye || t0 < 4) return null; t1 = min(t1, t0 + 1.0); if (this.lies(side, t0) || this.lies(side, t1)) return null;       // whose mech lies is down behind the wall with it
    const [x, y, z] = eye, s = Math.sign(x), wall = track.half; let best = null;
    for (const v of [-1.0, -0.8, 0.8, 1.0]) for (const o of [0.16, 0.3]) for (const h of [-0.12, 0.1]) { const from = [s * (wall + o), y + v, z + h], q = -abs(v) * 0.2 + (Math.sign(v) === (side ? 1 : -1) ? 0.2 : 0) - o; if (!best || q > best.q) best = { q, from }; }
    const at = [x - s * 0.22, y, z - 0.12], froms = { at: () => best.from }, aims = { at: () => at }; return { q: 0.4, tier: 'glove', who: side, eye, from: best.from, t0, t1, path: this.lens(t0, froms, aims, () => 44) };
  }

  // --- where a tripod may stand --------------------------------------------------------------------------------------------------

  * ring(c, radii, heights, n = 26) { for (const d of radii) for (let k = 0; k < n; k++) { const a = (k / n) * 2 * PI, x = c[0] + cos(a) * d, y = c[1] + sin(a) * d; if (!this.inBox([x, y, 0])) continue; for (const z of heights) yield { from: [x, y, z], d, a }; } }
  inBox(p) { const l = this.track.half - this.way.margin; return abs(p[0]) < l && abs(p[1]) < l; }

  /** The best place on a few circles round a point. value(from, d): what the picture is worth from there, cheap(from): the part of it that costs nothing to know, by which they are tried in order; whether anything comes too near and what was seen before is looked at here */
  * stand({ t0, t1, at, radii, heights, high, aims, value, cheap = () => 0, most = 56 }) {
    const { way } = this, list = []; let n = 0; for (const p of this.ring(at, radii, heights)) { if (++n % 16 === 0) yield; const fov = (2 * atan(high / 2 / p.d)) / DEG; list.push({ ...p, fov, pre: cheap(p.from) + this.differs(p.from, at, t0) + 1.1 * this.left(p.from, (t0 + t1) / 2) - 0.8 * smooth(fov, way.lens[1] * 0.85, way.lens[1] * 1.15) - 0.7 * (1 - smooth(fov, way.lens[0] * 0.8, way.lens[0] * 1.1)) - (heights.length > 2 && p.from[2] === heights.at(-1) ? 0.5 : 0) }); }
    list.sort((a, b) => b.pre - a.pre); yield; let best = null, tried = 0, seen = 0; for (const p of list) { if (best && p.pre + 5 < best.q) break; if (tried > most) break; if (++seen % 24 === 0) yield; if (!this.free(p.from, t0, t1, way.clear)) continue; if (++tried % 6 === 0) yield; const q = p.pre + value(p.from, p.d) + this.full(p.from, aims.at((t0 + t1) / 2), p.fov, (t0 + t1) / 2); if (!best || q > best.q) best = { ...p, q }; }
    if (!best) return null; const { from } = best, k0 = aims.at(t0), dir = [k0[0] - from[0], k0[1] - from[1], (k0[2] - from[2]) * 0.4], l = hypot(...dir) || 1, creep = (this.big ? 0.10 : 0.035), froms = { at: (t) => { const s = clamp(t - t0, 0, 8) * creep; return [from[0] + (dir[0] / l) * s, from[1] + (dir[1] / l) * s, from[2] + (dir[2] / l) * s]; } }, fov = clamp(best.fov, way.lens[0] * 0.8, way.lens[1] * 1.08);
    return { q: best.q, from, t0, t1, path: this.lens(t0, froms, aims, () => fov) };
  }

  // On which side of the lens the key hangs: where less of the machines stands between it and what one looks at
  hand(s) {
    const { track, big } = this, out = { from: [0, 0, 0], to: [0, 0, 0] }, t = s.moment?.t ?? (s.t0 + s.t1) / 2, [key] = FILM[big ? 'yard' : 'box'], pair = this.middle(t), lim = track.half - 0.4, k = big ? 1 : 0.31; if (!s.path || s.tier === 'glove') return -1; s.path.at(t, out);
    const turn = atan2(out.from[1] - pair[1], out.from[0] - pair[0]), l = hypot(out.to[0] - out.from[0], out.to[1] - out.from[1]) || 1, x = -(out.to[1] - out.from[1]) / l, y = (out.to[0] - out.from[0]) / l, spots = []; for (const u of [-1.1, -0.4, 0.4, 1.1]) for (const v of [-0.5, 0.4]) { const p = this.first(out.from, [out.to[0] + x * u * k, out.to[1] + y * u * k, max(0.05, out.to[2] + v * k)], t); if (p) spots.push(p); }
    const free = [-1, 1].map((h) => {
      const lamp = [clamp(pair[0] + cos(turn + h * key.turn) * key.far, -lim, lim), clamp(pair[1] + sin(turn + h * key.turn) * key.far, -lim, lim), key.up]; return spots.filter((p) => !track.crossed(lamp, p, t, 0.08 * k)).length; });
    return free[1] > free[0] ? 1 : -1;
  }

  // what one sees first of a machine in this direction, up to half as far again
  first(from, to, t) { const at = (u) => from.map((x, c) => x + (to[c] - x) * u); if (!this.track.crossed(from, at(1.5), t, 0)) return null; let a = 0, b = 1.5; for (let n = 0; n < 8; n++) { const u = (a + b) / 2; if (this.track.crossed(from, at(u), t, 0)) b = u; else a = u; } return at(a); }

  // Nothing of a machine comes nearer than `clear` in all this time
  free(p, t0, t1, clear) { for (let k = Math.floor(t0 * 4), l = Math.ceil(t1 * 4); k <= l; k++) if (this.room(p, k / 4, clear) < clear) return false; return true; }
  // where every body stands four times a second, kept for the last twenty seconds
  world(t) {
    const k = Math.round(t * 4), kept = this.worlds ??= new Map(); let w = kept.get(k); if (w) return w; kept.set(k, w = this.track.scene(min(k / 4, max(0, this.track.known - 0.02))).list.map(({ h, o }) => { const c = [0, 1, 2].map((i) => (h.lo[i] + h.hi[i]) / 2); return { h, o, c: spot(o, c), r: hypot(...[0, 1, 2].map((i) => h.hi[i] - h.lo[i])) / 2 }; }));
    if (kept.size > 90) kept.delete(kept.keys().next().value); return w;
  }
  room(p, t, enough = 9) {                                  // m to the nearest box of a machine. What is further than `enough` is not looked at more closely
    let least = 9; for (const { h, o, c: at, r } of this.world(t)) {
      const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2]; if (hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) - r > min(least, enough)) continue;
      const a = -o[3], b = -o[4], c = -o[5], w = o[6], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x), q = [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]; let s = 0;
      for (let i = 0; i < 3; i++) { const e = q[i] < h.lo[i] ? h.lo[i] - q[i] : q[i] > h.hi[i] ? q[i] - h.hi[i] : 0; s += e * e; } least = min(least, Math.sqrt(s));
    } return least;
  }

  // How much of the picture is machine: fifteen looks through it. Two tonnes before an empty dark are small, however near they stand
  full(from, at, fov, t) {
    const zx = at[0] - from[0], zy = at[1] - from[1], zz = at[2] - from[2], l = hypot(zx, zy, zz) || 1, f = hypot(zx, zy) || 1e-6, X = [zy / f, -zx / f, 0], Z = [zx / l, zy / l, zz / l], Y = [X[1] * Z[2] - X[2] * Z[1], X[2] * Z[0] - X[0] * Z[2], X[0] * Z[1] - X[1] * Z[0]], k = tan((fov * DEG) / 2); let n = 0, mid = 0;
    for (const v of [-0.55, 0, 0.55]) for (const u of [-0.72, -0.36, 0, 0.36, 0.72]) { const to = [0, 1, 2].map((c) => from[c] + 14 * (Z[c] + X[c] * u * k * this.film.aspect + Y[c] * v * k)); if (this.track.crossed(from, to, t, 0.01)) { n++; if (abs(u) < 0.5) mid++; } }
    return 1.9 * smooth(n / 15, 0.12, 0.5) + 1.1 * smooth(mid / 9, 0.2, 0.7) - 1.6 * smooth(n / 15, 0.8, 1);
  }

  // how much another picture it is than the one before: from a new side or of another size. No jump
  differs(from, at, t) { const s = this.last.shot; if (!s?.from) return 0; at ??= this.middle(t); const a = atan2(from[1] - at[1], from[0] - at[0]), b = atan2(s.from[1] - at[1], s.from[0] - at[0]), turn = abs(wrap(a - b)), size = abs(Math.log((hypot(from[0] - at[0], from[1] - at[1]) || 1) / (hypot(s.from[0] - at[0], s.from[1] - at[1]) || 1))); return -2.0 * (1 - smooth(turn, 0.3, 0.75)) * (1 - 0.6 * smooth(size, 0.4, 0.9)); }
  // 1: A is on the left, where its name stands. 0: on the right
  left(from, t) { const a = this.track.at(0, t).mid, b = this.track.at(1, t).mid, x = from[0] - (a[0] + b[0]) / 2, y = from[1] - (a[1] + b[1]) / 2, wx = b[0] - a[0], wy = b[1] - a[1], s = (wx * y - wy * x) / ((hypot(x, y) || 1) * (hypot(wx, wy) || 1)); return 1 - smooth(s, -0.25, 0.25); }
  // 1: the lens looks across the line between the two, 0: along it
  beside(from, t, a0 = 0.3, a1 = 0.8) { const a = this.track.at(0, t).mid, b = this.track.at(1, t).mid, x = from[0] - (a[0] + b[0]) / 2, y = from[1] - (a[1] + b[1]) / 2, wx = b[0] - a[0], wy = b[1] - a[1]; return smooth(abs(wx * y - wy * x) / ((hypot(x, y) || 1) * (hypot(wx, wy) || 1)), a0, a1); }
  // 1: one looks at its back
  behind(side, from, t) { const m = this.track.at(side, t).mid; return smooth(abs(wrap(atan2(from[1] - m[1], from[0] - m[0]) - this.facing(side, t))), 1.7, 2.4); }
  middle(t) { const a = this.track.at(0, t).mid, b = this.track.at(1, t).mid; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; }
  top(side, t) { const m = this.track.at(side, t); return [m.mid[0], m.mid[1], m.lo[2] + (m.hi[2] - m.lo[2]) * 0.62]; }
  // where it looks. Which way a body was drawn says nothing: at the bell they look at each other, and from there on it turns
  facing(side, t) { const at0 = (this.ahead ??= [])[side] ??= this.toFoe(side) - this.yaw(side, 0); return at0 + this.yaw(side, t); }
  toFoe(side) { const a = this.track.at(side, 0).mid, b = this.track.at(1 - side, 0).mid; return atan2(b[1] - a[1], b[0] - a[0]); }
  yaw(side, t) { const m = this.track.machines[side], o = m.out; if (!this.track.tape.pose(m.first, t, o)) return 0; return atan2(2 * (o[3] * o[4] + o[6] * o[5]), 1 - 2 * (o[4] ** 2 + o[5] ** 2)); }
  posted(from, to, wall) { const { posts: n, post } = this.film.posts, { half } = this.track, i = wall === 'x' ? 0 : 1, w = Math.sign(to[i]) * half, u = (w - from[i]) / (to[i] - from[i] || 1e-6), b = from[1 - i] + (to[1 - i] - from[1 - i]) * u, gap = (half * 2) / n; return 1 - smooth(abs(b - (Math.round((b + half) / gap) * gap - half)), post * 1.5 + 0.06, post * 1.5 + 0.24); }
  // share of the width of the picture that the one in front takes
  shareOf(from, side, t, aims, tall, d) { const m = this.track.at(side, t), at = aims.at(t), az = atan2(at[1] - from[1], at[0] - from[0]), wide = (tall * 1.12 / 2 / d) * this.film.aspect; let n = 0, all = 0; for (let k = 0; k < m.n; k++) { const x = m.p[k * 3] - from[0], y = m.p[k * 3 + 1] - from[1], deep = x * cos(az) + y * sin(az); all++; if (deep > 0.05 && abs((x * -sin(az) + y * cos(az)) / deep) < wide && abs((m.p[k * 3 + 2] - from[2]) / deep) < 1) n++; } return n / max(1, all); }
  central(from, aims, high, d, x) { const at = aims.at(x.t), l = hypot(at[0] - from[0], at[1] - from[1]) || 1, side = abs((x.at[0] - at[0]) * -(at[1] - from[1]) + (x.at[1] - at[1]) * (at[0] - from[0])) / l; void d; return abs(x.at[2] - at[2]) < high * 0.36 && side < high * 0.5; }

  // --- the way of the lens -----------------------------------------------------------------------------------------------------------

  /** A calm line through places: f(t) every STEP, averaged over soft s to both sides three times */
  path(t0, t1, f, soft) {
    const a0 = Math.floor(t0 / STEP) - 1, n = Math.ceil((t1 - t0) / STEP) + 12; let x = Array.from({ length: n }, (_, i) => [...f(clamp((a0 + i) * STEP, 0, max(0, this.track.known - 0.02)))]); const r = max(1, Math.round((soft / STEP) * 0.6));
    for (let pass = 0; pass < 3; pass++) { const b = []; for (let i = 0; i < n; i++) { const s = [0, 0, 0]; for (let j = -r; j <= r; j++) { const q = x[clamp(i + j, 0, n - 1)]; s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; } b.push(s.map((v) => v / (2 * r + 1))); } x = b; }
    return { at(t) { const u = clamp(t / STEP - a0, 0, n - 1.001), i = Math.floor(u), k = u - i, p = x[i], q = x[i + 1]; return [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)]; } };
  }
  // The picture stands on the free part of the window: what the lens points at is lifted or lowered to its middle
  lens(t0, froms, aims, fov) {
    const { area } = this.film, up = (area.y0 + area.y1) / 2;
    return { until: Infinity, at(t, out) { const p = froms.at(t), q = aims.at(t), v = fov(t), d = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); out.from[0] = p[0]; out.from[1] = p[1]; out.from[2] = p[2]; out.to[0] = q[0]; out.to[1] = q[1]; out.to[2] = q[2] - up * tan((v * DEG) / 2) * d; out.fov = v; out.focus = d; return out; } };
  }
}

// a point of a body at rest, out in the world. o: x y z and a quaternion
function spot(o, [x, y, z]) { const [px, py, pz, a, b, c, w] = o, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [px + x + w * tx + b * tz - c * ty, py + y + w * ty + c * tx - a * tz, pz + z + w * tz + a * ty - b * tx]; }
