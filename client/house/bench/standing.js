// The robot as it stands on the bench: its frame, the groups of its links, the two blocks under it, and the way it is turned over
// when something has to be screwed on from below.
import { Box3, Group, Quaternion, Vector3 } from 'three';
import { BENCH } from '../plan.js';
import { Shapes } from '../../crew/shapes.js';
import { restingPlaces } from '../../crew/cradle.js';
import { boxOf } from '../../stage/read.js';
import { MAT, ROBOT } from './floor.js';
import { extension, placeFor } from './extension.js';

const M = 0.001, FREE = 0.014, FELT = 0.003, BLOCK = { w: 0.034, d: 0.13 };       // FREE: how far wheels hang above the mat
const Z = new Vector3(0, 0, 1), X = new Vector3(1, 0, 0), BIG = 0.75;             // m: a longer robot is not turned right over, only tipped up
const a = new Vector3();
const smooth = (x) => x * x * (3 - 2 * x);

export class Standing {
  constructor({ parent, dress }) {
    Object.assign(this, { parent, dress, root: new Group(), links: new Map(), angles: new Map(), boxes: [] });
    Object.assign(this, { over: false, busy: false, min: [0, 0, 0], max: [0, 0, 0] });
    this.root.name = 'robot on the bench';
    parent.add(this.root);
    this.blocks = [-0.07, 0.07].map((x) => this.block(x));
    this.mount = ROBOT;
    this.yaw = new Quaternion().setFromAxisAngle(Z, ROBOT.turn);
    this.root.position.set(...ROBOT.at, this.floor);
    this.root.quaternion.copy(this.yaw);
    this.root.updateMatrixWorld(true);
  }

  // how high the zero of the robot is: the lowest thing it will ever have hangs a little above the mat
  get floor() { return MAT + FREE - this.min[2] * M; }

  block(x) {
    const group = new Group();
    this.dress(group.add(new Shapes().block('ash', [0, 0, 0], [BLOCK.w, BLOCK.d, 1], 0.0012).done('block')));
    this.dress(group.add(new Shapes().block('red', [0, 0, 0], [BLOCK.w - 0.003, BLOCK.d - 0.003, FELT], 0.001).done('felt')));
    this.parent.add(group);
    return { group, at: new Vector3(x, 0, 0), to: new Vector3(x, 0, 0), high: FREE + 0.012, there: 0, used: false, top: 0 };
  }

  // The machine that is being built: its links, and how much room it will need when it is done
  plan(model) {
    this.model = model;
    const previous = this.mount, mount = this.mount = placeFor(model);
    this.yaw.setFromAxisAngle(Z, mount.turn);
    if (mount.front !== previous.front || mount.left !== previous.left) {
      this.unbolt();
      if (mount.front !== undefined) {
        this.tableBox = new Box3(new Vector3(mount.left, mount.front, 0), new Vector3(BENCH.w / 2, BENCH.d / 2, BENCH.top + 0.02));
        this.extension = extension(mount);
        this.dress(this.extension);
        this.parent.add(this.extension);
      }
    }
    [this.min, this.max] = [model.min, model.max];
    for (const link of model.links) {
      if (!this.links.has(link.id)) { const node = new Group(); node.name = link.id; this.links.set(link.id, node); }
      this.links.get(link.id).userData.link = link;
    }
    model.links.forEach((link, k) => {
      const node = this.links.get(link.id), up = link.parent >= 0 && link.parent !== k ? this.links.get(model.links[link.parent].id) : this.root;
      if (node.parent !== up) up.add(node);
    });
    this.supports(model);
  }

  unbolt() {
    this.extension?.traverse((node) => node.geometry?.dispose());
    this.extension?.removeFromParent();
    this.extension = this.tableBox = null;
  }

  fresh() {
    this.over = this.busy = false;
    for (const post of this.posts?.values() ?? []) post.removeFromParent();
    this.posts?.clear();
    for (const b of this.blocks) { b.used = false; b.there = 0; }
    for (const node of this.links.values()) node.removeFromParent();
    this.links.clear(); this.angles.clear(); this.touched?.clear();
  }

  linkNode(id) { return this.links.get(id) ?? this.root; }

  // Two blocks where the finished machine lies flat on them, with nothing in the way
  supports(model) {
    const parts = model.items.map((of) => {
      const { min, max } = boxOf(of.mesh), v = (k) => new Vector3().fromArray(k).multiplyScalar(M), size = v(max).sub(v(min));
      return { middle: v(max).add(v(min)).multiplyScalar(0.5), size, own: { size }, round: model.links[of.link]?.wheel };
    });
    if (!parts.length) return;
    const wheels = parts.filter((p) => p.round), others = parts.filter((p) => !p.round);
    const heads = (model.bolts ?? []).filter((b) => b.dir[2] > 0.7).map((b) => ({ x: b.at[0] * M, y: b.at[1] * M, z: b.at[2] * M }));
    const found = restingPlaces(others, heads), low = Math.min(...others.map((p) => p.middle.z - p.size.z / 2));
    const on = (p, b) => Math.abs(p.middle.x - b.x) < (p.size.x + BLOCK.w) / 2 && Math.abs(p.middle.y - b.y) < (p.size.y + BLOCK.d) / 2;
    const clear = (b) => !wheels.some((p) => on(p, b));
    const places = found.length === 2 && found.every(clear) ? found : [-1, 1].map((s) => ({ x: s * 0.07, y: 0, top: low }));
    this.blocks.forEach((b, i) => {
      b.to.set(places[i].x, places[i].y, 0);
      b.high = Math.max(0.006, places[i].top + FREE - this.min[2] * M);
      b.top = places[i].top / M;
    });
  }

  // a point of the robot (mm) in the room (m)
  toRoom(p) { this.root.updateWorldMatrix(true, false); return new Vector3(...p).multiplyScalar(M).applyMatrix4(this.root.matrixWorld); }
  highest() {
    const { quaternion, position } = this.root;
    return position.z + (this.lo ? Math.max(...corners(this.lo, this.hi).map((c) => c.applyQuaternion(quaternion).z)) : 0.05);
  }
  wide() { return this.lo && Number.isFinite(this.lo[0]) ? Math.hypot(this.hi[0] - this.lo[0], this.hi[1] - this.lo[1]) * 0.8 : 0.2; }

  // How far out a link reaches round its axis, and to the side
  rim(id) {
    const link = this.links.get(id)?.userData.link, axis = (link?.axis ?? [0, 1, 0]).map(Math.abs), along = axis.indexOf(Math.max(...axis));
    let r = 0.02, half = 0.005;
    for (const of of this.items ?? []) {
      if (this.model.links[of.link]?.id !== id) continue;
      const { min, max } = boxOf(of.mesh);
      for (const k of [0, 1, 2]) {
        const far = Math.max(Math.abs(max[k] - link.at[k]), Math.abs(min[k] - link.at[k])) * M;
        if (k === along) half = Math.max(half, far); else r = Math.max(r, far);
      }
    }
    return { r, half };
  }

  // ---- what holds up a part whose neighbours are not there yet

  // A stand of wood with a red cap for something high, a block with felt on it for something low. Zero is its middle
  post(id, high) {
    this.posts ??= new Map();
    this.posts.get(id)?.removeFromParent();
    const group = new Group(), low = -high / 2, shapes = new Shapes();
    if (high < 0.055) shapes.block('ash', [0, 0, -FELT / 2], [0.028, 0.028, Math.max(0.003, high - FELT)], 0.0015).block('red', [0, 0, high / 2 - FELT / 2], [0.025, 0.025, FELT], 0.001);
    else shapes.rod('ash', [0, 0, low], [0, 0, low + 0.007], 0.024, 0.022).rod('ash', [0, 0, low + 0.006], [0, 0, high / 2 - FELT], 0.0075).rod('red', [0, 0, high / 2 - 0.006], [0, 0, high / 2], 0.011, 0.010);
    this.dress(group.add(shapes.done('post')));
    this.posts.set(id, group);
    return group;
  }

  // Nothing hangs in the air. Whatever is in its place and rests neither on the mat, nor on the blocks, nor on a stand somebody has
  // brought, gets stands of its own while the hands are still at it, and loses them when it is fixed to something that stands.
  // list: from shown.stands(true), { items, at }.  metalOf(id) → the corners of a part, mm in the frame of the robot
  holdUp(list, metalOf, dt, version) {
    this.posts ??= new Map();
    const wanted = this.over || this.busy ? [] : list;
    if (this.heldUp !== version || this.wasOver !== this.over || this.wasBusy !== this.busy) {
      Object.assign(this, { heldUp: version, wasOver: this.over, wasBusy: this.busy });
      this.support(wanted, metalOf);
    }
    for (const [id, post] of this.posts) {
      const { userData: grows } = post;
      if (grows.to === undefined || post.parent !== this.parent) continue;
      grows.now = Math.max(0, Math.min(1, (grows.now ?? 0) + (grows.to ? dt : -dt) / 0.35));
      post.scale.z = smooth(grows.now) || 0.001;
      post.position.z = MAT + (grows.high * post.scale.z) / 2;
      if (!grows.to && grows.now === 0) { post.removeFromParent(); this.posts.delete(id); }
    }
  }

  support(list, metalOf) {
    const needed = new Set(), used = new Set();
    for (const { items } of list) {
      const feet = this.feet(items, metalOf);
      if (!feet) continue;
      const under = [...this.posts].filter(([, post]) => post.userData.to !== 0 && post.parent === this.parent && this.holds(post, feet));
      const blocks = this.blocks.filter((b) => this.onBlock(b, items));
      for (const b of blocks) used.add(b);
      if (feet.high < 0.004 || blocks.length) continue;                          // it stands by itself
      if (under.length) { for (const [id] of under) needed.add(id); continue; }
      feet.at.forEach((p, i) => {
        const id = `${items[0]} ${i}`, post = this.post(id, feet.high);
        post.position.set(p.x, p.y, MAT);
        Object.assign(post.userData, { high: feet.high, now: 0 });
        this.parent.add(post);
        needed.add(id);
      });
    }
    for (const [id, post] of this.posts) if (post.parent === this.parent) { post.userData.to = needed.has(id) ? 1 : 0; post.userData.high ??= (post.position.z - MAT) * 2; post.userData.now ??= 1; }
    for (const b of this.blocks) b.used = used.has(b);
  }

  // Where the lowest metal of a group is: { high: above the mat, at: one or two places in the room that a stand can reach }
  feet(items, metalOf) {
    const low = [];
    let least = Infinity;
    const parts = items.map(metalOf).filter(Boolean);
    for (const v of parts) for (let i = 2; i < v.length; i += 3) least = Math.min(least, v[i]);
    if (!Number.isFinite(least)) return null;
    for (const v of parts) for (let i = 0; i < v.length; i += 3) if (v[i + 2] < least + 2.5) low.push([v[i], v[i + 1]]);
    const mid = [0, 1].map((k) => low.reduce((s, p) => s + p[k], 0) / low.length), far = (p, o) => Math.hypot(p[0] - o[0], p[1] - o[1]);
    const nearest = (q) => low.reduce((best, p) => (far(p, q) < far(best, q) ? p : best));
    const one = low.reduce((best, p) => (far(p, mid) > far(best, mid) ? p : best)), two = low.reduce((best, p) => (far(p, one) > far(best, one) ? p : best));
    const between = (k) => nearest([one[0] + (two[0] - one[0]) * k, one[1] + (two[1] - one[1]) * k]);
    const ends = far(one, two) > 90 ? [between(0.15), between(0.85)] : [far(nearest(mid), mid) < 12 ? mid : nearest(mid)];
    const at = ends.map((p) => this.toRoom([...p, least]));
    return { high: at[0].z - MAT, at, lo: [0, 1].map((k) => Math.min(...low.map((p) => p[k]))), hi: [0, 1].map((k) => Math.max(...low.map((p) => p[k]))) };
  }

  // Does this stand reach up to the lowest metal of that group?
  holds(post, feet) {
    const { x, y } = this.root.worldToLocal(new Vector3(post.position.x, post.position.y, MAT)).multiplyScalar(1000), more = 14;
    const inside = x > feet.lo[0] - more && x < feet.hi[0] + more && y > feet.lo[1] - more && y < feet.hi[1] + more;
    return inside && Math.abs((post.userData.high ?? (post.position.z - MAT) * 2) - feet.high) < 0.005;
  }

  // Is there a part that lies on this block? b.top is in mm in the frame of the robot
  onBlock(b, items) {
    return items.some((id) => {
      const of = this.items?.find((x) => x.id === id);
      if (!of) return false;
      const { min, max } = boxOf(of.mesh), x = b.to.x / M, y = b.to.y / M, w = BLOCK.w / M / 2, d = BLOCK.d / M / 2;
      return Math.abs(min[2] - b.top) < 5 && min[0] < x + w && max[0] > x - w && min[1] < y + d && max[1] > y - d;
    });
  }

  // ---- standing and lying

  // The box round everything that is on the robot now, in its own frame (m). items: [of]
  carries(items) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    this.items = items;
    if (!items.length) { this.lo = this.hi = null; return; }
    for (const { min, max } of items.map((of) => boxOf(of.mesh))) for (const k of [0, 1, 2]) {
      lo[k] = Math.min(lo[k], min[k] * M);
      hi[k] = Math.max(hi[k], max[k] * M);
    }
    this.lo = lo; this.hi = hi;
  }

  // How the frame of the robot stands when it has been turned by `angle` about the long side of the bench. low: how far its lowest point is above the mat
  pose(angle, low) {
    const { lo, hi } = this, mid = new Vector3(...lo).add(a.set(...hi)).multiplyScalar(0.5);
    const turn = new Quaternion().setFromAxisAngle(X, angle).multiply(this.yaw);
    // the middle stays over the same place of the bench
    const place = mid.clone().setZ(0).applyQuaternion(this.yaw).add(a.set(...this.mount.at, 0));
    place.z = MAT + low - Math.min(...corners(lo, hi).map((p) => p.sub(mid).applyQuaternion(turn).z));
    return { middle: place, q: turn, p: place.clone().sub(a.copy(mid).applyQuaternion(turn)) };
  }

  get upright() { return FREE + (this.lo?.[2] ?? 0) - this.min[2] * M; }

  // What hands need to turn it: { wide, path(u) → { p, a }, seconds }. up: onto its back, or down again
  turning(up) {
    const from = up ? 0 : this.turned ?? Math.PI, long = Math.hypot(this.hi[0] - this.lo[0], this.hi[1] - this.lo[1]);
    const to = up ? (long > BIG ? 1.35 : Math.PI) : 0, h0 = up ? this.upright : 0.001, h1 = up ? 0.001 : this.upright;
    this.turned = up ? to : 0;
    const c = Math.abs(Math.cos(this.mount.turn)), s = Math.abs(Math.sin(this.mount.turn)), hx = (this.hi[0] - this.lo[0]) / 2, hy = (this.hi[1] - this.lo[1]) / 2;
    const path = (u) => {
      const angle = from + (to - from) * u, high = h0 + (h1 - h0) * u + 0.03 * Math.sin(Math.PI * u) ** 0.7;
      return { p: this.pose(angle, high).middle, a: angle - from };
    };
    const wide = 2 * Math.min(hx / Math.max(c, 0.01), hy / Math.max(s, 0.01));
    return { wide, path, seconds: 1.3 + 0.9 * Math.min(1, long), done: () => { this.over = up; } };
  }

  // It stands exactly there, however it was put down. When that changes (it gets legs, or nobody has turned it to the end), it goes
  // there softly: it gets going over a third of a second and is never quicker than hands would be. What sticks out far would leap otherwise
  settle(dt, bare) {
    if (this.busy) { this.going = 0; return; }
    const { position, quaternion } = this.root;
    const { p, q: turn } = this.over && this.lo ? this.pose(this.turned, 0.001) : { p: a.set(...this.mount.at, this.floor), q: this.yaw };
    if (bare || (position.distanceTo(p) < 1e-4 && quaternion.angleTo(turn) < 1e-3)) { position.copy(p); quaternion.copy(turn); this.going = 0; return; }
    this.going = (this.going ?? 0) + dt;
    const k = 1 - Math.exp(-dt * 11 * Math.min(1, this.going / 0.35)), angle = quaternion.angleTo(turn), far = position.distanceTo(p);
    // only higher or lower, because it will have wheels: slowly, on its blocks, it does not hop
    const most = angle < 1e-3 && Math.hypot(position.x - p.x, position.y - p.y) < 1e-3 ? 0.05 : 0.9;
    position.lerp(p, Math.min(k, (most * dt) / Math.max(far, 1e-6)));
    quaternion.slerp(turn, Math.min(k, (2.6 * dt) / Math.max(angle, 1e-6)));
  }

  update(dt, bare) {
    this.settle(dt, bare);
    this.hang(dt);
    // while it lies on its back, or as long as nothing lies on them, the blocks are out of the way; they go and come under cover of the robot
    const away = this.over || this.busy;
    for (const b of this.blocks) {
      b.there += (away || !b.used ? -1 : 1) * dt / 0.4;
      b.there = Math.max(0, Math.min(1, b.there));
      if (bare || b.there < 0.05) b.at.copy(b.to); else b.at.lerp(b.to, 1 - Math.exp(-dt * 5));
      b.now = (b.now ?? b.high) + (b.high - (b.now ?? b.high)) * (1 - Math.exp(-dt * 6));
      const { group } = b, wood = b.now - FELT, side = Math.sign(b.at.x || 1) * (1 - smooth(b.there)) * 0.03;
      group.visible = b.there > 0.02;
      const { x, y } = this.root.position;
      group.position.set(b.at.x + side, b.at.y, 0).applyQuaternion(this.yaw).add(a.set(x, y, MAT - (1 - smooth(b.there)) * b.now));
      group.quaternion.copy(this.yaw);
      group.children[0].scale.z = Math.max(0.001, wood);
      group.children[0].position.z = wood / 2;
      group.children[1].position.z = b.now - FELT / 2;
    }
  }

  // Turns a link about its axis, as hands do that try whether it runs
  spin(id, angle) {
    const node = this.links.get(id), link = node?.userData.link;
    if (!link || link.type === 'frame') return;
    const axis = new Vector3().fromArray(link.axis ?? [0, 1, 0]).normalize(), at = a.fromArray(link.at ?? [0, 0, 0]).multiplyScalar(M);
    if (link.type === 'slide') { node.position.copy(axis).multiplyScalar(0.01 * Math.sin(angle)); return; }
    node.quaternion.setFromAxisAngle(axis, angle);
    node.position.copy(at).applyQuaternion(node.quaternion).negate().add(at);
    this.angles.set(id, angle);
    (this.touched ??= new Map()).set(id, 0.4);                         // seconds until nobody has a hand on it any more
  }

  // What was turned by hand swings back to where it hangs by itself
  hang(dt) {
    for (const [id, left] of this.touched ?? []) {
      if (left > 0) { this.touched.set(id, left - dt); continue; }
      const full = 2 * Math.PI, angle = this.angles.get(id), next = (angle - full * Math.round(angle / full)) * Math.exp(-dt * 2.2);     // the short way back
      this.spin(id, Math.abs(next) < 1e-4 ? 0 : next);
      if (Math.abs(next) < 1e-4) { this.touched.delete(id); this.angles.delete(id); } else this.touched.set(id, 0);
    }
  }
}

const corners = (lo, hi) => Array.from({ length: 8 }, (_, k) => new Vector3(k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]));
