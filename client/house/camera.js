// The camera. One camera, owned by the person who watches (from r3/page; eye.js adds what a house of rooms needs).
//
//   const eye = new Viewpoint(threeCamera, { bounds: Box3, solids: [{ box: Box3, turn: radians }], home: { box, az, el } })
//   eye.resize(width, height, free)        free: the part of the window that no sheet covers, { left, top, right, bottom } in pixels
//   eye.turn(dx, dy, pivot)                pixels dragged; pivot: a point of the hall that keeps its place in the picture
//   eye.slide(point, from, to)             the point that was taken hold of stays under the pointer
//   eye.zoom(factor, point)                towards (or away from) a point; it keeps its place in the picture
//   eye.fly({ x, y, z }, dt, near)         sideways, forward, up; -1..1 each. near: metres to what is in front
//   eye.go({ box, az, el, fill }, { cut }) flies until the box fills that much of the free picture. Without az and el the direction is kept
//   eye.goBackTo(place)                    to a picture one has had before (eye.place gives it)
//   eye.goHome()                           the whole hall, always the same picture
//   eye.follow(() => Vector3 | null)       goes along with somebody. Turning and zooming keep it, sliding and flying end it
//   eye.tick(dt) → true while anything moves
//   eye.onTaken = (how) => {}              the person has moved the camera with their own hand
//
// Nothing else in the page may write to the three.js camera. Whatever wants another picture asks for it with go(), and only
// what the person clicked, or the mode in which the camera finds its own shots, may ask.
// Metres, Z up. az 0 looks from the front (towards +Y), el is how far the camera looks down.
import { Box3, MathUtils, Vector3 } from 'three';

export const FEEL = {
  fov: 34,              // degrees from top to bottom, never changed while one looks
  turn: 0.005,          // radians for every pixel dragged sideways, the same in the hall and in the box
  tilt: 0.004,          // and up or down
  notch: 0.0014,        // zoom: exp(deltaY * notch), so a notch of 100 is 13 % nearer
  nearest: 0.07,        // metres to the surface under the pointer: a solder joint of 3 mm fills 8 % of the picture
  lookUp: -0.6, lookDown: 1.5,       // el stays between these
  settle: 18,           // how quickly the picture catches up with the hand, per second
  skin: 0.03,           // metres kept to benches, machines and shelves
  fly: [0.2, 4.5],      // m/s, slowest and fastest
  wayHome: 0.2,         // when there is no room left to back away, each notch goes this much of the way to the whole hall
};

const TAU = Math.PI * 2;
const clamp = MathUtils.clamp;
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
export const shortest = (from, to) => from + ((((to - from) % TAU) + TAU * 1.5) % TAU) - Math.PI;

// The three directions of the picture for an az and an el. `back` points from the scene to the camera
export function axes(az, el) {
  const back = new Vector3(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
  const right = new Vector3(Math.cos(az), Math.sin(az), 0);
  return { back, right, up: new Vector3().crossVectors(back, right) };
}

export class Viewpoint {
  constructor(camera, { bounds, solids = [], home }) {
    Object.assign(this, { camera, bounds, solids, home, still: false, onTaken: () => {} });
    camera.up.set(0, 0, 1);
    this.size = { width: 1600, height: 900, free: { left: 0, top: 0, right: 1600, bottom: 900 } };
    this.goal = { at: new Vector3(0, -4, 2), az: 0, el: 0.3 };         // where the hand has put it
    this.now = { at: this.goal.at.clone(), az: 0, el: 0.3 };           // what is on the screen, a moment behind
    this.shift = { x: 0, y: 0 };                                       // the middle of the free part, from the middle of the window
    this.flight = null;
    this.whom = null;
  }

  // ---- the window

  resize(width, height, free) {
    this.size = { width, height, free };
    // An upright window sees 30 degrees from side to side, or everything would have to be looked at from the street
    this.camera.fov = Math.max(FEEL.fov, 2 * MathUtils.radToDeg(Math.atan((Math.tan(MathUtils.degToRad(15)) * height) / width)));
    this.dirty = true;
  }

  get focal() { return this.size.height / 2 / Math.tan(MathUtils.degToRad(this.camera.fov / 2)); }

  // ---- the hand

  // Taking hold of the picture stops it where it is seen, so that the point under the pointer is the one that stays there
  hold() {
    this.flight = null;
    Object.assign(this.goal, { at: this.now.at.clone(), az: this.now.az, el: this.now.el });
  }

  taken(how) {
    if (this.flight) this.hold();             // a flight stops where it is, it does not finish first
    if (this.whom && (how === 'slide' || how === 'fly')) this.follow(null);
    this.dirty = true;
    this.onTaken(how);
  }

  // The camera goes round the pivot like something fixed to a stick, so that the pivot does not move in the picture
  turn(dx, dy, pivot) {
    this.taken('turn');
    const { goal } = this;
    const el = clamp(goal.el + dy * FEEL.tilt, FEEL.lookUp, FEEL.lookDown);
    const round = (tilt) => {
      const az = goal.az - dx * FEEL.turn, from = axes(goal.az, goal.el), to = axes(az, tilt);
      const stick = goal.at.clone().sub(pivot), at = pivot.clone();
      for (const key of ['right', 'up', 'back']) at.addScaledVector(to[key], stick.dot(from[key]));
      return { at, az, el: tilt };
    };
    // Under the bench or into the floor there is no way: then it only goes sideways, and if that is blocked too it slides along
    const free = [round(el), round(goal.el)].find((next) => this.keepOut(next.at).distanceTo(next.at) < 1e-6);
    const next = free ?? round(goal.el);
    next.at = this.keepOut(next.at);
    Object.assign(goal, next);
  }

  slide(point, from, to) {
    this.taken('slide');
    const { goal } = this, { right, up, back } = axes(goal.az, goal.el);
    const deep = Math.max(goal.at.clone().sub(point).dot(back), FEEL.nearest);
    const k = deep / this.focal;
    goal.at = this.keepOut(goal.at.clone().addScaledVector(right, (from.x - to.x) * k).addScaledVector(up, (to.y - from.y) * k));
  }

  zoom(factor, point) {
    this.taken('zoom');
    const { goal } = this, way = point.clone().sub(goal.at), far = way.length();
    if (far < 1e-6) return;
    const want = factor < 1 ? Math.max(far * factor, Math.min(far, FEEL.nearest)) : Math.max(far, FEEL.nearest) * factor;
    const next = goal.at.clone().addScaledVector(way, 1 - want / far), kept = this.keepOut(next);
    const blocked = kept.distanceTo(next) > Math.abs(far - want) * 0.3;
    if (factor > 1 && blocked) this.towardsHome(factor);
    else goal.at = kept;
  }

  // Backing away ends at the picture of the whole hall and never at a wall
  towardsHome(factor) {
    const { goal } = this, home = this.frame(this.home), k = clamp(Math.log(factor) / 0.14, 0.2, 2) * FEEL.wayHome;
    goal.at = this.keepOut(goal.at.clone().lerp(home.at, Math.min(k, 1)));
    goal.az = mix(goal.az, shortest(goal.az, home.az), Math.min(k, 1));
    goal.el = mix(goal.el, home.el, Math.min(k, 1));
  }

  // Forward is where the camera looks, but level with the floor; up is up
  fly({ x = 0, y = 0, z = 0 }, dt, near = 2, faster = false) {
    this.taken('fly');
    const { goal } = this, pace = clamp(near * 0.9, ...FEEL.fly) * (faster ? 3 : 1) * dt;
    const ahead = new Vector3(-Math.sin(goal.az), Math.cos(goal.az), 0), { right } = axes(goal.az, 0);
    goal.at = this.keepOut(goal.at.clone().addScaledVector(right, x * pace).addScaledVector(ahead, y * pace).add(new Vector3(0, 0, z * pace)));
  }

  // ---- going somewhere

  // Where the camera has to be for a box to fill `fill` of the free part of the window, seen from az and el
  frame({ box, az = this.goal.az, el = this.goal.el, fill = 0.8 }) {
    const { width, height, free } = this.size, target = box.getCenter(new Vector3()), { back, right, up } = axes(az, el), { focal } = this;
    const wide = Math.max(free.right - free.left, 80) * fill / 2, high = Math.max(free.bottom - free.top, 80) * fill / 2;
    let far = FEEL.nearest * 2;
    for (let i = 0; i < 8; i++) {
      const p = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(target);
      far = Math.max(far, (Math.abs(p.dot(right)) * focal) / wide + p.dot(back), (Math.abs(p.dot(up)) * focal) / high + p.dot(back));
    }
    // the middle of the free part is not the middle of the window
    const off = { x: (free.left + free.right) / 2 - width / 2, y: (free.top + free.bottom) / 2 - height / 2 };
    const at = target.clone().addScaledVector(back, far).addScaledVector(right, (-off.x * far) / focal).addScaledVector(up, (off.y * far) / focal);
    return { at, az, el, far };
  }

  // A direction from which nothing big stands in the way, as near as possible to the wanted one
  clearView(want) {
    const tries = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3, Math.PI];
    const middle = want.box.getCenter(new Vector3());
    for (const lift of [0, 0.25, 0.5]) {
      for (const aside of tries) {
        const seen = this.frame({ ...want, az: (want.az ?? this.goal.az) + aside, el: clamp((want.el ?? this.goal.el) + lift, 0.05, 1.35) });
        if (this.keepOut(seen.at).distanceTo(seen.at) < 0.02 && !this.blocked(seen.at, middle, want.box)) return seen;
      }
    }
    const seen = this.frame(want);
    return { ...seen, at: this.keepOut(seen.at) };
  }

  go(want, how) { this.glide(this.clearView(want), want.box.getCenter(new Vector3()), how); }

  // Back to a picture one has had before: place as it was read from `place`
  goBackTo([x, y, z, az, el], how) {
    const at = new Vector3(x, y, z);
    this.glide({ at: this.keepOut(at), az, el }, at.clone().addScaledVector(axes(az, el).back, -2), how);
  }

  glide(to, middle, { cut = false, seconds } = {}) {
    const from = { at: this.now.at.clone(), az: this.now.az, el: this.now.el };
    // A place that is not a number is none: nobody goes there, and nobody comes from there
    if (!there(to)) { console.warn('the camera was sent to a place that is none'); return; }
    if (!there(from)) { cut = true; from.az = to.az; }
    to.az = shortest(from.az, to.az);
    Object.assign(this.goal, { at: to.at.clone(), az: to.az, el: to.el });
    this.dirty = true;
    if (cut || this.still) {
      this.flight = null;
      Object.assign(this.now, { at: to.at.clone(), az: to.az, el: to.el });
      return;
    }
    const long = from.at.distanceTo(to.at);
    const reach = Math.max(from.at.distanceTo(middle), 0.05);
    this.flight = { from: { ...from, far: reach }, to: { ...to, far: Math.max(to.at.distanceTo(middle), 0.05) }, age: 0, seconds: seconds ?? clamp(0.55 + long * 0.12, 0.6, 1.5), hop: 0 };
    this.flight.hop = [0, 0.3, 0.7, 1.2, 2].find((hop) => this.clearFlight(hop)) ?? 0;
  }

  goHome(how) { this.go(this.home, how); }
  // a flight that has just begun is over
  finish() { if (this.flight) { this.flight.age = this.flight.seconds; this.tick(0); } }

  // Both ends are free. In between it may have to rise over a bench or a machine
  clearFlight(hop) {
    for (let k = 0.1; k < 0.95; k += 0.1) {
      const at = this.along(k, hop).at;
      if (this.keepOut(at).distanceTo(at) > 0.01) return false;
    }
    return true;
  }

  along(k, hop = this.flight.hop) {
    const { from, to } = this.flight, e = ease(k);
    // near things pass at the same speed as far ones when the distance changes by the same factor every moment
    const s = Math.abs(from.far - to.far) < 1e-3 ? e : (Math.exp(mix(Math.log(from.far), Math.log(to.far), e)) - from.far) / (to.far - from.far);
    const at = from.at.clone().lerp(to.at, clamp(s, 0, 1));
    at.z += Math.sin(Math.PI * e) * hop;
    return { at, az: mix(from.az, to.az, e), el: mix(from.el, to.el, e) };
  }

  // ---- somebody to go along with

  follow(whom) {
    this.whom = whom;
    this.last = whom?.()?.clone() ?? null;
  }

  goAlong(dt) {
    const at = this.whom();
    if (!at) return false;
    this.last ??= at.clone();
    const step = at.clone().sub(this.last).multiplyScalar(1 - Math.exp(-dt * 3));       // a little behind, so that no step of theirs shakes the picture
    if (step.length() < 1e-5) return false;
    this.last.add(step);
    this.goal.at = this.keepOut(this.goal.at.clone().add(step));
    if (this.flight) for (const end of ['from', 'to']) this.flight[end].at.add(step);
    else this.now.at.add(step);
    return true;
  }

  // ---- where it may not be

  // The nearest place that is inside the hall and outside of everything that stands in it
  keepOut(point) {
    const at = this.bounds.clampPoint(point, new Vector3());
    for (let again = 0; again < 3; again++) {
      let moved = false;
      for (const solid of this.solids) moved = pushOut(at, solid) || moved;
      if (!moved) break;
      this.bounds.clampPoint(at, at);
    }
    return at;
  }

  blocked(from, to, own) {
    const ray = to.clone().sub(from), step = new Vector3();
    for (let k = 0.04; k < 1; k += 0.04) {
      step.copy(from).addScaledVector(ray, k);
      if (own.distanceToPoint(step) < 0.02) return false;
      if (this.solids.some((solid) => inside(step, solid, 0))) return true;
    }
    return false;
  }

  // ---- every frame

  tick(dt) {
    let moves = !!this.dirty;
    this.dirty = false;
    if (this.whom) moves = this.goAlong(dt) || moves;
    if (this.flight) {
      this.flight.age += dt;
      const k = Math.min(this.flight.age / this.flight.seconds, 1);
      Object.assign(this.now, this.along(k));
      if (k === 1) this.flight = null;
      moves = true;
    } else {
      const { now, goal } = this, k = this.still ? 1 : 1 - Math.exp(-dt * FEEL.settle);
      if (now.at.distanceTo(goal.at) + Math.abs(now.az - goal.az) + Math.abs(now.el - goal.el) > 1e-5) {
        now.at.lerp(goal.at, k);
        now.az = mix(now.az, goal.az, k);
        now.el = mix(now.el, goal.el, k);
        moves = true;
      }
    }
    if (moves) this.apply();
    return moves;
  }

  apply(near = this.near ?? 0.4) {
    const { camera, now, size: { width, height } } = this, { back } = axes(now.az, now.el);
    camera.position.copy(now.at);
    camera.lookAt(now.at.clone().sub(back));
    camera.aspect = width / height;
    camera.near = clamp(near * 0.1, 0.003, 0.05);          // as near as the nearest thing asks for, no nearer: far things would flicker
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // For the tests and for remembering a place: [x, y, z, az, el]
  get place() { return [...this.goal.at.toArray(), this.goal.az, this.goal.el]; }
  set place([x, y, z, az, el]) {
    this.flight = null;
    for (const state of [this.goal, this.now]) Object.assign(state, { at: this.keepOut(new Vector3(x, y, z)), az, el });
    this.dirty = true;
  }
}

const there = ({ at, az, el }) => Number.isFinite(at.x + at.y + at.z + az + el);
function local(point, { box, turn = 0 }) {
  const middle = box.getCenter(new Vector3()), p = point.clone().sub(middle), [c, s] = [Math.cos(-turn), Math.sin(-turn)];
  return new Vector3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}

function inside(point, solid, skin) {
  const p = local(point, solid), half = solid.box.getSize(new Vector3()).multiplyScalar(0.5);
  return Math.abs(p.x) < half.x + skin && Math.abs(p.y) < half.y + skin && Math.abs(p.z) < half.z + skin;
}

// Out through the nearest side
export function pushOut(point, solid) {
  if (!inside(point, solid, FEEL.skin - 1e-9)) return false;
  const p = local(point, solid), half = solid.box.getSize(new Vector3()).multiplyScalar(0.5).addScalar(FEEL.skin);
  const ways = ['x', 'y', 'z'].map((key) => ({ key, by: half[key] - Math.abs(p[key]) })).filter((way) => way.key !== 'z' || p.z > 0);
  const { key } = ways.sort((a, b) => a.by - b.by)[0];
  p[key] = Math.sign(p[key] || 1) * half[key];
  const { turn = 0, box } = solid, [c, s] = [Math.cos(turn), Math.sin(turn)];
  point.set(p.x * c - p.y * s, p.x * s + p.y * c, p.z).add(box.getCenter(new Vector3()));
  return true;
}

export const boxAt = (x, y, z, w, d, h) => new Box3(new Vector3(x - w / 2, y - d / 2, z), new Vector3(x + w / 2, y + d / 2, z + h));
