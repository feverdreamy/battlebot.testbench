// A way to get up, looked for on the bench for one body and written into its design (design.mech.rise, played by rise.js).
//   const found = await learn(robot, { seconds: 120 })       { rise: { front: [[s, { joint: rad }], …], back: … }, sides: { front: { up, tried, s }, … }, state }
//   learn(robot, { state: found.state, … })                  goes on where it stopped
// It tries: the mech lies on the floor in a box of its own (light.js: bodies, joints, floor and motors of the game, no electrics), is led through a row of
// poses and is watched. The first rows are those of a person: soles in and arms thrown forwards from the back, knees in and the chest pushed up from the front;
// and what the judge has found by weight and leverage alone (viable.js). The best tries say where to look next. What stands for a second and a half has to do it
// twice more in the whole game, with its battery, its controllers and all. Nothing here knows a certain build: limbs, ranges and motors come from the machine.
import { STEP, add, clamp, makeRandom, matVec, quatFromAxis, quatMul, quatToMat } from '../world.js';
import { Light } from './light.js';
import { lying } from './rise.js';
import { Judge } from './viable.js';

const { PI, abs, cos, log, max, min, sqrt } = Math, DEG = PI / 180;
const TURN = { back: [[0, 1, 0], -PI / 2], front: [[0, 1, 0], PI / 2], left: [[1, 0, 0], -PI / 2], right: [[1, 0, 0], PI / 2] };
const ROUND = 18, BEST = 4;
// degrees for the joints of a row, by what they do: hips, knees, ankles, shoulders, elbows (forwards and up), arms outwards; s. Out of what two legs of 14 kg learned
const FIRST = {
  front: [[-105, 71, -16, -29, -67, 2, 0.55], [-105, 71, -37, -68, 40, 8, 0.3], [-100, 40, -10, -105, 30, 2, 0.55], [-90, 70, 0, -65, 40, 2, 0.25]],
  back: [[-103, 47, -32, 40, 38, 5, 0.55], [-103, 80, -38, 58, 63, 10, 0.25], [-103, 45, -43, -100, 63, 8, 0.4], [-103, 50, -40, -165, 30, 2, 0.25]],
};

/** On that side, just over the floor. */
function lay(robot, side, make) {
  const b = make(robot), m = b.mechs[0].mech ?? b.mechs[0], q = quatFromAxis(...TURN[side]), R = quatToMat(q), { bodies } = b.machines[0];
  let low = Infinity;
  for (const body of bodies) for (const it of body.items) for (const h of it.hulls) for (let i = 0; i < h.points.length; i += 3) low = min(low, matVec(R, [h.points[i], h.points[i + 1], h.points[i + 2]])[2]);
  for (const body of bodies) body.place(add([0, 0, 0.004 - low], [0, 0, 0]), quatMul(q, [0, 0, 0, 1]));
  m.mode = 'down'; m.want = { limp: false };
  return { b, m };
}
const places = [{ x: 0, y: 0, heading: 0 }], light = (robot) => new Light({ robots: [robot], places });

/** What is moved together, the left with the right: for each pair of legs hips, knees and ankles, for each pair of arms shoulders and elbows, and both outwards. [joint, sign, piece] */
function setsOf(m) {
  const axis = (i, a) => abs(m.model.links[i].axis[a]) > 0.7, id = (i) => m.model.links[i].link.id, sets = [], arms = m.hands.filter((h) => !/head/.test(h.name));
  const pairs = (limbs, at) => { const out = []; for (const l of limbs) { const p = at(l), mate = out.find((o) => o.length === 1 && abs(at(o[0])[0] - p[0]) < 0.05 && abs(at(o[0])[1] + p[1]) < 0.05); if (mate) mate.push(l); else out.push([l]); } return out; };
  const across = (pair, k) => pair.map((l) => l.chain.filter((i) => axis(i, 1))[k]).filter(Boolean).map((i) => [id(i), Math.sign(m.model.links[i].axis[1]), i]);
  const out = (pair, at) => pair.map((l) => [l.chain.find((i) => axis(i, 0)), at(l)[1] > 0 ? 1 : -1]).filter(([i]) => i).map(([i, s]) => [id(i), s * Math.sign(m.model.links[i].axis[0]), i]);
  const legs = pairs(m.legs, (l) => l.hip), hands = pairs(arms, (h) => h.shoulder);
  for (const pair of legs) { for (let k = 0; k < 3; k++) sets.push(across(pair, k)); if (m.legs.length > 2) sets.push(out(pair, (l) => l.hip)); }
  for (const pair of hands.length ? hands : [[]]) { for (let k = 0; k < 2; k++) sets.push(across(pair, k)); sets.push(out(pair, (h) => h.shoulder)); }
  // what else turns and belongs to no leg: a waist
  const known = new Set(sets.flatMap((s) => s.map(([, , i]) => i)));
  if (m.legs.length !== 2) m.model.links.forEach((l, i) => { if (i && !known.has(i) && axis(i, 2) && m.motors[i - 1]) sets.push([[id(i), 1, i]]); });
  return sets;
}

const near = (a, b) => abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2]) < 0.5, up = (R) => [R[6], R[7], R[8]];

/** The judge's ways as rows to begin with: [{ from: [how the trunk lies], keys: [[s, { joint: rad }], …] }]. Slowly from pose to pose, for in his world nothing swings. */
function judged(robot, seed) {
  const judge = new Judge(robot, { seed }), rows = [], { body } = judge;
  judge.stand(); judge.move(); judge.up();
  for (const { s, done, end } of judge.ups ?? []) {
    if (!done) continue;
    const poses = [];
    for (let x = end; x?.path; x = x.before) poses.unshift(x.c.q);
    let from = s.c.q;
    const keys = [];
    for (const q of poses) { let most = 0; for (const k of body.bend) most = max(most, abs(q[k] - from[k])); if (most < 0.02) continue; from = q; keys.push([Number(clamp(most / 1.8, 0.25, 1.6).toFixed(2)), Object.fromEntries(body.bend.filter((k) => body.actOf.has(k)).map((k) => [body.links[k].id, Number(q[k].toFixed(3))]))]); }
    rows.push({ from: up(s.c.R).map((x) => Number(x.toFixed(2))), keys });
  }
  return rows;
}

/** One side. state: what is known already; until: ms of performance.now(). */
class Search {
  constructor(robot, side, { seed, rows = [] }) {
    this.robot = robot; this.side = side; this.rows = rows;
    const { b, m } = lay(robot, side, light), two = m.legs.length === 2;
    this.sets = setsOf(m);
    this.span = this.sets.map((set) => (set.length ? [max(...set.map(([, s, i]) => (s > 0 ? m.limits[i - 1][0] : -m.limits[i - 1][1]))) + 0.03, min(...set.map(([, s, i]) => (s > 0 ? m.limits[i - 1][1] : -m.limits[i - 1][0]))) - 0.03] : [0, 0]));
    b.free();
    this.W = this.sets.length + 1;                                                     // the last number of a pose is its time
    const first = two ? (FIRST[side] ?? FIRST.front).flatMap((pose) => pose.map((x, i) => (i === this.W - 1 ? x : clamp(x * DEG, ...this.span[i])))) : Array.from({ length: 4 * this.W }, (_, i) => (i % this.W === this.W - 1 ? 0.5 : clamp(0, ...this.span[i % this.W])));
    this.state = { mean: first, dev: first.map((_, i) => (i % this.W === this.W - 1 ? 0.12 : two ? 0.26 : 0.9)), rounds: 0, tried: 0, best: null, seed };
  }

  keys(x) {
    const { W, sets, span } = this;
    return Array.from({ length: x.length / W }, (_, k) => [Number(clamp(x[k * W + W - 1], 0.2, 1.2).toFixed(3)), Object.fromEntries(sets.flatMap((set, i) => set.map(([id, s]) => [id, Number((s * clamp(x[k * W + i], ...span[i])).toFixed(3))])))]);
  }

  /** Led through the row in the light box. score: how near it came; 10 and more: it stood. */
  attempt(keys) {
    const { robot, side } = this, { b, m } = lay(robot, side, light);
    robot.design.mech = { ...robot.design.mech, rise: Object.fromEntries(Object.keys(TURN).map((k) => [k, keys])) };
    let score = 0, stood = 0;
    b.simulate(0.35);
    const lies = lying(m.model.links[0].body.rot);
    m.mode = 'down'; m.want = { up: true };
    const most = keys.reduce((s, k) => s + k[0], 0) + 2.2;
    for (let t = 0; t < most; t += 1 / 60) {
      b.simulate(1 / 60);
      if (!['down', 'fall', 'rise'].includes(m.mode)) { stood += 1 / 60; if (stood > 1.5 && m.up > 0.95) break; } else { if (stood > 0.2 || (m.mode === 'down' && t > 0.3)) break; stood = 0; }
      const soles = [...m.feet.values()];
      if (!soles.length) { score = max(score, 1 + m.up); continue; }
      const on = soles.filter((f) => f.low < 0.02).length / soles.length, hang = min(0, m.insideSoles?.() ?? -1);
      score = max(score, 0.6 * min(1, m.model.com[2] / m.facts.height) * (0.4 + 0.6 * on) + 0.5 * max(0, m.up) * on + 1.2 * on * max(0, 1 + hang / 0.25) * max(0, m.up + 0.3));
    }
    b.free();
    return { score: stood > 1.4 ? 10 + stood : score + 2 * stood, stood: stood > 1.4, lies };
  }

  /** Twice more in the whole game, let go at another moment each time. */
  async holds(keys) {
    const { Bout } = await import('../index.js'), whole = (robot) => new Bout({ robots: [robot], places, brains: [null], referee: false, tape: false, loose: false, hurtless: true, seconds: 1e4, seed: 3 });
    this.robot.design.mech = { ...this.robot.design.mech, rise: Object.fromEntries(Object.keys(TURN).map((k) => [k, keys])) };
    for (const wait of [0.6, 0.35]) {
      const { b, m } = lay(this.robot, this.side, whole), most = keys.reduce((s, k) => s + k[0], 0) + 3.5;
      let since = null, up = false;
      for (let k = 0; k < wait / STEP; k++) b.step();
      m.mode = 'down'; m.want = { up: true };
      for (let t = 0; t < most && !up; t += STEP) { b.step(); const good = !['down', 'fall', 'rise', 'off'].includes(m.mode) && m.up > 0.9; since = good ? since ?? t : null; if (m.mode === 'down' && t > 0.5) break; up = since !== null && t - since > 1.5; }
      b.free();
      if (!up) return false;
    }
    return true;
  }

  async look(until, breathe) {
    const { state } = this, random = makeRandom(state.seed * 1000 + state.rounds * 77 + 5), gauss = () => sqrt(-2 * log(random() + 1e-12)) * cos(2 * PI * random());
    const whole = async (keys) => { if (!await this.holds(keys)) return false; state.keys = keys; return true; };
    for (const row of state.rows ? [] : this.rows) for (const pace of [1, 0.6, 1.7]) {      // the judge's own, as they are, quicker and slower
      const keys = row.keys.map(([s, q]) => [Number((s * pace).toFixed(2)), q]), r = this.attempt(keys);
      state.tried++;
      if (r.stood && await whole(keys)) return true;
      if (await breathe()) return false;
    }
    state.rows = true;
    while (performance.now() < until) {
      const tries = [];
      for (let i = 0; i < ROUND && performance.now() < until; i++) {
        const x = i === 0 && state.best ? state.best.x : i === 0 ? state.mean : state.mean.map((m, k) => m + state.dev[k] * gauss()), keys = this.keys(x), r = this.attempt(keys);
        state.tried++;
        tries.push({ x: [...x], score: r.score });
        if (!state.best || r.score > state.best.score) state.best = { x: [...x], score: r.score };
        if (r.stood && await whole(keys)) return true;
        if (await breathe()) return false;
      }
      if (tries.length < 8) break;
      const top = tries.sort((a, b) => b.score - a.score).slice(0, BEST);
      state.mean = state.mean.map((m, k) => 0.3 * m + 0.7 * top.reduce((s, t) => s + t.x[k], 0) / top.length);
      state.dev = state.dev.map((d, k) => max(0.03, 0.55 * d + 0.54 * sqrt(top.reduce((s, t) => s + (t.x[k] - state.mean[k]) ** 2, 0) / top.length)));
      state.rounds++;
    }
    return false;
  }
}

/**
 * seconds: of the clock, for all sides together. breathe(): called between two tries, may be async; true stops the search. On wheels and
 * tracks ground.js pushes with arms alone; what it does not get up that way gets a row here too.
 */
export async function learn(robot, { seconds = 120, sides = Object.keys(TURN), seed = 1, state = {}, breathe = () => false } = {}) {
  const mine = robot.design.mech, found = { rise: { ...mine?.rise }, sides: {}, state }, { b, m } = lay(robot, sides[0], light), none = !m.motors.some(Boolean);
  b.free();
  if (none) return found;
  // where it comes to rest when it is laid there limp: a narrow one does not stay on its side, a flat one lies on its back in the end whatever way it fell
  const jobs = [];
  for (const side of sides) {
    const { b: box, m: mech } = lay(robot, side, light);
    box.simulate(0.9);
    const R = mech.model.links[0].body.rot, at = lying(R);
    if (R[8] < 0.8 && !jobs.some((j) => j.at === at)) jobs.push({ at, dir: up(R) });
    box.free();
  }
  state.judged ??= judged(robot, seed);
  const from = performance.now();
  for (const [k, { at: side, dir }] of jobs.entries()) {
    const same = jobs.slice(0, k).find((j) => found.rise[j.at] && near(j.dir, dir));
    if (same) found.rise[side] ??= found.rise[same.at];
    if (found.rise[side]) { found.sides[side] = { up: true, tried: 0 }; continue; }
    const search = new Search(robot, side, { seed, rows: state.judged.filter((r) => near(r.from, dir)) });
    if (state[side]) search.state = state[side]; else state[side] = search.state;
    const until = performance.now() + max(0, from + 1000 * seconds - performance.now()) / (jobs.length - k), done = search.state.keys ? true : await search.look(until, breathe);
    if (done) found.rise[side] = search.state.keys;
    found.sides[side] = { up: done, tried: search.state.tried, best: Number((search.state.best?.score ?? 0).toFixed(2)) };
  }
  // one that lies flat on its back is told by a hair which way its nose points
  for (const [a, b_] of [['back', 'front'], ['front', 'back']]) if (found.rise[a] && !found.rise[b_] && !jobs.some((j) => j.at === b_) && jobs.some((j) => j.at === a && j.dir[2] < -0.8)) found.rise[b_] = found.rise[a];
  robot.design.mech = mine;
  return found;
}
