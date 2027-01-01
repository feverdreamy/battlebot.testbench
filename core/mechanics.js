// What turns on what, and what makes it turn. Everything here is read from where the parts really are: shafts that
// run through bearings, pulleys that line up, gears that mesh, rams between their pins.
//
// Lengths in mm in the robot frame, forces in N, torque in N·m unless a name says otherwise.

import { seatJoint, defaultHold } from './fastening.js';
import { rotation } from './geometry.js';
import { noRings, pumpLink, solveBrake, solveClutch, solveGearbox, solvePump } from './drives/gearbox.js';
import { solveTrack } from './drives/track.js';
import { TOLERANCE } from './rules.js';

export { rotation };

// ---------------------------------------------------------------- vectors

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 1, 0];
};
export const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
export const RAD = Math.PI / 180;
export const tidy = (x, digits = 1) => Number(x.toFixed(digits)) + 0;
export const spot = (p, digits = 1) => `[${p.map((x) => tidy(x, digits)).join(', ')}]`;

export function anyPerpendicular(n) {
  const k = [0, 1, 2].reduce((best, i) => (Math.abs(n[i]) < Math.abs(n[best]) ? i : best), 0);
  const e = [0, 0, 0];
  e[k] = 1;
  return unit(cross(e, n));
}

// Matrices are rows of rows.
export const apply = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const times = (a, b) => a.map((row) => [0, 1, 2].map((k) => row[0] * b[0][k] + row[1] * b[1][k] + row[2] * b[2][k]));
export const flip = (m) => [0, 1, 2].map((i) => [m[0][i], m[1][i], m[2][i]]);
export const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export function aboutAxis(u, angle) {
  const [x, y, z] = u;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}

// ---------------------------------------------------------------- shafts and what sits on them

const COAXIAL = 0.6;            // mm off centre that a builder takes out with a file and a grunt
const PARALLEL = 0.9996;        // about 1.6 degrees
const MOTORS = new Set(['motor', 'gearmotor', 'servo']);
export const isMotor = (item) => MOTORS.has(item.kind);
// Engines and pumps have a shaft like a motor: pulleys and gears sit on it, and it may go through a wall
const TURNERS = new Set(['engine', 'oilmotor', 'pump']);
const hasShaft = (item) => isMotor(item) || TURNERS.has(item.spec?.group);
export const isShaft = (item) => item.kind === 'shaft' || item.spec.type === 'rod';
const isSlipRing = (item) => item.spec.type === 'slip ring';
const WHEELS_WITH_TEETH = new Set(['pulley', 'sprocket', 'gear']);
const ON_SHAFTS = new Set(['hub', 'collar', 'pulley', 'sprocket', 'gear', 'wheel', 'bearing']);

// Output shaft or bore of a component as a line in the robot frame.
export function lineOf(item) {
  const { axis } = item;
  if (!axis) return null;
  const dir = unit(item.dirWorld([0, 1, 0]));
  const length = item.length ?? axis.length ?? 10;
  return { p: item.toWorld(axis.at), dir, d: axis.d, from: -length / 2, to: length / 2, length };
}

export const offAxis = (p, line) => {
  const q = sub(p, line.p);
  return sub(q, mul(line.dir, dot(q, line.dir)));
};
export const alongLine = (p, line) => dot(sub(p, line.p), line.dir);

function coaxial(a, b) {
  return Math.abs(dot(a.dir, b.dir)) > PARALLEL && len(offAxis(a.p, b)) < COAXIAL;
}

// The stretch of line `a` that line `b` covers, along b's own direction.
function shared(a, b) {
  const at = alongLine(a.p, b);
  const from = Math.max(at + a.from, b.from);
  const to = Math.min(at + a.to, b.to);
  return { from, to, length: to - from };
}

export function findShafts(b) {
  for (const item of b.items) item.line = lineOf(item);
  b.shafts = b.items
    .filter((item) => item.line && (isShaft(item) || hasShaft(item)))
    .map((item) => ({ item, link: item.link, kind: isShaft(item) ? 'shaft' : 'motor', line: item.line }));
}

/** A slewing ring or crossed roller bearing is screwed on with its faces: it needs neither a shaft nor a seat. */
const screwedOn = (item) => item.spec?.tiltNm > 0;

/**
 * Which pulley, hub, wheel or bearing sits on which shaft, and which fabricated parts a shaft or bearing goes
 * through. Bores those parts, and makes the joints that go with it.
 */
export function mateHardware(b) {
  b.mates = [];
  b.bores = [];
  const riders = b.items.filter((item) => (ON_SHAFTS.has(item.kind) || isSlipRing(item)) && item.line && !screwedOn(item));
  for (const rider of riders) {
    for (const shaft of b.shafts) mate(b, rider, shaft);
  }
  for (const rider of riders) checkSeat(b, rider);
  for (const bearing of b.items.filter((i) => i.kind === 'bearing' && i.line && !screwedOn(i))) boreForBearing(b, bearing);
  for (const shaft of b.shafts) boreForShaft(b, shaft);
  for (const clamp of b.items.filter((i) => i.spec.holds && i.line)) clampRound(b, clamp);
  faceToFace(b);
}

const LOOSE_FACES = new Set(['plate', 'cut-end']);
const FACE_GAP = { flange: 4, shaft: 28, bore: 28 };          // mm: a splined shaft may stand some way in or out

/**
 * Faces that are made for each other: bell on bell, a crankshaft in a clutch, splines in a hub, studs through a wheel. What has
 * such faces reaches into the other there, which is no clash, and is bolted together all the same. A wheel on the face of a hub
 * with a bearing turns on that hub: b.hubs, link number → { hub, face }.
 */
function faceToFace(b) {
  b.hubs = new Map();
  const faces = b.items.filter((i) => !i.sticker).flatMap((item) => (item.component?.mounts ?? []).filter((m) => m.key && !LOOSE_FACES.has(m.key))
    .map((m) => ({ item, m, p: item.toWorld(m.at), n: item.dirWorld(m.dir) })));
  if (faces.length < 2) return;
  const bolted = new Set();
  const pair = (x, y) => (x.index < y.index ? `${x.index}|${y.index}` : `${y.index}|${x.index}`);
  for (const f of faces) for (const g of faces) {
    if (f.item.index >= g.item.index || f.m.key !== g.m.key || dot(f.n, g.n) > -0.97) continue;
    const off = sub(g.p, f.p);
    const along = dot(off, f.n);
    if (Math.abs(along) > (FACE_GAP[f.m.type] ?? 4) || len(sub(off, mul(f.n, along))) > 3) continue;
    b.exempt(f.item, g.item);
    if (f.item.link === g.item.link) {
      bolted.add(pair(f.item, g.item));
      (f.item.seatedOn ??= []).push(g.item);                                  // for the bolts: these two first of all
      (g.item.seatedOn ??= []).push(f.item);
    }
    for (const [hub, wheel] of [[f, g], [g, f]]) {
      if (hub.item.kind === 'wheelhub' && wheel.item.kind === 'wheel' && wheel.item.link !== hub.item.link) b.hubs.set(wheel.item.link, { hub: hub.item, face: hub.p });
    }
  }
  if (!bolted.size) return;
  const { mated } = b;
  b.mated = (x, y) => mated(x, y) && !bolted.has(pair(x, y));
}

// A motor clamp round a motor, a tank or a tube of the size it is made for.
function clampRound(b, clamp) {
  const { holds, holdN } = clamp.spec;
  for (const item of b.near(clamp)) {
    if (item.isPart || item.link !== clamp.link || !isRoundThing(item, holds)) continue;
    const middle = item.toWorld(mul(add(item.raw.box.min, item.raw.box.max), 0.5));
    const axis = { p: item.line?.p ?? middle, dir: unit(item.dirWorld([0, 1, 0])) };
    if (Math.abs(dot(axis.dir, clamp.line.dir)) < PARALLEL || len(offAxis(axis.p, clamp.line)) > 1.2) continue;
    b.exempt(clamp, item);
    b.addJoint({
      a: item.index, b: clamp.index, type: 'clamp', n: 1, size: null, grade: null, at: clamp.line.p, bolts: [], soft: 0,
      area: Math.PI * holds * clamp.line.length, normal: clamp.line.dir, shearN: holdN ?? 2500, tensileN: 0.4 * (holdN ?? 2500),
      seat: clamp.line.length,
      weakest: `${item.id} slips in ${clamp.id}`,
    });
  }
}

const isRoundThing = (item, d) => {
  const body = item.component?.shape?.d ?? Math.min(item.size[0], item.size[2]);
  return Math.abs(body - d) < 1.6;
};

function mate(b, rider, shaft) {
  const { item } = shaft;
  if (item === rider || !coaxial(rider.line, shaft.line)) return;
  const on = shared(rider.line, shaft.line);
  if (on.length < 0.5) return;
  const fit = rider.line.d - shaft.line.d;
  const found = { rider, shaft, on, fit, at: add(shaft.line.p, mul(shaft.line.dir, (on.from + on.to) / 2)) };
  b.mates.push(found);
  b.exempt(rider, item);
  const together = rider.kind !== 'bearing' && turnsWith(b, rider, shaft);
  found.together = together;
  if (together && (rider.link === item.link || shaft.kind === 'motor')) {
    rider.onMotor = shaft.kind === 'motor' ? item.index : null;
    rider.seated = true;
    if (rider.link === item.link) {
      b.addJoint(seatJoint(b, rider, item, {
        type: 'clamp', at: found.at, d: shaft.line.d, width: on.length, dir: shaft.line.dir,
      }));
    }
  }
}

// A rider turns with the shaft when they share a link, when it says it sits on that motor, or when it belongs to a
// link this motor turns directly. Otherwise the shaft just runs through its bore.
function turnsWith(b, rider, shaft) {
  if (shaft.kind === 'motor') {
    return rider.link === shaft.item.link || rider.design.on === shaft.item.id || directlyDriven(b, rider.link, shaft.item);
  }
  return rider.link === shaft.item.link;
}

function directlyDriven(b, link, motor) {
  return b.driveList.some((d) => d.toLink === link && ['direct', 'servo'].includes(d.type) && d.design.from === motor.id);
}

const boreName = { pulley: 'pulley', sprocket: 'sprocket', gear: 'gear', hub: 'hub', collar: 'collar', wheel: 'wheel', bearing: 'bearing' };

function checkSeat(b, rider) {
  const mine = b.mates.filter((m) => m.rider === rider);
  for (const m of mine) {
    const d = tidy(m.shaft.line.d, 1);
    const bore = tidy(rider.line.d, 1);
    if (!m.together && rider.kind !== 'bearing') continue;
    if (rider.spec.bores?.some((x) => Math.abs(x - m.shaft.line.d) < 0.3)) continue;      // a coupling with a bore for each side
    if (m.fit < -0.15) {
      if (rider.kind !== 'bearing' && m.shaft.line.d < 0.62 * outerOf(rider)) {
        b.report.note(rider.id, `${rider.id}: bored out from ${bore} to ${d} mm to go on ${m.shaft.item.id}.`);
        continue;
      }
      b.report.stop(rider.id, `${rider.id}: its bore is ${bore} mm and ${m.shaft.item.id} is ${d} mm thick, so it does not go on.${replacement(b, rider, m.shaft.line.d)}`, { rank: 32 });
    } else if (m.fit > 0.4) {
      const level = rider.kind === 'bearing' ? 'warn' : 'note';
      m.loose = m.fit > 1.2 && rider.kind === 'bearing';
      if (m.loose && b.near(rider).some((i) => !isShaft(i) && !isMotor(i) && i.kind !== 'bearing' && !i.sticker && !i.spec.seat && related(b, i.link, rider.link) && boreShare(b, rider, i) >= 0.12)) continue;
      const fix = rider.kind === 'bearing'
        ? ` It rattles about and carries nothing.${replacement(b, rider, m.shaft.line.d)}`
        : ' A sleeve takes up the difference.';
      b.report[level](rider.id, `${rider.id}: its bore is ${bore} mm and ${m.shaft.item.id} is only ${d} mm thick.${fix}`, { rank: 45 });
    }
  }
  if (mine.length) return;
  nearMiss(b, rider);
}

const outerOf = (rider) => rider.spec?.pd ?? rider.spec?.od ?? rider.size?.[0] ?? 30;

function replacement(b, rider, d) {
  const others = Object.values(b.catalogue)
    .filter((c) => c.kind === rider.kind && c.axis && Math.abs(c.axis.d - d) < 0.1)
    .filter((c) => !rider.spec?.pitch || (c.spec.pitch === rider.spec.pitch && c.spec.teeth === rider.spec.teeth));
  others.sort((p, q) => Math.abs(p.mass - rider.mass) - Math.abs(q.mass - rider.mass));
  return others.length ? ` ${others.slice(0, 3).map((c) => c.id).join(' or ')} fits.` : '';
}

// A pulley or bearing that nearly sits on a shaft: say where the shaft runs.
function nearMiss(b, rider) {
  const wanted = rider.design.on && b.shafts.find((s) => s.item.id === rider.design.on);
  if (rider.design.on && !wanted) {
    b.report.stop(rider.id, `${rider.id}: it should sit on "${rider.design.on}", which is not a motor or shaft on this robot.`, { rank: 33 });
    return;
  }
  const near = b.shafts
    .filter((s) => wanted ? s === wanted : Math.abs(dot(s.line.dir, rider.line.dir)) > 0.98)
    .map((s) => ({ s, off: len(offAxis(rider.line.p, s.line)), at: alongLine(rider.line.p, s.line) }))
    .filter(({ s, off, at }) => wanted || (off < (s.line.d + rider.line.d) / 2 + 2 && at > s.line.from - 12 && at < s.line.to + 12))
    .sort((p, q) => p.off - q.off)[0];
  if (!near) return;
  const { s, off, at } = near;
  const half = rider.line.length / 2;
  const slot = Math.max(s.line.from + half, Math.min(s.line.to - half, at));
  const good = add(s.line.p, mul(s.line.dir, s.line.to - s.line.from > 2 * half ? slot : (s.line.from + s.line.to) / 2));
  const move = sub(good, rider.line.p);
  const newAt = add(rider.design.at ?? [0, 0, 0], move);
  const tilted = Math.abs(dot(s.line.dir, rider.line.dir)) <= PARALLEL;
  const what = tilted
    ? `is not parallel to ${s.item.id}`
    : off >= COAXIAL ? `is ${tidy(off)} mm off the centre line of ${s.item.id}` : `sits beyond the end of ${s.item.id}`;
  b.exempt(rider, s.item);
  b.report.stop(rider.id, `${rider.id}: ${what}. ${describeLine(s)} Put ${rider.id} at ${spot(newAt)}.`, { rank: 33 });
}

export function describeLine(shaft) {
  const { line } = shaft;
  const a = add(line.p, mul(line.dir, line.from));
  const z = add(line.p, mul(line.dir, line.to));
  const what = shaft.kind === 'motor' ? `The shaft of ${shaft.item.id}` : shaft.item.id;
  return `${what} runs from ${spot(a)} to ${spot(z)}.`;
}

// ---------------------------------------------------------------- bores in fabricated parts

const related = (b, x, y) => x === y || b.links[x]?.parent === y || b.links[y]?.parent === x || b.pinned(x, y);

/** Where a fabricated part has material round a line, as stretches along the line. */
function walls(b, part, line, d, from, to) {
  const key = `${part.placedKey}~${spot(line.p, 2)}${spot(line.dir, 4)}${d.toFixed(2)},${from.toFixed(1)},${to.toFixed(1)}`;
  return b.cached('walls', key, () => {
    const r = d / 2 + 1;
    const probe = cylinderAt(b.wasm, line, 2 * r, from, to);
    const both = part.solid0.intersect(probe);
    const pieces = both.isEmpty() ? [] : both.decompose();
    const found = [];
    for (const piece of pieces) {
      const volume = piece.volume();
      const { v } = meshOf(piece);
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < v.length; k += 3) {
        const at = alongLine([v[k], v[k + 1], v[k + 2]], line);
        if (at < lo) lo = at;
        if (at > hi) hi = at;
      }
      const ring = Math.PI * (r * r - (d / 2) ** 2) * (hi - lo);
      if (hi - lo > 0.6 && volume > 0.25 * ring) found.push({ from: lo, to: hi, solid: volume > 0.7 * Math.PI * r * r * (hi - lo) });
      piece.delete();
    }
    both.delete();
    probe.delete();
    return found.sort((p, q) => p.from - q.from);
  });
}

const meshOf = (solid) => {
  const m = solid.getMesh();
  if (m.numProp === 3) return { v: m.vertProperties, i: m.triVerts };
  const v = new Float32Array(m.numVert * 3);
  for (let k = 0; k < m.numVert; k++) for (let j = 0; j < 3; j++) v[3 * k + j] = m.vertProperties[k * m.numProp + j];
  return { v, i: m.triVerts };
};

export function cylinderAt(wasm, line, d, from, to, segments) {
  const upright = wasm.Manifold.cylinder(to - from, d / 2, d / 2, segments ?? Math.min(48, 16 + Math.round(d)));
  const turned = upright.transform(frameMatrix(line, from));
  upright.delete();
  return turned;
}

// Column-major 4x4 that takes local Z onto the line, with z = 0 at `from`.
export function frameMatrix(line, from = 0) {
  const z = line.dir;
  const x = anyPerpendicular(z);
  const y = cross(z, x);
  const o = add(line.p, mul(z, from));
  return [...x, 0, ...y, 0, ...z, 0, ...o, 1];
}

function boreForBearing(b, bearing) {
  const { line, spec } = bearing;
  const od = spec.od ?? line.d + 12;
  const half = (spec.w ?? line.length) / 2;
  bearing.homes = [];
  for (const house of b.near(bearing)) houseBearing(b, bearing, house, od);
  for (const part of b.near(bearing)) {
    if (!part.isPart || part.sticker || !related(b, part.link, bearing.link)) continue;
    const found = walls(b, part, line, od, -half, half);
    if (!found.length) continue;
    const width = found.reduce((s, w) => s + w.to - w.from, 0);
    b.exempt(part, bearing);
    b.cut(part, { at: line.p, dir: line.dir, length: 2 * half + 0.1, d: od, why: 'bearing' });
    note(b, part, bearing, od, 'press fit');
    bearing.homes.push({ part, width });
    if (part.link === bearing.link) {
      b.addJoint(seatJoint(b, bearing, part, { type: 'press', at: line.p, d: od, width, dir: line.dir }));
    }
  }
}

// Bought bearing blocks and flanges have the seat already.
function houseBearing(b, bearing, house, od) {
  if (!house.spec.seat || !house.line || !related(b, house.link, bearing.link) || !coaxial(house.line, bearing.line)) return;
  const on = shared(bearing.line, house.line);
  if (on.length < 1) return;
  b.exempt(house, bearing);
  if (Math.abs(house.spec.seat - od) > 0.2) {
    b.report.warn(bearing.id, `${bearing.id}: ${tidy(od)} mm across, and ${house.id} has a seat of ${tidy(house.spec.seat)} mm for a ${house.spec.bearing}.`, { rank: 45 });
    return;
  }
  bearing.homes.push({ part: house, width: on.length });
  if (house.link === bearing.link) {
    b.addJoint(seatJoint(b, bearing, house, { type: 'press', at: bearing.line.p, d: od, width: on.length, dir: bearing.line.dir }));
  }
}

function boreForShaft(b, shaft) {
  const { line, item } = shaft;
  shaft.walls = [];
  for (const part of b.near(item)) {
    if (!part.isPart || part.sticker || !related(b, part.link, item.link)) continue;
    const found = walls(b, part, line, line.d, line.from, line.to);
    if (!found.length) continue;
    const together = shaft.kind === 'motor' ? directlyDriven(b, part.link, item) : part.link === item.link;
    const clearance = together ? 0 : shaft.kind === 'motor' ? 2 : 0.4;
    for (const wall of found) {
      const seat = seatedBearing(b, part, line, wall);
      const middle = add(line.p, mul(line.dir, (wall.from + wall.to) / 2));
      if (!together) b.passing.add(b.pairKey(part, item));
      b.cut(part, {
        at: middle, dir: line.dir, length: wall.to - wall.from + 0.6, d: line.d + (seat ? 1 : clearance), why: 'shaft',
      });
      if (!seat) note(b, part, item, line.d + clearance, together ? 'tight' : 'clearance');
      shaft.walls.push({ part, from: wall.from, to: wall.to, together, bearing: seat });
      if (together && !seat) {
        b.addJoint(seatJoint(b, item, part, {
          type: 'clamp', at: middle, d: line.d, width: wall.to - wall.from, dir: line.dir, share: 1 / found.length,
        }));
      }
    }
  }
}

function seatedBearing(b, part, line, wall) {
  return b.items.find((i) => i.kind === 'bearing' && i.homes?.some((h) => h.part === part) && coaxial(i.line, line)
    && alongLine(i.line.p, line) > wall.from - i.line.length && alongLine(i.line.p, line) < wall.to + i.line.length) ?? null;
}

function note(b, part, hardware, d, fit) {
  const d1 = tidy(d, 1);
  if (b.bores.some((x) => x.part === part.id && x.for === hardware.id && x.d === d1)) return;
  b.bores.push({ part: part.id, for: hardware.id, d: d1, fit });
}

// ---------------------------------------------------------------- what each link turns on

const PLAIN = { type: 'plain', friction: 0.2 };
const BEARING_FRICTION = { ball: 0.0015, flange: 0.0015, needle: 0.003, bush: 0.1 };

export function findAxles(b) {
  for (const link of b.links) {
    link.axle = null;
    if (link.type !== 'spin' && link.type !== 'hinge') continue;
    if (!link.items.length) continue;
    link.axle = axleOf(b, link);
  }
}

function axleOf(b, link) {
  const line = { p: link.at, dir: link.axis, from: -2000, to: 2000, d: 1 };
  const direct = b.driveList.find((d) => d.toLink === link.index && ['direct', 'servo'].includes(d.type) && d.motor);
  const onAxis = b.shafts.filter((s) => s.kind === 'shaft' && coaxial(s.line, line)
    && (s.item.link === link.index || s.item.link === link.parent));
  const spindle = onAxis.length ? null : spindleOf(b, link, line);
  if (spindle) onAxis.push(spindle);
  const readings = onAxis.map((s) => readShaft(b, link, s, line)).sort((p, q) => q.supports.length - p.supports.length);
  const best = readings[0];
  if (best?.supports.length) return finishAxle(b, link, best);
  const ring = ringOf(b, link, line);
  if (ring) return ringAxle(b, link, ring, line);
  if (direct) return motorAxle(b, link, direct, line);
  const seat = b.hubs?.get(link.index);
  if (seat && len(offAxis(seat.face, line)) < 3) return hubAxle(b, link, seat, line);
  const hinge = b.items.find((i) => /hinge/.test(`${i.kind} ${i.use}`) && !i.isPart && len(offAxis(i.middle, line)) < 12
    && [link.index, link.parent].includes(i.link));
  if (hinge) return hingeAxle(b, link, hinge, line);
  const pinned = b.pinList.some((p) => p.a === link.index || p.b === link.index);
  if (pinned && link.type === 'spin' && !best) {
    // A crank or rocker may hang on its pins alone; the solver says whether it can move.
    return null;
  }
  nothingToTurnOn(b, link, best, line);
  return null;
}

// How much of the bore of a bearing an item fills: a turned hub or boss sits in it, with the thin shaft of the motor inside.
function boreShare(b, bearing, item) {
  const half = bearing.line.length / 2;
  const core = cylinderAt(b.wasm, bearing.line, bearing.line.d - 0.3, -half, half);
  const inside = item.solid0.intersect(core);
  const share = inside.volume() / core.volume();
  inside.delete();
  core.delete();
  return share;
}

// A fabricated round part that runs through a bearing is a shaft as well.
function spindleOf(b, link, line) {
  let spindle = null;
  for (const bearing of b.items) {
    if (bearing.kind !== 'bearing' || !bearing.line || !coaxial(bearing.line, line)) continue;
    if (bearing.link !== link.index && bearing.link !== link.parent) continue;
    const { d } = bearing.line;
    const half = bearing.line.length / 2;
    for (const item of b.near(bearing)) {
      if (spindle && spindle.item !== item) continue;                      // it goes on through every bearing on its line
      if (isShaft(item) || item.kind === 'bearing' || item.sticker || item.spec.seat || bearing.homes?.some((h) => h.part === item)) continue;
      if (item.link !== link.index && item.link !== link.parent) continue;
      const share = boreShare(b, bearing, item);
      if (share < 0.12) continue;
      b.exempt(item, bearing);
      if (spindle) break;
      const at = alongLine(bearing.line.p, line);
      const reach = [item.box.min, item.box.max].map((p) => alongLine(p, line)).sort((p, q) => p - q);
      spindle = {
        item, link: item.link, kind: 'spindle', walls: [], hollow: share < 0.8 ? share : null,
        line: { p: line.p, dir: line.dir, d, from: Math.min(reach[0], at - half), to: Math.max(reach[1], at + half) },
      };
      break;
    }
  }
  return spindle;
}

/** Works out how a link runs on one shaft: which end is still, what carries it and where. */
function readShaft(b, link, shaft, line) {
  const live = shaft.item.link === link.index;
  const moving = link.index;
  const still = link.parent;
  const supports = [];
  const holders = [];
  const wrong = [];
  const flat = [];
  for (const m of matesOf(b, shaft)) {
    const { rider } = m;
    // A thrust bearing carries nothing sideways, but it has to keep up all the same.
    if (rider.spec.thrust) flat.push({ item: rider.index, maxRpm: rider.spec.maxRpm });
    if (rider.kind !== 'bearing' || m.loose || rider.spec.thrust) continue;
    // The ring that is housed belongs to whatever part it is pressed into, or to its own link when it is bolted on.
    const home = rider.homes?.find((h) => h.part.link !== shaft.item.link)?.part.link
      ?? (rider.homes?.length ? rider.homes[0].part.link : rider.link);
    const at = alongLine(rider.line.p, line);
    if (home === shaft.item.link) wrong.push({ rider, at });
    else supports.push({ item: rider.index, at, C0: carries(b, rider, shaft), type: rider.spec.type ?? 'ball', maxRpm: rider.spec.maxRpm, width: rider.line.length });
  }
  for (const wall of shaft.walls ?? []) {
    const at = alongLine(add(shaft.line.p, mul(shaft.line.dir, (wall.from + wall.to) / 2)), line);
    if (wall.together) holders.push(at);
    else if (!wall.bearing && (wall.part.link === moving || wall.part.link === still)) {
      const soft = b.materials[wall.part.material]?.yield ?? 100;
      const width = wall.to - wall.from;
      // A long bore holds the shaft at both of its ends.
      const spots = width > 1.5 * shaft.line.d ? [at - 0.35 * width, at + 0.35 * width] : [at];
      for (const x of spots) {
        supports.push({
          item: wall.part.index, at: x, C0: (0.12 * soft * shaft.line.d * width) / spots.length, type: 'plain', maxRpm: 12000 / shaft.line.d, width: width / spots.length,
        });
      }
    }
  }
  // A bought part with a hole for a pin carries it like a plate of one's own: the boom of a digger, its stick, its bucket.
  for (const part of b.items) {
    if (part === shaft.item || part.link !== (live ? still : moving)) continue;
    for (const m of part.component?.mounts ?? []) {
      const d = Number(/^pin-(\d+)$/.exec(m.key ?? '')?.[1]);
      if (!d || Math.abs(d - shaft.line.d) > 0.6 || !coaxial({ p: part.toWorld(m.at), dir: part.dirWorld(m.dir) }, line)) continue;
      const ends = [part.box.min, part.box.max].map((p) => alongLine(p, line)).sort((p, q) => p - q), mid = alongLine(part.toWorld(m.at), line);
      const width = Math.max(d, 2 * Math.min(mid - ends[0], ends[1] - mid)), soft = b.materials[part.material]?.yield ?? 250;
      for (const x of [mid - 0.35 * width, mid + 0.35 * width]) supports.push({ item: part.index, at: x, C0: 0.06 * soft * d * width, type: 'plain', maxRpm: 12000 / d, width: width / 2 });
    }
  }
  if (supports.some((s) => s.type !== 'plain')) {
    // With proper bearings the clearance holes beside them carry nothing.
    for (let k = supports.length - 1; k >= 0; k--) if (supports[k].type === 'plain') supports.splice(k, 1);
  }
  // Only what is fixed to something else as well can hold a shaft: a collar on it just goes along when it bends.
  const me = shaft.item.index;
  const mine = b.joints.filter((j) => j.a === me || j.b === me);
  const anchored = (j) => {
    const other = j.a === me ? j.b : j.a;
    return b.joints.some((o) => o !== j && (o.a === other || o.b === other) && o.a !== me && o.b !== me);
  };
  const firm = mine.filter(anchored);
  for (const joint of firm.length ? firm : mine) {
    const at = alongLine(joint.at, line);
    if (!holders.some((h) => Math.abs(h - at) < 2)) holders.push(at);
  }
  return { shaft, live, supports: supports.sort((p, q) => p.at - q.at), holders: holders.sort((p, q) => p - q), wrong, flat };
}

// Needles run on the shaft itself, and plain steel is too soft for them.
function carries(b, bearing, shaft) {
  const C0 = bearing.spec.C0 ?? 1000;
  if (!bearing.spec.hardShaft || /hard/.test(shaft.item.use) || (b.materials[shaft.item.material]?.hrc ?? 0) > 48) return C0;
  b.report.warn(bearing.id, `${bearing.id}: needles run on the shaft itself and dig into ${shaft.item.id}, which is not hardened. It carries about a third of its rating. ${COMMON_HARD(b, shaft)}`, { rank: 64 });
  return 0.35 * C0;
}

const COMMON_HARD = (b, shaft) => {
  const name = `shaft-${tidy(shaft.line.d)}-hard`;
  return b.catalogue[name] ? `Use ${name}.` : 'Use a hardened shaft.';
};

function matesOf(b, shaft) {
  if (shaft.kind !== 'spindle') return b.mates.filter((m) => m.shaft === shaft);
  return b.items
    .filter((i) => i.kind === 'bearing' && i.line && coaxial(i.line, shaft.line))
    .filter((i) => alongLine(i.line.p, shaft.line) > shaft.line.from - 1 && alongLine(i.line.p, shaft.line) < shaft.line.to + 1)
    .map((rider) => ({ rider, shaft }));
}

function finishAxle(b, link, { shaft, live, supports, holders, flat }) {
  const m = b.materials[shaft.item.material] ?? { yield: 400, uts: 600 };
  const { d } = shaft.line;
  const load = link.comMm ? alongLine(link.comMm, { p: link.at, dir: link.axis }) : 0;
  const at = supports.map((s) => s.at);
  // A live axle is held by its bearings and loaded where the link's parts sit on it; a dead one the other way round.
  const rests = live ? at : holders.length ? holders : at;
  const loads = live ? (holders.length ? holders : [load]) : at;
  const bore = (shaft.item.spec.bore ?? 0) / d;
  const hollow = shaft.hollow ? 1 - (1 - shaft.hollow) ** 2 : 1 - bore ** 4;
  const beam = bend(rests, live ? loads : balance(loads, load), d, m);
  const lo = Math.min(...rests);
  const hi = Math.max(...rests);
  const between = rests.length > 1 && load > lo - 1 && load < hi + 1;
  const mu = supports.reduce((s, x) => s + (x.type === 'plain' ? PLAIN.friction : BEARING_FRICTION[x.type] ?? 0.002), 0) / supports.length;
  return {
    kind: live ? 'live' : 'dead',
    shaft: shaft.item.index,
    d,
    material: shaft.item.material,
    supports: supports.map((s) => ({ ...s, at: s.at / 1000 })),
    thrust: flat,
    overhang: between ? 0 : Math.min(...rests.map((r) => Math.abs(r - load))) / 1000,
    span: (Math.max(...at) - Math.min(...at)) / 1000,
    bendN: beam.bendN * hollow,
    bendNm: beam.bendNm * hollow,
    shearN: beam.shearN * hollow,
    frictionNm: mu * link.mass * 9.81 * (d / 2000) + 2e-6 * d * d * supports.filter((s) => s.type === 'ball').length,
    single: supports.length < 2 && supports[0].width < 1.2 * d,
  };
}

// The load shared over two places so that it acts at the link's centre of mass.
function balance(places, load) {
  if (places.length < 2) return places;
  const lo = places[0];
  const hi = places[places.length - 1];
  const share = Math.max(0, Math.min(1, (load - lo) / (hi - lo || 1)));
  return [{ x: lo, w: 1 - share }, { x: hi, w: share }];
}

// Side load at the middle of the link that bends the shaft for good, and that cuts it through.
export function bend(rests, places, d, m) {
  const loads = places.map((p) => (typeof p === 'number' ? { x: p, w: 1 / places.length } : p));
  const lo = Math.min(...rests);
  const hi = Math.max(...rests);
  let most = 0;
  let planes = 2;
  if (hi - lo > 1) {
    const right = loads.reduce((s, l) => s + (l.w * (l.x - lo)) / (hi - lo), 0);
    const forces = [...loads.map((l) => ({ x: l.x, f: l.w })), { x: lo, f: -(1 - right) }, { x: hi, f: -right }];
    forces.sort((p, q) => p.x - q.x);
    for (const { x } of forces) {
      const moment = forces.filter((f) => f.x < x).reduce((s, f) => s + f.f * (x - f.x), 0);
      most = Math.max(most, Math.abs(moment));
    }
    if (loads.some((l) => l.x < lo - 1 || l.x > hi + 1)) planes = 1;
  } else {
    most = loads.reduce((s, l) => s + l.w * Math.abs(l.x - lo), 0);
    planes = 1;
  }
  const arm = Math.max(most, d / 6, 1.5);
  // 1.3: a round bar yields at its skin first and carries 1.7 times that when it gives all through. What bends it
  // so that it stays bent lies between.
  const moment = (1.3 * m.yield * Math.PI * d ** 3) / 32;              // N mm
  return {
    bendNm: moment / 1000,
    bendN: moment / arm,
    shearN: 0.6 * m.uts * (Math.PI / 4) * d * d * planes,
  };
}

function motorAxle(b, link, drive, line) {
  const head = drive.design.use ? itemNamed(b, drive.design.use) : null;
  const motor = head?.kind === 'gearhead' && head.line ? head : drive.motor;
  const { d } = motor.line;
  const load = link.comMm ? alongLine(link.comMm, line) : 0;
  const face = alongLine(add(motor.line.p, mul(motor.line.dir, motor.line.from)), line);
  const out = Math.abs(load - face);
  const steel = { yield: 700, uts: 950 };
  const beam = bend([face], [load], d, steel);
  // A flange is no rod of steel: the bearing under it gives long before. At some four times what it is made for it stays out of line.
  const { tiltNm } = motor.spec;
  if (tiltNm > 0) Object.assign(beam, { bendNm: 4 * tiltNm, bendN: (4000 * tiltNm) / Math.max(out, d / 2) });
  return {
    kind: 'motor', shaft: motor.index, d, material: motor.material,
    // Small motors run on bearings about as big as their shaft: 688 on 8 mm holds some 800 N at rest.
    supports: [{ item: motor.index, at: face / 1000, C0: motor.spec.sideN ?? (tiltNm > 0 ? 5 : 14) * d * d, type: 'ball', maxRpm: motor.spec.maxRpm ?? 60000 }],
    overhang: out / 1000, span: Math.max(0.6 * (motor.size?.[1] ?? 40), 10) / 1000,
    bendN: beam.bendN, bendNm: beam.bendNm, shearN: beam.shearN, frictionNm: 1e-4 * d, single: false,
  };
}

/** A wheel on the four studs of a hub: the hub has a double ball bearing in it, some 45 mm behind the face, on a stub of its own size. */
function hubAxle(b, link, { hub, face }, line) {
  const d = hub.spec.d ?? 30;
  const out = Math.sign(dot(sub(face, hub.middle), line.dir)) || 1;
  const at = alongLine(face, line) - 45 * out;
  const load = link.comMm ? alongLine(link.comMm, line) : at;
  const steel = b.materials[hub.material] ?? { yield: 435, uts: 670 };
  const beam = bend([at], [load], d, steel);
  // What it is said to carry is what it carries for years. Standing still a ball bearing takes four times that before it gets dents.
  const C0 = 4 * (hub.spec.carryN ?? 6000);
  return {
    kind: 'dead', shaft: hub.index, d, material: hub.material,
    supports: [at - 12, at + 12].map((x) => ({ item: hub.index, at: x / 1000, C0: C0 / 2, type: 'ball', maxRpm: 4000 })),
    overhang: Math.abs(load - at) / 1000, span: 0.024, bendN: beam.bendN, bendNm: beam.bendNm, shearN: beam.shearN, frictionNm: 0.8, single: false,
  };
}

/** A slewing ring or a crossed roller bearing on the axis: one half screwed to this link, the other to what carries it. */
function ringOf(b, link, line) {
  const rings = b.items.filter((i) => i.kind === 'bearing' && i.spec?.tiltNm > 0 && !i.isPart && i.line && [link.index, link.parent].includes(i.link)
    && len(offAxis(i.line.p, line)) < COAXIAL && Math.abs(dot(i.line.dir, line.dir)) > 0.999);
  return rings.find((ring) => {
    const other = ring.link === link.index ? link.parent : link.index;
    return b.items.some((i) => i.link === other && i !== ring && b.contact(i, ring).length);
  }) ?? null;
}

function ringAxle(b, link, ring, line) {
  const { spec } = ring;
  const at = alongLine(ring.line.p, line);
  const load = link.comMm ? alongLine(link.comMm, line) : at;
  const steel = b.materials[ring.material] ?? { yield: 1120, uts: 1250 };
  const d = spec.d ?? 40;
  const beam = bend([at], [load], d, steel);
  // Two rows of balls as far apart as the ring holds against tilting: C0 / 2 on that arm is the moment in its table.
  const apart = Math.max(4, Math.min(2000 * spec.tiltNm / spec.C0, 0.9 * (spec.od ?? 2 * d)));
  return {
    kind: 'dead', shaft: ring.index, d, material: ring.material,
    supports: [at - apart / 2, at + apart / 2].map((x) => ({ item: ring.index, at: x / 1000, C0: spec.C0 / 2, type: 'ball', maxRpm: spec.maxRpm ?? 200 })),
    overhang: Math.abs(load - at) / 1000, span: apart / 1000, bendN: beam.bendN, bendNm: beam.bendNm, shearN: beam.shearN,
    frictionNm: spec.type === 'slew' ? 60 : 2e-4 * d * d / 10, single: false,           // seals and grease of a large ring: 60 N m (mech-large)
  };
}

function hingeAxle(b, link, item, line) {
  const d = item.spec?.d ?? item.spec?.pinD ?? 5;
  const half = (item.spec?.w ?? item.size?.[1] ?? 40) / 2;
  const at = alongLine(item.middle, line);
  const steel = b.materials[item.material] ?? { yield: 300, uts: 450 };
  const beam = bend([at - half, at + half], [at], d, steel);
  return {
    kind: 'dead', shaft: item.index, d, material: item.material,
    supports: [at - half, at + half].map((x) => ({ item: item.index, at: x / 1000, C0: 30 * d * d, type: 'plain', maxRpm: 300 })),
    overhang: 0, span: (2 * half) / 1000, bendN: beam.bendN, bendNm: beam.bendNm, shearN: beam.shearN, frictionNm: 0.02, single: false,
  };
}

function nothingToTurnOn(b, link, best, line) {
  if (b.missing.size) return;                       // the axle may be in the part that did not come out
  const where = link.id;
  const parent = b.links[link.parent].id;
  const wheel = link.short;
  const say = (text) => b.report.stop(where, text, { rank: 30, cause: `axle-${link.id}` });
  if (best) {
    const { shaft, live, wrong } = best;
    const id = shaft.item.id;
    if (wrong.length) {
      const names = wrong.map((w) => w.rider.id).join(' and ');
      say(live
        ? `${where}: ${id} turns with ${where}, but its bearing${wrong.length > 1 ? 's' : ''} ${names} sit in ${where} as well, so nothing lets it turn. Put ${names} in a part of ${parent}.`
        : `${where}: ${id} is fixed to ${parent} and so ${wrong.length > 1 ? 'are its bearings' : 'is its bearing'} ${names}, so nothing lets ${where} turn. Put the bearing in a part of ${where} (link: '${where}'), or put ${id} on ${where} so that it turns in them.`);
    } else {
      say(live
        ? `${where}: ${id} is on its axis but goes through no bearing or plate of ${parent}. Add bearings with a ${tidy(shaft.line.d)} mm bore on its axis, set in parts of ${parent}.`
        : `${where}: ${id} is on its axis but nothing of ${where} runs on it. Add bearings with a ${tidy(shaft.line.d)} mm bore (link: '${where}') where ${id} goes through ${where}.`);
    }
    return;
  }
  const near = b.shafts
    .filter((s) => Math.abs(dot(s.line.dir, link.axis)) > 0.97 && len(offAxis(s.line.p, line)) < 25 && s.kind === 'shaft')
    .sort((p, q) => len(offAxis(p.line.p, line)) - len(offAxis(q.line.p, line)))[0];
  if (near) {
    const off = tidy(len(offAxis(near.line.p, line)));
    const good = sub(near.line.p, offAxis(near.line.p, line));
    say(`${where}: ${near.item.id} is ${off} mm away from its axis, which runs through ${spot(link.at)} along ${spot(link.axis, 2)}. Move ${near.item.id} so that its middle is at ${spot(good)}, or move the axis.`);
    return;
  }
  const hint = wheel
    ? `Give it a drive such as drive: {type: 'direct', from: '<motor>', hub: 'hub-8'} with the motor's shaft on its axis, or a shaft through ${spot(link.at)} with bearings.`
    : `It needs a shaft along ${spot(link.axis, 2)} through ${spot(link.at)}: either on ${parent} with bearings on ${where}, or on ${where} with bearings in ${parent}. Or the shaft of a motor (drive type direct).`;
  say(`${where}: nothing for it to turn on. ${hint}`);
}

// ---------------------------------------------------------------- drives

const SOURCES = new Set(['motor', 'gearmotor', 'servo', 'ram', 'spring', 'latch', 'extra', 'engine', 'oilmotor']);

export function listDrives(b) {
  const list = [];
  const linkIndex = (id) => b.links.findIndex((l) => l.id === id);
  const push = (id, design, toLink, more = {}) => {
    // An axle and the link it turns with may share a name. Only what can drive counts as a motor.
    const fromLink = linkIndex(design.from);
    const item = b.items.find((i) => i.id === design.from) ?? null;
    const motor = item && (fromLink < 0 || SOURCES.has(item.kind)) ? item : null;
    list.push({ id, design, type: design.type, toLink, motor, fromLink: motor ? -1 : fromLink, ...more });
  };
  for (const [id, design] of Object.entries(b.design.drives)) {
    // Two wheels behind an open differential, or a pump: an item with a shaft instead of a link
    if (design.type === 'gearbox' && Array.isArray(design.to)) {
      const both = design.to.map(linkIndex);
      const lost = design.to.find((_, k) => both[k] <= 0);
      if (both.length > 2 || !both.length || lost !== undefined) {
        b.report.stop(id, `${id}: ${lost !== undefined ? `it drives the link "${lost}", which ${both.includes(0) ? 'can\'t move' : 'does not exist'}` : 'a gearbox drives one link or two'}.`, { rank: 12 });
        continue;
      }
      push(id, design, both[0], both.length > 1 ? { both } : {});
      continue;
    }
    const pump = b.items.find((i) => i.id === design.to && i.spec?.group === 'pump');
    if (pump && linkIndex(design.to) < 0) {
      push(id, design, 0, { pump });
      continue;
    }
    const to = linkIndex(design.to);
    if (to <= 0) {
      b.report.stop(id, `${id}: it moves the link "${design.to}", which ${to === 0 ? 'can\'t move' : 'does not exist'}.`, { rank: 12 });
      continue;
    }
    push(id, design, to);
  }
  for (const item of b.items) {
    if (item.design?.drive && !item.auto) push(item.id, item.design.drive, linkIndex(item.id));
  }
  b.driveList = list;
}

// A joint drive holds an angle on a hinge and runs like any other motor where something goes round, whichever of the two words was used.
const asServo = ({ type, motor }, link) => (!['direct', 'servo'].includes(type) ? type : link.type !== 'spin' ? 'servo' : motor.spec.torque ? 'direct' : type);

const EFFICIENCY = { direct: 0.99, servo: 1, belt: 0.95, chain: 0.94, gear: 0.95, rack: 0.9, worm: 0.55, winch: 0.92 };

export function resolveDrives(b) {
  b.drives = [];
  for (const d of b.driveList) {
    const link = d.pump ? pumpLink(d.pump) : b.links[d.toLink];
    if (d.motor?.kind === 'servo' && !d.pump) d.type = asServo(d, link);
    const drive = {
      index: b.drives.length, id: d.id, type: d.type, from: d.motor?.index ?? null, fromLink: d.fromLink, to: d.toLink,
      ratio: 1, eff: EFFICIENCY[d.type] ?? 1, driver: null, driven: null, loop: null, slipNm: Infinity, breakNm: Infinity,
      breaksHow: '', base: null, tip: null, stroke: 0, plane: null, sense: 1, works: true, hub: null,
    };
    if (d.both) drive.both = d.both;
    if (d.pump) drive.toItem = d.pump.index;
    b.drives.push(drive);
    for (const one of d.both ? d.both.map((k) => b.links[k]) : [link]) one.drives.push(drive.index);
    const solve = d.pump && !['gear', 'belt', 'chain', 'clutch'].includes(d.type) ? (d.type === 'direct' ? solvePump : null) : SOLVERS[d.type];
    if (!solve && d.pump) {
      fault(b, drive, `${d.id}: a pump is turned by its shaft: type direct, gear, belt, chain or clutch.`, { level: 'stop' });
      continue;
    }
    if (!solve) {
      fault(b, drive, `${d.id}: there is no drive type "${d.type}". There are ${Object.keys(SOLVERS).join(', ')}.`);
      continue;
    }
    if (!d.motor && d.fromLink < 0 && !['spring', 'latch', 'brake', 'track'].includes(d.type)) {
      fault(b, drive, d.design.from
        ? `${d.id}: "${d.design.from}" is not on this robot, so nothing drives ${link.id}.`
        : `${d.id}: say what drives it with from: the id of a motor.`);
      continue;
    }
    solve(b, d, drive, link);
  }
  noRings(b);
}

// The drive will not run. It can still go into the box, and will just sit there.
export function fault(b, drive, say, options = {}) {
  drive.works = false;
  b.report.warn(drive.id, say, { rank: 40, dead: true, cause: `drive-${drive.id}`, ...options });
}

export const itemNamed = (b, id) => b.items.find((i) => i.id === id) ?? null;

function wantsMotor(b, d, drive, kinds, what) {
  if (d.motor && (kinds.includes(d.motor.kind) || (kinds.includes('motor') && ['engine', 'oilmotor'].includes(d.motor.spec.group)))) return true;
  if (!d.motor && d.fromLink >= 0 && kinds.includes('motor')) return true;
  fault(b, drive, `${d.id}: a ${d.type} drive starts from ${what}, and ${d.design.from} is ${d.motor ? `a ${d.motor.kind}` : 'not one'}.`);
  return false;
}

/** Is there a part on this link, or on one that hangs on it? */
const bearsParts = (b, k) => b.links[k].items.length > 0 || b.pinList.some((p) => p.a === k || p.b === k) || b.links.some((l) => l.parent === k && l.index !== k && bearsParts(b, l.index));

function solveDirect(b, d, drive, link) {
  if (!wantsMotor(b, d, drive, ['motor', 'gearmotor', 'servo'], 'a motor')) return;
  if (d.motor?.kind === 'servo' && !d.motor.spec.torque && link.type === 'spin') {
    fault(b, drive, `${d.id}: ${d.motor.id} turns to an angle and stays there, it does not go round and round as ${link.id} has to. Take a gearmotor, or a joint drive such as joint-9, which does both.`, { level: 'stop', rank: 31 });
    return;
  }
  if (d.motor && !bearsParts(b, link.index)) {
    fault(b, drive, `${d.id}: nothing is on ${link.id}, so ${d.motor.id} has nothing to move. Put a part on it (link: '${link.id}'), or take it out with remove: ['${link.id}'], and its drive goes with it.`, { level: 'stop', rank: 31 });
    return;
  }
  const axis = { p: link.at, dir: link.axis };
  if (d.design.use) {
    solveGearhead(b, d, drive, link);
    return;
  }
  const line = d.motor ? d.motor.line : { p: b.links[d.fromLink].at, dir: b.links[d.fromLink].axis, d: b.links[d.fromLink].axle?.d ?? 10, from: 0, to: 0 };
  if (!line) {
    fault(b, drive, `${d.id}: ${d.design.from} has no output shaft.`);
    return;
  }
  if (d.fromLink >= 0) {
    drive.sense = Math.sign(dot(line.dir, link.axis)) || 1;
    return;
  }
  const tilt = Math.acos(Math.min(1, Math.abs(dot(line.dir, link.axis)))) / RAD;
  const off = offAxis(link.at, line);
  if (tilt > 2) {
    fault(b, drive, `${d.id}: the shaft of ${d.motor.id} points along ${spot(line.dir, 2)} and ${link.id} turns about ${spot(link.axis, 2)}. A direct drive needs them in line: turn one of them by ${tidy(tilt, 0)} degrees.`, { level: 'stop', rank: 31 });
    return;
  }
  if (len(off) > COAXIAL) {
    const wheel = link.short ? itemNamed(b, link.id) : null;
    const to = wheel ? ` Put ${wheel.id} at ${spot(sub(wheel.design.at ?? [0, 0, 0], off))}, or move ${d.motor.id}.` : ` Put ${d.motor.id} at ${spot(add(d.motor.design.at ?? [0, 0, 0], off))}, or move the axis.`;
    fault(b, drive, `${d.id}: the shaft of ${d.motor.id} runs ${tidy(len(off))} mm beside the axis of ${link.id}.${to}`, { level: 'stop', rank: 31 });
    return;
  }
  drive.sense = Math.sign(dot(line.dir, axis.dir)) || 1;
  const riders = b.mates.filter((m) => m.shaft.item === d.motor && m.rider.link === link.index);
  const bored = b.shafts.find((s) => s.item === d.motor)?.walls?.filter((w) => w.part.link === link.index) ?? [];
  const hub = riders.find((m) => m.rider.kind === 'hub') ?? null;
  drive.hub = hub?.rider.index ?? null;
  // What a servo turns is screwed to the horn on its shaft.
  const horn = d.motor.kind === 'servo' && b.near(d.motor).some((i) => i.link === link.index && (!(d.motor.spec.tiltNm > 0) || onFlange(b, i, line).lies));
  if (!horn && !riders.length && !bored.length && b.links[link.index].items.length) {
    const tip = add(line.p, mul(line.dir, line.to));
    if (d.motor.spec.tiltNm > 0) {
      sayOffFlange(b, d, drive, link, line, tip);
      return;
    }
    const gap = nearestAlong(b, link, line);
    fault(b, drive, `${d.id}: the shaft of ${d.motor.id} ends at ${spot(tip)}, ${tidy(gap)} mm short of ${link.id}. Move ${link.short ? link.id : 'it'} closer, or give it a hub.`, { level: 'stop', rank: 31 });
    return;
  }
  if (hub?.rider.auto && !hubReaches(b, d, drive, link, hub.rider, line)) return;
  // A track motor carries its own ring of teeth (found by mech-control, asks.md 25 Dec 02:35): it does not slip like a set screw
  const holds = hub?.rider.spec.holdNm ?? (horn ? d.motor.spec.breakNm : null) ?? (d.motor.spec.teeth ? 2.5 * d.motor.spec.Nm : null) ?? defaultHold(line.d);
  drive.slipNm = holds;
  const steel = 0.577 * 700 * Math.PI * line.d ** 3 / 16 / 1000;
  drive.breakNm = d.type === 'servo' ? d.motor.spec.breakNm ?? 2.5 * (d.motor.spec.Nm ?? 1) : steel;
  drive.breaksHow = d.type === 'servo' ? 'teeth stripped' : 'shaft sheared';
}

// Motor, then a gear without a motor of its own, then the link: all on one axis, the shaft of the motor in the bore of the gear.
function solveGearhead(b, d, drive, link) {
  const head = itemNamed(b, d.design.use);
  const stop = (say) => fault(b, drive, `${d.id}: ${say}`, { level: 'stop', rank: 31 });
  if (head?.kind !== 'gearhead') {
    stop(`${d.design.use} is ${head ? `a ${head.kind}` : 'not on this robot'}. use names a gear without a motor, such as gearhead-planet-6, that sits between ${d.motor?.id ?? 'the motor'} and ${link.id}.`);
    return;
  }
  if (!d.motor?.line) {
    stop(`from has to name the motor whose shaft goes into ${head.id}.`);
    return;
  }
  const { spec, line } = head, { motor } = d;
  drive.use = head.index;
  for (const [what, p, dir] of [[motor.id, motor.line.p, motor.line.dir], [link.id, link.at, link.axis]]) {
    const off = len(offAxis(p, line)), tilt = Math.acos(Math.min(1, Math.abs(dot(dir, line.dir)))) / RAD;
    if (tilt > 2 || off > COAXIAL) {
      stop(`${what} and ${head.id} have to lie on one axis, and they are ${tilt > 2 ? `turned ${tidy(tilt)} degrees against each other` : `${tidy(off)} mm apart`}.`);
      return;
    }
  }
  if (motor.line.d > spec.bore + 0.2) {
    stop(`the shaft of ${motor.id} is ${tidy(motor.line.d)} mm and the bore of ${head.id} ${spec.bore}. Take a motor with a thinner shaft.`);
    return;
  }
  // The bore is at the back, behind the middle of the body.
  const back = alongLine(sub(line.p, mul(line.dir, (head.component.shape.l ?? 30) + line.length / 2)), line), tip = alongLine(add(motor.line.p, mul(motor.line.dir, motor.line.to)), line);
  const short = back + 3 - tip;
  if (short > 0 && dot(motor.line.dir, line.dir) > 0) {
    stop(`the shaft of ${motor.id} ends ${tidy(short)} mm short of a hold in ${head.id}. Move them together.`);
    return;
  }
  if (!b.near(head).some((i) => i.link === link.index)) {
    stop(`nothing of ${link.id} touches the flange of ${head.id}. Screw the limb to its flange, at ${spot(add(line.p, mul(line.dir, line.to)))}.`);
    return;
  }
  drive.ratio = spec.ratio;
  drive.eff = spec.eff;
  drive.sense = Math.sign(dot(motor.line.dir, link.axis)) || 1;
  drive.slipNm = spec.breakNm * 2;
  drive.breakNm = spec.breakNm;
  drive.breaksHow = 'teeth stripped';
}

// The hub that came with the wheel sits as far out as the shaft allows. The wheel has to be there too.
function hubReaches(b, d, drive, link, hub, line) {
  const wheel = b.items.find((i) => i.id === link.id && !i.auto);
  if (!wheel) return true;
  const ends = reachAlong(wheel, line);
  const at = alongLine(hub.line.p, line);
  const gap = Math.max(ends[0] - (at + hub.line.to), at + hub.line.from - ends[1]);
  if (gap <= 1.5) return true;
  const inside = line.to - Math.min(10, 0.6 * hub.line.length);
  const shift = gap > 0 && ends[0] > at ? inside - ends[0] : 0;
  const target = add(wheel.design.at ?? [0, 0, 0], mul(line.dir, shift));
  fault(b, drive, `${d.id}: the shaft of ${d.motor.id} ends at ${spot(add(line.p, mul(line.dir, line.to)))}, too short for ${hub.use} to reach ${wheel.id}. Put ${wheel.id} at ${spot(target)}, or move ${d.motor.id} ${tidy(-shift)} mm towards it.`, { level: 'stop', rank: 31 });
  b.exempt(hub, wheel);
  hub.excused = true;
  return false;
}

// Where an item is that should be screwed to a flange: gap, how far in front of its face the first of it is (Infinity: beside it), and lies, whether it can be screwed on.
function onFlange(b, item, line) {
  return b.cached('walls', `flange~${item.placedKey}~${spot(line.p, 2)}${spot(line.dir, 4)}${line.d},${line.to}`, () => {
    const probe = cylinderAt(b.wasm, line, line.d, line.to, line.to + 60), on = item.solid0.intersect(probe);
    probe.delete();
    let gap = Infinity;
    if (!on.isEmpty()) { const { v } = meshOf(on); for (let k = 0; k < v.length; k += 3) gap = Math.min(gap, alongLine([v[k], v[k + 1], v[k + 2]], line) - line.to); }
    on.delete();
    return { gap, lies: gap <= TOLERANCE.gapMm };
  });
}

function sayOffFlange(b, d, drive, link, line, tip) {
  const flange = `${d.id}: the flange of ${d.motor.id}, ${tidy(line.d)} mm across, ends at ${spot(tip)}`;
  const found = link.items.map((k) => b.items[k]).filter((i) => !i.sticker && i.solid0).map((item) => ({ item, ...onFlange(b, item, line) })).sort((p, q) => p.gap - q.gap);
  const [{ item, gap }] = found;
  fault(b, drive, gap < Infinity
    ? `${flange}, ${tidy(gap)} mm short of ${item.id}. ${item.id} at ${spot(sub(item.design.at ?? [0, 0, 0], mul(line.dir, gap)))} would lie on it, or put a round spacer of ${tidy(gap)} mm on ${link.id} between the two.`
    : `${flange}, and ${found.slice(0, 3).map((f) => f.item.id).join(', ')} on ${link.id} ${found.length > 1 ? 'lie' : 'lies'} beside it. Something of ${link.id} has to lie on it: make it reach over that place, or move the axis under it.`, { level: 'stop', rank: 31 });
}

function nearestAlong(b, link, line) {
  let best = Infinity;
  for (const k of link.items) {
    for (const end of reachAlong(b.items[k], line)) best = Math.min(best, Math.abs(end - line.to));
  }
  return best;
}

// From where to where something reaches along a line. Its own box, turned: the one round it in the robot frame is too wide.
function reachAlong(item, line) {
  const { min, max } = item.raw.box;
  const all = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) all.push(alongLine(item.toWorld([x, y, z]), line));
  return [Math.min(...all), Math.max(...all)];
}

// ---- wheels with teeth

function toothedPair(b, d, drive, link, kind) {
  const wanted = kind === 'belt' ? 'pulley' : kind === 'chain' ? 'sprocket' : 'gear';
  const find = (key, test) => {
    const named = d.design[key] ? itemNamed(b, d.design[key]) : null;
    if (named) return named;
    return b.items.find((i) => i.kind === wanted && test(i)) ?? null;
  };
  const source = d.motor ? d.motor.id : b.links[d.fromLink].id;
  const driver = find('driver', (i) => (d.motor ? i.onMotor === d.motor.index : i.link === d.fromLink && i.id !== d.design.driven));
  const driven = find('driven', (i) => (link.pump ? i.onMotor === link.pump.index : i.link === link.index));
  if (!driver) {
    fault(b, drive, `${d.id}: there is no ${wanted} on ${source}. Put one on its shaft (on: '${source}') and name it as driver.`);
    return null;
  }
  if (!driven) {
    fault(b, drive, `${d.id}: there is no ${wanted} on ${link.id}. Add one on its axis (link: '${link.id}') and name it as driven.`);
    return null;
  }
  for (const [role, item] of [['driver', driver], ['driven', driven]]) {
    if (item.kind !== wanted) {
      fault(b, drive, `${d.id}: ${role} ${item.id} is a ${item.kind}, and a ${kind} drive runs on ${wanted}s.`);
      return null;
    }
  }
  if (d.motor && driver.onMotor !== d.motor.index) {
    const already = b.report.about(driver.id);
    if (!already) fault(b, drive, `${d.id}: ${driver.id} is not on the shaft of ${d.motor.id}. ${describeLine({ item: d.motor, kind: 'motor', line: d.motor.line })} Give ${driver.id} that centre line and on: '${d.motor.id}'.`);
    drive.works = false;
    return null;
  }
  if (!d.motor && driver.link !== d.fromLink) {
    fault(b, drive, `${d.id}: ${driver.id} is on ${b.links[driver.link].id} and not on ${source}, so ${source} can't turn it.`);
    return null;
  }
  if (link.pump && driven.onMotor !== link.pump.index) {
    fault(b, drive, `${d.id}: ${driven.id} is not on the shaft of ${link.pump.id}. Give it that centre line and on: '${link.pump.id}'.`, { level: 'stop' });
    return null;
  }
  if (driven.link !== link.index) {
    fault(b, drive, `${d.id}: ${driven.id} is on ${b.links[driven.link].id}. Give it link: '${link.id}' so that it turns ${link.id}.`);
    return null;
  }
  const axis = { p: link.at, dir: link.axis };
  const off = offAxis(driven.line.p, axis);
  if (len(off) > COAXIAL || Math.abs(dot(driven.line.dir, link.axis)) < PARALLEL) {
    fault(b, drive, `${d.id}: ${driven.id} is ${tidy(len(off))} mm off the axis of ${link.id}. Put it at ${spot(sub(driven.design.at ?? [0, 0, 0], off))}.`, { level: 'stop', rank: 33 });
    return null;
  }
  drive.driver = driver.index;
  drive.driven = driven.index;
  if (String(driver.spec.pitch ?? driver.spec.module) !== String(driven.spec.pitch ?? driven.spec.module)) {
    const name = kind === 'gear' ? 'module' : 'pitch';
    fault(b, drive, `${d.id}: ${driver.id} has ${name} ${driver.spec.pitch ?? driver.spec.module} and ${driven.id} has ${driven.spec.pitch ?? driven.spec.module}. They have to be the same.`);
    return null;
  }
  return { driver, driven };
}

function solveLoop(b, d, drive, link) {
  if (!wantsMotor(b, d, drive, ['motor', 'gearmotor'], 'a motor')) return;
  const pair = toothedPair(b, d, drive, link, d.type);
  if (!pair) return;
  const { driver, driven } = pair;
  if (Math.abs(dot(driver.line.dir, driven.line.dir)) < PARALLEL) {
    fault(b, drive, `${d.id}: the shafts of ${driver.id} and ${driven.id} are not parallel, so a ${d.type} runs off. Turn them the same way.`);
    return;
  }
  const width = Math.min(driver.spec.w, driven.spec.w);
  const offset = dot(sub(planeOf(driver), planeOf(driven)), driven.line.dir);
  const allowed = Math.max(1.2, 0.12 * width);
  if (Math.abs(offset) > allowed) {
    const move = mul(driven.line.dir, -offset);
    fault(b, drive, `${d.id}: ${driver.id} and ${driven.id} are ${tidy(Math.abs(offset))} mm out of line, so the ${d.type} walks off. Put ${driver.id} at ${spot(add(driver.design.at ?? [0, 0, 0], move))}.`);
    return;
  }
  const centres = len(offAxis(driver.line.p, driven.line));
  const [r1, r2] = [driver.spec.pd / 2, driven.spec.pd / 2];
  if (centres < r1 + r2 + 1) {
    fault(b, drive, `${d.id}: ${driver.id} and ${driven.id} are ${tidy(centres)} mm apart and need at least ${tidy(r1 + r2 + 1)} mm to clear each other.`);
    return;
  }
  const loop = pickLoop(b, d, drive, driver);
  if (!loop) return;
  drive.ratio = driven.spec.teeth / driver.spec.teeth;
  drive.sense = Math.sign(dot(driver.line.dir, link.axis)) || 1;
  const slope = Math.asin((r2 - r1) / centres);
  const needed = 2 * centres * Math.cos(slope) + Math.PI * (r1 + r2) + 2 * slope * (r2 - r1);
  const wrap = Math.PI - 2 * Math.abs(slope);
  drive.plane = { path: loopPath(driver, driven, r1, r2), width: Math.min(loop.spec.w ?? width, width) };
  const slack = fitLength(b, d, drive, loop, driver, driven, needed, centres);
  drive.loopLength = slack.length;
  drive.loopMass = ((loop.spec.kgPerM ?? 0.1) * slack.length) / 1000;
  drive.loopPrice = loop.price * (d.type === 'chain' ? Math.max(1, slack.length / 1000) : 1);
  drive.loopId = loop.id;
  drive.loop = d.loopItem?.index ?? loop.id;
  const maxN = loop.spec.maxN ?? 1000;
  const small = driver.spec.teeth <= driven.spec.teeth ? driver : driven;
  const engaged = (small.spec.teeth * wrap) / (2 * Math.PI);
  drive.breakNm = (maxN * r2) / 1000;
  drive.breaksHow = d.type === 'chain' ? 'chain broke' : 'belt snapped';
  if (d.type === 'belt') {
    // Toothed belts jump when too few teeth share the pull; ribbed ones slip by the capstan law.
    const grip = loop.spec.slick ? 1 - Math.exp(-1.2 * wrap) : Math.min(1, engaged / 6);
    drive.slipNm = drive.breakNm * (loop.spec.slick ? 0.4 : 0.62) * grip * slack.tension;
    if (engaged < 5 && !loop.spec.slick) {
      b.report.warn(d.id, `${d.id}: only ${tidy(engaged, 1)} teeth of the belt are in ${small.id} at a time, so it jumps at ${tidy(drive.slipNm, 1)} N·m. Move the shafts further apart or use a bigger ${small.id}.`, { rank: 62 });
    }
  }
  if (loop.spec.w && loop.spec.w > width + 1) {
    b.report.warn(d.id, `${d.id}: ${loop.id} is ${loop.spec.w} mm wide and the pulleys only ${width} mm. It overhangs and frays.`, { rank: 64 });
  }
}

function pickLoop(b, d, drive, driver) {
  const kind = d.type;
  const wanted = d.design.loop;
  d.loopItem = wanted ? itemNamed(b, wanted) : null;
  let loop = d.loopItem ? { ...d.loopItem, id: d.loopItem.use } : b.catalogue[wanted];
  if (!loop) {
    const fits = Object.values(b.catalogue).filter((c) => c.kind === kind && String(c.spec.pitch) === String(driver.spec.pitch));
    fits.sort((p, q) => Math.abs((p.spec.w ?? 0) - driver.spec.w) - Math.abs((q.spec.w ?? 0) - driver.spec.w));
    if (!fits.length) {
      fault(b, drive, `${d.id}: there is no ${kind} "${wanted ?? ''}".`);
      return null;
    }
    loop = fits[0];
    b.report.warn(d.id, wanted
      ? `${d.id}: there is no ${kind} called "${wanted}". Using ${loop.id}.`
      : `${d.id}: no ${kind} named. Using ${loop.id}: write loop: '${loop.id}' to settle it.`, { rank: 66 });
  }
  if (loop.kind !== kind) {
    fault(b, drive, `${d.id}: ${loop.id} is a ${loop.kind}, not a ${kind}.`);
    return null;
  }
  if (String(loop.spec.pitch) !== String(driver.spec.pitch)) {
    fault(b, drive, `${d.id}: ${loop.id} has pitch ${loop.spec.pitch} and ${driver.id} has ${driver.spec.pitch}. They have to be the same.`);
    return null;
  }
  return loop;
}

// Belts come in set lengths, chain in whole links. A few tenths go into slotted motor holes; more needs a move.
function fitLength(b, d, drive, loop, driver, driven, needed, centres) {
  const pitch = (driver.spec.pd * Math.PI) / driver.spec.teeth;
  const chainPitch = driver.spec.pd * Math.sin(Math.PI / driver.spec.teeth);
  const lengths = loop.spec.lengths?.length ? loop.spec.lengths : null;
  let length;
  if (lengths) length = lengths.reduce((a, x) => (Math.abs(x - needed) < Math.abs(a - needed) ? x : a));
  else if (d.type === 'chain') length = 2 * chainPitch * Math.round(needed / (2 * chainPitch));
  else length = loop.spec.slick ? needed : pitch * Math.round(needed / pitch);
  const off = length - needed;
  const room = Math.max(2.5, 0.008 * needed) * (d.type === 'chain' ? 2 : 1);
  if (Math.abs(off) <= room) return { length, tension: 1 };
  const move = off / 2;
  const away = unit(offAxis(driver.line.p, driven.line));
  const target = add(d.motor?.design.at ?? driver.design.at ?? [0, 0, 0], mul(away, move));
  const who = d.motor?.id ?? driver.id;
  b.report.warn(d.id, `${d.id}: the ${d.type} has to be ${tidy(needed, 0)} mm long and the nearest there is measures ${tidy(length, 0)} mm. `
    + `Set the shafts ${tidy(centres + move)} mm apart instead of ${tidy(centres)}: ${who} at ${spot(target)}${d.motor ? `, and ${driver.id} with it` : ''}.`, { rank: 60 });
  return { length, tension: off > 0 ? 0.4 : 0.6 };
}

// Toothed wheels have their origin in the middle of the teeth. The boss beside them does not count.
const planeOf = (wheel) => wheel.toWorld([0, 0, 0]);

function loopPath(driver, driven, r1, r2) {
  const n = driven.line.dir;
  const c2 = planeOf(driven);
  const c1 = sub(planeOf(driver), mul(n, dot(sub(planeOf(driver), c2), n)));
  const x = unit(sub(c2, c1));
  const y = cross(n, x);
  const centres = len(sub(c2, c1));
  const slope = Math.asin(Math.max(-1, Math.min(1, (r2 - r1) / centres)));
  const at = (c, r, angle) => add(c, add(mul(x, r * Math.cos(angle)), mul(y, r * Math.sin(angle))));
  const path = [];
  const arc = (c, r, from, to) => {
    const steps = Math.max(6, Math.ceil(Math.abs(to - from) / 0.22));
    for (let k = 0; k <= steps; k++) path.push(at(c, r, from + ((to - from) * k) / steps));
  };
  const top = Math.PI / 2 + slope;
  arc(c1, r1, top, 2 * Math.PI - top);
  arc(c2, r2, -top, top);
  return path.map((p) => p.map((v) => tidy(v, 2)));
}

// The motor of a turret has its pinion on it, and the ring has the teeth: no gears to put on.
function solveSlew(b, d, drive, link) {
  const { motor } = d, axis = { p: link.at, dir: link.axis }, m = motor.spec.module, ring = b.items.find((i) => i.spec.type === 'slew' && i.link === link.index && i.line && len(offAxis(i.line.p, axis)) < 3);
  if (!ring) { fault(b, drive, `${d.id}: ${motor.id} turns a slewing ring, and there is none on the axis of ${link.id}. Bolt ring-slew-480 to ${link.id}.`); return; }
  const right = (m * (motor.spec.pinion + ring.spec.teeth)) / 2, away = offAxis(motor.line?.p ?? motor.middle, axis), off = len(away) - right;
  if (Math.abs(off) > 0.4 * m) { fault(b, drive, `${d.id}: the pinion of ${motor.id} and ${ring.id} mesh at ${tidy(right, 1)} mm between centres, and they are ${tidy(len(away), 1)} mm apart. Put ${motor.id} at ${spot(add(motor.design.at ?? [0, 0, 0], mul(unit(away), -off)))}.`); b.exempt(motor, ring); return; }
  b.exempt(motor, ring);
  drive.driver = motor.index; drive.driven = ring.index;
  drive.ratio = ring.spec.teeth / motor.spec.pinion; drive.internal = false; drive.dir = -1;
  drive.sense = -(Math.sign(dot(motor.line?.dir ?? link.axis, link.axis)) || 1);
  drive.breakNm = 2 * motor.spec.Nm * drive.ratio; drive.breaksHow = 'teeth stripped'; drive.weak = motor.index;
  drive.plane = { path: [motor.line?.p ?? motor.middle, ring.line.p].map((p) => p.map((v) => tidy(v, 2))), width: 50 };
}

function solveGear(b, d, drive, link) {
  if (d.motor?.spec.pinion) { solveSlew(b, d, drive, link); return; }
  if (!wantsMotor(b, d, drive, ['motor', 'gearmotor', 'servo'], 'a motor')) return;
  const pair = toothedPair(b, d, drive, link, 'gear');
  if (!pair) return;
  const { driver, driven } = pair;
  const m = driver.spec.module;
  const inside = driven.spec.internal || driver.spec.internal;
  const right = (m * (inside ? Math.abs(driven.spec.teeth - driver.spec.teeth) : driver.spec.teeth + driven.spec.teeth)) / 2;
  if (Math.abs(dot(driver.line.dir, driven.line.dir)) < PARALLEL) {
    fault(b, drive, `${d.id}: the shafts of ${driver.id} and ${driven.id} are not parallel. These are spur gears: turn them the same way.`);
    return;
  }
  const centres = len(offAxis(driver.line.p, driven.line));
  const off = centres - right;
  if (off > 0.45 * m || off < -0.35 * m) {
    const away = unit(offAxis(driver.line.p, driven.line));
    const who = d.motor?.id ?? driver.id;
    const target = add(d.motor?.design.at ?? driver.design.at ?? [0, 0, 0], mul(away, -off));
    fault(b, drive, `${d.id}: ${driver.id} (${driver.spec.teeth} teeth) and ${driven.id} (${driven.spec.teeth}) mesh at ${tidy(right, 2)} mm between centres, and they are ${tidy(centres, 2)} mm apart${off > 0 ? ', so they miss each other' : ', so they jam'}. Put ${who} at ${spot(target, 2)}.`, off > 0 ? {} : { level: 'stop', rank: 34 });
    b.exempt(driver, driven);
    return;
  }
  b.exempt(driver, driven);
  const width = Math.min(driver.spec.w, driven.spec.w);
  const beside = Math.abs(dot(sub(planeOf(driver), planeOf(driven)), driven.line.dir));
  const face = Math.min(width, (driver.spec.w + driven.spec.w) / 2 - beside);
  if (face < 0.4 * width) {
    fault(b, drive, `${d.id}: ${driver.id} and ${driven.id} only share ${tidy(Math.max(0, face))} mm of their ${width} mm width. Move ${driver.id} ${tidy(beside)} mm along its shaft.`);
    return;
  }
  drive.ratio = driven.spec.teeth / driver.spec.teeth;
  drive.internal = !!inside;
  drive.dir = inside ? 1 : -1;
  drive.sense = drive.dir * (Math.sign(dot(driver.line.dir, link.axis)) || 1);
  const share = Math.min(1, face / width);
  const small = (driver.spec.maxNm ?? 20) * drive.ratio * share;
  const big = (driven.spec.maxNm ?? 60) * share;
  drive.breakNm = Math.min(small, big);
  drive.breaksHow = 'teeth stripped';
  drive.weak = small <= big ? driver.index : driven.index;
  drive.plane = { path: [driver.line.p, driven.line.p].map((p) => p.map((v) => tidy(v, 2))), width: face };
}

function solveWorm(b, d, drive, link) {
  if (!wantsMotor(b, d, drive, ['motor', 'gearmotor', 'servo'], 'a motor')) return;
  const worm = itemNamed(b, d.design.driver ?? d.design.worm);
  const wheel = itemNamed(b, d.design.driven ?? d.design.wheel);
  if (!worm || !wheel) {
    fault(b, drive, `${d.id}: a worm drive needs driver (the worm on ${d.design.from}) and driven (the wheel on ${link.id}).`);
    return;
  }
  const starts = worm.spec.starts ?? 1;
  const teeth = wheel.spec.teeth ?? 30;
  drive.driver = worm.index;
  drive.driven = wheel.index;
  drive.ratio = teeth / starts;
  drive.eff = worm.spec.eff ?? 0.5;
  drive.holds = true;                       // a worm can't be pushed back
  if (worm.line && wheel.line) {
    if (Math.abs(dot(worm.line.dir, wheel.line.dir)) > 0.2) {
      fault(b, drive, `${d.id}: a worm lies across its wheel. ${worm.id} should be at 90 degrees to the axis of ${wheel.id}.`);
      return;
    }
    b.exempt(worm, wheel);
    if (!wormMeshes(b, d, drive, worm, wheel, teeth)) return;
  }
  drive.breakNm = wheel.spec.maxNm ?? 30;
  drive.breaksHow = 'teeth stripped';
}

function wormMeshes(b, d, drive, worm, wheel, teeth) {
  const m = wheel.spec.module ?? 1;
  if (worm.spec.module && Math.abs(worm.spec.module - m) > 0.01) {
    fault(b, drive, `${d.id}: ${worm.id} has module ${worm.spec.module} and ${wheel.id} module ${m}, so their teeth don't fit each other.`);
    return false;
  }
  const across = unit(cross(worm.line.dir, wheel.line.dir));
  const apart = dot(sub(worm.line.p, wheel.line.p), across);
  const right = ((worm.spec.pd ?? 18) + (wheel.spec.pd ?? m * teeth)) / 2;
  const beside = dot(sub(worm.line.p, planeOf(wheel)), wheel.line.dir);
  const past = dot(sub(wheel.line.p, planeOf(worm)), worm.line.dir);
  const mover = d.motor ?? worm;
  const put = (step) => `Put ${mover.id} at ${spot(add(mover.design.at ?? [0, 0, 0], step))}${d.motor ? ` and ${worm.id} with it` : ''}.`;
  if (Math.abs(Math.abs(apart) - right) > 1.2 * m) {
    const step = mul(across, Math.sign(apart || 1) * (right - Math.abs(apart)));
    fault(b, drive, `${d.id}: ${worm.id} and ${wheel.id} mesh at ${tidy(right)} mm between centres, and they are ${tidy(Math.abs(apart))} mm apart. ${put(step)}`);
    return false;
  }
  if (Math.abs(beside) > 0.4 * wheel.spec.w) {
    fault(b, drive, `${d.id}: ${worm.id} runs ${tidy(Math.abs(beside))} mm beside the middle of ${wheel.id}. ${put(mul(wheel.line.dir, -beside))}`);
    return false;
  }
  if (Math.abs(past) > 0.45 * worm.line.length) {
    fault(b, drive, `${d.id}: ${wheel.id} is ${tidy(Math.abs(past))} mm along from the middle of ${worm.id}, past the end of its thread. Put ${worm.id} at ${spot(add(worm.design.at ?? [0, 0, 0], mul(worm.line.dir, past)))}.`);
    return false;
  }
  return true;
}

function solveRack(b, d, drive, link) {
  if (!wantsMotor(b, d, drive, ['motor', 'gearmotor', 'servo'], 'a motor')) return;
  const pinion = itemNamed(b, d.design.driver ?? d.design.pinion)
    ?? b.items.find((i) => i.kind === 'gear' && i.onMotor === d.motor?.index);
  const rack = itemNamed(b, d.design.driven ?? d.design.rack);
  if (!pinion) {
    fault(b, drive, `${d.id}: a rack needs a gear on ${d.design.from}: add one with on: '${d.design.from}' and name it as driver.`);
    return;
  }
  if (link.type !== 'slide') {
    fault(b, drive, `${d.id}: a rack pushes a link of type slide, and ${link.id} is a ${link.type}.`);
    return;
  }
  const r = (pinion.spec.pd ?? pinion.spec.module * pinion.spec.teeth) / 2000;
  if (rack && pinion.line && !rackMeshes(b, d, drive, pinion, rack, 1000 * r)) return;
  drive.driver = pinion.index;
  drive.driven = rack?.index ?? null;
  drive.ratio = 1 / r;                      // radians of the pinion per metre of travel
  drive.breakNm = (pinion.spec.maxNm ?? 20) / r;
  drive.breaksHow = 'teeth stripped';
  if (rack) b.exempt(pinion, rack);
}

// A rack lies along its own X with its teeth up; its pitch line is at its own z = 0.
function rackMeshes(b, d, drive, pinion, rack, r) {
  b.exempt(pinion, rack);
  const m = rack.spec.module ?? 1;
  if (pinion.spec.module && Math.abs(pinion.spec.module - m) > 0.01) {
    fault(b, drive, `${d.id}: ${pinion.id} has module ${pinion.spec.module} and ${rack.id} module ${m}, so their teeth don't fit each other.`);
    return false;
  }
  if (Math.abs(rack.dirOwn(pinion.line.dir)[1]) < 0.98) {
    fault(b, drive, `${d.id}: the axis of ${pinion.id} has to lie across ${rack.id}, along ${spot(rack.dirWorld([0, 1, 0]), 0)}.`);
    return false;
  }
  const high = rack.toOwn(pinion.line.p)[2];
  if (Math.abs(high - r) <= 0.9 * m) return true;
  const target = add(d.motor?.design.at ?? pinion.design.at ?? [0, 0, 0], mul(rack.dirWorld([0, 0, 1]), r - high));
  fault(b, drive, `${d.id}: the axis of ${pinion.id} should be ${tidy(r)} mm above the pitch line of ${rack.id} and it is ${tidy(high)} mm${high > r ? ', so they miss each other' : ', so they jam'}. Put ${d.motor?.id ?? pinion.id} at ${spot(target)}${d.motor ? ` and ${pinion.id} with it` : ''}.`);
  return false;
}

function solveWinch(b, d, drive, link) {
  if (!wantsMotor(b, d, drive, ['motor', 'gearmotor', 'servo'], 'a motor')) return;
  const spool = itemNamed(b, d.design.driver ?? d.design.spool)
    ?? b.items.find((i) => ['pulley', 'hub', 'collar'].includes(i.kind) && i.onMotor === d.motor?.index);
  const r = ((spool?.spec.pd ?? spool?.spec.od ?? spool?.size?.[0] ?? 2 * (d.motor?.line?.d ?? 8)) / 2) / 1000;
  drive.driver = spool?.index ?? null;
  pinsOf(b, d, drive, link, spool ? spool.line?.p ?? spool.middle : d.motor?.middle);
  if (!drive.tip) return;
  drive.ratio = 1 / r;
  drive.breakNm = d.design.breakN ?? 3000;
  drive.breaksHow = 'cable snapped';
  drive.pullsOnly = true;
  drive.stroke = len(sub(d.tipMm, d.baseMm)) / 1000;
}

// ---- things between two pins

function pinsOf(b, d, drive, link, fallbackBase) {
  const base = d.design.base ?? fallbackBase;
  const tip = d.design.tip;
  const good = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  if (!good(base) || !good(tip)) {
    fault(b, drive, `${d.id}: say where it is pinned: base: [x, y, z] on ${b.links[link.parent].id} and tip: [x, y, z] on ${link.id}, robot frame at rest.`);
    return false;
  }
  d.baseMm = base;
  d.tipMm = tip;
  drive.base = mul(base, 0.001);
  drive.tip = mul(tip, 0.001);
  return true;
}

function solveRam(b, d, drive, link) {
  if (!wantsMotor(b, d, drive, ['ram', 'extra'], 'a ram')) return;
  if (!pinsOf(b, d, drive, link)) return;
  const { spec } = d.motor;
  const closed = d.motor.closed;
  const apart = len(sub(d.tipMm, d.baseMm));
  drive.stroke = spec.stroke / 1000;
  drive.closed = closed / 1000;
  drive.forceN = spec.N;
  drive.breakNm = spec.breakN ?? 6 * (spec.N ?? 500);
  drive.breaksHow = 'rod bent';
  if (apart < closed - 1.5 || apart > closed + spec.stroke + 1.5) {
    const way = unit(sub(d.tipMm, d.baseMm));
    fault(b, drive, `${d.id}: ${d.motor.id} is ${tidy(closed)} mm between its pins when closed and ${tidy(closed + spec.stroke)} mm fully out, and the pins are ${tidy(apart)} mm apart. Put base at ${spot(sub(d.tipMm, mul(way, closed)))} or tip at ${spot(add(d.baseMm, mul(way, closed)))}.`, { level: 'stop', rank: 34 });
    return;
  }
  drive.preset = Math.max(0, apart - closed) / 1000;
  letPinsThrough(b, d, link);
  leverage(b, d, drive, link, closed, closed + spec.stroke, d.motor.id);
  pinMaterial(b, d, link);
}

function solveSpring(b, d, drive, link) {
  const spring = d.motor;
  if (!spring) {
    fault(b, drive, `${d.id}: name the spring item with from.`);
    return;
  }
  drive.rate = spring.spec.rate;
  drive.maxN = spring.spec.maxN;
  if (spring.spec.type === 'torsion' || spring.spec.maxNm) {
    drive.torsion = true;
    let wound = d.design.preload ?? 0;
    const most = spring.spec.travelDeg ?? Infinity;
    if (Math.abs(wound) > most * 1.05) {
      b.report.warn(d.id, `${d.id}: ${spring.id} would be wound by ${tidy(Math.abs(wound))} degrees and stands ${tidy(most)}. Its wire stays bent and gives no more than at ${tidy(most)}: give it more turns, or wind it less.`, { rank: 58 });
      wound = Math.sign(wound) * most;
    }
    drive.preload = wound * RAD;
    drive.J = 0.5 * (spring.spec.rate ?? 0) * drive.preload ** 2;
    return;
  }
  if (!pinsOf(b, d, drive, link)) return;
  letPinsThrough(b, d, link);
  const free = spring.spec.free ?? spring.spec.length ?? spring.length ?? spring.size?.[1] ?? 60;
  const apart = len(sub(d.tipMm, d.baseMm));
  const pulls = spring.spec.type === 'extension' || /bungee/.test(spring.use);
  const x = pulls ? apart - free : free - apart;
  const travel = spring.spec.travel ?? 0.6 * free;
  drive.free = free / 1000;
  drive.pulls = pulls;
  drive.force = Math.max(0, x) * (spring.spec.rate ?? 1);
  drive.J = (0.5 * Math.max(0, x) ** 2 * (spring.spec.rate ?? 1)) / 1000;
  drive.stroke = Math.abs(x) / 1000;
  if (x > travel * 1.05 + 1) {
    b.report.warn(d.id, `${d.id}: ${spring.id} would be ${pulls ? 'stretched' : 'squeezed'} by ${tidy(x)} mm and stands ${tidy(travel)} mm. ${pulls ? 'It stays long' : 'Its coils close up'} and gives no more force. Its free length is ${tidy(free)} mm, the pins are ${tidy(apart)} mm apart.`, { rank: 58 });
  } else if (x <= 0) {
    b.report.warn(d.id, `${d.id}: ${spring.id} is slack at rest: ${tidy(free)} mm long with nothing on it, and the pins are ${tidy(apart)} mm apart.`, { rank: 58 });
  }
}

function solveLatch(b, d, drive, link) {
  drive.holds = true;
  drive.release = !!d.design.release;
  drive.holdN = d.motor?.spec.holdN ?? 1500;
  if (!d.motor) fault(b, drive, `${d.id}: name the latch item with from.`);
}

// Swings the link from rest while the ram extends: which way it goes, how far, and what the lever arm is. A ram that stands
// partly out at rest can also come in, so the link goes the other way too until the ram is shut or passes the pivot.
function leverage(b, d, drive, link, closed, open, name) {
  const slide = link.type === 'slide';
  const reach = (q) => {
    const tip = slide
      ? add(d.tipMm, mul(link.axis, q))
      : add(link.at, apply(aboutAxis(link.axis, q), sub(d.tipMm, link.at)));
    return len(sub(tip, d.baseMm));
  };
  const step = slide ? 0.5 : 0.25 * RAD;
  const arm = (q) => (reach(q + step / 5) - reach(q - step / 5)) / ((2 * step) / 5);   // mm per rad, or a share
  const way = Math.sign(arm(0)) || 1;
  drive.arm = Math.abs(arm(0)) / (slide ? 1 : 1000);
  drive.sense = way;
  let q = 0;
  const most = slide ? open : Math.PI * 1.5;
  while (Math.abs(q) < most) {
    const next = q + way * step;
    if (reach(next) >= open || Math.sign(arm(next)) !== way) break;
    q = next;
  }
  // A ram that is drawn half out also pulls: back to where it stands fully in (found by mech-oil, asks.md 25 Dec 01:36)
  let back = 0;
  while (Math.abs(back) < most) {
    const next = back - way * step;
    if (reach(next) <= closed || Math.sign(arm(next)) !== way) break;
    back = next;
  }
  drive.travel = [Math.min(back, q), Math.max(back, q)];
  if (!slide && drive.arm < 0.004) {
    b.report.warn(d.id, `${d.id}: ${name} pushes almost straight at the pivot of ${link.id} (lever arm ${tidy(drive.arm * 1000)} mm), so it hardly turns it. Move base or tip sideways.`, { rank: 56 });
  }
  const limits = link.limits;
  const swing = drive.travel.map((x) => (slide ? x : x / RAD));
  if (limits) {
    link.reach = [Math.max(limits[0], swing[0]), Math.min(limits[1], swing[1])];
    if ((way > 0 ? limits[1] <= 0.5 : limits[0] >= -0.5) && Math.abs(back) < Math.abs(q)) {
      b.report.warn(d.id, `${d.id}: when ${name} extends, ${link.id} moves ${way > 0 ? 'to +' : 'to −'} but its limits are [${limits.join(', ')}]. Turn the limits round, or put the pins on the other side of the pivot.`, { rank: 55 });
    }
  } else {
    link.reach = swing;
  }
}

// The pin through the eye of a ram or spring sits inside it. That is what it is for, not a clash.
function letPinsThrough(b, d, link) {
  for (const item of b.items) {
    const p = item.link === d.toLink ? d.tipMm : item.link === link.parent ? d.baseMm : null;
    if (!p || !item.line || item === d.motor) continue;
    const off = sub(p, item.line.p);
    if (len(sub(off, mul(item.line.dir, dot(off, item.line.dir)))) < 2) b.exempt(item, d.motor);
  }
}

// A pin needs a lug: some material of the right link close to it.
function pinMaterial(b, d, link) {
  for (const [name, p, index] of [['base', d.baseMm, link.parent], ['tip', d.tipMm, d.toLink]]) {
    const near = nearestItem(b, p, index, d.design.from);
    if (near && near.gap < 8) continue;
    b.report.warn(d.id, `${d.id}: ${name} at ${spot(p)} is ${near ? `${tidy(near.gap, 0)} mm from ${near.item.id}, the nearest thing` : 'near nothing'} on ${b.links[index].id}. Put it on a lug or bracket.`, { rank: 57, cause: `pin-${d.id}-${name}` });
  }
}

export function nearestItem(b, p, link, not = null) {
  let best = null;
  const dotSolid = b.wasm.Manifold.sphere(0.3, 8).translate(p);
  for (const item of b.items) {
    if (item.link !== link || item.sticker || !item.solid0 || item.id === not) continue;
    const rough = boxGap(item.box, p);
    if (best && rough > best.gap) continue;
    const gap = rough > 60 ? rough : Math.max(0, item.solid0.minGap(dotSolid, 60));
    if (!best || gap < best.gap) best = { item, gap };
  }
  dotSolid.delete();
  return best;
}

const boxGap = (box, p) => Math.hypot(...p.map((x, k) => Math.max(box.min[k] - x, 0, x - box.max[k])));

const SOLVERS = {
  direct: solveDirect, servo: solveDirect, belt: solveLoop, chain: solveLoop, gear: solveGear, worm: solveWorm,
  rack: solveRack, winch: solveWinch, ram: solveRam, spring: solveSpring, latch: solveLatch,
  clutch: solveClutch, gearbox: solveGearbox, brake: solveBrake, track: solveTrack,
};

// ---------------------------------------------------------------- moving the links

// Where every link is when its joint stands at q (radians or mm). Identity at rest.
export function poseLinks(links, q) {
  const poses = [];
  for (const link of links) {
    const up = link.parent >= 0 ? poses[link.parent] : { r: IDENTITY, t: [0, 0, 0] };
    poses.push(compose(up, jointPose(link, q[link.index] ?? 0)));
  }
  return poses;
}

function jointPose(link, q) {
  if (link.type === 'slide') return { r: IDENTITY, t: mul(link.axisU ?? link.axis, q) };
  if (link.type === 'free' && Array.isArray(q)) {
    const turn = [q[3], q[4], q[5]];
    const angle = len(turn);
    const r = angle > 1e-9 ? aboutAxis(mul(turn, 1 / angle), angle) : IDENTITY;
    return { r, t: add([q[0], q[1], q[2]], sub(link.atMm, apply(r, link.atMm))) };
  }
  if (!q) return { r: IDENTITY, t: [0, 0, 0] };
  const r = aboutAxis(link.axis, q);
  return { r, t: sub(link.atMm, apply(r, link.atMm)) };
}

const compose = (a, c) => ({ r: times(a.r, c.r), t: add(apply(a.r, c.t), a.t) });
export const move = (pose, p) => add(apply(pose.r, p), pose.t);

// ---------------------------------------------------------------- pins that close loops

const SCALE = 100;        // mm that one radian counts for in the residuals

function residualOf(pin, poses) {
  const [a, c] = [poses[pin.a], poses[pin.b]];
  const pa = move(a, pin.p);
  const pc = move(c, pin.p2);
  const gap = sub(pc, pa);
  if (pin.type === 'rope') {
    const over = Math.max(0, len(gap) - pin.length);
    return [over];
  }
  const ua = apply(a.r, pin.axis);
  if (pin.type === 'ball') return gap;
  const uc = apply(c.r, pin.axis);
  const twist = mul(cross(ua, uc), SCALE);
  if (pin.type === 'hinge') return [...gap, ...twist];
  const va = apply(a.r, pin.side);
  const vc = apply(c.r, pin.side);
  const across = sub(gap, mul(ua, dot(gap, ua)));
  return [...across, ...twist, SCALE * dot(cross(va, vc), ua)];
}

// Which unknowns a link has: one for a joint, six for a free machine.
const freedoms = (link) => (link.type === 'free' ? 6 : link.type === 'frame' ? 0 : 1);

function chainOf(b, index) {
  const chain = [];
  for (let k = index; k > 0; k = b.links[k].parent) chain.push(k);
  return chain;
}

// Loops that share links are solved together.
function loopGroups(b) {
  const groups = [];
  for (const pin of b.pinList) {
    if (pin.type === 'rope') continue;
    const up = chainOf(b, pin.a);
    const other = chainOf(b, pin.b);
    const links = new Set([...up.filter((k) => !other.includes(k)), ...other.filter((k) => !up.includes(k))]);
    const joined = groups.filter((g) => [...links].some((k) => g.links.has(k)));
    const merged = { pins: [pin], links };
    for (const g of joined) {
      merged.pins.push(...g.pins);
      g.links.forEach((k) => merged.links.add(k));
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(merged);
  }
  return groups;
}

function pack(b, links) {
  const slots = [];
  for (const k of links) for (let j = 0; j < freedoms(b.links[k]); j++) slots.push({ link: k, part: j });
  return slots;
}

function unpack(b, slots, x, fixed) {
  const q = {};
  slots.forEach(({ link, part }, i) => {
    if (b.links[link].type === 'free') {
      q[link] ??= [0, 0, 0, 0, 0, 0];
      q[link][part] = part < 3 ? x[i] : x[i] / SCALE;
    } else {
      q[link] = b.links[link].type === 'slide' ? x[i] : x[i] / SCALE;
    }
  });
  return { ...q, ...fixed };
}

function errorsAt(b, group, slots, x, fixed) {
  const poses = poseLinks(b.links, unpack(b, slots, x, fixed));
  return group.pins.flatMap((pin) => residualOf(pin, poses));
}

function jacobian(b, group, slots, x, fixed, base) {
  const h = 1e-3;
  return slots.map((_, i) => {
    const y = x.slice();
    y[i] += h;
    const e = errorsAt(b, group, slots, y, fixed);
    return e.map((v, k) => (v - base[k]) / h);
  });
}

// Rank of a set of columns by Gram-Schmidt.
function rank(columns) {
  const basis = [];
  for (const col of columns) {
    let v = col.slice();
    for (let pass = 0; pass < 2; pass++) {
      for (const e of basis) {
        const s = v.reduce((sum, x, k) => sum + x * e[k], 0);
        v = v.map((x, k) => x - s * e[k]);
      }
    }
    const size = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    if (size > 2e-3) basis.push(v.map((x) => x / size));
  }
  return basis.length;
}

// Closes the loops for a given position of the driven link. Damped least squares from the last good place.
function settle(b, group, slots, x0, fixed) {
  let x = x0.slice();
  let e = errorsAt(b, group, slots, x, fixed);
  let worst = Math.max(...e.map(Math.abs));
  let damp = 1e-3;
  for (let round = 0; round < 40 && worst > 1e-3; round++) {
    const J = jacobian(b, group, slots, x, fixed, e);
    const step = solveNormal(J, e, damp);
    const y = x.map((v, i) => v - step[i]);
    const f = errorsAt(b, group, slots, y, fixed);
    const size = (r) => r.reduce((s, v) => s + v * v, 0);
    if (size(f) < size(e)) {
      x = y;
      e = f;
      damp = Math.max(1e-8, damp / 5);
    } else {
      damp *= 8;
      if (damp > 1e4) break;
    }
    worst = Math.max(...e.map(Math.abs));
  }
  return { x, worst };
}

function solveNormal(J, e, damp) {
  const n = J.length;
  const A = J.map((a, i) => J.map((c, j) => a.reduce((s, v, k) => s + v * c[k], 0) + (i === j ? damp : 0)));
  const y = J.map((a) => a.reduce((s, v, k) => s + v * e[k], 0));
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    [y[i], y[p]] = [y[p], y[i]];
    const d = A[i][i] || 1e-12;
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / d;
      if (!f) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      y[r] -= f * y[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) y[i] -= A[i][c] * y[c];
    y[i] /= A[i][i] || 1e-12;
  }
  return y;
}

/** Counts the freedom of every linkage and runs it through its travel. */
export function tryLinkages(b) {
  b.mechanisms = [];
  for (const group of loopGroups(b)) {
    const links = [...group.links].sort((p, q) => p - q);
    const names = links.map((k) => b.links[k].id);
    const pins = group.pins.map((p) => p.id);
    const slots = pack(b, links);
    const rest = slots.map(() => 0);
    const atRest = errorsAt(b, group, slots, rest, {});
    const free = slots.length - rank(jacobian(b, group, slots, rest, {}, atRest));
    const inputs = links.filter((k) => b.driveList.some((d) => d.toLink === k));
    const report = { links, names, pins, dof: free, inputs: inputs.map((k) => b.links[k].id), travel: {} };
    b.mechanisms.push(report);
    if (free === 0) {
      b.report.warn(pins[0], `${pins.join(', ')}: ${names.join(', ')} are locked solid. ${slots.length} joint${slots.length > 1 ? 's' : ''} and pins that take away as much leave nothing free to move. ${group.pins.some((p) => p.type === 'slide')
        ? 'A slide pin also holds the angle: for an end that slides and turns, add a small link of type slide and hinge it.'
        : 'Take out a pin, use a ball instead of a hinge, or check that all axes are parallel.'}`, { rank: 42, dead: inputs.length > 0 });
      continue;
    }
    if (inputs.length && free > inputs.length) {
      b.report.warn(pins[0], `${names.join(', ')}: the linkage has ${free} ways to move and ${inputs.length} drive${inputs.length > 1 ? 's' : ''}, so ${free - inputs.length} of them flop${free - inputs.length === 1 ? 's' : ''} about loose. Add a pin, a spring or a stop if that is not what you want.`, { rank: 70 });
    }
    const probes = inputs.length ? inputs : [links[0]];
    for (const k of probes) {
      const others = Object.fromEntries(inputs.filter((x) => x !== k && free >= inputs.length).map((x) => [x, 0]));
      report.travel[b.links[k].id] = runThrough(b, group, links, k, others, pins, inputs.length > 0);
    }
  }
}

function runThrough(b, group, links, input, held, pins, driven) {
  const link = b.links[input];
  const loose = links.filter((k) => k !== input && held[k] === undefined);
  const slots = pack(b, loose);
  const slide = link.type === 'slide';
  const limits = link.reach ?? link.limits;
  const step = slide ? Math.max(1, Math.abs((limits?.[1] ?? 60) - (limits?.[0] ?? 0)) / 60) : 6;
  const [lo, hi] = limits ?? (slide ? [-60, 60] : [-360, 360]);
  const found = { from: 0, to: 0, unit: slide ? 'mm' : 'deg', full: false, others: {}, poses: [] };
  let jam = null;
  for (const way of [1, -1]) {
    const end = way > 0 ? hi : lo;
    let x = slots.map(() => 0);
    let at = 0;
    while (Math.abs(at - end) > 1e-6 && (end - at) * way > 0) {
      const next = way > 0 ? Math.min(end, at + step) : Math.max(end, at - step);
      const q = slide ? next : next * RAD;
      const solved = settle(b, group, slots, x, { ...held, [input]: q });
      const over = solved.worst < 0.4 ? limitHit(b, slots, solved.x) : null;
      if (solved.worst >= 0.4 || over) {
        jam ??= { at: next, gap: solved.worst, over, way };
        break;
      }
      x = solved.x;
      at = next;
      found.poses.push({ at, q: { ...held, ...unpack(b, slots, x, {}), [input]: q } });
    }
    if (way > 0) found.to = at; else found.from = at;
    if (!limits && !slide && Math.abs(at) >= 359) {
      found.full = true;
      break;
    }
  }
  found.links = loose.filter((k) => b.links[k].type !== 'free');
  readTravel(b, found);
  if (jam && !(limits && !driven)) found.jam = { ...jam, pins };
  link.reach = found.full ? null : [found.from, found.to];
  return found;
}

// How far the other links go while this one runs through what is left of its travel.
export function readTravel(b, travel) {
  const poses = travel.poses.filter((p) => travel.full || (p.at <= travel.to && p.at >= travel.from));
  for (const k of travel.links) {
    const values = [0, ...poses.map((p) => (b.links[k].type === 'slide' ? p.q[k] : p.q[k] / RAD))];
    travel.others[b.links[k].id] = [tidy(Math.min(...values)), tidy(Math.max(...values))];
  }
}

function limitHit(b, slots, x) {
  for (let i = 0; i < slots.length; i++) {
    const link = b.links[slots[i].link];
    if (!link.limits) continue;
    const value = link.type === 'slide' ? x[i] : x[i] / SCALE / RAD;
    if (value < link.limits[0] - 0.5 || value > link.limits[1] + 0.5) return link.id;
  }
  return null;
}

/** Said by the inspector, once it knows whether something is in the way before the linkage binds. */
export function sayJam(b, link, found) {
  const { jam } = found;
  const { pins } = jam;
  const u = found.unit === 'mm' ? ' mm' : ' degrees';
  const range = `from ${tidy(found.from)} to ${tidy(found.to)}${u}`;
  const why = jam.over
    ? `${jam.over} is at the end of its limits there`
    : `past that ${pins.length > 1 ? `the pins ${pins.join(', ')}` : pins[0]} would be pulled ${tidy(jam.gap)} mm apart`;
  b.report.warn(link.id, `${link.id}: the linkage binds at ${tidy(jam.at)}${u}. It runs ${range}; ${why}.${link.type === 'spin' && link.drives.length && !jam.over ? ' A crank that should go all the way round has to be the shortest bar of the four.' : ''}`, { rank: 43 });
}

export function listPins(b) {
  const index = (id) => b.links.findIndex((l) => l.id === id);
  b.pinList = [];
  for (const [k, pin] of b.design.pins.entries()) {
    const [a, c] = [index(pin.a), index(pin.b)];
    const id = pin.id ?? `pin_${k + 1}`;
    if (a < 0 || c < 0) {
      b.report.stop(id, `${id}: ${a < 0 ? pin.a : pin.b} is not a link of this robot.`, { rank: 13 });
      continue;
    }
    const two = Array.isArray(pin.at?.[0]);
    const p = two ? pin.at[0] : pin.at ?? [0, 0, 0];
    const p2 = two ? pin.at[1] ?? p : p;
    const axis = unit(pin.axis ?? [0, 1, 0]);
    const type = pin.type ?? 'hinge';
    const length = pin.length ?? (type === 'rope' ? Math.max(len(sub(p2, p)), 1) : 0);
    b.pinList.push({ index: b.pinList.length, id, a, b: c, type, p, p2, axis, side: anyPerpendicular(axis), length, d: pin.d ?? 8 });
  }
  b.touchList = [];
  for (const pair of b.design.touches) {
    const [a, c] = (Array.isArray(pair) ? pair : []).map(index);
    if (a >= 0 && c >= 0 && a !== c) b.touchList.push([a, c]);
  }
}

// Names of links that close at the end of an arm
const CLOSES = /grip|claw|jaw|finger|thumb|pinch|grab/i;

/**
 * The limbs of a mech: of[k] is the number of the limb link k belongs to, -1 for the trunk and for whatever two limbs have in common (a pelvis, a
 * waist). ends[n]: the last link of limb n. What turns on a limb (a wheel, a saw) and what closes at its end (a jaw) goes with it.
 * far(link): how far its metal reaches from its joint, in the units of link.at. gyros: ids of the hinges a flywheel is tilted by, no limbs.
 */
export function limbsOf(links, far, gyros = []) {
  const up = (i) => links[i].parent, none = new Set(gyros), bends = links.map((l) => (l.type === 'hinge' || l.type === 'slide') && !none.has(l.id));
  links.forEach((l, i) => { for (let k = up(i); bends[i] && k > 0; k = up(k)) if (links[k].type === 'spin') bends[i] = false; });          // flails on a drum
  const kids = links.map(() => []), over = (i) => { let k = up(i); while (k > 0 && !bends[k]) k = up(k); return Math.max(k, 0); };
  links.forEach((_, i) => { if (bends[i]) kids[over(i)].push(i); });
  const path = (i) => { const out = []; for (let k = i; k > 0; k = over(k)) if (bends[k]) out.unshift(k); return out; };
  const closes = new Set();
  for (const [i, list] of kids.entries()) {
    if (!i || !list.length || list.some((k) => kids[k].length)) continue;
    const long = len(sub(links[i].at, links[path(i)[0]].at));
    for (const k of list) if (CLOSES.test(links[k].id) || (list.length > 1 && list.every((j) => far(links[j]) < 0.3 * long))) closes.add(k);
  }
  const tips = links.map((_, i) => i).filter((i) => bends[i] && !closes.has(i) && kids[i].every((k) => closes.has(k)));
  const count = links.map(() => 0), top = new Map(), of = [], ends = [];
  for (const t of tips) for (const k of path(t)) count[k]++;
  for (const t of tips) { const first = path(t).find((k) => count[k] === 1); top.set(first, ends.length); ends.push(t); }
  links.forEach((_, i) => { const p = path(bends[i] ? i : over(i)).find((k) => top.has(k)); of.push(p === undefined ? -1 : top.get(p)); });
  return { of, ends };
}

// ---------------------------------------------------------------- speed, energy, time

// Every motor that ends up turning a link, with the gearing in between, through any number of jackshafts.
export function motorsOf(b, link, seen = new Set()) {
  if (seen.has(link)) return [];
  seen.add(link);
  const out = [];
  for (const drive of b.drives) {
    if ((drive.to !== link && !drive.both?.includes(link)) || !drive.works || drive.toItem !== undefined) continue;
    if (!['direct', 'belt', 'chain', 'gear', 'worm', 'rack', 'winch', 'servo', 'clutch', 'gearbox'].includes(drive.type)) continue;
    const add = (motor, ratio, eff, path) => out.push({ motor, ratio: ratio * drive.ratio, eff: eff * drive.eff, path: [...path, drive.index], ...(drive.ratios ? { gears: drive.ratios, half: !!drive.both } : null) });
    if (drive.from !== null) add(b.items[drive.from], 1, 1, []);
    else if (drive.fromLink >= 0) for (const m of motorsOf(b, drive.fromLink, seen)) add(m.motor, m.ratio, m.eff, m.path);
  }
  return out;
}

const RPM = 9.549;

/**
 * Runs a link up on paper: current from volts, back-EMF and resistance, held to what motor and controller take.
 * supply(motor, amps) gives the volts left at the motor when it draws that many amps.
 */
export function spinUp(motors, inertia, supply, friction = 0) {
  const live = motors.filter((m) => m.motor.spec.rpmV > 0 || TURNERS.has(m.motor.spec.group));
  if (!live.length) return null;
  const top = Math.min(...live.map((m) => idle(m, supply)));
  if (!(top > 0)) return null;
  const target = 0.9 * top;
  let w = 0;
  let t = 0;
  let peak = 0;
  let nm = 0;
  let stall = 0;
  while (w < target && t < 60) {
    let torque = -friction;
    for (const m of live) {
      const pull = pullOf(m, w, supply);
      torque += pull.nm;
      peak = Math.max(peak, pull.amps);
    }
    if (t === 0) stall = torque;
    nm = Math.max(nm, torque);
    if (torque <= 0) break;
    const dt = Math.min(0.02, Math.max(1e-4, (0.01 * target * inertia) / torque));
    w += (torque / inertia) * dt;
    t += dt;
  }
  return { rpm: top * RPM, seconds: w >= target ? t : Infinity, peakAmps: peak, stallNm: stall, nm };
}

/** A joint drive as the motor it is, seen from its flange: at its volts it runs at its speed, and its current is held. */
export function asMotor(m) {
  const s = m.motor.spec;
  if (m.motor.kind !== 'servo' || !s.torque) return m;
  const ke = (0.94 * s.volts) / (s.degPerSec * RAD);                   // V s
  return { ...m, motor: { ...m.motor, kind: 'gearmotor', spec: { ...s, rpmV: RPM / ke, maxA: s.stallA, I0: (s.dry ?? 0) / (ke * s.eff) } } };
}

// Torque at the link and amps at the motor when the link turns at w.
export function pullOf(m, w, supply) {
  const s = m.motor.spec;
  if (TURNERS.has(s.group)) return { amps: 0, nm: engineAt(m, w) };
  const kt = RPM / (s.rpmV || 1);                      // N·m per amp and volts per rad/s at the output
  const back = w * m.ratio * kt;
  const limit = Math.min(s.maxA ?? 50, m.limit ?? Infinity);
  let amps = limit;
  for (let k = 0; k < 6; k++) amps = 0.5 * (amps + Math.max(0, Math.min(limit, (supply(m.motor, amps) - back) / (s.R || 0.05))));
  const nm = Math.max(0, amps - (s.I0 ?? 0)) * kt * (s.eff ?? 0.85) * m.ratio * m.eff;
  return { amps, nm };
}

// An engine through whichever gear pulls best, with its clutch slipping as long as the wheels are slower than it can run. An oil
// motor pulls the same at any speed the pump can feed.
function engineAt({ motor, ratio, eff, gears, half }, w) {
  const { spec } = motor;
  if (spec.group === 'oilmotor') return (spec.Nm ?? ((spec.ccm * (spec.gear ?? 1)) / (2 * Math.PI)) * 0.1 * (spec.bar ?? 200)) * ratio * eff;
  const top = spec.maxRpm ?? spec.curve.at(-1)[0];
  let best = 0;
  for (const r of gears ?? [ratio]) {
    const rpm = Math.max(w * r * RPM, 1.8 * spec.idle);
    if (rpm < top) best = Math.max(best, curveAt(spec.curve, rpm) * r);
  }
  return best * eff * (half ? 0.5 : 1);
}

function curveAt(curve, rpm) {
  const k = curve.findIndex(([n]) => n >= rpm);
  if (k <= 0) return curve[k ? curve.length - 1 : 0][1];
  const [[a, p], [c, q]] = [curve[k - 1], curve[k]];
  return p + ((q - p) * (rpm - a)) / (c - a);
}

function idle(m, supply) {
  const s = m.motor.spec;
  if (TURNERS.has(s.group)) return (s.maxRpm ?? s.curve?.at(-1)[0] ?? 100) / Math.min(...(m.gears ?? [m.ratio])) / RPM;
  const volts = supply(m.motor, s.I0 ?? 1) - (s.I0 ?? 1) * (s.R ?? 0.05);
  return (volts * (s.rpmV ?? 0)) / m.ratio / RPM;
}
