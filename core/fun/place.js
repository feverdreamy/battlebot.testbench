// Finds the spot on the real surface that somebody means, and how a thing lies there.
//
//   sceneOf(robot)                     robot: a compiled one, or a model: { items: [{ id, name, link, mesh }], links }
//   settle(scene, look, need)          → { places: [Place], notes: [text] }. Throws a sentence when it cannot be done
//     look    { on, face, at, along, turn, tilt, count, gap, both, … } as it stands in a design
//   faceOf(scene, look)                which side is meant, and how large it is
//     need    { lies: 'flat' | 'bend' | 'point' | 'path' | 'print', foot: [w, h] mm, wide: mm across a path, long: mm along it }
//
// Place, millimetres in the robot's frame at rest:
//   item, on      number and id of what it is fixed to
//   at, out, up   the middle of its foot, the way it stands off the surface, its top
//   pad           mm of soft pad under a stiff foot, where the surface is not even
//   roll          { at, axis, R } when the surface there is round: soft things and print are rolled round it
//   path          { p: [[x,y,z], …], n: [[x,y,z], …], long, closed } for what runs along a line
//   held          0..1, how much of the foot has something under it
//   mirrored      it is the twin on the other side
import { Sight, Skin, add, cross, dot, sub, unit } from './surface.js';
import { outlineOf } from './outline.js';
import { alongOf, nameOfWay, whereOf } from './where.js';

const { abs, cos, hypot, max, min, round, sin, sqrt, PI } = Math;
const SIX = [[[0, 0, 1], 1], [[1, 0, 0], 1], [[0, 1, 0], 0.8], [[0, -1, 0], 0.8], [[-1, 0, 0], 0.7], [[0, 0, -1], 0.12]];

// ---------------------------------------------------------------------------------------------------------------

export function sceneOf({ items, links = [] }, unpack = (m) => m) {
  const scene = { items: items.map((it, k) => {
    let skin = null;
    return { id: it.id, name: it.name, link: it.link ?? 0, number: k, hidden: !!it.sticker || !it.mesh, made: it.kind === 'part', turns: links[it.link]?.type === 'spin', get skin() {
      return (skin ??= new Skin(unpack(it.mesh)));
    }, set skin(s) { skin = s; } };
  }), byId: new Map(items.map((it, k) => [it.id, k])), links: new Map(), sights: new Map() };
  links.forEach((l, k) => {
    const own = scene.items.filter((it) => it.link === k && !it.hidden).map((it) => it.number);
    if (own.length && !scene.byId.has(l.id)) scene.links.set(l.id, own);
  });
  return scene;
}

export function sightOf(scene, target, way) {
  const key = `${[...target].join()}|${way.map((x) => x.toFixed(3)).join()}`;
  if (!scene.sights.has(key)) {
    if (scene.sights.size > 40) scene.sights.clear();
    scene.sights.set(key, new Sight(scene.items, target, way));
  }
  return scene.sights.get(key);
}

// The side that shows most of it, with a liking for the top and the front
function bestWay(scene, target) {
  const list = SIX.map(
    ([way, like]) => ({ way, score: sightOf(scene, target, way).area() * like })
  ).sort((a, b) => b.score - a.score);
  return list[0].score > 0 ? list[0].way : null;
}

const listOf = (target, scene) => [...target].slice(0, 3).map((k) => scene.items[k].id).join(', ');

// ---- one spot

/** Which cell of the picture: the nearest to what was asked that has something under the whole foot */
function spotIn(sight, where, [w, h], pair = false) {
  const { whole } = where, box = sight.extent(), mid = [(box.u0 + box.u1) / 2, (box.v0 + box.v1) / 2]; let want = mid, exact = false;
  if (where.point) {
    want = [dot(where.point, sight.x), dot(where.point, sight.y)];
    exact = true;
  } else if (where.shift) { want = [mid[0] + where.shift[0], mid[1] + where.shift[1]]; exact = true; }
  else for (const way of where.wants) {
    const [u, v] = [dot(way, sight.x), dot(way, sight.y)];
    if (abs(u) > 0.6) want = [u > 0 ? box.u1 : box.u0, want[1]]; if (abs(v) > 0.6) want = [want[0], v > 0 ? box.v1 : box.v0];
  }
  if (!exact && where.high && abs(sight.y[2]) > 0.6) want = [want[0], where.high * sight.y[2]];                 // eyes above, a mouth below
  // a pair that was not told where to stand apart, stands apart
  const side = sight.x[1];
  if (pair && !exact && abs(side) > 0.6 && !where.wants.some((d) => abs(d[1]) > 0.6))
    want = [want[0] + (side > 0 ? 1 : -1) * max(w * 0.62, (box.u1 - box.u0) * 0.2), want[1]];
  const support = sight.support(w, h), size = max(box.u1 - box.u0, box.v1 - box.v0, 1),
    step = max(1, round(sqrt(sight.own.length) / 90));
  const own = sight.flush(), deep = whole ? depthsOf(sight) : null;
  if (exact) { const k = sight.at(...want); return { uv: want, k, held: k >= 0 ? support(k) : 0, on: k >= 0 && !!own[k] }; }
  let best = null;
  for (let y = 0; y < sight.h; y += step) for (let x = 0; x < sight.w; x += step) {
    const k = y * sight.w + x, held = own[k] || !whole ? support(k) : 0;
    // over the hole in the middle of a wheel a hat stands as well as anywhere, as long as there is enough round it
    if (!own[k] && held < 0.6) continue;
    const [u, v] = sight.uv(k);
    let score = hypot(u - want[0], v - want[1]) / size + (1 - held) * 1.1 - (own[k] ? max(0, sight.facing(k) - 0.9) : 0.1);
    // "the top" of a whole robot is not the tip of its wedge, and "the front" not a wall far behind it
    if (deep) score += 0.45 * (deep.max - sight.depth[k]) / deep.span;
    if (best && score > best.score) continue;
    // nothing stands well across a boss or a step when there is a plain place beside it
    if (own[k]) score += 0.5 * min(1, max(0, sight.bumps(k, w, h) - 4) / 10);
    if (!best || score < best.score) best = { uv: [u, v], k, held, score };
  }
  // when there is room to spare, stand exactly where was asked and not on the nearest cell
  for (let j = 0; best && j < 2; j++) {
    const uv = [...best.uv];
    if (abs(uv[j] - want[j]) < step * sight.cell * 1.5) {
      uv[j] = want[j];
      const k = sight.at(...uv);
      if (k >= 0 && !own[k] === !own[best.k] && support(k) >= best.held - 0.02) best = { ...best, uv, k };
    }
  }
  return best && { ...best, on: !!own[best.k] };
}

function depthsOf(sight) {
  let [low, high] = [Infinity, -Infinity];
  sight.own.forEach((own, k) => { if (own) { low = min(low, sight.depth[k]); high = max(high, sight.depth[k]); } });
  return { max: high, span: max(20, high - low) };
}

/** What lies straight under a place of the picture: { item, p, n } */
function under(scene, target, sight, u, v) {
  const top = sight.world(u, v, 4000), down = sight.n.map((x) => -x); let best = null;
  for (const k of target) {
    const hit = scene.items[k].skin.ray(top, down);
    if (hit && (!best || hit.d < best.d)) best = { ...hit, item: k };
  }
  return best;
}

// Everything of the target under the foot: where, facing where
function footing(sight, uv, [w, h], reach) {
  const out = [], on = sight.flush(), k0 = sight.at(...uv), deep = k0 >= 0 ? sight.depth[k0] : -Infinity, n = 13;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const k = sight.at(uv[0] + w * ((i + 0.5) / n - 0.5), uv[1] + h * ((j + 0.5) / n - 0.5));
    if (k < 0 || !on[k] || abs(sight.depth[k] - deep) > reach) continue;
    out.push({ p: sight.point(k), n: sight.normal(k), item: sight.item[k] });
  }
  return out;
}

const mean = (list) => unit(list.reduce((s, n) => add(s, n), [0, 0, 0]));

/** Is it round there? Least squares of the axis, then of the circle */
export function rollOf(samples) {
  if (samples.length < 8) return null;
  const m = mean(samples.map((s) => s.n)), spread = max(...samples.map((s) => Math.acos(max(-1, min(1, dot(s.n, m))))));
  if (spread < 0.16) return null;
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const { n } of samples) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r][c] += n[r] * n[c];
  const axis = least(cov), lean = samples.reduce((s, { n }) => s + abs(dot(n, axis)), 0) / samples.length;
  if (lean > 0.1) return null;
  const x = unit(add(m, axis, -dot(m, axis))), y = cross(axis, x),
    flat = samples.map(({ p, n }) => [dot(p, x), dot(p, y), dot(n, x), dot(n, y)]), N = flat.length;
  const avg = [0, 1, 2, 3].map((k) => flat.reduce((s, q) => s + q[k], 0) / N); let up = 0, down = 0;
  for (const q of flat) {
    up += (q[0] - avg[0]) * (q[2] - avg[2]) + (q[1] - avg[1]) * (q[3] - avg[3]);
    down += (q[2] - avg[2]) ** 2 + (q[3] - avg[3]) ** 2;
  }
  const R = up / (down || 1), c = [avg[0] - R * avg[2], avg[1] - R * avg[3]]; if (!(R > 3)) return null;
  const off = sqrt(flat.reduce((s, q) => s + (hypot(q[0] - c[0], q[1] - c[1]) - R) ** 2, 0) / N);
  if (off > max(1.5, R * 0.06)) return null;
  return { axis, R, at: add(add(x.map((v) => v * c[0]), y, c[1]), axis, dot(samples[0].p, axis)) };
}

// The direction a symmetric matrix cares least about: its adjugate cares most about it
function least(m) {
  const e = 1e-9 * (m[0][0] + m[1][1] + m[2][2]) + 1e-12, a = m.map((r, i) => r.map((x, j) => x + (i === j ? e : 0)));
  const other = [cross(a[1], a[2]), cross(a[2], a[0]), cross(a[0], a[1])];
  let v = [...other].sort((p, q) => hypot(...q) - hypot(...p))[0];
  for (let k = 0; k < 24; k++) { v = unit(v); v = other.map((row) => dot(row, v)); }
  return unit(v);
}

const turnedAbout = (v, n, degrees) => {
  const a = (degrees * PI) / 180, c = cos(a), s = sin(a), side = cross(n, v), d = dot(n, v);
  return [0, 1, 2].map((k) => v[k] * c + side[k] * s + n[k] * d * (1 - c));
};

function lay(scene, target, sight, spot, look, need) {
  const { lies, foot } = need, samples = footing(sight, spot.uv, foot, max(6, max(...foot) * 0.4)),
    shown = spot.k >= 0 && sight.flush()[spot.k];
  // the middle of the foot may stand on what sits flush in it
  if (shown && !sight.own[spot.k]) target = new Set([sight.item[spot.k]]);
  // a ray can slip through between two parts right beside a cell of the picture that shows one
  const hit = under(scene, target, sight, ...spot.uv) ?? (
    shown ? under(scene, target, sight, ...sight.uv(spot.k))
      ?? { item: sight.item[spot.k], p: sight.point(spot.k), n: sight.normal(spot.k) } : null
  );
  if (!hit) return null;
  const near = lies === 'point' ? samples.filter((s) => hypot(...sub(s.p, hit.p)) < max(3, foot[0] * 0.6)) : samples,
    own = near.filter((s) => dot(s.n, hit.n) > 0.3);
  const roll = lies === 'print' || lies === 'bend' ? rollOf(samples.filter((s) => s.item === hit.item)) : null;
  let out = own.length ? mean(own.map((s) => s.n)) : hit.n, at = hit.p, pad = 0;
  if (roll) out = unit(sub(sub(at, roll.at), roll.axis.map((x) => x * dot(sub(at, roll.at), roll.axis))));
  if (look.out) out = unit(Array.isArray(look.out) ? look.out : [0, 0, 1]);
  if ((lies === 'flat' || lies === 'point') && own.length > 2) {
    const heights = own.map((s) => dot(sub(s.p, at), out)), top = max(...heights);
    pad = top - min(...heights);
    at = add(at, out, top);
  }
  if (lies === 'print' && !roll && own.length) at = add(at, out, max(...own.map((s) => dot(sub(s.p, at), out))));
  let up = unit(sub(sight.y, out.map((x) => x * dot(sight.y, out)))); if (!(hypot(...up) > 0.5)) up = sight.x;
  const place = {
    item: hit.item, on: scene.items[hit.item].id, at, out, up, pad, foot: hit.p, off: hit.n, held: samples.length / 169,
    ...(roll ? { roll } : {})
  };
  return leaned(place, look, need.tall);
}

/*
 * turn: degrees in the plane, tilt: forwards or backwards out of it, lean: to the side. lift: mm off the surface
 * stand: a side it is to look at. It then stands upright on the surface, on a small bracket, instead of lying on it
 */
function leaned(place, { turn = 0, tilt = 0, lean = 0, lift = 0, stand = null }, tall = 0) {
  let { out, up, at } = place;
  if (stand && abs(dot(stand, out)) < 0.8) {
    at = add(at, out, tall / 2 + 1);
    [out, up] = [unit(add(stand, out, -dot(stand, out))), out];
  }
  if (turn) up = turnedAbout(up, out, turn);
  if (tilt) { const x = cross(up, out); [out, up] = [turnedAbout(out, x, tilt), turnedAbout(up, x, tilt)]; }
  if (lean) { const y = up; out = turnedAbout(out, y, -lean); }
  if (lift) at = add(at, place.out, lift);
  return { ...place, at, out: unit(out), up: unit(up) };
}

// ---- lines

function lineOf(scene, target, sight, along, look, need, where) {
  const side = max(need.wide / 2, 1),
    points = { edge: edgeLine, rim: rimLine, middle: middleLine, points: givenLine }[along.kind](sight, along, side, where),
    closed = along.kind === 'rim';
  if (!points || points.length < 2)
    throw new Error(`There is no room for a line ${along.kind === 'edge' ? `along ${nameOfWay(along.way)} edge` : 'there'}. Try another side or another line.`);
  const p = [], n = [], items = new Map(), step = max(4, need.wide * 0.4);
  for (const uv of evenly(points, step, closed)) {
    const hit = under(scene, target, sight, ...uv); if (!hit) continue;
    const near = footing(sight, uv, [side * 1.6, side * 1.6], side * 2 + 3).filter((s) => dot(s.n, sight.n) > 0.5);
    p.push(hit.p); n.push(near.length ? mean(near.map((s) => s.n)) : hit.n); items.set(hit.item, (items.get(hit.item) ?? 0) + 1);
  }
  if (p.length < 2) throw new Error('There is nothing to fix that line to.');
  return cutLine({ item: [...items].sort((a, b) => b[1] - a[1])[0][0], p, n: smooth(n, closed), closed }, need.long);
}

const smooth = (n, closed) => n.map(
  (_, k) => unit(
    [-2, -1, 0, 1, 2].reduce(
      (s, d) => add(s, n[closed ? (k + d + n.length) % n.length : max(0, min(n.length - 1, k + d))]), [0, 0, 0]
    )
  )
);

// Scans the picture from the outside in, column by column, for the first piece of the surface, and goes in from there by half the
// width
function edgeLine(sight, { way }, side) {
  const [u, v] = [round(dot(way, sight.x)), round(dot(way, sight.y))];
  if (!u && !v)
    throw new Error(`${nameOfWay(sight.n)[0].toUpperCase()}${nameOfWay(sight.n).slice(1)} has no such edge. Its edges are named after the sides next to it.`);
  const { w, h, own, cell } = sight, long = u ? h : w, deep = u ? w : h, sign = u || v, inn = round((side + 1) / cell),
    at = (s, t) => (u ? s * w + t : t * w + s), found = [];
  for (let s = 0; s < long; s++) {
    let edge = -1; for (let t = 0; t < deep; t++) { const q = sign > 0 ? deep - 1 - t : t; if (own[at(s, q)]) { edge = q; break; } }
    if (edge < 0) { found.push(null); continue; }
    const q = edge - sign * inn; found.push(q >= 0 && q < deep && own[at(s, q)] ? q : null);
  }
  return runOf(found, max(3, (side * 2 + 6) / cell), side / cell).map(([s, q]) => sight.uv(at(s, round(q))));
}

// The longest stretch without a jump, evened out, and a little shorter at both ends
function runOf(list, jump, trim) {
  let best = [], now = [];
  list.forEach((q, s) => {
    if (q === null) return;
    if (now.length && (s - now.at(-1)[0] > jump || abs(q - now.at(-1)[1]) > jump)) {
      if (now.length > best.length) best = now;
      now = [];
    }
    now.push([s, q]);
  });
  if (now.length > best.length) best = now;
  const even = best.map(([s], k) => {
    const near = best.slice(max(0, k - 4), k + 5).map((x) => x[1]).sort((a, b) => a - b);
    return [s, near[near.length >> 1]];
  }), cut = min(round(trim), even.length >> 2);
  return even.slice(cut, even.length - cut);
}

// All round it, on it and not across what is open: a U has an inside too
function rimLine(sight, along, side) {
  const line = outlineOf(sight.own, sight.w, sight.h, (side + 1) / sight.cell) ?? outlineOf(sight.own, sight.w, sight.h, 1);
  return line?.map(([x, y]) => [sight.u0 + x * sight.cell, sight.v0 + y * sight.cell]) ?? null;
}

function middleLine(sight, { run, turned }, side, where) {
  const box = sight.extent(), wide = box.u1 - box.u0, high = box.v1 - box.v0,
    across = run ? abs(dot(run, sight.x)) > 0.6 : where.high ? abs(sight.y[2]) > 0.6 : wide > high, mid = [(box.u0 + box.u1) / 2, (box.v0 + box.v1) / 2];
  const start = spotIn(sight, where, [side * 2, side * 2])?.uv ?? mid, n = across ? sight.w : sight.h, found = [];
  for (let s = 0; s < n; s++) {
    const uv = across ? [sight.u0 + (s + 0.5) * sight.cell, start[1]] : [start[0], sight.v0 + (s + 0.5) * sight.cell],
      k = sight.at(...uv);
    found.push(k >= 0 && sight.own[k] ? 0 : null);
  }
  const line = runOf(found, max(4, 14 / sight.cell), side / sight.cell).map(
    ([s]) => (across ? [sight.u0 + (s + 0.5) * sight.cell, start[1]] : [start[0], sight.v0 + (s + 0.5) * sight.cell])
  );
  // it starts at the front, or on the robot's left
  const first = line[0], last = line.at(-1), way = run ?? (across ? sight.x : sight.y),
    ahead = first && dot(sight.world(...last, 0), way) > dot(sight.world(...first, 0), way);
  return ahead === !turned ? line.reverse() : line;
}

function givenLine(sight, { points }) {
  const box = sight.extent(), c = [(box.u0 + box.u1) / 2, (box.v0 + box.v1) / 2];
  return points.map((p) => (p.length === 3 ? [dot(p, sight.x), dot(p, sight.y)] : [c[0] + p[0], c[1] + p[1]]));
}

function hoopLine(scene, target, sight, spot, need) {
  const samples = footing(sight, spot.uv, [max(30, need.wide * 3), max(30, need.wide * 3)], 80), roll = rollOf(samples);
  if (!roll) throw new Error('"around it" needs something round there: a drum, a tube, a motor.');
  const hit = under(scene, target, sight, ...spot.uv), h = dot(sub(hit.p, roll.at), roll.axis), c = add(roll.at, roll.axis, h),
    x = unit(sub(hit.p, c)), y = cross(roll.axis, x), p = [], n = [], steps = max(24, round(roll.R / 2));
  for (let k = 0; k < steps; k++) {
    const a = (2 * PI * k) / steps, d = add(x.map((q) => q * cos(a)), y, sin(a)),
      on = scene.items[hit.item].skin.ray(add(c, d, roll.R + 30), d.map((q) => -q), 60);
    p.push(on ? on.p : add(c, d, roll.R)); n.push(d);
  }
  return cutLine({ item: hit.item, p, n, closed: true }, need.long);
}

const evenly = (points, step, closed) => {
  const line = closed ? [...points, points[0]] : points, out = [line[0]]; let rest = step;
  for (let k = 1; k < line.length; k++) {
    let a = line[k - 1]; const b = line[k]; let l = hypot(b[0] - a[0], b[1] - a[1]);
    while (l >= rest) {
      const t = rest / l;
      a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(a);
      l -= rest;
      rest = step;
    }
    rest -= l;
  }
  if (!closed && hypot(out.at(-1)[0] - line.at(-1)[0], out.at(-1)[1] - line.at(-1)[1]) > step * 0.4) out.push(line.at(-1));
  return out;
};

// No longer than was asked for: cut from both ends alike
function cutLine({ item, p, n, closed }, long) {
  const at = [0];
  const m = closed ? p.length : p.length - 1;
  for (let k = 0; k < m; k++) at.push(at[k] + hypot(...sub(p[(k + 1) % p.length], p[k])));
  const whole = at.at(-1); if (!long || whole <= long * 1.01) return { item, path: { p, n, long: whole, closed } };
  const from = (whole - long) / 2, P = [], N = [], count = max(2, round(long / 8)), pick = (list, s) => {
    let k = 0;
    while (k < m - 1 && at[k + 1] < s) k++;
    const t = (s - at[k]) / (at[k + 1] - at[k] || 1), a = list[k], b = list[(k + 1) % list.length];
    return add(a.map((x) => x * (1 - t)), b, t);
  };
  for (let k = 0; k <= count; k++) { const s = from + (long * k) / count; P.push(pick(p, s)); N.push(unit(pick(n, s))); }
  return { item, path: { p: P, n: N, long, closed: false } };
}

// ---------------------------------------------------------------------------------------------------------------

/** What clips on a wheel sits on its flat side, the one that looks away from the robot. null: it has none */
export function flatSide(scene, look) {
  const { target } = whereOf(look, scene), { min: lo, max: hi } = scene.items[[...target][0]].skin.box(),
    size = sub(hi, lo), thin = size.indexOf(min(...size)), others = size.filter((_, k) => k !== thin);
  if (size[thin] > 0.8 * min(...others)) return null;
  return [['front', 'back'], ['left', 'right'], ['top', 'bottom']][thin][lo[thin] + hi[thin] >= 0 ? 0 : 1];
}

/** The side of it that is meant: { target, way, w, h, first } in mm. any: true for paint, which needs no side */
export function faceOf(scene, look, { any = false } = {}) {
  const where = whereOf(look, scene); if (any) return where;
  const way = where.way ?? (where.point && wayAt(scene, where)) ?? bestWay(scene, where.target);
  if (where.lid && way) where.target = lidOf(scene, where.target, way);
  const box = way && sightOf(scene, where.target, way).extent();
  return { ...where, way, w: box ? box.u1 - box.u0 : 0, h: box ? box.v1 - box.v0 : 0, first: [...where.target][0] };
}

export function settle(scene, look, need) {
  const where = whereOf(look, scene), notes = []; let { way } = where;
  if (where.point && !way) way = wayAt(scene, where);
  way ??= bestWay(scene, where.target);
  if (!way)
    throw new Error(`${listOf(where.target, scene)} cannot be seen from outside, so nothing would show there. Put it on something that can be seen.`);
  if (where.lid) where.target = lidOf(scene, where.target, way);
  // a line on "the robot" runs on the one thing that shows most from there, and does not hop from part to part
  if (need.lies === 'path' && where.whole) where.target = new Set([largest(sightOf(scene, where.target, way))]);
  const sight = sightOf(scene, where.target, way);
  if (!sight.extent())
    throw new Error(`Nothing of ${where.name} can be seen from ${nameOfWay(way)}: ${blockers(sight, scene) || 'other parts cover it'}.`);
  let places;
  if (look.along && need.lies !== 'path' && !(look.count > 1)) notes.push('it does not run along a line: use at, or count for a row of them');
  if (need.lies === 'path') places = [pathPlace(scene, where, sight, look, need)];
  else if (look.along && look.count > 1) places = row(scene, where, sight, look, need);
  else if (look.count > 1) places = besides(scene, where, sight, look, need);
  else places = [one(scene, where, sight, look, need, notes)];
  if (look.both) places = places.flatMap((p) => [p, twin(scene, p, notes)]).filter(Boolean);
  return { places, notes, way };
}

const largest = (sight) => {
  const count = new Map();
  sight.own.forEach((own, k) => { if (own) count.set(sight.item[k], (count.get(sight.item[k]) ?? 0) + 1); });
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? [...sight.target][0];
};
// "The lid": the upper deck, which is what shows most of itself from above and lies high, with whatever lies as high as that
function lidOf(scene, target, way) {
  const sight = sightOf(scene, target, way), { max: top, span } = depthsOf(sight), all = new Map();
  sight.own.forEach((own, k) => {
    if (!own) return;
    const one = all.get(sight.item[k]) ?? { n: 0, deep: 0 };
    one.n++; one.deep += sight.depth[k]; all.set(sight.item[k], one);
  });
  for (const one of all.values()) one.deep /= one.n;
  const best = [...all.values()].sort((a, b) => b.n * (1.3 - (top - b.deep) / span) - a.n * (1.3 - (top - a.deep) / span))[0];
  return best ? new Set([...all].filter(([, one]) => abs(one.deep - best.deep) < max(8, span * 0.1)).map(([k]) => k)) : target;
}
const blockers = (sight, scene) => {
  const count = new Map();
  for (const k of sight.item) if (k >= 0 && !sight.target.has(k)) count.set(k, (count.get(k) ?? 0) + 1);
  const first = [...count].sort((a, b) => b[1] - a[1])[0];
  return first ? `${scene.items[first[0]].id} covers it` : '';
};

// A point in the robot's own numbers says by itself which side is meant: the one its nearest surface faces
function wayAt(scene, { point, target }) {
  let best = null;
  for (const [way] of SIX) for (const k of target) {
    const hit = scene.items[k].skin.ray(add(point, way, 60), way.map((x) => -x), 200);
    if (hit) { const d = abs(hit.d - 60); if (!best || d < best.d) best = { d, way }; }
  }
  return best?.way ?? null;
}

// Something long that is turned a quarter needs its room the other way
const across = ([w, h], turn = 0) => (abs(sin((turn * PI) / 180)) > 0.71 ? [h, w] : [w, h]);

function one(scene, where, sight, look, need, notes) {
  need = { ...need, foot: across(need.foot, look.turn) };
  let spot = spotIn(sight, where, need.foot, look.both); const middle = !spot?.on && spot?.uv && (need.cover || spot.held >= 0.6) && spot.uv;
  // a pattern covers what is there. A ring or a spoked wheel has nothing in its middle: the nearest place on it will do to begin with
  if (middle) spot = nearestTo(sight, middle);
  if (!spot?.on) {
    const other = sight.item[spot?.k];
    if (other >= 0 && !where.target.has(other)) throw new Error(`${scene.items[other].id} is in front of ${where.name} there, seen from ${nameOfWay(sight.n)}. show: "places" says where there is room.`);
    const box = sight.extent(), half = [(box.u1 - box.u0) / 2, (box.v1 - box.v0) / 2].map((x) => round(x));
    throw new Error(`There is nothing of ${where.name} at that place, seen from ${nameOfWay(sight.n)}. It reaches ${half[0]} mm to each side of its middle and ${half[1]} mm up and down${sight.k ? '' : ', and may have holes'}.`);
  }
  const place = lay(scene, where.target, sight, spot, look, need);
  if (!place) throw new Error(`There is nothing of ${where.name} at that place.`);
  if (middle) return centred({ ...place, held: need.cover ? place.held : 1 }, sight, [middle[0] - spot.uv[0], middle[1] - spot.uv[1]]);
  if (place.held < 0.55 && !need.cover) notes.push(`only ${round(place.held * 100)}% of it has something under it`);
  const stands = spot.k >= 0 && !need.cover && need.lies !== 'point' && inTheWay(scene, sight, spot.k, need.foot);
  if (stands) notes.push(`${stands.id} stands ${round(stands.d)} mm out where it is to stand`);
  return place;
}

const nearestTo = (sight, [u, v]) => {
  let best = null;
  sight.own.forEach((own, k) => {
    if (!own) return;
    const uv = sight.uv(k), d = hypot(uv[0] - u, uv[1] - v);
    if (!best || d < best.d) best = { uv, k, d, on: true };
  });
  return best;
};

/** What sticks through a stiff thing or a print from below: { id, d }. Screw heads do not count */
function inTheWay(scene, sight, k, [w, h]) {
  const m = sight.normal(k), up = max(0.2, dot(m, sight.n)), slope = [dot(m, sight.x), dot(m, sight.y)].map((x) => -x / up), N = 13, [u0, v0] = sight.uv(k); let worst = null;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const du = w * (i / (N - 1) - 0.5), dv = h * (j / (N - 1) - 0.5), q = sight.at(u0 + du, v0 + dv);
    if (q < 0 || sight.item[q] < 0 || sight.item[q] === sight.item[k]) continue;
    const d = sight.depth[q] - sight.depth[k] - slope[0] * du - slope[1] * dv;
    if (d > 7 && d < 150 && !(worst?.d >= d)) worst = { d, id: scene.items[sight.item[q]].id };
  }
  return worst;
}

/** The same place, so many mm away over the surface it lies on. Round things only allow that along their axis */
function centred(place, sight, [u, v]) {
  let off = add(sight.x.map((c) => c * u), sight.y, v); const { axis } = place.roll ?? {};
  off = axis ? axis.map((c) => c * dot(off, axis)) : add(off, place.out, -dot(off, place.out)); return { ...place, at: add(place.at, off) };
}

function pathPlace(scene, where, sight, look, need) {
  const along = alongOf(look.along),
    line = along.kind === 'hoop' ? hoopLine(scene, where.target, sight, spotIn(sight, where, [10, 10]), need)
      : lineOf(scene, where.target, sight, along, look, need, where);
  const { path, item } = line, k = path.p.length >> 1, t = unit(sub(path.p[min(path.p.length - 1, k + 1)], path.p[max(0, k - 1)])),
    out = path.n[k];
  return { item, on: scene.items[item].id, at: path.p[k], out, up: cross(out, t), pad: 0, held: 1, path };
}

// Several of one thing, evenly along a line
function row(scene, where, sight, look, need) {
  const line = pathPlace(
    scene, where, sight, look, { ...need, wide: need.foot[1], long: look.gap ? look.gap * (look.count - 1) : 0 }
  ).path,
    n = look.count, every = line.closed ? n : n - 1;
  return Array.from({ length: n }, (_, i) => {
    const s = (line.long * i) / every, k = placeOn(line, s), out = k.n, up = cross(out, k.t),
      item = nearestItem(scene, where.target, k.p, out);
    return leaned({ item, on: scene.items[item].id, at: k.p, out, up: unit(up), pad: 0, held: 1 }, look, need.tall);
  });
}

export function placeOn({ p, n, closed }, s) {
  const m = closed ? p.length : p.length - 1; let k = 0, left = s, l = hypot(...sub(p[1], p[0]));
  while (k < m - 1 && left > l) { left -= l; k++; l = hypot(...sub(p[(k + 1) % p.length], p[k])); }
  const a = p[k], b = p[(k + 1) % p.length], t = min(1, left / (l || 1));
  return { p: add(a, sub(b, a), t), n: unit(add(n[k].map((x) => x * (1 - t)), n[(k + 1) % n.length], t)), t: unit(sub(b, a)) };
}

function nearestItem(scene, target, p, out) {
  let best = null;
  for (const k of target) {
    const hit = scene.items[k].skin.ray(add(p, out, 5), out.map((x) => -x), 12);
    if (hit && (!best || hit.d < best.d)) best = { d: hit.d, k };
  }
  return best?.k ?? [...target][0];
}

function besides(scene, where, sight, look, need) {
  const first = spotIn(sight, where, need.foot), gap = look.gap ?? need.foot[0] * 1.35, a = ((look.turn ?? 0) * PI) / 180, out = [];
  for (let i = 0; i < look.count; i++) {
    const s = (i - (look.count - 1) / 2) * gap, uv = [first.uv[0] + s * cos(a), first.uv[1] + s * sin(a)], k = sight.at(...uv);
    if (k < 0 || !sight.own[k])
      throw new Error(`Number ${i + 1} of ${look.count} would hang in the air. ${look.count} of them, ${round(gap)} mm apart, need ${round(gap * (look.count - 1) + need.foot[0])} mm. Say gap: a smaller number, or fewer.`);
    out.push(lay(scene, where.target, sight, { uv, k }, look, need));
  }
  return out;
}

// The same on the other side of the robot, on whatever is there
function twin(scene, place, notes) {
  const m = ([x, y, z]) => [x, -y, z];
  const touch = (p, out, far = 40) => {
    let best = null;
    scene.items.forEach((it, k) => {
      if (it.hidden) return;
      const hit = it.skin.ray(add(m(p), m(out), far * 0.6), m(out).map((x) => -x), far * 1.6);
      if (hit && (!best || hit.d < best.d)) best = { ...hit, k };
    });
    return best;
  };
  const foot = place.foot ?? place.at, hit = touch(foot, place.off ?? place.out);
  if (!hit) { notes.push(`there is nothing on the other side to put its twin on`); return null; }
  const shift = sub(hit.p, m(foot)),
    roll = place.roll && { ...place.roll, at: add(m(place.roll.at), [0, 0, 0]), axis: m(place.roll.axis) };
  const path = place.path && {
    ...place.path, p: place.path.p.map((q, k) => touch(q, place.path.n[k])?.p ?? add(m(q), shift)), n: place.path.n.map(m)
  };
  return {
    ...place, item: hit.k, on: scene.items[hit.k].id, foot: hit.p, at: add(m(place.at), shift), out: m(place.out), up: m(place.up),
    ...(roll ? { roll } : {}), ...(path ? { path } : {}), mirrored: true
  };
}

