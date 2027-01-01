// The camera while one is in the yard. It writes into the camera of the house after the house has done so (yard.js, update), and gives it
// back when the yard closes. A place is [eye, at, height of the picture].
//
// It has the same words for the hand as the camera of the house (house/camera.js), so that house/hands.js moves both: hold turn slide zoom fly. One
// goes round whatever one has taken hold of, slides it along, goes towards what is under the pointer, and flies. What is as large as a container is
// solid: the camera leans against it and never goes in, and further round it is as far away again as it was.
import { Box3, Vector3 } from 'three';
import { axes, FEEL, pushOut } from '../house/camera.js';
import { clamp, mix } from './kit.js';
import { BAYS, BETWEEN, BOX, COLUMNS, FLOOR, GANTRY, HALL, STORE } from './plan.js';

const bay = (k, eye, at, fov) => {                            // seen from the frame of a bay
  const { machine: [x, y], out } = BAYS[k], put = ([a, b, c]) => [x + a * out, y + b, c + FLOOR];
  return { eye: put(eye), at: put(at), fov };
};

export const VIEWS = {
  shop: { eye: [3.1, -10.4, 2.35], at: [3.1, 6, 2.25], fov: 40 },
  yard: { name: 'The yard', eye: [3.1, -4.6, 5.1], at: [3.1, 14, 1.9], fov: 52 },
  high: { name: 'From above', eye: [2.45, 0.4, 8.2], at: [2.45, 12.2, 0.2], fov: 58 },
  bay0: { name: 'Left bay', ...bay(0, [-3.6, -8.6, 3.4], [2.2, 1.2, 1.5], 50) },
  bay1: { name: 'Right bay', ...bay(1, [-3.6, -8.6, 3.4], [2.2, 1.2, 1.5], 50) },
  crew0: { name: 'Over their shoulder', ...bay(0, [-3.5, -7.0, 2.2], [-0.6, -2.0, 1.35], 38) },
  hand0: { name: 'A hand at work', ...bay(0, [-3.4, -3.5, 2.3], [0.5, 0.2, 1.05], 36) },
  donor0: { name: 'An old car, taken apart', ...bay(0, [7.4, -7.4, 2.9], [10.9, -2.4, 0.8], 46) },
  machines0: { name: 'Saw and burner', ...bay(0, [3.4, -4.9, 2.5], [8.0, 0.6, 0.8], 46) },
  front0: { name: 'The machine from ahead', ...bay(0, [0.5, -5.4, 2.5], [0.2, 0.2, 1.0], 48) },
  donors: { name: 'Donors', eye: [23.6, -12.5, 1.7], at: [28.4, 6, 1.1], fov: 42 },
  store: { name: 'The store', eye: [-17.8, 2.4, 1.5], at: [-24.6, 14, 1.9], fov: 48 },
  hall: { name: 'The whole hall', eye: [-13.5, -9, 9.5], at: [5, 26, 2.2], fov: 50 },
  box: { name: 'The box', eye: [-6.6, 20.4, 2.1], at: [3.4, 30.6, 2.7], fov: 54 },
  inside: { name: 'In the box', eye: [BOX.at[0] - 9.6, BOX.at[1] - 9.4, 1.5], at: [BOX.at[0] + 3, BOX.at[1] + 3, 1.6], fov: 50 },
};

const ROOM = new Box3(new Vector3(-30, -21, FLOOR + 0.12), new Vector3(35, 66, 13)), SKIN = 0.16, SETTLE = 18;
const block = (x, y, z, w, d, h) => new Box3(new Vector3(x - w / 2, y - d / 2, FLOOR + z), new Vector3(x + w / 2, y + d / 2, FLOOR + z + h));
// What always stands there and is too large to look through. When it comes between the camera and what one turns round, the camera is in front of it
const WALLS = [
  block(BETWEEN.x, (BETWEEN.y[0] + BETWEEN.y[1]) / 2, 0, 2.5, BETWEEN.y[1] - BETWEEN.y[0] + 6.1, 2.6 * BETWEEN.high),
  ...STORE.y.map((y) => block(STORE.x, y, 0, 2.5, 6.1, 5.2)), ...STORE.right.y.map((y) => block(STORE.right.x, y, 0, 2.5, 6.1, 5.2)),
];
// And what one can look past, but not go through: the posts of the hall and of the cranes, the control stands, the presses
const THINGS = [
  ...COLUMNS.flatMap((y) => [-1, 1].map((q) => block(HALL.mid + q * HALL.nave, y, 0, 1.1, 0.5, HALL.beam))),
  ...BAYS.flatMap(({ machine: [x, y], out }) => [
    ...[GANTRY.inner, (GANTRY.inner + GANTRY.outer) / 2 + 0.6, GANTRY.outer].flatMap((o) => [-1, 1].map((q) => block(x + o * out, y + (q * GANTRY.span) / 2, 0, 0.4, 0.4, GANTRY.z - 0.9))),
    block(x - 2.3 * out, y - 5.35, 0, 1.9, 1.6, 1.04), block(x + 11.45 * out, y + 3.8, 0, 2.1, 3.1, 4.9),
  ]),
];

// The places from which one watches a bay, in its own frame (plan.js): x outwards from the machine, y away from the house. fov: what has to be seen
// from top to bottom of the free part of the picture (page/system/hall.js puts it there). To the person and to the hands one is told where they are
export const POSTS = {
  bay: { eye: [1.6, -9.2, 2.9], at: [-1.7, -3.0, 1.1], fov: 48 },
  back: { eye: [1.5, 5.5, 3.2], at: [-1.2, -4.0, 1.0], fov: 50 },
  above: { eye: [0, -5.0, 6.6], at: [0, -0.7, 0.5], fov: 50 },
  hands: { eye: [1.7, -4.3, 0.7], at: [0, 0, -0.1], fov: 42 },              // from the hand
  person: { eye: [1.4, 2.05, 0.5], at: [0, 0, 0.06], fov: 40 },             // from them, while they are at the control stand
};
export const post = (k, { eye, at, fov }, from) => {
  const { machine: [x, y], out } = BAYS[k], put = ([a, b, c]) => (from ? [from.x + a * out, from.y + b, from.z + c] : [x + a * out, y + b, c + FLOOR]);
  return { eye: put(eye), at: put(at), fov };
};

// How far along `way` (a unit vector) one gets from a point before one stands against something. Whatever the point itself is in, or lies on, does
// not count on the way out of it, but into it there is no way
const across = new Box3();
function reach(from, way, long, solids) {
  let most = Math.max(0, long);
  const slab = (box) => {                                              // → [in, out] along the way
    let a = -Infinity, b = Infinity;
    for (const k of ['x', 'y', 'z']) {
      if (Math.abs(way[k]) < 1e-9) { if (from[k] < box.min[k] || from[k] > box.max[k]) return null; continue; }
      const p = (box.min[k] - from[k]) / way[k], q = (box.max[k] - from[k]) / way[k];
      a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
    }
    return a < b ? [a, b] : null;
  };
  for (const box of solids) {
    across.copy(box).expandByScalar(SKIN);
    const seen = slab(across);
    if (!seen || seen[1] <= 0 || seen[0] >= most) continue;
    if (seen[0] > 0) { most = seen[0]; continue; }
    const deep = slab(across.copy(box).expandByScalar(-0.02));          // it begins on this one: fine, as long as the way does not lead into it
    if (deep && deep[1] > 0 && !across.containsPoint(from)) most = 0;
  }
  return Math.max(0, most);
}

export class YardEye {
  constructor(camera, rooms = () => []) {
    Object.assign(this, { camera, rooms, flight: null, on: false, taken: false, onTaken: null, whom: null, goal: null, spare: 1, size: { width: 1600, height: 900 } });
    this.eye = new Vector3(...VIEWS.shop.eye); this.at = new Vector3(...VIEWS.shop.at); this.fov = VIEWS.shop.fov;
  }

  get walls() { return [...WALLS, ...this.rooms()]; }
  get solids() { return [...this.walls, ...THINGS]; }

  // who has given the camera away gets it from here: a flight, or at once
  go(view, { cut = false, seconds } = {}) {
    const v = typeof view === 'string' ? VIEWS[view] : view, eye = new Vector3(...v.eye), at = new Vector3(...v.at);
    this.taken = false; this.whom = null; this.goal = null; this.spare = 1;
    if (cut) { this.eye.copy(eye); this.at.copy(at); this.fov = v.fov; this.flight = null; return; }
    const far = this.eye.distanceTo(eye);
    this.flight = { k: 0, seconds: seconds ?? clamp(0.8 + far * 0.08, 0.9, 3.2), eye0: this.eye.clone(), at0: this.at.clone(), fov0: this.fov, eye, at, fov: v.fov, hop: far > 9 ? far * 0.08 : 0 };
    this.flight.hop = this.over(this.flight);
  }

  // Both ends are free. In between it may have to rise over the containers
  over(f) {
    const { solids } = this, p = new Vector3(), least = f.hop;
    const free = (hop) => { for (let e = 0.05; e < 1; e += 0.05) { p.lerpVectors(f.eye0, f.eye, e); p.z += Math.sin(e * Math.PI) * hop; if (solids.some((s) => s.containsPoint(p))) return false; } return true; };
    return [least, 1.5, 3, 4.5, 6.5].find((hop) => hop >= least && free(hop)) ?? least;
  }

  // as the camera of the house stands now
  from(camera) {
    this.eye.copy(camera.position); this.fov = camera.fov; this.goal = null; this.whom = null;
    const ahead = camera.getWorldDirection(new Vector3()), far = Math.max(2, (2 - camera.position.y) / Math.max(ahead.y, 0.05));
    this.at.copy(camera.position).addScaledVector(ahead, far);
  }

  // Goes along with somebody or something: () → Vector3 | null
  follow(whom) { this.whom = whom; this.last = whom?.()?.clone() ?? null; }

  get moves() { return !!(this.flight || this.goal); }

  tick(dt) {
    if (this.whom) this.goAlong(dt);
    const f = this.flight, { goal } = this;
    if (f) {
      f.k = Math.min(1, f.k + dt / f.seconds);
      const e = f.k ** 3 * (f.k * (f.k * 6 - 15) + 10);
      this.eye.lerpVectors(f.eye0, f.eye, e); this.eye.z += Math.sin(e * Math.PI) * f.hop;
      this.at.lerpVectors(f.at0, f.at, e); this.fov = mix(f.fov0, f.fov, e);
      if (f.k >= 1) this.flight = null;
    } else if (goal) {                                                  // the picture comes after the hand, a moment behind
      const left = this.eye.distanceTo(goal.eye), k = 1 - Math.exp((-dt * SETTLE) / (1 + left * 0.5)), was = this.eye.clone();
      this.eye.lerp(goal.eye, k); this.at.lerp(goal.at, k);
      // round the corner of a container, not through it, unless there is no other way
      const through = this.eye.clone();
      if (left > 0.01 && this.keepOut(this.eye).distanceTo(goal.eye) > was.distanceTo(goal.eye) - left * k * 0.2) this.eye.copy(through);
      if (this.eye.distanceTo(goal.eye) + this.at.distanceTo(goal.at) < 2e-4) { this.eye.copy(goal.eye); this.at.copy(goal.at); this.goal = null; }
    }
  }

  goAlong(dt) {
    const at = this.whom();
    if (!at) return;
    this.last ??= at.clone();
    const step = at.clone().sub(this.last).multiplyScalar(1 - Math.exp(-dt * 2.4));      // a little behind, so that no jerk of theirs shakes the picture
    if (step.length() < 1e-5) return;
    this.last.add(step);
    const { flight: f, goal } = this;
    for (const p of f ? [f.eye0, f.at0, f.eye, f.at] : goal ? [this.eye, this.at, goal.eye, goal.at] : [this.eye, this.at]) p.add(step);
    if (!f) this.keepOut(goal ? goal.eye : this.eye);
  }

  apply(camera) {
    camera.position.copy(this.eye); camera.up.set(0, 0, 1); camera.lookAt(this.at);
    camera.fov = this.fov; camera.near = 0.1; camera.far = 190;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  // ---- by hand, as Viewpoint in house/camera.js has it

  get focal() { return this.size.height / 2 / Math.tan((this.fov * Math.PI) / 360); }
  get near() { return this.eye.distanceTo(this.at); }

  // Taking hold of the picture stops it where it is seen
  hold() { this.flight = null; this.goal = null; }

  take(how) {
    if (this.flight) this.hold();
    if (how === 'slide' || how === 'fly') this.whom = null;             // round somebody and towards them one still goes along with them
    if (how !== 'turn') this.spare = 1;
    this.goal ??= { eye: this.eye.clone(), at: this.at.clone() };
    this.taken = true;
    this.onTaken?.(how);
    const { eye, at } = this.goal, back = eye.clone().sub(at), far = Math.max(back.length(), 1e-3);
    return { goal: this.goal, far, az: Math.atan2(back.x, -back.y), el: Math.asin(clamp(back.z / far, -1, 1)) };
  }

  // Round the pivot, which keeps its place in the picture. Where something is in the way the camera comes nearer to it and leans against that
  turn(dx, dy, pivot = this.at) {
    const parts = Math.min(60, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 12));          // a quick hand moves far between two pictures: it goes round what is in the way all the same
    if (parts > 1) { const round = pivot.clone(); for (let k = 0; k < parts; k++) this.turn(dx / parts, dy / parts, round); return; }
    const { goal, far, az, el } = this.take('turn'), stick = goal.eye.clone().sub(pivot), from = axes(az, el), { walls } = this;
    const now = stick.length(), long = now * this.spare, side = az - dx * FEEL.turn, high = clamp(el + dy * FEEL.tilt, FEEL.lookUp, FEEL.lookDown), way = new Vector3();
    // where there is no room at all it goes on along the wall, or stays
    for (const [a, e] of [[side, high], [side, el], [az, high]]) {
      const to = axes(a, e);
      if (now > 1e-3) {
        way.set(0, 0, 0);
        for (const key of ['right', 'up', 'back']) way.addScaledVector(to[key], stick.dot(from[key]) / now);
        // past a post one goes on this side of it
        let there = reach(pivot, way, long, walls);
        const end = pivot.clone().addScaledVector(way, there), post = THINGS.filter((box) => across.copy(box).expandByScalar(SKIN).containsPoint(end));
        if (post.length) there = reach(pivot, way, there, post);
        if (there < Math.min(0.35, now * 0.5)) continue;
        const next = this.keepOut(end.copy(pivot).addScaledVector(way, there));
        if (this.solids.some((box) => box.containsPoint(next))) continue;
        this.spare = long / there;
        goal.eye.copy(next);
      }
      goal.at.copy(goal.eye).addScaledVector(to.back, -far);
      return;
    }
  }

  // Round what one turns when nothing near has been taken hold of: what is looked at, or what stands before it
  get middle() { const way = this.at.clone().sub(this.eye), far = way.length(); return this.eye.clone().addScaledVector(way.divideScalar(far), reach(this.eye, way, Math.min(far, 14), this.walls)); }

  slide(point, from, to) {
    const { goal, az, el } = this.take('slide'), { right, up, back } = axes(az, el), deep = Math.max(goal.eye.clone().sub(point).dot(back), 0.3), k = deep / this.focal;
    this.carry(goal.eye, right.multiplyScalar((from.x - to.x) * k).addScaledVector(up, (to.y - from.y) * k));
    goal.at.copy(goal.eye).addScaledVector(back, -deep);
  }

  // Towards a point, or away from it until something is in the way
  zoom(factor, point) {
    const { goal, far, az, el } = this.take('zoom'), { back } = axes(az, el), way = goal.eye.clone().sub(point), long = way.length();
    if (long < 1e-6) return;
    way.divideScalar(long);
    const want = factor < 1 ? Math.max(long * factor, Math.min(long, 0.25)) : Math.min(Math.max(long, 0.25) * factor, 70);
    if (want > long) goal.eye.addScaledVector(way, reach(goal.eye, way, want - long, this.walls)); else goal.eye.addScaledVector(way, want - long);
    this.keepOut(goal.eye);
    const deep = goal.eye.clone().sub(point).dot(back);
    goal.at.copy(goal.eye).addScaledVector(back, -(deep > 0.2 ? deep : far));
  }

  // Forward is where the camera looks, but level with the floor; up is up
  fly({ x = 0, y = 0, z = 0 }, dt, near = 2, faster = false) {
    const { goal, far, az, el } = this.take('fly'), pace = clamp(near * 0.75, 0.5, 6) * (faster ? 3 : 1) * dt, { right, back } = axes(az, el);
    this.carry(goal.eye, right.multiplyScalar(x * pace).addScaledVector(new Vector3(-Math.sin(az), Math.cos(az), 0), y * pace).add(new Vector3(0, 0, z * pace)));
    goal.at.copy(goal.eye).addScaledVector(back, -far);
  }

  // As far as it can go that way; where something stands in the way, along it
  carry(at, by) {
    const n = Math.min(80, Math.ceil(by.length() / 0.5) || 1);
    by.divideScalar(n);
    const { solids } = this, was = new Vector3();
    for (let k = 0; k < n; k++) {
      was.copy(at); this.keepOut(at.add(by));
      if (solids.some((box) => box.containsPoint(at))) return at.copy(was);               // wedged between two things: no further that way
    }
    return at;
  }

  // The nearest place that is in the hall and in nothing solid
  keepOut(at) {
    const { solids } = this;
    ROOM.clampPoint(at, at);
    for (let again = 0; again < 6; again++) {
      let moved = false;
      for (const box of solids) if (across.copy(box).expandByScalar(SKIN - FEEL.skin).containsPoint(at)) moved = pushOut(at, { box: across }) || moved;
      if (!moved) break;
      ROOM.clampPoint(at, at);
    }
    return at;
  }
}
