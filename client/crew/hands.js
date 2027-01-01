// Hands: inked cartoon gloves (port/ink.js) that move like hands. A hand has a place, a way it is turned and a bend in every
// finger, and all of those only ever slide from where they are to where they are wanted, along an arc, with a little wind-up
// before and a little swing after. Two of them make a Pair. Nothing here knows about tools or robots: acts.js says what is wanted.
//
// A want is { at | rel, … }:
//   at: Vector3 in the hall     rel: [right, up, forward] of the body, 1 = the radius of the body
//   up / palm / th              where the fingers point, where the palm looks, where the thumb points (Vector3 in the hall, or [r, u, f] of the body)
//   rod: Vector3                the hand closes round a bar at `at` that runs this way, thumb towards it. thick: its radius (m)
//   grip: true                  the same with up and th given: a pistol grip
//   pen: Vector3                held like a pen: the way from the tip of the tool to its tail. dip: how steeply the fingers point down it (0..0.9)
//   tip: 1 | 2                  it is the tip of the first finger (1), or the place between finger and thumb (2), that goes to `at`
//   pose, k (speed), stiff (follows exactly), touch (may come close to the other hand), wig + wf (wiggling fingers), ph (a new number = go there in a new arc)
import { Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector2, Vector3, Vector4 } from 'three';
import { bend, CUFFS, face, HAND, JOINTS, PARTS, POSES, TIP } from './port/ink.js';
import { COMMON, OUT } from './port/shaderwords.js';
import { CAST } from './port/body.js';
import { calm } from './calm.js';
import { gloveFinish } from './glove.js';
import { least } from './clear.js';
import { CALM, HANDSIZE } from './sizes.js';
import { haste } from './motion.js';

// poses the workshop needs on top of the ones that came along (the numbers: see port/ink.js)
const shape = (i, m, l, t, cup = 0, wx = 0, wy = 0) => Float32Array.from([...i, ...m, ...l, ...t, cup, wx, wy]);
Object.assign(POSES, {
  cup: shape([.22, .42, .10, 1.02], [.20, .40, .0, 1.02], [.24, .44, -.16, 1], [.70, .30, .40, .30, 1.0], .1),                          // a palm against something round or square
  spray: shape([.35, 1.25, .04, 1.04], [.92, 2.30, .0, 1.1], [.92, 2.35, -.06, 1.1], [.75, 1.0, -.55, .8, 1.02]),                          // a fist round a can, the first finger on its button
  drive: shape([.75, 1.75, .06, 1], [.90, 2.1, .0, 1], [.95, 2.2, -.06, 1], [1.05, .35, .15, .75, 1.12], .1),                                // round the side of a radio, the thumb on a stick
  pen: shape([.66, 1.02, .0, 1.02], [.92, 1.55, -.02, 1], [1.05, 1.95, -.10, .97], [.45, .98, .10, .70, 1.12], .1),                              // as pinch, the other two fingers tucked in
  typing: shape([.55, .95, .08, 1], [.62, 1.0, .0, 1], [.62, 1.05, -.14, 1], [.75, .55, .20, .45, .95], .12),
});

const GRIP = [0, 0.045, 0.315];                 // where the middle of a bar is that a hand is closed round, in units
const PALM = 0.19;                              // how far the skin of the palm is in front of the middle of the hand
const SCALE = 3.4;                              // these hands and their ways are that much longer than the ones the motion was tuned for
const FRAMES = 3, BOIL = 0.125;                 // drawings that take turns, and for how long each is shown: the line lives
const MOST = 1600;                              // beads for the shadows
const BEADS = [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 24, 25, 26, 27, 28, 29, 31];
const INK = new Vector3(0.010, 0.006, 0.014);
// Between the parts of a robot: how far a hand may turn about the place it works at to find room, and which bits of it need the room
const FASTEST = 2.8;                     // m/s of a hand on its way
const START = 1.3, GAIN = 1.7;           // m/s a hand may have at once, and how many times further it may go than in the picture before
const BRAKE = 0.65;                      // so much of its speed an empty hand can lose from one picture to the next
const SWERVES = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4], LIFTS = [0, 0.45, 0.85], BULK = [[0, 0.12, 0], [0, -0.2, 0], [0, -0.62, 0], [0, -0.9, 0]], ELBOW = 0.16, FINGERS = [[0, 0.5, 0], [0, 0.85, 0]];

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const ease = (u) => u * u * u * (u * (u * 6 - 15) + 10);

// a slow wandering number between 0 and 1
const lattice = Array.from({ length: 256 }, (_, i) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); });
function wander(x, y) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), at = (p, q) => lattice[(p * 57 + q * 131) & 255];
  return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), w);
}

// ---- drawing

const VERTEX = `uniform vec3 uP; uniform vec4 uBox; uniform float uS; out vec2 vH; flat out vec3 vD;
void main() {
  vec4 c = viewMatrix * vec4(uP, 1.); vH = mix(uBox.xy, uBox.zw, position.xy + .5);
  vD = vec3(c.z, projectionMatrix[2][2], projectionMatrix[3][2]); gl_Position = projectionMatrix * vec4(c.xy + vH * uS, c.z, 1.);
}`;
// every part of the drawing has a true depth, so fingers go round what they hold
const FRAGMENT = `${COMMON} in vec2 vH; flat in vec3 vD; uniform vec3 uTint, uPaper, uInk; uniform float uS; out vec4 o_;
${HAND}
void main() {
  float z; vec4 c = ink(vH, max(1e-4, length(vec2(dFdx(vH.x), dFdy(vH.x)))), z); if (c.w < .04) discard;
  vec3 col = mix(uPaper * mix(vec3(1.), vec3(.62, .60, .76), c.z), uTint * mix(1., .52, sat(c.z)) + max(0., -c.z) * .5, c.y);
  float d = vD.x + z * uS + .006; gl_FragDepth = clamp((vD.y * d + vD.z) / -d * .5 + .5, 0., 1.);
  o_ = vec4(mix(uInk, col, c.x) * .92, c.w); ${OUT}
}`;

const quad = new PlaneGeometry(1, 1);
const _x = V(), _y = V(), _z = V(), _v = V(), _axes = new Float32Array(9), _box = [0, 0, 0, 0], _stretch = [0, 0, 0];

// Turns a hand to whoever is looking, just before it is drawn
function pose(hand, renderer, camera) {
  const e = camera.matrixWorldInverse.elements, u = hand.u, sun = hand.stage.u.uSunDir.value;
  const seen = (v, o) => { _axes[o] = e[0] * v.x + e[4] * v.y + e[8] * v.z; _axes[o + 1] = e[1] * v.x + e[5] * v.y + e[9] * v.z; _axes[o + 2] = e[2] * v.x + e[6] * v.y + e[10] * v.z; };
  seen(_x.set(1, 0, 0).applyQuaternion(hand.q), 0); seen(_y.set(0, 1, 0).applyQuaternion(hand.q), 3); seen(_z.set(0, 0, 1).applyQuaternion(hand.q), 6);
  _v.copy(hand.p).applyMatrix4(camera.matrixWorldInverse);
  const high = renderer.getRenderTarget()?.height || renderer.domElement.height, px = 2 * Math.max(0.02, -_v.z) / (camera.projectionMatrix.elements[5] * high * u.uS.value);
  _stretch[2] = 0;
  if (hand.fast > 0.01) {
    const { v } = hand, x = e[0] * v.x + e[4] * v.y + e[8] * v.z, y = e[1] * v.x + e[5] * v.y + e[9] * v.z, l = Math.hypot(x, y) + 1e-4;
    _stretch[0] = x / l; _stretch[1] = y / l; _stretch[2] = hand.fast * Math.min(1, l / SCALE);
  }
  face(hand.nodes, _axes, u.uN.value, _box, _stretch);
  const m = 0.115 + 3.6 * px, x = e[0] * sun.x + e[4] * sun.y + e[8] * sun.z, y = Math.max(0.3, e[1] * sun.x + e[5] * sun.y + e[9] * sun.z), l = Math.hypot(x, y);
  u.uBox.value.set(_box[0] - m, _box[1] - m, _box[2] + m, _box[3] + m);
  u.uLs.value.set((x / l) * 0.8 - 0.12, (y / l) * 0.8);
  hand.mesh.material.uniformsNeedUpdate = true;
}

class Hand {
  constructor(stage, parent, side) {
    Object.assign(this, { stage, side, seed: Math.random() * 100, cuff: CUFFS.rolled, pose: 'loose' });
    const value = (x) => ({ value: x });
    this.u = { uP: value(V()), uBox: value(new Vector4(-1, -1, 1, 1)), uS: value(HANDSIZE), uN: value(new Float32Array(PARTS * 4)), uLs: value(new Vector2(-0.5, 0.7)), uBoil: value(0), uTips: value(0), uKit: value(new Vector4()), uInk: value(INK.clone()), uTint: value(new Color('#ff7a59')), uPaper: value(new Color(1, 0.945, 0.8)) };
    if (stage.room) {
      const { skin, depth } = gloveFinish(stage.room, { ...this.u, uSunDir: stage.u.uSunDir });
      this.mesh = new Mesh(quad, skin); this.mesh.userData.depth = depth; this.mesh.receiveShadow = true;
    } else this.mesh = new Mesh(quad, stage.mat(VERTEX, FRAGMENT, { uniforms: this.u, alphaToCoverage: true }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.mesh.onBeforeRender = (renderer, _, camera) => pose(this, renderer, camera);
    parent.add(this.mesh);
    // where it is, and how it is turned
    this.p = V(); this.v = V(); this.q = new Quaternion();
    // where it is heading, without the softness: an arc that ends on what is wanted
    this.g = V(); this.gv = V(); this.gq = new Quaternion();
    this.off = V(); this.offV = V(); this.arc = V(); this.offQ = new Quaternion();
    this.sp = V(); this.spV = V(); this.drag = V(); this.dragV = V();
    this.bend = POSES.loose.slice(); this.bendV = new Float32Array(JOINTS); this.nodes = new Float32Array(PARTS * 4);
    Object.assign(this, { key: null, u_: 1, time: 1, wind: 0, stick: 0, show: 0, showV: 0, fast: 0, flip: 1, on: false, born: false, pinch: null, swerve: { turn: 0, lift: 0 }, swerveTo: { turn: 0, lift: 0 }, looked: 0, felt: 0, aside: V(), asideTo: V(), veer: 0, veered: V(), pushed: 0, push: V(), last: V(), went: V(), stride: Infinity, holds: null, held: V(), beside: V() });
    bend(this.bend, side, this.cuff, this.nodes);
  }

  get there() { return this.u_ >= 1; }                        // the arc is over; close() says whether it really is where it should be
  // the middle of a bar in its grip, or the tip of its first finger, in the hall
  grip(out) { return out.set(...GRIP).multiplyScalar(HANDSIZE).applyQuaternion(this.q).add(this.p); }
  tip(out) { const i = TIP * 4; return out.set(this.nodes[i], this.nodes[i + 1], this.nodes[i + 2]).multiplyScalar(HANDSIZE).applyQuaternion(this.q).add(this.p); }

  dress(gloves) {
    const tone = this.stage.room ? calm : (c) => c;
    const cuff = this.cuff = CUFFS[gloves.style] ?? CUFFS.rolled, paper = this.u.uPaper.value.set(tone(gloves.color ?? '#fff2cc'));
    this.u.uTint.value.set(tone(gloves.cuff ?? '#ff7a59'));
    this.u.uTips.value = cuff.tips ? 1 : 0;
    this.u.uKit.value.set(cuff.mitt || 0, cuff.seams || 0, cuff.pads || 0, cuff.none || 0);
    // dark gloves are drawn with a pale line, or nobody could see the fingers
    if (0.21 * paper.r + 0.72 * paper.g + 0.07 * paper.b < 0.055) this.u.uInk.value.set(0.3 + paper.r, 0.31 + paper.g, 0.36 + paper.b);
    else this.u.uInk.value.copy(INK);
  }
}

// ---- moving

const X = V(), Y = V(), Z = V(), _m = new Matrix4(), goalP = V(), goalQ = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), STILL = new Quaternion();
const a1 = V(), a2 = V(), a3 = V(), before = V(), old = V(), T = V();

// the joints of a hand that must not be in metal, and the ways out
const SLIP = 0.75;             // m/s a hand may move along the thing it holds, before that is a new idea
const FELT = [0, 6, 12, 18, 24, 25, 26, 27, 28, 29, 31], NOWHERE = new Vector3(), UPWARD = new Vector3(0, 0, 1);

export class Pair {
  constructor(crew, { spare = false } = {}) {
    this.crew = crew;
    this.stage = crew.stage;
    this.group = new Group();
    crew.group.add(this.group);
    this.R = new Hand(this.stage, this.group, 1);
    this.L = new Hand(this.stage, this.group, -1);
    this.hands = [this.R, this.L];
    this.seed = Math.random() * 100;
    this.rest = 'perk';
    this.restT = 3;
    this.time = 0;
    this.dt = 0;
    this.shown = !spare;
    // the body it belongs to: middle, right, up, forward, radius
    this.at = V(); this.ex = V(1, 0, 0); this.ey = V(0, 0, 1); this.ez = V(0, -1, 0); this.r = 0.23;
  }

  dress(gloves) { for (const hand of this.hands) hand.dress(gloves); }

  follow(figure, floor = null) {
    this.floor = floor;
    this.at.copy(figure.pos); this.ex.copy(figure.right); this.ey.copy(figure.up); this.ez.copy(figure.forward);
    this.r = figure.radius; this.vel = figure.vel; this.figure = figure;
  }

  // body measures to the hall
  point([r, u, f], out = V()) { return out.copy(this.at).addScaledVector(this.ex, r * this.r).addScaledVector(this.ey, u * this.r).addScaledVector(this.ez, f * this.r); }
  way(d, out = V()) { return d.isVector3 ? out.copy(d) : out.set(0, 0, 0).addScaledVector(this.ex, d[0]).addScaledVector(this.ey, d[1]).addScaledVector(this.ez, d[2]); }

  // turns goalQ so that the fingers point along `up` and the palm looks along `palm` (or the thumb along th)
  orient(hand, up, palm, th = null, showy = false) {
    Y.copy(up).normalize();
    if (showy) {                                               // a finger pointing straight at the camera is a blob, so it is shown a little from the side, as it would be drawn
      const eye = a1.copy(this.stage.u.uEye.value).sub(goalP).normalize(), c = Y.dot(eye), d = c / (1 + (Math.abs(c) / 0.7) ** 5) ** 0.2;
      if (Math.abs(c - d) > 0.004) Y.addScaledVector(eye, -c).addScaledVector(this.crew.eyeUp, 0.05).normalize().multiplyScalar(Math.sqrt(1 - d * d)).addScaledVector(eye, d).normalize();
    }
    if (th) { X.copy(th).multiplyScalar(hand.side); Z.crossVectors(X, Y); } else Z.copy(palm);
    Z.addScaledVector(Y, -Z.dot(Y));
    if (Z.lengthSq() < 1e-4) { Z.set(0, 0, 1).applyQuaternion(hand.gq); Z.addScaledVector(Y, -Z.dot(Y)); }
    if (Z.lengthSq() < 1e-4) Z.set(Y.y, -Y.x, 0.01);
    Z.normalize();
    X.crossVectors(Y, Z);
    goalQ.setFromRotationMatrix(_m.makeBasis(X, Y, Z));
  }

  basis(x, y, z) { return _m.makeBasis(x, y, z); }

  // want -> goalP, goalQ
  aim(hand, want) {
    if (want.rod) return this.aimRod(hand, want);
    if (want.at) goalP.copy(want.at); else this.point(want.rel, goalP);
    if (want.pen) {                                            // between finger and thumb, the thumb toward its tail: both ends of the tool can be seen
      const tail = a3.copy(want.pen).normalize(), W = want.up ? this.way(want.up, a2) : a2.copy(this.ez).multiplyScalar(0.55).addScaledVector(this.ex, -hand.side * 0.8);
      W.addScaledVector(tail, -W.dot(tail)).normalize();
      const dip = want.dip ?? 0.54, rise = Math.sqrt(1 - dip * dip), fingers = V().copy(W).multiplyScalar(rise).addScaledVector(tail, -dip), thumb = V().copy(tail).multiplyScalar(rise).addScaledVector(W, dip);
      this.orient(hand, fingers, a2, thumb);
    } else {
      const free = !want.tip && !want.stiff && !want.up?.isVector3;
      this.orient(hand, this.way(want.up ?? [0, 1, 0], a3), want.palm ? this.way(want.palm, a2) : a2.copy(this.ez), want.th && this.way(want.th, V()), free);
    }
    if (this.floor != null) this.overBench(hand, want);
    this.reachIn(hand, want);
    if (want.grip) { goalP.addScaledVector(a1.set(...GRIP).applyQuaternion(goalQ), -HANDSIZE); return; }
    if (want.flat) goalP.addScaledVector(a1.set(0, want.flat === true ? 0 : want.flat, PALM).applyQuaternion(goalQ), -HANDSIZE);
    const tip = want.pen ? 2 : want.tip;
    if (!tip) { hand.pinch = null; return; }
    // the place of the fingertips changes while the fingers bend, so it is followed softly
    const n = hand.nodes, i = TIP * 4, j = 23 * 4, k = tip === 2 ? 0.5 : 0, r = tip === 2 ? 0 : n[i + 3] * 0.9;
    a1.set(lerp(n[i], n[j], k), lerp(n[i + 1], n[j + 1], k) + r, lerp(n[i + 2], n[j + 2], k));
    (hand.pinch ??= a1.clone()).lerp(a1, 0.35);
    goalP.addScaledVector(a2.copy(hand.pinch).applyQuaternion(goalQ), -HANDSIZE);
  }

  // Settles where the hand is, so that `at` is where it touches
  touchAt(hand, want, at) {
    goalP.copy(at);
    if (want.flat) goalP.addScaledVector(a1.set(0, want.flat === true ? 0 : want.flat, PALM).applyQuaternion(goalQ), -HANDSIZE);
    else if (hand.pinch && (want.pen || want.tip)) goalP.addScaledVector(a1.copy(hand.pinch).applyQuaternion(goalQ), -HANDSIZE);
  }

  // How much of a hand that holds on like this would be in metal. want: at, up, palm and flat or tip
  taken(hand, want) {
    const { space } = this.crew;
    if (!space) return 0;
    this.orient(hand, want.up, want.palm);
    this.touchAt(hand, want, want.at);
    return [...BULK, ...FINGERS].reduce((sum, b) => sum + space.crowded(a2.set(...b).multiplyScalar(HANDSIZE).applyQuaternion(goalQ).add(goalP), ELBOW * HANDSIZE), 0);
  }

  // … and how far it would be in the bench, in the same measure
  sunk(hand, want) {
    if (this.floor == null) return 0;
    this.orient(hand, want.up, want.palm);
    this.touchAt(hand, want, want.at);
    return [...BULK, ...FINGERS].reduce((sum, b) => sum + Math.max(0, this.floor + 0.012 - a2.set(...b).multiplyScalar(HANDSIZE).applyQuaternion(goalQ).add(goalP).z) * 40, 0);
  }

  // Between parts it turns about the place it works at until it has room: round the tool it holds like a pen, or else about the
  // upright and with the wrist lifted. It looks again a few times a second and turns there softly
  reachIn(hand, want) {
    const { space } = this.crew, way = hand.swerve;
    if (!space || !want.at || want.grip || !(want.pen || want.tip || want.flat)) { way.turn = way.lift = 0; return; }
    const at = _v.copy(want.at), axis = want.pen ? T.copy(want.pen).normalize() : T.set(0, 0, 1), q0 = q2.copy(goalQ);
    const turned = (turn, lift) => {
      goalQ.setFromAxisAngle(axis, turn).multiply(q0);
      if (lift > 0.001) { Y.set(0, 1, 0).applyQuaternion(goalQ); goalQ.premultiply(q1.setFromUnitVectors(Y, X.copy(Y).lerp(Z.set(0, 0, -1), lift).normalize())); }
    };
    if ((hand.looked -= this.dt) <= 0) {
      hand.looked = 0.1;
      const cost = (turn, lift) => {
        turned(turn, lift);
        this.touchAt(hand, want, at);
        const taken = BULK.reduce((sum, b) => sum + space.crowded(a2.set(...b).multiplyScalar(HANDSIZE).applyQuaternion(goalQ).add(goalP), ELBOW * HANDSIZE), 0);
        return taken * 1.6 + Math.abs(turn) * 0.16 + lift * 0.25 + Math.abs(turn - way.turn) * 0.1 + Math.abs(lift - way.lift) * 0.1;
      };
      const list = (want.pen ? [0] : LIFTS).flatMap((lift) => SWERVES.filter((turn) => Math.abs(turn) <= (want.most ?? 9)).map((turn) => ({ turn, lift, cost: cost(turn, lift) })));
      hand.swerveTo = least(list);
    }
    const k = 1 - Math.exp(-this.dt * 9);
    way.turn += (hand.swerveTo.turn - way.turn) * k; way.lift += (hand.swerveTo.lift - way.lift) * k;
    turned(way.turn, way.lift);
    goalP.copy(at);
  }

  // A hand that would reach into the bench comes from higher up: it turns about the place it holds
  overBench(hand, want) {
    if (!want.stiff) { goalP.z = Math.max(goalP.z, this.floor + 0.05); return; }
    Y.set(0, 1, 0).applyQuaternion(goalQ);                      // the wrist is behind the fingers
    const wrist = goalP.z - Y.z * 0.75 * HANDSIZE, low = this.floor + 0.045 - wrist;
    if (low <= 0) return;
    X.set(-Y.y, Y.x, 0);
    if (X.lengthSq() < 1e-4) return;
    goalQ.premultiply(q1.setFromAxisAngle(X.normalize(), Math.min(0.9, low / (0.75 * HANDSIZE)) * (Y.z > -0.98 ? 1 : 0)));
  }

  // Round a bar: the thumb lies along it, the arm comes from the body, the palm on top or outside. Which way round is only changed when it is clearly better
  aimRod(hand, want) {
    const rod = want.rod, to = a1.copy(this.at).sub(want.at);
    to.addScaledVector(rod, -to.dot(rod));
    if (to.lengthSq() < 4e-3) to.addScaledVector(a2.set(0, -1, 0).applyQuaternion(hand.gq), 0.15);
    to.addScaledVector(rod, -to.dot(rod)).normalize();
    Y.copy(to).negate();
    Z.crossVectors(rod, Y);
    const better = -Z.z - Z.dot(this.ex) * hand.side * 0.7;
    if (hand.key !== want.key_) hand.flip = better >= 0 ? 1 : -1;
    else if (better * hand.flip < -0.45) hand.flip = -hand.flip;
    Z.multiplyScalar(hand.flip);
    this.orient(hand, a3.copy(Y).addScaledVector(Z, 0.35), a2.copy(Z));
    goalP.set(...GRIP).multiplyScalar(-HANDSIZE).applyQuaternion(goalQ).add(want.at);
  }

  // Moves one hand toward what it should be doing. tool: it holds on to something, so it has to be exactly there
  drive(hand, want, key, dt, tool = false) {
    want ??= this.idle(hand);
    want.key_ = key;
    this.aim(hand, want);
    if (!Number.isFinite(goalP.x + goalP.y + goalP.z + goalQ.x + goalQ.w)) { want = this.idle(hand); this.aim(hand, want); }
    if (!hand.born) this.appear(hand, tool);
    const pace = want.k || 1;
    hand.p.sub(hand.aside).sub(hand.veered).sub(hand.push);
    hand.p.z -= hand.over;
    if (this.slips(hand, want.on ?? null, dt) || key !== hand.key) this.setOut(hand, key, pace, tool);
    this.along(hand, dt);
    this.chase(hand, want, pace, dt, tool);
    this.trail(hand, dt);
    this.stayOut(hand, want, dt, tool);
    this.outOfSight(hand, dt);
    this.overTop(hand, dt);
    this.fingers(hand, want, pace, dt, tool);
    hand.fast = clamp((hand.v.length() / SCALE - 0.55) * 0.24, 0, 0.26) * (1 - hand.stick);
    hand.touch = want.touch;
    hand.still = want.still;
  }

  // Does it take hold of the same thing in another way now, round the other side or by another end? Then it goes there, it does not jump
  slips(hand, thing, dt) {
    const same = hand.holds === thing, at = a1.copy(goalP), body = a2.copy(goalP).sub(this.at);
    if (thing) at.sub(thing.p).applyQuaternion(q1.copy(thing.q).invert());
    // an empty hand has a new idea too when its goal is suddenly somewhere else, and not only because the body moves
    const far = !same ? 0 : thing ? at.distanceTo(hand.held) : Math.min(at.distanceTo(hand.held), body.distanceTo(hand.beside));
    hand.holds = thing;
    hand.held.copy(at);
    hand.beside.copy(body);
    return far > (thing ? SLIP : SLIP * 3) * dt;
  }

  // Whatever it is about to do: where metal is, no hand is. It gives way by a few centimetres, up, back or the way its back looks, as
  // far as it has to. With a tool only a little, else the tool would leave the screw
  stayOut(hand, want, dt, tool) {
    const { space } = this.crew, { aside, asideTo } = hand;
    if (!space) return;
    if ((hand.felt -= dt) <= 0) {
      hand.felt = 0.07;
      const size = hand.u.uS.value, least = tool && want.grip ? 0.012 : tool ? 0.03 : 0.045;
      const inside = (move) => FELT.reduce((n, i) => n + (space.at(a1.fromArray(hand.nodes, i * 4).multiplyScalar(size).applyQuaternion(hand.q).add(hand.p).add(move)) ? 1 : 0), 0);
      let best = inside(NOWHERE);
      asideTo.set(0, 0, 0);
      if (best) for (const way of [UPWARD, Y.set(0, -1, 0).applyQuaternion(hand.q), Z.set(0, 0, -1).applyQuaternion(hand.q), X.copy(this.at).sub(hand.p).normalize()]) for (const far of [0.012, 0.022, 0.034, 0.045]) {
        if (far > least) break;
        const cost = inside(a2.copy(way).multiplyScalar(far)) + far * 22;
        if (cost < best) { best = cost; asideTo.copy(way).multiplyScalar(far); }
      }
      // still right inside, and it holds on to nothing: then it goes over it, however high that is
      if (best > 2.5 && !tool) for (const far of [0.07, 0.1, 0.13, 0.17]) if (inside(a2.copy(UPWARD).multiplyScalar(far)) < 1) { asideTo.copy(UPWARD).multiplyScalar(far); break; }
    }
    aside.add(a2.copy(asideTo).sub(aside).multiplyScalar(1 - Math.exp(-dt * 11)).clampLength(0, 0.6 * dt));
    hand.p.add(aside);
  }

  // On its way a hand goes round below the face, not across it. sight(p): how far p is from the line between the eyes and whoever watches
  // (worker.js). What holds on to something is where that is
  outOfSight(hand, dt) {
    const free = 1 - hand.stick, at = free > 0 ? this.sight?.(hand.p) : null, r = 0.12;
    let need = 0;
    // it begins to go lower well before it gets there: a hand passes a face in a tenth of a second
    if (at && at.far > 0.08 && at.far < 0.8 && Math.abs(at.below) < r) need = (r - at.below) * free * (1 - smooth(r, r + 0.18, Math.abs(at.beside))) * (1 - smooth(0.6, 0.8, at.far));
    hand.veer += (need - hand.veer) * (1 - Math.exp(-dt * (need > hand.veer ? 14 : 6)));
    if (at) hand.veered.copy(at.down).multiplyScalar(hand.veer > 1e-4 ? hand.veer : 0); else hand.veered.multiplyScalar(1 - Math.min(1, dt * 6));
    hand.p.add(hand.veered);
  }

  // On its way it goes over the bench, not through the wood, however quickly it was going down a moment ago
  overTop(hand, dt) {
    const [b] = this.crew.benches ?? [], { p } = hand, here = b && Math.abs(p.x - b.at[0]) < b.size[0] / 2 && Math.abs(p.y - b.at[1]) < b.size[1] / 2;
    const need = here ? Math.max(0, Math.min(goalP.z, b.z + 0.024) - p.z) : 0;
    hand.over += (need - hand.over) * (1 - Math.exp(-dt * (need > hand.over ? 40 : 12)));
    p.z += hand.over;
  }

  appear(hand, tool) {
    hand.born = true;
    hand.aside.set(0, 0, 0); hand.veered.set(0, 0, 0); hand.push.set(0, 0, 0); hand.veer = hand.over = 0; hand.stride = Infinity;
    hand.p.copy(goalP); hand.g.copy(goalP); hand.sp.copy(goalP);
    hand.q.copy(goalQ); hand.gq.copy(goalQ);
    for (const v of [hand.v, hand.gv, hand.spV, hand.drag, hand.dragV, hand.off, hand.offV, hand.arc]) v.set(0, 0, 0);
    hand.offQ.identity(); hand.bend.set(POSES.fist); hand.bendV.fill(0);
    hand.u_ = 1; hand.show = 0.05; hand.showV = 0; hand.stick = tool ? 1 : 0;
  }

  // A new idea. It keeps the place and the speed it has now, and lets the difference melt away along a curve
  setOut(hand, key, pace, tool) {
    hand.key = key;
    hand.off.copy(hand.g).sub(goalP);
    hand.offV.copy(hand.gv).clampLength(0, 1.4 * SCALE);
    hand.offQ.copy(hand.gq).multiply(q1.copy(goalQ).invert());
    if (hand.offQ.w < 0) hand.offQ.set(-hand.offQ.x, -hand.offQ.y, -hand.offQ.z, -hand.offQ.w);
    const far = hand.off.length(), turn = 2 * Math.acos(clamp(hand.offQ.w, -1, 1));
    hand.time = Math.max(clamp(0.22 + far * 0.56 + turn * 0.09, 0.21, 0.95) / (0.62 + 0.38 * pace), far * CALM);
    hand.u_ = 0;
    hand.wind = (tool ? 0.1 : clamp((far / SCALE - 0.03) * 6, 0, 0.3)) * (1 - Math.min(1, hand.offV.length() / (0.7 * SCALE)));
    // the arc goes up and away from the body
    hand.arc.copy(goalP).addScaledVector(hand.off, 0.5).sub(this.at);
    if (far > 1e-4) { a1.copy(hand.off).divideScalar(far); hand.arc.addScaledVector(a1, -hand.arc.dot(a1)); }
    if (hand.arc.lengthSq() < 1e-6) hand.arc.set(0, 0, 1);
    hand.arc.normalize().multiplyScalar(0.6);
    hand.arc.z += 0.8;
    hand.arc.normalize().multiplyScalar(Math.min(0.13, far * 0.2));
  }

  // where it is when that part of its way is done
  wayAt(hand, u) {
    const w = 1 - u, hump = 16 * u * u * w * w, left = 1 - ease(u) + hump * (1 - 2 * u) * hand.wind, carried = hand.time * (u - 6 * u ** 3 + 8 * u ** 4 - 3 * u ** 5);
    hand.u_ = u;
    hand.g.copy(goalP).addScaledVector(hand.off, left).addScaledVector(hand.offV, carried).addScaledVector(hand.arc, hump);
  }

  along(hand, dt) {
    before.copy(hand.g);
    if (hand.u_ < 1) {
      // however far it is, no hand shoots across the picture: then it takes longer
      const from = hand.u_, most = (FASTEST * dt) / haste.over();
      let part = 1;
      do { this.wayAt(hand, Math.min(1, from + part * dt / hand.time)); part *= 0.7; } while (part > 0.1 && hand.g.distanceTo(before) > most);
      const u = hand.u_;
      hand.gq.slerpQuaternions(STILL, hand.offQ, 1 - ease(Math.min(1, u * 1.12))).multiply(goalQ);
    } else { hand.g.copy(goalP); hand.gq.copy(goalQ); }
    hand.gv.copy(hand.g).sub(before).divideScalar(Math.max(dt, 0.004)).clampLength(0, 4 * SCALE);
  }

  // a soft spring when free, exactly there when holding on to something
  chase(hand, want, pace, dt, tool) {
    hand.stick = clamp(hand.stick + (tool ? dt / 0.16 : -dt / 0.15), 0, 1);
    old.copy(hand.p);
    const rate = want.stiff ? 46 : 21 * (0.75 + 0.25 * pace), damp = 2 * rate * 0.8, steps = Math.max(1, Math.ceil(dt / 0.008)), e = dt / steps, sp = hand.sp.copy(hand.p);
    for (let i = 0; i < steps; i++) {
      a1.lerpVectors(before, hand.g, (i + 1) / steps).sub(sp);
      const c = Math.min(0.9, damp * e);
      hand.spV.multiplyScalar(1 - c).addScaledVector(a1, rate * rate * e).addScaledVector(hand.gv, c * (want.stiff ? 0.9 : 0.45));
      sp.addScaledVector(hand.spV, e);
    }
    hand.p.lerpVectors(sp, hand.g, hand.stick * hand.stick * (3 - 2 * hand.stick));
    hand.v.lerp(a2.copy(hand.p).sub(old).divideScalar(Math.max(dt, 0.004)), 1 - Math.exp(-dt * 30));
  }

  // The fingers stay behind the way the hand is going, and swing on a little when it stops. The turn has a top speed, so nothing ever flips
  trail(hand, dt) {
    const free = 1 - hand.stick, steps = Math.max(1, Math.ceil(dt / 0.008)), e = dt / steps;
    Y.set(0, 1, 0).applyQuaternion(hand.gq);
    a1.copy(hand.v);
    if (this.vel) a1.addScaledVector(this.vel, -0.4);
    a1.crossVectors(Y, a1).multiplyScalar((-0.5 / SCALE) * free).clampLength(0, 0.5);
    for (let i = 0; i < steps; i++) {
      hand.dragV.addScaledVector(a2.copy(a1).sub(hand.drag), 260 * e).multiplyScalar(Math.max(0, 1 - 17 * e));
      hand.drag.addScaledVector(hand.dragV, e);
    }
    q1.copy(hand.gq);
    const lag = hand.drag.length();
    if (lag > 1e-5) q1.premultiply(q2.setFromAxisAngle(a2.copy(hand.drag).divideScalar(lag), lag));
    const angle = hand.q.angleTo(q1);
    if (angle > 1e-5) hand.q.slerp(q1, Math.min(1 - Math.exp(-dt * lerp(26, 60, hand.stick)), ((hand.stick > 0.9 ? 22 : 15) * dt) / angle));
  }

  // Every joint has its own little spring: the first finger is quickest, the thumb and the last one come after
  fingers(hand, want, pace, dt, tool) {
    const to = POSES[want.pose] ?? POSES.loose, steps = Math.max(1, Math.ceil(dt / 0.008)), e = dt / steps, t = this.time;
    const tight = !Number.isFinite(want.thick) ? 0 : clamp(0.19 - want.thick / HANDSIZE, -0.25, 0.16);
    hand.pose = want.pose;
    q1.copy(hand.q).invert();
    a1.copy(hand.drag).applyQuaternion(q1);
    // the wrist leans towards the body it belongs to
    a2.copy(this.at).addScaledVector(this.ex, hand.side * 0.1).sub(hand.p);
    const far = a2.length();
    a2.applyQuaternion(q1).divideScalar(far + 1e-5);
    const lean = 0.5 * smooth(0.1, 0.34, far), y = Math.max(0.55, -a2.y), wx = clamp(-Math.atan2(a2.z, y) * lean, -0.42, 0.42), wy = clamp(Math.atan2(a2.x * hand.side, y) * lean, -0.42, 0.42);
    const push = clamp((a3.copy(hand.v).applyQuaternion(q1).z / SCALE) * 0.55, -0.3, 0.3) * (1 - hand.stick), wf = want.wf || 11;
    for (let i = 0; i < JOINTS; i++) {
      let g = to[i];
      const f = i < 12 ? i >> 2 : i < 17 ? 3 : 4, c = i & 3;
      if (f < 3 && c < 2) {
        g += -push * (c ? 0.9 : 0.5) + (wander(t * 0.7 + hand.seed + f * 3, hand.seed) - 0.5) * (tool ? 0.04 : 0.22) + tight * (c ? 1.5 : 1.1);
        if (want.wig) g += want.wig * (c ? 1.1 : 0.75) * Math.sin(t * wf - f * 1.25);
      } else if (i === 18) g += wx - a1.x * 0.75;
      else if (i === 19) g += wy - a1.z * 0.75 * hand.side;
      if (want.trigger && i < 2) g = lerp(g, i ? 0.55 : 0.5, want.trigger);       // the first finger lies on a switch
      const w = (f < 3 ? 21 - f * 2 : f === 3 ? 17 : 16) * (0.8 + 0.2 * pace);
      for (let s = 0; s < steps; s++) {
        hand.bendV[i] += ((g - hand.bend[i]) * w * w - hand.bendV[i] * w * (f === 4 ? 1.9 : 1.36)) * e;
        hand.bend[i] += hand.bendV[i] * e;
      }
    }
  }

  // what a hand does when it is doing nothing
  idle(hand) {
    const s = hand.side, t = this.time, n = (a) => wander(t * 0.45 + hand.seed + a * 7, hand.seed * 1.7 + a) - 0.5, want = REST[this.rest](s, this.swap), c = want.touch ? 0.25 : 1;
    want.rel = [want.rel[0] + n(0) * 0.35 * c, want.rel[1] + n(1) * 0.5 * c, want.rel[2] + n(2) * 0.35 * c];
    want.up = [want.up[0] + n(3) * 0.4 * c, want.up[1], want.up[2] + n(4) * 0.4 * c];
    return want;
  }

  step(dt) {
    this.time += dt;
    this.dt = dt;
    this.restT -= dt;
    if (this.restT < 0) { this.restT = 4 + Math.random() * 6; this.rest = ['hang', 'hang', 'perk', 'clasp', 'float'][Math.floor(Math.random() * 5)]; this.swap = !this.swap; }
  }

  // Out of the body and off each other; then the drawing
  // Whatever made it hurry (a tool that is handed over, a hold that changes), a hand gets going over a few pictures and not in one
  noJerk(hand, dt) {
    const least = (START * dt) / Math.max(1, haste.k), most = Math.max(least, hand.stride * GAIN);
    // … and one that holds on to nothing does not stand still all at once either
    if (hand.stick < 0.5 && Number.isFinite(hand.stride) && hand.stride > least) {
      a3.copy(hand.p).sub(hand.last);
      const brake = hand.stride * BRAKE, off = a2.copy(a3).sub(hand.went).length();
      if (off > brake && a3.length() < hand.stride) hand.p.copy(hand.last).add(hand.went).addScaledVector(a2, brake / off);
    }
    const far = hand.p.distanceTo(hand.last);
    if (far > most) hand.p.lerpVectors(hand.last, hand.p, most / far);
    hand.stride = hand.born ? Math.min(far, most) : Infinity;
    hand.went.copy(hand.p).sub(hand.last);
    hand.last.copy(hand.p);
  }

  settle(dt, boil) {
    const [A, B] = this.hands;
    if (this.figure?.group.visible !== false) for (const hand of this.hands) if (hand.stick < 1 && !hand.still) this.clearOfBody(hand);
    const free = clamp((1.5 - A.stick - B.stick) * 2, 0, 1);          // once both hold on to something they stay where that is, but not from one picture to the next
    let toA = 0, toB = 0;
    a1.set(0, 0, 0);
    if (A.on && B.on && free > 0) {
      a1.copy(A.p).sub(B.p);
      const d = a1.length(), room = A.touch && B.touch ? 0.034 : 0.12, off = (room - d) * free;
      if (d < room) {
        toA = off * lerp(0.5, 1, B.stick) * (1 - A.stick);
        toB = -off * lerp(0.5, 1, A.stick) * (1 - B.stick);
        a1.addScaledVector(this.ex, 0.02).normalize();
      }
    }
    // softly: when one passes over the other it is pushed to the other side all at once
    for (const [hand, to] of [[A, toA], [B, toB]]) {
      a2.copy(a1).multiplyScalar(to);
      if (hand.touch && a2.z < 0) a2.z = 0;                             // it lies on something: aside, but not down into that
      hand.push.lerp(a2, 1 - Math.exp(-dt * 16));
      hand.pushed = hand.push.length();
      hand.p.add(hand.push);
      this.noJerk(hand, dt);
    }
    for (const hand of this.hands) {
      const to = hand.on && this.shown ? 1 : 0, steps = Math.max(1, Math.ceil(dt / 0.008)), e = dt / steps;
      for (let i = 0; i < steps; i++) { hand.showV += ((to - hand.show) * 420 - hand.showV * (to ? 26 : 41)) * e; hand.show += hand.showV * e; }
      hand.mesh.visible = hand.show > 0.04 && hand.born;
      if (!hand.mesh.visible) { if (!to) { hand.born = false; hand.show = Math.max(0, hand.show); } continue; }
      hand.u.uS.value = HANDSIZE * clamp(hand.show, 0.02, 1.2);
      hand.u.uP.value.copy(hand.p);
      hand.mesh.position.copy(hand.p);
      bend(hand.bend, hand.side, hand.cuff, hand.nodes);
      if (!Number.isFinite(hand.nodes[0] + hand.p.x + hand.p.y + hand.p.z + hand.q.w)) { this.lost(hand, dt); continue; }
      hand.u.uBoil.value = (boil + Math.floor(hand.seed)) % FRAMES;
    }
  }

  // A hand that is nowhere (not a number) would stop the whole picture. It goes away, comes back where it should be, and says once how it was
  lost(hand, dt) {
    hand.born = hand.mesh.visible = false;
    hand.nodes.fill(0); hand.bend.set(POSES.fist); hand.bendV.fill(0); hand.p.copy(this.at); hand.pinch = null; hand.show = hand.showV = 0;
    if (this.told) return;
    this.told = true;
    console.warn(`a hand was nowhere: ${JSON.stringify({ key: String(hand.key), pose: hand.pose, dt, at: this.at.toArray(), r: this.r, time: hand.time, u: hand.u_, stick: hand.stick, off: hand.off.toArray(), v: hand.v.toArray(), drag: hand.drag.toArray(), g: hand.g.toArray() })}`);
  }

  clearOfBody(hand) {
    a1.copy(hand.p).sub(this.at);
    const d = a1.length(), room = this.r * 1.1 + (hand.touch ? 0.02 : 0.05);
    if (d >= room || d < 1e-3) return;
    hand.p.addScaledVector(a1, (room / d - 1) * (1 - hand.stick));
    hand.v.addScaledVector(a2.copy(a1).normalize(), -Math.min(0, hand.v.dot(a2)));
  }

  dispose() { this.group.removeFromParent(); for (const hand of this.hands) hand.mesh.material.dispose(); }
}

// 1 = the radius of the body
const REST = {
  hang: (s) => ({ rel: [s * 1.62, -0.88, 0.6], up: [-s * 0.06, -0.8, 0.6], palm: [-s * 0.75, -0.25, -0.45], pose: 'loose' }),
  perk: (s) => ({ rel: [s * 1.7, -0.38, 0.74], up: [s * 0.26, 1, 0.22], palm: [-s * 0.42, 0.05, 0.9], pose: 'loose' }),
  clasp: (s, swap) => ({ rel: [s * 0.2, -1.36 + (swap ? s : -s) * 0.076, 0.97 + (swap ? s : -s) * 0.13], up: [-s * 0.85, -0.12, 0.42], palm: [0, -0.45, -0.85], pose: 'loose', touch: 1 }),
  float: (s) => ({ rel: [s * 1.8, -0.53, 0.76], up: [s * 0.35, 0.28, 0.9], palm: [-s * 0.12, -0.95, 0.2], pose: 'open' }),
};

// The shadows of all hands: a handful of beads for each, seen only by the lamps
export class HandShadows {
  constructor(parent) {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshBasicMaterial(), MOST);
    this.mesh.layers.set(CAST);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    parent.add(this.mesh);
  }

  draw(pairs) {
    const to = this.mesh.instanceMatrix.array;
    let n = 0;
    for (const pair of pairs) for (const hand of pair.hands) {
      if (!hand.mesh.visible) continue;
      const s = hand.u.uS.value;
      for (const i of BEADS) {
        if (n >= MOST) break;
        const o = i * 4, k = n++ * 16, r = hand.nodes[o + 3] * s;
        _v.set(hand.nodes[o], hand.nodes[o + 1], hand.nodes[o + 2]).multiplyScalar(s).applyQuaternion(hand.q).add(hand.p);
        to.fill(0, k, k + 16);
        to[k] = to[k + 5] = to[k + 10] = r;
        to[k + 12] = _v.x; to[k + 13] = _v.y; to[k + 14] = _v.z; to[k + 15] = 1;
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
export { BOIL };
