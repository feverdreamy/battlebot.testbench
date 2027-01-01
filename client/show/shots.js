// Which shot comes when: the film of a fight, worked out from the tape a few seconds ahead of the picture.
//
//   const film = new Film(track, { kind, size, aspect, area, posts })
//   film.work(ms, t)      goes on planning for that long. Once in every picture; the entrances give it most of its time
//   film.at(t)            → the shot on at t: { t0, t1, from: [x, y, z], who: 'both' | 0 | 1 | 'part', on, thing, tier, open }     always one, planned or not
//   film.opening()        [x, y, z] of the camera that stands there when the bell rings: the lamps go on in that view (`stare`), and it stays until the two have met
//   film.shots            all shots that are decided, in order
//   film.beside([eye])    whoever drives a machine from beside the box, eye: [x, y, z] of the middle of them, or null. Now and then one looks over their shoulder at what they do
//
// How it chooses. Some hundred places for a tripod are known: along the walls, behind them, on the floor, up in the corners. For every fifth of a second it is
// worked out how good the picture from each of them would be (`rate`): both machines in it and large, one not hidden by the other, A on the left, near and low,
// nobody driving into the lens, and above all: what lands, lands in the open. Then the best chain of shots through the next seconds is looked for (`chain`):
// long enough to be read, cut only where it is quiet, from another direction than before but on the same side of the two. The first shot of the chain is taken,
// and the search goes on when more of the tape is there. So the camera stands beside a blow before it falls, and nothing has to be repaired afterwards.
import { AFTER, BEFORE, STEP, clamp } from './track.js';

export const BEAT = 0.2;                                    // s between two judgements
// What one more or less of something is worth, for a fifth of a second. Found by trying: the numbers of ten recorded fights, and the pictures
export const TASTE = {
  size: 1.4, bulk: 0.25, front: 3.0,                        // the smaller of the two is large in the picture; the larger one; and when the bell rings one of them stands large in front
  wide: 0.45, narrow: 0.6, far: 0.75, above: 0.9,           // a lens wider or longer than one likes, a camera far away, one that looks down
  crane: 0.3,                                               // large ones seen from higher up than a man's eye: only for a reason
  hidden: 2.0, left: 0.5,  turn: 0.4, glass: 0.15,          // one before the other, A on the left, a lens that has to be swept, a wall between
  kick: 3.0, post: 3.0, bars: 20,                           // the steel at the foot of the wall before a machine; one of its posts right before one, and anywhere (for all of the width of the picture)
  blow: 5.0, seen: 1.8, missed: 0.75,                       // a solid blow; how much of that when it lands in the open (half of it to be seen is as good as all), and how much is taken away when it does not
  cut: 1.0, hot: 2.6, short: 0.5, long: 2.0,                // a cut in the quiet, one while something lands, a shot shorter or longer than usual
  off: 2.0, lamps: 100, cross: 24, crew: 6.0,               // one of the two does not go in, and that while the lamps are the countdown; a cut after which left is right; whoever drives, seen over the shoulder
};
const START = 1.4;                                         // s after the bell for which a yard is seen from where its lamps went on
const KINDS = 4, PART = 2.4;                               // both, A alone, B alone, something that lies there or burns; that one never longer than so many s
const T = TASTE, SKIP = Math.round(BEAT / STEP), smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// least, usual, most: length of a shot (s). lens: from … to (degrees, height of the picture) it is a pleasure, wide: at most, first: at most in the first picture. clear: m that nobody comes nearer.
// near: from here on (m, to the nearer machine) it is a little too far away. lone: length of a shot of one alone
export const STYLE = {
  small: { least: 3.6, usual: 6.8, most: 13, lens: [18, 38], wide: 44, first: 48, clear: 0.34, near: [2.0, 4.6], lone: [2.6, 4.4], apart: 1.5 },
  mech:  { least: 4.0, usual: 7.5, most: 14, lens: [24, 36], wide: 42, first: 46, clear: 0.7, near: [2.4, 5.0], lone: [3.0, 5.0], apart: 2.2 },
  large: { least: 5.0, usual: 9.5, most: 20, lens: [38, 52], wide: 58, first: 60, clear: 2.0, near: [6.0, 12.0], lone: [4.0, 7.0], apart: 6.0 },
};
export const styleOf = (kind, size) => (size === 'large' ? STYLE.large : kind === 'mech' ? STYLE.mech : STYLE.small);

// Where a tripod may stand. tier: 'floor' low inside, 'rail' behind the clear wall, 'high' a crane in a corner. post: [m along the wall] between which one looks out
export function places({ half, lid, scale, size, kind, posts = null, flat = false, kick = size === 'large' ? 1.2 : 0.3 }) {
  const list = [], big = size === 'large', add = (tier, x, y, z, wall = null) => list.push({ tier, at: [x, y, z], wall });
  const heights = big ? (flat ? [0.5, 1.1, 2.8] : [0.35, 1.7, 2.8]) : kind === 'mech' ? [0.45, 0.9] : [0.10 * scale, 0.24 * scale, 0.5 * scale, 0.95 * scale], inner = half - (big ? 0.9 : 0.24 * scale), n = big ? 12 : 11;
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
    const x = -inner + (2 * inner * i) / (n - 1), y = -inner + (2 * inner * k) / (n - 1), edge = Math.max(Math.abs(x), Math.abs(y)) > inner * 0.97;
    heights.forEach((z, h) => { if (h > 1 && !edge) return; add('floor', x, y, z); });
  }
  const out = half + (big ? 1.2 : 0.42 * scale), step = (half * 2) / (big ? 14 : 13), eye = big ? [1.7] : kind === 'mech' ? [0.95] : [kick + 0.14 * scale, kick + 0.34 * scale];
  for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) for (let k = 1; k < (big ? 14 : 13); k++) {
    let b = -half + k * step; if (posts) { const gap = (half * 2) / posts.posts, nearest = Math.round((b + half) / gap) * gap - half, off = b - nearest, least = posts.post * 2.6; if (Math.abs(off) < least) b = nearest + (off < 0 ? -least : least); }
    for (const z of eye) add('rail', ax ? b : s * out, ax ? s * out : b, z, ax ? 'y' : 'x');
  }
  // behind the wall of A, a little to one side: here the lamps go on, A large in front and B behind it, A on the left
  // and just past a post is the best place: nothing of the wall stands in the picture then
  const past = (out) => (posts ? Array.from({ length: posts.posts }, (_, n) => -half + ((half * 2) / posts.posts) * n).flatMap((b) => [b + (out - half) * 0.35 + posts.post, b + (out - half) * 0.7 + posts.post]).filter((y) => y > -half * 0.8 && y < -half * 0.12) : []);
  if (!big) for (const y of [...[0.22, 0.31, 0.4, 0.5, 0.6, 0.72].map((b) => -b * half), ...past(out)]) for (const z of [kick + 0.3 * scale, kick + 0.5 * scale, kick + 0.8 * scale, kick + 1.1 * scale]) add('stare', -out, y, z, 'x');      // from higher up one looks over it at where the two meet
  // or round the corner of it: A is still the nearer one and on the left, and where the two meet one sees between them
  if (big) for (const x of [...[0.6, 0.72, 0.84].map((b) => -b * half), ...past(out)]) add('stare', x, -out, 2.3, 'y');
  if (big) for (const b of [0.5, 0.66, 0.82]) for (const z of [0.6, 1.7]) add('stare', -b * half, -half + 0.7, z);
  // small: inside, on the floor and near A, which is large at the left edge; the other one waits behind it. From outside the side wall both would be small on
  // an empty floor. The further along, the better one sees where they meet, but then the lens gets wide
  if (!big) for (const x of [0.35, 0.47, 0.6, 0.71, 0.83]) for (const y of [0.54, 0.66, 0.8, 0.92]) for (const z of [0.18, 0.4]) add('stare', -x * half, -y * half, z * scale);
  // large: five or six metres from A, as low as its axles, B coming towards the lens behind it. Through the wall a post took a third of the picture, and both were small
  if (big) for (const x of [0.5, 0.62, 0.75, 0.86, 0.95]) for (const y of [0.27, 0.36, 0.46, 0.57]) for (const z of flat ? [0.5, 0.95] : [0.35, 1.0]) add('stare', -x * half, -y * half, z);
  // or beside the gate, inside. A kerb of 1.2 m would cover the wheels of A from behind it
  if (big) for (const b of [0.34, 0.44, 0.56, 0.7]) for (const z of [0.6, 1.7]) add('stare', -half + 0.7, -b * half, z);
  const up = big ? [3.2] : [Math.min(lid - 0.5, 1.7 * scale)], c = half * 0.86; if (kind !== 'mech') for (const z of up) for (const [x, y] of [[c, c], [c, -c], [-c, c], [-c, -c], [0, c], [0, -c]]) add('high', x, y, z);
  return list;
}

export class Film {
  constructor(track, { kind = 'bot', size = 'small', aspect = 16 / 9, area = null, posts = null, scale = track.scale } = {}) {
    Object.assign(this, { track, kind, size, aspect, scale, posts, style: styleOf(kind, size), area: area ?? { x0: -0.9, x1: 0.9, y0: -0.84, y1: 0.62 } });
    const s = this.style, k = size === 'large' ? 1 : scale; this.clear = s.clear * k; this.apart = s.apart * k; this.flat = size === 'large' && track.machines.every((m) => m.tall < 2.0); this.near = this.flat ? [3.2, 9.0] : s.near.map((x) => x * k);      // no higher than a man. From his eye and 8 m away they are toys on a floor: as low as their own roof and five metres away they weigh what they weigh
    this.kick = size === 'large' ? 1.4 : 0.36; this.places = places({ half: track.half, lid: track.lid, scale, size, kind, posts, flat: this.flat }); this.many = this.places.length; this.rows = []; this.shots = []; this.job = null;
  }

  // Another shape of the window or another free part of it: nothing planned so far is right any more, but for what is on now
  frame(aspect, area, t) { this.aspect = aspect; this.area = area; this.rows.length = 0; this.job = null; this.shots = this.shots.filter((x) => x.t0 <= t); const last = this.shots.at(-1); if (last) last.open = true; }

  // Beside a pilot, along the wall and a little behind them: hands and headset in profile, and behind the glass the machine that does the same. Not further out,
  // or the first row of the hall stands before the lens
  beside(eyes) {
    const big = this.size === 'large', { half } = this.track; let any = false;
    eyes.forEach((e, side) => {
      if (!e) return; any = true; const [x, y, z] = e, wx = Math.abs(x) > half, w = Math.sign(wx ? x : y), out = Math.abs(wx ? x : y) + (big ? 0.5 : 0.24), arm = big ? 0.6 : 0.4;
      for (const o of [0, big ? 0.7 : 0.3]) for (const a of big ? [1.5, 2.1, 2.8] : [0.95, 1.25, 1.6]) for (const s of [-1, 1]) { const u = w * (out + o), v = (wx ? y : x) + s * a; this.places.push({ tier: 'crew', at: wx ? [u, v, z + 0.12] : [v, u, z + 0.12], wall: wx ? 'x' : 'y', side, eye: [x, y, z, wx ? -w * arm : 0, wx ? 0 : -w * arm] }); }
    });
    if (any) { this.many = this.places.length; this.rows.length = 0; this.job = null; this.crew = true; }
  }

  // One of the two in turn, nine seconds in every twelve and a half, and one look in them: often enough to be remembered, and never while something lands
  turnOf(side, t) { const k = (t - 6) / 25; if (k < 0) return 0; const u = k - Math.floor(k) - side * 0.5; return u >= 0 && u < 0.36 ? 1 : 0; }

  // before anything is known of the fight: the place that shows the two best as they stand there
  early() { const { track } = this; track.read(); let p = this.places.findIndex((x) => x.tier === 'stare'); if (track.known > 0) { const it = this.row(0); while (!it.next().done); const row = this.rows[0]; for (let q = 0; q < this.many; q++) if (this.places[q].tier === 'stare' && row[q * KINDS] > row[p * KINDS]) p = q; this.rows.length = 0; } return this.places[p].at; }

  opening() {
    if (!this.shots.length) { const { track } = this; track.read(); const to = Math.min(this.end, Math.round(12 / BEAT)); if (to < 5) return this.shot({ p: this.places.findIndex((x) => x.tier === 'stare'), who: 0, from: 0 }, Infinity).from; this.job = null; const it = this.chain(0, to); let x = it.next(); while (!x.done) x = it.next(); this.shots.push(this.shot({ ...x.value[0], from: 0 }, Infinity)); }
    return this.shots[0].from;
  }

  // --- how good a picture would be ------------------------------------------------------------------------------------

  // One row: for every place what a picture of both is worth in this beat, and of A alone, and of B alone. In pieces, because lines of sight take their time
  * row(k) {
    if (this.rows[k]) return; const { track, many } = this, t = k * BEAT, A = track.sample(0, k * SKIP), B = track.pair ? track.sample(1, k * SKIP) : null, next = [0, 1].map((s) => (track.machines[s] ? track.sample(s, (k + 1) * SKIP) : null));
    const blows = []; for (let n = track.from(t - BEAT); n < track.blows.length && track.blows[n].t < t + BEAT; n++) { const b = track.blows[n]; if (Math.floor(b.t / BEAT + 0.5 + 1e-6) === k && b.J > track.solid * 0.12) blows.push(b); }      // every blow in exactly one beat, also one right between two
    for (const f of track.falls) if (Math.round(f.t / BEAT) === k || Math.round(f.t0 / BEAT) === k) blows.push({ t: t, J: track.solid * 4, at: track.at(f.side, t).mid, on: f.side, by: null });
    blows.sort((a, b) => b.J - a.J); blows.length = Math.min(blows.length, 3); const quiet = track.heat(t) < 0.25, gap = track.gap(t), count = track.count(t), row = new Float32Array(many * KINDS), alone = B && gap > this.apart && !(count?.n > 2), thing = alone && quiet ? this.thing(t) : null, lies = thing && track.where(thing.side, thing.item, t, [0, 0, 0]); yield;
    this.upright = this.crew ? [0, 1].map((n) => !track.machines[n] || track.stands(n, t)) : [];
    for (let p = 0; p < many; p++) {
      const at = this.places[p].at; row[p * KINDS] = this.both(p, at, A, B, next, count, blows, t);
      const { eye, side } = this.places[p]; for (const s of [0, 1]) row[p * KINDS + 1 + s] = eye ? (s === side && B ? this.driven(p, at, s ? B : A, s ? A : B, count, blows, t) : -4) : alone ? this.one(p, at, s ? B : A, s, blows) : -4; row[p * KINDS + 3] = lies ? this.part(p, at, lies, thing, A, B) : -4; if (blows.length && p % 24 === 23) yield;
    }
    this.rows[k] = row;
  }

  // How the boxes round the two lie in a picture taken from there: _v is filled with what `both` and `one` ask for
  view(at, A, B, eye = null) {
    const { aspect, area } = this, mx = B ? (A.mid[0] + B.mid[0]) / 2 : A.mid[0], my = B ? (A.mid[1] + B.mid[1]) / 2 : A.mid[1], mz = B ? (A.mid[2] + B.mid[2]) / 2 : A.mid[2]; let zx = mx - at[0], zy = my - at[1], zz = mz - at[2]; const far = Math.hypot(zx, zy, zz) || 1; zx /= far; zy /= far; zz /= far;
    const l = Math.hypot(zx, zy) || 1e-6, xx = zy / l, xy = -zx / l, yx = -zz * zx / l, yy = -zz * zy / l, yz = l; let u0 = 9, u1 = -9, v0 = 9, v1 = -9, behind = false;
    for (let s = 0; s < (B ? 2 : 1); s++) {
      const m = s ? B : A, o = _box[s]; o.u0 = o.v0 = 9; o.u1 = o.v1 = -9; o.deep = 0;
      for (let c = 0; c < 8; c++) {
        const x = (c & 1 ? m.hi[0] : m.lo[0]) - at[0], y = (c & 2 ? m.hi[1] : m.lo[1]) - at[1], z = (c & 4 ? m.hi[2] : m.lo[2]) - at[2], deep = x * zx + y * zy + z * zz; if (deep < 0.1) { behind = true; continue; }
        const u = (x * xx + y * xy) / deep, v = (x * yx + y * yy + z * yz) / deep; if (u < o.u0) o.u0 = u; if (u > o.u1) o.u1 = u; if (v < o.v0) o.v0 = v; if (v > o.v1) o.v1 = v; o.deep += deep / 8;
      }
      if (o.u0 < u0) u0 = o.u0; if (o.u1 > u1) u1 = o.u1; if (o.v0 < v0) v0 = o.v0; if (o.v1 > v1) v1 = o.v1;
    }
    _eye.u0 = _eye.v0 = 9; _eye.u1 = _eye.v1 = -9;
    if (eye) for (let c = 0; c < 8; c++) {                  // the head and the hands of whoever drives: eye: x y z of the head, and how far it is to the gloves in x and in y
      const r = 0.24 * (this.size === 'large' ? 1.3 : this.scale), h = c & 4 ? 1 : 0, x = eye[0] + eye[3] * h - at[0] + (c & 1 ? r : -r) * xx, y = eye[1] + eye[4] * h - at[1] + (c & 1 ? r : -r) * xy, z = eye[2] - at[2] + (c & 2 ? r * 1.3 : -r * 1.1), deep = x * zx + y * zy + z * zz; if (deep < 0.1) { behind = true; continue; }
      const u = (x * xx + y * xy) / deep, v = (x * yx + y * yy + z * yz) / deep; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; if (u < _eye.u0) _eye.u0 = u; if (u > _eye.u1) _eye.u1 = u; if (v < _eye.v0) _eye.v0 = v; if (v > _eye.v1) _eye.v1 = v;
    }
    _v.tan = Math.max((u1 - u0) / ((area.x1 - area.x0) * aspect), (v1 - v0) / (area.y1 - area.y0)); _v.behind = behind; _v.far = far; _v.x = zx; _v.y = zy; _v.xx = xx; _v.xy = xy; _v.rise = (at[2] - mz) / far; return _v;
  }

  both(p, at, A, B, next, count, blows, t) {
    if (!B) return this.one(p, at, A) + 0.6; const { style, places } = this, a = Math.hypot(A.mid[0] - at[0], A.mid[1] - at[1], A.mid[2] - at[2]) - A.r, b = Math.hypot(B.mid[0] - at[0], B.mid[1] - at[1], B.mid[2] - at[2]) - B.r, near = Math.min(a, b), wall = places[p].wall;
    if (near < (wall ? 0.05 : this.clear)) return -25; const place = places[p], lamps = place.tier === 'stare' && t < 0.1, eye = place.eye ?? null; if (eye && (blows.length || count?.n > 2 || !this.upright[place.side] || !this.turnOf(place.side, t))) return -4;
    const w = this.view(at, A, B, eye); if (w.behind) return -20; const fov = Math.atan(w.tan) * 114.6, [l0, l1] = style.lens, least = Math.tan((l0 * 0.55 * Math.PI) / 360), tan = Math.max(w.tan, least), [oa, ob] = _box, [first, second] = oa.deep < ob.deep ? [oa, ob] : [ob, oa];
    const most = place.tier === 'stare' ? style.first : style.wide; if (fov > most) { let q = -T.off * (lamps ? T.lamps : 1) - (fov - most) * (lamps ? 2 : 0.2); for (const m of blows) q -= this.worth(m) * 0.5; return q; }      // one of them is not in it, and perhaps the one it happens to
    const across = 2 * tan * this.aspect, wa = Math.max((oa.u1 - oa.u0) / across, ((oa.v1 - oa.v0) / (2 * tan)) * 0.75), wb = Math.max((ob.u1 - ob.u0) / across, ((ob.v1 - ob.v0) / (2 * tan)) * 0.75), small = Math.min(wa, wb), large = Math.max(wa, wb);
    let q = (eye ? 1 + T.crew : 1) + T.size * smooth(small, 0.06, 0.26) + T.bulk * smooth(large, 0.2, 0.5) + (place.tier === 'stare' && t < 1.5 ? T.front * smooth(large, 0.08, 0.28) : 0);
    // in the picture in which the lamps are the countdown nobody is missing: neither behind the other one nor behind steel
    if (lamps) q -= 60 * smooth(Math.max(this.track.covered(at, 0, t), this.track.covered(at, 1, t)), 0.25, 0.6) + 30 * (1 - smooth(small, 0.05, 0.10));
    q -= T.wide * (place.tier === 'stare' ? 1.6 : 1) * smooth(fov, l1, style.wide) + T.narrow * (1 - smooth(fov, l0 * 0.55, l0));                          // the lens
    q -= T.far * (this.flat ? 1.8 : 1) * smooth(near, this.near[0], this.near[1]) + T.above * smooth(w.rise, 0.10, 0.5) + (this.size === 'large' && at[2] > 2 ? T.crane : 0) + 8 * smooth(Math.max((at[2] - A.mid[2]) / (a + A.r), (at[2] - B.mid[2]) / (b + B.r)), 0.62, 0.8);                      // how far off, from how high up
    const over = Math.max(0, Math.min(oa.u1, ob.u1) - Math.max(oa.u0, ob.u0)) * Math.max(0, Math.min(oa.v1, ob.v1) - Math.max(oa.v0, ob.v0)), rear = (second.u1 - second.u0) * (second.v1 - second.v0) || 1;
    q -= T.hidden * smooth(over / rear, 0.3, 0.9) * (first.deep < second.deep * 0.98 ? 1 : 0.4);                       // one stands before the other
    if (eye) q -= T.hidden * (smooth(cover(_eye, oa), 0.1, 0.5) + smooth(cover(_eye, ob), 0.1, 0.5));
    if ((oa.u0 + oa.u1) < (ob.u0 + ob.u1)) q += T.left;                                                            // A on the left, where its name is
    if (wall) q -= T.glass + this.along(at, wall, w) + T.kick * Math.max(this.kicked(at, wall, A), this.kicked(at, wall, B)) + (this.posts ? T.bars * this.bars(place, w, tan) + T.post * (this.post(place, A.mid[0], A.mid[1]) + this.post(place, B.mid[0], B.mid[1])) : 0);
    const turn = this.turn(at, A, B, next) / Math.max(0.15, w.tan * 2); q -= T.turn * smooth(turn, 0.5, 2.2);         // the lens has to be swept after them
    if (count?.n > 3) { const d = count.side ? b : a, o = count.side ? a : b; q += 0.5 * (o > d ? 1 : 0) + 0.35 * smooth(count.side ? wb : wa, 0.2, 0.45); }      // the one that lies there is in front, the other waits behind it
    for (const m of blows) {
      const worth = this.worth(m), free = wall && this.over(at, wall, m.at) < this.kick ? 0 : this.track.seen(at, m.at, Math.max(0, m.t - 0.004)), d = Math.hypot(at[0] - m.at[0], at[1] - m.at[1], at[2] - m.at[2]);
      q += worth * (T.seen * smooth(free, 0.2, 0.6) - T.missed - (this.size === 'large' ? 1.3 : 0.25) * smooth(d, this.near[0] * 1.3, this.near[1] * (this.flat ? 1 : 1.2)));
    }
    return q;
  }

  // One alone, close: how it stands there, turns up its weapon, drags a wheel, or runs into the wall far away from the other
  one(p, at, A, side = 0, blows = []) {
    const { style, places } = this, d = Math.hypot(A.mid[0] - at[0], A.mid[1] - at[1], A.mid[2] - at[2]) - A.r; if (d < this.clear * 1.15 || d > this.near[1] * 0.8 || places[p].tier === 'high') return -4;
    const w = this.view(at, A, null); if (w.behind) return -4; const fov = Math.atan(w.tan) * 114.6, [l0, l1] = style.lens; let q = 1.75 - 0.9 * smooth(d, this.near[0] * 1.05, this.near[1] * 0.8) - 0.4 * (1 - smooth(fov, l0 * 0.6, l0)) - 0.5 * smooth(fov, l1 * 0.85, l1 * 1.2) - 0.45 * smooth(w.rise, 0.10, 0.4);
    for (const m of blows) { const worth = this.worth(m); q += m.on === side || m.by === side ? worth * (T.seen * smooth(this.track.seen(at, m.at, Math.max(0, m.t - 0.004)), 0.2, 0.6) - T.missed) : -worth; }
    if (places[p].wall) q -= T.glass + this.along(at, places[p].wall, w) + T.kick * this.kicked(at, places[p].wall, A) + (this.posts ? T.bars * this.bars(places[p], w, Math.max(w.tan, Math.tan((l0 * 0.55 * Math.PI) / 360))) + T.post * this.post(places[p], A.mid[0], A.mid[1]) : 0); return q;
  }

  // Whoever drives and what they drive, side by side in one picture: the same movement twice. The other machine is in it when it is near anyway
  driven(p, at, M, O, count, blows, t) {
    const { style, places } = this, place = places[p], d = Math.hypot(M.mid[0] - at[0], M.mid[1] - at[1], M.mid[2] - at[2]) - M.r; if (d < 0.05 || count?.n > 2 || !this.upright[place.side] || !this.turnOf(place.side, t)) return -4; for (const m of blows) if (m.J > this.track.solid * 0.6) return -8;
    const w = this.view(at, M, null, place.eye); if (w.behind) return -20; const fov = Math.atan(w.tan) * 114.6, [l0, l1] = style.lens, m = _box[0], across = 2 * w.tan * this.aspect, large = Math.max((m.u1 - m.u0) / across, ((m.v1 - m.v0) / (2 * w.tan)) * 0.75); if (fov > style.first + 4) return -T.off - (fov - style.first) * 0.2;
    let q = 1 + T.crew * 0.8 + T.size * smooth(large, 0.08, 0.3) - T.wide * smooth(fov, l1, style.first + 4) - T.narrow * (1 - smooth(fov, l0 * 0.55, l0)) - T.far * smooth(d, this.near[0] * 1.2, this.near[1] * 1.2);
    q -= 2 * T.hidden * smooth(cover(_eye, m), 0.1, 0.5) + T.glass + this.along(at, place.wall, w) * 0.6 + T.kick * this.kicked(at, place.wall, M) + (this.posts ? T.bars * this.bars(place, w, w.tan) * 0.6 + T.post * this.post(place, M.mid[0], M.mid[1]) : 0);
    return O && Math.hypot(O.mid[0] - at[0], O.mid[1] - at[1]) - O.r < 0.3 ? q - 2 : q;
  }

  // Large ones hit each other a few times in a whole round: each of them counts for more. So does the first of a fight, which everybody has been waiting for
  worth(m) { this.first ??= this.track.blows.find((b) => b.J >= this.track.solid); return T.blow * (this.size === 'large' ? 1.6 : m === this.first ? 1.5 : 1) * Math.min(4, (m.J / this.track.solid) ** 0.55); }

  // a look along the wall has the wall itself in the picture: its rail, its posts, the lower part of steel
  along(at, wall, w) { return 0.9 * (1 - smooth(Math.abs(wall === 'x' ? w.x : w.y), 0.35, 0.7)); }

  // how high over the floor the look at a point goes through the wall, and how much of a machine the steel at its foot hides
  over(at, wall, to) { const c = wall === 'x' ? 0 : 1, w = Math.sign(at[c]) * this.track.half, u = (w - at[c]) / (to[c] - at[c] || 1e-6); return at[2] + (to[2] - at[2]) * u; }
  kicked(at, wall, m) { _t[0] = m.mid[0]; _t[1] = m.mid[1]; _t[2] = m.lo[2]; const low = this.over(at, wall, _t); _t[2] = m.hi[2]; const high = this.over(at, wall, _t); return clamp((this.kick - low) / Math.max(0.02, high - low)); }

  // What burns or lies there, in the first seconds after it came off: one look, only while the two are far from each other
  thing(t) {
    const { track } = this, big = (l) => l.items.reduce((a, id) => a + (track.machines[l.side].byId.get(id)?.mass ?? 0), 0) / track.machines[l.side].mass, fire = track.fires.findLast?.((f) => f.t < t - 0.8 && f.t > t - 6); if (fire) return { side: fire.side, item: fire.item, fire: true };
    const off = track.losses.filter((l) => l.body && l.items?.length && l.t < t - 1.4 && l.t > t - 7 && big(l) > 0.025).sort((a, b) => big(b) - big(a))[0]; return off ? { side: off.side, item: off.items[0], fire: false } : null;
  }

  part(p, at, lies, thing, A, B) {
    const place = this.places[p], { scale } = this, d = Math.hypot(at[0] - lies[0], at[1] - lies[1], at[2] - lies[2]), big = this.size === 'large', near = big ? 3 : 0.7 * scale; if (place.wall || place.tier === 'high' || d < near * 0.7 || d > near * 2.4) return -4;
    if (Math.min(Math.hypot(A.mid[0] - at[0], A.mid[1] - at[1]) - A.r, Math.hypot(B.mid[0] - at[0], B.mid[1] - at[1]) - B.r) < this.clear * 1.5) return -4;
    const other = [A, B].some((m) => { const k = ((m.mid[0] - at[0]) * (lies[0] - at[0]) + (m.mid[1] - at[1]) * (lies[1] - at[1])) / (Math.hypot(m.mid[0] - at[0], m.mid[1] - at[1]) * Math.hypot(lies[0] - at[0], lies[1] - at[1]) || 1); return k > 0.94 && Math.hypot(m.mid[0] - at[0], m.mid[1] - at[1]) > d + m.r; });
    return (thing.fire ? 2.3 : 1.5) + (other ? 0.5 : 0) - 0.4 * smooth(d, near, near * 2.4);                      // best with one of them moving behind it
  }

  // how much of the width of the picture the posts of the wall take
  bars(place, w, tan) {
    const { half } = this.track, { posts, post } = this.posts, k = place.wall === 'x' ? 0 : 1, [x, y] = place.at, wall = Math.sign(place.at[k]) * (half + 0.03), wide = tan * this.aspect; let sum = 0;
    for (let n = 0; n <= posts; n++) { const b = -half + ((half * 2) / posts) * n, dx = (k ? b : wall) - x, dy = (k ? wall : b) - y, deep = dx * w.x + dy * w.y; if (deep < 0.05) continue; const u = (dx * w.xx + dy * w.xy) / deep; if (Math.abs(u) < wide * 1.3) sum += (post * 1.15) / deep / (2 * wide); }
    return Math.min(0.5, sum);
  }

  // a post of the wall in the way: 1 in the middle of it
  post(place, x, y) {
    const { half } = this.track, { posts, post } = this.posts, [px, py] = place.at, k = place.wall === 'x' ? 0 : 1, from = k ? py : px, to = k ? y : x, wall = Math.sign(from) * (half + 0.03), u = (wall - from) / (to - from || 1e-6), along = k ? px + (x - px) * u : py + (y - py) * u, gap = (half * 2) / posts;
    const off = Math.abs(along - (Math.round((along + half) / gap) * gap - half)); return 1 - smooth(off, post * 0.8, post * 2.4);
  }

  turn(at, A, B, next) {                                    // rad a second that the middle of the two goes round this place
    const [C, D] = next; if (!C || !D) return 0; const ax = (A.mid[0] + B.mid[0]) / 2 - at[0], ay = (A.mid[1] + B.mid[1]) / 2 - at[1], bx = (C.mid[0] + D.mid[0]) / 2 - at[0], by = (C.mid[1] + D.mid[1]) / 2 - at[1]; return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) / BEAT;
  }

  // --- the chain of shots ------------------------------------------------------------------------------------------------

  // what a cut costs at beat k: much where something lands
  cost(k) { const t = k * BEAT; return T.cut + T.hot * Math.min(3, this.track.heat(t)) + (this.track.busy(t, BEFORE + 0.06, AFTER + 0.06) ? 600 : 0); }

  // from one place to the next: another direction or another size, but on the same side of the two
  change(p, q, k) {
    const { track } = this, a = this.places[p].at, b = this.places[q].at, A = track.sample(0, k * SKIP).mid, B = track.pair ? track.sample(1, k * SKIP).mid : A, mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, ax = a[0] - mx, ay = a[1] - my, bx = b[0] - mx, by = b[1] - my, wx = B[0] - A[0], wy = B[1] - A[1];
    const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)), da = Math.hypot(ax, ay) || 1, db = Math.hypot(bx, by) || 1, sa = (wx * ay - wy * ax) / da / (Math.hypot(wx, wy) || 1), sb = (wx * by - wy * bx) / db / (Math.hypot(wx, wy) || 1); let c = 0;
    if (turn < 0.55) c += 2.0 * (1 - turn / 0.55) * (1 - smooth(Math.abs(Math.log(da / db)), 0.4, 0.9));          // nearly the same picture again: it jumps
    if (sa * sb < 0) c += T.cross * smooth(Math.min(Math.abs(sa), Math.abs(sb)), 0.05, 0.35);                         // left and right change places
    if (this.places[p].tier === this.places[q].tier && this.places[p].at[2] === this.places[q].at[2]) c += 0.35; if (this.places[p].eye && this.places[q].eye) c += 30; return c;
  }

  /**
   * The best chain of shots from beat `from` on, as far as the tape is known. held: the shot that is on already, { p, who, from }: only its end is looked for.
   * A generator, so that it can be stopped after every row. Returns [{ p, who, from, to }], to: null when it goes on beyond what is known
   */
  * chain(from, to, held = null, whole = false) {
    const { style, many } = this, n = to - from, least = Math.round(style.least / BEAT), most = Math.round(style.most / BEAT), usual = style.usual / BEAT, lone = style.lone.map((x) => Math.round(x / BEAT)), brief = [9, Math.round(PART / BEAT)], wide = many * KINDS, cost = [];
    for (let k = from; k < to; k++) { yield* this.row(k); cost.push(this.cost(k)); } cost.push(this.cost(to));
    // summed up, so that the worth of a shot from i to j is one subtraction
    const S = [new Float32Array(wide)]; for (let i = 0; i < n; i++) { const r = this.rows[from + i], a = S[i], b = new Float32Array(wide); for (let c = 0; c < wide; c++) b[c] = a[c] + r[c]; S.push(b); if (i % 16 === 15) yield; }
    const dull = (l, who) => (who === 3 ? 0.8 : who ? 0.4 : l < usual ? T.short * ((usual - l) / (usual * 0.55)) ** 2 : T.long * ((l - usual) / (usual * 0.8)) ** 2);      // too short to be read, too long to stay awake
    // nobody leaves the first picture before the two have met
    // In the yard they start 15 m apart: from there the first blow is 10 to 17 m away. So there one stays until both have started, and then somebody stands where they will meet
    const first = this.track.blows.find((b) => b.J >= this.track.solid)?.t ?? 99, away = this.size === 'large' && first > START + BEFORE + 0.2, met = from === 0 || (held && this.places[held.p].tier === 'stare') ? Math.round((away ? START : first + AFTER) / BEAT) : 0;
    const TOP = 10, short = Math.min(least * 2, 30), best = Array(n + 1); best[n] = [];
    const begin = (i, c, age = 0) => {                      // the best end for a shot of candidate c that begins at i, or goes on there after `age` beats
      const p = Math.floor(c / KINDS), who = c % KINDS, brief1 = away && from + i - age === 0 && this.places[p].tier === 'stare', l0 = brief1 ? Math.round(START / BEAT) : who === 3 ? brief[0] : who && !this.places[p].eye ? lone[0] : least, l1 = who === 3 ? brief[1] : who ? lone[1] : Math.round(most * 1.6); let top = -1e9, end = null, then = null;
      for (let l = Math.max(1, Math.min(l0 - age, n - i)); l <= Math.max(1, l1 - age); l++) {
        const j = i + l; let v = S[j][c] - S[i][c]; if (l + age < l0) v -= whole || j < n ? 4 : 0; if (from + j < met && l + age < 70) v -= 3;
        if (j === n) { v -= who ? 1.5 : 0; if (v > top) { top = v; end = null; then = null; } break; }
        v -= (brief1 && l + age < usual ? 0 : dull(l + age, who)) + cost[j]; for (const x of best[j]) { if (v + x.v <= top) break; const y = v + x.v - this.change(p, x.p, from + j) - (who && x.who ? (who === 3 && x.who === 3 ? 50 : 1.2) : 0); if (y > top) { top = y; end = j; then = x; } }
      }
      return { p, who, c, i, end, then, v: top };
    };
    const good = (i, many_) => {                            // the candidates that are worth trying at i
      const a = S[i], b = S[Math.min(n, i + short)], one = S[Math.min(n, i + lone[0])], list = []; let low = -1e9;
      for (let c = 0; c < wide; c++) { if (i + from && this.places[(c / KINDS) | 0].tier === 'stare') continue; const v = c % KINDS ? ((one[c] - a[c]) * short) / lone[0] : b[c] - a[c]; if (v <= low) continue; list.push([v, c]); if (list.length >= many_ * 2) { list.sort((x, y) => y[0] - x[0]); list.length = many_; low = list[many_ - 1][0]; } }
      return list.sort((x, y) => y[0] - x[0]).slice(0, many_).map((x) => x[1]);
    };
    for (let i = n - 1; i > 0; i--) { const list = good(i, 26); yield; best[i] = list.map((c) => begin(i, c)).filter((x) => x.v > -1e8).sort((a, b) => b.v - a.v).slice(0, TOP); yield; }
    let x = null;
    if (held) x = begin(0, held.p * KINDS + held.who, from - held.from);
    else { const last = this.shots.at(-1); for (const c of from ? good(0, 48) : this.places.flatMap((x, p_) => (x.tier === 'stare' ? [p_ * KINDS] : []))) { const y = begin(0, c); if (last) y.v -= this.change(last.p, y.p, from); if (!x || y.v > x.v) x = y; } }
    const out = []; for (; x; x = x.then) out.push({ p: x.p, who: x.who, from: from + x.i, to: x.end == null ? null : from + x.end }); if (held && out[0]) out[0].from = held.from; return out;
  }

  // --- in time with the picture ----------------------------------------------------------------------------------------------

  get end() { return Math.floor((this.track.known - 0.15) / BEAT); }

  // Goes on planning. What is decided lies at least a second ahead, and is decided only when enough of the tape behind it is known
  work(ms, t = 0) {
    const until = performance.now() + ms, { track } = this; track.read();
    while (performance.now() < until) {
      if (!this.job) {
        const last = this.shots.at(-1), end = this.end, whole = track.tape.ended; if (last && !last.open) return; if (this.tried != null && !whole && end < this.tried + 5) return;
        const held = last ? { p: last.p, who: last.kind, from: Math.round(last.t0 / BEAT) } : null, from = held ? Math.max(held.from + 1, Math.floor((t + 1.2) / BEAT)) : 0; if (end - from < (last ? 4 : 30) && !(whole && !last && end > 4)) { if (whole && last) last.open = false; return; }
        const to = Math.min(end, from + Math.round((this.style.most * 1.6 + this.style.least + 4) / BEAT)); this.tried = to === end ? end : null; this.job = { it: this.chain(from, to, held, whole && to === end), whole: whole && to === end, to };
      }
      const { value, done } = this.job.it.next(); if (done) { const { job } = this; this.job = null; this.take(value, job); }
    }
  }

  // the first shots of a chain are decided when enough of the tape lies behind them
  take(list, { whole, to }) {
    const last = this.shots.at(-1); if (last?.open) this.shots.pop();
    for (const x of list) {
      const sure = x.to != null && (whole || x.to * BEAT < to * BEAT - this.style.least - 1.5); this.shots.push(this.shot(x, sure ? x.to * BEAT : Infinity)); if (!sure) { if (whole) this.shots.at(-1).open = false; break; }
    }
  }

  shot({ p, who, from }, t1) { const place = this.places[p]; return { p, tier: place.tier, from: place.at, wall: place.wall, eye: place.eye ?? null, kind: who, who: who === 0 ? 'both' : who === 3 ? 'part' : who - 1, ...(who === 3 ? (({ side, item }) => ({ on: side, thing: item }))(this.thing((from + 1) * BEAT) ?? { side: 0, item: null }) : null), t0: from * BEAT, t1, open: t1 === Infinity }; }

  at(t) {
    let s = this.shots.findLast?.((x) => t >= x.t0 - 1e-6); if (s && t < s.t1) return s; const { track } = this; track.read();
    // nobody has thought about this second yet: somebody has jumped here, or the tape has only just come
    if (!s || !this.shots.length || t >= s.t1) { const from = Math.max(0, Math.floor(t / BEAT)), end = this.end; this.job = null; this.tried = null; if (s) this.shots.length = this.shots.indexOf(s) + 1; else this.shots.length = 0; if (end - from < 4) return s ?? this.stopgap(t); const it = this.chain(from, Math.min(end, from + Math.round(8 / BEAT))); let x = it.next(); while (!x.done) x = it.next(); const f = x.value[0]; this.shots.push(this.shot({ ...f, from }, Infinity)); return this.shots.at(-1); }
    return s;
  }

  // the best place for both at one moment, without a thought of what comes after
  place(t) { const k = Math.max(0, Math.floor(t / BEAT)), it = this.row(k); while (!it.next().done); const row = this.rows[k]; let p = 0; for (let k = 0; k < this.many; k++) if (row[k * KINDS] > row[p * KINDS]) p = k; return p; }
  best(t) { return this.places[this.place(t)].at; }
  stopgap(t) { return this.shot({ p: this.place(t), who: 0, from: Math.floor(t / BEAT) }, Infinity); }
}
const cover = (a, b) => (Math.max(0, Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0)) * Math.max(0, Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0))) / ((b.u1 - b.u0) * (b.v1 - b.v0) || 1);      // how much of b lies behind a
const _t = [0, 0, 0], _v = { tan: 0, behind: false, far: 0, rise: 0, x: 0, y: 0 }, _box = [0, 1].map(() => ({ u0: 0, u1: 0, v0: 0, v1: 0, deep: 1 })), _eye = { u0: 0, u1: 0, v0: 0, v1: 0 };
export { AFTER, BEFORE };
