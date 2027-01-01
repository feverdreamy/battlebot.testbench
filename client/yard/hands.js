// The steel hands: cousins of the cartoon gloves, 1.6 m from wrist to fingertip, hung from a gantry.
//
// What a hand is, from the fingers back:
//   three fingers of three bones each, a thumb of three. White enamelled shells on the back, rubber on the inside, steel cheeks between them.
//   Every knuckle has a pin and a ram that turns it; the last joint of a finger follows the middle one over a coupling bar, as in real grippers.
//   The rams of the three knuckles lie side by side on the back of the hand, where a cartoon glove has its three stitches.
//   A lifting magnet in the palm for flat plate. A wrist that bends both ways on three rams under a rubber boot.
//   A thick cuff in the colour of whoever is driving. It is the slewing ring: behind it the wrist turns without end.
//   Forearm, elbow with one big ram, a mast that slides in and out of itself, a trolley, a bridge.
//
// steer({ at, up, palm, pose }) says where a glove is; update(dt) lets the steel follow with its weight. Nothing in here is animated by hand.
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Mesh, Quaternion, Vector3
} from 'three';
import { Shape, SURFACES, along, circle, clamp, mix, painted, plain, rect, rounded, TAU } from './kit.js';
import { BONES, HOLD_AT, POSES, ROOTS, thumbWays } from './pose.js';

const QUICK = 1.98;                                           // m/s: a steel hand is never quicker than 2

const NONE = new Vector3(), X = new Vector3(1, 0, 0), UP = new Vector3(0, 0, 1), DOWN = new Vector3(0, 0, -1);
export const FOREARM = 2.0, WRIST = [0, -.40, 0];
const KNUCKLES = ROOTS.slice(0, 3);
const W = .17;                                                                             // between the cheeks of a finger

// --- shapes --------------------------------------------------------------------------------------------------------

// an outline drawn in (along, towards the palm), pushed out sideways
const ON_SIDE = [90, 0, 90];

// the side view of a bone: round at both ends, slimmer between
function capsule(l, r0, r1, n = 7) {
  const a = Math.asin(clamp((r0 - r1) / l, -1, 1));
  return [
    ...circle(r1, n, [l, 0], -Math.PI / 2 + a, Math.PI / 2 - a), ...circle(r0, n, [0, 0], Math.PI / 2 - a, Math.PI * 1.5 + a)
  ];
}

// Half a sausage lying on its flat side: the white back of a bone
function backShell(s, from, to, half, high, tip = false) {
  const ring = (y, k, drop = 0) => {
    const arch = Array.from(
      { length: 11 },
      (_, i) => {
        const a = Math.PI * (i / 10), c = Math.cos(a), d = Math.sin(a);
        return [c * half * k * (1 + .06 * d), y, -.012 - drop - high * k * Math.abs(d) ** .72];
      }
    );
    return [...arch, [-half * k, y, .028], [half * k, y, .028]];
  };
  const e = Math.min(.03, (to - from) * .2), rings = [ring(from, .80), ring(from + e * .5, .95), ring(from + e * 1.3, 1.0)];
  if (tip) for (
    const [q, k] of [[.45, 1], [.66, .95], [.82, .83], [.93, .64], [1, .36]]
  ) rings.push(ring(mix(from, to, q), k, (1 - k) * -.02));
  else rings.push(ring(to - e * 1.3, .985), ring(to - e * .5, .93), ring(to, .78));
  s.skin('shell', rings, { crease: .75 });
}

function bone(l, k, last, thumb) {
  const s = new Shape(), half = W / 2 + .042, r0 = .078, r1 = last ? .058 : .068, reach = last ? l - .075 : l;
  for (const side of [-1, 1]) {
    const x = side * (W / 2 - .012);
    s.slab(
      'mill', capsule(reach, r0, r1), .024,
      {
        at: [x - .012, 0, 0], rot: ON_SIDE, bevel: .005, holes: reach > .2 && !last ? [circle(.024, 12, [reach * .5, .008])] : []
      }
    );
  }
  s.block('dark', [0, reach * .52, .004], [W - .05, reach * .62, .085], { bevel: .012 });
  s.rod('steel', [-W / 2 - .05, 0, 0], [W / 2 + .05, 0, 0], .034, { seg: 14 });                     // the pin and its two nuts
  for (const side of [-1, 1]) s.rod(
    'dark', [side * (W / 2 + .004), 0, 0], [side * (W / 2 + .034), 0, 0], .056, { seg: 6, bevel: .16 }
  );
  backShell(s, .078, last ? l + .012 : l - .070, half, last ? .088 : .098, last);
  // rubber, in blocks so that it can bend and let water out
  const from = .075, to = last ? l - .055 : l - .075, n = last ? 3 : 2, step = (to - from) / n;
  for (let i = 0; i < n; i++) s.block(
    'pad', [0, from + step * (i + .5), .072 + (last ? .004 : 0)], [W + .02, step - .016, .058], { bevel: .02 }
  );
  if (last) s.skin(
    'pad',
    [0, .4, .75, .95, 1].map(
      (q) => Array.from(
        { length: 12 },
        (_, i) => {
          const a = (-i / 12) * TAU, w = Math.sqrt(1 - (q * .97) ** 2);
          return [Math.cos(a) * (W / 2 + .012) * w, l - .06 + q * .075, .045 + Math.sin(a) * .055 * w];
        }
      )
    ),
    { crease: 1.4 }
  );
  if (k < 2 || thumb) s.block('dark', [0, l * .42, -.118], [.05, .085, .05], { bevel: .012 });        // the lug the ram pulls on
  return s;
}

function palmShape() {
  const s = new Shape();
  const outline = rounded(
    [
      [-.20, -.42], [.17, -.42], [.33, -.30], [.40, -.08], [.405, .13], [.24, .215], [0, .285], [-.26, .195], [-.405, .13],
      [-.40, -.12], [-.31, -.31]
    ],
    .12, 5
  );
  s.slab('dark', outline, .17, { at: [0, 0, -.085], bevel: .035 });
  const back = rounded(
    [
      [-.17, -.355], [.15, -.355], [.30, -.24], [.355, -.05], [.355, .055], [.20, .115], [0, .165], [-.21, .105], [-.355, .045],
      [-.35, -.10], [-.27, -.255]
    ],
    .10, 5
  );
  s.slab('shell', back, .085, { at: [0, 0, -.165], bevel: .05, crease: 1 });
  // forks for the fingers, saddles for their rams
  for (const [x, y] of KNUCKLES) {
    for (const side of [-1, 1]) s.slab(
      'mill', rounded([[-.16, -.075], [.0, -.082], [.075, -.03], [.075, .03], [.0, .082], [-.16, .07]], .05, 3), .026,
      { at: [x + side * (W / 2 + .038) - .013, y, 0], rot: ON_SIDE, bevel: .006 }
    );
    s.block('dark', [x * .94, -.15 + y * .28, -.178], [.10, .10, .06], { bevel: .014 });
  }
  // the valve block and its unions
  s.block('dark', [0, -.300, -.19], [.34, .085, .075], { bevel: .016 });
  for (let i = 0; i < 5; i++) s.rod('brass', [-.13 + i * .065, -.30, -.222], [-.13 + i * .065, -.30, -.262], .020, { seg: 6 });
  // inside of the hand: rubber round the magnet
  s.turn(
    'mill',
    [
      [0, .085], [.150, .085], [.156, .092], [.156, .118], [.148, .126], [.120, .126], [.118, .118], [.098, .118], [.096, .126],
      [0, .126]
    ],
    { at: [-.03, .0, 0], seg: 36 }
  );
  s.turn('copper', [[.097, .119], [.119, .119]], { at: [-.03, 0, 0], seg: 36 });
  for (const [x, y] of KNUCKLES) s.block('pad', [x, y - .115, .095], [.22, .10, .06], { bevel: .026 });
  s.block('pad', [-.285, -.05, .092], [.15, .20, .06], { bevel: .026 });
  s.block('pad', [-.02, -.285, .092], [.42, .16, .07], { bevel: .03 });
  s.block('pad', [.29, -.10, .090], [.12, .20, .06], { bevel: .026 });
  // the turret of the thumb
  s.turn('mill', [[0, -.10], [.115, -.10], [.125, -.09], [.125, .09], [.115, .10], [0, .10]], { at: [.27, -.16, .02], seg: 24 });
  s.turn('dark', [[0, .10], [.06, .10], [.065, .108], [.065, .125], [0, .13]], { at: [.27, -.16, .02], seg: 6 });
  for (const [x, y, z] of WRIST_LUGS) s.block('dark', [x, y, z], [.075, .075, .075], { bevel: .015 });
  return s;
}
const WRIST_LUGS = [[-.20, -.375, -.09], [.20, -.375, -.09], [0, -.375, .10]];

// y runs towards the hand, the wrist is at 0
function cuffShape() {
  // a profile turned round Z, laid along Y
  const steel = new Shape(), colour = new Shape(), boot = [[.10, .02]], lie = [-90, 0, 0];
  for (let k = 0; k < 6; k++) boot.push([.205 - k * .003, -.005 - k * .032], [.168, -.021 - k * .032]);
  steel.turn('hose', boot.reverse().map(([r, y]) => [r, y]), { rot: lie, seg: 28 });
  const roll = [];
  for (let k = 0; k <= 16; k++) {
    const a = -Math.PI * .5 + (k / 16) * Math.PI;
    roll.push([.300 + Math.cos(a) * .105, -.325 + Math.sin(a) * .120]);
  }
  colour.turn('paint', [[.20, -.445], ...roll, [.20, -.205]], { rot: lie, seg: 44 });
  steel.turn('mill', [[0, -.60], [.27, -.60], [.285, -.585], [.285, -.445], [.20, -.445]], { rot: lie, seg: 36 });
  steel.turn('steel', [[.19, -.21], [.262, -.21], [.262, -.196], [.18, -.196]], { rot: lie, seg: 36 });
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    steel.rod(
      'steel', [Math.cos(a) * .222, -.20, Math.sin(a) * .222], [Math.cos(a) * .222, -.176, Math.sin(a) * .222], .017, { seg: 6 }
    );
  }
  return { steel, colour };
}

// from the elbow at 0 towards the wrist
function forearmShape() {
  const s = new Shape(), end = FOREARM - .62;
  const box = (y, w, h, up = 0) => rounded(rect(w, h), .045, 3).map(([x, z]) => [x, y, z + up]);
  const rings = [
    box(-.16, .20, .22), box(-.10, .30, .34), box(.10, .32, .44, .03), box(.70, .32, .42, .02), box(end - .10, .30, .32),
    box(end, .27, .27)
  ].map((r) => [...r].reverse());
  s.skin('shell', rings, { crease: .6 });
  s.turn(
    'dark', [[0, end - .02], [.255, end - .02], [.275, end], [.275, end + .045], [0, end + .045]], { rot: [-90, 0, 0], seg: 32 }
  );
  s.rod('steel', [-.30, 0, 0], [.30, 0, 0], .075, { seg: 20 });
  for (const q of [-1, 1]) s.rod('dark', [q * .275, 0, 0], [q * .325, 0, 0], .115, { seg: 6 });
  s.block('dark', [0, .80, .27], [.12, .20, .14], { bevel: .02 });
  // stiffeners, and the hard pipes along the arm
  for (const q of [-1, 1]) {
    s.block('mill', [q * .168, .55, 0], [.02, .95, .16], { bevel: .006 });
    for (let i = 0; i < 3; i++) s.pipe(
      'steel',
      along(
        [
          [q * .10 + i * q * .035 - q * .06, .05, -.20], [q * .10 + i * q * .035 - q * .06, .5, -.215],
          [q * .10 + i * q * .035 - q * .06, end - .28, -.185]
        ],
        10
      ),
      .012, { seg: 6 }
    );
  }
  s.block('dark', [0, end - .20, -.19], [.26, .09, .08], { bevel: .014 });
  s.block('yellow', [0, .33, -.196], [.18, .30, .012], { bevel: .004 });
  return s;
}

function yokeShape() {                                                                               // elbow fork under the mast
  const s = new Shape();
  for (const q of [-1, 1]) s.slab(
    'mill', rounded([[-.17, -.17], [.17, -.17], [.19, .28], [.14, .52], [-.14, .52], [-.19, .28]], .10, 4), .05,
    { at: [q * .222 - .025, 0, 0], rot: ON_SIDE, bevel: .01 }
  );
  s.block('mill', [0, 0, .47], [.50, .34, .10], { bevel: .02 });
  s.turn('steel', [[0, .52], [.23, .52], [.24, .53], [.24, .59], [.23, .60], [0, .60]], { seg: 32 });
  s.block('dark', [0, .22, .50], [.16, .16, .14], { bevel: .02 });
  return s;
}

function mastShape(w, long, thick) {                                                                 // hangs down from 0
  const s = new Shape(), o = rounded(rect(w, w), .03, 3);
  s.slab('shell', o, long, { at: [0, 0, -long], bevel: .01 });
  s.block(thick ? 'mill' : 'steel', [0, 0, -long + .05], [w + .06, w + .06, .10], { bevel: .015 });
  for (const q of [-1, 1]) s.block('steel', [q * (w / 2 + .008), 0, -long / 2], [.016, w * .34, long - .1], { bevel: .004 });
  return s;
}

function trolleyShape() {
  const s = new Shape();
  s.block('yellow', [0, 0, .10], [.84, 1.30, .26], { bevel: .03 });
  s.block('mill', [0, 0, -.12], [.56, .56, .30], { bevel: .03 });
  for (const x of [-.40, .40]) for (const y of [-.48, .48]) s.rod(
    'steel', [x - .05, y, -.02], [x + .05, y, -.02], .13, { seg: 20 }
  );
  s.block('dark', [.10, -.42, .36], [.46, .34, .30], { bevel: .04 });
  s.rod('dark', [-.28, .10, .42], [.28, .10, .42], .16, { seg: 20 });
  s.rod('mill', [-.32, .10, .42], [-.28, .10, .42], .20, { seg: 20 });
  s.rod('mill', [.28, .10, .42], [.32, .10, .42], .20, { seg: 20 });
  return s;
}

// two box girders across the bay
// Narrow, because two of them share the rails: hands that work side by side bring them within a metre of each other
export const BRIDGE = .96;
function bridgeShape(span) {
  const s = new Shape();
  for (const q of [-1, 1]) {
    s.block('yellow', [q * .40, 0, -.02], [.13, span, .60], { bevel: .02 });
    s.block('steel', [q * .40, 0, .305], [.06, span - .3, .05], { bevel: .008 });
    for (let y = -span / 2 + 1; y < span / 2; y += 1) s.block(
      'yellow', [q * .40 + q * .07, y, -.02], [.015, .03, .54], { bevel: .004 }
    );
  }
  for (const e of [-1, 1]) {
    s.block('mill', [0, e * (span / 2 - .02), -.10], [BRIDGE, .34, .40], { bevel: .03 });
    for (const x of [-.29, .29]) s.rod(
      'steel', [x, e * (span / 2 - .02) - .09, -.32], [x, e * (span / 2 - .02) + .09, -.32], .17, { seg: 22 }
    );
    s.block('dark', [0, e * (span / 2 - .38), -.20], [.46, .30, .26], { bevel: .04 });
  }
  return s;
}

// --- rams and hoses, drawn from one point to another ---------------------------------------------------------------

// a barrel from a towards b, a bright rod out of it to b
export class Rams {
  constructor(parent, count = 60) {
    const tube = new CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2).translate(0, 0, .5), make = (surface) => {
      const g = tube.clone(), n = g.attributes.position.count, [
        colour, rough, metal, glow, paint
      ] = SURFACES[surface], c = new Color(colour);
      g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => c.toArray()[k % 3]), 3));
      g.setAttribute(
        'surf', new BufferAttribute(Float32Array.from({ length: n * 4 }, (_, k) => [rough, metal, glow, paint][k % 4]), 4)
      );
      g.setAttribute('paint', new InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3));
      const m = new InstancedMesh(g, plain, count);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      parent.add(m);
      return m;
    };
    this.barrels = make('dark'); this.rods = make('chrome'); this.collars = make('steel'); this.list = [];
    this.a = new Vector3();
    this.b = new Vector3();
    this.d = new Vector3();
    this.q = new Quaternion();
    this.m = new Matrix4();
    this.s = new Vector3();
  }

  // from, to: { node, p } a point in the frame of a node. long: of the barrel. bar: only a plain bar (couplings)
  add(from, to, r, long, bar = false) { this.list.push({ from, to, r, long, bar }); }

  update() {
    const { a, b, d, q, m, s } = this;
    this.list.forEach((ram, k) => {
      a.fromArray(ram.from.p).applyMatrix4(ram.from.node.matrixWorld);
      b.fromArray(ram.to.p).applyMatrix4(ram.to.node.matrixWorld);
      d.copy(b).sub(a); const l = d.length(); d.divideScalar(l || 1); q.setFromUnitVectors(UP, d);
      const barrel = ram.bar ? .001 : Math.min(ram.long, l - .02);
      this.barrels.setMatrixAt(k, m.compose(a, q, s.set(ram.r, ram.r, barrel)));
      this.rods.setMatrixAt(k, m.compose(a, q, s.set(ram.r * (ram.bar ? 1 : .52), ram.r * (ram.bar ? 1 : .52), l)));
      a.addScaledVector(d, barrel - .012);
      this.collars.setMatrixAt(
        k, m.compose(a, q, s.set(ram.r * (ram.bar ? .01 : 1.16), ram.r * (ram.bar ? .01 : 1.16), ram.bar ? .001 : .028))
      );
    });
    for (const mesh of [this.barrels, this.rods, this.collars]) {
      mesh.count = this.list.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const SEG = 16, RIM = 7;
// rubber that hangs, and comes after when its ends move
export class Hoses {
  constructor(parent, count = 32) {
    this.count = count; this.list = [];
    const rings = (SEG + 1) * RIM, g = this.g = new BufferGeometry(), index = [], [c, rough] = SURFACES.hose, colour = new Color(c);
    this.v = new Float32Array(count * rings * 3); this.n = new Float32Array(count * rings * 3);
    for (let h = 0; h < count; h++) for (let k = 0; k < SEG; k++) for (let s = 0; s < RIM; s++) {
      const o = h * rings, a = o + k * RIM + s, b = o + k * RIM + ((s + 1) % RIM);
      index.push(a, b, b + RIM, a, b + RIM, a + RIM);
    }
    g.setAttribute('position', new BufferAttribute(this.v, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('normal', new BufferAttribute(this.n, 3).setUsage(DynamicDrawUsage));
    g.setAttribute(
      'color', new BufferAttribute(Float32Array.from({ length: count * rings * 3 }, (_, k) => colour.toArray()[k % 3]), 3)
    );
    g.setAttribute(
      'surf', new BufferAttribute(Float32Array.from({ length: count * rings * 4 }, (_, k) => [rough, 0, 0, 0][k % 4]), 4)
    );
    g.setIndex(index);
    this.mesh = new Mesh(g, plain);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  // from, to: { node, p, d } point and the way it leaves. long: how much hose there is; what is too much hangs down
  add(from, to, r, long) { this.list.push({ from, to, r, long, mid: null, v: new Vector3() }); }

  update(dt) {
    const a = new Vector3(), b = new Vector3(), da = new Vector3(), db = new Vector3(), want = new Vector3(), p = [];
    this.list.forEach((hose, h) => {
      a.fromArray(hose.from.p).applyMatrix4(hose.from.node.matrixWorld);
      b.fromArray(hose.to.p).applyMatrix4(hose.to.node.matrixWorld);
      da.fromArray(hose.from.d).transformDirection(hose.from.node.matrixWorld);
      db.fromArray(hose.to.d).transformDirection(hose.to.node.matrixWorld);
      const gap = a.distanceTo(b), spare = Math.max(0, hose.long - gap), sag = Math.sqrt(
        spare * Math.max(gap, .1) * .375
      ) + spare * .30, reach = Math.min(.5 * hose.long, .12 + spare * .5);
      want.copy(a).add(b).multiplyScalar(.5).addScaledVector(da, reach * .6).addScaledVector(db, reach * .6); want.z -= sag * .7;
      if (!hose.mid) hose.mid = want.clone();
      const steps = Math.max(1, Math.ceil(dt / .012));
      for (let k = 0; k < steps; k++) {
        const s = dt / steps;
        hose.v.addScaledVector(want.clone().sub(hose.mid), 90 * s).multiplyScalar(Math.exp(-3.4 * s));
        hose.mid.addScaledVector(hose.v, s);
      }
      if (hose.mid.distanceTo(want) > hose.long * .5) { hose.mid.copy(want); hose.v.set(0, 0, 0); }
      p.length = 0;
      p.push(
        a.toArray(), a.clone().addScaledVector(da, reach * .45).toArray(), hose.mid.toArray(),
        b.clone().addScaledVector(db, reach * .45).toArray(), b.toArray()
      );
      this.lay(h, along(p, SEG), hose.r);
    });
    this.g.setDrawRange(0, this.list.length * SEG * RIM * 6);
    this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }

  lay(h, points, r) {
    let o = h * (SEG + 1) * RIM * 3; const x = new Vector3(), y = new Vector3(), z = new Vector3();
    points.forEach((p, k) => {
      const q = points[Math.min(k + 1, SEG)], w = points[Math.max(k - 1, 0)];
      z.set(q[0] - w[0], q[1] - w[1], q[2] - w[2]).normalize();
      if (!k) x.crossVectors(Math.abs(z.z) < .9 ? UP : X, z).normalize();
      y.crossVectors(z, x).normalize(); x.crossVectors(y, z).normalize();
      for (let s = 0; s < RIM; s++, o += 3) {
        const t = (s / RIM) * TAU, c = Math.cos(t), d = Math.sin(t);
        for (let i = 0; i < 3; i++) {
          const n = x.getComponent(i) * c + y.getComponent(i) * d;
          this.n[o + i] = n;
          this.v[o + i] = p[i] + n * r;
        }
      }
    });
  }
}

// --- one hand with its arm ------------------------------------------------------------------------------------------

// A weight on a spring: gets there late and a little too far, never faster than `top`
class Heavy {
  constructor(value, hz, damp, top) {
    this.x = value.clone();
    this.v = value.clone().multiplyScalar(0);
    Object.assign(this, { w: hz * TAU, damp, top });
    this.a = this.v.clone();
  }
  step(want, dt, slow = 1) {
    const w = this.w * slow;
    this.a.copy(want).sub(this.x).multiplyScalar(w * w).addScaledVector(this.v, -2 * this.damp * w);
    const most = this.top * w * .85, l = this.a.length(); if (l > most) this.a.multiplyScalar(most / l);
    this.v.addScaledVector(this.a, dt); const s = this.v.length(); if (s > this.top) this.v.multiplyScalar(this.top / s);
    this.x.addScaledVector(this.v, dt);
  }
}

// shapes are made once, both hands use them
const parts = {};
const shapeOf = (name, make) => (parts[name] ??= make());

export class SteelHand {
  // side: 1 the right one, −1 the left one. bay: { z height of the rails, y middle of the span, span }
  constructor(scene, side, { colour = '#d9480f', bay, rams, hoses, home = [side * 2.2, 0, 4] }) {
    Object.assign(this, { side, bay, rams, hoses });
    this.root = new Group(); scene.add(this.root);
    this.cuffPaint = painted(colour);
    const node = (parent, ...meshes) => { const g = new Group(); g.add(...meshes); parent.add(g); return g; };
    const make = (name, build) => {
      const g = shapeOf(name, () => build().geometry()), m = new Mesh(g, plain);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    this.hand = node(this.root, make('palm', palmShape)); this.hand.scale.x = side;
    const cuff = shapeOf('cuff', () => { const c = cuffShape(); return [c.steel.geometry(), c.colour.geometry()]; });
    this.cuff = node(
      this.root,
      ...cuff.map((g, k) => Object.assign(new Mesh(g, k ? this.cuffPaint : plain), { castShadow: true, receiveShadow: true }))
    );
    this.forearm = node(this.root, make('forearm', forearmShape)); this.yoke = node(this.root, make('yoke', yokeShape));
    this.mast = [['mast0', .60, 2.7, 1], ['mast1', .47, 2.5, 0], ['mast2', .36, 2.6, 0]].map(
      ([name, w, l, t]) => node(this.root, make(name, () => mastShape(w, l, t)))
    );
    this.trolley = node(this.root, make('trolley', trolleyShape));
    this.bridge = node(this.root, make('bridge' + bay.span, () => bridgeShape(bay.span)));
    this.digits = KNUCKLES.map((k, f) => this.digit(k, f, false, make)); this.digits.push(this.digit(ROOTS[3], 3, true, make));
    this.pipework();
    this.pose = new Float32Array(POSES.loose); this.speed = new Float32Array(20); this.goal = POSES.loose;
    this.want = {
      at: new Vector3(...home), up: new Vector3(0, .6, -.8).normalize(), palm: new Vector3(0, -.8, -.6).normalize(),
      pose: 'loose', spin: 0
    };
    this.at = new Heavy(new Vector3(...home), .95, .74, 2.0);
    this.turn = new Quaternion(); this.turned = new Vector3(); this.spin = 0; this.spinSpeed = 0;
    this.flex = new Vector3();
    this.flexing = new Vector3();
    this.load = 0;
    this.grip = null;
    this.busy = 0;
    this.hold = new Vector3(0, .3, .2);
    this.lean = new Vector3(); this.turn.copy(this.wanted()); this.update(1 / 60);
  }

  digit([x, y, z], f, thumb, make) {
    const base = new Group(); base.position.set(x, y, z); this.hand.add(base);
    let parent = base; const joints = [];
    BONES[f].forEach(
      (l, k) => {
        const g = new Group();
        g.add(make(`bone${f}${k}`, () => bone(l, k, k === 2, thumb)));
        g.position.y = k ? BONES[f][k - 1] : 0;
        parent.add(g);
        joints.push(g);
        parent = g;
      }
    );
    return { base, joints, thumb, f };
  }

  // Rams, coupling bars and hoses are hung between points of the parts and find their own length
  pipework() {
    const { rams, hoses, hand, cuff, forearm, yoke, side } = this, at = (node, p, d) => ({ node, p, d });
    this.digits.forEach(({ joints: [a, b, c], base, thumb, f }) => {
      const l = BONES[f];
      if (thumb) rams.add(at(base, [-.02, -.10, -.13]), at(a, [0, l[0] * .42, -.135]), .030, .16);
      else rams.add(
        at(hand, [KNUCKLES[f][0] * .94, -.15 + KNUCKLES[f][1] * .28, -.205]), at(a, [0, l[0] * .42, -.135]), .038, .27
      );
      rams.add(at(a, [0, l[0] * .60, -.128]), at(b, [0, l[1] * .42, -.135]), .028, .17);
      for (const q of [-1, 1]) rams.add(
        at(a, [q * (W / 2 + .052), l[0] * .82, .052]), at(c, [q * (W / 2 + .052), -.012, .050]), .013, 0, true
      );
      hoses.add(
        at(hand, [-.13 + f * .065, -.30, -.262], [0, .2, -1]),
        at(
          thumb ? base : hand, thumb ? [-.02, -.06, -.16] : [KNUCKLES[f][0] * .94 + .03, -.06, -.235],
          thumb ? [0, .3, -1] : [0, -.5, -1]
        ),
        .0125, thumb ? .50 : .34
      );
      hoses.add(at(a, [.03, l[0] * .16, -.120], [0, -.2, -1]), at(a, [.02, l[0] * .70, -.150], [0, -.3, -1]), .009, l[0] * .72);
    });
    WRIST_LUGS.forEach((p, k) => rams.add(at(cuff, [p[0] * 1.15 * side, -.30, p[2] * 2.2]), at(hand, p), .040, .16));
    rams.add(at(yoke, [0, .30, 1.02]), at(forearm, [0, .80, .34]), .085, .62);                         // the elbow
    rams.add(at(yoke, [0, .24, .56]), at(yoke, [0, .30, 1.02]), .05, .4);
    const end = FOREARM - .62;
    for (let k = 0; k < 4; k++) hoses.add(
      at(forearm, [(k - 1.5) * .062, end - .16, -.215], [0, .7, -.7]),
      at(hand, [(k - 1.5) * .07 * side, -.335, -.20], [0, -1, -.35]), .021, .98 + k * .03
    );
    for (let k = 0; k < 3; k++) hoses.add(
      at(yoke, [.12 - k * .11, -.20, .56], [0, -1, .1]), at(forearm, [.10 - k * .10, .14, -.20], [0, -.55, -.8]), .026,
      .98 + k * .07
    );
  }

  // Where the little glove is. Anything left out stays as it was. `pose` is a name or twenty numbers
  // hold: the point of the hand that is meant by `at`, when the pose has no name. lean: which way the arm leans, so that two hands have room
  steer({ at, up, palm, pose, spin, hold, lean = null }) {
    const w = this.want;
    w.lean = lean; if (hold) this.holdAt = hold;
    if (at) w.at.set(...at); if (up) w.up.set(...up).normalize(); if (palm) w.palm.set(...palm).normalize();
    if (pose) { w.pose = pose; this.goal = POSES[pose] ?? pose; }
    if (spin !== undefined) w.spin = spin;
  }

  // where the palm is when the glove is told this
  palmFor({ at, up, palm, hold }) {
    const y = new Vector3(...up).normalize(), z = new Vector3(...palm), h = hold ?? this.holdAt ?? [0, .3, .2]; z.addScaledVector(y, -z.dot(y)).normalize();
    return new Vector3(...at).addScaledVector(new Vector3().crossVectors(y, z), -h[0] * this.side).addScaledVector(y, -h[1]).addScaledVector(z, -h[2]);
  }

  wanted() {
    const { up, palm } = this.want, y = up.clone().normalize(), z = palm.clone().addScaledVector(y, -palm.dot(y)).normalize(), x = new Vector3().crossVectors(y, z);
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  }

  // A knock: what is hit pushes back
  knock(x, y, z) { this.flexing.add(new Vector3(x, y, z)); }

  update(dt) {
    const steps = Math.max(1, Math.ceil(dt / .009)), s = dt / steps;
    for (let k = 0; k < steps; k++) this.follow(s);
    this.arrange(dt);
  }

  follow(dt) {
    // fingers first: they are light. A finger that meets something stops there (the pose of a hold is the size of the thing)
    const slow = 1 / (1 + this.load * .5), w = 1.25 * TAU;
    for (let i = 0; i < 20; i++) {
      const a = (this.goal[i] - this.pose[i]) * w * w - 2 * .82 * w * this.speed[i];
      this.speed[i] = clamp(this.speed[i] + a * dt, -2.6, 2.6);
      this.pose[i] += this.speed[i] * dt;
    }
    // the way it is turned: the same weight on a spring, in turns
    const want = this.wanted(), d = want.multiply(this.turn.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const angle = 2 * Math.acos(clamp(d.w, -1, 1)), axis = new Vector3(d.x, d.y, d.z);
    if (axis.lengthSq() > 1e-12) axis.normalize();
    else axis.set(0, 0, 0);
    const wt = .8 * TAU * slow, push = axis.multiplyScalar(angle * wt * wt).addScaledVector(this.turned, -2 * .76 * wt);
    this.turned.addScaledVector(push, dt); if (this.turned.length() > 1.5) this.turned.setLength(1.5);
    const l = this.turned.length() * dt;
    if (l > 1e-9) this.turn.premultiply(new Quaternion().setFromAxisAngle(this.turned.clone().normalize(), l)).normalize();
    this.spinSpeed += clamp(this.want.spin - this.spinSpeed, -4 * dt, 4 * dt); this.spin += this.spinSpeed * dt;
    // the point it holds with, then where the wrist has to be for that
    const hold = HOLD_AT[this.want.pose] ?? this.holdAt ?? [0, .3, .2];
    this.hold.lerp(new Vector3(...hold), 1 - Math.exp(-dt * 2.6));
    this.at.step(this.want.at, dt, slow);
    this.lean.lerp(this.want.lean ?? NONE, 1 - Math.exp(-dt * 2.2));
    // the long arm gives a little: it hangs back when it starts and swings when it stops
    const f = 1.5 * TAU;
    this.flexing.addScaledVector(this.flex, -f * f * dt).addScaledVector(
      this.flexing, -2 * .13 * f * dt
    ).addScaledVector(this.at.a, -.22 * dt);
    this.flex.addScaledVector(this.flexing, dt);
    this.busy = mix(
      this.busy,
      clamp(this.at.v.length() / 1.2 + this.turned.length() * .5 + this.speed.reduce((a, q) => a + Math.abs(q), 0) * .05),
      1 - Math.exp(-dt * 9)
    );
  }

  arrange(dt) {
    const { side, bay } = this, q = this.turn.clone();
    if (this.spin) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), this.spin));
    const hold = this.hold.clone(); hold.x *= side; const palm = this.at.x.clone().add(this.flex).sub(hold.applyQuaternion(q));
    // the motors of the gantry do no more than that; what is left over follows in the next pictures
    this.late = this.was ? Math.max(0, palm.distanceTo(this.was) - QUICK * dt) : 0;
    if (this.late) palm.lerp(this.was, this.late / palm.distanceTo(this.was));
    this.was = palm.clone();
    this.hand.position.copy(palm); this.hand.quaternion.copy(q);
    this.bend();
    const wrist = new Vector3(...WRIST).applyQuaternion(q).add(palm), y = new Vector3(0, 1, 0).applyQuaternion(q);
    // the forearm would like to be straight behind the hand, but it hangs from above
    const a = y.clone().addScaledVector(DOWN, .55).add(this.lean).normalize(); a.z = clamp(a.z, -.94, -.34); const flat = Math.hypot(a.x, a.y);
    if (flat < 1e-3) a.set(0, .34, a.z); const k = Math.sqrt(1 - a.z * a.z) / Math.hypot(a.x, a.y); a.x *= k; a.y *= k;
    const h = new Vector3().crossVectors(a, UP).normalize(), top = new Vector3().crossVectors(h, a), elbow = wrist.clone().addScaledVector(a, -FOREARM);
    this.forearm.position.copy(elbow); this.forearm.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(h, a, top));
    const x = new Vector3(1, 0, 0).applyQuaternion(q); x.addScaledVector(a, -x.dot(a)).normalize();
    this.cuff.position.copy(wrist);
    this.cuff.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, a, new Vector3().crossVectors(x, a)));
    const front = new Vector3().crossVectors(UP, h);
    this.yoke.position.copy(elbow);
    this.yoke.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(h, front, UP));
    const head = elbow.z + .60, room = Math.max(0, bay.z - .2 - head), n = this.mast.length;
    this.mast.forEach(
      (m, i) => {
        const drop = [2.7, 2.5, 2.6][i], low = head + ((n - 1 - i) / (n - 1)) * Math.max(0, room - 2.6);
        m.position.set(elbow.x, elbow.y, low + drop);
        m.quaternion.identity();
        m.rotation.z = Math.atan2(front.y, front.x) - Math.PI / 2;
      }
    );
    this.trolley.position.set(elbow.x, elbow.y, bay.z + .42); this.bridge.position.set(elbow.x, bay.y, bay.z);
    this.elbow = elbow;
  }

  bend() {
    const j = this.pose;
    for (const { base, joints, thumb, f } of this.digits) {
      if (thumb) { this.bendThumb(base, joints); continue; }
      const [knuckle, curl, lean] = [j[f * 4], j[f * 4 + 1], j[f * 4 + 2]];
      base.rotation.z = -lean; base.position.z = KNUCKLES[f][2] + j[17] * Math.abs(KNUCKLES[f][0]) * .3;
      joints[0].rotation.x = knuckle + curl * .10; joints[1].rotation.x = curl * .52; joints[2].rotation.x = curl * .38;
    }
  }

  // The thumb stands on a turret: that sets the plane it closes in. Its three joints share the way from root to end
  bendThumb(base, joints) {
    const [root, end] = thumbWays(this.pose), z = end.clone().addScaledVector(root, -end.dot(root)).addScaledVector(
      new Vector3(-.5, .1, .85), .08
    );
    z.addScaledVector(root, -z.dot(root)).normalize();
    base.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(root, z), root, z));
    const all = Math.acos(clamp(root.dot(end), -1, 1));
    joints[0].rotation.x = all * .16; joints[1].rotation.x = all * .42; joints[2].rotation.x = all * .42;
  }

  // The frame a held thing moves with
  frame() {
    this.hand.updateWorldMatrix(true, false);
    const p = new Vector3(...(HOLD_AT[this.want.pose] ?? this.holdAt ?? [0, .3, .2]));
    p.x *= this.side;
    return { at: p.applyQuaternion(this.hand.quaternion).add(this.hand.position), turn: this.hand.quaternion.clone() };
  }

  dress(colour) { this.cuffPaint.userData.paint.value.set(colour); }
}
