// The eye: one camera for the live room and for every drawing. It is eleven numbers, and each of them can glide.
//
//   x y z        the point it looks at, in metres (Z up)
//   az el dist   from where: degrees round that point, degrees above the floor, metres away
//   f            how large things are: a metre at the distance of that point is f / dist pixels long
//   sx sy        where that point stands in the window, in pixels
//   blur         how shallow the focus is: 0 all sharp .. 1 a close-up
//
// Because sx and sy belong to it, something can stand in the free part of the window without being seen from the side.
//
// While one sees the live room its own camera leads (room.js), and this one follows it: follow(now, goal) in every picture. Where only the
// paper is to be seen it goes by itself, with to().
import { Matrix4, Vector3 } from 'three';

const RAD = Math.PI / 180, V = Vector3;
export const soft = (k) => (k < 0.5 ? 0.5 * (2 * k) ** 3 : 1 - 0.5 * (2 - 2 * k) ** 3);
export const out = (k) => 1 - (1 - k) ** 3.4;
export const mod = (a, n) => ((a % n) + n) % n;
const near = (a, b) => b + Math.round((a - b) / 360) * 360;        // the same direction as b, the short way round from a
const mix = (a, b, k) => a + (b - a) * k;
const COUNTS = ['dist', 'f'];                                      // these grow and shrink by shares, not by steps

export class Eye {
  constructor(now = {}) {
    this.now = { x: 0, y: 0, z: 0.7, az: -114, el: 21, dist: 1.36, f: 1400, sx: 800, sy: 450, blur: 0.5, ...now };
    this.way = null;
    this.W = 1600;
    this.H = 900;
    this.keepOut = null;                                           // (now) => the largest distance there is room for
  }

  resize(w, h) { this.W = w; this.H = h; }
  get moving() { return !!this.way; }
  // Where it will be when it has arrived
  get end() { return this.way ? { ...this.way.to } : { ...(this.goal ?? this.now) }; }
  follow(now, goal) { this.way = null; this.now = now; this.goal = goal; }
  let() { this.goal = null; }

  // One move. A long way is taken with a step back in the middle, as one does when one crosses a room
  to(goal, ms = 900, { step = null } = {}) {
    const from = { ...this.now }, to = { ...this.end, ...goal };
    this.goal = null;
    to.az = near(from.az, to.az);
    if (ms <= 0) { this.now = { ...to, az: mod(to.az + 180, 360) - 180 }; this.way = null; return; }
    const far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    this.way = { from, to, t0: null, ms, step: step ?? Math.min(1.1, (far / Math.min(from.dist, to.dist)) * 0.3) };
  }
  stop() { this.way = null; }

  tick(time) {
    const w = this.way;
    if (!w) return false;
    w.t0 ??= time;
    const k = Math.min(1, (time - w.t0) / w.ms), e = soft(k), n = this.now;
    for (const key of Object.keys(w.to)) {
      n[key] = COUNTS.includes(key) ? Math.exp(mix(Math.log(w.from[key]), Math.log(w.to[key]), e)) : mix(w.from[key], w.to[key], e);
    }
    n.dist *= 1 + w.step * Math.sin(Math.PI * e);
    if (k >= 1) { this.now = { ...w.to, az: mod(w.to.az + 180, 360) - 180 }; this.way = null; }
    return true;
  }

  // ---- seen from here

  solve(n = this.now) {
    const at = new V(n.x, n.y, n.z), a = n.az * RAD, e = Math.max(-89.9, Math.min(89.9, n.el)) * RAD;
    const back = new V(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e));
    const right = new V(-Math.sin(a), Math.cos(a), 0), up = back.clone().cross(right);
    const room = this.keepOut?.(at, back, n.dist) ?? n.dist, dist = Math.min(n.dist, room), f = (n.f * dist) / n.dist;
    return { at, back, right, up, dist, f, eye: at.clone().addScaledVector(back, dist), cx: n.sx, cy: n.sy };
  }

  // Sets a three.js camera. flat 0..1 takes it as far away as a draughtsman stands, with the size kept: only for paper that covers everything
  // reach: how long the machine is across (m): all of it is in the picture, also taken apart
  aim(camera, { flat = 0, near: close = null, far = null, reach = 0, W = this.W, H = this.H, c = this.solve() } = {}) {
    const k = 1 + flat ** 3 * 60, f = c.f * k, eye = c.eye.clone().addScaledVector(c.back, (k - 1) * c.dist), deep = c.dist * k;
    const a = close ?? Math.max(deep * 0.1, deep - Math.max(1.7, reach)), b = far ?? deep + Math.max(2.5, reach);
    camera.matrixAutoUpdate = false;
    camera.matrix.makeBasis(c.right, c.up, c.back).setPosition(eye);
    camera.matrixWorld.copy(camera.matrix);
    camera.matrixWorldInverse.copy(camera.matrix).invert();
    camera.matrixWorldNeedsUpdate = false;
    this.lens(camera, { f, cx: c.cx, cy: c.cy, near: a, far: b, W, H });
    return { ...c, near: a, far: b };
  }

  lens(camera, { f, cx, cy, near: a, far: b, W, H }) {
    camera.projectionMatrix.set(
      (2 * f) / W, 0, (W - 2 * cx) / W, 0, 0, (2 * f) / H, (2 * cy - H) / H, 0, 0, 0, -(b + a) / (b - a), (-2 * b * a) / (b - a), 0, 0, -1, 0
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  // Where points of the world are in the window
  seer(n = this.now, flat = 0) {
    const c = this.solve(n), k = 1 + flat ** 3 * 60, d = new V(), eye = c.eye.clone().addScaledVector(c.back, (k - 1) * c.dist);
    return (p) => {
      d.copy(p).sub(eye);
      const deep = -d.dot(c.back), s = (c.f * k) / Math.max(1e-3, deep);
      return [c.cx + d.dot(c.right) * s, c.cy - d.dot(c.up) * s, deep];
    };
  }
  ray(x, y) {
    const c = this.solve(), way = c.back.clone().multiplyScalar(-1).addScaledVector(c.right, (x - c.cx) / c.f).addScaledVector(c.up, -(y - c.cy) / c.f);
    return { from: c.eye, way: way.normalize() };
  }

  // The size and the place at which these points just fill `free` = { left, top, right, bottom }, seen from az, el, dist
  fit(points, free, view, { most = Infinity, flat = 0, at = [0.5, 0.5] } = {}) {
    const n = { ...this.now, ...view, f: 1000, sx: 0, sy: 0 }, see = this.seer(n, flat), b = [1e9, 1e9, -1e9, -1e9];
    for (const p of points) {
      const [x, y] = see(p);
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    }
    const w = Math.max(1, free.right - free.left), h = Math.max(1, free.bottom - free.top);
    const k = Math.min(w / (b[2] - b[0]), h / (b[3] - b[1]), most / 1000);
    return {
      ...view, f: 1000 * k, sx: free.left + w * at[0] - mix(b[0], b[2], at[0]) * k, sy: free.top + h * at[1] - mix(b[1], b[3], at[1]) * k,
    };
  }
}

export const cornersOf = ({ min, max }, matrix = null) => Array.from({ length: 8 }, (_, k) => {
  const p = new V(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z);
  return matrix ? p.applyMatrix4(matrix) : p;
});
export const IDENTITY = new Matrix4();
