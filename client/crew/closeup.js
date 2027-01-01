// The close shot: a camera operator who stays with one worker. Near, shallow, calm. The usual picture is the one of the bench: the whole
// maker, their hands and what they build. For a solder joint or a screw it goes nearer for a few seconds, if the whole face stays in the
// picture, and back again. It lets go the moment the person who watches takes the camera.
//
//   const shot = new Closeup(eye, worker, { parts })       eye: the Viewpoint of the page (client/page/camera.js)
//   shot.ask()                       somebody wants the close shot; it goes there
//   eye.onTaken = () => shot.letGo() the hand on the mouse wins. Nothing here comes back by itself, only ask() does
//   every frame: shot.tick(dt)       then eye.tick(dt). shot.focus is what should be sharp, shot.aperture how shallow (f-number)
//
// It never touches the camera: all it does is hand wishes to the Viewpoint. From one picture to the next it asks for a slow arc round the
// work, a small step every frame, so that the work never leaves the picture on the way. shot.why says in words what the present picture is for.
// parts: () => [{ middle, half, q }], boxes in the hall that hide things (the parts of the robot that are in their place). space: a
// Space (clear.js) of the robot: with it the camera looks along true lines of sight.
import { Box3, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { smooth, V, vec } from './motion.js';

const FINE = new Set(['bolt', 'solder', 'weld', 'wire', 'press', 'glue', 'plug', 'belt', 'measure', 'file', 'probe', 'hammer', 'pry', 'grind']);
const BENCH = 11;             // seconds the picture of the bench stands at least
const VISIT = 5;              // seconds a near picture stands, once it is there
const AGAIN = 24;             // a bench picture that does not show the work is looked for again after so long
const ROOM = 0.15;            // half the height of the near picture, in metres of the thing itself
const SIDES = [-1.2, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.2], HEIGHTS = [0.14, 0.24, 0.36, 0.50];
const turned = (q, v) => v.applyQuaternion(q);

export class Closeup {
  constructor(eye, worker, { parts = () => [], space = null, floor = 0.62 } = {}) {
    Object.assign(this, { eye, worker, parts, space, floor, on: false, shot: null, held: 0, close: 0, why: '', aperture: 9 });
    this.focus = V(); this.goal = V(); this.seen = V();
    this.mind = new PerspectiveCamera(); this.mind.up.set(0, 0, 1);          // to look through a picture before going there
  }

  ask() { if (!this.on) Object.assign(this, { on: true, shot: null, held: 0, close: 0 }); }
  letGo() { Object.assign(this, { on: false, shot: null, why: '', way: null }); }

  // ---- what is going on

  get job() { return this.worker.queue.find((job) => !job.act.idle) ?? null; }

  // Where the work is: the next few things of this act in one, so that five screws are one picture and not five
  spot(job) {
    const { act } = job;
    if (act.points?.length) {
      const list = act.points.map((one) => vec(one.at ?? one)), now = list[Math.min(Math.max(0, job.taken - 1), list.length - 1)];
      const close = list.filter((p) => p.distanceTo(now) < 0.09);
      return close.reduce((s, p) => s.add(p), V()).divideScalar(close.length);
    }
    if (act.path) { const list = act.path.map((p) => vec(p)), box = new Box3().setFromPoints(list); return box.getCenter(V()); }
    if (act.a) return vec(act.a.at ?? act.a).lerp(vec(act.b?.at ?? act.b), 0.5);
    return act.at ? vec(act.at.figure ? act.at.figure.pos : act.at) : null;
  }

  // the side the hands work from: where the heads of the screws look, where the solder joint opens
  side(job) {
    const { act } = job, one = act.points?.[0], dir = vec(act.dir ?? one?.dir);
    if (dir) return dir.negate().normalize();
    return (vec(one?.out ?? act.out) ?? V(0, 0, 1)).normalize();
  }

  // ---- which picture

  choose(dt) {
    this.held += dt;
    const { job, shot, held } = this, done = !job || job.act.final;
    if (done) { if (shot?.kind !== 'done') this.take('done', this.wide('done'), 'nothing left to do: the maker and what they made'); return; }
    if (!shot || shot.kind === 'done') return this.take('bench', this.wide('bench'), 'the maker and the robot');
    if (shot.kind === 'hands') {
      if (held > VISIT || (held > 2 && held > this.asked && !this.shows(job))) this.take('bench', this.wide('bench'), 'back from the hands');
      return;
    }
    if (held < BENCH || held < this.asked) return;
    this.asked = held + 1.5;                                               // looking through sixty pictures takes a few milliseconds
    const near = this.nearPicture(job);
    if (near) this.take('hands', near, `${job.kind}: a look at the hands`);
    else if (held > AGAIN && !this.shows(job)) this.take('bench', this.wide('bench'), 'something stands in front of the work');
  }

  // Is there something small to see from near, and time enough to see it? Only with the whole face behind it. Under the robot one sees nothing
  nearPicture(job) {
    if (!FINE.has(job.kind) || !this.spot(job) || this.side(job).z < -0.3 || (job.def.seconds?.(job.act) ?? 3) < 3) return null;
    const want = this.hands(job);
    return want.sound ? want : null;
  }

  // can the work be seen in the present picture?
  shows(job) {
    const at = this.spot(job);
    return !at || (this.offCentre(at) < 0.9 && this.unseen(this.eye.camera.position, at, this.side(job)) < 1.5);
  }

  // 0 in the middle of the picture, 1 at its edge
  offCentre(p) { const { camera } = this.eye; this.seen.copy(p).project(camera); return Math.max(Math.abs(this.seen.x), Math.abs(this.seen.y)); }

  take(kind, want, why) {
    const first = !this.shot;
    const { eye } = this, from = this.pose, turn = Math.abs(want.az - eye.now.az) + Math.abs(want.el - eye.now.el) * 0.7;
    const seconds = first ? 1.6 : Math.min(7, 2.2 + turn * 2.8 + from.box.getCenter(V()).distanceTo(want.box.getCenter(V())) * 1.5);
    Object.assign(this, { shot: { kind, ...want }, held: -seconds * 0.8, asked: 0, why });
    if (first) { this.way = null; this.pose = want; eye.go(want, { seconds }); } else this.travel(want, seconds);
    this.settled = seconds + 0.2;
  }

  // An arc round the work instead of a straight flight
  travel(to, seconds) {
    const { now } = this.eye;
    this.way = { from: { box: this.pose.box.clone(), fill: this.pose.fill, az: now.az, el: now.el }, to, seconds, age: 0 };
  }

  move(dt) {
    const { way, eye } = this;
    if (!way) return;
    way.age += dt;
    const u = Math.min(1, way.age / way.seconds), k = u * u * u * (u * (6 * u - 15) + 10), { from, to } = way, mix = (name) => from[name] + (to[name] - from[name]) * k;
    this.pose = { box: new Box3(from.box.min.clone().lerp(to.box.min, k), from.box.max.clone().lerp(to.box.max, k)), az: mix('az'), el: mix('el'), fill: mix('fill') };
    const seen = eye.frame(this.pose);
    eye.goBackTo([...seen.at.toArray(), seen.az, seen.el], { cut: true });
    if (u === 1) this.way = null;
  }

  // The picture has room for what comes next too, as far as it is close by: so it does not have to move for every screw
  around(job) {
    const at = this.spot(job), box = new Box3().setFromCenterAndSize(at, V(ROOM * 1.5, 0.02, ROOM * 1.2)), wider = box.clone();
    let ahead = 0;
    for (const next of this.worker.queue) {
      const p = next !== job && !next.act.idle && this.spot(next);
      ahead += next.def.seconds?.(next.act) ?? 3;
      if (!p || !FINE.has(next.kind) && next.kind !== 'place') continue;
      wider.copy(box).expandByPoint(p);
      if (ahead > 22 || wider.max.distanceTo(wider.min) > ROOM * 3.2) break;
      box.copy(wider);
    }
    const middle = box.getCenter(V()), size = box.getSize(V());
    box.setFromCenterAndSize(middle.setZ(middle.z + 0.028), V(Math.max(size.x, ROOM * 2.2), Math.min(size.y, 0.05), Math.max(size.z + 0.03, ROOM * 2)));      // the hands are above the work
    for (const p of this.face()) box.expandByPoint(p);
    return box;
  }

  // left, right, top and bottom of the face of the maker
  face() {
    const { pos, up, right, radius: r } = this.worker.figure, p = (a, b) => V().copy(pos).addScaledVector(right, a * r).addScaledVector(up, b * r);
    return [p(-0.75, 0.25), p(0.75, 0.25), p(0, 0.8), p(0, -0.35)];
  }

  // Around the hands: from the front, so that the maker is behind the work, and from where the work itself can be seen
  hands(job) {
    const at = this.spot(job), side = this.side(job), box = this.around(job);
    const { eye } = this, from = V(), toHand = V().copy(this.worker.figure.right).multiplyScalar(0.6), gloves = this.gloves(at, side), { figure: f } = this.worker, face = V().copy(f.pos).addScaledVector(f.up, f.radius * 0.25);
    // what stands up over the work while a screw is driven in: hand and driver
    const tall = [...gloves, { half: V(0.03, 0.03, 0.06), q: new Quaternion(), middle: V().copy(at).addScaledVector(side, 0.11) }];
    let best = null;
    if (box.getSize(V()).z > ROOM * 3.4) return { sound: false };             // face and work too far apart for one near picture
    for (const az of SIDES) for (const el of HEIGHTS) {
      const seen = eye.frame({ box, az, el, fill: 1 });
      from.copy(seen.at);
      if (from.z < this.floor + 0.035) continue;
      const way = from.clone().sub(at).normalize();
      const covered = this.unseen(from, at, side), faceless = this.faceless(from, box);
      const front = V().copy(from).sub(face).setZ(0).normalize().dot(V().copy(at).sub(face).setZ(0).normalize());      // 1: they look this way, 0: seen from the side
      const cost = covered * 1.6 + Math.min(1, this.hidden(from, at, gloves)) * 1.3 + 0.55 * (1 - way.dot(side)) + 0.25 * Math.max(0, way.dot(toHand)) + 0.4 * Math.max(0, el - 0.36)
        + faceless * 2.5 + 2 * Math.max(0, 0.7 - front) + Math.min(1, this.hidden(from, face, tall)) * 0.45 + 0.32 * Math.abs(az - eye.now.az) + 0.14 * az * az + 0.15 * Math.abs(el - 0.30);
      if (!best || cost < best.cost) best = { az, el, cost, sound: covered < 1 && faceless === 0 && front > 0.7 };
    }
    return { box, az: best?.az ?? -0.4, el: best?.el ?? 0.4, fill: 1, at, sound: !!best?.sound };
  }

  // 0: the work can be seen from there, 2: not at all. What counts is the tip of the tool, a little above the surface: a flat look
  // along the plate itself would always find the plate in the way
  unseen(from, at, side) { return this.space ? this.space.covers(from, V().copy(at).addScaledVector(side, 0.016), 0.005) * 2 : Math.min(2, this.hidden(from, at)); }

  // Where the two gloves will roughly be: above the work, one on each side, on the way to the maker
  gloves(at, side) {
    const { pos, right } = this.worker.figure, home = V().copy(pos).sub(at).setZ(0).normalize(), half = V(0.034, 0.034, 0.034), q = new Quaternion();
    return [-1, 1].map((s) => ({ half, q, middle: V().copy(at).addScaledVector(side, 0.055).addScaledVector(home, 0.035).addScaledVector(right, s * 0.058) }));
  }

  // 0: the whole face of the maker is in the picture that is taken from here. It is only half a picture without it
  faceless(from, box) {
    const { mind, eye } = this;
    mind.fov = eye.camera.fov; mind.aspect = eye.camera.aspect; mind.near = 0.02; mind.position.copy(from); mind.lookAt(box.getCenter(this.seen));
    mind.updateProjectionMatrix(); mind.updateMatrixWorld();
    const out = this.face().map((p) => { p.project(mind); return Math.max(Math.abs(p.x), Math.abs(p.y)); });
    return smooth(0.96, 1.3, Math.max(...out));
  }

  // How much of the robot lies between: every box that the line of sight goes through, thick ones count more
  hidden(from, at, boxes = this.parts()) {
    const way = V().copy(at).sub(from), long = way.length(), o = V(), d = V(), back = new Quaternion();
    let sum = 0;
    way.divideScalar(long);
    for (const { middle, half, q } of boxes) {
      back.copy(q).invert(); turned(back, o.copy(from).sub(middle)); turned(back, d.copy(way));
      let near = 0, far = long - 0.012;
      for (const k of ['x', 'y', 'z']) {
        const e = Math.abs(d[k]) < 1e-6 ? 1e-6 : d[k], a = (-half[k] - o[k]) / e, b = (half[k] - o[k]) / e;
        near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
      }
      if (far > near + 0.002) sum += Math.min(1, 0.35 + (far - near) * 12);
    }
    return sum;
  }

  // The bench as in the first picture of the workshop: the maker on the left, the robot in front of them
  wide(kind) {
    const f = this.worker.figure, robot = this.robot?.() ?? null, box = new Box3().setFromCenterAndSize(f.pos.clone().add(V(0, 0, 0.03)), V(0.30, 0.2, 0.36));
    if (robot) box.union(robot); else box.expandByPoint(this.worker.facing);
    // from wherever the face is not behind the robot
    const usual = kind === 'done' ? { az: this.job ? -0.72 : -0.22, el: 0.20, fill: 1.0 } : { az: -0.36, el: 0.27, fill: 0.92 }, face = V().copy(f.pos).addScaledVector(f.up, f.radius * 0.2), from = V();
    const { job } = this, at = job && kind === 'bench' ? this.spot(job) : null;
    let best = null;
    for (const az of [0, 0.25, -0.25, 0.5, -0.5, 0.8].map((d) => usual.az + d)) for (const el of [usual.el, usual.el + 0.14]) {
      from.copy(this.eye.frame({ box, az, el, fill: usual.fill }).at);
      const cost = (this.space ? this.space.covers(from, face, f.radius * 0.45) * 2 : Math.min(2, this.hidden(from, face))) * 1.5 + 0.3 * Math.abs(az - usual.az) + el * 0.5
        + (at ? this.unseen(from, at, this.side(job)) * 0.3 : 0);
      if (!best || cost < best.cost - 1e-6) best = { az, el, cost };
    }
    return { box, az: best.az, el: best.el, fill: usual.fill };
  }

  // ---- every frame

  tick(dt) {
    if (!this.on) return;
    this.choose(dt);
    this.drift(dt);
    this.move(dt);
    this.sharpen(dt);
  }

  // Once it stands, it goes on moving a little, to and fro: a few degrees round in a third of a minute
  drift(dt) {
    this.settled -= dt;
    if (this.settled > 0 || this.way) return;
    const { shot } = this, { box, az, el, fill } = shot;
    if (shot.kind === 'done' && this.job && !shot.round) {                 // half way round what they have made, once
      shot.round = true; Object.assign(shot, { az: 0.72 });
      return this.travel({ box, az: 0.72, el: el + 0.05, fill }, 9);
    }
    const side = shot.side ?? (az > 0 ? -1 : 1);
    shot.side = -side;
    this.travel({ box, az: az + side * 0.05, el: el + 0.008 * side, fill: fill * (1.02 + 0.02 * side) }, 20);
  }

  // The lens follows the work softly. Seen from further away more of it is sharp
  sharpen(dt) {
    const { job, shot, worker } = this, p = job && shot.kind === 'hands' ? this.spot(job) : null;
    if (p) this.goal.copy(p); else if (shot.kind === 'hands') this.goal.copy(shot.at);
    else this.goal.copy(worker.figure.pos).lerp(worker.facing, 0.55);
    if (this.focus.lengthSq() === 0) this.focus.copy(this.goal);
    this.focus.lerp(this.goal, 1 - Math.exp(-dt * 2.2));
    const far = this.eye.now.at.distanceTo(this.focus);
    this.aperture = shot.kind === 'hands' ? 13 - 5.5 * smooth(0.45, 1.3, far) : 15;       // the maker and the robot, both sharp
  }
}

// The boxes of the parts of a robot that are in their place, for `parts`, and the box round all of them, for `robot`.
// robot: { group, parts: [{ id, node, middle, size, own: { size, q } }] }, as client/house/bench.js (work) and Assembly have it
export function placedParts(robot) {
  const { group } = robot, q = group.quaternion;
  let known = -1, list = [];
  return () => {
    const there = robot.parts.filter((part) => part.node.visible);
    if (there.length !== known) {
      known = there.length;
      list = there.map((part) => ({ id: part.id, middle: group.localToWorld(part.middle.clone()), half: part.own.size.clone().multiplyScalar(0.5), q: q.clone().multiply(part.own.q) }));
    }
    return list;
  };
}
export function boxOfParts(list) {
  const box = new Box3(), corner = new Vector3();
  for (const { middle, half, q } of list) for (let i = 0; i < 8; i++) box.expandByPoint(corner.set(i & 1 ? half.x : -half.x, i & 2 ? half.y : -half.y, i & 4 ? half.z : -half.z).applyQuaternion(q).add(middle));
  return box;
}
