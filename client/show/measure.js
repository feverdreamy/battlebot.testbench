// FOR TRYING OUT ONLY. Numbers about the pilots, from the page itself: lab.check() how well they copy, lab.cost() what two of them take
import { Vector3 } from 'three';

const { hypot, max, min, cos, sin } = Math, middle = (list, q = 0.5) => { const a = [...list].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0; };
const n = (x, d = 3) => +x.toFixed(d), _v = new Vector3();

// how deep a glove is in the body (below 1: inside) and in the headset
function depth(pilot, at) {
  const f = pilot.figure, fit = pilot.headset.fit, u = 0.0275 * (f.look?.size ?? 1), r = f.rot.elements; _v.copy(at).sub(f.pos).divideScalar(u);
  const x = r[0] * _v.x + r[1] * _v.y + r[2] * _v.z, y = r[3] * _v.x + r[4] * _v.y + r[5] * _v.z, z = r[6] * _v.x + r[7] * _v.y + r[8] * _v.z, top = min(fit.plan.top, 8);
  const body = hypot(x / fit.reach(Math.PI / 2), (y - (top + fit.plan.bottom) / 2) / ((top - fit.plan.bottom) / 2), (z - fit.zc) / ((fit.reach(0) + fit.reach(Math.PI)) / 2));
  const set = pilot.headset.up < 0.5 && pilot.headset.off < 0.5 && Math.abs(x) < fit.w && Math.abs(y - fit.yc) < fit.h && z > fit.zc ? (z - (fit.axis + fit.R + fit.front)) * u : 1;
  return { body, set };
}

// thirty seconds without drawing: the glove against what was commanded, and the fist of the mech against the same
export function check(lab, seconds = 30) {
  const dt = 1 / 60, rows = lab.pilots.map(() => ({ R: [], L: [] })), out = [], seen = lab.pilots.map(() => ({ body: 9, set: 9, apart: 9, glove: 0, jump: 0, turn: 0, was: null, yaw: null }));
  while (lab.clock < seconds) {
    lab.step(dt);
    lab.pilots.forEach((p, i) => {
      const s = seen[i], doll = lab.spar[i ? 'b' : 'a'].doll, calm = p.own < 0.01 && !p.act && !p.fallen, b = doll.s.base.x;
      if (calm) {
        for (const side of ['R', 'L']) {
          const h = p.hands[side], [dx, dy, dz] = [h.at.x - p.mark.x - p.slid[0], h.at.y - p.mark.y - p.slid[1], h.at.z - p.mark.z - p.high], c = cos(-p.base), q = sin(-p.base);
          const d = doll.p[`hand${side}`], ex = d.x - b[0], ey = d.y - b[1], C = cos(-b[2]), Q = sin(-b[2]), arm = p.arms[`hand${side}`], k = 0.62 / arm.reach;
          rows[i][side].push({ far: h.want.far ?? 0, cut: h.cut, t: lab.clock, told: h.want.rel.slice(), glove: [c * dx - q * dy - 0.115, q * dx + c * dy - (side === 'L' ? 0.165 : -0.165), dz + 0.10].map((x) => x / 0.76), fist: [(C * ex - Q * ey - arm.shoulder[0]) * k, (Q * ex + C * ey - arm.shoulder[1]) * k, (d.z - arm.shoulder[2]) * k] });
          const deep = depth(p, h.at); s.body = min(s.body, deep.body); s.set = min(s.set, deep.set);
          s.glove = max(s.glove, p.worker.lanes[0].pair[side].v.length());
        }
        s.apart = min(s.apart, p.hands.R.at.distanceTo(p.hands.L.at));
      }
      if (s.was) s.jump = max(s.jump, p.figure.pos.distanceTo(s.was) / dt);
      s.was = p.figure.pos.clone(); s.turn = max(s.turn, Math.abs(p.figure.yawV));
    });
  }
  // the delay at which two ways lie on each other best, in ms, to a tenth of a picture, and how far they are apart then (only where something moves)
  const late = (list, what) => {
    let best = null;
    for (let k = -0.5; k < 14; k += 0.1) {
      let sum = 0, m = 0, slow = 0, q = 0, free = 0, u = 0, cut = 0; const axis = [0, 0, 0], e0 = Math.floor(k), f = k - e0;
      for (let j = 25; j < list.length - 4; j++) {
        const a = list[j], o = list[j - e0], w = list[j - e0 - 1]; if (!o || !w || Math.abs(a.t - w.t - (e0 + 1) * dt) > 1e-3) continue;
        const speed = hypot(...o.told.map((x, e) => x - w.told[e])) / dt, d = a[what].map((x, e) => x - (o.told[e] * (1 - f) + w.told[e] * f));
        if (speed < 0.8) { slow += hypot(...d) ** 2; q++; continue; }
        sum += hypot(...d) ** 2; m++; if (a.cut > 0) cut++; else { free += hypot(...d) ** 2; u++; } d.forEach((x, e) => { axis[e] += x; });
      }
      const off = Math.sqrt(sum / max(m, 1)); if (!best || off < best.off) best = { k, off, mean: axis.map((x) => n(x / max(m, 1))), still: Math.sqrt(slow / max(q, 1)), free: Math.sqrt(free / max(u, 1)), cut: cut / max(m, 1) };
    }
    return { ms: n(best.k * dt * 1000, 0), off: n(best.off), mean: best.mean, whenStill: n(best.still), awayFromTheGlass: n(best.free), atTheGlass: `${n(best.cut * 100, 0)} %` };
  };
  // `told` ends where the arm ends. How often the program aimed past that, and how far on average, in lengths of an arm
  const past = (list) => { const far = list.filter((r) => r.far > 1); return { share: `${n((far.length / max(list.length, 1)) * 100, 0)} %`, armLengths: n(far.reduce((a, r) => a + r.far, 0) / max(far.length, 1), 2) }; };
  lab.pilots.forEach((p, i) => out.push({ who: p.worker.name, manner: p.figure.look?.manner ?? 'easy', aimedPastTheArm: { R: past(rows[i].R), L: past(rows[i].L) }, glove: { R: late(rows[i].R, 'glove'), L: late(rows[i].L, 'glove') }, mech: { R: late(rows[i].R, 'fist'), L: late(rows[i].L, 'fist') }, fastestGlove: n(seen[i].glove, 1), intoBody: n(seen[i].body, 2), beforeGlass: n(seen[i].set), glovesApart: n(seen[i].apart), fastestBody: n(seen[i].jump, 1), fastestTurn: n(seen[i].turn, 1) }));
  // a hand that is told to hold still, by numbers that shake by 4 mm: how much of it is seen
  const p = lab.pilots[0], still = [], base = { hands: { handL: [0.27, 0.10, 1.0], handR: [0.18, -0.10, 1.0] }, at: [0, 0], yaw: 0 };
  p.mood('fight'); let r = 7; const shake = () => { r = (r * 16807) % 2147483647; return (r / 2147483647 - 0.5) * 0.008; };
  const noisy = (on) => {
    still.length = 0;
    for (let k = 0; k < 600; k++) { const jog = (h) => h.map((x) => x + (on ? shake() : 0)); p.command({ ...base, hands: { handL: jog(base.hands.handL), handR: jog(base.hands.handR) } }); lab.crew.update(dt); if (k > 420) still.push(p.hands.L.at.toArray()); }
    // what is slower than a quarter of a second is a way it goes, no trembling: that is taken off
    let sum = 0, m = 0; for (let k = 8; k < still.length - 8; k++) { const mid = [0, 1, 2].map((e) => still.slice(k - 8, k + 9).reduce((a, q) => a + q[e], 0) / 17); sum += hypot(...still[k].map((x, e) => x - mid[e])) ** 2; m++; }
    return Math.sqrt(sum / m) * 1000;
  };
  const without = noisy(false), withIt = noisy(true), told = Math.sqrt(3 * 0.008 ** 2 / 12);
  return { copies: out, trembling: { toldMm: n(told * 1000, 1), seenMm: n(withIt, 2), whenNothingShakesMm: n(without, 2) }, tips: lab.pilots.map((q) => ({ who: q.worker.name, up: n(q.headset.high, 2), shift: q.headset.shift.map((x) => n(x, 1)) })) };
}

// What two pilots take of a picture: the same second again and again, with and without them in turn
export async function cost(lab, rounds = 240) {
  const gl = lab.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), dt = 1 / 60, real = lab.pilots.map((p) => p.step.bind(p)), open = [], rows = [], calls = {}, steps = [], moved = []; let spent = 0;
  lab.pilots.forEach((p, i) => { p.step = (d) => { const t = performance.now(); real[i](d); spent += performance.now() - t; }; });
  const collect = () => { for (let i = open.length - 1; i >= 0; i--) { const o = open[i]; if (gl.getQueryParameter(o.q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) o.row.gpu[o.name] = gl.getQueryParameter(o.q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(o.q); open.splice(i, 1); } } };
  // the same picture three times, one after the other in changing order: with the two pilots, without what they wear and hold, without them.
  // Only what differs inside one round counts, so what else the computer does falls out
  const names = ['all', 'bare', 'none'], show = (name) => { lab.crew.group.visible = lab.crew.still.visible = name !== 'none'; lab.pilots.forEach((p) => { p.gear.visible = name === 'all'; }); };
  for (let k = 0; k < rounds; k++) {
    spent = 0; const t0 = performance.now(); lab.step(dt); const whole = performance.now() - t0; if (k > 10) { steps.push(spent); moved.push(whole); }
    const row = { cpu: {}, gpu: {} };
    for (let i = 0; i < 3; i++) {
      const name = names[(i + k) % 3]; show(name);
      const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      lab.renderer.info.autoReset = false; lab.renderer.info.reset(); const t = performance.now(); lab.draw(); row.cpu[name] = performance.now() - t; calls[name] = lab.renderer.info.render.calls;
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); open.push({ q, name, row }); }
    }
    if (k > 10) rows.push(row);
    if (k % 2) { await new Promise((r) => setTimeout(r, 0)); if (ext) collect(); }
  }
  for (let k = 0; k < 60 && open.length; k++) { await new Promise((r) => setTimeout(r, 30)); collect(); }
  show('all'); lab.pilots.forEach((p, i) => { p.step = real[i]; });
  const less = (of, a, b) => { const d = rows.map((r) => r[of][a] - r[of][b]).filter(Number.isFinite); return { median: n(middle(d), 2), from: n(middle(d, 0.25), 2), to: n(middle(d, 0.75), 2), of: d.length }; }, g = gl.getExtension('WEBGL_debug_renderer_info');
  // other programs on the same card can only make a picture slower: the fastest tenth of each sort is the least disturbed. It stands beside the median, not in its place
  const best = (of) => Object.fromEntries(names.map((w) => [w, n(middle(rows.map((r) => r[of][w]).filter(Number.isFinite), 0.1), 2)]));
  const step = { median: n(middle(steps), 2), worst10: n(middle(steps, 0.9), 2) }, draw = less('cpu', 'all', 'none');
  return { stepMs: step, wholeStepMs: n(middle(moved), 2), drawMs: { twoPilots: draw, onlyWhatTheyWear: less('cpu', 'all', 'bare') }, gpuMs: { twoPilots: less('gpu', 'all', 'none'), onlyWhatTheyWear: less('gpu', 'all', 'bare') }, fastestTenth: { draw: best('cpu'), gpu: best('gpu') }, cpuTogether: n(step.median + draw.median, 2), calls, size: [lab.renderer.domElement.width, lab.renderer.domElement.height], card: g ? gl.getParameter(g.UNMASKED_RENDERER_WEBGL) : '?' };
}

// Mechs that are not built like a person: four arms, none, four legs, tracks. What the pilot makes of them, in numbers
export function odd(lab) {
  const p = lab.pilots[0], k = 0.72, dt = 1 / 60, arm = (s, z) => ({ shoulder: [0, s * 0.2 * k, z * k], reach: 0.62 * k }), rest = { handL: [0.27, 0.07, 1.0], handR: [0.18, -0.09, 1.0], hand3: [0.12, 0.25, 0.60], hand4: [0.12, -0.25, 0.60] }, out = {};
  const run = (mech, pose, seconds, watch) => { p.learn({ hip: 0.905 * k, k, mass: 24, ...mech }); for (const s of ['R', 'L']) p.hands[s].name = null; for (let i = 0; i < seconds * 60; i++) { p.command(pose(i * dt)); lab.crew.update(dt); watch?.(i * dt); } };
  p.mood('fight'); p.fallen = null; for (let i = 0; i < 180; i++) { p.command({ hands: { handL: rest.handL, handR: rest.handR } }); lab.crew.update(dt); }
  const two = { handL: arm(1, 1.31), handR: arm(-1, 1.31) }, four = { ...two, hand3: arm(1, 0.95), hand4: arm(-1, 0.95) };
  // the third arm hits at 1.0 and at 1.5 s, the first left one at 3.0 s
  const jab = (t, at) => Math.max(0, 1 - Math.abs(t - at) / 0.14), names = []; let top = 0;
  run({ hands: four }, (t) => ({ hands: { ...rest, hand3: rest.hand3.map((x, i) => x + (i ? 0 : 0.30 * (jab(t, 1.2) + jab(t, 1.7)))), handL: rest.handL.map((x, i) => x + (i ? 0 : 0.17 * jab(t, 3.2))) } }), 4, (t) => { const h = p.hands.L; if (names.at(-1)?.[1] !== h.name) names.push([n(t, 2), h.name]); top = max(top, p.worker.lanes[0].pair.L.v.length()); });
  out.fourArms = { leftGloveFollows: names, fastestGlove: n(top, 1) };
  let far = [9, -9]; run({ hands: {} }, (t) => ({ go: [Math.sin(t * 2), 0, 0] }), 4, (t) => { if (t > 1) { const x = p.hands.R.at.x - p.mark.x; far = [min(far[0], x), max(far[1], x)]; } });
  out.noArms = { glovesMoveMm: n((far[1] - far[0]) * 1000, 0), whole: Number.isFinite(p.hands.R.at.x) };
  const high = () => { let a = 9, b = -9; return { see: (t) => { if (t > 0.5) { a = min(a, p.body.x[2]); b = max(b, p.body.x[2]); } }, get mm() { return n((b - a) * 1000, 0); } }; }, legs = ['footL', 'footR', 'foot3', 'foot4'], feet = (z) => Object.fromEntries(legs.map((l, i) => [l, [i < 2 ? 0.3 : -0.3, i % 2 ? -0.2 : 0.2, z(i)]]));
  let h = high(); run({ hands: two, legs }, (t) => ({ hands: rest, feet: feet((i) => max(0, Math.sin(t * 9 + i * Math.PI / 2)) * 0.06) }), 3, h.see); out.fourLegsWalk = { bodyUpAndDownMm: h.mm };
  h = high(); run({ hands: two, legs }, (t) => ({ hands: rest, feet: feet(() => 0.20 * jab(t, 1.5)) }), 3, h.see); out.fourLegsAllInTheAir = { bodyUpAndDownMm: h.mm };
  h = high(); let slid = 0; run({ hands: two, legs: [] }, (t) => ({ hands: rest, go: [t < 1.5 ? 0.8 : 0, 0, 0] }), 3, (t) => { h.see(t); slid = max(slid, hypot(...p.slid)); }); out.tracks = { bodyUpAndDownMm: h.mm, slidesMm: n(slid * 1000, 0) };
  p.learn(lab.spar.facts); for (const s of ['R', 'L']) p.hands[s].name = null;
  return out;
}
