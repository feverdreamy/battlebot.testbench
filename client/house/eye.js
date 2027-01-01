// The camera of the house: the one from r3/page (camera.js) and three things more.
//   1. The lens. Close to a bench it is a wide one (36 degrees), from across the street a long one (16), so that four rooms look like
//      one tidy cabinet and a bench like a place. It depends on nothing but the distance to the house, so nothing ever jumps
//   2. Where it may be: outside, or inside one room. Never in a floor or a wall
//   4. What stands in a room is solid: over the bench one stays a hand's width above it, and one does not go into a machine
//   3. From one room to another it goes out, along the front and in again, and never through a wall
import { Box3, MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { boxAt, FEEL, pushOut, shortest, Viewpoint } from './camera.js';
import { AISLE, BENCH, W } from './plan.js';

const { smoothstep, clamp } = MathUtils, DOOR = W.y0 + 0.10, IN = 0.10;
const LENS = { near: 36, room: 34, street: 16, from: 3.6, to: 24 };
// what one cannot go into, in the metres of a room: bench, band saw, milling machine, shelf
const SOLID = [boxAt(0, 0, 0, BENCH.w, BENCH.d, BENCH.top + 0.02), boxAt(-1.72, 1.88, 0, 0.84, 0.94, 1.74), boxAt(-1.72, 3.16, 0, 0.80, 0.88, 1.40), boxAt(0.92, 4.01, 0, 1.66, 0.38, 2.0)]
  .map((box) => ({ box }));
const OVER = BENCH.top + 0.05, BEFORE = 2.4;                 // the lowest one can be above a bench; metres that count as standing at it
// does the straight line from a to b, seen from above, lead over the bench
function acrossBench(ax, ay, bx, by) {
  let from = 0, to = 1;
  for (const [a, b, half] of [[ax, bx, BENCH.w / 2], [ay, by, BENCH.d / 2]]) {
    if (Math.abs(b - a) < 1e-9) { if (Math.abs(a) > half) return false; continue; }
    const [s, t] = [(-half - a) / (b - a), (half - a) / (b - a)].sort((p, q) => p - q);
    from = Math.max(from, s); to = Math.min(to, t);
  }
  return from < to;
}
const BESIDE = 1.13, FUNNEL = 3;                             // radians one can go to the side; how fast an opening widens before the house
const FAR = { from: 7, az: 0.75, el: [0.0, 0.42], high: 2.4 };          // from outside one does not look at the back or straight down on the roof

export class Eye extends Viewpoint {
  constructor(camera = new PerspectiveCamera(LENS.near, 16 / 9, 0.03, 60), { cols = 1, rows = 1 } = {}) {
    super(camera, { bounds: new Box3(), home: null });
    Object.assign(this, { house: new Box3(), wide: 1, held: undefined });
    this.of(cols, rows);
    this.now.at.set(1, -30, 6); this.goal.at.copy(this.now.at);
  }

  // How many rooms there are, side by side and above each other. The store is one more storey
  of(cols, rows) {
    const right = W.x0 + cols * W.step[0], top = rows * W.step[1] + AISLE.high + 0.2;
    Object.assign(this, { cols, rows, roof: rows * W.step[1] + AISLE.high + 0.3 });
    this.house.set(new Vector3(W.x0 - W.t, W.y0, -W.slab), new Vector3(right, W.y1, top));
    this.bounds.set(new Vector3(-26, -48, 0.06), new Vector3(right + 26, W.y1 - IN, 22));
    this.home = { box: new Box3(new Vector3(W.x0 - W.t, W.y0, -0.34), new Vector3(right, W.y0 + 0.5, top)), az: 0, el: 0.115, fill: 0.93 };
    this.dirty = true;
  }

  resize(width, height, free) {
    this.size = { width, height, free }; this.wide = Math.min(1, width / height / 1.2);        // an upright window sees more from top to bottom
    this.dirty = true;
  }

  away(at) { return this.house.distanceToPoint(at); }

  lens(at) {
    const d = this.away(at), k = smoothstep(Math.log(Math.max(d, 0.01)), Math.log(LENS.from), Math.log(LENS.to));
    const fov = d < LENS.from ? MathUtils.lerp(LENS.near, LENS.room, d / LENS.from) : MathUtils.lerp(LENS.room, LENS.street, k);
    return 2 * MathUtils.radToDeg(Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) / this.wide));
  }

  get focal() { return this.size.height / 2 / Math.tan(MathUtils.degToRad((this.guess ?? this.lens(this.goal.at)) / 2)); }

  // The lens depends on the place and the place on the lens: a few steps are enough
  frame(want) {
    let seen = null; this.guess = this.guess ?? 30;
    for (let k = 0; k < 14; k++) { seen = super.frame(want); this.guess = (this.guess + this.lens(seen.at)) / 2; }
    this.guess = null; return seen;
  }

  // The point under the pointer stays there, although the lens changes on the way
  zoom(factor, point) {
    // from across the street backwards there is only one way: to the picture of the whole house
    if (factor > 1 && this.away(this.goal.at) > 6) { this.taken('zoom'); return this.towardsHome(factor); }
    const place = (at) => {
      const { right, up, back } = this.axes(), v = point.clone().sub(at), deep = Math.max(-v.dot(back), 0.02), focal = this.size.height / 2 / Math.tan(MathUtils.degToRad(this.lens(at) / 2));
      return { x: (v.dot(right) * focal) / deep, y: (v.dot(up) * focal) / deep, deep, focal, right, up };
    };
    const was = place(this.goal.at); super.zoom(factor, point); this.held = this.inside(this.goal.at);
    const is = place(this.goal.at), k = is.deep / is.focal;
    this.goal.at = this.keepOut(this.goal.at.clone().addScaledVector(is.right, (is.x - was.x) * k).addScaledVector(is.up, (is.y - was.y) * k));
  }

  axes({ az, el } = this.goal) {
    const back = new Vector3(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)), right = new Vector3(Math.cos(az), Math.sin(az), 0);
    return { back, right, up: new Vector3().crossVectors(back, right) };
  }

  // A hand movement starts here. Whoever is in a room can only leave it through its open front, whoever is before the house can
  // only go in there. Without that the nearest free place would change from one side of a wall to the other, and the picture leap
  taken(how) { super.taken(how); this.held = this.inside(this.goal.at); this.turning = how === 'turn'; }
  goBackTo(place, how) { this.held = undefined; this.turning = false; super.goBackTo(place, how); }

  turn(dx, dy, pivot) {
    const { az, el, at } = this.goal, now = Math.atan2(Math.sin(az), Math.cos(az)), side = -Math.sign(dx);
    const x = at.x - pivot.x, y = pivot.y - at.y, radius = Math.hypot(x, y), far = this.away(at) > FAR.from;
    // Round something in a room one can go all the way, if the circle fits in. If not, or from across the street, only so far that
    // one still looks into the rooms from the front. Whoever is past a limit already is not pulled back
    const fits = !far && this.fits(pivot, radius, side);
    if (!far && dy < 0) dy = Math.max(dy, this.lowest(at, pivot));
    if (!far && this.inside(at)) return super.turn(dx, dy, pivot);
    if (!fits) {
      const end = far ? FAR.az : Math.min(BESIDE, Math.acos(clamp((pivot.y - DOOR + 0.05) / radius, 0, 1))), angle = far ? now : Math.atan2(x, y);
      const most = Math.max(0, end - side * angle) / FEEL.turn; dx = clamp(dx, -most, most);
    }
    if (far || radius > FAR.high) dy = (clamp(el + dy * FEEL.tilt, Math.min(el, far ? FAR.el[0] : FEEL.lookUp), Math.max(el, FAR.el[1])) - el) / FEEL.tilt;
    super.turn(dx, dy, pivot);
  }

  // How much lower one can turn round the pivot before one meets the bench: there one stays, and goes on along it
  lowest(at, pivot) {
    const [col, row] = this.cell(at), x = at.x - col * W.step[0], z = row * W.step[1] + OVER;
    // the picture tilts round its own level axis: what lies along that does not count for how far one swings
    const r = Math.sqrt(Math.max(1e-6, at.distanceToSquared(pivot) - at.clone().sub(pivot).dot(this.axes().right) ** 2));
    // Whoever looks at something on the bench, or across it at something behind, stays above its top wherever they stand: from further
    // down one only sees the underside. On this side of it that holds whatever the hand has hold of, also its front edge or the floor.
    // What stands below it one reaches with a click, and then one may turn round it
    const on = (x, y) => Math.abs(x) < BENCH.w / 2 + 0.05 && Math.abs(y) < BENCH.d / 2 + 0.05, looked = pivot.z - row * W.step[1] > BENCH.top - 0.02;
    const px = pivot.x - col * W.step[0], there = on(px, pivot.y) ? looked : acrossBench(px, pivot.y, x, at.y);
    const before = at.y < 0 && at.y > -BENCH.d / 2 - BEFORE && at.z > z - 0.02;
    if (row === this.rows || !(on(x, at.y) || there || before)) return -Infinity;
    const angle = (up) => Math.asin(clamp((up - pivot.z) / r, -1, 1));
    return Math.min(0, (angle(z) - angle(at.z)) / FEEL.tilt);
  }

  // Does a circle round the pivot go through the open front of its room, on this side (-1 left, 1 right)?
  fits(pivot, radius, side) {
    const deep = pivot.y - DOOR, { x } = this.space(...this.cell(pivot));
    if (radius <= Math.abs(deep)) return true;
    const cross = pivot.x + side * Math.sqrt(radius * radius - deep * deep);
    return cross > x[0] && cross < x[1];
  }

  // The free space of a room, or of the store (it stands back behind a flat roof; above that one is still outside)
  space(col, row) {
    const [sx, sz] = W.step, x = col * sx, z = row * sz;
    if (row === this.rows) return { x: [W.x0 + IN, W.x0 + this.cols * sx - 0.3], z: [z + 0.2, z + AISLE.low - 0.08], door: AISLE.front };
    return { x: [x + W.x0 + IN, x + W.x1 - IN], z: [z + 0.06, z + W.h - 0.08], door: DOOR };
  }

  // [column, row] of the room a point is in, null in front of the house or above it
  inside(at) {
    const cell = this.cell(at);
    return at.y >= this.space(...cell).door && at.z <= this.roof ? cell : null;
  }

  // out of the walls, and out of what stands in the room
  keepOut(point) {
    const at = this.outOfWalls(point), [col, row] = this.cell(at);
    const table = this.tableAt?.(col + 2 * row);
    if (row === this.rows || at.y < W.y0 && at.y < (table?.min.y ?? W.y0)) return at;
    const shift = new Vector3(col * W.step[0], 0, row * W.step[1]);
    at.sub(shift);
    for (const solid of SOLID) pushOut(at, table && solid === SOLID[0] ? { box: table } : solid);
    return at.add(shift);
  }

  // held: the room the hand began in, null when it began in front, undefined for a place somebody has chosen
  outOfWalls(point) {
    const at = this.bounds.clampPoint(point, new Vector3()), { held } = this;
    if (at.z > this.roof) return at;
    const cell = held ?? this.cell(at), { x, z, door } = this.space(...cell);
    if (cell[1] === this.rows && at.y >= DOOR && at.z < z[0]) {        // on the flat roof one stands on it, before it one stays before it
      if (held === null && this.goal.at.y < DOOR) at.y = DOOR - 0.001; else at.z = z[0];
    }
    const free = new Vector3(clamp(at.x, ...x), at.y, clamp(at.z, ...z)), off = Math.max(Math.abs(free.x - at.x), Math.abs(free.z - at.z));
    if (off === 0) return at;
    const before = at.clone().setY(Math.min(at.y, door - off / FUNNEL));
    if (held === null) return before;
    if (held === undefined) return at.y - door > off ? free : before;
    const wider = FUNNEL * Math.max(0, door - at.y);
    return at.set(clamp(at.x, x[0] - wider, x[1] + wider), at.y, clamp(at.z, z[0] - wider, z[1] + wider));
  }

  cell(at) {
    const [sx, sz] = W.step;
    return [clamp(Math.round((at.x - (W.x0 + W.x1) / 2) / sx), 0, this.cols - 1), clamp(Math.floor((at.z + W.slab) / sz), 0, this.rows)];
  }

  glide(to, middle, how = {}) {
    const from = this.now.at.clone(), [a, b] = [this.cell(from), this.cell(to.at)], near = Math.max(this.away(from), this.away(to.at)) < FAR.from;
    super.glide(to, middle, how);
    if (this.flight && near && (a[0] !== b[0] || a[1] !== b[1])) {
      const far = Math.hypot((a[0] - b[0]) * W.step[0], (a[1] - b[1]) * W.step[1]);
      Object.assign(this.flight, { along: true, front: Math.min(from.y, to.at.y, -2.6 - far * 0.42), seconds: how.seconds ?? 1.5 + far * 0.06, hop: 0 });
      // who has turned round in a room several times has several turns in the angle; along() needs the angle itself
      const turn = 2 * Math.PI, { from: f, to: t } = this.flight, more = t.az - f.az; f.az -= turn * Math.round(f.az / turn); t.az = this.goal.az = f.az + more;
    } else if (this.flight && !near) this.flight.aim = this.aimOf(to, middle);
  }

  // Between the street and a room: what lies ahead at the near end of the way is what one flies to or comes from. It moves straight
  // through the picture, from its place at the start to its place at the end, and never out of it
  aimOf(to, middle) {
    const { from } = this.flight, inward = this.away(from.at) > this.away(to.at);
    const subject = inward ? middle.clone() : from.at.clone().addScaledVector(this.axes(from).back, -1.5);
    return { subject, from: this.offAxis(from, subject), to: this.offAxis(to, subject) };
  }

  // how far a point is from the middle of the picture, in halves of the opening of the lens
  offAxis({ at, az, el }, point) {
    const way = this.wayTo(at, point), half = MathUtils.degToRad(this.lens(at) / 2);
    return { az: shortest(0, az - way.az) / half, el: (el - way.el) / half };
  }

  wayTo(at, point) {
    const x = point.x - at.x, y = point.y - at.y;
    return { az: Math.atan2(-x, y), el: Math.atan2(at.z - point.z, Math.hypot(x, y)) };
  }

  aimed(place, k) {
    const { subject, from, to } = this.flight.aim, way = this.wayTo(place.at, subject), half = MathUtils.degToRad(this.lens(place.at) / 2);
    const part = smoothstep(k, 0, 1), az = way.az + MathUtils.lerp(from.az, to.az, part) * half, el = way.el + MathUtils.lerp(from.el, to.el, part) * half;
    return { ...place, az: shortest(place.az, az), el };
  }

  // given: somebody else has the camera for now, all of it (the yard while it opens)
  tick(dt) { return this.given ? this.given(dt) : super.tick(dt); }

  // 0 at a place, 1 half way between two rooms or between a room and the street: then everything is to be sharp
  get passing() { const f = this.flight; return f?.along || f?.aim ? Math.sin(Math.min(1, f.age / f.seconds) * Math.PI) ** 2 : 0; }

  // out, along the front, in again
  along(k, hop) {
    if (!this.flight?.along) { const place = super.along(k, hop); return this.flight?.aim ? this.aimed(place, k) : place; }
    const { from, to, front } = this.flight, side = smoothstep(k, 0.16, 0.84), out = smoothstep(k, 0, 0.42) * (1 - smoothstep(k, 0.58, 1));
    const at = from.at.clone().lerp(to.at, side); at.y = MathUtils.lerp(at.y, front, out);
    const calm = 1 - 0.85 * out;                             // on the way one looks straight at the house
    return { at, az: MathUtils.lerp(from.az, to.az, side) * calm, el: MathUtils.lerp(from.el, to.el, side) * calm };
  }

  apply() {
    const { camera, now, size: { width, height } } = this, { back } = this.axes(now), d = this.away(now.at);
    camera.position.copy(now.at); camera.lookAt(now.at.clone().sub(back)); camera.aspect = width / height;
    camera.fov = this.lens(now.at);
    camera.near = d > 1 ? Math.min(d * 0.6, 8) : clamp((this.near ?? 0.4) * 0.1, 0.004, 0.04);
    camera.far = d > 1 ? d + 160 : 120;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
}

// [x, y, z, az, el] from where one stands and what one looks at, for eye.goBackTo()
export function placeOf(eye, at, [dx, dz] = [0, 0]) {
  const b = new Vector3(...eye).sub(new Vector3(...at)).normalize();
  return [eye[0] + dx, eye[1], eye[2] + dz, Math.atan2(b.x, -b.y), Math.asin(b.z)];
}
