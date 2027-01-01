// The cab of a large mech, and whoever sits in it: two levers and two pedals that really are the commands, a belt, gauges, glass that cracks and breaks.
//
//   const cab = new Cab(model.cab, { built, colour })      built: the machine (look.js). The lever, the pedals, the gauges and the pane that were bought are the ones that move, light up
//                                                          and crack; what the design has not bought is drawn. Hangs itself on the link it belongs to
//   cab.command({ l: [y, x, twist, roll, trigger], r: […], p: [left, tip, right, tip], th })           from the tape, the same numbers that open the valves
//   cab.read({ bar, rpm, heat, oil })                      what the gauges point at (0..250 bar, rpm, °C, 0..1)
//   cab.tells(told, gauge)                                both at once, as the tape has them: tape.helm(side, t), tape.gauge(t)[side]
//   cab.struck(at, J, way) → false when it broke           a blow on the pane: a place in the world, joule, the way the blow went. cab.crack([y, z], J): the same, metres from the middle of the pane
//   cab.smoke(fx, dt)                                      the exhaust: fx.puff of client/effects.js. More and darker when the engine has to work
//   const pilot = new CabPilot(worker, cab)                worker: somebody of client/crew. Like client/show/pilot.js: command, event, mood, step, dispose
//   pilot.climb('in' | 'out')  → seconds                   along model.cab.way: places in the frame of the link, the last one is the seat. Opens the door, buckles up, or lets go of the belt
//   pilot.boards(floor)        → seconds                   the same from the floor of the hall up a flight of steps that stands at cab.steps; pilot.boarding(t): t s of it are over. pilot.seated(): it sits, the steps are gone
//   cab.lens('over' | 'dash', from, to)                    two cameras bolted into the cab, see show/riding.js
//   cab.eye(out) · cab.over(out) · cab.face(out)           places of the camera: what the pilot sees (look at the seat + 1.2 m, 0.06 m over it), over its shoulder, and the pilot from outside through the window
//   cab.inside = true                                      while the camera is in the pilot's eyes: the belt is not drawn (hide the figure as well)
//
// CAB, made by core/catalog/cab.js out of the parts of a design: { link, seat: [x, y, z], look: [1, 0, 0], levers: { l, r, long }, pedals, gauges, on: { seat, levers: [l, r], pedals: [l, r], gauges } }, and
// what only the design can say: glass: { on: the item it sits in }, door: { on: [items], hinge, axis, open: degrees }, way: [[x, y, z] …], steps: [x, y, z] where the top edge of the steps stands, stack: where the smoke comes out
// All in the frame of the link, mm. Without `on` a pane needs { at, outline: [[y, z] …] or size: [w, h], tilt: degrees it leans back }.
// Nobody is hurt in here: the belt gives 9 cm, the body swings and comes back. What a hit does to it is worked out from how the cab itself was moved.
import { clearMaterial, lookIndex } from '../look/surface.js';
import { BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Line3, Raycaster, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3 } from 'three';

const { PI, sin, cos, abs, min, max, hypot, exp, atan2, asin } = Math;
import { PACKED } from '../look/bundle.js';
const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), near = (rate, dt) => 1 - exp(-rate * dt), V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); }, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), mm = (p) => p.map((x) => x / 1000);
const TILT = 0.24;                                // how far a lever goes (rad)
const HIGH = 0.185;                              // the middle of a sitting body over the seat
const GIVE = { w: 13, z: 0.32, most: 0.09 };     // body in its belt: how quick, how little it swings on, how far the belt gives

const RAY = new Raycaster(), _p = V(), _t = new Quaternion(), _w = new Matrix4(), ONE = V(1, 1, 1), UP = V(0, 0, 1), IDLE = { l: [0, 0, 0, 0, 0], r: [0, 0, 0, 0, 0], p: [0, 0, 0, 0] };
RAY.layers.enable(PACKED);                       // the parts that are drawn together are in the way as well

export class Cab {
  constructor(cab, { colour = '#c8402a', built = null } = {}) {
    this.cab = cab; this.built = built; this.group = new Group(); this.group.name = 'cab';
    const dark = this.dark = new MeshStandardMaterial({ color: '#191a1c', roughness: 0.62 }), steel = new MeshStandardMaterial({ color: '#8d9094', metalness: 1, roughness: 0.38 }), own = new MeshStandardMaterial({ color: colour, roughness: 0.45 });
    const add = (g, geometry, m, at, turn) => { const o = new Mesh(geometry, m); o.position.set(...at); if (turn) o.rotation.set(...turn); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    const [fx, fy] = cab.look ?? [1, 0]; this.yaw = atan2(fy, fx); this.ahead = V(fx, fy, 0).normalize(); this.left = V(-this.ahead.y, this.ahead.x, 0);
    this.long = (cab.levers.long ?? 170) / 1000;                       // from the boot to the grip
    // levers: the one that was bought, or a rubber boot, a rod, a grip in the colour of the agent with its trigger
    this.levers = Object.fromEntries(['l', 'r'].map((k, i) => {
      const at = V(...mm(cab.levers[k])), bought = this.moving(cab.on?.levers?.[i], at.clone().setZ(at.z + 0.014)), node = new Group(), stick = new Group(); let trigger = null;
      if (!bought) {
        node.position.copy(at); node.add(stick); this.group.add(node);
        add(node, new CylinderGeometry(0.020, 0.036, 0.034, 18), dark, [0, 0, 0.015], [PI / 2, 0, 0]);
        add(stick, new CylinderGeometry(0.0062, 0.0062, this.long - 0.05, 10), steel, [0, 0, (this.long - 0.05) / 2], [PI / 2, 0, 0]);
        add(stick, new CylinderGeometry(0.0175, 0.0145, 0.082, 18), own, [0, 0, this.long - 0.02], [PI / 2, 0, 0]);
        add(stick, new SphereGeometry(0.0182, 18, 12), own, [0, 0, this.long + 0.022]);
        trigger = add(stick, new CylinderGeometry(0.0055, 0.0055, 0.022, 10), dark, [0.018, 0, this.long - 0.002], [0, 0, PI / 2]);
      }
      return [k, { stick, trigger, bought, at, turn: new Quaternion(), x: [0, 0, 0, 0, 0], to: [0, 0, 0, 0, 0] }];
    }));
    this.pedals = [1, -1].map((s, i) => {
      const foot = V(...mm(cab.pedals)), bought = this.moving(cab.on?.pedals?.[i], null), node = new Group();
      if (!bought) {
        node.position.copy(foot).addScaledVector(this.left, s * 0.075); this.group.add(node);
        const plate = add(node, new CylinderGeometry(0.036, 0.036, 0.008, 4), dark, [0, 0, 0.055], [PI / 2, 0, 0]); plate.scale.set(1, 1, 1.5);
        add(node, new CylinderGeometry(0.005, 0.005, 0.06, 8), steel, [0, 0, 0.025], [PI / 2, 0, 0]);
      }
      return { node, bought, x: 0, to: 0 };
    });
    this.th = 0; this.puffs = 0;
    built?.links.get(cab.link)?.add(this.group);
    this.makeGauges(); this.makeGlass(); this.makeDoor(); this.makeBelt(own);
  }

  /** The half of a bought part that moves, and the place it turns about. Its points stand in the frame of the link, so a turn about P is a turn and a shift by P - R P. */
  moving(id, about) {
    const item = id && this.built?.byId.get(id); if (!item?.tints) return null;
    if (!item.mover) { item.divide('stick'); if (!item.mover) return null; item.build(); }
    const { min: a, max: b } = boundsOf(item.mover.node.geometry), p = about ?? V((a.x + b.x) / 2, (a.y + b.y) / 2, a.z + 0.045);
    return { item, p, turn(q) { const node = this.item.mover?.node; if (!node) return; node.quaternion.copy(q); node.position.copy(this.p).sub(_p.copy(this.p).applyQuaternion(q)); } };
  }

  // ---- gauges: three round ones and a lamp on a plate under the window

  makeGauges() {
    const c = this.canvas = document.createElement('canvas'); c.width = 768; c.height = 256;
    this.dial = new CanvasTexture(c); this.dial.colorSpace = SRGBColorSpace; this.dial.anisotropy = 4;
    const plate = new Mesh(new PlaneGeometry(0.372, 0.124), new MeshStandardMaterial({ map: this.dial, emissiveMap: this.dial, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.35 })), f = this.ahead;
    plate.name = 'gauges'; plate.position.set(...mm(this.cab.gauges)); plate.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(this.left.clone().negate(), V(f.x * 0.423, f.y * 0.423, 0.906), V(-f.x * 0.906, -f.y * 0.906, 0.423)));
    this.group.add(plate); this.now = { bar: 0, rpm: 0, heat: 20, oil: 1 };
    this.read({});
  }

  read(told) {
    Object.assign(this.now, told);
    const g = this.canvas.getContext('2d'), { bar, rpm, heat, oil } = this.now;
    const key = [bar / 4, rpm / 60, heat, oil * 40].map(Math.round).join();
    if (key === this.shown) return;
    this.shown = key;
    g.fillStyle = '#17181a'; g.fillRect(0, 0, 768, 256);
    [['bar', bar, 250, 210], ['rpm', rpm, 4500, 3600], ['\u00b0C', heat, 130, 105]].forEach(([word, x, all, red], i) => {
      const cx = 128 + i * 236, cy = 134, r = 98, at = (k) => (0.75 + 1.5 * k) * PI;
      g.fillStyle = '#ece7d8'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.lineWidth = 12; g.strokeStyle = '#c8402a'; g.beginPath(); g.arc(cx, cy, r - 14, at(red / all), at(1)); g.stroke();
      g.strokeStyle = '#222'; g.lineWidth = 4;
      for (let k = 0; k <= 10; k++) { const a = at(k / 10), q = k % 5 ? 16 : 26; g.beginPath(); g.moveTo(cx + cos(a) * (r - 6), cy + sin(a) * (r - 6)); g.lineTo(cx + cos(a) * (r - 6 - q), cy + sin(a) * (r - 6 - q)); g.stroke(); }
      g.fillStyle = '#222'; g.font = '600 32px sans-serif'; g.textAlign = 'center'; g.fillText(word, cx, cy + 66);
      const a = at(clamp(x / all, 0, 1.02)); g.strokeStyle = '#b3261e'; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - cos(a) * 18, cy - sin(a) * 18); g.lineTo(cx + cos(a) * (r - 24), cy + sin(a) * (r - 24)); g.stroke();
      g.fillStyle = '#222'; g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.fill();
    });
    g.fillStyle = '#2b2d30'; g.fillRect(716, 40, 28, 190); g.fillStyle = oil < 0.35 ? '#e0452b' : '#d9a019'; g.fillRect(716, 40 + 190 * (1 - clamp(oil)), 28, 190 * clamp(oil));
    this.dial.needsUpdate = true;
  }

  // ---- glass: cracks are lines from where it was hit, more and longer with every blow. It holds until 260 J, then it is gone

  makeGlass() {
    const g = this.cab.glass ?? {}, item = this.built?.byId.get(g.on), dress = (o) => Object.assign(new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#f3fbff', transparent: true, opacity: 0.85 })), { frustumCulled: false, renderOrder: 4 });
    this.pane = new Group(); this.lines = dress(); this.pane.add(this.lines); this.hits = 0; this.whole = true; this.segments = []; this.seed = 7; this.high = null;
    if (item && this.sees(item)) { (item.node ?? this.group).add(this.pane); return; }
    this.group.add(this.pane); if (!g.at) { this.half = [0.3, 0.2]; this.edge = []; this.whole = false; this.none = true; return; }      // a cab without a window: nothing to break
    this.pane.position.set(...mm(g.at)); this.pane.rotation.set(0, (-(g.tilt ?? 0) * PI) / 180, this.yaw, 'ZYX');
    const { size = [600, 400] } = g; this.edge = (g.outline ?? [[size[0] / 2, -size[1] / 2], [-size[0] / 2, -size[1] / 2], [-size[0] / 2, size[1] / 2], [size[0] / 2, size[1] / 2]]).map(mm);
    this.half = [0, 1].map((k) => max(...this.edge.map((p) => abs(p[k]))));
  }

  // The pane of the part itself: a clear plate, or the glass in a tailgate or a door, which gets a body of its own to be clear and to be gone. Where it lies is measured on it
  sees(item) {
    if (item.clear) this.glass = item.node;
    else {
      const k = item.tints?.list.findIndex((e) => e.name === 'polycarbonate' || e.look === lookIndex('polycarbonate')) ?? -1; if (k < 0) return false;
      if (!item.mover) { item.divide('pane', (t) => item.tints.of[t] === k); if (!item.mover) return false; }
      const m = item.mover; m.node.material = clearMaterial(item.frame, { seed: item.seed, tint: '#6f878c', clean: 1 }); m.u = m.node.material.userData.u; m.node.castShadow = false; m.node.renderOrder = 3; item.build(); this.glass = m.node;
    }
    const at = this.glass.geometry.attributes.position, seat = V(...mm(this.cab.seat)), n = at.count; if (n < 9) return false;
    const mid = V(), out = V(), a = V(), b = V(), c = V(), tri = []; let all = 0;
    const get = (i, v) => v.fromBufferAttribute(at, this.glass.geometry.index ? this.glass.geometry.index.getX(i) : i), many = this.glass.geometry.index?.count ?? n;
    for (let i = 0; i < many; i += 3) { get(i, a); get(i + 1, b); get(i + 2, c); const cross = b.clone().sub(a).cross(c.clone().sub(a)), size = cross.length(); if (size < 1e-10) continue; tri.push([a.clone(), b.clone(), c.clone(), cross.divideScalar(size), size]); mid.addScaledVector(a, size / 3).addScaledVector(b, size / 3).addScaledVector(c, size / 3); all += size; }
    if (!tri.length) return false; mid.divideScalar(all);
    const away = mid.clone().sub(seat).setZ(0).normalize(); for (const [, , , w, size] of tri) if (w.dot(away) > 0.3) out.addScaledVector(w, size);      // the outer face: what looks away from the pilot
    if (out.length() < 1e-9) return false; out.normalize();
    const y = V(0, 0, 1).cross(out).normalize(), z = out.clone().cross(y), flat = (p) => { const d = p.clone().sub(mid); return [d.dot(y), d.dot(z), d.dot(out)]; };
    this.pane.position.copy(mid); this.pane.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(out, y, z));
    const face = tri.filter((t) => t[3].dot(out) > 0.5).map((t) => t.slice(0, 3).map(flat)); this.edge = hullOf(face.flat()); this.half = [0, 1].map((k) => max(...this.edge.map((p) => abs(p[k]))));
    // how far the pane bulges at a place: a car's is bent, and a crack lies on it
    this.high = ([u, v]) => { for (const [p, q, w] of face) { const d = (q[0] - p[0]) * (w[1] - p[1]) - (w[0] - p[0]) * (q[1] - p[1]); if (abs(d) < 1e-9) continue; const j = ((u - p[0]) * (w[1] - p[1]) - (w[0] - p[0]) * (v - p[1])) / d, k = ((q[0] - p[0]) * (v - p[1]) - (u - p[0]) * (q[1] - p[1])) / d; if (j >= -1e-3 && k >= -1e-3 && j + k <= 1.002) return p[2] + j * (q[2] - p[2]) + k * (w[2] - p[2]); } return 0; };
    return true;
  }

  /** A blow somewhere in the world. Only what lands on the pane counts, with a hand's breadth round it, as a bar in front of it passes the shock on. */
  struck(at, J, way = null) {
    if (!this.whole) return true;
    this.pane.updateWorldMatrix(true, false); const p = this.pane.worldToLocal(_p.copy(at)); if (abs(p.x) > 0.25 || abs(p.y) > this.half[0] + 0.1 || abs(p.z) > this.half[1] + 0.1) return true;
    return this.crack([p.y, p.z], J, way);
  }

  // It goes to crumbs, as car glass does: they fly on the way the blow went, and fall
  burst(way) {
    if (this.glass) this.glass.visible = false;
    const n = 220, [w, h] = this.half, m = this.crumbs = new InstancedMesh(new BoxGeometry(0.004, 0.011, 0.009), new MeshStandardMaterial({ color: '#cfe6ea', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.8 }), n); m.frustumCulled = false;
    this.pane.add(m); const push = way ? _p.copy(way).applyQuaternion(this.pane.getWorldQuaternion(new Quaternion()).invert()).normalize().clone() : V(-1, 0, 0);
    this.fall = { t: 0, bits: Array.from({ length: n }, () => ({ at: V(0, (2 * this.random() - 1) * w, (2 * this.random() - 1) * h), v: V(push.x * 2.2 * this.random() + this.random() - 0.5, push.y * 1.6 * this.random() + this.random() - 0.5, push.z + 1.2 * this.random()), q: new Quaternion().setFromAxisAngle(V(this.random(), this.random(), 1).normalize(), 6 * this.random()) })) };
  }

  falls(dt) {
    const f = this.fall; if (!f) return; f.t += dt;
    if (f.t > 1.6) { this.crumbs.removeFromParent(); this.crumbs.geometry.dispose(); this.crumbs.material.dispose(); this.crumbs = this.fall = null; return; }
    const down = _p.set(0, 0, -9.81).applyQuaternion(this.pane.getWorldQuaternion(_t).invert());
    f.bits.forEach((b, i) => { b.v.addScaledVector(down, dt); b.at.addScaledVector(b.v, dt); this.crumbs.setMatrixAt(i, _w.compose(b.at, b.q, ONE)); }); this.crumbs.instanceMatrix.needsUpdate = true; this.crumbs.material.opacity = 0.8 * (1 - smooth(1.1, 1.6, f.t));
  }

  // ---- the door: the items of the design that swing aside while somebody climbs in

  makeDoor() {
    const d = this.cab.door, items = (d?.on ?? []).map((id) => this.built?.byId.get(id)?.node).filter(Boolean);
    this.door = items.length ? { items, at: V(...mm(d.hinge)), axis: V(...d.axis).normalize(), far: (d.open * PI) / 180, k: 0 } : null;
  }

  open(k) {
    const d = this.door; if (!d || k === d.k) return; d.k = k; _t.setFromAxisAngle(d.axis, d.far * k);
    for (const o of d.items) { o.quaternion.copy(_t); o.position.copy(d.at).sub(_p.copy(d.at).applyQuaternion(_t)); }
  }

  // ---- the exhaust

  smoke(fx, dt) {
    const at = this.cab.stack; if (!at || !fx?.puff || !(this.now.rpm > 300)) return;
    const work = clamp(max(this.now.bar / 210, this.load ?? this.th * 0.5)), rate = 5 + 15 * work; this.puffs += dt * rate;
    if (this.puffs < 1) return; const place = this.group.localToWorld(V(...mm(at))), up = V(0, 0, 1).applyQuaternion(this.group.getWorldQuaternion(_t));
    for (; this.puffs >= 1; this.puffs--) fx.puff(place, { speed: [up.x * (0.8 + work), up.y * (0.8 + work), up.z * (0.8 + 1.4 * work)], from: 0.035, to: 0.22 + 0.25 * work, life: 1.1 + 0.8 * work, thick: 0.05 + 0.16 * work, colour: work > 0.75 ? '#3c3b3a' : '#7d7c7a', spread: 0.01 });
  }

  random() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  crack([y, z], J, way = null) {
    if (!this.whole) return false; this.hits += J;
    if (this.hits > 260) { this.whole = false; this.segments = []; this.draw(); this.burst(way); return false; }
    const n = Math.round(7 + J / 9), far = 0.08 + J / 260, [w, h] = this.half, inside = (p) => this.edge.reduce((yes, a, i, all) => { const b = all[(i + 1) % all.length]; return a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0] ? !yes : yes; }, false), rings = [];
    for (let i = 0; i < n; i++) {
      let a = (i / n) * 2 * PI + this.random() * 0.5, p = [clamp(y, -w, w), clamp(z, -h, h)], left = far * (0.45 + 0.75 * this.random()), at = 0;
      while (left > 0) {
        const l = min(left, 0.02 + 0.03 * this.random()), q = [p[0] + cos(a) * l, p[1] + sin(a) * l];
        if (!inside(q)) break;
        this.segments.push(p, q); at += l; left -= l; p = q; a += (this.random() - 0.5) * 0.55;
        (rings[Math.floor(at / 0.05)] ??= []).push([i, q]);
        if (this.random() < 0.10 + J / 900) { const b = a + (this.random() < 0.5 ? 1 : -1) * 0.7, e = [q[0] + cos(b) * 0.05, q[1] + sin(b) * 0.05]; if (inside(e)) this.segments.push(q, e); }
      }
    }
    for (const ring of rings.slice(0, 3)) for (let i = 1; i < (ring?.length ?? 0); i++) if (ring[i][0] - ring[i - 1][0] === 1 && this.random() < 0.7) this.segments.push(ring[i - 1][1], ring[i][1]);
    this.draw();
    return true;
  }

  draw() { this.lines.geometry.dispose(); this.lines.geometry = new BufferGeometry(); this.lines.geometry.setAttribute('position', new Float32BufferAttribute(this.segments.flatMap((p) => [(this.high?.(p) ?? 0) + 0.0015, p[0], p[1]]), 3)); }

  // ---- the belt: from both sides of the seat over the scarf to a buckle in front. Not over the shoulders: there are none, and there are the eyes

  makeBelt() {
    const red = new MeshStandardMaterial({ color: '#23272d', roughness: 0.8, side: DoubleSide });
    this.straps = [1, -1].map(() => { const m = new Mesh(new BufferGeometry(), red); m.castShadow = true; m.frustumCulled = false; this.group.add(m); return m; });
    this.buckle = new Mesh(new CylinderGeometry(0.026, 0.026, 0.014, 20), new MeshStandardMaterial({ color: '#7d848c', metalness: 0.8, roughness: 0.55 })); this.buckle.rotation.set(0, 0, PI / 2); this.group.add(this.buckle);
    this.belted = 0;
  }

  /** at: the middle of the body in the frame of the cab, r: how far it is from there to the outside of the scarf, which is where the belt lies, bend: how the body leans in the cab. */
  belt(at, r, bend) {
    const [sx, sy, sz] = mm(this.cab.seat), k = this.belted, low = at.z - 0.066, leans = (p) => (bend ? p.sub(at).applyQuaternion(bend).add(at) : p), front = leans(V(at.x + r + 0.010, at.y, low));
    this.buckle.position.copy(front).lerp(V(sx + 0.02, sy + 0.21, sz + 0.03), 1 - k); this.buckle.visible = !this.inside; this.buckle.rotation.set(0, 0, PI / 2); if (bend) this.buckle.quaternion.premultiply(bend);
    this.straps.forEach((m, i) => {
      m.visible = !this.inside;                     // seen from the pilot's own eyes it lies under them like a steering wheel and hides the gauges
      const s = i ? -1 : 1, anchor = V(sx - 0.10, sy + s * 0.205, sz + 0.005);
      const hang = [anchor, V(sx - 0.07, sy + s * 0.22, sz + 0.05), V(sx - 0.02, sy + s * 0.225, sz + 0.06), V(sx + 0.05, sy + s * 0.22, sz + 0.03), V(sx + 0.10, sy + s * 0.21, sz + 0.012)];
      const worn = [anchor, leans(V(at.x - 0.02, at.y + s * (r + 0.008), low - 0.012)), leans(V(at.x + r * 0.42, at.y + s * (r * 0.92 + 0.004), low)), leans(V(at.x + r * 0.84, at.y + s * r * 0.56, low)), front.clone().add(V(-0.005, s * 0.016, 0))];
      const line = new CatmullRomCurve3(hang.map((p, n) => p.lerp(worn[n], k))), g = new TubeGeometry(line, 24, 0.006, 6), p = g.attributes.position, mid = V();
      for (let n = 0; n <= 24; n++) { line.getPointAt(n / 24, mid); for (let q = 0; q <= 6; q++) { const v = n * 7 + q; p.setZ(v, mid.z + 3.4 * (p.getZ(v) - mid.z)); } }      // a strap is flat: 40 mm high, 12 thick
      m.geometry.dispose(); m.geometry = g;
    });
  }

  // ---- what the program asks for

  command({ l, r, p, th } = {}) {
    if (l) this.levers.l.to = [...l]; if (r) this.levers.r.to = [...r];
    if (p) this.pedals.forEach((q, i) => { q.to = p[2 * i] ?? 0; });
    if (th != null) this.th = th;
  }

  /** Its seat has come off the machine: the piece it flies away on, false when there is nothing left of it, null while it is where it belongs */
  get torn() { const s = this.built?.byId?.get(this.cab.on?.seat); return !s?.gone ? null : s.node.parent && s.node.visible && s.node.parent !== this.built.links.get(this.cab.link) ? s.node.parent : false; }
  /** Will it be off at t, by the tape? track: show/track.js */
  off(track, side, t) { const id = this.cab.on?.seat; return Boolean(id && track?.losses?.some((l) => l.side === side && l.t <= t && l.items.includes(id))); }

  /** What the tape says at this second. While it falls or lies nobody orders anything: then every lever goes back to the middle, as its spring does. */
  tells(told, gauge) {
    if (told) this.command(told.cab ?? IDLE);
    if (!gauge) return;
    const e = Object.values(gauge.engines ?? {})[0], { oil } = gauge; if (oil?.l) this.full = max(this.full ?? 0, oil.l);
    this.read({ bar: gauge.bar || oil?.bar || 0, rpm: e?.rpm ?? 0, heat: e?.C ?? oil?.C ?? 20, oil: this.full ? oil.l / this.full : 1 }); this.load = e?.on ? e.load ?? 0 : 0;
  }

  // The lever stands where the order is within one picture (95 % of the way in a sixtieth of a second): valve and hand are the same thing
  step(dt) {
    const k60 = near(180, dt);
    for (const k of ['l', 'r']) {
      const s = this.levers[k]; for (let i = 0; i < 5; i++) s.x[i] += (clamp(s.to[i] ?? 0, -1, 1) - s.x[i]) * k60;
      s.turn.setFromAxisAngle(this.left, s.x[0] * TILT).multiply(_t.setFromAxisAngle(this.ahead, -s.x[1] * TILT)).multiply(_t.setFromAxisAngle(UP, s.x[2] * 0.6));
      if (s.bought) s.bought.turn(s.turn); else { s.stick.quaternion.copy(s.turn); s.trigger.position.x = 0.018 - 0.006 * abs(s.x[4]); }
    }
    for (const q of this.pedals) { q.x += (q.to - q.x) * k60; if (q.bought) q.bought.turn(_t.setFromAxisAngle(this.left, 0.32 * q.x)); else q.node.quaternion.setFromAxisAngle(this.left, 0.32 * q.x - 0.35); }
    this.falls(dt); if (this.through && !--this.through && this.glass) this.glass.visible = this.whole;
    if (this.then) { const { then } = this; this.then = null; then(); }                        // the machines stand where they are in this picture: now whoever sits in them (show/people.js)
  }

  /** Where the glove of side k holds its lever, in the frame of the cab, and which way the stick points. */
  grip(k, at, up) { const s = this.levers[k]; up.set(0, 0, 1).applyQuaternion(s.turn); return at.copy(up).multiplyScalar(this.long - 0.018).add(s.at); }

  eye(out = V()) { const [x, y, z] = mm(this.cab.seat); return this.group.localToWorld(out.set(x, y, z + 0.30).addScaledVector(this.ahead, -0.02)); }
  over(out = V()) { const [x, y, z] = mm(this.cab.seat); return this.group.localToWorld(out.set(x, y, z + 0.45).addScaledVector(this.ahead, -0.30).addScaledVector(this.left, 0.25)); }      // over its left shoulder: gloves, gauges, glass and who stands behind it
  /** Two cameras bolted into the cab. 'over': behind the left shoulder, on what is in front of the glass; 'dash': on the pillar of the windscreen, back at whoever sits there. from, to: vectors to write in */
  lens(view, from, to) {
    const [x, y, z] = mm(this.cab.seat), place = (v, ahead, left, up) => v.set(x, y, z + up).addScaledVector(this.ahead, ahead).addScaledVector(this.left, left), dash = view === 'dash';
    const at = (this.spots ??= {})[view] ??= dash ? this.window(place) : this.free(place(V(), 0, 0, 0.24), place(V(), -0.13, 0.31, min(0.31, this.headroom - 0.12)));
    if (dash) this.clear();           // the lens is held against the pane
    this.group.localToWorld(from.copy(at)); this.group.localToWorld(dash ? place(to, 0.02, 0, 0.19) : place(to, 3, -0.35, -0.10)); return { from, to, fov: dash ? 60 : 72 };
  }

  /** For this picture the pane is not there: what is mirrored in it stays out, the cracks stay. */
  clear() { if (this.glass) { this.glass.visible = false; this.through = 3; } }

  /** Where a cabin lamp hangs and what it shines on, in the world: under the roof before the pilot, turned away from the glass */
  lamp() {
    const [x, y, z] = mm(this.cab.seat), at = (ahead, left, up) => this.group.localToWorld(V(x, y, z + up).addScaledVector(this.ahead, ahead).addScaledVector(this.left, left)).toArray();
    return { from: at(0.44, -0.20, this.headroom - 0.03), to: at(0.02, 0.02, 0.15) };
  }

  /** What of this machine's own link stands between two places (frame of the cab), glass left out: how far it is to the first of it, or Infinity */
  between(a, b, metal = this.metal()) {
    const from = this.group.localToWorld(a.clone()), way = this.group.localToWorld(b.clone()).sub(from), far = way.length(); RAY.set(from, way.divideScalar(far)); RAY.far = far;
    return RAY.intersectObjects(metal, true).find((h) => h.object.isMesh && h.object !== this.crumbs && h.object !== this.glass)?.distance ?? Infinity;
  }
  metal() { const link = this.built?.links.get(this.cab.link); link?.updateWorldMatrix(true, true); return (this.built?.states ?? []).filter((i) => i.node?.parent === link && i.node.visible).map((i) => i.node); }

  whole_() { this.built?.group?.updateWorldMatrix(true, true); return (this.built?.states ?? []).filter((i) => i.node?.visible).map((i) => i.node); }      // of the whole machine: arms, a boom, its tracks

  /** The way up to the seat, in the frame of the cab: way: places, steps: the top edge of the steps, out: which way they go down. Most designs only say where the seat is: then it goes over the side
      on which the least is in the way, from as far out as the machine is wide there */
  get entry() {
    if (this.entry_) return this.entry_; const c = this.cab, seat = V(...mm(c.seat)), to = (at) => (abs(at.y) > abs(at.x) ? V(0, Math.sign(at.y), 0) : V(Math.sign(at.x) || 1, 0, 0));
    if (c.way?.length) { const steps = c.steps ? V(...mm(c.steps)) : null; return (this.entry_ = { way: c.way.map((p) => V(...mm(p))), steps, out: steps && to(steps) }); }
    const all = this.whole_(), up = (h) => V(0, 0, h); let best = null;
    for (const [dir, dear] of [[this.left, 0], [this.left.clone().negate(), 0.05], [this.ahead, 0.25], [this.ahead.clone().negate(), 0.4]]) {
      const from = seat.clone().add(up(0.36)), free = min(1.8, this.between(from, from.clone().addScaledVector(dir, 1.8), all)); let edge = 0.6;
      for (const h of [-0.35, -0.1, 0.1]) { const far = seat.clone().addScaledVector(dir, 4).add(up(h)); edge = max(edge, 4 - min(4, this.between(far, seat.clone().add(up(h)), all))); }
      const v = free - dear - 0.25 * edge; if (!best || v > best.v) best = { v, dir, edge: min(edge, 2.6) };
    }
    const { dir, edge } = best, n = max(1, Math.round((edge - 0.3) / 0.6)), way = Array.from({ length: n + 1 }, (_, i) => seat.clone().addScaledVector(dir, edge + 0.25 - ((edge - 0.3) * i) / n).add(up(i ? 0.42 : 0.24)));
    return (this.entry_ = { way, steps: seat.clone().addScaledVector(dir, edge + 0.15).add(up(-0.12)), out: dir.clone() });
  }

  /** Where a lens stands outside while somebody climbs in, m in the world: from there one sees the seat, whoever sits down in it from before, and as much as possible of the way up. Every machine has its
      boom, its arms and its roof somewhere else, so the place is looked for, most promising first: a second of work, so it stops after each place (show/entrance.js). inside(at): may a lens stand there? → { v, at } */
  *outside(inside = () => true) {
    const seat = V(...mm(this.cab.seat)), { way, steps, out } = this.entry, swings = new Set(this.door?.items), all = this.whole_().filter((n) => !swings.has(n)), put = (a, l, u) => seat.clone().addScaledVector(this.ahead, a).addScaledVector(this.left, l).add(V(0, 0, u)), see = [[put(0.10, 0, 0.34), 3], [put(0.16, 0, 0.20), 3], [put(0.1, 0.16, 0.12), 1], [put(0.1, -0.16, 0.12), 1], ...way.map((p) => [p.clone().add(V(0, 0, 0.1)), 1.2])];
    const all_ = []; let best = null; const sum = see.reduce((s, [, w]) => s + w, 0), along = out ? atan2(out.dot(this.left), out.dot(this.ahead)) : null, foot = steps?.clone().addScaledVector(out, 1.6), line = steps && new Line3(steps, foot);
    // 1: metal, 0.5: some other pane, which is a dark mirror from outside, 0: nothing, or the windscreen, see clear(). From the pilot out to the lens, or a lens inside of a box would see everything
    const hid = (p, at) => { const from = this.group.localToWorld(p.clone()), to = this.group.localToWorld(at.clone()).sub(from), long = to.length(); RAY.set(from, to.divideScalar(long)); RAY.far = long; let k = 0; for (const h of RAY.intersectObjects(all, true)) { if (!h.object.isMesh || h.object === this.crumbs || h.object === this.glass) continue; if (!h.object.material?.transparent) return 1; k = 0.5; } return k; };
    for (const far of [2.5, 3.2, 4.0]) for (const up of [0.75, 0.1, -0.6]) for (let k = 0; k < 16; k++) {
      const a = wrap((k / 16) * 2 * PI + 0.2), at = put(cos(a) * far, sin(a) * far, up), world = this.group.localToWorld(at.clone()); if (world.z < 0.6 || !inside(world) || (line && line.closestPointToPoint(at, true, _p).setZ(at.z).distanceTo(at) < 0.75)) continue;
      const most = 1 + 0.35 * cos(a) - (along !== null && abs(wrap(a - along)) < 0.45 ? 0.3 : 0) - (far - 2.5) * 0.12 - (up < 0 ? 0.1 : 0);      // from before; not up the steps from behind
      all_.push({ most, at, world });
    }
    for (const { most, at, world } of all_.sort((a, b) => b.most - a.most)) {
      if (best && most <= best.v) break; yield;
      let v = most; for (const [p, w] of see) { v -= (hid(p, at) * 1.8 * w) / sum; if (best && v <= best.v) break; }
      if (!best || v > best.v) best = { v, at: world };
    }
    return best;
  }

  /** From a towards b as far as nothing is in the way: no camera hangs outside a roof or in a bar. An arm's breadth is kept free all round */
  free(a, b, gap = 0.07) {
    const way = b.clone().sub(a), far = way.length(), u = V(-way.y, way.x, 0).normalize(), v = u.clone().cross(way).normalize(), on = b.clone().addScaledVector(way.divideScalar(far), gap); let least = far;
    for (const [p, q] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const by = u.clone().multiplyScalar(p * 0.045).addScaledVector(v, q * 0.045); least = min(least, this.between(a.clone().add(by), on.clone().add(by)) - gap); }
    return a.clone().addScaledVector(way, max(0.05, least));
  }

  /** The place before the windscreen from which most of whoever sits there is seen: both eyes first, then the mouth, the gloves, the buckle. Every cab has its bars and its roof somewhere else */
  window(place) {
    const seen = [[0.16, 0.07, 0.26, 3], [0.16, -0.07, 0.26, 3], [0.17, 0, 0.16, 2]].map(([a, l, z, w]) => [place(V(), a, l, z), w]);
    for (const k of ['l', 'r']) seen.push([this.levers[k].at.clone().add(V(0, 0, this.long)), 1]);
    let best = null, most = -1;
    for (const ahead of [0.70, 0.85]) for (const left of [0.24, -0.24, 0.08]) for (const up of [0.30, 0.18, 0.06]) {
      const at = place(V(), ahead, left, up); let n = 0.4 - abs(ahead - 0.70) - 0.5 * abs(left - 0.24) - abs(up - 0.30); for (const [p, w] of seen) if (this.between(p, at) === Infinity) n += w;
      if (n > most) { most = n; best = at; }
    }
    return best;
  }

  /** How high (m) it is free over the seat */
  get headroom() { const s = V(...mm(this.cab.seat)).add(V(0, 0, 0.30)); return this.high_ ??= 0.30 + s.distanceTo(this.free(s, s.clone().add(V(0.0, 0, 0.6)), 0.02)); }
  face(out = V()) { const [x, y, z] = mm(this.cab.seat); return this.group.localToWorld(out.set(x, y, z + 0.30).addScaledVector(this.ahead, 2.15).addScaledVector(this.left, 0.45)); }
  dispose() { this.pane.removeFromParent(); this.lines.geometry.dispose(); this.lines.material.dispose(); if (this.crumbs) { this.crumbs.geometry.dispose(); this.crumbs.material.dispose(); } this.group.removeFromParent(); this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.dial.dispose(); }
}

// The corners round a cloud of points, against the clock
function hullOf(points) {
  const ps = points.map(([a, b]) => [a, b]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const out = []; for (const p of list) { while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 1e-7) out.pop(); out.push(p); } out.pop(); return out; };
  return [...half(ps), ...half(ps.reverse())];
}
const boundsOf = (g) => { g.computeBoundingBox(); return g.boundingBox; };

const _a = V(), _b = V(), _c = V(), _x = V(), _y = V(), _z = V(), _m = new Matrix4(), _q = new Quaternion(), _r = new Quaternion();

/** How a body swings in its belt. s: { off, v } metres and m/s in the frame of the seat; pull: what throws it about besides its own weight in the seat, m/s²; dt no more than 5 ms. */
export function GIVES({ off, v }, pull, dt) {
  for (const k of [0, 1, 2]) { v[k] += (pull[k] - off[k] * GIVE.w ** 2 - 2 * GIVE.z * GIVE.w * v[k]) * dt; off[k] += v[k] * dt; }
  const far = hypot(...off); if (far > GIVE.most) for (const k of [0, 1, 2]) { off[k] *= GIVE.most / far; v[k] *= 0.5; }
}

export class CabPilot {
  constructor(worker, cab) {
    Object.assign(this, { worker, cab, figure: worker.figure, name: 'fight', shock: 0, flinch: 0, strain: 0, clock: 0, off: V(), swing: { off: [0, 0, 0], v: [0, 0, 0] }, turn: [0, 0], turnV: [0, 0], was: null, wasV: V(), pull: V(), hang: V(), bend: new Quaternion(), way: null, on: null });
    this.hands = { R: { q: new Quaternion(), at: V(), born: false }, L: { q: new Quaternion(), at: V(), born: false } };
    this.seat = V(...mm(cab.cab.seat)).setZ(cab.cab.seat[2] / 1000 + HIGH); this.at = this.seat.clone();
    cab.belted = 1;
    cab.lens('dash', V(), V()); cab.lens('over', V(), V());           // looked for now, not at the cut to them
    worker.pilot = this;                                             // from here on crew/worker.js leaves this one to us
  }

  /** The same seat in the same machine, made again (a replay). */
  sits(cab) { this.plan = null; this.under = null; this.flew = null; for (const { j, rest } of this.long ?? []) j.rest = rest; cab.belted = this.cab.belted; cab.inside = this.cab.inside; cab.spots = this.cab.spots; this.cab = cab; this.was = null; for (const h of Object.values(this.hands)) h.born = false; }

  /** Either what the tape says of the cab, or the call of Pilot: command(pose, t, told) with told.cab in it. */
  command(pose, t = 0, told = null) { const c = told?.cab ?? pose?.cab ?? (pose?.l ? pose : null); if (c) this.cab.command(c); }
  mood(name, { at = null } = {}) { this.name = name; this.on = at; if (name === 'won') this.figure.glad = 1; }
  /** Only what is seen on the face: what throws the body about is the cab itself, see step(). */
  event(ev) { const a = clamp((ev.dv ?? 0) / 0.8, 0, 1.2); if (ev.e === 'hit') { if (ev.at) this.cab.struck(_a.set(...ev.at), ev.J ?? 0, ev.way ? _b.set(...ev.way) : null); this.shock = max(this.shock, a); if (a > 0.25) this.winces(0.12 + 0.25 * a); } if (ev.e === 'down') { this.shock = 1.2; this.flinch = 0.45; } }

  /** In or out along the places of the design. Gives back how long it takes. */
  climb(which = 'in', before = []) {
    const path = [...before, ...this.cab.entry.way.map((p) => p.clone())]; path.push(this.seat.clone());
    const list = which === 'in' ? path : path.reverse(), lengths = list.slice(1).map((p, i) => 0.42 + 0.34 * p.distanceTo(list[i]));
    this.way = { which, list, lengths, t: 0, long: lengths.reduce((a, b) => a + b, 0) + (which === 'in' ? 1.5 : 1.0) };
    if (which === 'in') { this.at.copy(list[0]); this.cab.belted = 0; }
    return this.way.long;
  }

  /** Up from the floor: a flight of steps is rolled to where the design wants it, and up it goes, two steps at a time. floor: z of the hall in the world. → s until it is buckled up */
  boards(floor = 0) {
    this.seated(); const { steps: at, out } = this.cab.entry; if (!at) return this.climb('in');
    const node = this.cab.group, high = node.localToWorld(at.clone()).z - floor;
    if (high < 0.25) return this.climb('in');
    const steep = high > 1.2, rise = steep ? 0.25 : 0.17, going = 0.2, n = max(2, Math.round(high / rise)), r = high / n;
    this.stairs = rollingSteps(high, { rise, going }); this.stairs.position.copy(at); this.stairs.rotation.z = atan2(out.y, out.x); node.add(this.stairs);
    const hops = []; for (let i = n + 1; i > 0; i -= 2) hops.push(at.clone().addScaledVector(out, (i - 0.4) * going).add(V(0, 0, -min(i, n) * r + 0.17)));
    return this.climb('in', hops);
  }
  /** t s of the climb are over, by the clock of the evening, which leads it from then on: it waits at the foot of the steps until the lens is there */
  boarding(t) { if (this.way) { this.way.led = true; this.way.t = clamp(t, 0, this.way.long); } }
  seated() { if (this.way) { this.way = null; this.reach = null; this.cab.open(0); } this.out = false; this.at.copy(this.seat); this.cab.belted = 1; if (this.stairs) { this.stairs.removeFromParent(); this.stairs.traverse((o) => { o.geometry?.dispose(); }); this.stairs = null; } }

  // One hop after the other; the gloves are at the next place before the body is
  climbs(dt) {
    const w = this.way, wait = w.which === 'in' ? 0 : 0.7;
    if (!w.led) w.t += dt; this.cab.open(w.which === 'in' ? 1 - smooth(w.long - 0.65, w.long, w.t) : smooth(0.1, 0.8, w.t) * (1 - smooth(w.long - 0.4, w.long, w.t)));
    this.cab.belted = w.which === 'in' ? smooth(w.long - 1.5, w.long - 0.65, w.t) :      // first the belt, then the door: one sees it through the open one
      1 - smooth(0, 0.6, w.t);
    let t = max(0, w.t - wait), i = 0;
    while (i < w.lengths.length - 1 && t > w.lengths[i]) t -= w.lengths[i++];
    const k = clamp(t / w.lengths[i]), go = smooth(0.18, 0.92, k), a = w.list[i], b = w.list[i + 1];
    this.at.lerpVectors(a, b, go); this.at.z += 0.13 * sin(PI * go) + (b.z > a.z ? 0.10 * sin(PI * go) : 0);
    this.reach = { to: b, k: smooth(0, 0.3, k) * (1 - smooth(0.85, 1, k)), side: i % 2 };
    this.figure.sqv += k < 0.16 ? -dt * 9 : k > 0.95 ? -dt * 5 : 0;
    if (w.t >= w.long) { this.cab.open(0); this.way = null; this.reach = null; this.at.copy(w.list.at(-1)); this.out = w.which === 'out'; }
  }

  step(dt) {
    const { figure: f, cab } = this, { torn } = cab, sits = !this.way && !this.out, node = this.node = torn || cab.group;
    dt = min(dt, 0.1); this.clock += dt;
    // the seat has been torn off: whoever is belted to it goes down with it. Nothing left of it: nobody sits in the air
    if (torn !== null && torn !== this.flew) { this.flew = torn; this.was = null; this.shock = 1.2; if (torn) torn.add(...cab.straps, cab.buckle); }
    // … and nobody is there either while a body is still being sewn (a busy computer): no belt round nothing, no gloves by themselves
    this.nobody = torn === false || Boolean(f.stage?.renderer && !f.body); f.time += dt;
    for (const [n, rate] of [['shock', 1.6], ['flinch', 1], ['strain', 1.5]]) this[n] = max(0, this[n] - dt * rate);
    cab.step(dt);
    if (this.way) this.climbs(dt);
    node.updateWorldMatrix(true, false);
    node.matrixWorld.decompose(_a, _r, _b);
    // how the seat itself is moved: the body stays behind, the belt takes it along
    const spot = _c.copy(this.seat).applyMatrix4(node.matrixWorld);
    if (this.was && dt > 1e-4) {
      const v = _a.copy(spot).sub(this.was).divideScalar(dt), acc = _b.copy(v).sub(this.wasV).divideScalar(dt).applyQuaternion(_q.copy(_r).invert());
      if (acc.length() < 400) this.pull.lerp(acc, near(60, dt));
      this.wasV.copy(v);
    }
    this.was = (this.was ?? V()).copy(spot);
    // and where its weight goes: upright into the seat, in a machine that has gone over into the belt
    const hang = this.hang.set(0, 0, -9.81).applyQuaternion(_q.copy(_r).invert()); hang.z += 9.81;
    const n = max(1, Math.ceil(dt / 0.004)), e = dt / n, air = max(0.012, cab.headroom - HIGH - f.head.distanceTo(f.pos) - 0.03);      // no head goes through a roof
    for (let i = 0; i < n; i++) {
      GIVES(this.swing, [hang.x - this.pull.x, hang.y - this.pull.y, hang.z - this.pull.z], e); this.off.fromArray(this.swing.off); this.off.z = min(this.off.z, air);
      [['x', 0], ['y', 1]].forEach(([k, j]) => { this.turnV[j] += ((hang[k] - this.pull[k]) * 5.5 - this.turn[j] * 150 - 7 * this.turnV[j]) * e; this.turn[j] = clamp(this.turn[j] + this.turnV[j] * e, -0.7, 0.7); });
    }
    const hard = this.pull.length(); if (hard > 14) this.shock = max(this.shock, clamp((hard - 8) / 50));       // a rough ride makes big eyes. Shut they are only for a real knock, see winces()
    if (hard > 38) this.winces(0.1 + 0.1 * clamp(hard / 80));

    // the levers it pulls take the body along a little
    const work = ['l', 'r'].map((k) => cab.levers[k].x), push = (work[0][0] + work[1][0]) / 2, lean = -(work[0][1] + work[1][1]) / 2, hold = sits ? 1 : 0;
    this.strain = max(this.strain, clamp(max(...work.map((x) => hypot(x[0], x[1]))) - 0.6) * 1.6);
    const local = _a.copy(this.way || this.out ? this.at : this.seat).addScaledVector(this.off, hold).add(_b.set(0.030 * push, 0.022 * lean, 0.004 * sin(this.clock * 2.1)).multiplyScalar(hold)), old = _y.copy(f.pos);
    this.inside = (this.inside ?? V()).copy(local);
    f.pos.copy(local).applyMatrix4(node.matrixWorld);
    if (dt > 0) { if (old.distanceTo(f.pos) > 0.5 + 12 * dt) f.vel.set(0, 0, 0); else f.vel.lerp(_c.copy(f.pos).sub(old).divideScalar(dt), near(45, dt)); f.acc.set(0, 0, 0); }      // put into the seat from the shop is no movement

    // which way it sits: with the cab, and whoever climbs looks where it goes
    const bend = this.bend.setFromAxisAngle(cab.left, hold * (this.turn[0] * 0.8 + 0.10 * push)).multiply(_t.setFromAxisAngle(cab.ahead, hold * (this.turn[1] * -0.8 - 0.10 * lean)));
    _q.copy(_r).multiply(bend);                                      // leaned in the cab, then turned with it: added to the angles it leans the wrong way as soon as the machine is past the vertical
    const fore = _x.copy(cab.ahead).applyQuaternion(_q), up = _z.set(0, 0, 1).applyQuaternion(_q), side = _y.copy(cab.left).applyQuaternion(_q), yaw = atan2(fore.y, fore.x), aim = this.way ? this.wayYaw(yaw) : yaw + 0.10 * (work[1][0] - work[0][0]);
    f.yaw = this.way ? wrap(f.yaw + wrap(aim - f.yaw) * near(9, dt)) : wrap(aim); f.pitch = asin(clamp(fore.z, -1, 1)); f.tilt = atan2(side.z, up.z);
    f.spin.set(0, 0, 0); f.lean.set(0, 0, 0); f.yawV = 0;
    f.frame(); f.springs(dt); f.sq = clamp(f.sq + clamp(this.off.z * 0.9, -0.09, 0.06) * hold, -0.2, 0.16);
    this.ducks(); this.feels(dt);
    const state = f.state(); state.squash = clamp(state.squash, 0.76, 1.22); f.body?.move(dt, state);
    if (sits || this.way) cab.belt(this.inside, 0.186, bend);
    f.group.visible = !this.nobody; if (this.nobody) { for (const m of [...cab.straps, cab.buckle]) m.visible = false; for (const h of this.worker.lanes[0].pair.hands) h.mesh.visible = false; return; }

    const { pair } = this.worker.lanes[0];
    pair.shown = true; pair.follow(f, null); pair.step(dt);
    for (const k of ['R', 'L']) this.glove(k, pair[k], pair, dt);
    pair.settle(dt, this.worker.boil);
  }

  // Eyes shut for a moment. Two tonnes knock about all the time: whoever sits in them would never see where it goes
  winces(s) { if (this.clock < (this.winced ?? -9) + 1.4) return; this.winced = this.clock; this.flinch = max(this.flinch, s); }

  // Feelers, horns and tufts that are longer than the cab is high lie back under the roof, and stand up again outside
  ducks() {
    const { plan } = this.figure.body ?? {}; if (!plan?.joints) return;
    if (this.plan !== plan) {
      this.plan = plan; const unit = this.figure.state().unit * (this.figure.look?.size ?? 1), free = (this.cab.headroom - HIGH - GIVE.most) / unit;      // also when it hangs in its belt
      this.long = plan.joints.filter((j) => /antenna|frond|crest|balloon/.test(j.kind) && j.at[1] + j.dir[1] * j.len > free).map((j) => ({ j, rest: j.rest ?? null, k: clamp((j.at[1] + j.dir[1] * j.len - free) / (j.len || 1)) }));
    }
    const under = !this.way && !this.out; if (under === this.under) return; this.under = under;
    for (const { j, rest, k } of this.long) j.rest = under ? [(rest?.[0] ?? 0) - 0.9 - 1.2 * k, rest?.[1] ?? 0, rest?.[2] ?? 0] : rest;
  }

  wayYaw(cabYaw) { const i = this.way, last = i.list.at(-1); return i.which === 'in' && i.t > i.long - 1.8 ? cabYaw : atan2(last.y - this.at.y, last.x - this.at.x) + cabYaw; }

  // Eyes, lids, mouth. Eyes on the other machine, on the gauges when nothing happens
  feels(dt) {
    const f = this.figure;
    f.busy = true;
    if (this.on) f.eyesOn.copy(this.on.isVector3 ? this.on : _a.set(...this.on)); else f.eyesOn.copy(f.pos).addScaledVector(f.forward, 4);
    if (this.shock > 0.35) f.wide = max(f.wide, min(1, this.shock));
    if (this.name === 'won') { f.glad = 1; f.squint = 0; } else if (this.name === 'lost') { f.sad = min(1, f.sad + dt * 2); f.glad = 0; }
    f.feel(dt); f.look_(dt);
    f.shut = max(f.blinkT > 0 ? f.shut : 0, this.flinch > 0 ? 1 : 0);
    f.mouth = max(f.mouth * (1 - near(16, dt)), 0.55 * min(1, this.shock), 0.30 * this.strain);
  }

  // A glove holds its lever and goes with it. While it climbs it takes hold of the next place; when the round is won both go up
  glove(name, hand, pair, dt) {
    const s = name === 'R' ? -1 : 1, k = name === 'R' ? 'r' : 'l', h = this.hands[name], { node } = this, at = _a, up = _b, old = _c.copy(hand.p);
    if (!hand.born) { hand.born = true; hand.show = 0.05; hand.showV = 0; }
    let open = 0;
    this.cab.grip(k, at, up); _y.copy(up); _x.set(0.35, -s * 0.94, 0);                                  // the stick in the fist, the thumb over it, the back of the hand outwards
    if (this.way) {
      const r = this.reach, mine = (r.side === 0) === (name === 'R');
      at.set(0.10, s * 0.20, -0.02).add(this.at); if (r.k > 0) at.lerp(_z.copy(r.to).add(V(0.05, s * 0.10, -0.13)), r.k * (mine ? 1 : 0.7)); _y.set(0.6, 0, 0.8); _x.set(0.2, -s, 0); open = 1 - r.k;
      // in the seat: the left glove brings the belt over, the right one meets it at the buckle, a click, and then each takes its lever
      const t = this.way.which === 'in' ? this.way.t - (this.way.long - 1.5) : -1;
      if (t > 0) { const pulls = (s > 0 ? smooth(0, 0.18, t) : smooth(0.3, 0.7, t)) * (1 - smooth(0.95, 1.15, t)), lever = smooth(0.98, 1.4, t); at.lerp(_z.copy(this.cab.buckle.position).add(V(0.035, s * 0.035, 0)), pulls); this.cab.grip(k, _z, up); at.lerp(_z, lever); _y.lerp(up, lever); _x.lerp(_z.set(0.35, -s * 0.94, 0), lever); open = max(pulls, lever) > 0.5 ? 0 : 1; }
    } else if (this.flew) { at.set(0.17, s * 0.13, -0.04 + 0.01 * sin(this.clock * 9 + s)).add(this.inside ?? this.at); _y.set(0.7, -s * 0.5, 0.3); _x.set(0.2, 0, 1);      // no levers any more: it holds on to its belt
    } else if (this.out || this.name === 'won') { at.set(0.05, s * 0.24, 0.24 + 0.05 * sin(this.clock * 7 + s)).add(this.inside ?? this.at); _y.set(0.1, s * 0.25, 1); _x.set(0.8, 0, 0); open = 0; }
    at.applyMatrix4(node.matrixWorld); _y.applyQuaternion(_r).normalize(); _x.applyQuaternion(_r); _x.addScaledVector(_y, -_x.dot(_y)).normalize();
    const X = _x.multiplyScalar(-hand.side), Z = _z.crossVectors(X, _y).normalize();
    _q.setFromRotationMatrix(_m.makeBasis(X, _y, Z));
    if (h.born) h.q.slerp(_q, near(30, dt)); else h.q.copy(_q);
    if (h.born && (this.way || this.out || this.name === 'won')) h.at.lerp(at, near(22, dt)); else h.at.copy(at);
    hand.on = true; hand.stick = 1; hand.still = true; hand.touch = 1; hand.fast = 0;
    hand.q.copy(h.q); hand.p.set(0, 0, 0); hand.grip(up); hand.p.copy(h.at).sub(up);
    if (h.born && dt > 0) hand.v.lerp(old.sub(hand.p).divideScalar(-max(dt, 0.004)), near(40, dt)); else hand.v.set(0, 0, 0);
    h.born = true;
    pair.fingers(hand, { pose: open > 0.5 ? 'flat' : 'grip', thick: 0.0165, trigger: 1 - 0.5 * abs(this.cab.levers[k].x[4]) }, 1.6, dt, true);
  }

  get focus() { return this.figure.pos; }
  dispose() { this.seated(); this.worker.pilot = null; }
}

/** Steps on wheels, as stand beside a machine or a small plane: how the pilot gets up to the cab. They belong to the hall and are rolled away before the fight.
 *  high: metres up to the top step; the top edge lies at the origin, the steps go down along +x. */
export function rollingSteps(high, { wide = 0.62, rise = 0.17, going = 0.2, steel = null, paint = null, rubber = null } = {}) {
  const g = new Group(), n = Math.max(2, Math.round(high / rise)), r = high / n, dark = steel ?? new MeshStandardMaterial({ color: 0x3a3f44, metalness: 0.7, roughness: 0.5 }), gay = paint ?? new MeshStandardMaterial({ color: 0xd59a1f, roughness: 0.55 }), black = rubber ?? new MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 });
  const put = (geo, mat, x, y, z, ry = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const long = n * going, slope = atan2(high, long), len = hypot(high, long);
  for (let i = 0; i < n; i++) put(new BoxGeometry(going + 0.03, wide - 0.06, 0.025), dark, (i + 0.5) * going, 0, -i * r - 0.0125);                       // the treads
  for (const s of [-1, 1]) {
    put(new BoxGeometry(len, 0.035, 0.1), gay, long / 2 + 0.03, s * (wide / 2 - 0.015), -high / 2 - 0.05, slope);                                            // the stringers
    put(new BoxGeometry(0.05, 0.05, high - 0.08), gay, 0.04, s * (wide / 2 - 0.025), -high / 2 - 0.03);                                                       // the legs under the top step
    put(new BoxGeometry(len, 0.03, 0.03), gay, long / 2 + 0.05, s * (wide / 2 - 0.015), -high / 2 + 0.36, slope);                                            // the rail
    for (const x of [0.06, long / 2, long - 0.08]) put(new BoxGeometry(0.026, 0.026, 0.42), gay, x + 0.03, s * (wide / 2 - 0.015), (-x / long) * high + 0.16);
    for (const x of [0.06, long - 0.06]) { const w = put(new CylinderGeometry(0.06, 0.06, 0.035, 20), black, x, s * (wide / 2 + 0.01), -high + 0.06); w.castShadow = true; }
  }
  put(new BoxGeometry(long - 0.05, 0.04, 0.04), gay, long / 2, 0, -high + 0.1);
  return g;
}
