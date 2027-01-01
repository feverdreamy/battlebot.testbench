// How items hold on to each other: where two solids really touch, bolts through both of them with real holes,
// and what each joint can carry before something gives, and what gives first.
//
// Everything is in millimetres and newtons, in the robot frame. MPa is N/mm², so stress × mm² is newtons.

import { BOLTS, GRADES } from './catalog.js';
import { add, sub, mul, dot, cross, len, unit, anyPerpendicular } from './mechanics.js';

const SHEAR = 0.6;                 // shear strength as a share of tensile strength, metals
const TOUCH = 1.5;                 // mm, a gap this small still counts as touching
const SINK = 1.2;                  // mm, faces may sit this far into each other and still be a joint
const EPOXY = 18;                  // MPa in shear on well sanded metal
const WELDS = { steel: 0.8, titanium: 0.85, aluminium: 0.55, magnesium: 0.55 };   // what is left beside the bead
const STICKS = { rubber: 0.35, foam: 0.5, wood: 0.6, plastic: 0.35, print: 0.6, composite: 1, vinyl: 0.05 };

const METALS = new Set(['steel', 'aluminium', 'titanium', 'magnesium', 'copper', 'tungsten', 'brass']);
export const isMetal = (material) => METALS.has(material?.family);

// ---------------------------------------------------------------- flat faces of a mesh

// Groups the triangles of a mesh by the plane they lie in. Only faces big enough to fix something to.
// tris are numbers of triangles in the mesh: a robot has a hundred thousand of them, and their corners as lists of lists
// would take more room than the solids themselves.
export function facesOf(mesh, smallest = 6) {
  const { v, i } = mesh;
  const planes = new Map();
  for (let t = 0; t < i.length; t += 3) {
    const a = 3 * i[t], b = 3 * i[t + 1], c = 3 * i[t + 2];
    const [ax, ay, az] = [v[a], v[a + 1], v[a + 2]];
    const [ux, uy, uz] = [v[b] - ax, v[b + 1] - ay, v[b + 2] - az];
    const [wx, wy, wz] = [v[c] - ax, v[c + 1] - ay, v[c + 2] - az];
    const [nx, ny, nz] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const twice = Math.hypot(nx, ny, nz);
    if (twice < 1e-6) continue;
    const one = 1 / twice;
    const [x, y, z] = [nx * one, ny * one, nz * one];
    const d = x * ax + y * ay + z * az;
    const key = planeKey(x, y, z, d);
    let plane = planes.get(key);
    if (!plane) {
      plane = { n: [x, y, z], d, area: 0, tris: [] };
      planes.set(key, plane);
    }
    plane.area += twice / 2;
    plane.tris.push(t / 3);
  }
  const big = [...planes.values()].filter((p) => p.area >= smallest);
  big.sort((a, b) => b.area - a.area);
  return big.slice(0, 160).map((p) => ({ ...p, tris: Uint32Array.from(p.tris) }));
}

// The direction to a two hundredth and the place to a tenth of a millimetre, as one whole number (exact up to 3 km)
const planeKey = (x, y, z, d) => (((Math.round(x * 200) + 200) * 401 + Math.round(y * 200) + 200) * 401 + Math.round(z * 200) + 200) * 67108864
  + Math.round(d * 10) + 33554432;

const point = (v, k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]];

// The faces of an item, moved to where the item is. tris: nine numbers for each triangle, corner by corner.
export function placedFaces(item) {
  item.faces ??= item.ownFaces.map((face) => {
    const tris = placedCorners(item, face.tris);
    const n = unit(item.dirWorld(face.n));
    return { n, d: dot(n, tris), area: face.area, tris, box: boxOf(tris) };
  });
  return item.faces;
}

function placedCorners({ raw: { mesh: { v, i } }, place: { r, t }, flip }, tris) {
  const out = new Float64Array(tris.length * 9);
  const [[a, b, c], [d, e, f], [g, h, j]] = r;
  for (let k = 0; k < tris.length; k++) {
    for (let corner = 0; corner < 3; corner++) {
      const p = 3 * i[3 * tris[k] + (flip ? 2 - corner : corner)], o = 9 * k + 3 * corner;
      const x = v[p], y = v[p + 1], z = v[p + 2];
      out[o] = a * x + b * y + c * z + t[0];
      out[o + 1] = d * x + e * y + f * z + t[1];
      out[o + 2] = g * x + h * y + j * z + t[2];
    }
  }
  return out;
}

function boxOf(corners) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let o = 0; o < corners.length; o += 3) {
    for (let k = 0; k < 3; k++) {
      if (corners[o + k] < min[k]) min[k] = corners[o + k];
      if (corners[o + k] > max[k]) max[k] = corners[o + k];
    }
  }
  return { min, max };
}

export function boxesMeet(a, b, by = 0) {
  for (let k = 0; k < 3; k++) {
    if (a.min[k] > b.max[k] + by || b.min[k] > a.max[k] + by) return false;
  }
  return true;
}

// ---------------------------------------------------------------- where two items touch

function flatten(tris, frame) {
  return Array.from({ length: tris.length / 9 }, (_, t) => {
    const flat = [0, 3, 6].map((k) => {
      const q = [tris[9 * t + k] - frame.o[0], tris[9 * t + k + 1] - frame.o[1], tris[9 * t + k + 2] - frame.o[2]];
      return [dot(q, frame.x), dot(q, frame.y)];
    });
    const [a, b, c] = flat;
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return turn < 0 ? [a, c, b] : flat;
  });
}

const lift = (frame, [x, y]) => add(frame.o, add(mul(frame.x, x), mul(frame.y, y)));

// Every pair of flat faces that lie against each other. The biggest patch comes first.
export function touching(wasm, a, b) {
  const patches = [];
  for (const fa of placedFaces(a)) {
    if (!boxesMeet(fa.box, b.box, TOUCH)) continue;
    for (const fb of placedFaces(b)) {
      if (dot(fa.n, fb.n) > -0.9995) continue;
      const gap = -fb.d - fa.d;
      if (gap > TOUCH || gap < -SINK || !boxesMeet(fa.box, fb.box, TOUCH)) continue;
      const patch = overlapOf(wasm, fa, fb, gap);
      if (patch) patches.push(patch);
    }
  }
  patches.sort((p, q) => q.area - p.area);
  return patches;
}

function overlapOf(wasm, fa, fb, gap) {
  const x = anyPerpendicular(fa.n);
  const frame = { o: mul(fa.n, fa.d), x, y: cross(fa.n, x), n: fa.n };
  const one = new wasm.CrossSection(flatten(fa.tris, frame));
  const two = new wasm.CrossSection(flatten(fb.tris, frame));
  const both = one.intersect(two);
  const area = both.area();
  if (area < 4) {
    one.delete(); two.delete(); both.delete();
    return null;
  }
  const loops = both.toPolygons();
  const patch = {
    frame, area, gap, loops, n: fa.n,
    edgesA: one.toPolygons(), edgesB: two.toPolygons(),
    middle: lift(frame, middleOf(loops)),
  };
  one.delete(); two.delete(); both.delete();
  return patch;
}

function middleOf(loops) {
  let area = 0;
  let x = 0;
  let y = 0;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const [x0, y0] = loop[i];
      const [x1, y1] = loop[(i + 1) % loop.length];
      const w = x0 * y1 - x1 * y0;
      area += w;
      x += (x0 + x1) * w;
      y += (y0 + y1) * w;
    }
  }
  return Math.abs(area) < 1e-9 ? loops[0][0] : [x / (3 * area), y / (3 * area)];
}

function perimeterOf(loops) {
  let sum = 0;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % loop.length];
      sum += Math.hypot(p[0] - q[0], p[1] - q[1]);
    }
  }
  return sum;
}

// For round things and odd shapes: they come close somewhere, but no two flat faces meet.
export function nearTouch(a, b) {
  if (!boxesMeet(a.box, b.box, TOUCH)) return null;
  const gap = a.solid0.minGap(b.solid0, TOUCH + 1);
  if (gap > TOUCH) return null;
  const min = [0, 1, 2].map((k) => Math.max(a.box.min[k], b.box.min[k]) - TOUCH / 2);
  const max = [0, 1, 2].map((k) => Math.min(a.box.max[k], b.box.max[k]) + TOUCH / 2);
  const size = sub(max, min);
  const thin = size.indexOf(Math.min(...size));
  const n = [0, 0, 0];
  const middle = mul(add(min, max), 0.5);
  n[thin] = (b.box.min[thin] + b.box.max[thin]) / 2 >= (a.box.min[thin] + a.box.max[thin]) / 2 ? 1 : -1;
  const x = anyPerpendicular(n);
  const y = cross(n, x);
  const half = [Math.abs(dot(size, x)) / 2, Math.abs(dot(size, y)) / 2];
  const loop = [[-half[0], -half[1]], [half[0], -half[1]], half, [-half[0], half[1]]];
  const frame = { o: middle, x, y, n };
  // Either they touch along a line (a tube on a plate, a plate on its edge), where glue makes a bead some 4 mm wide,
  // or one sits inside the other (a tyre on its core) and they touch all round.
  const length = 2 * Math.max(...half);
  const slight = size[thin] < 2.5;
  const line = slight || sunkEdge(a, b, length);
  const bead = Math.max(4, Math.min(4 * half[0] * half[1], 4 * length));
  return {
    frame, n, gap, round: true, line, length, middle, loops: [loop], edgesA: [], edgesB: [],
    area: slight ? bead : Math.max(bead, sharedSkin(a, b)),
  };
}

// A plate that was pushed a little way into another one touches it along its edge all the same.
function sunkEdge(a, b, length) {
  const both = a.solid0.intersect(b.solid0);
  const { min, max } = both.isEmpty() ? { min: [0, 0, 0], max: [0, 0, 0] } : both.boundingBox();
  both.delete();
  const [thin, wide, long] = sub(max, min).sort((p, q) => p - q);
  return long > 0.6 * length && thin < 5 && wide < 0.2 * long;
}

// How much of the surface of one thing lies against the other, in mm².
function sharedSkin(a, b) {
  const [one, other] = a.raw.mesh.i.length < b.raw.mesh.i.length ? [a, b] : [b, a];
  const { v, i } = one.raw.mesh;
  const world = Array.from({ length: v.length / 3 }, (_, k) => one.toWorld(point(v, k)));
  const probes = [];
  const areas = [];
  for (let t = 0; t < i.length; t += 3) {
    const [p, q, r] = [world[i[t]], world[i[t + 1]], world[i[t + 2]]];
    const n = cross(sub(q, p), sub(r, p));
    const twice = len(n);
    if (twice < 0.01) continue;
    const out = mul(n, ((one.flip ? -1 : 1) * (TOUCH + 0.1)) / twice);
    probes.push(add(mul(add(add(p, q), r), 1 / 3), out));
    areas.push(twice / 2);
  }
  if (!probes.length) return 0;
  const inside = other.solid0.windingNumber(probes);
  return areas.reduce((sum, area, k) => sum + (inside[k] > 0 ? area : 0), 0);
}

// ---------------------------------------------------------------- which pairs are joined, and by whose fixing

// Nobody bolts through a battery: soft and light electronics are strapped down unless told otherwise.
const STRAPPED = new Set(['battery', 'receiver', 'esc', 'bec', 'fuse', 'light', 'tank']);
const LOOSE = /capacitor|sensor|microcontroller|mosfet|diode|resistor|relay|slip ring|decoration/;
const isStrapped = (item) => (STRAPPED.has(item.kind) && !item.component?.yard) || (item.kind === 'extra' && LOOSE.test(item.spec.type ?? ''));

// What the yard sells comes with holes of a size that goes with its weight.
const byWeight = (kg) => (kg > 60 ? 'M16' : kg > 15 ? 'M12' : kg > 4 ? 'M10' : 'M8');

const DEFAULT_FIX = (item) => ({
  type: isStrapped(item) ? 'strap' : 'bolts', n: isStrapped(item) ? 2 : 4,
  size: item.spec.bolt ?? (item.component?.yard ? byWeight(item.mass) : item.mass > 1.5 ? 'M6' : item.mass < 0.03 ? 'M3' : 'M4'), grade: '8.8', given: false,
});

export function fixOf(item) {
  const fix = item.design.fix;
  if (!fix || typeof fix !== 'object') return DEFAULT_FIX(item);
  const base = DEFAULT_FIX(item);
  if (fix.type && fix.type !== base.type) base.n = 4;
  if (!fix.type && (fix.size || fix.grade)) base.type = 'bolts';
  const out = { ...base, ...fix, given: true, asked: fix.size !== undefined };
  if (fix.to !== undefined) out.to = [fix.to].flat().filter(Boolean);
  return out;
}

// Both items may have a fixing. The one that names the other wins. A bought component is fixed to a fabricated part
// and not the other way round. Then the one that was written down, then the item that comes later in the list: it is
// being fixed to what is already there.
function whoFixes(a, b) {
  if (names(a, b) !== names(b, a)) return names(a, b) ? a : b;
  const allows = (one, other) => fixesOf(one).some((f) => !f.to) || names(one, other);
  if (allows(a, b) !== allows(b, a)) return allows(a, b) ? a : b;
  if (!allows(a, b)) return null;
  if (a.isPart !== b.isPart) return a.isPart ? b : a;
  if (a.fixing.given !== b.fixing.given) return a.fixing.given ? a : b;
  return a.index > b.index ? a : b;
}

// An item may be held in more than one way: a motor by its face and by a clamp round it, a battery by glue and straps.
const fixesOf = (item) => item.fixes ?? [item.fixing];
const names = (item, other) => fixesOf(item).some((f) => f.to?.includes(other.id));

const PRESSED = new Set(['strap', 'rubber', 'clamp', 'press']);

/**
 * Finds what is fixed to what on each link and makes the joints.
 * b: the build so far (items placed, mates found). Adds b.joints, and cutters for the holes to the items.
 */
export function fasten(b) {
  const byItem = new Map();
  for (const [x, y] of b.pairs) {
    if (x.link !== y.link || x.sticker || y.sticker || b.mated(x, y) || b.joined(x, y)) continue;
    const owner = whoFixes(x, y);
    if (!owner) continue;
    const other = owner === x ? y : x;
    if (heldByShaft(owner, other) || heldByShaft(other, owner) || rubs(owner, other) || rubs(other, owner)) continue;
    // A shaft that passes through a hole does not hold anything: only faces that lie against each other count.
    const patches = b.contact(x, y).filter((p) => !(p.round && b.passes(x, y)));
    if (!patches.length) continue;
    if (!byItem.has(owner)) byItem.set(owner, []);
    byItem.get(owner).push({ owner, other, patches, area: patches[0].area, round: !!patches[0].round });
  }
  for (const [owner, mine] of byItem) {
    const all = fixesOf(owner);
    for (const fix of all) {
      const pairs = all.length > 1 ? mine.filter((p) => isFor(fix, all, p.other)) : mine;
      if (!pairs.length) continue;
      owner.fixing = fix;
      joinAll(b, owner, goodSeats(owner, pairs));
    }
    [owner.fixing] = all;
  }
}

// Each fixing takes what it names. One that names nothing takes the rest.
const isFor = (fix, all, other) => (fix.to ? fix.to.includes(other.id) : !all.some((f) => f.to?.includes(other.id)));

// What sits on the shaft of a motor turns with it. The motor's mounting plate next to it does not.
function rubs(item, other) {
  if (item.onMotor === null || item.onMotor === undefined || names(item, other) || names(other, item)) return false;
  return other.isPart && !item.isPart && other.onMotor !== item.onMotor && other.link === item.link && !item.auto;
}

const RIDERS = new Set(['pulley', 'sprocket', 'gear', 'collar', 'bearing', 'hub', 'wheel']);

// Bearings sit in their bores and pulleys on their shafts. Nothing else is fixed to them unless somebody says so.
function heldByShaft(item, other) {
  if (!RIDERS.has(item.kind)) return false;
  if (names(item, other) || names(other, item)) return false;
  return item.kind === 'bearing' || (item.seated && !item.fixing.given && item.kind !== 'hub');
}

// Where a builder would put the bolts: into plates and not into the battery next door, on flat seats and not on the
// one point where something round happens to touch.
function goodSeats(owner, pairs) {
  const named = (p) => owner.seatedOn?.includes(p.other) || owner.fixing.to?.includes(p.other.id) || names(p.other, owner);
  let seats = pairs;
  const keepIf = (test) => {
    if (seats.some(test)) seats = seats.filter((p) => test(p) || named(p));
  };
  keepIf((p) => p.other.isPart && !p.round);
  keepIf((p) => p.other.isPart);
  keepIf((p) => !p.round);
  return seats.sort((p, q) => q.area - p.area);
}

function joinAll(b, owner, pairs) {
  const { type } = owner.fixing;
  if (type === 'bolts') return shareBolts(b, owner, pairs);
  // Straps, mounts and clamps hold an item to its best seat, glue and weld run along every seam.
  const used = PRESSED.has(type) && !owner.fixing.to ? pairs.slice(0, 1) : pairs;
  // The bead that was asked for is laid along every seam, longer ones get more of it
  const seams = used.map((pair) => seamOf(pair.patches[0]));
  const part = type === 'weld' ? Math.min(1, (owner.fixing.length ?? Infinity) / Math.max(1, seams.reduce((s, x) => s + x, 0))) : 1;
  used.forEach((pair, k) => b.addJoint(OTHER[type](b, owner, pair.other, pair, part * seams[k])));
  return undefined;
}

// n bolts per item, shared over the places where it touches something, the biggest seats first.
function shareBolts(b, owner, pairs) {
  const n = Math.max(1, Math.min(60, Math.round(owner.fixing.n ?? 4)));
  const seats = pairs.slice(0, n);
  const weight = seats.map((p) => Math.sqrt(Math.min(p.area, 20000)));
  const total = weight.reduce((s, w) => s + w, 0);
  const shares = seats.map(() => 1);
  let left = n - seats.length;
  while (left > 0) {
    let best = 0;
    for (let i = 1; i < seats.length; i++) {
      if (weight[i] / total / shares[i] > weight[best] / total / shares[best]) best = i;
    }
    shares[best]++;
    left--;
  }
  seats.forEach((pair, i) => b.addJoint(boltDown(b, owner, pair, shares[i])));
}

// ---------------------------------------------------------------- bolts

// From this weight on it is a machine: thick bolts are on the list, and thick plate is welded in several runs.
const heavy = (b) => (b.weighs ??= b.items.reduce((s, i) => s + (i.mass ?? 0), 0)) > 250;

function sizeOf(b, fixing, owner) {
  const size = String(fixing.size ?? 'M4').toUpperCase();
  if (BOLTS[size]) return size;
  b.report.once('warn', owner.id, `bolt-size-${size}`,
    `${owner.id}: there is no ${fixing.size} bolt. Sizes: ${(heavy(b) ? Object.getOwnPropertyNames(BOLTS) : Object.keys(BOLTS)).join(', ')}. M4 is used.`);
  return 'M4';
}

function gradeOf(b, fixing, owner) {
  const grade = String(fixing.grade ?? '8.8');
  if (GRADES[grade]) return grade;
  b.report.once('warn', owner.id, `bolt-grade-${grade}`,
    `${owner.id}: there is no bolt grade ${grade}. Grades: ${Object.keys(GRADES).join(', ')}. 8.8 is used.`);
  return '8.8';
}

function boltDown(b, owner, pair, n) {
  const { other, patches } = pair;
  const { fixing } = owner;
  const patch = patches[0];
  const holes = fixing.at?.length ? null : holesOf(owner, other, patch, fixing);
  // b.contact() measures from the first item of the pair; turn the normal so that it points from other to owner.
  const outward = patch.from === owner ? mul(patch.n, -1) : patch.n;
  const size = holes ? holes.size : fitting(b, owner, other, patch, sizeOf(b, fixing, owner), n, outward);
  if (holes && fixing.given && fixing.size && fixing.size !== size) {
    b.report.note(owner.id, `${owner.id}: its mounting holes are ${size}, so ${size} bolts are used and not ${fixing.size}.`);
  }
  if (holes && fixing.given && n > holes.places.length) {
    b.report.note(owner.id, `${owner.id}: its face has ${holes.places.length} ${size} holes, so ${holes.places.length} bolts go in and not ${n}.`);
  }
  const grade = gradeOf(b, fixing, owner);
  const spec = BOLTS[size];
  const places = fixing.at?.length
    ? fixing.at.slice(0, n).map((p) => ontoPlane(p, patch))
    : holes ? holes.places.slice(0, fixing.given && fixing.n ? Math.max(1, fixing.n) : 99) : spread(b, owner, other, patch, n, spec.d, outward);
  if (!holes && !fixing.at?.length && fixing.given && places.length < n) {
    b.report.note(owner.id, `${owner.id}: only ${places.length} of ${n} ${size} bolts find room against ${other.id}. More fit with a wider seat, smaller bolts, or fewer bolts of others beside them.`);
  }
  const bolts = places.map((at) => oneBolt(b, owner, other, at, outward, spec, patch));
  const joint = strengthOfBolts({
    a: owner.index, b: other.index, type: 'bolts', n: bolts.length, size, grade, at: patch.middle, bolts, area: patch.area,
  }, owner, other, spec, GRADES[grade], b);
  const cells = [owner, other].find(isCells);
  if (cells) return intoCells(b, joint, cells);
  return patch.line && owner.isPart && other.isPart ? onAnEdge(b, joint, owner, other) : joint;
}

// Cells in a wrapping. What the yard sells is a battery in a case of its own, with feet or a frame to it.
const isCells = (item) => item.kind === 'battery' && !item.component?.yard;

// A bought thing is bolted by the threads it comes with, and cells come with none: the screw goes through the wrapping.
function intoCells(b, joint, pack) {
  b.report.once('stop', pack.id, `cells-${pack.id}`,
    `${pack.id}: bolts into it go through its wrapping into the cells. That is a short circuit and a fire, and nothing in there holds a thread. `
    + `Hold it with fix: {type: 'strap', n: 4}, between walls it can lean on, or put a plate over it and bolt that down beside it.`, { rank: 25 });
  return { ...joint, shearN: 0.01 * joint.shearN, tensileN: 0.01 * joint.tensileN, weakest: `there is no thread in ${pack.id}` };
}

// Bolts squeeze two faces together. Along a line there is nothing to squeeze: the joint rocks and the bolts bend.
function onAnEdge(b, joint, owner, other) {
  b.report.once('warn', owner.id, `edge-${owner.id}`,
    `${owner.id}: touches ${other.id} only along a line, and bolts need a flat seat: they hold about a seventh of what they could. `
    + 'Lay it flat, weld it, or put a bracket between them.', { rank: 70 });
  return { ...joint, shearN: 0.15 * joint.shearN, tensileN: 0.15 * joint.tensileN, weakest: `${owner.id} rocks on its edge and works the bolts loose` };
}

// When nobody asked for a size, one is taken that leaves some metal round the holes: M3 into the edge of a 5 mm plate.
function fitting(b, owner, other, patch, size, n, outward) {
  const { fixing } = owner;
  if (fixing.asked || fixing.at?.length) return size;
  const smaller = Object.keys(BOLTS).filter((k) => BOLTS[k].d <= BOLTS[size].d && BOLTS[k].d >= 2.5).reverse();
  return smaller.find((k) => {
    const { d } = BOLTS[k];
    const places = spread(b, owner, other, patch, n, d, outward);
    return places.length === n && places.every((p) => Math.min(
      owner.isPart ? edgeDistance(patch, p, patch.from === owner) : Infinity, other.isPart ? edgeDistance(patch, p, patch.from === other) : Infinity,
    ) >= 0.7 * d);
  }) ?? size;
}

// Motors and gearboxes come with threaded holes on a circle. Bolts go there and nowhere else.
function holesOf(owner, other, patch, fixing) {
  const mount = owner.component?.mount;
  if (!mount?.pcd || !BOLTS[mount.thread]) return null;
  const face = owner.toWorld([0, mount.face, 0]);
  if (Math.abs(dot(sub(face, patch.frame.o), patch.n)) > SINK + TOUCH) return null;
  const across = Math.abs(dot(owner.dirWorld([0, 1, 0]), patch.n));
  if (across < 0.999) return null;
  const places = mountPoints(owner, mount).map((p) => ontoPlane(owner.toWorld(p), patch));
  const outward = patch.from === owner ? patch.n : mul(patch.n, -1);
  const sound = places.filter((p) => thickness(other, p, outward).through > 0.5);
  return sound.length >= Math.min(2, mount.holes) ? { size: mount.thread, places: sound } : null;
}

// The holes are somewhere on the circle: look at the part to see where.
function mountPoints(owner, { face, side, holes, pcd }) {
  const { raw } = owner;
  if (raw.mountPoints) return raw.mountPoints;
  const drop = -(owner.component.shape?.off ?? 0);
  const inward = side === 'back' ? 1 : -1;
  const ring = (phase) => Array.from({ length: holes }, (_, k) => {
    const a = phase + (2 * Math.PI * k) / holes;
    return [(pcd / 2) * Math.cos(a), face, (pcd / 2) * Math.sin(a) + drop];
  });
  const open = (points) => raw.solid.windingNumber(points.map(([x, y, z]) => [x, y + inward * 0.8, z])).filter((w) => !w).length;
  const phases = [0, Math.PI / 4, Math.PI / holes, Math.PI / 2, Math.PI / 6];
  raw.mountPoints = phases.map(ring).reduce((best, points) => (open(points) > open(best) ? points : best));
  return raw.mountPoints;
}

const ontoPlane = (p, patch) => sub(p, mul(patch.n, dot(sub(p, patch.frame.o), patch.n)));

// Spreads n points over the contact patch: far from its edges, and as far from each other as possible. Heads need room
// beside each other and beside the bolts that are there already, so there may be fewer than n in the end. When not all
// fit at a good distance from the edge they are tried nearer to it; very near, only as long as that holds more.
function spread(b, owner, other, patch, n, d, outward) {
  const near = b.near(owner).filter((item) => item !== other && item !== owner && !item.sticker);
  const key = JSON.stringify([
    owner.placedKey, other.placedKey, patch.middle, patch.n, patch.area, n, d, outward, owner.holes, other.holes, near.map((item) => item.placedKey),
  ]);
  return b.cached('spread', key, () => spreadOut(b, owner, other, patch, n, d, outward, near)).map((p) => [...p]);
}

function spreadOut(b, owner, other, patch, n, d, outward, near) {
  const taken = [...owner.holes, ...other.holes];
  const again = goesOn(b, patch, taken, d);
  const clear = (c) => taken.every((h) => clearOf(c.p, h, d, patch.n));
  let best = { places: [], holds: 0 };
  let widest = null;
  for (const inset of INSETS) {
    const seats = seatPoints(b.wasm, patch, d, inset);
    if (!seats.length) continue;
    widest ??= seats[0];
    const places = choose(near, owner, other, patch, n, d, outward, [...again, ...seats.filter(clear)]);
    const holds = places.length * Math.max(0.15, Math.min(1.67, inset - 0.5));       // the strip between hole and edge, see bearing()
    if (holds > best.holds || (places.length === n && inset > 1)) best = { places, holds };
    if (places.length === n || inset < 0.8) break;
  }
  return best.places.length ? best.places.map((c) => c.p) : [widest?.p ?? patch.middle];
}

const INSETS = [2, 1.75, 1.5, 1.3, 1.1, 0.95, 0.8, 0.7, 0.62, 0.55, 0.49, 0.4, 0.3, 0.2, 0.12];   // from the edge, in bolt diameters

function choose(near, owner, other, patch, n, d, outward, free) {
  const chosen = [];
  const later = [];                  // something is in the way of the bolt or its head: only when there is no other place
  let pool = free.map((c) => ({ ...c, apart: Infinity, worth: Math.min(c.edge, 2 * d) * 0.5 + (c.through ? 1000 : 0) }));
  const take = (test) => {
    while (chosen.length < n && pool.length) {
      const score = (c) => c.worth + (chosen.length ? c.apart : (n === 1 ? -1 : 1) * len(sub(c.p, patch.middle)));
      const best = pool.reduce((m, c) => (score(c) > score(m) ? c : m));
      pool.splice(pool.indexOf(best), 1);
      if (test && blocked(near, owner, other, best.p, outward, d)) { later.push(best); continue; }
      chosen.push(best);
      for (const c of [...pool, ...later]) c.apart = Math.min(c.apart, len(sub(best.p, c.p)));
      pool = pool.filter((c) => c.apart >= 1.9 * d);
    }
  };
  take(true);
  pool = later.filter((c) => c.apart >= 1.9 * d);
  take(false);
  return chosen;
}

// Bolts that come out opposite: two cheeks with a disc between them are held by the same bolts, right through all three.
function goesOn(b, patch, holes, d) {
  const section = new b.wasm.CrossSection(patch.loops);
  const inner = section.offset(-0.5 * d, 'Miter', 2);
  const out = [];
  for (const hole of holes) {
    if (Math.abs(dot(hole.dir, patch.n)) < 0.999 || hole.d < 0.95 * d || hole.d > 1.2 * d) continue;
    const p = ontoPlane(hole.at, patch);
    const q = sub(p, patch.frame.o);
    if (inner.isEmpty() || !(inner.windingNumber([[dot(q, patch.frame.x), dot(q, patch.frame.y)]])[0] > 0)) continue;
    const alone = holes.every((h) => clearOf(p, h, d, patch.n) || (Math.abs(dot(h.dir, patch.n)) > 0.999 && len(sub(ontoPlane(h.at, patch), p)) < 0.3));
    if (alone && !out.some((o) => len(sub(o.p, p)) < 0.3)) out.push({ p, edge: d, through: true });
  }
  section.delete();
  inner.delete();
  return out;
}

// Beside a hole that goes the same way there is a head, of one that crosses only the wall has to stay.
function clearOf(p, hole, d, n) {
  const q = sub(p, hole.at);
  const along = dot(q, hole.dir);
  if (Math.abs(along) > hole.length / 2 + 2) return true;
  return len(sub(q, mul(hole.dir, along))) > hole.d / 2 + (Math.abs(dot(hole.dir, n)) > 0.5 ? 1.2 * d : d / 2 + 1);
}

// Points inside the patch: on a line so many bolt diameters from its edge, plus a loose grid in the middle.
function seatPoints(wasm, patch, d, inset) {
  const section = new wasm.CrossSection(patch.loops);
  const inner = section.offset(-inset * d, 'Miter', 2);
  const out = [];
  if (!inner.isEmpty() && inner.area() > 0.02) {
    for (const loop of inner.toPolygons()) walk(loop, Math.max(d, 4), (p) => out.push({ p: lift(patch.frame, p), edge: inset * d }));
    const { min, max } = inner.bounds();
    const step = Math.max(2.5 * d, Math.sqrt(Math.max(inner.area(), 1) / 60));
    const grid = [];
    for (let x = min[0] + step / 2; x < max[0]; x += step) {
      for (let y = min[1] + step / 2; y < max[1]; y += step) grid.push([x, y]);
    }
    if (grid.length) {
      const inside = inner.windingNumber(grid);
      grid.forEach((p, i) => { if (inside[i] > 0) out.push({ p: lift(patch.frame, p), edge: 2 * d }); });
    }
  }
  inner.delete();
  section.delete();
  return out.slice(0, 400);
}

function walk(loop, step, visit) {
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    const q = loop[(i + 1) % loop.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(l / step));
    for (let k = 0; k < n; k++) visit([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
  }
}

// Would a third item be in the way of the head or the shank? `outward` points from the seat into the owner.
function blocked(around, owner, other, p, outward, d) {
  const near = around.filter((item) => inBox(item.box, p, 13 + d * 0.6));
  if (!near.length) return false;
  const probes = [[owner, outward], [other, mul(outward, -1)]].map(([item, dir]) => {
    const { through } = thickness(item, p, dir);
    return add(p, mul(dir, Math.min(through, 12) + d * 0.6));
  });
  return near.some((item) => probes.some((probe) => inBox(item.box, probe, 1) && item.solid0.windingNumber([probe])[0] > 0));
}

const inBox = (box, p, by) => p.every((x, k) => x > box.min[k] - by && x < box.max[k] + by);

// How much material there is behind a point on the seat, going in direction dir.
export function thickness(item, p, dir) {
  const from = add(p, mul(dir, -TOUCH - 0.5));
  const reach = 400;
  const hits = item.solid0.rayCast(from, add(from, mul(dir, reach)));
  hits.sort((x, y) => x.distance - y.distance);
  let inside = 0;
  let start = null;
  for (const hit of hits) {
    const at = hit.distance * reach;
    if (hit.crossing > 0) {
      if (inside === 0) {
        // The material has to begin at the seat. Something further along is another wall.
        if (at > 2 * TOUCH + 1.5) break;
        start = at;
      }
      inside++;
    } else {
      inside--;
      if (inside <= 0 && start !== null) return { through: at - start, start: start - TOUCH - 0.5 };
      inside = Math.max(0, inside);
    }
  }
  return { through: 0, start: 0 };
}

const STOCK_LENGTHS = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 120, 140, 160, 200, 220, 240, 260, 280, 300, 340, 380];

function oneBolt(b, owner, other, at, outward, spec, patch) {
  const mine = thickness(owner, at, outward).through;
  const theirs = thickness(other, at, mul(outward, -1)).through;
  // The head goes on the thinner side. Bought components have threaded holes and never take the head.
  let headOnOwner = mine <= theirs;
  if (!owner.isPart && other.isPart) headOnOwner = false;
  if (owner.isPart && !other.isPart) headOnOwner = true;
  if ((headOnOwner ? mine : theirs) > 60 && (headOnOwner ? theirs : mine) < 60) headOnOwner = !headOnOwner;
  const [head, thread] = headOnOwner ? [owner, other] : [other, owner];
  const grip = Math.max(headOnOwner ? mine : theirs, 0.5);
  // Bought parts have threads as deep as they need to be.
  const depth = Math.max(headOnOwner ? theirs : mine, thread.isPart ? 0.5 : 1.5 * spec.d);
  const inward = headOnOwner ? mul(outward, -1) : outward;
  const nut = thread.isPart && depth < 1.0 * spec.d;
  const engaged = nut ? depth : Math.min(depth, 2 * spec.d);
  const wanted = grip + engaged + (nut ? 1.1 * spec.d : 0);
  const length = STOCK_LENGTHS.find((l) => l >= wanted - 1) ?? Math.ceil(wanted);
  const top = sub(at, mul(inward, grip));
  const bolt = {
    at: top, dir: inward, length: nut ? length : Math.min(length, grip + engaged),
    d: spec.d, head: head.index, thread: thread.index, grip, engaged, nut,
    edgeHead: head.isPart ? edgeDistance(patch, at, head === patch.from) : Infinity,
    edgeThread: thread.isPart ? edgeDistance(patch, at, thread === patch.from) : Infinity,
  };
  drill(b, head, bolt, (spec.clearance ?? spec.d * 1.1), top, grip + 1.5);
  drill(b, thread, bolt, nut ? (spec.clearance ?? spec.d * 1.1) : spec.d, at, engaged + 1);
  return bolt;
}

function drill(b, item, bolt, d, from, depth) {
  const start = sub(from, mul(bolt.dir, 0.8));
  const length = depth + 0.8;
  const middle = add(start, mul(bolt.dir, length / 2));
  item.holes.push({ at: middle, dir: bolt.dir, length, d });
  if (item.isPart) b.cut(item, { at: middle, dir: bolt.dir, length, d, why: 'bolt' });
}

function edgeDistance(patch, at, isFrom) {
  const loops = isFrom ? patch.edgesA : patch.edgesB;
  if (!loops.length) return Infinity;
  const q = sub(at, patch.frame.o);
  const p = [dot(q, patch.frame.x), dot(q, patch.frame.y)];
  let best = Infinity;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) best = Math.min(best, toSegment(p, loop[i], loop[(i + 1) % loop.length]));
  }
  return best;
}

function toSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

// Strength of what surrounds a bolt. Infill makes a print weaker, but bolts sit in its solid walls.
function plate(item, b, at) {
  const m = b.materials[b.materialAt(item, at)] ?? {};
  const fill = item.infill ? 0.45 + 0.55 * item.infill : 1;
  // What a component is bolted by is aluminium or steel, whatever the rest of it is.
  return { uts: item.isPart ? (m.uts ?? 100) * fill : 280, name: item.id };
}

function strengthOfBolts(joint, owner, other, spec, grade, b) {
  const failures = [];
  let shear = 0;
  let tensile = 0;
  let shearHow = '';
  let tensileHow = '';
  const count = (map, how, value) => map.set(how, (map.get(how) ?? 0) + value);
  const shearBy = new Map();
  const tensileBy = new Map();
  for (const bolt of joint.bolts) {
    const head = plate(b.items[bolt.head], b, bolt.at);
    const thread = plate(b.items[bolt.thread], b, add(bolt.at, mul(bolt.dir, bolt.length - 1)));
    const inShear = [
      ['bolts shear', SHEAR * grade.uts * spec.area],
      [`${head.name} tears at the holes`, bearing(head.uts, spec.d, bolt.grip, bolt.edgeHead)],
      [`${thread.name} tears at the holes`, bearing(thread.uts, spec.d, bolt.engaged, bolt.edgeThread)],
    ];
    const inTension = [
      ['bolts snap', 0.9 * grade.uts * spec.area],
      [`heads pull through ${head.name}`, SHEAR * head.uts * Math.PI * (spec.head ?? 1.6 * spec.d) * bolt.grip],
      bolt.nut
        ? ['nuts strip', 0.95 * grade.uts * spec.area]
        : [`threads strip in ${thread.name}`, threads(thread.uts, spec.d, bolt.engaged, bolt.edgeThread)],
    ];
    const s = least(inShear);
    const t = least(inTension);
    shear += s[1];
    tensile += t[1];
    count(shearBy, s[0], 1);
    count(tensileBy, t[0], 1);
  }
  shearHow = most(shearBy);
  tensileHow = most(tensileBy);
  failures.push(shearHow, tensileHow);
  return {
    ...joint, shearN: shear, tensileN: tensile, soft: 0,
    weakest: shear <= tensile ? shearHow : tensileHow, weakestShear: shearHow, weakestTension: tensileHow,
  };
}

// A plate gives at a bolt by crushing (2 d t) or by the strip between hole and edge tearing out.
function bearing(uts, d, t, edge) {
  const crush = 2 * d * t * uts;
  const strip = 2 * Math.max(0.15 * d, edge - d / 2) * t * SHEAR * uts;
  return Math.min(crush, strip);
}

function threads(uts, d, engaged, edge) {
  const wall = Math.min(1, Math.max(0.25, edge / (1.2 * d)));
  return SHEAR * uts * Math.PI * d * 0.55 * engaged * wall;
}

const least = (list) => list.reduce((a, b) => (b[1] < a[1] ? b : a));
const most = (map) => [...map].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])[0];

// ---------------------------------------------------------------- everything that is not a bolt

const seat = (owner, other, pair, type) => ({
  a: owner.index, b: other.index, type, n: 1, size: null, grade: null, at: pair.patches[0].middle, bolts: [], soft: 0,
  area: pair.patches.reduce((s, p) => s + p.area, 0), normal: pair.patches[0].n,
});

const seamOf = (patch) => (patch.line ? 2 * patch.length : patch.round ? 2 * Math.sqrt(patch.area) : perimeterOf(patch.loops));

// Where the bead of a weld is seen (a picture only: strength and hold come from length, throat and path). Things that meet in an edge have a box for a patch,
// and a box lies beside a seam that slants; so the edge itself is looked for: what of one reaches into the other when it is pushed a hair further.
function seamLine(a, c, patch) {
  const loop = patch.loops[0].map((p) => lift(patch.frame, p));
  if (!patch.round) return [...loop, loop[0]];
  const pushed = a.solid0.translate(mul(patch.n, Math.max(0, patch.gap) + 0.6)), both = pushed.intersect(c.solid0), { vertProperties: v, numProp: w } = both.getMesh(), pts = [];
  pushed.delete(); both.delete();
  for (let k = 0; k < v.length; k += w) pts.push([v[k], v[k + 1], v[k + 2]]);
  if (pts.length < 4) return loop;
  const far = (p) => pts.reduce((q, x) => (len(sub(x, p)) > len(sub(q, p)) ? x : q)), from = far(pts[0]), to = far(from), along = sub(to, from), long = len(along);
  if (long < 8 || pts.some((x) => len(cross(sub(x, from), along)) / long > 12)) return loop;             // it goes round something
  return [from, to];
}

function weld(b, owner, other, pair, wanted) {
  const bearing = [owner, other].find((i) => i.kind === 'bearing');
  if (bearing) {
    const lies = press(b, owner, other, pair);
    b.report.once('warn', bearing.id, `seat-${bearing.id}-weld`,
      `${bearing.id}: the weld is not used on ${bearing === owner ? other.id : owner.id}: the heat of a weld ruins the balls and the rings. It only lies against it and shifts at ${sayN(lies.shearN)}. What holds it there: a rim or a step round it, or a shaft through it.`, { rank: 58 });
    return { ...lies, length: 0 };
  }
  const [seat0] = pair.patches;
  const [ma, mb] = [owner, other].map((x) => b.materials[b.materialAt(x, seat0.middle)]);
  const length = Math.min(wanted, seamOf(seat0));
  const { frame, n } = pair.patches[0];
  const outward = pair.patches[0].from === owner ? mul(n, -1) : n;
  const thin = Math.min(
    thickness(owner, pair.patches[0].middle, outward).through || 3,
    thickness(other, pair.patches[0].middle, mul(outward, -1)).through || 3,
    wallOf(owner), wallOf(other),
  );
  const throat = 0.7 * Math.min(heavy(b) ? 14 : 8, Math.max(1.5, heavy(b) && thin > 8 ? 0.7 * thin + 2.4 : thin));
  const same = isMetal(ma) && isMetal(mb) && ma.family === mb.family;
  const keeps = same ? (WELDS[ma.family] ?? 0.5) * (/7075|2024/.test(`${owner.material} ${other.material}`) ? 0.5 : 1) : 0;
  const holds = SHEAR * Math.min(ma?.uts ?? 50, mb?.uts ?? 50) * keeps * throat * length;
  if (!same) {
    b.report.once('stop', owner.id, `weld-${owner.id}-${other.id}`,
      `${owner.id}: ${ma?.name ?? owner.material} can't be welded to ${other.id} (${mb?.name ?? other.material}). `
      + 'Weld only joins metals of the same family. Use bolts, or glue.');
  } else if (keeps < 0.35) {
    b.report.once('warn', owner.id, `weld-hot-${owner.id}`,
      `${owner.id}: ${ma.name} cracks beside a weld and keeps about ${Math.round(keeps * 100)}% of its strength there. Bolts hold it better, or use 6061 or 5052.`);
  }
  return {
    ...seat(owner, other, pair, 'weld'), length, throat, shearN: holds, tensileN: holds * 1.2,
    path: pair.patches[0].loops[0].map((p) => lift(frame, p)),
    ...(heavy(b) && { seam: seamLine(owner, other, pair.patches[0]) }),
    weakest: `the weld tears (${Math.round(length)} mm long, ${throat.toFixed(1)} mm throat)`,
  };
}

const wallOf = (item) => item.wall ?? Math.min(...sub(item.box.max, item.box.min));

// MPa the glue between two things holds, and what lets go first.
function stickiness(b, owner, other) {
  let grip = EPOXY;
  let name = 'the glue lets go';
  for (const item of [owner, other]) {
    const m = b.materials[item.material] ?? {};
    const slippery = /uhmw|hdpe|ptfe|tpu/i.test(`${item.material}${m.look ?? ''}`);
    const bond = slippery ? 0.8 : EPOXY * (STICKS[m.family] ?? 1);
    const skin = 0.35 * (m.uts ?? 50);
    if (Math.min(bond, skin) < grip) {
      grip = Math.min(bond, skin);
      name = skin < bond ? `the skin of ${item.id} tears off` : `the glue lets go of ${item.id}`;
    }
  }
  return { grip, name };
}

// Cells and controllers come in a skin of shrink wrap, a sixth of a millimetre of plastic that lies round them loosely.
// Glue gets hold of that and of nothing else: pulled, it peels off from one edge to the other, pushed along, it tears
// along the long side. N per mm of edge.
const WRAPPED = { battery: 6, esc: 8, bec: 6, receiver: 6 };

function glue(b, owner, other, pair) {
  const joint = seat(owner, other, pair, 'glue');
  const { grip, name } = stickiness(b, owner, other);
  const shear = grip * joint.area * 0.6;
  const wrapped = [owner, other].find((item) => !item.isPart && WRAPPED[item.kind]);
  if (!wrapped) return { ...joint, shearN: shear, tensileN: shear * 0.6, weakest: name };
  const [short, long] = sidesOf(joint.area, pair.patches[0]);
  const film = WRAPPED[wrapped.kind];
  return { ...joint, shearN: Math.min(shear, film * long), tensileN: Math.min(0.6 * shear, film * short), weakest: `the shrink wrap of ${wrapped.id} peels off` };
}

/** The sides of a rectangle as big and as long round its edge as a seat. */
function sidesOf(area, patch) {
  const half = Math.max(patch.loops?.length ? perimeterOf(patch.loops) / 2 : 0, 2 * Math.sqrt(area));
  const off = Math.sqrt(Math.max(0, (half * half) / 4 - area));
  return [half / 2 - off, half / 2 + off];
}

function rubber(b, owner, other, pair) {
  const n = Math.max(1, Math.round(owner.fixing.n ?? 4));
  const d = BOLTS[sizeOf(b, owner.fixing, owner)].d;
  // A bobbin of rubber about 3 d across, torn from its steel washer at some 3 MPa.
  const each = 3 * Math.PI * (1.6 * d) ** 2;
  return {
    ...seat(owner, other, pair, 'rubber'), n, size: owner.fixing.size ?? 'M4', shearN: n * each, tensileN: n * each * 0.8,
    soft: 8, weakest: `the rubber mounts tear (${n} of them)`,
  };
}

function strap(b, owner, other, pair) {
  const joint = seat(owner, other, pair, 'strap');
  const n = Math.max(1, Math.round(owner.fixing.n ?? 2));
  const holds = n * 220 + 0.06 * Math.min(joint.area, 8000);
  return { ...joint, n, shearN: holds * 0.8, tensileN: holds, soft: 3, weakest: 'the straps let go' };
}

const madeOf = (item) => (item.isPart ? `${item.id} is ${item.process === 'print' ? 'printed' : 'cut'} from ${item.material}` : `${item.id} is a bought part`);

function print(b, owner, other, pair) {
  const joint = seat(owner, other, pair, 'print');
  const m = b.materials[owner.material] ?? {};
  const ok = owner.isPart && other.isPart && owner.material === other.material && owner.process === 'print';
  if (!ok) {
    b.report.once('stop', owner.id, `print-${owner.id}-${other.id}`,
      `${owner.id}: fix type print means that it comes out of the printer in one piece with ${other.id}, so both have to be printed, and in the same material. `
      + `Here ${madeOf(owner)} and ${madeOf(other)}. Use bolts or glue.`);
  }
  const holds = 0.8 * (m.uts ?? 30) * joint.area * (0.45 + 0.55 * (owner.infill || 1));
  return { ...joint, shearN: 0.6 * holds, tensileN: holds, weakest: `${owner.id} breaks along the seam` };
}

function press(b, owner, other, pair) {
  const joint = seat(owner, other, pair, 'press');
  const holds = 2 * Math.min(joint.area, 4000);
  return { ...joint, shearN: holds, tensileN: holds, weakest: 'the press fit slides out' };
}

function clamp(b, owner, other, pair) {
  const joint = seat(owner, other, pair, 'clamp');
  const holds = 1800 + 1.2 * Math.min(joint.area, 3000);
  return { ...joint, shearN: holds, tensileN: holds, weakest: 'the clamp slips' };
}

const OTHER = { weld, glue, rubber, strap, print, press, clamp };

// ---------------------------------------------------------------- what stands in the way of what

// Machines hold their loads by what stands in the way as much as by what is tightened: a bearing against its
// shoulder, a collar against an upright, a battery against the wall of its tray. A gap up to REACH closes when
// something slides that far, and seats that hold by friction do slide.
const REACH = 2.5;                 // mm
const BETWEEN = 1.6;               // mm, a second look half way: two overlaps give the area and the gap

/**
 * Where items of one body would run into each other.
 * items: { index, link, solid, box: { min, max }, crush (MPa it stands before it dents), sticker, dirs? }, in the robot frame.
 * axisOf(p, q): undefined when any direction counts, null when the two are not to be looked at, or the one axis that
 * does (what turns in the other's middle only meets it along the axle).
 * Returns [{ a, b, n (from a to b), area mm², gap mm, holds N, at }].
 */
export function contactsOf(items, axisOf = () => undefined) {
  const out = [];
  const order = items.filter((i) => i.solid && !i.sticker).sort((p, q) => p.box.min[0] - q.box.min[0]);
  for (let i = 0; i < order.length; i++) {
    for (let k = i + 1; k < order.length; k++) {
      const [p, q] = [order[i], order[k]];
      if (q.box.min[0] > p.box.max[0] + REACH) break;
      if (!boxesMeet(p.box, q.box, REACH)) continue;
      const only = axisOf(p, q);
      if (only === null) continue;
      for (const found of standing(p, q, waysOf(p, q, only))) {
        out.push({ ...found, a: p.index, b: q.index, holds: found.area * Math.min(p.crush, q.crush) });
      }
    }
  }
  return out;
}

// Between two tests an agent moves one thing in a hundred. The solids of all the others are still the same objects, so
// what was found out about a pair of them is kept for as long as both are there.
const known = new WeakMap();       // solid → WeakMap(solid → { directions: what stands in the way })

function standing(p, q, ways) {
  if (!known.has(p.solid)) known.set(p.solid, new WeakMap());
  const pairs = known.get(p.solid), key = JSON.stringify([ways, p.box, q.box]);
  if (pairs.get(q.solid)?.key !== key) {
    const rest = meetsNow(p, q);
    pairs.set(q.solid, { key, found: ways.map((dir) => inTheWay(p, q, dir, rest)).filter(Boolean) });
  }
  return pairs.get(q.solid).found;
}

const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const parallel = (u, v) => Math.abs(dot(u, v)) > 0.9995;

function waysOf(p, q, only) {
  const lines = only ? [only] : [...AXES];
  if (!only) for (const d of [...(p.dirs ?? []), ...(q.dirs ?? [])]) if (!lines.some((l) => parallel(l, d))) lines.push(d);
  return lines.flatMap((l) => [l, mul(l, -1)]);
}

/** Would a run into b if it moved along n? rest: mm³ they share where they are (a press fit does). */
export function inTheWay(a, b, n, rest = meetsNow(a, b)) {
  const ahead = a.box.min.every((x, k) => x + REACH * n[k] < b.box.max[k] - 0.02 && a.box.max[k] + REACH * n[k] > b.box.min[k] + 0.02);
  if (!ahead) return null;
  const [all, box] = shared(a, b, mul(n, REACH));
  const far = all - rest;
  if (far < 2) return null;
  const area = (far - shared(a, b, mul(n, BETWEEN))[0] + rest) / (REACH - BETWEEN);
  if (!(area > 4)) return null;
  const gap = Math.max(0, REACH - far / area);
  return { a: a.index, b: b.index, n, area, gap, at: mul(add(box.min, box.max), 0.5), holds: area * Math.min(a.crush, b.crush) };
}

const meetsNow = (a, b) => (boxesMeet(a.box, b.box, -0.02) ? shared(a, b, [0, 0, 0])[0] : 0);

// mm³ two solids have in common when the first is moved by d, and where.
function shared(a, b, d) {
  const moved = a.solid.translate(d);
  const both = moved.intersect(b.solid);
  const volume = both.volume();
  const box = volume > 0 ? both.boundingBox() : null;
  moved.delete();
  both.delete();
  return [volume, box];
}

// MPa at which something bought gives way when it is pressed against: cells dent, foam folds, a housing of
// aluminium or nylon takes about what its plastic does.
const CRUSH = { battery: 4, wheel: 6, receiver: 25, esc: 25, bec: 25, switch: 40, light: 15, extra: 25 };

/** What presses an item in, MPa. A print gives with its infill. */
export const crushOf = (item, m) => CRUSH[item.kind] ?? (m?.yield ?? 200) * (item.infill ? 0.45 + 0.55 * item.infill : 1);

// ---------------------------------------------------------------- things that sit on a shaft or in a bore

/**
 * What keeps hardware where it is: a bearing pressed into its seat, a pulley or hub clamped on its shaft, or what the
 * builder asked for instead. at: the middle of the seat, dir: along the shaft. What can't be done here is said.
 */
export function seatJoint(b, a, c, seat) {
  const plain = slides(b, a, c, seat);
  const asked = askedFor(a, c);
  if (!asked || asked.type === plain.type) return plain;
  const other = instead(b, a, c, seat, plain, asked);
  if (typeof other !== 'string') return other;
  const { x, y, type } = asked;
  b.report.once('warn', x.id, `seat-${x.id}-${type}`,
    `${x.id}: ${ASKED[type] ?? `${type} is`} not used on ${y.id}: ${other} It stays ${plain.type === 'press' ? 'a press fit' : 'on its set screws'} and slides along the shaft at ${sayN(plain.tensileN)}. ${whatHelps(b, a, c, plain)}`,
    { rank: 58 });
  return plain;
}

const ASKED = { bolts: 'the bolts are', weld: 'the weld is', glue: 'the glue is', press: 'the press fit is', clamp: 'the clamp is', strap: 'the straps are', rubber: 'the rubber mounts are' };
const sayN = (n) => (n < 1000 ? `${Math.round(n / 10) * 10} N` : `${(n / 1000).toFixed(n < 9950 ? 1 : 0)} kN`);

// Which of the two asks for something here. A list of other parts in `to` is about those, and bolts that name nobody
// are for what the thing lies against, unless it is a shaft: that lies against nothing. How a motor is mounted says
// nothing about the pulley on it.
function askedFor(a, c) {
  for (const [x, y] of [[a, c], [c, a]]) {
    for (const fix of fixesOf(x)) {
      if (!fix?.given || !fix.type || (!fix.to && !RIDERS.has(x.kind) && !isRound(x))) continue;
      if (fix.to ? fix.to.includes(y.id) : fix.type !== 'bolts' || (isRound(x) && y.isPart)) return { x, y, type: fix.type, fix };
    }
  }
  return null;
}

const isRound = (item) => item.kind === 'shaft' || item.spec?.type === 'rod';

/** The joint somebody asked for in place of a press fit or set screws, or in words why there is none. */
function instead(b, a, c, seat, plain, { x, type, fix }) {
  const [ma, mc] = [b.materials[a.material] ?? {}, b.materials[c.material] ?? {}];
  const bearing = [a, c].find((i) => i.kind === 'bearing');
  if (type === 'weld') {
    if (bearing) return 'the heat of a weld ruins the balls and the rings.';
    if (!isMetal(ma) || !isMetal(mc) || ma.family !== mc.family) return `${a.id} is ${ma.family ?? a.material} and ${c.id} is ${mc.family ?? c.material}, and a weld only joins metals of one kind.`;
    return weldRound(a, c, ma, mc, seat);
  }
  if (type === 'glue') {
    const glued = glueRound(b, a, c, seat);
    return plain.type === 'press' ? { ...glued, tensileN: glued.tensileN + plain.tensileN, shearN: plain.shearN } : glued;
  }
  if (type === 'press') return slides(b, a, c, { ...seat, type: 'press' });
  if (type === 'bolts') return bearing ? ringOfScrews(b, bearing, bearing === a ? c : a, seat, plain, fix) : isRound(x) ? crossBolts(b, x, x === a ? c : a, seat, plain, fix) : 'nothing on it takes a bolt that way.';
  return `that is not how something round is held.`;
}

function whatHelps(b, a, c, plain) {
  const bearing = [a, c].find((i) => i.kind === 'bearing');
  if (bearing) return `What holds it there: a shoulder or a plate against its outer ring, fix type bolts (screws with washers over its edge) or glue in the bore.`;
  const d = Math.round(plain.across * 10) / 10;
  const collar = b.catalogue?.[`collar-${d}`] ? `a collar-${d}` : 'a collar';
  return `What holds it there: ${collar} against what it goes through, on both sides, or fix type bolts (a cross bolt through both).`;
}

const drawn = (p, w, turn) => add(mul(p, Math.cos(turn)), mul(w, Math.sin(turn)));

/**
 * Screws beside a bearing with a washer over the edge of its outer ring, by turns from both faces. Each bends over
 * its washer, so it holds about a third of what it does when it is pulled straight.
 */
function ringOfScrews(b, bearing, home, seat, plain, fix) {
  const { at, dir, width } = seat;
  const size = sizeOf(b, fix, bearing);
  const grade = gradeOf(b, fix, bearing);
  const spec = BOLTS[size];
  const n = Math.max(1, Math.min(24, Math.round(fix.n ?? 4)));
  const [e1, e2] = [unit(anyPerpendicular(dir)), cross(dir, unit(anyPerpendicular(dir)))];
  const r = seat.d / 2 + 0.75 * spec.d;
  const bolts = [];
  for (let k = 0; k < n; k++) {
    const face = k % 2 ? 1 : -1;
    const p = add(add(at, mul(dir, (face * width) / 2)), mul(drawn(e1, e2, ((k + 0.25) / n) * 2 * Math.PI), r));
    const inward = mul(dir, -face);
    const deep = home.isPart ? thickness(home, p, inward).through : 1.5 * spec.d;
    if (deep < 0.8 * spec.d) continue;
    const engaged = Math.min(deep, 2 * spec.d);
    const bolt = { at: add(p, mul(inward, -1)), dir: inward, length: engaged + 1, d: spec.d, head: bearing.index, thread: home.index, grip: 1, engaged, nut: false, edgeHead: Infinity, edgeThread: Infinity, face };
    drill(b, home, bolt, spec.d, p, engaged + 1);
    bolts.push(bolt);
  }
  if (!bolts.length) return `${home.id} has no metal beside its rim that an ${size} screw could go into.`;
  const each = (bolt) => 0.35 * Math.min(0.9 * GRADES[grade].uts * spec.area, threads(plate(home, b).uts, spec.d, bolt.engaged, 1.2 * spec.d));
  const ways = [1, -1].map((face) => bolts.filter((o) => o.face === face).reduce((s, o) => s + each(o), 0));
  if (bolts.length < n) b.report.note(bearing.id, `${bearing.id}: only ${bolts.length} of the ${n} ${size} screws round it find metal in ${home.id}.`);
  if (Math.min(...ways) <= 0) b.report.note(bearing.id, `${bearing.id}: the screws round it are all on one side, so they hold it one way only.`);
  const tensileN = plain.tensileN + (Math.min(...ways) || 0);
  return {
    ...plain, type: 'bolts', n: bolts.length, size, grade, bolts, tensileN,
    ...weakSides(plain.shearN, plain.weakestShear, tensileN, `the screws round ${bearing.id} bend open`),
  };
}

/** Bolts right through a shaft and what is round it, from whichever side is nearest to the outside. */
function crossBolts(b, shaft, home, seat, plain, fix) {
  if (!home.isPart) return `${home.id} is a bought part with no room for a hole through it.`;
  const { at, dir, width, d, share = 1 } = seat;
  let size = sizeOf(b, fix, shaft);
  const fits = Object.keys(BOLTS).filter((k) => BOLTS[k].d <= 0.36 * d && BOLTS[k].d <= width / 1.6);
  if (!fits.length) return `${home.id} is only ${tidyMm(width)} mm wide there, too little for a hole across.`;
  const asked = size;
  if (!fits.includes(size)) size = fits.at(-1);
  const grade = gradeOf(b, fix, shaft);
  const spec = BOLTS[size];
  const [e1, e2] = [unit(anyPerpendicular(dir)), cross(dir, unit(anyPerpendicular(dir)))];
  const deep = (w) => outwards(home, add(at, mul(w, d / 2)), w);
  const ways = Array.from({ length: 16 }, (_, k) => drawn(e1, e2, (k * Math.PI) / 8)).map((w) => ({ w, near: deep(w), far: deep(mul(w, -1)) }))
    .filter((o) => o.near >= 1.5 && o.far >= 0.8 * spec.d && o.near <= 90).sort((p, q) => p.near - q.near);
  if (!ways.length) return `no bolt gets from outside through ${home.id} to it.`;
  if (size !== asked) {
    b.report.note(shaft.id, `${shaft.id}: an ${asked} hole would leave too little of ${BOLTS[asked].d > 0.36 * d ? `a ${tidyMm(d)} mm shaft` : `the ${tidyMm(width)} mm of ${home.id}`}, so the cross bolt is ${size}.`);
  }
  const [{ w, near, far }] = ways;
  const n = Math.max(1, Math.min(Math.round((fix.n ?? 1) * share), Math.floor(width / (2.2 * spec.d)) || 1));
  const engaged = Math.min(far, 1.5 * spec.d);
  const bolts = Array.from({ length: n }, (_, k) => {
    const on = add(at, mul(dir, ((k + 0.5) / n - 0.5) * width));
    const length = near + d + engaged;
    const bolt = { at: add(on, mul(w, d / 2 + near)), dir: mul(w, -1), length, d: spec.d, head: home.index, thread: home.index, grip: near + d, engaged, nut: false, edgeHead: Infinity, edgeThread: Infinity };
    drill(b, home, bolt, spec.d, bolt.at, length);
    return bolt;
  });
  // Cut through on both sides of the shaft, or the hole tears out towards the face of the part.
  const { uts } = plate(home, b);
  const edge = width / (2 * n);
  const cut = 2 * SHEAR * GRADES[grade].uts * spec.area;
  const tears = [near, far].reduce((s, t) => s + bearing(uts, spec.d, Math.min(t, 1.5 * spec.d), edge), 0);
  const tensileN = Math.max(plain.tensileN, n * Math.min(cut, tears));
  return {
    ...plain, type: 'bolts', n, size, grade, bolts, tensileN,
    ...weakSides(plain.shearN, plain.weakestShear, tensileN, cut < tears ? 'the cross bolt is cut through' : `${home.id} tears at the cross bolt`),
  };
}

const tidyMm = (x) => Math.round(x * 10) / 10;

// How far it is from the edge of a bore to the outside of the part, whether the bore is there already or still to be cut.
function outwards(item, p, dir) {
  const inside = add(p, mul(dir, 0.4));
  if (!(item.solid0.windingNumber([inside])[0] > 0)) return thickness(item, p, dir).through;
  const hits = item.solid0.rayCast(inside, add(inside, mul(dir, 400))).filter((hit) => hit.crossing < 0);
  return hits.length ? 0.4 + 400 * Math.min(...hits.map((hit) => hit.distance)) : 0;
}

/** Both directions in words, and first the one that gives sooner. */
const weakSides = (shearN, weakestShear, tensileN, weakestTension) => ({ weakestShear, weakestTension, weakest: tensileN < shearN ? weakestTension : weakestShear });

// Held by friction: a press fit, or set screws and a clamp.
function slides(b, a, c, { type, at, d, width, dir }) {
  const [ma, mc] = [b.materials[a.material] ?? {}, b.materials[c.material] ?? {}];
  const soft = Math.min(ma.yield ?? 200, mc.yield ?? 200);
  const area = Math.PI * d * width;
  let shearN;
  let tensileN;
  let weakest;
  if (type === 'press') {
    // Sideways the seat has to crush, along the shaft only friction holds it: 0.15 × a pressure of 5% of yield.
    shearN = Math.min(soft * d * width, 4e5);
    tensileN = 0.15 * Math.min(0.05 * soft, 20) * area;
    weakest = 'the press fit slides out';
  } else {
    const hold = a.spec?.holdNm ?? c.spec?.holdNm ?? defaultHold(d);
    shearN = Math.min(soft * d * width, 4e5);
    tensileN = Math.min((2000 * hold) / d, 0.2 * soft * area);
    const holder = [a, c].find((i) => i.spec?.holdNm || i.spec?.groove);
    weakest = holder?.spec.groove ? 'the circlip jumps out of its groove' : holder?.spec.slips ? 'the clutch slides along the shaft' : 'the set screws slip';
  }
  const crushes = `${(ma.yield ?? 200) < (mc.yield ?? 200) ? a.id : c.id} crushes at the bore`;
  return {
    a: a.index, b: c.index, type, n: 1, size: null, grade: null, at, bolts: [], soft: 0, area, normal: dir,
    seat: width, across: d, shearN, tensileN, ...weakSides(shearN, crushes, tensileN, weakest),
  };
}

// A rod glued into its hole. Along the rod the glue is sheared, sideways the hole has to crush.
function glueRound(b, a, c, { at, d, width, dir }) {
  const area = Math.PI * d * width;
  const { grip, name } = stickiness(b, a, c);
  const soft = Math.min(b.materials[a.material]?.yield ?? 200, b.materials[c.material]?.yield ?? 200);
  return {
    a: a.index, b: c.index, type: 'glue', n: 1, size: null, grade: null, at, bolts: [], soft: 0, area, normal: dir,
    seat: width, across: d, shearN: Math.min(soft * d * width, 4e5), tensileN: 0.6 * grip * area, weakest: name,
  };
}

// A shaft welded into its hole: a bead round it on both faces, instead of set screws.
function weldRound(a, c, ma, mc, { at, d, width, dir }) {
  const welds = [[a, c], [c, a]].flatMap(([x, y]) => fixesOf(x).filter((f) => f?.type === 'weld').map((f) => ({ length: f.length, named: !!f.to?.includes(y.id), any: !f.to })));
  const asked = (welds.find((w) => w.named) ?? welds.find((w) => w.any))?.length ?? Infinity;
  const length = Math.min(asked, 2 * Math.PI * d);
  const throat = 0.7 * Math.min(8, Math.max(1.5, width / 2));
  const holds = SHEAR * Math.min(ma.uts ?? 50, mc.uts ?? 50) * (WELDS[ma.family] ?? 0.5) * throat * length;
  const e1 = unit(anyPerpendicular(dir));
  const e2 = cross(dir, e1);
  const path = Array.from({ length: 24 }, (_, k) => {
    const q = (k / 24) * 2 * Math.PI;
    return add(add(at, mul(dir, width / 2)), add(mul(e1, (Math.cos(q) * d) / 2), mul(e2, (Math.sin(q) * d) / 2)));
  });
  return {
    a: a.index, b: c.index, type: 'weld', n: 1, size: null, grade: null, at, bolts: [], soft: 0, area: Math.PI * d * width, normal: dir,
    length, throat, path, shearN: holds, tensileN: holds * 1.2, weakest: `the weld tears (${Math.round(length)} mm long, ${throat.toFixed(1)} mm throat)`,
  };
}

// Two set screws on a flat: about 3 N·m on 8 mm, 11 on 15 mm.
export const defaultHold = (d) => 0.05 * d * d;

export function fastenerMass(joints) {
  let mass = 0;
  let price = 0;
  for (const joint of joints) {
    if (joint.type === 'bolts') {
      const spec = BOLTS[joint.size];
      const density = GRADES[joint.grade].density ?? 7.85;
      const dear = joint.grade === 'ti' ? 9 : joint.grade === '12.9' ? 1.5 : 1;
      for (const bolt of joint.bolts) {
        const head = (Math.PI / 4) * (spec.head ?? 1.6 * spec.d) ** 2 * spec.d * 0.8;
        const nut = bolt.nut ? 1.9 * spec.d ** 3 : 0;
        const kg = ((spec.kgPerM * bolt.length) / 1000) * (density / 7.85) + (head + nut) * density * 1e-6;
        bolt.mass = kg;
        mass += kg;
        price += (0.08 + 0.02 * spec.d) * dear;
      }
    } else if (joint.type === 'weld') {
      mass += joint.throat ** 2 * joint.length * 7e-6;
      price += 0.08 * joint.length;
    } else if (joint.type === 'rubber') {
      mass += 0.008 * joint.n;
      price += 1.5 * joint.n;
    } else if (joint.type === 'strap') {
      mass += 0.004 * joint.n;
      price += 0.6 * joint.n;
    } else if (joint.type === 'glue') {
      mass += joint.area * 0.2 * 1.2e-6;
      price += 0.5 + joint.area * 1e-4;
    }
  }
  return { mass, price };
}
