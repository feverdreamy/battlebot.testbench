// How a robot stands on a flat floor when nobody touches it: what carries it, how far it tips, what drags and which
// wheels hang in the air. A two-wheeled machine always tips on to something. On a skid it slides along, on the edge
// of a base plate it loses most of its push.
//
//   stanceOf(b) → { tilt /* degrees from the way it was drawn */, on: [{ item, link, wheel, share, at }], hanging: [{ link, gap /* mm */ }],
//                   down /* the way down, in the robot's own axes */, drag /* N */, onWheels /* share of the weight */,
//                   weight /* N, with the pull of magnets */, lean /* how fast weight moves on to the wheels, per g forwards */ } or null
//
// The hull of the whole machine can lie on any of its faces that has the centre of mass above it. It lies on the one
// that takes the least tipping from the way it was drawn.

import { wasm, vector } from './geometry.js';
import { machineOf } from './electrics.js';
import { poseLinks, move, RAD } from './mechanics.js';

const { plus, minus, times, dot, cross, unit, length } = vector;
const TOUCH = 0.4;                          // mm: closer than this to the floor is on it
const STEEPEST = Math.cos(50 * (Math.PI / 180));

export function stanceOf(b) {
  const feet = b.links.some((l) => l.wheel || l.track) ? pointsOf(b) : [];
  const { mass, com } = heavy(b);
  if (feet.length < 2 || !(mass > 0)) return null;
  const down = settle(feet.flatMap((f) => f.points), com);
  if (!down) return null;
  const low = Math.max(...feet.map((f) => (f.low = Math.max(...f.points.map((p) => dot(p, down))))));
  const on = feet.filter((f) => f.low > low - TOUCH);
  const middles = on.map((f) => {
    const mine = f.points.filter((p) => dot(p, down) > low - TOUCH);
    return times(mine.reduce(plus, [0, 0, 0]), 1 / mine.length);
  });
  const shares = carried(middles, com, down);
  const weight = mass * 9.81 + b.items.reduce((s, i) => s + (i.spec.pullN ?? 0), 0);
  const list = on.map((f, k) => ({ item: f.item, link: f.link.index, wheel: f.link.wheel || !!b.items[f.item].wrapped, share: shares[k], at: middles[k] }));
  return {
    tilt: Math.acos(Math.min(1, -down[2])) * (180 / Math.PI), down, on: list, weight, lean: leanOf(list, com, low - dot(com, down)),
    hanging: feet.filter((f) => f.link.wheel && !f.link.track && f.low <= low - TOUCH).map((f) => ({ link: f.link.index, gap: low - f.low })),
    onWheels: list.reduce((s, o) => s + (o.wheel ? o.share : 0), 0),
    drag: list.reduce((s, o) => s + (o.wheel ? 0 : o.share * weight * (gripOf(b, b.items[o.item]) ?? 0.4)), 0),
  };
}

/**
 * Whether the wheels reach the floor when it lies on its back. What hinges or slides counts in the pose in which it
 * sticks out least: a beam that is up in the drawing folds down under the machine or is pulled down by its pilot.
 */
export function runsOnItsBack(b) {
  const things = pointsOf(b);
  const reach = Math.max(-Infinity, ...things.filter((t) => t.link.wheel).flatMap((t) => t.points.map((p) => p[2])));
  if (!Number.isFinite(reach)) return false;
  const free = (t) => t.points.every((p) => p[2] <= reach + 1.5);
  const high = things.filter((t) => !t.link.wheel && !free(t));
  const groups = b.links.filter((l) => l.parent >= 0 && ['hinge', 'slide'].includes(l.type)).map((link) => {
    const loop = (b.mechanisms ?? []).find((m) => m.links.includes(link.index));
    const poses = loop ? Object.values(loop.travel).flatMap((t) => t.poses.map((p) => p.q)) : swingsOf(link);
    return { links: b.links.filter((l) => under(b, l, link)).map((l) => l.index), poses };
  });
  return high.every((t) => groups.some((g) => g.links.includes(t.link.index)))
    && groups.every((g) => {
      const mine = things.filter((t) => g.links.includes(t.link.index) && !t.link.wheel);
      return !mine.some((t) => high.includes(t)) || g.poses.some((q) => {
        const poses = poseLinks(b.links, q);
        return mine.every((t) => t.points.every((p) => move(poses[t.link.index], p)[2] <= reach + 1.5));
      });
    });
}

const under = (b, link, top) => link === top || (link.parent >= 0 && under(b, b.links[link.parent], top));

function swingsOf(link) {
  const [from, to] = link.reach ?? link.limits ?? (link.type === 'slide' ? [0, 0] : [-180, 180]);
  const scale = link.type === 'slide' ? 1 : RAD;
  return Array.from({ length: 13 }, (_, k) => ({ [link.index]: (from + ((to - from) * k) / 12) * scale }));
}

// A second machine in the same entry stands on wheels of its own
function heavy(b) {
  if (b.items.every((i) => machineOf(b, i) === 0)) return b;
  const mine = b.items.filter((i) => machineOf(b, i) === 0);
  const mass = mine.reduce((s, i) => s + i.mass, 0);
  return { mass, com: times(mine.reduce((s, i) => plus(s, times(i.com, i.mass)), [0, 0, 0]), 1 / (mass || 1)) };
}

// Speeding up takes weight off what lies in front and puts it on what lies behind
function leanOf(on, com, high) {
  const middle = (feet) => feet.reduce((s, o) => s + o.share * o.at[0], 0) / feet.reduce((s, o) => s + o.share, 1e-9);
  const [wheels, rest] = [on.filter((o) => o.wheel), on.filter((o) => !o.wheel)];
  if (!wheels.length || !rest.length) return 0;
  const apart = middle(rest) - middle(wheels);
  return Math.abs(apart) < 20 ? 0 : high / apart;
}

const gripOf = (b, item) => item.spec.grip ?? b.materials[item.material]?.grip;

// Everything that can touch the floor, as points in mm: one entry for each item, and one for each link that turns
function pointsOf(b) {
  const out = [];
  for (const link of b.links) {
    const items = link.items.map((k) => b.items[k]).filter((i) => !i.sticker && machineOf(b, i) === 0);
    if (!items.length) continue;
    if (link.type === 'spin' && link.sweep) {
      if (link.real && !link.wheel) continue;                                  // flails and pendulums lie where they fall
      const widest = link.sweep.slabs.reduce((m, s) => (s.r > m.r ? s : m));
      out.push({ link, item: widest.item, points: ringsOf(link) });
      continue;
    }
    for (const item of items) out.push({ link, item: item.index, points: cornersOf(item) });
  }
  return out;
}

function ringsOf({ at, axis, sweep }) {
  const straight = Math.abs(axis[2]) > 0.99;
  const x = straight ? [1, 0, 0] : unit(minus([0, 0, -1], times(axis, -axis[2])));      // the first point is the lowest
  const y = cross(axis, x);
  return sweep.slabs.flatMap((s) => [s.from, s.to].flatMap((u) => {
    const c = plus(at, times(axis, u * 1000));
    return Array.from({ length: 72 }, (_, k) => {
      const a = (k / 72) * 2 * Math.PI;
      return plus(c, plus(times(x, 1000 * s.r * Math.cos(a)), times(y, 1000 * s.r * Math.sin(a))));
    });
  }));
}

function cornersOf(item) {
  item.placed.corners ??= (() => {
    const hull = item.solid0.hull();
    const { vertProperties: v, numProp } = hull.getMesh();
    hull.delete();
    return Array.from({ length: v.length / numProp }, (_, k) => [v[k * numProp], v[k * numProp + 1], v[k * numProp + 2]]);
  })();
  return item.placed.corners;
}

// The way down, when it lies still
function settle(points, com) {
  let hull;
  try { hull = wasm().Manifold.hull(points); } catch { return null; }
  const { vertProperties: v, triVerts: i, numProp } = hull.getMesh();
  hull.delete();
  const p = (k) => { const j = i[k] * numProp; return [v[j], v[j + 1], v[j + 2]]; };
  let best = null;
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [p(t), p(t + 1), p(t + 2)];
    const n = cross(minus(b, a), minus(c, a));
    if (length(n) < 1e-6) continue;
    const out = unit(n);
    if (-out[2] < STEEPEST || (best && -out[2] <= -best[2])) continue;
    const q = plus(com, times(out, dot(minus(a, com), out)));
    const inside = [[a, b], [b, c], [c, a]].every(([d, e]) => dot(cross(minus(e, d), minus(q, d)), out) >= -1e-3 * length(minus(e, d)));
    if (inside) best = out;
  }
  return best;
}

// How the weight is shared out, as if every contact gave a little: the smallest loads that balance it
function carried(places, com, down) {
  const x = unit(Math.abs(down[0]) < 0.9 ? cross(down, [1, 0, 0]) : cross(down, [0, 1, 0]));
  const y = cross(down, x);
  const rows = places.map((p) => [1, dot(minus(p, com), x) / 100, dot(minus(p, com), y) / 100]);
  const loads = places.map(() => 0);
  let active = places.map((_, k) => k);
  while (active.length) {
    const A = [0, 1, 2].map((r) => [0, 1, 2].map((c) => active.reduce((s, k) => s + rows[k][r] * rows[k][c], r === c ? 1e-6 : 0)));
    const m = solve(A, [1, 0, 0]);
    loads.fill(0);
    for (const k of active) loads[k] = rows[k][0] * m[0] + rows[k][1] * m[1] + rows[k][2] * m[2];
    const left = active.filter((k) => loads[k] > 0);
    if (left.length === active.length) break;
    active = left;
  }
  const all = loads.reduce((s, n) => s + Math.max(0, n), 0) || 1;
  return loads.map((n) => Math.max(0, n) / all);
}

function solve([a, b, c], v) {
  const det = dot(a, cross(b, c));
  const [p, q, r] = [cross(b, c), cross(c, a), cross(a, b)];
  return [0, 1, 2].map((k) => (v[0] * p[k] + v[1] * q[k] + v[2] * r[k]) / det);
}
