// The views before and after the fight, and how a lens is laid on things. CAMERA. During the fight the director chooses by himself (client/director.js).
//
//   place(stage, { name, side, k }, out, track)  → { from: [x, y, z], to: [x, y, z], fov, focus, up }      up: null, or which way is up when one looks straight down
//   aim(from, points, area, least, most, aspect, out)   → the direction and the lens that lay all these points into `area`; returns the lens it would need
//
// EVENT says what is to be seen (a name of VIEWS, a side, how far along 0 … 1), this file says from where. `fov` is the height of the picture in degrees.
// A view ends with a cut, never with a flight. Inside a view the camera moves at most 0.25 m/s, `rise` is the one exception.
//
// Every place is given for A (left, heading +x) in metres from the middle of the box, 7 m wide for a small match and 24 m for a large one; B is the mirror image
// in x. What stands there is not assumed: the machine is looked at where it is now (stage.fighters), its builder or pilot where stage.people[side].eye() says.
import { Vector3 } from 'three';

const V = Vector3, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, DEG = Math.PI / 180;
const tanOf = (fov) => Math.tan((fov * DEG) / 2), fovOf = (tan) => (Math.atan(tan) * 2) / DEG;

// free part of the picture: everything, the upper two thirds with words under it, the lower part under a name
const ALL = { x0: -0.9, x1: 0.9, y0: -0.86, y1: 0.86 }, OVER = { x0: -0.86, x1: 0.86, y0: -0.36, y1: 0.80 };

export function aim(from, points, area, least, most, aspect, out) {
  const z = _z.set(0, 0, 0); for (const p of points) z.add(p); z.divideScalar(points.length || 1).sub(from); const away = z.length() || 1; z.divideScalar(away); let tan = 0.3;
  for (let n = 0; n < 4; n++) {
    const x = _x.crossVectors(z, _up).normalize(), y = _y.crossVectors(x, z); let u0 = 9, u1 = -9, v0 = 9, v1 = -9;
    for (const p of points) { const d = _w.subVectors(p, from), deep = Math.max(0.12, d.dot(z)), u = d.dot(x) / deep, v = d.dot(y) / deep; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    tan = Math.max((u1 - u0) / ((area.x1 - area.x0) * aspect), (v1 - v0) / (area.y1 - area.y0)); const got = clamp(tan, tanOf(least), tanOf(most));
    z.addScaledVector(x, (u0 + u1) / 2 - ((area.x0 + area.x1) / 2) * got * aspect).addScaledVector(y, (v0 + v1) / 2 - ((area.y0 + area.y1) / 2) * got).normalize();
  }
  if (z.z < -0.985) { z.z = -0.985; z.normalize(); }
  out.fov = clamp(fovOf(tan), least, most); out.focus = away; out.from = from.toArray(); out.to = [from.x + z.x * away, from.y + z.y * away, from.z + z.z * away]; return fovOf(tan);
}

// --- who stands where now ------------------------------------------------------------------------------------------------

// One machine as it stands in the picture, also while a lift or a cart carries it: { mid, points, size, tall, way: heading, home }
function standing(stage, side) {
  const f = stage.fighters[side], g = f.group; g.updateMatrix(); const pose = f.out ?? new Float64Array(7), t = stage.t ?? 0, points = f.outline(stage.tape, t, []).map((p) => p.clone().applyMatrix4(g.matrix)), mid = new V(); let low = 9, high = -9;
  for (const p of points) { mid.add(p); low = Math.min(low, p.z); high = Math.max(high, p.z); } mid.divideScalar(points.length || 1); if (!points.length) mid.copy(f.at).applyMatrix4(g.matrix);
  const known = stage.tape.pose(f.first, 0, pose), home = new V(known ? pose[0] : side ? stage.place.size * 0.31 : -stage.place.size * 0.31, known ? pose[1] : 0, 0);
  return { f, points, mid, low, high, size: f.size, tall: f.tall, whole: Math.max(f.size, f.tall * 0.55), home, way: side ? -1 : 1 };
}
// Nobody, as long as the body of whoever speaks is still being made: two gloves in the dark are no picture
const headOf = (stage, side) => { const p = stage.people?.[side] ?? stage.pilots?.[side], at = p?.worker && !p.worker.figure?.body ? null : p?.eye?.(new V()); return at && Number.isFinite(at.x) ? at : null; };
const round = (p, r) => [new V(p.x - r, p.y - r, p.z - r), new V(p.x + r, p.y + r, p.z + r), new V(p.x + r, p.y - r, p.z + r * 0.4), new V(p.x - r, p.y + r, p.z - r * 1.6)];

// the lens that holds all of a tall one, and no narrower than `least`
const whole = (from, m, least) => Math.min(60, Math.max(least, m.tall > m.size * 1.2 ? fovOf((m.tall * 0.62) / Math.max(0.5, Math.hypot((from.x ?? from[0]) - m.mid.x, (from.y ?? from[1]) - m.mid.y, (from.z ?? from[2]) - m.mid.z))) : 0));
// How much the other machine is in the way of a picture of this one from there: 0 not at all, as before every fight, 1 and more: the lens stands in it
function between(s, m, x, y) {
  const o = s.other(); if (!o) return 0; const dx = x - m.mid.x, dy = y - m.mid.y, l = Math.hypot(dx, dy) || 1, along = clamp(((o.mid.x - m.mid.x) * dx + (o.mid.y - m.mid.y) * dy) / l, 0, l);
  return 1.5 * clamp((o.size + 0.2 * s.s - Math.hypot(o.mid.x - m.mid.x - (dx / l) * along, o.mid.y - m.mid.y - (dy / l) * along)) / (0.35 * s.s));
}
// A mech that stands upright, from its breast up and from where it looks: from head to foot it is a thin line in a wide picture
const _turn = new Float64Array(7);
// which way it looks now, as an angle on the floor
function facing(s, m) { const [, , , x, y, z, w] = s.stage.tape.pose(m.f.first, s.stage.t, _turn) ? _turn : [0, 0, 0, 0, 0, s.way < 0 ? 1 : 0, s.way < 0 ? 0 : 1]; return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)); }
// A place so far in front of a large one and so far to its side. Before a fight nobody stands there; in a corner the other one often does, locked into
// it or lying on it: then the nearest place round it from which one sees who is meant, and not the back of the other one
function before(s, m, ahead, aside) {
  const front = facing(s, m), r = Math.hypot(ahead, aside), wish = -s.way * Math.atan2(aside, ahead), lim = s.half - 0.4;
  const [a, k] = s.once('before', () => { let best = [wish, 1], most = -99; for (const k of [1, 0.75]) for (const a of [wish, -wish, ...[0.8, 1.2, 1.6, 2, 2.5].flatMap((x) => [-s.way * x, s.way * x]), Math.PI]) { const x = m.mid.x + Math.cos(front + a) * r * k, y = m.mid.y + Math.sin(front + a) * r * k, v = -0.3 * Math.abs(a - wish) - between(s, m, x, y) - (Math.abs(x) > lim || Math.abs(y) > lim ? 0.7 : 0) - (k < 1 ? 0.2 : 0); if (v > most) { most = v; best = [a, k]; } } return best; });
  return [m.mid.x + Math.cos(front + a) * r * k, m.mid.y + Math.sin(front + a) * r * k];
}
function upright(s, m) {
  const up = m.points.filter((p) => p.z > m.low + 0.5 * (m.high - m.low)), tall = m.high - m.low, r = m.size + tall * mix(0.98, 0.92, s.k), lim = s.half - 0.05, front = facing(s, m);
  const at = s.once('upright', () => { let best = 0.5, most = -9; for (const a of [-0.5, 0.5, -0.9, 0.9, -1.4, 1.4]) { const px = m.mid.x + Math.cos(front + a) * r, py = m.mid.y + Math.sin(front + a) * r, v = -0.3 * Math.abs(a) - between(s, m, px, py) - (Math.abs(px) > lim || Math.abs(py) > lim ? 0.7 : 0) + ((a > 0) === s.across ? 0.12 : 0); if (v > most) { most = v; best = a; } } return best; });
  s.hold([m.mid.x + Math.cos(front + at) * r, m.mid.y + Math.sin(front + at) * r, m.low + tall * 0.66], up, OVER, 14, 40);
}

// Whoever drives a large one, through the glass of its own cab, from as near as one stands to a person. Neither the other machine nor a bar of its own may stand
// before the face: every place round the head is asked, and there may be none. → true, or false and nothing is done
const AWAY = [2.5, 3.2, 4.1, 5.2], ROUND = [0.35, -0.35, 0.6, -0.6, 0.1, -0.1, 0.85, -0.85, 1.1, -1.1], HIGH = [0.04, 0.22, -0.14];
const crowded = (s, m) => { const o = s.big ? s.other() : null; return Boolean(o && m.f.cab && Math.hypot(o.mid.x - m.mid.x, o.mid.y - m.mid.y) < m.size + o.size + 2.5); };
function seated(s, m = s.one()) {
  const { cab } = m.f, { track } = s, head = cab?.group ? headOf(s.stage, s.side) ?? cab.eye(new V()) : null; if (!head || !track) return false;
  const kept = s.once('seat', () => {
    const t = clamp(s.stage.t ?? 0, 0, Math.max(0, track.known - 0.02)), zero = cab.group.localToWorld(new V()), axis = (v) => cab.group.localToWorld(v.clone()).sub(zero).normalize(), f = axis(cab.ahead), l = axis(cab.left), u = axis(new V(0, 0, 1)), lim = s.half - 0.35, list = [], spots = [[0, 0, 0], [0.13, 0, 0], [-0.13, 0, 0], [0, 0, 0.14], [0, 0, -0.2]].map(([x, y, z]) => head.clone().addScaledVector(l, x).addScaledVector(f, y).addScaledVector(u, z).toArray());
    for (const r of AWAY) for (const a of ROUND) for (const e of HIGH) {
      const d = new V().addScaledVector(f, Math.cos(a) * Math.cos(e)).addScaledVector(l, Math.sin(a) * Math.cos(e)).addScaledVector(u, Math.sin(e)), p = head.clone().addScaledVector(d, r), at = p.toArray(); if (p.z < 0.25 || Math.abs(p.x) > lim || Math.abs(p.y) > lim) continue;
      if ([[0.4, 0, 0], [0, 0.4, 0], [0, 0, 0.4]].some((w) => track.crossed(at.map((x, c) => x - w[c]), at.map((x, c) => x + w[c]), t, 0))) continue;
      const free = spots.filter((q) => !track.crossed(at, q, t, 0.95)).length; if (free < 4) continue;
      // the other one, near and dark before the lens, takes the picture away although the line to the face is free
      const left = new V(-d.y, d.x, 0).normalize(); let dark = 0; for (const [x, z] of [[-0.75, 0.3], [0, 0.4], [0.75, 0.3], [-0.75, 0], [0.75, 0], [-0.75, -0.35], [0, -0.4], [0.75, -0.35]]) if (track.crossed(at, [head.x + left.x * x * r * 0.4, head.y + left.y * x * r * 0.4, head.z + z * r * 0.4], t, 0, 1 - s.side)) dark += 1 / 8;
      if (dark > 0.4) continue; list.push({ p, d, r, v: 0.5 * free - 2.4 * dark - 0.5 * Math.abs(Math.abs(a) - 0.35) - 0.22 * Math.abs(r - 3) - (e < 0 ? 0.1 : 0) - ((a > 0) === s.across ? 0 : 0.25) - 0.4 * clamp((1.0 - p.z) / 0.7) });
    }
    list.sort((a, b) => b.v - a.v); const into = (p) => cab.group.worldToLocal(p.clone()); return list.slice(0, 24).find(({ d, r }) => !cab.between || [0, 2].every((k) => { const q = new V().fromArray(spots[k]); return cab.between(into(q.clone().addScaledVector(d, Math.min(r, 1.7))), into(q.clone().addScaledVector(d, 0.2))) === Infinity; })) ?? false;
  });
  if (!kept) return false; const p = head.clone().addScaledVector(kept.d, kept.r * mix(1.04, 0.96, s.k)); s.hold(p.toArray(), round(head, 0.28), OVER, 12, 46); return true;
}

// --- the views ------------------------------------------------------------------------------------------------------------

// at(side, k, X, Y, Z): a place of the table, mirrored for B and as large as the box
const VIEWS = {
  // both drawings on the dark floor, from high up at the front wall
  sheet(s) { s.look(s.p(0, mix(-3.10, -3.0, s.k), mix(2.35, 2.5, s.k)), s.p(0, -0.10, 0), 60); },
  // one drawing with its title, readable
  drawing(s) { s.look(s.p(-2.17, mix(-1.42, -1.34, s.k), mix(1.62, 1.66, s.k)), s.p(-2.17, -0.18, 0), 22); },
  // the lift goes past the lens at eye height, and the lens goes down with it. From below one would see only a plate
  passing(s) { const m = s.one(); s.look(s.p(-1.05, -1.75, 1.95), [m.mid.x, m.mid.y, m.mid.z + 0.12 * s.s], 27); },
  landing(s) { const m = s.one(), from = s.p(-0.95, -1.75, 0.50); s.look(from, [m.mid.x, m.mid.y, mix(m.mid.z + 0.10 * s.s, (m.low + m.high) / 2, clamp(m.tall - 0.4))], whole(from, m, 27)); },
  // from above: the machine goes onto its own drawing
  rolling(s) { const m = s.one(), from = s.p(-1.72, -1.05, 1.95); s.look(from, [mix(m.home.x, m.mid.x, 0.5), 0, s.big ? 0 : m.tall > 0.5 ? m.tall * 0.4 : 0], whole(from, m, 33)); },
  // builder and machine in one picture, from in front of the other one; the words lie under them
  speak(s) {
    const m = s.one(), head = headOf(s.stage, s.side); if (crowded(s, m) && seated(s, m)) return;      // in a corner the other one stands in the way of any larger picture
    // a small mech: its pilot stands behind it, outside the glass. The mech from the floor to the head, and beside it, not behind it, whoever speaks.
    // From the front of the hall (y < 0), where the light of the evening comes from
    if (!s.big && head && Math.abs(head.x) > s.half) {
      const a = Math.atan2(m.mid.y - head.y, (m.mid.x - head.x) * m.way) - 0.8, D = Math.max(1.5, m.tall * 1.6 + m.size * 1.6) * mix(1, 0.96, s.k);
      s.hold([m.mid.x + m.way * Math.cos(a) * D, clamp(m.mid.y + Math.sin(a) * D, -s.half + 0.4, s.half - 0.4), Math.max(0.3, m.low + m.tall * 0.6)], [...m.points, ...round(head, 0.2)], OVER, 16, 50); return;
    }
    // whoever drives stands outside the glass, two metres from the machine: any other picture of the two would cut both
    if (!s.big && s.stage.people?.[s.side]?.place === 'edge') { VIEWS.works(s); return; }
    const from = s.big ? [...before(s, m, m.size * 1.9 + mix(2.3, 2.0, s.k), m.size * 0.9 + 0.4), 0.45] : s.p(mix(-0.55, -0.63, s.k), -0.62, 0.24); s.hold(from, head ? [...m.points, ...round(head, 0.17 * s.s)] : m.points, OVER, 16, s.big ? 54 : 36);
  },
  // the machine alone, its weapon forward. From the side on which its builder does not stand behind it. view.across: from the other side
  face(s) {
    const m = s.one(); if (s.stage.kind === 'mech' && !s.big && m.high - m.low > 0.5 && m.high - m.low > m.size * 2) { upright(s, m); return; }
    // a crane that points up is no face: of a large one the cab belongs to the picture
    if (m.tall > 0.55 && m.tall > m.size * 1.2) { const cab = s.big ? headOf(s.stage, s.side) : null, up = m.points.filter((p) => p.z > Math.min(m.low + 0.5 * (m.high - m.low), cab ? cab.z - 0.7 : Infinity)), r = m.size + m.tall * mix(0.95, 0.9, s.k); s.hold([m.mid.x + m.way * r * 0.9, m.mid.y - (s.across ? -1 : 1) * r * 0.45, m.low + m.tall * 0.62], up.length ? up : m.points, OVER, 14, s.big ? 52 : 40); return; }
    const head = headOf(s.stage, s.side), r = (0.72 + m.size * (s.big ? 1.75 : 1.45)) * mix(1, 0.95, s.k); let best = null, most = -9;
    for (const a of !s.across ? [-0.95, -0.7, -0.45, 0.45, 0.7, 0.95] : [2.1, 2.4, -2.1, -2.4]) { const x = m.mid.x + m.way * Math.cos(a) * r, y = m.mid.y + Math.sin(a) * r, off = head ? Math.abs(wrap(Math.atan2(head.y - y, head.x - x) - Math.atan2(m.mid.y - y, m.mid.x - x))) : 1, v = Math.min(off, 0.75) - Math.abs(a) * 0.25 - (a > 0 ? 0.05 : 0) - between(s, m, x, y); if (v > most) { most = v; best = [x, y, Math.max(0.10, m.tall * 0.7)]; } }
    s.hold(best, m.points, OVER, 14, s.big ? 52 : 34);
  },
  // both, from the place that was found for it (view.at: show/shots.js, opening): one behind the other, through the wall. Here the lamps go on and the fight begins
  stare(s) {
    const { at } = s, from = at ? [...at] : s.p(s.big ? -4.0 : -3.92, -2.6, s.big ? 1 : 0.64), outside = Math.abs(from[0]) > s.half ? 1 : 0; from[outside] += (from[outside] > 0 ? 1 : -1) * 0.2 * (1 - s.k) * s.s;
    s.hold(from, s.both(), { ...ALL, y1: 0.7 }, s.big ? 26 : 14, s.big ? 62 : 50);
  },
  // whoever drives a large one, in its cab, near. view.otherwise: what is shown when nothing of them can be seen
  seat(s) { if (!seated(s)) VIEWS[s.otherwise](s); },
  // whoever is left, from low in front of it; the words lie under it
  winner(s) { const m = s.one(), [x, y] = s.ring(m, m.whole * 2.2 + (s.big ? 3.0 : 0.75), Math.atan2(-m.mid.y, -m.mid.x) + 0.45), k = mix(1.04, 0.98, s.k); s.hold([m.mid.x + (x - m.mid.x) * k, m.mid.y + (y - m.mid.y) * k, s.big ? 0.6 : 0.22], m.points, OVER, 16, s.big ? 50 : 36); },
  // the one that lies there, and what the other says over it
  // one part of a machine, close: what broke, or where it was. view.item: its id
  part(s) {
    const m = s.one(), at = s.stage.fighters[s.side].itemAt?.(s.item, new V()) ?? m.mid, r = s.big ? 0.75 : 0.17 * s.s, way = Math.atan2(at.y - m.mid.y, at.x - m.mid.x);
    // beside two tonnes that lean on each other a place is looked for from which nothing hides it, with whoever has lost it behind it
    if (s.big && s.track) {
      const { track } = s, t = clamp(s.stage.t ?? 0, 0, Math.max(0, track.known - 0.02)), lim = s.half - 0.35, here = [at.x, at.y, Math.max(0.12, at.z)], i = track.machines[s.side]?.byId.get(s.item), size = i ? clamp(Math.hypot(...i.hi.map((x, c) => x - i.lo[c])) * 0.45, 0.25, 0.9) : r;
      const from = s.once('part', () => { let best = null, most = 0.4; for (const far of [1.5, 2.0, 2.8, 4.0]) for (const z of [0.5, 1.1, 1.9]) for (let a = 0; a < 6.2; a += 0.35) {
        const f = [at.x + Math.cos(a) * far, at.y + Math.sin(a) * far, z]; if (Math.abs(f[0]) > lim || Math.abs(f[1]) > lim || [m, s.other()].some((o) => o && Math.hypot(f[0] - o.mid.x, f[1] - o.mid.y) < o.size) || [[0.5, 0, 0], [0, 0.5, 0], [0, 0, 0.4]].some((w) => track.crossed(f.map((x, c) => x - w[c]), f.map((x, c) => x + w[c]), t, 0))) continue;
        const v = 2 * track.seen(f, here, t) - 0.3 * Math.abs(far - 1.7) - 0.35 * Math.abs(z - 1.1) - 0.5 * between(s, { mid: at }, f[0], f[1]) + 0.35 * Math.cos(a - Math.atan2(at.y - m.mid.y, at.x - m.mid.x)); if (v > most) { most = v; best = f; } } return best; });
      if (from) { s.hold([from[0], from[1], from[2] * mix(1, 0.88, s.k)], round(at, size), OVER, 12, 50); return; }
    }
    // it lies somewhere by itself: close to it, and whoever has lost it stands behind it if the box has room for that
    if (Math.hypot(at.x - m.mid.x, at.y - m.mid.y) > m.size * 1.15) {
      const far = s.big ? 3.4 : 0.8 * s.s, lim = s.half - 0.1, turn = s.once('part', () => [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI].find((a) => Math.max(Math.abs(at.x + Math.cos(way + a) * far), Math.abs(at.y + Math.sin(way + a) * far)) < lim && between(s, { mid: at }, at.x + Math.cos(way + a) * far, at.y + Math.sin(way + a) * far) < 0.2) ?? Math.PI);
      s.hold([at.x + Math.cos(way + turn) * far, at.y + Math.sin(way + turn) * far, at.z + (s.big ? 1.1 : 0.26 * s.s) * mix(1, 0.8, s.k)], round(at, r), OVER, 12, s.big ? 50 : 40); return;
    }
    const [x, y] = s.ring(m, m.size + (s.big ? 2.2 : 0.62 * s.s), (Math.hypot(at.x - m.mid.x, at.y - m.mid.y) < 0.03 * s.s ? Math.atan2(-m.mid.y, -m.mid.x) : way) + 0.35);
    s.hold([x, y, Math.max(s.big ? 0.5 : 0.12 * s.s, at.z + (s.big ? 0.5 : 0.16 * s.s) * mix(1, 0.7, s.k))], round(at, r), OVER, 12, s.big ? 50 : 40);
  },
  loser(s) { const m = s.one(), o = s.other(), [x, y] = s.ring(m, m.whole * 2.1 + (s.big ? 3.0 : 0.6), o ? Math.atan2(m.mid.y - o.mid.y, m.mid.x - o.mid.x) + 0.5 : 0.6), k = mix(1.03, 0.98, s.k); s.hold([m.mid.x + (x - m.mid.x) * k, m.mid.y + (y - m.mid.y) * k, s.big ? 0.5 : 0.17], m.points, OVER, 16, s.big ? 50 : 38); },
  // the one that is being counted, from close to the floor, and the other one waiting behind it
  count(s) {
    const m = s.one(), o = s.other(), [x, y] = s.ring(m, m.whole * 1.7 + (s.big ? 2.6 : 0.55), o ? Math.atan2(m.mid.y - o.mid.y, m.mid.x - o.mid.x) + 0.3 : 0.6), wide = s.big ? 54 : 40, area = { ...ALL, y1: 0.6 }; _from.set(x, y, s.big ? 0.5 : 0.13 * s.s);
    if (!o || aim(_from, [...m.points, ...o.points], area, 16, wide, s.aspect, s.out) > wide) aim(_from, m.points, area, 16, wide, s.aspect, s.out);
  },
  // from beside the wreck up to under the lid, until one looks straight down: the wreck, and what came off as far as there is room for it without the wreck
  // getting small. k is where it is, not when. alone: what came off is no longer looked for, the result page leaves only a strip of the window
  rise(s) {
    const m = s.one(), { k } = s, top = s.stage.place.lid - 0.12 * s.s, own = m.size * 1.2, most = Math.max(own * 1.7, 0.9 * s.s), lo = [m.mid.x - own, m.mid.y - own], hi = [m.mid.x + own, m.mid.y + own], air = 0.15 * s.s;
    for (const p of s.lost()) { const a = [Math.min(lo[0], p.x - air), Math.min(lo[1], p.y - air)], b = [Math.max(hi[0], p.x + air), Math.max(hi[1], p.y + air)]; if ((b[1] - a[1]) / 2 > most || (b[0] - a[0]) / 2 / s.aspect > most) continue; [lo[0], lo[1], hi[0], hi[1]] = [...a, ...b]; }
    if (s.alone) { lo[0] = mix(lo[0], m.mid.x - own, s.alone); lo[1] = mix(lo[1], m.mid.y - own, s.alone); hi[0] = mix(hi[0], m.mid.x + own, s.alone); hi[1] = mix(hi[1], m.mid.y + own, s.alone); }
    // as little as possible of what lies behind the wall
    const reach = Math.max((hi[1] - lo[1]) / 2, (hi[0] - lo[0]) / 2 / s.aspect), inside = (at, r, own_) => { const lim = Math.max(0, s.half + 0.25 * s.s - r); return clamp(at, Math.max(-lim, own_ - r * 0.6), Math.min(lim, own_ + r * 0.6)); }, mid = [inside((lo[0] + hi[0]) / 2, reach * s.aspect, m.mid.x), inside((lo[1] + hi[1]) / 2, reach, m.mid.y)];
    const way = Math.atan2(-m.mid.y, -m.mid.x) + 0.45, a = [...s.ring(m, m.whole * 2.2 + 0.75 * s.s, way), 0.24 * s.s], wide = clamp(fovOf(reach / (top - 0.1)), 16, 74), over = k * k * (3 - 2 * k);
    s.look([mix(a[0], mid[0], k), mix(a[1], mid[1] - 0.05 * s.s, k), mix(a[2], top, k)], [mix(m.mid.x, mid[0], over), mix(m.mid.y, mid[1], over), mix(m.mid.z, 0, k)], mix(33, wide, k)); s.out.up = [0, k * k, 1 - k * k];
  },
  wreck(s) { s.k = 1; VIEWS.rise(s); },
  // large ones. Low, close, a lens as wide as an eye: a foot or a wheel in front, the head cut off or far up
  gate(s) { const m = s.one(); s.look([m.home.x + m.way * 1.2, m.home.y - 2.4, 1.7], [m.mid.x, m.mid.y, Math.min(1.5, m.tall * 0.55)], 42); },
  feet(s) { const m = s.one(); s.look([m.mid.x + m.way * 1.3, m.mid.y - m.size * 0.62 - 1.5, 0.35], [m.mid.x, m.mid.y, Math.max(0.55, m.tall * 0.32)], 50); },
  over(s) { const m = s.one(), o = s.other() ?? m; s.look([m.mid.x - m.way * (m.size + 1.2), m.mid.y - 1.4, Math.max(2.4, m.high * 1.02 + 0.3)], [o.mid.x, o.mid.y, o.tall * 0.55], 30); },
  // small mech: whoever drives it puts the headset on and is in it
  hood(s) { const m = s.one(), head = headOf(s.stage, s.side); if (!head) { VIEWS.face(s); return; } s.look([head.x + m.way * 0.95 * s.s, head.y - 0.42 * s.s, head.z - 0.04 * s.s], [head.x, head.y, head.z - 0.06 * s.s], 24); },
  // whoever drives a small mech, at work beside the box: all of them, however large they are, and the words under them. view.across: from the other side
  works(s) {
    const head = headOf(s.stage, s.side); if (!head) { VIEWS.face(s); return; }
    const f = s.stage.people?.[s.side]?.worker?.figure, high = Math.max(0.21, f?.body ? f.head.distanceTo(f.pos) : 0), glass = s.stage.people?.[s.side]?.pilot?.glass?.() ?? [], x = [-1.05 * high, 1.05 * high], z = [-1.3 * high, Math.max(0.95 * high, ...glass.map((p) => p.z - head.z + 0.05))], far = Math.max(1, high / 0.3);
    s.hold([head.x + s.way * (s.across ? 1.6 : 1.75) * far, head.y + (s.across ? -0.5 : 1) * mix(0.95, 0.75, s.k) * far, head.z + 0.2], z.flatMap((up) => x.flatMap((a) => x.map((b) => new V(head.x + a, head.y + b, head.z + up)))), OVER, 16, 44);
  },
  floor(s) { const [a, b] = [s.one(0), s.one(1)], far = (Math.abs(a.mid.x - b.mid.x) / 2 + Math.max(a.whole, b.whole)) / (Math.tan((52 * Math.PI) / 360) * s.aspect * 0.86); s.hold([(a.mid.x + b.mid.x) / 2, s.big ? -Math.min(s.half - 0.9, Math.max(5.2, far)) : -5.2, 0.35], [...a.points, ...b.points], { ...ALL, y1: 0.95 }, 40, 52); },
  // up the steps, over the bow and into the seat: whoever climbs, and the cab it climbs into, from where one sees it (view.at: show/entrance.js), or from beside the bow, a little under it
  boards(s) {
    const m = s.one(), { cab } = m.f, head = headOf(s.stage, s.side); if (!cab || !head) { VIEWS.feet(s); return; } const seat = cab.eye(new V());
    s.hold(s.at ? [...s.at] : [seat.x + m.way * mix(3.5, 3.3, s.k), seat.y - 2.9, Math.max(1.1, seat.z * 0.72)], [...round(head, 0.3), ...round(seat, s.at ? 0.36 : 0.55)], ALL, s.at ? 20 : 24, 50);
  },
  // in its cab with it, behind its shoulder: what it sees, and what its hands do
  cabin(s) { const { cab } = s.one().f; if (!cab) { VIEWS.over(s); return; } const { from, to, fov } = cab.lens('dash', new V(), new V()); s.look(from.toArray(), to.toArray(), fov); },
  cab(s) { const m = s.one(); if (crowded(s, m) && seated(s, m)) return; const head = headOf(s.stage, s.side) ?? new V(m.mid.x, m.mid.y, m.tall * 0.8); const [x, y] = before(s, m, 8.4, 3.2); s.look([x, y, Math.max(1.7, head.z + 0.2)], [head.x, head.y, head.z - 0.12], 10); },
};
export const NAMES = Object.keys(VIEWS);

export function place(stage, view, out = {}, track = null) {
  const side = view.side ?? 0, big = stage.size === 'large', s = big ? 1 : (stage.place.size ?? 7) / 7, way = side ? -1 : 1, half = (stage.place.size ?? 7) / 2, seen = [], aspect = stage.camera.aspect;
  const tool = {
    track, otherwise: view.otherwise ?? 'winner', stage, side, big, s, way, half, at: view.at, item: view.item, across: Boolean(view.across), k: clamp(view.k ?? 0), alone: clamp(view.alone ?? 0), out, aspect,
    once: (name, make) => { const kept = view.kept ?? {}; return (kept[name] ??= make()); },      // a choice that holds as long as the view does
    p: (x, y, z) => [way * x * (big ? half / 3.5 : s), y * (big ? half / 3.5 : s), z * (big ? 1.7 : s)],
    one: (k = side) => (seen[k] ??= standing(stage, k)), other: () => (stage.fighters[1 - side] ? tool.one(1 - side) : null), both: () => stage.fighters.flatMap((f, k) => tool.one(k).points),
    look(from, to, fov) { Object.assign(out, { from, to, fov: Math.min(76, aspect < 1.2 ? fov * Math.min(1.7, 1.55 / aspect) : fov), focus: Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) }); },
    hold(from, points, area, least, most) { aim(_from.fromArray(from), points, area, least, most * (aspect < 1.2 ? 1.6 : 1), aspect, out); },
    // a place round a machine, r m away, as near to that direction as the walls and the other one allow. It holds as long as the view does
    ring(m, r, wish) {
      return tool.once('ring', () => {
        const lim = half - (big ? 0.6 : 0.10 * s), o = tool.other(); let best = [clamp(m.mid.x + Math.cos(wish) * r, -lim, lim), clamp(m.mid.y + Math.sin(wish) * r, -lim, lim)], top = -99;
        for (let n = 0; n < 48; n++) for (const k of [1, 0.8, 1.3]) {
          const a = wish + (n / 48) * Math.PI * 2, x = m.mid.x + Math.cos(a) * r * k, y = m.mid.y + Math.sin(a) * r * k; if (Math.abs(x) > lim || Math.abs(y) > lim) continue;
          const near = o && o !== m ? segment(m.mid.x, m.mid.y, x, y, o.mid.x, o.mid.y) - o.size : 9, v = -Math.abs(wrap(a - wish)) - (k === 1 ? 0 : 0.15) - (near < (big ? 1.2 : 0.2) ? 5 : 0); if (v > top) { top = v; best = [x, y]; }
        }
        return best;
      });
    },
    // what came off and lies within reach
    lost() {
      const m = tool.one(), list = [], [near, low] = big ? [7, 1.8] : [2.3 * s, 0.6 * s]; if (!track) return list;
      for (const l of track.losses) if (l.side === side && l.body && l.t <= stage.t) for (const id of l.items) { const [x, y, z] = track.where(side, id, stage.t, [0, 0, 0]); if (Math.hypot(x - m.mid.x, y - m.mid.y) < near && z < low) list.push(new V(x, y, z)); }
      return list;
    },
  };
  const torn = view.name === 'cabin' && (stage.fighters[side].cab?.torn ?? null) !== null;          // no seat, no look over somebody's shoulder
  out.up = null; (torn ? VIEWS.over : VIEWS[view.name] ?? VIEWS.stare)(tool); return out;
}

// how near a point comes to the line between two others: nobody stands in the picture
function segment(ax, ay, bx, by, px, py) { const dx = bx - ax, dy = by - ay, k = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(ax + dx * k - px, ay + dy * k - py); }
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const _x = new V(), _y = new V(), _z = new V(), _w = new V(), _up = new V(0, 0, 1), _from = new V();
