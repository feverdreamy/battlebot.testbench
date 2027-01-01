// Impulse joints or multibody joints? The same chain both ways, in the engine's own units and step, on the loads a mech has.
//   node robots/mech/joints-rig.mjs
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-simd-compat';
await RAPIER.init();
const U = 10, HZ = 480, DT = 1 / HZ, out = {};
const v3 = (x, y, z) => ({ x: x * U, y: y * U, z: z * U }), num = (x, p = 4) => Number(x.toPrecision(p));

function world() {
  const w = new RAPIER.World({ x: 0, y: 0, z: -9.81 * U });
  w.timestep = DT; w.lengthUnit = 0.12 * U; w.integrationParameters.normalizedPredictionDistance = 0.05; w.integrationParameters.normalizedAllowedLinearError = 0.004; w.numSolverIterations = 4; w.integrationParameters.contact_natural_frequency = 60;
  return w;
}
/** A box of m kg whose middle is at c. */
function body(w, c, half, m, { fixed = false, extra = 0, axis = 1 } = {}) {
  const rb = w.createRigidBody(fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic().setCanSleep(false));
  rb.setTranslation(v3(...c), true);
  if (!fixed) {
    const I = [m / 3 * (half[1] ** 2 + half[2] ** 2), m / 3 * (half[0] ** 2 + half[2] ** 2), m / 3 * (half[0] ** 2 + half[1] ** 2)];
    I[axis] += extra;                                                 // what the rotor of its motor adds
    rb.setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, { x: I[0] * U * U, y: I[1] * U * U, z: I[2] * U * U }, { x: 0, y: 0, z: 0, w: 1 }, true);
    rb.setAdditionalSolverIterations(4);
    rb.I = I;
  }
  w.createCollider(RAPIER.ColliderDesc.cuboid(half[0] * U, half[1] * U, half[2] * U).setDensity(0).setFriction(0.9), rb);
  rb.m = m; rb.half = half;
  return rb;
}
function hinge(w, kind, a, b, at, axis = { x: 0, y: 1, z: 0 }) {
  const pa = a.translation(), pb = b.translation(), P = v3(...at), l = (p) => ({ x: P.x - p.x, y: P.y - p.y, z: P.z - p.z });
  const data = RAPIER.JointData.revolute(l(pa), l(pb), axis);
  const j = kind === 'impulse' ? w.createImpulseJoint(data, a, b, true) : w.createMultibodyJoint(data, a, b, true);
  j.setContactsEnabled(false);
  return { j, a, b, la: l(pa), lb: l(pb), axis };
}
const turn = (q, v) => { const t = [2 * (q.y * v.z - q.z * v.y), 2 * (q.z * v.x - q.x * v.z), 2 * (q.x * v.y - q.y * v.x)]; return [v.x + q.w * t[0] + q.y * t[2] - q.z * t[1], v.y + q.w * t[1] + q.z * t[0] - q.x * t[2], v.z + q.w * t[2] + q.x * t[1] - q.y * t[0]]; };
const gap = ({ a, b, la, lb }) => { const A = turn(a.rotation(), la), B = turn(b.rotation(), lb), p = a.translation(), q = b.translation(); return Math.hypot(p.x + A[0] - q.x - B[0], p.y + A[1] - q.y - B[1], p.z + A[2] - q.z - B[2]) / U * 1000; };
const pitch = (rb) => { const q = rb.rotation(); return Math.atan2(2 * (q.w * q.y - q.z * q.x), 1 - 2 * (q.y * q.y + q.x * q.x)); };
const energy = (list) => list.reduce((s, rb) => { const v = rb.linvel(), o = rb.angvel(), q = rb.rotation(), c = { x: -q.x, y: -q.y, z: -q.z, w: q.w }, l = turn(c, o); return s + 0.5 * rb.m * (v.x ** 2 + v.y ** 2 + v.z ** 2) / U ** 2 + 0.5 * (rb.I[0] * l[0] ** 2 + rb.I[1] * l[1] ** 2 + rb.I[2] * l[2] ** 2) + rb.m * 9.81 * rb.translation().z / U; }, 0);
/** The engine's way: read all speeds, change them in JS (torque on the joint), write them back. */
function twist(j, l) {
  for (const [rb, s] of [[j.b, 1], [j.a, -1]]) { if (!rb.I) continue; const o = rb.angvel(), i = rb.I[1]; rb.setAngvel({ x: o.x, y: o.y + s * l / i, z: o.z }, true); }
}
const rewrite = (rb) => { rb.setLinvel(rb.linvel(), true); rb.setAngvel(rb.angvel(), true); };

/** A leg hanging from something fixed, bent by torques at three joints, with a weight on its foot. Gravity keeps it from toppling, so only the joints are tried. */
function leg(kind, load, { way = 'engine', kp = 250, kd = 6, steps = 1440, extra = 0.02 } = {}) {
  const w = world(), top = body(w, [0, 0, 1], [0.05, 0.05, 0.05], 0, { fixed: true });
  const thigh = body(w, [0, 0, 0.85], [0.02, 0.02, 0.1], 1.2, { extra }), shin = body(w, [0, 0, 0.65], [0.02, 0.02, 0.1], 0.8, { extra }), foot = body(w, [0, 0, 0.45], [0.06, 0.06, 0.1], load, { extra });
  const js = [hinge(w, kind, top, thigh, [0, 0, 0.95]), hinge(w, kind, thigh, shin, [0, 0, 0.75]), hinge(w, kind, shin, foot, [0, 0, 0.55])], all = [thigh, shin, foot];
  let worst = 0, shake = 0, t = 0;
  const goal = [0.4, -0.8, 0.4], start = performance.now();
  for (let k = 0; k < steps; k++) {
    js.forEach((j, i) => { const q = pitch(j.b) - pitch(j.a), o = j.b.angvel().y - j.a.angvel().y; j.t = Math.max(-200, Math.min(200, kp * (goal[i] * Math.min(1, k / 480) - q) - kd * o)); });
    if (way === 'engine') { js.forEach((j) => twist(j, j.t * DT)); all.forEach(rewrite); }
    else { for (const rb of all) rb.resetTorques(true); js.forEach((j) => { j.b.addTorque({ x: 0, y: j.t * U * U, z: 0 }, true); if (j.a.I) j.a.addTorque({ x: 0, y: -j.t * U * U, z: 0 }, true); }); }
    const s = performance.now(); w.step(); t += performance.now() - s;
    worst = Math.max(worst, ...js.map(gap));
    if (k > steps - 240) shake = Math.max(shake, ...js.map((j) => Math.abs(j.b.angvel().y - j.a.angvel().y)));
  }
  const r = { gapMm: num(worst), restGapMm: num(Math.max(...js.map(gap))), shakeRadS: num(shake), angles: js.map((j) => num(pitch(j.b) - pitch(j.a), 3)), stepMs: num(t / steps) };
  w.free();
  return r;
}
/** Does a speed that is written to a link arrive? 1 = all of it. */
function written(kind) {
  const w = world(), a = body(w, [0, 0, 2], [0.1, 0.05, 0.05], 5), b = body(w, [0.25, 0, 2], [0.12, 0.03, 0.03], 2), j = hinge(w, kind, a, b, [0.12, 0, 2]);
  w.gravity = { x: 0, y: 0, z: 0 }; void j;
  b.setAngvel({ x: 0, y: 5, z: 0 }, true); b.setLinvel({ x: 0, y: 0, z: -5 * 0.13 * U }, true);
  w.step();
  const r = { share: num((b.angvel().y - a.angvel().y) / 5) };
  w.free();
  return r;
}
/** A double pendulum without friction for ten seconds: is energy kept, and does writing the speeds back spoil it? */
function swing(kind, write) {
  const w = world(), top = body(w, [0, 0, 2], [0.02, 0.02, 0.02], 0, { fixed: true }), a = body(w, [0.15, 0, 2], [0.15, 0.02, 0.02], 1), b = body(w, [0.45, 0, 2], [0.15, 0.02, 0.02], 3);
  const js = [hinge(w, kind, top, a, [0, 0, 2]), hinge(w, kind, a, b, [0.3, 0, 2])], e0 = energy([a, b]);
  let worst = 0, up = 0;
  for (let k = 0; k < 4800; k++) { if (write) [a, b].forEach(rewrite); w.step(); worst = Math.max(worst, ...js.map(gap)); up = Math.max(up, energy([a, b]) - e0); }
  const r = { energyLeftJ: num(energy([a, b]) - e0), mostGainedJ: num(up), gapMm: num(worst) };
  w.free();
  return r;
}
/** An arm of 2 kg with a 2 kg fist at 8 m/s against a post: what the joints do, and what the post gets. */
function strike(kind, write) {
  const w = world(), post = body(w, [0.52, 0, 1], [0.02, 0.2, 0.5], 0, { fixed: true }), trunk = body(w, [0, 0, 1], [0.08, 0.1, 0.15], 15), upper = body(w, [0.1, 0, 1], [0.09, 0.02, 0.02], 1, { extra: 0.004 }), fist = body(w, [0.29, 0, 1], [0.1, 0.03, 0.03], 2, { extra: 0.004 });
  const js = [hinge(w, kind, trunk, upper, [0, 0, 1], { x: 0, y: 0, z: 1 }), hinge(w, kind, upper, fist, [0.19, 0, 1], { x: 0, y: 0, z: 1 })], all = [trunk, upper, fist], e = [];
  void post;
  for (const rb of all) rb.setLinvel({ x: 80, y: 0, z: 0 }, true);
  const e0 = energy(all);
  let worst = 0;
  for (let k = 0; k < 240; k++) { if (write) all.forEach(rewrite); w.step(); worst = Math.max(worst, ...js.map(gap)); e.push(energy(all)); }
  const p = all.reduce((s, rb) => s + rb.m * rb.linvel().x / U, 0), r = { gapMm: num(worst), energyBefore: num(e0), after: num(e.at(-1)), most: num(Math.max(...e)), momentumAfter: num(p) };
  w.free();
  return r;
}
/** The lower half of a spinning chain is cut off: do both halves go on as they were? */
function tear(kind) {
  const w = world(), a = body(w, [0, 0, 3], [0.1, 0.05, 0.05], 5), b = body(w, [0.25, 0, 3], [0.12, 0.03, 0.03], 2), c = body(w, [0.5, 0, 3], [0.12, 0.03, 0.03], 1), js = [hinge(w, kind, a, b, [0.12, 0, 3]), hinge(w, kind, b, c, [0.38, 0, 3])], all = [a, b, c];
  if (kind === 'impulse') for (const rb of all) { rb.setAngvel({ x: 0, y: 6, z: 0 }, true); const x = (rb.translation().x / U - 0.2); rb.setLinvel({ x: 0, y: 0, z: -6 * x * U }, true); } else { a.setAngvel({ x: 0, y: 6, z: 0 }, true); a.setLinvel({ x: 0, y: 0, z: 12 }, true); }
  for (let k = 0; k < 24; k++) w.step();
  const P = () => [0, 1, 2].map((i) => all.reduce((s, rb) => { const v = rb.linvel(); return s + rb.m * [v.x, v.y, v.z][i] / U; }, 0)), V = () => all.map((rb) => { const v = rb.linvel(); return [v.x / U, v.z / U, rb.angvel().y]; });
  const p0 = P(), v0 = V(), e0 = energy(all), t = performance.now();
  if (kind === 'impulse') w.removeImpulseJoint(js[1].j, true); else w.removeMultibodyJoint(js[1].j, true);
  const ms = performance.now() - t, v1 = V();
  w.step();
  const p1 = P(), r = { momentum: num(Math.hypot(...p0)), ms: num(ms), momentumJump: num(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2] + 8 * 9.81 * DT)), speedsKept: num(Math.max(...v0.flatMap((v, i) => v.map((x, k) => Math.abs(x - v1[i][k]))))), energyJump: num(energy(all) - e0) };
  for (let k = 0; k < 100; k++) w.step();
  r.apart = num(Math.hypot(b.translation().x - c.translation().x, b.translation().z - c.translation().z) / U);
  w.free();
  return r;
}
const tryIt = (f) => { try { return f(); } catch (e) { return { broke: String(e.message ?? e).slice(0, 200) }; } };
for (const kind of ['impulse', 'multibody']) {
  out[kind] = {
    leg20: tryIt(() => leg(kind, 20)), leg80: tryIt(() => leg(kind, 80, { kp: 900, kd: 12, extra: 0.04 })), leg20torqueCall: tryIt(() => leg(kind, 20, { way: 'addTorque' })), leg80torqueCall: tryIt(() => leg(kind, 80, { way: 'addTorque', kp: 900, kd: 12, extra: 0.04 })), written: tryIt(() => written(kind)),
    swing: tryIt(() => swing(kind, false)), swingWritten: tryIt(() => swing(kind, true)), strike: tryIt(() => strike(kind, false)), strikeWritten: tryIt(() => strike(kind, true)), tear: tryIt(() => tear(kind)),
  };
  for (const [k, v] of Object.entries(out[kind])) console.log(kind, k, JSON.stringify(v));
}
fs.writeFileSync(new URL('../../../r3/mech-b/results/joints.json', import.meta.url), JSON.stringify(out, null, 1));
process.exit(0);
