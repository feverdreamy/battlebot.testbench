// How a steel hand takes hold of a thing. The thing says it itself (`hold` of its row in the store: bars, rims, edges), or its shape does:
//
//   bar     a tube, a rail, an axle, a lifting handle: from above, the fingers round it
//   magnet  plate: the lifting magnet in the palm, from outside, so that the edges stay free for the weld
//   top     whatever is no wider than the hand: from above like a brick, a wheel over its tread
//   cradle  everything larger: both hands from the sides, the fingertips under its edge
//
// A grip is worked out in the frame of the thing, so it is the same where it lies and where it goes, however it is turned on the way.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp } from './kit.js';
import { blend, block, close, POSES, round } from './pose.js';

const X = new Vector3(1, 0, 0), DOWN = new Vector3(0, 0, -1), SKIN = 0.134;     // SKIN: from the bones of the palm to its rubber
export const ALONE = 260;                                    // kg one hand lifts
const WIDE = 0.52;                                           // m a hand can span from above
export const NEEDS_HOLD = 200;                               // kg from which a row has to say where it is taken

const made = new Map();
// The fingers closed on a cross-section, worked out once for every size (to the centimetre)
function closed(key, thing, at, more) {
  if (!made.has(key)) {
    const pose = close(thing, more), open = blend(pose, POSES.spread, 0.5);
    for (const k of [2, 6, 10, 12, 14]) open[k] = pose[k];
    made.set(key, { pose, open, at });
  }
  return made.get(key);
}
const cm = (v) => Math.round(v * 100);
export const onBar = (r) => closed(`bar ${cm(r)}`, round(0.27, SKIN + r, r), [0, 0.27, SKIN + r]);
const onTop = (w, h) => closed(`top ${cm(w)} ${cm(Math.min(h, 0.9))}`, block(0.16 - w / 2, 0.16 + w / 2, SKIN, SKIN + Math.min(h, 0.9), 0.03), [0, 0.16, SKIN], { lean: [0.12, 0, -0.12], side: [0.1, -0.1] });
const onSide = (deep) => closed(`side ${cm(deep)}`, block(-1.2, 0.16 + deep, SKIN, 3, 0.03), [0, 0.16, SKIN], { lean: [0.14, 0, -0.14], side: [0.5, 0.6] });
export const FLAT = { pose: POSES.flat, open: POSES.flat, at: [0, 0.02, SKIN] };

const frame = (up, palm) => {
  const y = up.clone().normalize(), z = palm.clone().addScaledVector(y, -palm.dot(y)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z));
};
const longest = (v) => { const a = v.toArray().map(Math.abs), k = a.indexOf(Math.max(...a)); return new Vector3().setComponent(k, Math.sign(v.getComponent(k))); };
export const boxIn = (size, q) => { const m = new Matrix4().makeRotationFromQuaternion(q).elements, s = size; return new Vector3(...[0, 1, 2].map((k) => Math.abs(m[k]) * s.x + Math.abs(m[k + 4]) * s.y + Math.abs(m[k + 8]) * s.z)); };

// thing: { size: Vector3 (m, own axes), kg, kind, hold, sheet: null, or { t, side } of something folded (press.js) }   lies, goes: its turn where it lies and in its place   x: where it goes, sideways
// out: the way back out of its place (all in the frame of the bay) → [{ side: 'R' | 'L', p, q (of the hand, in the frame of the thing), hold, lean }]
export function gripOf(thing, lies, goes, { x = 0, out = new Vector3(0, 0, 1), side = 'R', face = null } = {}) {
  const { size, kg } = thing, back = lies.clone().invert(), s = [size.x, size.y, size.z], order = [0, 1, 2].sort((a, b) => s[a] - s[b]);
  const own = (k) => new Vector3().setComponent(k, 1), there = boxIn(size, goes), here = boxIn(size, lies);
  const grip = (name, sides) => ({ name, sides });
  // from the frame of the bay, where it lies, into the frame of the thing
  const put = (which, hold, at, up, palm, lean = null) => ({ side: which, hold, p: at.clone().applyQuaternion(back), q: back.clone().multiply(frame(up, palm)), lean });

  // it is in a corner, and can only be had from this side
  if (face) return grip('magnet', [put(side, FLAT, face.clone().multiplyScalar((Math.abs(face.x) * here.x + Math.abs(face.y) * here.y) / 2), DOWN, face.clone().negate())]);
  if (thing.hold?.length) return declared(thing, lies, back, side, put, grip);

  const [thin, mid, long] = order;
  if ((s[thin] < 0.06 || thing.sheet) && s[mid] > 0.24) {
    // plate, and what is folded out of one. The palm comes from outside; where it stands upright in its place, the arm comes from above
    const n0 = own(thin).applyQuaternion(lies), n = n0.z >= 0 ? own(thin) : own(thin).negate(), n1 = n.clone().applyQuaternion(goes);
    const up1 = Math.abs(n1.z) < 0.7 ? DOWN.clone() : new Vector3(side === 'R' ? -1 : 1, 0, 0), up0 = up1.applyQuaternion(goes.clone().invert()).applyQuaternion(lies);
    const flat = n.clone().applyQuaternion(lies), { sheet } = thing, open = sheet && sheet.side * n.getComponent(thin) < 0;             // open: its folded edges look at the palm
    up0.addScaledVector(flat, -up0.dot(flat));
    return grip('magnet', [put(side, FLAT, flat.clone().multiplyScalar(open ? sheet.t - s[thin] / 2 : s[thin] / 2), longest(up0), flat.clone().negate())]);
  }
  if (s[mid] < 0.24 && s[long] > 0.55) {
    const axis = own(long).applyQuaternion(lies), hold = onBar(Math.max(0.05, Math.min(s[thin], s[mid]) / 2)), across = new Vector3().crossVectors(DOWN, axis).normalize();
    if (across.y < 0) across.negate();
    const up = across.clone().multiplyScalar(0.86).addScaledVector(DOWN, 0.51), palm = across.clone().multiplyScalar(-0.51).addScaledVector(DOWN, 0.86);
    const both = s[long] > 1.4 && Math.abs(axis.x) > 0.9 && Math.abs(own(long).applyQuaternion(goes).x) > 0.9, half = clamp(s[long] * 0.28, 0.66, 0.9);
    if (both) return grip('bar', [put('R', hold, new Vector3(half, 0, 0), up, palm), put('L', hold, new Vector3(-half, 0, 0), up, palm)]);
    return grip('bar', [put(side, hold, new Vector3(), up, palm)]);
  }
  const narrow = Math.min(here.x, here.y);
  if (narrow <= WIDE && kg <= ALONE) {
    const round_ = /wheel|tyre/.test(thing.kind ?? ''), alongX = round_ ? here.x <= here.y : here.x < here.y;
    // over a wheel the fingers go inwards, so that the arm stays outside
    const up = alongX ? new Vector3(x < 0 ? 1 : -1, 0, 0) : new Vector3(0, 1, 0);
    return grip('top', [put(side, onTop(narrow, here.z), new Vector3(0, 0, here.z / 2), up, DOWN)]);
  }
  const deep = Math.min(here.z * 0.62, 0.5), z = -here.z / 2 + deep;
  return grip('cradle', ['R', 'L'].map((which) => {
    const q = which === 'R' ? 1 : -1;
    return put(which, onSide(deep), new Vector3((q * here.x) / 2, 0, z), new Vector3(0, 0.12, -1), new Vector3(-q, 0, 0), new Vector3(-q * 0.42, -0.1, 0));
  }), there);
}

// What the row says. Two bars side by side need both hands, as long as the arms have room beside each other
function declared(thing, lies, back, side, put, grip) {
  const { size, kg } = thing, list = thing.hold.map((h) => ({ ...h, p: new Vector3(...h.at).applyQuaternion(lies), a: new Vector3(...(h.along ?? [1, 0, 0])).applyQuaternion(lies) })).sort((a, b) => b.p.x - a.p.x);
  const two = list.length > 1 && list[0].p.x - list.at(-1).p.x > 0.3, sides = two ? [['R', list[0]], ['L', list.at(-1)]] : [[side, list[0]]];
  // bars in one line, and so near each other that the arms would touch: then one hand takes it, round the middle
  if (two && Math.abs(list[0].a.x) > 0.7 && list[0].p.x - list.at(-1).p.x < 0.85 && kg <= ALONE * 1.3) sides.splice(0, 2, [side, { ...list[0], p: list[0].p.clone().add(list.at(-1).p).multiplyScalar(0.5), r: Math.max(list[0].r, [size.x, size.y, size.z].sort((a, b) => a - b)[1] / 2) }]);
  const gap = two ? list[0].p.x - list.at(-1).p.x : 9;
  return grip('bar', sides.map(([which, h]) => {
    const across = new Vector3().crossVectors(DOWN, h.a).normalize(), q = which === 'R' ? 1 : -1;
    if (across.lengthSq() < 0.5) across.set(0, 1, 0);
    if (Math.abs(across.x) > 0.7 ? across.x * q > 0 : across.y < 0) across.negate();
    const up = across.clone().multiplyScalar(0.86).addScaledVector(DOWN, 0.51), palm = across.clone().multiplyScalar(-0.51).addScaledVector(DOWN, 0.86);
    return put(which, onBar(Math.max(0.02, h.r)), h.p, up, palm, gap < 1.35 ? new Vector3(-q * 0.42, 0, 0) : null);
  }));
}

// How a thing of one's own making lies on rollers or on the grate: its thinnest way up, its longest along x, turned as little as it can be.
// Bought things stand as they will stand in the machine
export function lieDown(size, goes) {
  const s = [size.x, size.y, size.z], order = [0, 1, 2].sort((a, b) => s[a] - s[b]), [thin, , long] = order;
  let best = null, least = Infinity;
  for (const a of [1, -1]) for (const b of [1, -1]) {
    const up = new Vector3().setComponent(thin, a), x = new Vector3().setComponent(long, b), q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(up, x), up)).invert();
    // the side that lies on top is the one the magnet takes: it has to be the outer one later
    const angle = q.angleTo(goes);
    if (angle < least - 1e-3) { least = angle; best = q; }
  }
  return best;
}
export { X };
