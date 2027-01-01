// node robots/mech/marks.mjs <design> <mark> [mark …] [--log]     Measures a mech against the marks; every result goes to a file at once.
// Designs: plain squat odd big (one of them four times heavier) and what else designs.mjs or build.mjs has.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { robotOf } from './store.mjs';
import { STEP, HZ, GRAVITY, matVec, matTVec } from '../../sim/world.js';
import { Light } from '../../sim/mech/light.js';

const here = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(here, '../../../r3/mech-b/results');
/** args: as on the command line. print: where the lines go. */
export async function run(args, print = console.log) {
const log = args.includes('--log'), [which, ...marks] = args.filter((a) => !a.startsWith('--'));
const f3 = (x) => (Array.isArray(x) ? x.map(f3) : typeof x === 'number' ? Number(x.toFixed(3)) : x);
const t0 = performance.now(), { design, robot, sim: { Bout, propRobot, geometry }, fresh } = await robotOf(which);
print(`${design.name}: ${robot.mass.toFixed(1)} kg, ${robot.links.length} links, ${robot.problems.filter((p) => p.level === 'stop').length} stops, ${fresh ? 'compiled' : 'read'} in ${Math.round(performance.now() - t0)} ms, ${(process.cpuUsage().user / 1e6).toFixed(1)} s cpu`);
const { deg = 180 / Math.PI } = {};

const light = args.includes('--light');
function bout(o = {}) {
  if (light) { const b = new Light({ robots: o.robots ?? [robot], places: o.places ?? [{ x: 0, y: 0, heading: 0 }], limits: design.limits }); b.m = b.mechs[0]; b.frame = b.machines[0].frame; b.peak = { Nm: {}, A: 0, volts: 0, hot: 0 }; return b; }
  const b = new Bout({ robots: o.robots ?? [robot], places: o.places ?? [{ x: 0, y: 0, heading: 0 }], props: o.props ?? [], brains: [null, null], referee: false, tape: false, loose: false, hurtless: o.hurtless ?? true, seconds: 1e4, seed: 3, ...(design.limits ? { limits: design.limits } : null) });
  b.m = b.mechs[0]; b.frame = b.machines[0].frame;
  b.peak = { Nm: {}, A: 0, volts: 99, hot: 0 };
  return b;
}
/** Runs, with a line every `every` seconds, and stops when it has fallen. */
function go(b, seconds, { every = 0.25, each = null, line = null } = {}) {
  const n = Math.round(seconds * HZ), m = b.m;
  for (let k = 0; k < n; k++) {
    each?.(k * STEP);
    b.step();
    if (b.film && k % 8 === 0) b.film.push({ t: b.time, com: [...m.model.com], bodies: b.machines[0].links.map((l) => [l.body.pos.map((x) => Number(x.toFixed(4))), l.body.quat.map((x) => Number(x.toFixed(4)))]) });
    for (const s of b.power[0].servos) { b.peak.hot = Math.max(b.peak.hot, s.temp); if (s.link) { const id = robot.links[s.link].id, tq = Math.abs((s.I * s.kt) / (1 + (s.node.phi ?? 0.09))); if (tq > (b.peak.Nm[id] ?? 0)) b.peak.Nm[id] = tq; } }
    const c = b.power[0].batteries?.[0]; if (c) { b.peak.A = Math.max(b.peak.A, Math.abs(c.amps ?? c.I ?? 0)); if (c.volts > 5) b.peak.volts = Math.min(b.peak.volts, c.volts); }
    if (log && k % Math.round(every * HZ) === 0) print(f3([b.time, m.mode, m.model.com, m.model.vel, m.up, m.margin ?? 0, m.cop ?? [], m.gait ? `${m.gait.phase}${m.gait.k}` : '', m.whole.tries ?? 0, m.bad ?? 0, ...(line?.() ?? [])]).join(' | '));
    if (b.done) return true;
    if (m.mode === 'fall' || m.mode === 'down') { if (!b.fell) b.fell = b.time; if (!b.goOn) return false; }
  }
  return true;
}
/** Eight moments between two times, for film.mjs. */
function film(b, mark, from, to, o = {}) {
  if (!args.includes('--film') || !b.film?.length) return;
  const at = (t) => b.film.reduce((x, y) => (Math.abs(y.t - t) < Math.abs(x.t - t) ? y : x)), frames = Array.from({ length: 8 }, (_, k) => { const f = at(from + ((to - from) * k) / 7); return { ...f, label: `${(f.t - from).toFixed(2)} s` }; });
  fs.writeFileSync(path.join(OUT, '..', `film-${which}-${mark}.json`), JSON.stringify({ design: which, frames, follow: true, high: 0.42, far: 2.6, angle: -62, centre: [0, 0], ...o }));
}
const save = (mark, r) => { const file = path.join(OUT, `${which}-${mark}${light ? '-light' : ''}.json`); r = JSON.parse(JSON.stringify(r, (k, v) => (typeof v === 'number' ? Number(v.toPrecision(4)) : v))); fs.writeFileSync(file, JSON.stringify({ design: design.name, mass: robot.mass, mark, at: new Date().toISOString(), ...r }, null, 1)); print(`== ${which} ${mark}:`, JSON.stringify(r)); };
const peaks = (b) => ({ peakNm: Object.fromEntries(Object.entries(b.peak.Nm).sort((x, y) => y[1] - x[1]).slice(0, 5)), peakA: b.peak.A, lowV: b.peak.volts, hottest: b.peak.hot });
const headed = (b) => Math.atan2(b.frame.rot[3], b.frame.rot[0]) * deg;

const MARKS = {
  /** How well the model fits the engine: what it says should happen against what does. */
  model() {
    const b = bout(), m = b.m, out = [];
    go(b, 0.5);
    for (let k = 0; k < 40; k++) { const v0 = [...m.model.vel]; const w0 = Float64Array.from(m.model.w); b.step(); b.step(); const acc = m.solved?.acc; const v1 = (m.model.read(), m.model.vel); if (acc && k > 30) out.push([f3((v1[2] - v0[2]) * 240), f3((m.model.w[3] - w0[3]) * 240), f3(acc[3]), f3((m.model.w[4] - w0[4]) * 240), f3(acc[4])]); }
    save('model', { rows: out });
    b.free?.();
  },
  /** Where the processor time goes, by file and by function. */
  async profile() {
    const { Session } = await import('node:inspector/promises'), s = new Session(), b = bout();
    go(b, 0.5, { every: 9 });
    s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 500 }); await s.post('Profiler.start');
    const c = process.cpuUsage().user, sec = 1.0;
    go(b, sec, { every: 9 });
    const cpu = (process.cpuUsage().user - c) / 1e6, { profile } = await s.post('Profiler.stop'), files = {}, fns = {}, own = new Map(profile.nodes.map((n) => [n.id, n]));
    let all = 0;
    profile.samples.forEach((id, i) => { const n = own.get(id), dt = profile.timeDeltas[i], f = n.callFrame.url.split('/').slice(-2).join('/') || '(engine)'; if (n.callFrame.functionName === '(idle)') return; all += dt; files[f] = (files[f] ?? 0) + dt; const k = `${f} ${n.callFrame.functionName}`; fns[k] = (fns[k] ?? 0) + dt; });
    const top = (o, n) => Object.fromEntries(Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => [k, `${(100 * v / all).toFixed(1)} %`]));
    save('profile', { cpuPerSimSecond: cpu / sec, files: top(files, 14), functions: top(fns, 26) });
    s.disconnect(); b.free?.();
  },
  /** What each joint was told, what came out, and what the machine did with it. */
  probe() {
    const b = bout(), m = b.m, p = b.power[0], show = new Set([1, 2, 6, 12, 24, 36, 48, 72, 96, 120]);
    b.goOn = true;
    for (let k = 1; k <= 120; k++) {
      const w0 = Float64Array.from(b.machines[0].w), v0 = m.model.vel[2];
      b.step();
      if (!show.has(k)) continue;
      const r = b.results[0];
      print(`-- step ${k} ${m.mode} com z ${f3(m.model.com[2])} vz ${f3(m.model.vel[2])} asked az ${f3(m.riseWish ?? 0)} push ${f3([...m.feet.values()].map((x) => x.N))} low ${f3([...m.feet.values()].map((x) => x.low))} volts ${f3(p.batteries[0].volts ?? 0)} tries ${m.whole.tries} bad ${m.bad ?? 0} v0 ${f3(v0)}`);
      for (const s of p.servos.slice(0, 7)) { const l = s.link, j = m.joints[l]; print('  ', robot.links[l].id.padEnd(10), 'told', f3(j?.tau ?? 0), 'I*kt', f3(s.I * s.kt), 'out', f3(r.torque[l]), 'react', f3(r.react?.[l] ?? 0), 'q', f3(b.machines[0].q[l]), 'w', f3(w0[l]), 'V', f3(s.volts), 'aim', !!s.aim, 'radio', !!s.radio?.alive, 'ok', s.ok, 'D', f3(s.D), 'coul', f3(s.node.baseCoul ?? 0), 'phi', f3(s.node.phi ?? 0), 'sgn', s.node.s, 'extra', f3(b.machines[0].links[l].extra)); }
    }
    b.free?.();
  },
  stand() {
    const b = bout(), s = Number(args.find((a) => a.startsWith('--for='))?.slice(6) ?? 30), t = process.cpuUsage();
    let from = null, most = 0, feet = 0, f0 = null;
    const ok = go(b, s, { every: 0.5, each: (time) => {
      if (time < 1) return;
      const c = b.m.model.com, f = [...b.m.feet.values()].map((x) => x.at);
      from ??= [...c]; f0 ??= f.map((x) => [...x]);
      most = Math.max(most, Math.hypot(c[0] - from[0], c[1] - from[1])); feet = Math.max(feet, ...f.map((x, i) => Math.hypot(x[0] - f0[i][0], x[1] - f0[i][1])));
    } });
    const used = process.cpuUsage(t), ms = (used.user + used.system) / 1000, up = ok;
    save('stand', { ok: up && most < 0.01, up, seconds: b.time, fell: b.fell, driftMm: most * 1000, feetMm: feet * 1000, steps: b.m.steps, cpuPerS: ms / 1000 / b.time, ...peaks(b), bad: b.m.bad ?? 0 });
    b.free?.();
  },
  push() {
    const rows = {};
    for (const [name, d] of Object.entries({ front: [-1, 0], back: [1, 0], left: [0, -1], right: [0, 1] })) {
      if (!(args.find((a) => a.startsWith('--dirs='))?.slice(7) ?? 'front,back,left,right').split(',').includes(name)) continue;
      for (const size of (args.find((a) => a.startsWith('--size='))?.slice(7) ?? '0.3').split(',').map(Number)) {
        const b = bout();
        go(b, 1.5, { every: 0.5 });
        const total = size * robot.mass;
        let far = 0; const c0 = [...b.m.model.com];
        const ok = go(b, 4, { every: 0.05, each: (t) => { if (t < 0.05) b.frame.impulse([d[0] * total * STEP / 0.05, d[1] * total * STEP / 0.05, 0], b.frame.com); far = Math.max(far, Math.hypot(b.m.model.com[0] - c0[0], b.m.model.com[1] - c0[1])); } });
        rows[`${name} ${size}`] = { ok, Ns: total, fell: b.fell, steps: b.m.steps, farMm: far * 1000, still: Math.hypot(...b.m.model.vel) < 0.03, ...peaks(b) };
        print(name, size, ok ? 'stays up' : `falls at ${b.fell?.toFixed(2)}`, b.m.steps, 'steps');
        b.free?.();
      }
    }
    save('push', rows);
  },
  walk() {
    const b = bout({ places: [{ x: -1.75, y: -0.6, heading: 0 }] }), m = b.m;            // 3 m ahead of it have to be free: the box is 5 m wide in some classes
    if (args.includes('--film')) b.film = [];
    go(b, 1, { every: 0.5 });
    const v = Number(args.find((a) => a.startsWith('--v='))?.slice(4) ?? 0.4), limit = 3 / v * 2.5;
    let stage = 0, t1 = null, t2 = null, turned = 0, last = 0;
    const x0 = m.model.com[0];
    last = headed(b);
    const ok = go(b, limit + 8, { every: Number(args.find((a) => a.startsWith('--every='))?.slice(8) ?? 0.05), line: () => [headed(b), m.short ?? 0], each: (t) => {
      const h = headed(b); turned += ((h - last + 540) % 360) - 180; last = h;
      if (stage === 0) { m.want = { go: { v: [v, 0], w: -1.2 * m.home.yaw * 1 } }; if (m.model.com[0] - x0 >= 3) { stage = 1; t1 = t; turned = h; } }
      else if (stage === 1) { m.want = { yaw: Math.PI / 2 }; if (t > t1 + 0.5 && Math.abs(h - 90) < 5 && (m.mode === 'stand' || m.steps > 0 && !m.gait)) { stage = 2; t2 = t; } }
      else if (t > t2 + 3) b.done = true;
      return null;
    } });
    film(b, 'walk', 2.2, 2.2 + 7 * 0.11);
    save('walk', { ok, stage, v, fell: b.fell, metres: m.model.com[0] - x0, sideways: m.model.com[1], secondsFor3m: t1, turnTook: t2 && t2 - t1, heading: headed(b), steps: m.steps, still: Math.hypot(...m.model.vel) < 0.03, mode: m.mode, ...peaks(b), bad: m.bad ?? 0 });
    b.free?.();
  },
  /** A post in reach, struck with the hand: does it stand afterwards, how hard was the blow. */
  strike() {
    const rows = {};
    for (const name of (args.find((a) => a.startsWith('--hand='))?.slice(7) ?? 'handR').split(',')) {
      const probe = bout(), hand = probe.m.hands.find((h) => h.name === name) ?? probe.m.hands[0], reach = hand.reach, sh = hand.shoulder; probe.free?.();
      const px = sh[0] + 0.72 * reach, post = propRobot({ id: 'post', solid: geometry.wasm().Manifold.cube([60, 60, 1000], true), material: 'steel-mild', fixed: true });
      const b = bout({ props: [{ robot: post, x: px + 0.03, y: sh[1], heading: 0 }] }), m = b.m, h = m.hands.find((x) => x.name === hand.name);
      if (args.includes('--film')) b.film = [];
      go(b, 1, { every: 0.5 });
      let fast = 0, hit = null, top = 0, topAt = null; const x0 = [...m.model.com]; let sway = 0, jump = 0;
      const z = sh[2] - 0.05, ok = go(b, 3, { every: 0.05, line: () => [h.now, h.vel, m.hands[0].miss], each: (t) => {
        if (t < 0.45) m.want = { hands: { [h.name]: { at: [sh[0] + 0.12, sh[1], z + 0.02], vel: [0, 0, 0], hard: 0.5 } }, hips: { turn: 0.25 * Math.sign(-sh[1]) * -1, forward: -0.01 } };
        else if (t < 0.75) { const s = t - 0.45; m.want = { hands: { [h.name]: { at: [Math.min(px + 0.03, sh[0] + 0.12 + 9 * s * s * 1.6), sh[1], z], vel: [6, 0, 0], hard: 1 } }, hips: { forward: 0.015 } }; }
        else m.want = null;
        const v = Math.hypot(...(h.vel ?? [0, 0, 0])); if (t > 0.45 && t < 0.9 && !hit) { if (h.vel[0] > top) { top = h.vel[0]; topAt = [...h.now]; } if (top > 1 && h.vel[0] < 0.3 * top) hit = { t: t - 0.45, speed: top, topAt, at: [...h.now], short: px - h.now[0] }; } fast = Math.max(fast, v); const c = m.model.com; sway = Math.max(sway, Math.hypot(c[0] - x0[0], c[1] - x0[1])); jump = Math.max(jump, Math.abs(c[2] - x0[2]));
      } });
      film(b, 'strike', 1.4, 1.4 + 7 * 0.08, { follow: false, centre: [0.12, 0], boxes: [{ size: [0.06, 0.06, 1], at: [px + 0.03, sh[1], 0.5] }], angle: -48, far: 2.7 });
      rows[h.name] = { ok, fell: b.fell, handSpeed: fast, hit, swayMm: sway * 1000, jumpMm: jump * 1000, steps: m.steps, still: Math.hypot(...m.model.vel) < 0.05, ...peaks(b) };
      b.free?.();
    }
    save('strike', rows);
  },
  /** A foot comes off while it stands, and while it walks. */
  lose() {
    const rows = {};
    for (const [name, walking] of [['standing', false], ['walking', true]]) {
      const b = bout(), m = b.m;
      go(b, 1, { every: 0.5 });
      if (walking) { m.want = { go: { v: [0.3, 0], w: 0 } }; go(b, 1.5, { every: 0.25 }); }
      const leg = m.legs.at(-1), before = { mode: m.mode, legs: m.legs.length }, ids = leg.ids, id = ids[Math.max(0, ids.length - (ids.length > 4 ? 2 : 1))];
      b.damage.releaseLink(b.machines[0], b.machines[0].links.find((l) => l.id === id));
      b.goOn = true;
      go(b, 5, { every: 0.1 });
      const stood = { mode: m.mode, up: m.up }; let limps = null;
      if (!['fall', 'down'].includes(m.mode)) { const x = m.model.com[0]; m.want = { go: { v: [0.15, 0], w: 0 } }; const ok2 = go(b, 4, { every: 0.2 }); limps = { ok: !['fall', 'down'].includes(m.mode), metres: m.model.com[0] - x, mode: m.mode }; }
      rows[name] = { stood, limps, lost: id, before, after: m.mode, up: m.up, height: m.model.com[2] / m.facts.height, fell: b.fell, steps: m.steps, said: m.said.map((s) => s.text), stands: !['fall', 'down'].includes(m.mode) };
      b.free?.();
    }
    save('lose', rows);
  },
  /** Work of the joints against what the pack gave, and motors off: energy may only go down. */
  energy() {
    const b = bout(), m = b.m, all = b.machines[0].bodies, E = () => all.reduce((s, x) => s + x.energy() + x.mass * GRAVITY * x.com[2] + x.spins.reduce((q, sp) => q + 0.5 * sp.inertia * sp.w ** 2, 0), 0);                         // what the bodies weigh as the engine has them, rotors included
    go(b, 0.5, { every: 0.5 });
    const e0 = E(); let work = 0, pos = 0, elec = 0, worst = -Infinity;
    m.want = { go: { v: [0.4, 0], w: 0 } };
    // what the motors did: every push they gave a body, times the mean of its speeds before it and after the whole step. That is exact, whatever else pushed
    const M = b.machines[0], drive = M.drive.bind(M), P = b.power[0], spinOf = (x, w) => matVec(x.rot, matVec(x.inertia, matTVec(x.rot, w))), dt3 = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let acts = null;
    M.drive = (out, dt) => {
      const v0 = all.map((x) => [[...x.vel], [...x.ang]]), s0 = all.map((x) => x.spins.map((s) => s.w)); drive(out, dt);
      acts = all.map((x, i) => ({ v0: v0[i], p: x.vel.map((v, a) => x.mass * (v - v0[i][0][a])), l: spinOf(x, x.ang.map((w, a) => w - v0[i][1][a])), s: x.spins.map((s, k) => [s0[i][k], s.inertia * (s.w - s0[i][k])]) }));
    };
    const settle = () => { if (!acts) return; let d = 0; all.forEach((x, i) => { const a = acts[i]; d += dt3(a.p, a.v0[0].map((v, k) => 0.5 * (v + x.vel[k]))) + dt3(a.l, a.v0[1].map((w, k) => 0.5 * (w + x.ang[k]))); a.s.forEach(([w0, L], k) => { d += L * 0.5 * (w0 + x.spins[k].w); }); }); work += d; if (d > 0) pos += d; acts = null; };
    const ok = go(b, 4, { every: 0.5, each: () => {
      settle();
      for (const c of P.batteries) elec += (P.volts?.(c.plus, c.minus) ?? 0) * (c.amps ?? 0) * STEP;
      worst = Math.max(worst, E() - e0 - work);
    } });
    const walked = { ok, workJ: work, pushedInJ: pos, fromPackJ: elec, energyGainJ: E() - e0, mostAboveWorkJ: worst };
    m.want = { limp: true }; b.goOn = true;
    let last = E(), up = 0; const first = last;
    go(b, 1.5, { every: 0.25, each: () => { const e = E(); up = Math.max(up, e - last); last = Math.min(last, e); } });
    save('energy', { walked, limp: { fromJ: first, toJ: E(), mostRiseJ: up } });
    b.free?.();
  },
  /** Every hundredth of a second of a walk between --from and --to: where feet, soles and motors are. */
  trace() {
    for (const v of (args.find((a) => a.startsWith('--v='))?.slice(4) ?? '0.4').split(',').map(Number)) this.traced(v);
  },
  traced(v) {
    const num = (n, d) => Number(args.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d);
    const b = bout({ places: [{ x: v < 0 ? 0.5 : -1.75, y: -0.6, heading: 0 }] }), m = b.m, from = num('from', 1.8), to = num('to', 5); let kept = [], left = Infinity, z0 = 0, high = -9, low = 9, spin = 0; const x0 = m.model.com[0];
    go(b, 1, { every: 9 }); m.want = { go: { v: [v, 0], w: 0 } };
    let v0 = [...m.model.vel];
    z0 = m.model.com[2];
    const ok = go(b, to - 1, { every: 99, each: () => {
      if (b.count % 5) return;
      const c = m.model.com; high = Math.max(high, c[2] - z0); low = Math.min(low, c[2] - z0); spin = Math.max(spin, Math.abs(m.model.links[0].body.ang[2]));
      if (left === Infinity && (c[2] > z0 + 0.02 || m.up < 0.985 || Math.abs(headed(b)) > 8 || m.model.vel[0] > v + 0.25)) { left = 12; for (const s of kept) print(s); print('^^ from here on it goes wrong'); }
      const print1 = print; { const print = (s) => { if (left === Infinity) { kept.push(s); if (kept.length > 45) kept.shift(); } else if (left-- > 0) print1(s); };
      const full = m.model.links.slice(1).map((l, i) => [l.link.id, m.effort?.[i] ?? 0, m.lo[i], m.hi[i], m.model.q[i], m.limits[i]]).filter(([, t, lo, hi]) => t > 0.97 * hi || t < 0.97 * lo).map(([id, t, , , q]) => `${id}:${t.toFixed(0)}@${q.toFixed(2)}`);
      const fz = ((m.model.vel[2] - v0[2]) * HZ) / 5 + GRAVITY; v0 = [...m.model.vel];
      print(`${b.time.toFixed(3)} ${(m.gait?.phase ?? '-').padEnd(5)} z ${c[2].toFixed(3)} vz ${m.model.vel[2].toFixed(2)} g ${(fz / GRAVITY).toFixed(2)} vx ${m.model.vel[0].toFixed(2)} up ${f3(m.up)} ` + [...m.feet].map(([n, f]) => `${n}${f.swing ? '^' : '_'} ${(f.at[0] - c[0]).toFixed(3)},${(f.at[1] - c[1]).toFixed(3)},${(f.at[2] * 1000).toFixed(0)}/${Math.min(...f.corners.map((x) => x[2] * 1000)).toFixed(0)} N${(f.N ?? 0).toFixed(0)} ${f.touch ? 'T' : '-'}${f.swing ? `>${(f.swing.to[0] - c[0]).toFixed(3)},${(f.swing.to[1] - c[1]).toFixed(3)}` : ''}`).join(' | ') + ` full ${full.join(' ')}`); }
    } });
    print(`trace ${which} v ${v}: ${ok ? 'stays up' : 'falls'} at ${b.time.toFixed(2)} s, ${(m.model.com[0] - x0).toFixed(2)} m, ${m.steps} steps, height ${(1000 * low).toFixed(0)} to ${(1000 * high).toFixed(0)} mm, fastest spin ${spin.toFixed(2)} rad/s, heading ${headed(b).toFixed(1)}`);
    b.free?.();
  },
  /** Laid on its front and on its back: up again, with what learn.mjs has found? */
  async rise() {
    const { quatFromAxis, quatMul, quatToMat } = await import('../../sim/world.js'), rows = {}, keys = {};
    for (const [way, file] of [['front', 'front'], ['back', 'over'], ['back', 'back']]) { try { const k = JSON.parse(fs.readFileSync(path.join(OUT, `rise-${which}-${file}.json`), 'utf8')).best; if (k?.whole || k?.stood > 1.4) keys[way] ??= k.keys; } catch { /* not found yet */ } }
    robot.design.mech = { ...robot.design.mech, rise: keys };
    for (const way of ['front', 'back']) {
      const b = bout(), m = b.m, q = quatFromAxis([0, 1, 0], way === 'front' ? Math.PI / 2 : -Math.PI / 2), R = quatToMat(q), bodies = b.machines[0].bodies; let low = Infinity;
      for (const x of bodies) for (const it of x.items) for (const h of it.hulls) for (let i = 0; i < h.points.length; i += 3) low = Math.min(low, matVec(R, [h.points[i], h.points[i + 1], h.points[i + 2]])[2]);
      for (const x of bodies) x.place([0, 0, 0.004 - low], quatMul(q, [0, 0, 0, 1]));
      m.mode = 'down'; b.goOn = true; if (args.includes('--film')) b.film = [];
      b.step(); m.mode = 'down'; go(b, 0.6, { every: 0.3 }); m.want = { up: true };
      let up = null, since = null; go(b, 14, { every: 0.2, line: () => [m.rise?.how ?? '', m.rise?.k ?? 0], each: () => { const good = ['stand', 'walk', 'catch'].includes(m.mode) && m.up > 0.9; since = good ? since ?? b.time : null; if (since && b.time - since > 3) { up = since; b.done = true; } } });
      if (up) film(b, `rise-${way}`, 0.6, up + 0.4, { high: 0.3, follow: true });
      rows[way] = { up: !!up, seconds: up && up - 0.6, tries: m.rise?.tries ?? 0, said: m.said.map((s) => s.text), ...peaks(b) };
      print(way, up ? `up after ${(up - 0.6).toFixed(2)} s` : 'stays down', m.said.map((s) => s.text).join('; '));
      b.free?.();
    }
    save('rise', rows);
  },
  /** Turns on the spot. */
  spin() {
    const b = bout(), m = b.m; go(b, 1, { every: 9 });
    m.want = { go: { v: [0, 0], w: 1.2 } };
    const yaws = () => [m.home?.yaw ?? 0, m.yaw, ...[...m.feet.values()].map((f) => f.yaw), ...m.model.links.slice(1).map((l, i) => (/yaw|turn/.test(l.link.id) ? m.model.q[i] : null)).filter((x) => x !== null)];
    const h0 = headed(b); let ok = go(b, 3, { every: 0.1, line: yaws }); const turned = headed(b) - h0;
    m.want = null; ok &&= go(b, 2, { every: 0.2, line: yaws });
    save('spin', { ok, turnedIn3s: turned, at: headed(b), steps: m.steps, ...peaks(b) });
    b.free?.();
  },
  /** Legs on wheels: rolls 2 m, stops, turns, and takes a push from the side while it rolls. */
  roll() {
    const b = bout({ places: [{ x: -1.5, y: 0, heading: 0 }] }), m = b.m;
    go(b, 1, { every: 0.25 });
    const x0 = m.model.com[0], h0 = m.model.com[2]; let low = 9, most = 0;
    m.want = { go: { v: [0.9, 0], w: 0 } };
    let ok = go(b, 1.4, { every: 0.1, line: () => [[...m.throttles.values()]], each: () => { low = Math.min(low, m.model.com[2]); most = Math.max(most, m.model.vel[0]); } });
    b.frame.impulse([0, 0.3 * robot.mass, 0], b.frame.com);
    ok &&= go(b, 1, { every: 0.1 });
    const far = m.model.com[0] - x0; m.want = null;
    ok &&= go(b, 1, { every: 0.1 });
    const still = Math.hypot(...m.model.vel); m.want = { go: { v: [0, 0], w: 1.2 } };
    ok &&= go(b, 1.3, { every: 0.2, line: () => [headed(b)] });
    const heading = headed(b); m.want = { hips: { height: -0.1 } };
    ok &&= go(b, 1, { every: 0.25 });
    ok &&= far > 0.9 && still < 0.15 && Math.abs(heading) > 40;
    save('roll', { ok, fell: b.fell, metres: far, topSpeed: most, lowest: low / h0, speedAfterStop: still, turned: heading, lowered: h0 - m.model.com[2], steps: m.steps, ...peaks(b) });
    b.free?.();
  },
  /** Two of them in one box, both walking about, shoving: processor time for one second. */
  cpu() {
    const b = bout({ robots: [robot, robot], places: [{ x: -0.8, y: 0, heading: 0 }, { x: 0.8, y: 0, heading: Math.PI }], hurtless: false });
    let mech = 0; for (const m of b.mechs) { const f = m.step.bind(m); m.step = (dt) => { const t = performance.now(), r = f(dt); mech += performance.now() - t; return r; }; }
    b.simulate(1); mech = 0;
    const t = performance.now(), s = 5;
    for (let k = 0; k < s * 60; k++) { b.mechs.forEach((m, i) => { m.want = { go: { v: [0.25 * Math.sin(k / 40 + i), 0.1], w: 0.3 } }; }); b.simulate(1 / 60); }
    const ms = performance.now() - t;
    save('cpu', { perSecondOfFight: ms / 1000 / s, ofThatBalance: mech / 1000 / s, modes: b.mechs.map((m) => m.mode), steps: b.mechs.map((m) => m.steps) });
    b.free?.();
  },
};
for (const mark of marks) { const c0 = process.cpuUsage().user; try { await MARKS[mark](); } catch (e) { print(mark, 'broke:', e.stack.split('\n').slice(0, 6).join('\n')); } print('cpu', ((process.cpuUsage().user - c0) / 1e6).toFixed(1), 's'); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { await run(process.argv.slice(2)); process.exit(0); }
