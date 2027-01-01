// What somebody who watches would see, counted without drawing a picture: is the face to be seen, is a hand to be seen, and is that hand on
// something? The camera is the one of the page (house/bench/shots.js). What stands in the way: the robot, cell by cell, and the boxes of the
// reels, the tools and of what is in somebody's hands. It is stricter than a kind eye and kinder than a strict one, and it does not
// tire: it looks five times a second at a whole build.
//   const eyes = new Eyes(bench); after every step: eyes.look(dt); at the end: eyes.told, eyes.windows(…)
import { PerspectiveCamera, Vector3 } from 'three';
import { Eye } from '../house/eye.js';
import { placeOf } from '../house/eye.js';
import { VIEWS } from '../house/things.js';
import { MAT, TOP } from '../house/bench/floor.js';
import { Shots } from '../house/bench/shots.js';

const EVERY = 0.2, JOINTS = [0, 5, 6, 11, 12, 17, 18, 23, 24, 25, 28, 31], NEAR = 0.014, SEEN = 0.5, CLEAR = 0.65;
const PAGES = new Set(['drawing', 'slate', 'manual', 'pad', 'notebook', 'pencil', 'mug', 'rag']);          // to hold one of these is to do something; a key on its way is not
const FIXED = [[[0.02, 0.37, TOP], [0.56, 0.49, TOP + 0.10]], [[-0.82, 0.33, TOP], [-0.50, 0.50, TOP + 0.09]]];               // reels, box with the tools
const a = new Vector3(), b = new Vector3(), way = new Vector3(), v = new Vector3();
const joint = (hand, i, out) => out.fromArray(hand.nodes, i * 4).multiplyScalar(hand.u.uS.value).applyQuaternion(hand.q).add(hand.p);

export class Eyes {
  constructor(bench, { size = [1600, 900] } = {}) {
    const camera = new PerspectiveCamera(36, size[0] / size[1], 0.03, 60), eye = new Eye(camera, { cols: 1, rows: 1 }), view = VIEWS.bench;
    eye.resize(...size, { left: 0, top: 0, right: size[0], bottom: size[1] });
    eye.goBackTo(placeOf(view.eye, view.at), { cut: true });
    Object.assign(this, { bench, eye, camera, shots: new Shots(eye, bench), t: 0, left: 0, rows: [], kinds: new Map() });
    this.shots.ask({ cut: true });
  }

  look(dt) {
    this.t += dt;
    this.shots.tick(dt);
    this.eye.tick(dt);
    this.bench.crew.eye = this.camera.position;
    this.left -= dt;
    if (this.left > 0) return;
    this.left += EVERY;
    this.rows.push(this.now());
  }

  // Is this point in the picture, and nothing before it?
  sees(p, r = 0) {
    v.copy(p).project(this.camera);
    if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.97 || v.z > 1) return false;
    const { space } = this.bench, from = this.camera.position;
    way.copy(from).sub(p);
    const long = way.length();
    way.divideScalar(long);
    for (let d = 0.016 + r; d < Math.min(long, 0.8); d += 0.005) if (space.at(a.copy(p).addScaledVector(way, d))) return false;
    if (p.z > MAT - 0.01) for (const [lo, hi] of FIXED) if (through(p, way, long, lo, hi)) return false;
    return true;
  }

  now() {
    const { bench } = this, { owner } = bench, { you } = bench.stage.pace, f = owner.figure;
    const eyes = [-1, 1].map((s) => f.pos.clone().addScaledVector(f.forward, 0.115).addScaledVector(f.up, 0.045).addScaledVector(f.right, s * 0.055));
    const front = way.copy(this.camera.position).sub(f.pos).setZ(0).normalize().dot(b.copy(f.forward).setZ(0).normalize());
    const face = eyes.every((e) => this.sees(e)) && front > 0.35, hands = [];
    for (const w of bench.crew.workers) for (const lane of w.lanes) for (const side of ['R', 'L']) {
      const hand = lane.pair[side];
      if (!hand.on) continue;
      const seen = JOINTS.filter((i) => this.sees(joint(hand, i, b).clone())).length / JOINTS.length;
      const robot = JOINTS.some((i) => bench.space.onRobot(joint(hand, i, b), NEAR) > 0), part = !robot && this.onPart(hand), holds = lane.grasp[side]?.thing ?? null;
      const tool = holds?.hold?.at ? holds : null, work = tool ? bench.space.crowded(tool.p, 0.03) > 0 || this.nearPart([tool.p], 0.02) : false;            // the tip of the tool is at the metal
      hands.push({ who: w.helps ? 'gloves' : 'you', side, seen, robot, part, holds: holds?.name ?? null, carries: Boolean(holds && !tool), work, p: hand.p.clone(), empty: !robot && !part && !holds });
    }
    const hover = hands.filter((h) => h.seen > 0.4 && h.empty && h.p.z > MAT + 0.075 && h.p.y < 0.6).length;                   // empty hands in the air
    const good = hands.filter((h) => h.seen >= SEEN), on = good.some((h) => h.robot || h.part || h.work || (h.carries && !PAGES.has(h.holds))), some = good.length > 0, busy = on || good.some((h) => PAGES.has(h.holds));
    const loose = good.filter((h) => !(h.robot || h.part || h.work || h.carries || h.holds)).length;                          // hands in the picture that have nothing to do with anything
    const kind = you.job?.kind ?? `${you.job?.do ?? '-'}/${owner.queue[0]?.kind ?? '-'}`;
    // the strict eye: the face, and most of a hand that is at the robot, at a part or at a page, or that has the tip of its tool at the metal
    const clear = face && hands.some((h) => h.seen >= CLEAR && (h.robot || h.part || h.work || h.carries || PAGES.has(h.holds)));
    const row = { t: this.t, face, some, busy, on, loose, clear, hover, kind, hands };
    const by = this.kinds.get(kind) ?? { n: 0, face: 0, some: 0, sure: 0, on: 0 };
    by.n++; by.face += face; by.some += some; by.sure += face && busy; by.loose = (by.loose ?? 0) + (loose > 1); by.on += row.on; by.hover = (by.hover ?? 0) + (hover > 0); by.clear = (by.clear ?? 0) + clear;
    this.kinds.set(kind, by);
    return row;
  }

  onPart(hand) { return this.nearPart(JOINTS.map((i) => joint(hand, i, b).clone()), NEAR); }

  nearPart(points, r) {
    return [...this.bench.seen.recs.values()].some((rec) => {
      if (!rec.piece || !rec.node?.parent || rec.thing?.at === 'robot') return false;
      const { size } = rec.piece;
      rec.node.updateWorldMatrix(true, false);
      return points.some((p) => { rec.node.worldToLocal(b.copy(p)); return Math.abs(b.x) < size.x / 2 + r && Math.abs(b.y) < size.y / 2 + r && Math.abs(b.z) < size.z / 2 + r; });
    });
  }

  // Ten stills, one every 6 s, from every second of the build: how many of these sets reach the mark?
  windows({ from = 6, until = this.t - 1, sure = 7, on = 4 } = {}) {
    const at = (t) => this.rows[Math.min(this.rows.length - 1, Math.round(t / EVERY))], out = [];
    for (let t = from; t + 60 < until; t += 1) {
      const ten = Array.from({ length: 10 }, (_, k) => at(t + 6 * (k + 1)));
      out.push({ t, sure: ten.filter((r) => r.face && r.busy).length, on: ten.filter((r) => r.on).length, clear: ten.filter((r) => r.clear).length });
    }
    const good = out.filter((x) => x.sure >= sure && x.on >= on), worst = [...out].sort((p, q) => p.sure - q.sure || p.on - q.on);
    return { strict: +(out.reduce((s, x) => s + x.clear, 0) / Math.max(1, out.length)).toFixed(2), strict7: `${Math.round((100 * out.filter((x) => x.clear >= 7).length) / Math.max(1, out.length))} %`, sets: out.length, reached: good.length, share: `${Math.round((100 * good.length) / Math.max(1, out.length))} %`, worst: worst.slice(0, 1).concat(worst.filter((x, i) => i && worst.slice(0, i).every((y) => Math.abs(y.t - x.t) > 60)).slice(0, 7)), mean: +(out.reduce((s, x) => s + x.sure, 0) / Math.max(1, out.length)).toFixed(2) };
  }

  get told() {
    const n = this.rows.length, pc = (x, m = n) => `${Math.round((100 * x) / Math.max(1, m))}%`, count = (f) => this.rows.filter(f).length;
    const list = [...this.kinds].sort((p, q) => (q[1].n - q[1].clear) - (p[1].n - p[1].clear));
    return {
      seconds: Math.round(this.t), face: pc(count((r) => r.face)), hand: pc(count((r) => r.some)), sure: pc(count((r) => r.face && r.busy)), on: pc(count((r) => r.on)), clear: pc(count((r) => r.clear)), hover: pc(count((r) => r.hover)), moves: this.shots.moves, windows: this.windows(),
      kinds: list.slice(0, 40).map(([k, x]) => `${k.padEnd(20)} ${String(Math.round(x.n * EVERY)).padStart(4)} s  lost ${String(Math.round((x.n - x.clear) * EVERY)).padStart(3)} s  clear ${pc(x.clear, x.n)} face ${pc(x.face, x.n)} hand ${pc(x.some, x.n)} sure ${pc(x.sure, x.n)} on ${pc(x.on, x.n)} hover ${pc(x.hover, x.n)}`),
    };
  }
}

// Does the way from p to whoever watches go through this box?
function through(p, d, long, lo, hi) {
  let near = 0.02, far = long;
  for (const [k, x] of [[0, 'x'], [1, 'y'], [2, 'z']]) {
    if (Math.abs(d[x]) < 1e-6) { if (p[x] < lo[k] || p[x] > hi[k]) return false; continue; }
    const s = (lo[k] - p[x]) / d[x], t = (hi[k] - p[x]) / d[x];
    near = Math.max(near, Math.min(s, t)); far = Math.min(far, Math.max(s, t));
  }
  return near < far;
}
