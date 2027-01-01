// What the pointer means. Everything in the hall that can be looked at is a Thing in a tree:
//
//   { id, kind, name, line, parent, box(): Box3, fine, container, stand: { az, el, fill } }
//
//   hall > robot > part > bolt        hall > bench, character, crate > part, machine, store > shelf > part, pen, rack > robot, box
//
// One rule decides what is under the pointer, for the outline, for the label and for the click, so that they always agree:
// the smallest thing under the pointer that is big enough in the picture to be hit on purpose, but nothing out of the inside of
// a container that is itself still small in the picture. From across the hall a click means the robot, in front of it the part.
import { Vector3 } from 'three';

export const SEEN = {
  least: 24,        // pixels across, for a mouse. A finger needs 44
  finger: 44,
  fine: 14,         // bolts, joints and wires, which are thin but found on purpose. A finger: 26
  fineFinger: 26,
  arrived: 0.5,     // a container that fills this much of the free picture (its width or its height) is one the camera is at
};

const corner = new Vector3();

// The rectangle a box covers in the picture, in pixels. null when part of it is behind the camera
export function pictureOf(box, camera, { width, height }) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(camera.matrixWorldInverse);
    if (corner.z > -camera.near) return null;
    corner.applyMatrix4(camera.projectionMatrix);
    const x = ((corner.x + 1) / 2) * width, y = ((1 - corner.y) / 2) * height;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, across: Math.max(x1 - x0, y1 - y0) };
}

export const lineage = (thing) => (thing ? [...lineage(thing.parent), thing] : []);

// `thing` is the smallest thing the ray has met
export function choose(thing, camera, size, { finger = false } = {}) {
  const line = lineage(thing).filter((t) => t.kind !== 'hall');
  const { free } = size, wide = free.right - free.left, high = free.bottom - free.top;
  const seen = new Map(line.map((t) => [t, pictureOf(t.box(), camera, size)]));
  for (const t of line) {
    const p = seen.get(t);
    if (t.container && p && p.width < wide * SEEN.arrived && p.height < high * SEEN.arrived) return t;
  }
  for (const t of line.toReversed()) {
    const p = seen.get(t), least = t.fine ? (finger ? SEEN.fineFinger : SEEN.fine) : finger ? SEEN.finger : SEEN.least;
    if (!p || p.across >= least) return t;
  }
  return line[0] ?? null;
}

// Among the parts of one robot, or the parts on one shelf, a click takes nobody further away: whoever is nearer to a part than its
// own picture needs only chooses it. To anything else one always goes
export function worthGoing(thing, chosen, eye, camera) {
  const robot = (t) => lineage(t).find((up) => up.kind === 'robot' || up.kind === 'shelf');
  if (!chosen || !robot(thing) || robot(thing) !== robot(chosen)) return true;
  const want = { box: thing.box(), ...thing.stand }, middle = want.box.getCenter(new Vector3()), p = pictureOf(want.box, camera, eye.size);
  if (!p) return false;
  return eye.goal.at.distanceTo(middle) > eye.frame(want).far * 1.15;
}

// Back: one step out in the tree. The camera moves only when that is a step away from where it is
export function stepOut(chosen, eye) {
  const out = chosen?.parent && chosen.parent.kind !== 'hall' ? chosen.parent : null;
  if (!out) return { chosen: null, fly: 'home' };
  const middle = out.box().getCenter(new Vector3()), wanted = eye.frame({ box: out.box(), ...out.stand, az: eye.goal.az, el: eye.goal.el });
  const nearer = eye.goal.at.distanceTo(middle) < wanted.far * 0.9;
  return { chosen: out, fly: nearer ? { box: out.box(), fill: out.stand?.fill } : null };
}
