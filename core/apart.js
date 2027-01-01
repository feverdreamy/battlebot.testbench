// A robot for the fight: what was joined at the bench can come off again.
//
// In the design a part is one thing, whatever was welded, glued or folded on to it. In a fight a tooth tears off at its
// seam and hits with the metal it is made of. So here every joined piece becomes an item of its own, held to the rest
// by a joint that is as strong as its seam (item.pieces, worked out in robot.js and pieces.js).
//
//   apart(robot) → the same robot when nothing was joined, or a copy with more items: the part keeps its number and its
//                  id, the pieces come at the end of the list with `of` (number of the part) and ids such as disc_tooth.
//                  Joints and the slabs of a sweep go to the piece they are really on.

import { wasm, meshOf, convexPieces, measure, massOf, Bvh } from './geometry.js';
import { stamp, lasting } from './pieces.js';
import { looksOf } from './tints.js';

const done = new WeakMap();
const CRUMB = 3000;                  // mm3: a smaller lump (the inside of a letter that was cut out) stays with the part

export function apart(robot) {
  if (!done.has(robot)) done.set(robot, separate(robot));
  return done.get(robot);
}

/** For one that has been through here in another thread: what is one piece in it stays one. */
export const isApart = (robot) => { done.set(robot, robot); return robot; };

function separate(robot) {
  const split = robot.items.map((item) => (item.sticker || item.kind !== 'part' ? null : bodiesOf(robot, item)));
  if (!split.some(Boolean)) return robot;
  const items = robot.items.map((item) => ({ ...item, joints: [...item.joints] }));
  const joints = robot.joints.map((j) => ({ ...j }));
  const links = robot.links.map((l) => ({ ...l, items: [...l.items] }));
  split.forEach((bodies, k) => {
    if (!bodies) return;
    const numbers = bodies.map((_, n) => (n ? items.length + n - 1 : k));
    const names = namesOf(robot, items[k], bodies);
    const trees = bodies.map((body) => new Bvh(body.mesh));
    const whole = items[k];
    bodies.forEach((body, n) => {
      const one = itemOf(robot, whole, body, { index: numbers[n], id: names[n], of: n ? k : null });
      if (n) { items.push(one); links[whole.link].items.push(one.index); } else items[k] = one;
    });
    // whatever is fixed to the part is fixed to the pieces that it touches, bolt by bolt
    items[k].joints = [];
    for (const old of whole.joints.map((n) => joints[n])) {
      const side = old.a === k ? 'a' : 'b';
      const other = items[side === 'a' ? old.b : old.a];
      sharesOf(old, bodies, trees, other).forEach(({ n, share, bolts, at }, first) => {
        const j = first ? { ...old, index: joints.length } : old;
        j[side] = numbers[n];
        if (share < 1) Object.assign(j, { bolts, at, n: bolts.length || old.n, parted: share });
        if (first) { joints.push(j); other.joints.push(j.index); }
        items[numbers[n]].joints.push(j.index);
      });
    }
    for (const j of joints) {
      if (!j.parted) continue;
      Object.assign(j, { shearN: j.shearN * j.parted, tensileN: j.tensileN * j.parted });
      delete j.parted;
    }
    const held = bodies.map((_, n) => items[numbers[n]].joints.length > 0);
    for (const { from, to, how, ...seam } of seamsOf(bodies, held)) {
      const joint = {
        index: joints.length, a: numbers[to], b: numbers[from], type: how, n: 1, bolts: [], soft: 0, ...seam, normal: seam.dir,
        weakestShear: seam.weakest, weakestTension: seam.weakest,
      };
      joints.push(joint);
      items[joint.a].joints.push(joint.index);
      items[joint.b].joints.push(joint.index);
    }
    for (const link of links) {
      if (!link.sweep) continue;
      const slabs = link.sweep.slabs.map((s) => (s.item === k && s.piece ? { ...s, item: numbers[bodies.findIndex((b) => b.pieces.includes(s.piece))] ?? k } : s));
      link.sweep = { ...link.sweep, slabs };
    }
  });
  return { ...robot, items, joints, links };
}

// Which of the bodies a joint of the part holds, and how much of it each has
function sharesOf(joint, bodies, trees, other) {
  const whole = (n) => [{ n, share: 1, bolts: joint.bolts, at: joint.at }];
  const near = (points) => trees.map((t, n) => ({ n, d: Math.min(...points.map((p) => t.closest(p)?.d ?? Infinity)) })).reduce((m, o) => (o.d < m.d - 0.05 ? o : m)).n;
  if (joint.bolts?.length) {
    const groups = new Map();
    for (const bolt of joint.bolts) {
      const n = near([0.05, 0.3, 0.55, 0.8].map((f) => bolt.at.map((x, k) => x + bolt.dir[k] * (bolt.length ?? 8) * f)));
      if (!groups.has(n)) groups.set(n, []);
      groups.get(n).push(bolt);
    }
    if (groups.size === 1) return whole([...groups.keys()][0]);
    return [...groups].map(([n, bolts]) => ({ n, bolts, share: bolts.length / joint.bolts.length, at: [0, 1, 2].map((k) => bolts.reduce((s, x) => s + x.at[k], 0) / bolts.length) }));
  }
  const touching = bodies.map((body, n) => ({ n, v: body.solid.volume(), touches: body.solid.minGap(other.solid, 1) < 0.3 })).filter((o) => o.touches);
  if (touching.length < 2) return whole(touching[0]?.n ?? near([joint.at]));
  const all = touching.reduce((s, o) => s + o.v, 0);
  return touching.map(({ n, v }) => ({ n, share: v / all, bolts: [], at: trees[n].closest(joint.at).point }));
}

// Every lump a part consists of: the part itself first. Null when it is all one.
function bodiesOf(robot, item) {
  const pieces = item.pieces ?? [{ ...item, id: null, seams: [] }];
  if (pieces.length === 1 && !loose(item.solid)) return null;
  const out = [];
  pieces.forEach((piece, n) => {
    if (piece.solid.isEmpty()) return;
    lumps(piece).forEach((solid, k) => out.push({ piece, solid, mesh: meshOf(solid), pieces: k ? [] : [n], seams: k ? [] : piece.seams, share: 1 }));
  });
  if (out.length < 2) return null;
  // the numbers in a seam count pieces, here they count bodies
  const at = (n) => Math.max(0, out.findIndex((b) => b.pieces.includes(n)));
  for (const body of out) {
    body.seams = body.seams.map((s) => ({ ...s, to: at(s.to) }));
    const volume = body.solid.volume();
    body.share = Math.min(1, volume / 1000 / Math.max(body.piece.volume, 1e-9));
  }
  return out;
}

const counted = new WeakMap();
function loose(solid) {
  if (!counted.has(solid)) {
    const list = solid.decompose();
    counted.set(solid, list.filter((l) => l.volume() > CRUMB).length > 1);
    list.forEach((l) => l.delete());
  }
  return counted.get(solid);
}

// The biggest lump first, with all crumbs.
function lumps(piece) {
  if (!loose(piece.solid)) return [piece.solid];
  const list = piece.solid.decompose().map((l) => ({ l, v: l.volume() })).sort((a, b) => b.v - a.v);
  const crumbs = list.filter((o) => o.v <= CRUMB).map((o) => o.l);
  const [first, ...rest] = list.filter((o) => o.v > CRUMB).map((o) => lasting(o.l));
  const whole = crumbs.length ? lasting(wasm().Manifold.union([first, ...crumbs])) : first;
  crumbs.forEach((c) => c.delete());
  return [whole, ...rest];
}

function itemOf(robot, whole, { piece, solid, mesh, share }, { index, id, of }) {
  const m = robot.materials[piece.material] ?? {};
  const same = share > 0.999;
  const own = same ? null : massOf(measure(mesh), (piece.mass / Math.max(piece.volume, 1e-9)) * 1000);
  // what the surface looked like on the part, paint and all
  const marked = stamp(solid, { before: whole.solid, pieces: [] });
  const looks = looksOf({ mesh: marked.getMesh(), look: m.look, colour: null, paint: robot.design.paint });
  const drawn = meshOf(marked);
  return {
    ...whole, index, id, of, name: of === null ? whole.name : id, material: piece.material, solid: lasting(marked), mesh: drawn, hulls: convexPieces(solid), pieces: null, joints: of === null ? whole.joints : [],
    mass: own?.mass ?? piece.mass, com: own?.com ?? piece.com, inertia: own?.inertia ?? piece.inertia, volume: own?.volume ?? piece.volume,
    tough: piece.tough * share, price: of === null ? whole.price : 0, auto: of !== null || whole.auto, ...looks,
    ...(of === null ? {} : { fix: null, ports: {}, axis: null, line: null, on: null, holes: 0 }),
  };
}

// What joins the lumps of one part. Lumps that no seam and no bolt connects with the rest lie in their place and fall out
// at the first knock, and that may just as well be the biggest one, the part itself.
function seamsOf(bodies, held) {
  const seams = bodies.flatMap((body, n) => (n ? body.seams.filter((s) => s.shearN > 0).map((s) => ({ ...s, from: n })) : []));
  const group = bodies.map((_, n) => n);
  const top = (n) => (group[n] === n ? n : top(group[n]));
  for (const { from, to } of seams) group[top(from)] = top(to);
  const holds = (n) => held.some((h, k) => h && top(k) === n);
  const tops = bodies.map((_, n) => n).filter((n) => top(n) === n);
  const firm = tops.find((n) => n === top(0) && holds(n)) ?? tops.find(holds) ?? top(0);
  for (const n of tops) {
    if (n === firm || holds(n)) continue;
    const { min, max } = bodies[n].solid.boundingBox();
    const at = min.map((x, k) => (x + max[k]) / 2);
    seams.push({ from: n, to: firm, how: 'loose', area: 1, length: 0, at, dir: [0, 0, 1], shearN: 1, tensileN: 1, weakest: 'nothing holds it' });
  }
  return seams;
}

function namesOf(robot, whole, bodies) {
  const taken = new Set(robot.items.map((i) => i.id));
  return bodies.map(({ piece }, n) => {
    if (!n) return whole.id;
    const base = `${whole.id}_${String(piece.id ?? 'piece').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'piece'}`;
    let id = base;
    for (let k = 2; taken.has(id); k++) id = `${base}_${k}`;
    taken.add(id);
    return id;
  });
}
