// How sharp things are, measured on the finished shape: nobody says that something is a blade, it is one or it isn't.
//
//   measureEdges(b)     once for every build, after the sweeps of the rotors are there. Adds
//     item.edges        [{ a, b, n1, n2, angle, radius, how, material, length }]    mm, frame of the robot, the longest first, 24 at most.
//                       Everything sharper than a square corner, and every corner somebody has ground. A curved one is one entry: a and b
//                       are its ends, `path` all its corners
//     item.points       [{ at, dir, angle, radius, how, material }]                 tips, dir out of the material. 12 at most
//     link.sweep.slabs[k].edge = { '1': EDGE, '-1': EDGE }                          what its teeth show to the work, for either way round
//     link.way          1 | -1 | 0      the way round in which its teeth lean forward more. 0: no difference, null in the finished robot
//   crestsOf(mesh, { marks, radius, how })      all convex edges of a solid, mm: what the lists above are made of
//   toothEdge(crests, { at, axis, r, toothH, from, to }, sense)       the edge a zone of teeth cuts with
//   keelEdge(crests, { …, teeth }, sense)                             the same for a blade that spins flat: its edge runs along the arm
//   runsOf(slabs, toothy, stuff)             neighbouring slices with the same teeth of the same stuff: the zones of sim/machine.js
//   edgesOfSlabs(bodies, slabs, { at, axis })   the same for a rotor that has changed in a fight (sim/machine.js)
//
// Angles come from the shape. How round the corner itself is can't be in it: that is how the edge was made (core/edge.js MADE),
// and grinding or honing it by hand leaves a mark of it in `work.edges` (core/craft.js).

import { featureEdges, meshOf, vector, Bvh } from './geometry.js';
import { MADE } from './edge.js';

const { dot, cross, minus, plus, times, length, unit } = vector;
const { acos, asin, atan2, cos, max, min, abs, sqrt, PI } = Math;
const DEG = 180 / PI;

const MOST = 24, TIPS = 12;
const BLUNT = 130;                 // degrees between its faces from which on a corner is no edge
const SQUARE = 80;                 // sharper than that is told of even when nobody ground it
const FLAT = 2;                    // mm between two corners that together are one blunt edge
const HAMMER = 2;                  // mm: rounder than that and nobody calls it an edge
const GENTLE = 3;                  // degrees between two faces that belong to one round corner, at least
const ROUND = 15;                  // mm: rounder than that is a shape and no corner any more
const MOST_ROUND = 165;            // degrees it may turn. More, and it is a rod
const THIN = 4;                    // degrees: thinner than that is no edge but a splinter of the arithmetic
const LONG = 4;                    // mm: shorter is no edge anybody has to be told of
const OUT = 1;                     // mm under the skin that one would stretch over the thing: what lies deeper meets nothing (letters cut into a plate)
const TIP = 65;                    // degrees: a cone that opens wider is no point
const RIDGE = 125;                 // degrees one edge may turn at a tip. More, and it is the end of a blade
const MANY = 500;                  // corners in a solid from which on nobody looks for flats between them

// ---- on one solid -------------------------------------------------------------------------------------

/** marks: [{ a, b, radius, how }] of what was ground by hand. radius: of everything else. */
export function crestsOf(mesh, { marks = [], radius = MADE.cut, how = 'as cut' } = {}) {
  const all = [], bends = [];
  for (const { a, b, n1, n2, angle, convex } of featureEdges(mesh, GENTLE)) {
    const e = { a, b, n1, n2, angle: 180 - angle, radius, how, length: length(minus(b, a)) };
    if (convex && e.length > 0.05 && e.angle > THIN) (e.angle < BLUNT ? all : bends).push(e);
  }
  const list = all.length < MANY ? flatsOf(joined(all)) : all;
  if (bends.length > 1 && bends.length < 4 * MANY) list.push(...roundsOf(joined(bends)));
  for (const e of list) {
    const middle = times(plus(e.a, e.b), 0.5);
    for (const m of marks) if (m.radius < e.radius && toLine(middle, m.a, m.b) < 0.6) { e.how = m.how; e.radius = max(m.radius, Math.round(1e3 * (e.flat ?? 0)) / 1e3); }
  }
  return list;
}

const toLine = (p, a, b) => {
  const d = minus(b, a), f = max(0, min(1, dot(minus(p, a), d) / max(1e-9, dot(d, d))));
  return length(minus(p, plus(a, times(d, f))));
};

// Triangles cut a straight edge into bits: put together what goes on in the same direction between the same two faces.
function joined(list) {
  const at = new Map(), key = (p) => p.map((x) => Math.round(x * 200)).join(',');
  const out = [];
  for (const e of [...list].sort((p, q) => q.length - p.length)) {
    const way = unit(minus(e.b, e.a));
    const on = [key(e.a), key(e.b)].flatMap((k) => at.get(k) ?? []).find((o) => !o.gone && abs(dot(o.way, way)) > 0.9999
      && ((dot(o.n1, e.n1) > 0.9995 && dot(o.n2, e.n2) > 0.9995) || (dot(o.n1, e.n2) > 0.9995 && dot(o.n2, e.n1) > 0.9995)));
    if (!on) { const one = { ...e, way }; out.push(one); put(one); continue; }
    const s = [e.a, e.b, on.a, on.b].map((p) => [dot(minus(p, on.a), on.way), p]).sort((p, q) => p[0] - q[0]);
    Object.assign(on, { a: s[0][1], b: s[3][1], length: s[3][0] - s[0][0] });
    put(on);
  }
  return out.map(({ way, ...e }) => e);

  function put(e) { for (const p of [e.a, e.b]) { const k = key(p); if (!at.has(k)) at.set(k, []); at.get(k).push(e); } }
}

// A corner that somebody rounded or chamfered is drawn as strips that turn a little each: together they are one corner, and it is that round.
function roundsOf(list) {
  if (list.length > MANY) return [];
  const way = list.map((e) => unit(minus(e.b, e.a))), next = list.map(() => []);
  for (let i = 0; i < list.length; i++) {
    for (let k = i + 1; k < list.length; k++) {
      if (abs(dot(way[i], way[k])) < 0.999) continue;
      const [e, o] = [list[i], list[k]];
      const strip = (dot(e.n1, o.n2) > 0.9995 && dot(e.n1, o.n1) < 0.9995) || (dot(e.n2, o.n1) > 0.9995 && dot(e.n2, o.n2) < 0.9995)
        || (dot(e.n1, o.n1) > 0.9995 && dot(e.n2, o.n2) < 0.9995) || (dot(e.n2, o.n2) > 0.9995 && dot(e.n1, o.n1) < 0.9995);
      if (!strip) continue;
      const wide = toLine(times(plus(o.a, o.b), 0.5), e.a, e.b);
      if (wide > 0.01 && wide < ROUND) { next[i].push([k, wide]); next[k].push([i, wide]); }
    }
  }
  const out = [], seen = new Set();
  for (let i = 0; i < list.length; i++) {
    if (seen.has(i) || next[i].length !== 1) continue;                       // start at an end of a row; a tube has none
    const row = [i];
    let width = 0;
    seen.add(i);
    for (let on = next[i][0]; on && !seen.has(on[0]); on = next[row.at(-1)].find(([k]) => !seen.has(k))) { row.push(on[0]); width += on[1]; seen.add(on[0]); }
    const turn = row.reduce((n, k) => n + 180 - list[k].angle, 0);
    if (row.length < 2 || turn < 180 - BLUNT || turn > MOST_ROUND) continue;
    const r = Math.round(1e3 * width / (turn / DEG)) / 1e3, e = list[row[row.length >> 1]];
    if (r > ROUND) continue;
    // the two faces it lies between: those of its first and last strip that no other strip of the row has
    const outer = (k, m) => { const [p, q] = [list[k], list[m]]; return max(dot(p.n1, q.n1), dot(p.n1, q.n2)) > max(dot(p.n2, q.n1), dot(p.n2, q.n2)) ? p.n2 : p.n1; };
    out.push({ ...e, n1: outer(row[0], row[1]), n2: outer(row.at(-1), row.at(-2)), angle: 180 - turn, radius: max(e.radius, r), length: max(...row.map((k) => list[k].length)) });
  }
  return out;
}

// A knife that ends in a face two millimetres wide is a blunt edge with that flat, and not two corners of a hundred degrees.
function flatsOf(list) {
  const gone = new Set();
  const way = list.map((e) => unit(minus(e.b, e.a)));
  for (let i = 0; i < list.length; i++) {
    if (gone.has(i) || list[i].angle < 90) continue;
    for (let k = i + 1; k < list.length; k++) {
      if (gone.has(k) || list[k].angle < 90 || abs(dot(way[i], way[k])) < 0.999) continue;
      const [e, o] = [list[i], list[k]];
      const wide = toLine(times(plus(o.a, o.b), 0.5), e.a, e.b);
      if (!(wide < FLAT) || wide > 0.5 * min(e.length, o.length)) continue;
      const between = [[e.n1, e.n2, o.n1, o.n2], [e.n1, e.n2, o.n2, o.n1], [e.n2, e.n1, o.n1, o.n2], [e.n2, e.n1, o.n2, o.n1]].find(([p, , q]) => dot(p, q) > 0.9995);
      if (!between) continue;
      const [, n1, , n2] = between, angle = 180 - acos(max(-1, min(1, dot(n1, n2)))) * DEG;
      if (angle > 90 || angle < 3) continue;
      const flat = wide / (2 * cos(angle / 2 / DEG));
      // A blade ground over its last fifth has that flat only there: what goes on beyond stays the corner it was
      const on = (x) => [x.a, x.b].map((p) => dot(minus(p, zero), way[i])), zero = e.a, both = [e, o].map((x) => ({ x, ends: on(x) }));
      const lo = max(...both.map(({ ends }) => min(...ends))), hi = min(...both.map(({ ends }) => max(...ends)));
      if (hi - lo < 0.5 * min(e.length, o.length)) continue;
      for (const { x, ends: [from, to] } of both) {
        const { a, b } = x, at = (h) => plus(a, times(minus(b, a), (h - from) / (to - from)));
        const over = [[min(from, to), lo], [hi, max(from, to)]].filter(([p, q]) => q - p > 1);
        for (const [p, q] of over) { list.push({ ...x, a: at(p), b: at(q), length: q - p }); way.push(way[i]); }
        if (over.length) Object.assign(x, { a: at(from < to ? lo : hi), b: at(from < to ? hi : lo), length: hi - lo });
      }
      gone.add(k);
      Object.assign(e, { n1, n2, angle, flat, radius: max(e.radius, flat), a: times(plus(e.a, nearer(e.a, o)), 0.5), b: times(plus(e.b, nearer(e.b, o)), 0.5) });
      break;
    }
  }
  return list.filter((_, k) => !gone.has(k));
}

const nearer = (p, { a, b }) => (length(minus(p, a)) < length(minus(p, b)) ? a : b);

/**
 * Tips. How much of all directions a corner fills follows from how far the surface turns at the edges that leave it; as a
 * cone of the same size that is one angle. Corners closer together than a hundredth of the thing are one, and it is that blunt.
 */
export function pointsOf(mesh, { radius = MADE.cut, how = 'as cut', marks = [] } = {}) {
  const edges = featureEdges(mesh, 1);
  if (edges.length > 6000) return [];
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { a } of edges) { lo = lo.map((x, k) => min(x, a[k])); hi = hi.map((x, k) => max(x, a[k])); }
  const near = min(4, max(0.4, 0.01 * length(minus(hi, lo))));
  const group = new Map(), find = (k) => { while (group.has(k)) k = group.get(k); return k; };
  for (const e of edges) if (length(minus(e.b, e.a)) < near) { const [p, q] = [find(e.from), find(e.to)]; if (p !== q) group.set(p, q); }
  const tips = new Map();
  for (const e of edges) {
    const [p, q] = [find(e.from), find(e.to)];
    if (p === q) continue;
    for (const [k, own, other] of [[p, e.a, e.b], [q, e.b, e.a]]) {
      const t = tips.get(k) ?? { turn: 0, most: 0, at: [], dir: [0, 0, 0] };
      t.turn += (e.convex ? 1 : -1) * e.angle / DEG;
      t.most = max(t.most, e.convex ? e.angle : 0);
      t.at.push(own);
      t.dir = plus(t.dir, times(unit(minus(own, other)), e.angle));
      tips.set(k, t);
    }
  }
  const out = [];
  for (const { turn, most, at, dir } of tips.values()) {
    const share = 2 * PI - turn;
    if (!(share > 0.002) || share >= 2 * PI || most > RIDGE || at.length < 3) continue;
    const angle = 2 * acos(1 - share / (2 * PI)) * DEG;
    if (angle > TIP) continue;
    const middle = times(at.reduce(plus, [0, 0, 0]), 1 / at.length), wide = max(...at.map((p) => length(minus(p, middle))));
    if (wide > 1.5 * near) continue;                                       // the rim of a hole, not a tip
    const mark = marks.find((m) => toLine(middle, m.a, m.b) < 0.6 + wide);
    out.push({ at: middle, dir: unit(dir), angle, radius: max(mark?.radius ?? radius, wide), how: mark?.how ?? how });
  }
  return out.sort((p, q) => p.angle - q.angle).slice(0, TIPS);
}

// ---- on a rotor -------------------------------------------------------------------------------------------

/**
 * What the teeth of a zone show to the work when they turn this way: the average over the corners in the outer third that lead,
 * weighed by their length and by how far out they stand. from, to, r, toothH in mm, along the axis from `at`.
 */
export function toothEdge(crests, zone, sense = 1) {
  const sum = tally();
  for (const e of crests) {
    const c = crossing(e, zone, sense);
    if (!c || c.rho < zone.r - 0.35 * zone.toothH) continue;
    const { up, way, line, along } = c;
    if (abs(along) > 0.94) continue;                                                      // runs along its path: a side, not a front
    // The rim between a round nose and the flank of the tooth: it runs down beside the cut and not across it
    if (abs(dot(line, zone.axis)) < 0.3 && max(abs(dot(e.n1, zone.axis)), abs(dot(e.n2, zone.axis))) > 0.9) continue;
    const [front, back] = dot(e.n1, way) > dot(e.n2, way) ? [e.n1, e.n2] : [e.n2, e.n1];
    // A tooth that slides on its long back has its steep side behind it: that one looks straight back, and it is an edge all the same
    if (dot(front, way) < 0.17 || dot(back, up) < -0.2 || max(dot(front, up), dot(back, up)) < 0.1) continue;
    sum.add(e, max(e.length * c.share, 0.01) * (c.rho / zone.r) ** 8, {
      rake: atan2(-dot(front, up), dot(front, way)) * DEG, relief: atan2(-dot(back, way), dot(back, up)) * DEG, slant: asin(min(1, abs(along))) * DEG,
    });
  }
  return sum.edge();
}

/**
 * A blade that spins flat, a bar or a sickle, has its edge along the arm: it runs from the tip towards the axle, and its two faces
 * open up and down instead of forwards and back. It goes into a wall as an axe does. That is an edge of its own kind, a KEEL, and
 * core/edge.js reckons with it as one (`keel`). It leads when nothing flat stands in front of it, and when it makes up most of what
 * the outer third of all teeth meets the work with, weighed by how far out it stands as everything else is.
 */
export function keelEdge(crests, zone, sense = 1) {
  const sum = tally(), inner = zone.r - 0.35 * zone.toothH;
  let covered = 0;
  for (const e of crests) {
    const c = crossing(e, zone, sense, inner);
    if (!c) continue;
    const { up, way, line, along } = c;
    if (abs(dot(line, zone.axis)) > 0.5 || abs(along) > 0.94) continue;
    // What goes ahead, seen along the edge. It has to come between the two faces: a flat front has its corners beside it.
    const ahead = unit(minus(way, times(line, along))), turn = (n) => atan2(dot(cross(n, ahead), line), dot(n, ahead)) * DEG;
    const [a, b] = [turn(e.n1), turn(e.n2)];
    if (a * b >= 0 || abs(a) + abs(b) >= 180 || min(abs(a), abs(b)) < FACING) continue;
    const outwards = dot(line, up) < 0 ? -1 : 1;
    sum.add(e, max(e.length * c.share, 0.01) * (c.rho / zone.r) ** 8, { rake: asin(outwards * along) * DEG, relief: 0, slant: 0 });
    covered += c.ends[1] ** 9 - c.ends[0] ** 9;
  }
  return covered > MOSTLY * zone.teeth * (zone.r ** 9 - inner ** 9) ? { ...sum.edge(), keel: true } : null;
}
const MOSTLY = 0.6;                // one arm of two is not enough
const FACING = 8;                  // degrees between a face and what lies ahead of it, less than that and the face is what arrives

/** The piece of an edge that lies in a zone, and from `inner` on: how much of it, how far out its middle is, and how it stands there. */
function crossing(e, { at, axis, from, to }, sense, inner = 0) {
  const along = minus(e.b, e.a), on = (f) => plus(e.a, times(along, f)), [ha, hb] = [dot(minus(e.a, at), axis), dot(minus(e.b, at), axis)];
  const lo = max(from - 0.5, min(ha, hb)), hi = min(to + 0.5, max(ha, hb));
  if (lo > hi) return null;
  let cut = abs(hb - ha) > 1e-6 ? [(lo - ha) / (hb - ha), (hi - ha) / (hb - ha)].sort((p, q) => p - q) : [0, 1];
  const off = (p) => { const d = minus(p, at); return minus(d, times(axis, dot(d, axis))); };
  if (inner > 0) {
    // where the straight line comes out of the circle: |a + f d| = inner
    const a = off(e.a), d = minus(off(e.b), a), A = dot(d, d), B = dot(a, d), root = B * B - A * (dot(a, a) - inner * inner);
    if (A > 1e-9 && root > 0) {
      const [f, g] = [(-B - sqrt(root)) / A, (-B + sqrt(root)) / A];                      // between the two it is inside
      const parts = [[cut[0], min(cut[1], f)], [max(cut[0], g), cut[1]]].filter(([p, q]) => q > p);
      if (!parts.length) return null;
      cut = parts.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0];
    } else if (length(a) < inner) return null;
  }
  const radial = off(on((cut[0] + cut[1]) / 2)), rho = length(radial), up = times(radial, 1 / rho), way = times(cross(axis, up), sense), line = unit(along);
  return { rho, up, way, line, along: dot(line, way), share: abs(cut[1] - cut[0]), ends: cut.map((f) => length(off(on(f)))).sort((p, q) => p - q) };
}

function tally() {
  const KEYS = ['rake', 'relief', 'slant'], sum = { w: 0, angle: 0, radius: 0, rake: 0, relief: 0, slant: 0 }, how = new Map(), of = new Map();
  const mean = (k) => Math.round(1e3 * sum[k] / sum.w) / 1e3, most = (map) => [...map].sort((p, q) => q[1] - p[1])[0]?.[0] ?? null;
  return {
    add(e, w, lies) {
      sum.w += w;
      sum.angle += w * e.angle;
      sum.radius += w * e.radius;
      for (const k of KEYS) sum[k] += w * lies[k];
      how.set(e.how, (how.get(e.how) ?? 0) + w);
      if (e.material) of.set(e.material, (of.get(e.material) ?? 0) + w);
    },
    edge: () => (sum.w ? { angle: mean('angle'), rake: mean('rake'), relief: mean('relief'), slant: mean('slant'), radius: mean('radius'), how: most(how), material: most(of) } : null),
  };
}

// A tooth on which nothing leads: a post, a hammer, a bar that is round all over. Then its nose is as round as the outline is up there
// (geometry.js measures how wide it is a little below the top). If a corner does lie across there and only stands the wrong way, it is
// taken for what most teeth are.
const worn = (s, crests, { at, axis, r, toothH, from, to }) => {
  const near = crests.some((e) => {
    const d = minus(times(plus(e.a, e.b), 0.5), at), h = dot(d, axis);
    return h > from - 1 && h < to + 1 && length(minus(d, times(axis, h))) > r - 0.35 * toothH && abs(dot(unit(minus(e.b, e.a)), axis)) > 0.5;
  });
  const half = 500 * (s.toothW || 0), below = min(2, 0.3 * toothH), nose = 1 / (2 * below / max(half, 0.1) ** 2 + 1 / r);
  return near ? plain(s.material) : { ...plain(s.material), radius: Math.round(1e3 * max(MADE.cut, min(ROUND, nose))) / 1e3, how: 'round' };
};

/** A square corner from the saw: what a tooth is taken for that has no edge anybody can find. */
export const plain = (material = null) => ({ angle: 90, rake: 0, relief: 0, slant: 0, radius: MADE.cut, how: 'as cut', material });

const DIFFERS = 8;                 // degrees of rake, less than that and it is the same both ways round
const CUTS = -15;                  // degrees: a front that leans back further only strikes, and then it is all the same which one it is

/** How well an edge goes in, as degrees of rake: the faces of a keel lean by this much to both sides. */
const leans = (e) => e.rake + (e.keel ? 90 - e.angle / 2 : 0);

/**
 * Neighbouring slices with the same teeth on the same radius make one zone, as long as their teeth are of the same stuff: a core
 * of steel between two cheeks of foam is a steel tooth as wide as the core, and not one of foam or one as wide as all three.
 */
export function runsOf(slabs, toothy, stuff = (s) => s.material) {
  const runs = [];
  for (const s of [...slabs].sort((a, b) => a.from - b.from)) {
    const last = runs.at(-1)?.at(-1);
    const same = last && abs(s.from - last.to) < 0.002 && toothy(s) === toothy(last)
      && abs(s.r - last.r) < 0.06 * max(s.r, last.r)
      && (!toothy(s) || (Math.round(s.teeth) === Math.round(last.teeth) && stuff(s) === stuff(last)));
    if (same) runs.at(-1).push(s);
    else runs.push([s]);
  }
  return runs;
}

/** bodies: [{ crests, material }], by the numbers in slab.item. at in mm. Writes slab.edge, returns the way round that cuts better. */
export function edgesOfSlabs(bodies, slabs, { at, axis }) {
  let better = 0, all = 0, best = [0, 0];
  const far = max(...slabs.map((s) => (s.teeth > 0 ? s.r : 0)));
  const zoneOf = (r, toothH, from, to) => ({ at, axis, r: 1000 * r, toothH: 1000 * toothH, from: 1000 * from, to: 1000 * to });
  for (const s of slabs) {
    if (!(s.teeth > 0)) continue;
    const crests = bodies[s.item]?.crests ?? [];
    const zone = zoneOf(s.r, s.toothH, s.from, s.to);
    s.edge = Object.fromEntries([1, -1].map((sense) => [sense, toothEdge(crests, zone, sense) ?? worn(s, crests, zone)]));
  }
  // The keel of a flat blade lies at one height, and the slices over and under it follow behind it: it is the edge of all of them.
  // Its two arms may be two parts
  for (const run of runsOf(slabs, (s) => s.teeth > 0)) {
    if (!(run[0].teeth > 0)) continue;
    const top = run.reduce((a, b) => (b.r > a.r ? b : a)), zone = { ...zoneOf(top.r, top.toothH, run[0].from, run.at(-1).to), teeth: Math.round(top.teeth) };
    const crests = new Set(bodies.flatMap((b) => (b.crests ?? []).filter((e) => !top.material || (e.material ?? b.material ?? top.material) === top.material)));
    for (const sense of [1, -1]) {
      const keel = keelEdge(crests, zone, sense);
      if (keel) for (const s of run) s.edge[sense] = { ...keel };
    }
  }
  for (const s of slabs) {
    if (!(s.teeth > 0) || s.r < 0.8 * far) continue;                          // a pulley beside the disc has no say
    const w = (s.to - s.from) * s.r;
    better += w * (leans(s.edge[1]) - leans(s.edge[-1]));
    best = [1, -1].map((sense, k) => best[k] + w * leans(s.edge[sense]));
    all += w;
  }
  return all && abs(better / all) > DIFFERS && max(...best) / all > CUTS ? Math.sign(better) : 0;
}

// ---- on a whole build -----------------------------------------------------------------------------------------

/** How a part got its corners, unless somebody went over them. */
const madeAs = (raw) => (raw.process === 'print' ? { radius: MADE.printed, how: 'as printed' } : { radius: MADE.cut, how: 'as cut' });

// Measured once for a part, wherever it is used and however often.
function ofRaw(raw) {
  raw.sharp ??= (() => {
    const as = { marks: raw.work?.edges ?? [], ...madeAs(raw) };
    const crests = crestsOf(raw.mesh, as), points = raw.isPart ? pointsOf(raw.mesh, as) : [];
    if (raw.isPart && crests.some((e) => told(e, as.radius))) {
      const deep = underSkin(raw.solid);
      for (const e of crests) if (told(e, as.radius)) e.inside = deep(times(plus(e.a, e.b), 0.5)) > OUT;
    }
    // A steel tooth on an aluminium body cuts with steel: whose corner is it?
    if (raw.joined?.length) {
      const trees = [raw.rest, ...raw.joined].map((p) => (p?.solid && !p.solid.isEmpty() ? { tree: new Bvh(meshOf(p.solid)), material: p.material ?? raw.material } : null));
      const whose = (q) => trees.reduce((best, t, k) => { const d = t?.tree.closest(q)?.d ?? Infinity; return d < best.d - 0.01 ? { d, k } : best; }, { d: Infinity, k: 0 }).k;
      for (const e of crests) { e.piece = whose(times(plus(e.a, e.b), 0.5)); e.material = trees[e.piece]?.material ?? raw.material; }
      for (const p of points) p.material = trees[whose(p.at)]?.material ?? raw.material;
    }
    return { crests, points };
  })();
  return raw.sharp;
}

export function measureEdges(b) {
  const placed = new Map();
  const crestsIn = (item) => {
    if (!placed.has(item)) {
      const { crests } = ofRaw(item.raw), own = item.material;
      placed.set(item, crests.map((e) => ({ ...e, a: item.toWorld(e.a), b: item.toWorld(e.b), n1: item.dirWorld(e.n1), n2: item.dirWorld(e.n2), material: e.material ?? own })));
    }
    return placed.get(item);
  };
  for (const item of b.items) {
    item.edges = [];
    item.points = [];
    if (!item.isPart || item.sticker) continue;
    const { crests, points } = ofRaw(item.raw), made = madeAs(item.raw).radius;
    if (crests.some((e) => told(e, made))) item.edges = chained(crestsIn(item).filter((e) => told(e, made))).slice(0, MOST);
    item.points = points.map((p) => ({ ...p, at: item.toWorld(p.at), dir: item.dirWorld(p.dir), material: p.material ?? item.material }));
  }
  for (const link of b.links) {
    link.way = 0;
    if (!link.sweep?.slabs?.length || link.wheel) continue;
    const done = b.cached('sweep', `edges|${link.sweepKey}`, () => {
      const slabs = link.sweep.slabs.map((s, k) => ({ ...s, item: k }));
      const bodies = link.sweep.slabs.map((s) => ({ crests: b.items[s.item] ? crestsIn(b.items[s.item]).filter((e) => s.piece === null || s.piece === undefined || (e.piece ?? 0) === s.piece) : [] }));
      for (const k of link.items) if (b.items[k].isPart && !b.items[k].sticker && !link.sweep.slabs.some((s) => s.item === k)) bodies.push({ crests: crestsIn(b.items[k]) });
      const way = edgesOfSlabs(bodies, slabs, link);
      return { way, edges: slabs.map((s) => s.edge ?? null) };
    });
    link.way = done.way;
    link.sweep.slabs = link.sweep.slabs.map((s, k) => (done.edges[k] ? { ...s, edge: done.edges[k] } : s));
  }
  return b;
}

const told = (e, made) => !e.inside && e.radius < HAMMER && (e.angle < SQUARE || e.radius < 0.8 * made);

/** → how many mm a point lies under the skin one would stretch over the solid */
function underSkin(solid) {
  const hull = solid.hull(), { v, i } = meshOf(hull), planes = new Map();
  hull.delete();
  const at = (k) => [v[3 * i[k]], v[3 * i[k] + 1], v[3 * i[k] + 2]];
  for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [at(k), at(k + 1), at(k + 2)], n = cross(minus(b, a), minus(c, a)), l = length(n);
    if (l > 1e-6) { const u = times(n, 1 / l); planes.set(u.map((x) => Math.round(x * 500)).join(), [u, dot(u, a)]); }
  }
  const all = [...planes.values()];
  return (p) => all.reduce((least, [u, d]) => min(least, d - dot(u, p)), Infinity);
}

/** A blade that curves is one edge, however many corners it is drawn with. */
function chained(list) {
  const key = (p) => p.map((x) => Math.round(x * 50)).join(','), ends = new Map(), left = new Set(list), out = [];
  for (const e of list) for (const p of [e.a, e.b]) { const k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(e); }
  const goesOn = (e, at) => {
    const next = (ends.get(key(at)) ?? []).filter((o) => o !== e && left.has(o) && abs(o.angle - e.angle) < 6 && abs(o.radius - e.radius) < 0.3 * e.radius
      && abs(dot(unit(minus(o.b, o.a)), unit(minus(e.b, e.a)))) > 0.75);
    return next.length === 1 ? next[0] : null;
  };
  for (const e of [...list].sort((p, q) => q.length - p.length)) {
    if (!left.delete(e)) continue;
    const path = [e.a, e.b], all = [e];
    for (const front of [false, true]) {
      for (let at = e; ;) {
        const end = front ? path[0] : path.at(-1), next = goesOn(at, end);
        if (!next) break;
        left.delete(next);
        all.push(next);
        const far = key(next.a) === key(end) ? next.b : next.a;
        if (front) path.unshift(far); else path.push(far);
        at = next;
      }
    }
    const long = all.reduce((s, x) => s + x.length, 0);
    const { a, b, piece, flat, ...one } = e;
    if (long >= LONG) out.push({ a: path[0], b: path.at(-1), ...one, length: long, ...(all.length > 1 ? { path } : {}) });
  }
  return out.sort((p, q) => q.length - p.length);
}

