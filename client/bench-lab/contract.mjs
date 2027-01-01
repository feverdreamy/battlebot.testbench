// What a bench has promised, counted while a build is played in Node (test/bench-hands.mjs, tools/benchdry.mjs):
//   behind    never more than 90 s behind the agent                        lazy     never idle while there is work somebody could begin
//   hanging   nothing hangs in the air: mat, block, stand or hands          adrift   no tray and no part in the air without a hand on it
//   pairs, trays   two of each at most (one part by itself on the mat is no tray)
//   again     nothing the owner does by themselves twice within two minutes
//   inFace    nothing in the head, and nothing between the eyes and whoever watches
//   alone     no tool in the air, and none that moves, without a hand on its handle
//   nothing   no screw, no hole, no stroke of the file and no seam where there is no metal
//   touching  how often a hand is on the robot, on a part or on something it holds. A wire and a belt lie where the hands put them
// const c = new Contract(bench); after every step: c.look(dt); at the end: c.told
import { Vector3 } from 'three';
import { MAT, TOP } from '../house/bench/floor.js';
import { cornersOf } from '../house/bench/metal.js';

const EVERY = 0.2, NEAR = 0.012, TWICE = 120, WATCHER = [-0.63, -1.56, 1.21];          // where the camera usually is
const JOINTS = [0, 6, 12, 18, 24, 25, 26, 27, 28, 29, 31], a = new Vector3(), b = new Vector3(), c = new Vector3();
const FINGERS = [5, 11, 17, 23, 24, 25, 26, 27, 28];
const GRASP = 0.075, AT_IT = 0.02;                          // m between a hand and the handle it holds; between what is worked at and metal
const WORK = new Set(['fixed', 'drilled', 'checked', 'unscrewed', 'pressed', 'smoothed', 'stroke', 'soldered', 'glued', 'welded', 'plugged', 'pulled', 'hit', 'traced', 'measured']);

// In somebody's hands, itself or with the stack it lies in
function carried(node, held) {
  for (let n = node; n; n = n.parent) if (held.has(n)) return true;
  return false;
}

export class Contract {
  constructor(bench) {
    Object.assign(this, { bench, t: 0, left: 0, n: 0, behind: 0, lazy: 0, lazyNow: 0, lazyMost: 0, idle: 0, hanging: 0, stood: 0, adrift: 0, sunk: 0, inFace: 0, touching: 0, onRobot: 0, onPart: 0, pairs: 0, trays: 0, third: 0, again: [], notes: [], last: new Map(), kinds: new Map(), job: null, faces: new Map(), by: new Map(), airs: new Map(), alone: 0, tools: new Map(), was: new Map(), nothing: 0, empty: new Map() });
    if (!bench.crew) return;
    if (!bench.crew.eye) bench.crew.eye = new Vector3(...WATCHER);
    const { on } = bench.crew;
    bench.crew.on = (event) => { on?.(event); this.works(event); };
  }

  look(dt) {
    this.t += dt;
    const { bench } = this, { pace } = bench.stage, { you } = pace;
    this.behind = Math.max(this.behind, bench.stage.behind);
    if (you.job && you.job !== this.job) this.begins(you.job);
    this.job = you.job;
    const waits = ['idle', 'wait', undefined].includes(you.job?.do);
    if (waits) this.idle += dt;
    if (waits && !bench.stage.dirty && !pace.source.blocked?.() && pace.jobs.some((j) => pace.mayDo(j, 'you', 1) && pace.ready(j))) { this.lazy += dt; this.lazyMost = Math.max(this.lazyMost, this.lazyNow += dt); } else this.lazyNow = 0;
    this.handles(dt);
    this.left -= dt;
    if (this.left > 0) return;
    this.left += EVERY;
    this.n++;
    this.hands();
    this.things();
    this.stands();
    this.wood();
  }

  // Every tool that is to be seen is in its place, on the mat, or has a hand on it
  handles(dt) {
    const { owner, crew } = this.bench;
    for (const thing of owner?.box.things ?? []) {
      const { group, p } = thing, was = this.was.get(thing) ?? p.clone(), moves = p.distanceTo(was) > 0.0015;
      this.was.set(thing, was.copy(p));
      if (!group.visible || (!moves && (thing.hung || (!thing.user && thing.there)))) continue;
      // it still lies on the mat, and a hand is on its way to it
      if (!moves && thing.before?.handy && !crew.workers.some((w) => w.lanes.some((l) => ['R', 'L'].some((s) => l.grasp[s]?.thing === thing && l.grasp[s].firm)))) continue;
      const held = [thing.hold, thing.second].filter((x) => x?.at).map((x) => thing.point(x.at)), hands = crew.workers.flatMap((w) => w.lanes.flatMap((l) => ['R', 'L'].filter((s) => l.grasp[s]?.thing === thing).map((s) => l.pair[s])));
      const far = Math.min(9, ...hands.filter((h) => h.on && h.mesh.visible).flatMap((h) => held.map((at) => Math.min(h.p.distanceTo(at), h.tip(b).distanceTo(at), h.grip(b).distanceTo(at)))));
      if (far < GRASP || (!moves && p.distanceTo(owner.box.spot(thing)) < 0.004)) continue;
      this.alone += dt;
      const what = `${thing.name} (${crew.workers.flatMap((w) => w.queue.slice(0, 1).map((job) => `${w.helps ? 'gloves' : 'owner'} ${job.kind}`)).join(', ')})`, had = this.tools.get(what);
      if (!had && this.notes.length < 60) this.notes.push(`${this.t.toFixed(1)} s ${what} ${moves ? 'moves' : 'stands'} by itself, a hand ${far < 9 ? `${(far * 100).toFixed(0)} cm away` : 'nowhere'}`);
      this.tools.set(what, (had ?? 0) + dt);
    }
  }

  // Something has just been done to metal: is there any?
  works({ name, act, index = 0, worker }) {
    if (!WORK.has(name) || Math.abs(worker.figure.pos.y - 0.7) > 0.6) return;
    const at = (x) => (x?.isVector3 ? x : Array.isArray(x) ? c.set(...x) : null), list = act.points ? [act.points[index]?.at ?? act.points[index]] : act.path ?? act.edge ?? (act.a ? [act.a.at ?? act.a, act.b.at ?? act.b] : [act.at]);
    const points = list.map((x) => at(x)?.clone()).filter(Boolean);
    if (!points.length || points.some((p) => this.bench.space.crowded(p, AT_IT) > 0 || this.nearPart(p, AT_IT))) return;
    this.nothing++;
    const key = `${act.act} ${name}`;
    if (!this.empty.has(key) || this.notes.length < 60) this.notes.push(`${this.t.toFixed(1)} s ${key} at nothing (${worker.helps ? 'gloves' : 'owner'})`);
    this.empty.set(key, (this.empty.get(key) ?? 0) + 1);
  }

  // Does a hand, or what it holds, go through the top of the bench?
  wood() {
    const { crew } = this.bench, inside = (p, low) => Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.5 && low < TOP - 0.008 && low > TOP - 0.4;
    for (const w of crew?.workers ?? []) for (const lane of w.lanes) {
      const what = lane.pair.hands.filter((h) => h.on && h.mesh.visible && inside(h.p, h.p.z)).map((h) => `hand ${h.side}`), { part } = lane;
      if (part?.size && inside(part.p, part.p.z - part.halfHigh())) what.push(part.item ?? part.object?.name ?? 'part');
      if (!what.length) continue;
      this.sunk += EVERY;
      const which = `${what[0]} ${w.helps ? 'gloves' : 'owner'} ${w.queue[0]?.kind}`, at = (this.deeps ??= new Map()).get(which) ?? { s: 0, from: this.t };
      at.s += EVERY; at.to = this.t; this.deeps.set(which, at);
      if (this.notes.length < 40) this.notes.push(`${this.t.toFixed(1)} s ${what.join(', ')} of ${w.helps ? 'the gloves' : 'its owner'} in the wood, ${w.queue[0]?.kind}`);
    }
  }

  // the same thing again?
  begins(job) {
    if (job.do !== 'idle' || job.acts[0]?.act === 'tidy') return;          // an empty tray is put away as often as there is one
    const what = job.kind ?? job.reason, before = this.last.get(what);
    if (before !== undefined && this.t - before < TWICE) this.again.push(`${what} after ${Math.round(this.t - before)} s at ${Math.round(this.t)}`);
    this.last.set(what, this.t);
    this.kinds.set(what, (this.kinds.get(what) ?? 0) + 1);
  }

  hands() {
    const { bench } = this, { owner } = bench;
    if (!owner) return;
    this.pairs = Math.max(this.pairs, bench.crew.workers.filter((w) => w.lanes.some((l) => l.pair.shown && l.pair.hands.some((h) => h.on))).length);
    let robot = false, some = false;
    for (const hand of owner.lanes[0].pair.hands) {
      if (!hand.on) continue;
      const near = FINGERS.some((i) => this.nearRobot(joint(hand, i, a)));
      robot ||= near;
      some ||= near || FINGERS.some((i) => this.nearPart(joint(hand, i, a)));
    }
    const holds = ['R', 'L'].some((s) => owner.lanes[0].grasp[s]);
    if (robot) this.onRobot++;
    if (robot || some) this.onPart++;
    const kind = this.bench.stage.pace.you.job?.kind ?? `${this.bench.stage.pace.you.job?.do}/${owner.queue[0]?.kind ?? '-'}`, by = this.by.get(kind) ?? [0, 0];
    this.by.set(kind, [by[0] + 1, by[1] + (robot || some ? 1 : 0)]);
    if (robot || some || holds) this.touching++;
    this.face(owner);
  }

  nearRobot(p) { return this.bench.space.onRobot(p, NEAR) > 0; }
  nearPart(p, near = NEAR) {
    return [...this.bench.seen.recs.values()].some((rec) => {
      if (!rec.piece || !rec.node?.parent || rec.thing?.at === 'robot') return false;
      const { size } = rec.piece;
      rec.node.updateWorldMatrix(true, false);
      rec.node.worldToLocal(b.copy(p));
      return Math.abs(b.x) < size.x / 2 + near && Math.abs(b.y) < size.y / 2 + near && Math.abs(b.z) < size.z / 2 + near;
    });
  }

  // Is something in the head, or in front of the eyes?
  face(owner) {
    const f = owner.figure, eye = this.bench.crew.eye, act = owner.queue[0]?.kind ?? 'nothing', what = [];
    const eyes = [-1, 1].map((s) => f.pos.clone().addScaledVector(f.forward, 0.12).addScaledVector(f.up, 0.045).addScaledVector(f.right, s * 0.055));
    const covers = (p, r) => eyes.some((e) => {
      const way = c.copy(eye).sub(e), k = a.copy(p).sub(e).dot(way) / way.lengthSq();
      return k > 0.005 && k < 1 && a.copy(e).addScaledVector(way, k).distanceTo(p) < r;
    });
    for (const w of this.bench.crew.workers) for (const lane of w.lanes) {
      for (const hand of lane.pair.hands) if (hand.on) {
        if (w === owner && JOINTS.some((i) => inHead(f, joint(hand, i, b)))) what.push(`hand in the head (${act})`);
        if (FINGERS.some((i) => covers(joint(hand, i, b).clone(), 0.028))) what.push(`hand before the eyes (${w === owner ? act : `gloves ${w.queue[0]?.kind}`})`);
      }
      const things = [lane.part, lane.grasp.R?.thing, lane.grasp.L?.thing].filter(Boolean);
      for (const t of new Set(things)) if (inHead(f, t.p) || covers(t.p, 0.03)) what.push(`${t.name} before the eyes (${w === owner ? act : `gloves ${w.queue[0]?.kind}`})`);
    }
    if (what.length) this.inFace++;
    for (const x of new Set(what)) this.faces.set(x, (this.faces.get(x) ?? 0) + EVERY);
  }

  // Trays and parts: how many, and is there a hand under everything that is in the air?
  things() {
    const { lying, seen, crew } = this.bench, held = this.bench.inHands(), shown = (c) => c.holder.parent && c.holder.visible;
    const trays = lying.carriers.filter((c) => c.kind !== 'jig' && !c.lone && shown(c) && !c.spot?.low && !c.waiting && onBench(c.holder));
    this.trays = Math.max(this.trays, trays.length);
    if (trays.length > 2) this.third += EVERY;
    if (!crew) return;
    for (const c of lying.carriers) if (shown(c) && c.where === 'hands' && !held.has(c.holder)) this.drifts(`a ${c.kind}`);
    for (const rec of seen.recs.values()) if (rec.piece && rec.thing?.at === 'hands' && rec.node?.parent && rec.node.visible && !carried(rec.node, held) && !lying.holding(rec)) this.drifts(rec.thing.key);
  }
  drifts(what) { this.adrift += EVERY; this.airs.set(what, (this.airs.get(what) ?? 0) + EVERY); if (this.notes.length < 40) this.notes.push(`${this.t.toFixed(1)} s ${what} in the air, ${this.bench.stage.pace.workers.map((w) => `${w.job?.do}/${w.act?.act} ${this.bench.worker(w.who)?.queue[0]?.kind}`).join(', ')}`); }

  // Every group of parts on the robot: what carries it?
  stands() {
    const { standing, stage: { shown } } = this.bench;
    if (standing.over || standing.busy) return;
    const groups = shown.stands(true, Boolean(shown.lid));                        // with the lid off nothing stays behind that hung on it
    if (!groups.length) return;
    this.stood++;
    if (groups.some((g) => !this.carried(g.items))) { this.hanging++; if (this.notes.length < 40 && !this.hung) this.notes.push(`${this.t.toFixed(1)} s hanging: ${groups.filter((g) => !this.carried(g.items)).map((g) => g.items.slice(0, 2)).join('; ')}`); this.hung = true; } else this.hung = false;
  }

  carried(items) {
    const { standing, stage: { shown } } = this.bench, lists = items.map((id) => cornersOf(shown.item(id).of.mesh));
    let low = Infinity;
    for (const v of lists) for (let k = 2; k < v.length; k += 3) low = Math.min(low, v[k]);
    if (standing.toRoom([0, 0, low]).z - MAT < 0.005) return true;
    const props = [...standing.posts?.values() ?? []].filter((p) => p.parent).map((p) => ({ x: p.position.x, y: p.position.y, top: p.position.z * 2 - MAT, r: 0.017 }));
    for (const v of lists) for (let k = 0; k < v.length; k += 3) {
      const p = standing.toRoom([v[k], v[k + 1], v[k + 2]]);
      if (props.some((q) => Math.abs(q.top - p.z) < 0.006 && Math.hypot(q.x - p.x, q.y - p.y) < q.r)) return true;
    }
    const over = (box, x, y) => box.min[0] < x[1] && box.max[0] > x[0] && box.min[1] < y[1] && box.max[1] > y[0];
    return standing.blocks.some((q) => q.there > 0.9 && items.some((id) => {
      const box = shown.item(id).of.mesh && boxFrom(cornersOf(shown.item(id).of.mesh)), x = q.at.x * 1000, y = q.at.y * 1000;
      return over(box, [x - 17, x + 17], [y - 65, y + 65]) && Math.abs(standing.toRoom([0, 0, box.min[2]]).z - MAT - q.now) < 0.006;
    }));
  }

  share(x) { return this.n ? `${Math.round((100 * x) / this.n)} %` : '-'; }
  get told() {
    return {
      behind: +this.behind.toFixed(1), idle: `${Math.round((100 * this.idle) / this.t)} %`, lazy: `${this.lazy.toFixed(1)} s, ${this.lazyMost.toFixed(1)} s at a time`, hanging: `${(this.hanging * EVERY).toFixed(1)} s of ${(this.stood * EVERY).toFixed(0)}`, adrift: `${this.adrift.toFixed(1)} s ${[...this.airs].map(([k, s]) => `${k} ${s.toFixed(1)}`).join(', ')}`,
      alone: `${this.alone.toFixed(1)} s ${[...this.tools].sort((p, q) => q[1] - p[1]).slice(0, 14).map(([k, x]) => `${k} ${x.toFixed(1)}`).join(', ')}`, nothing: `${this.nothing} times ${[...this.empty].map(([k, x]) => `${k} ${x}`).join(', ')}`,
      pairs: this.pairs, trays: `${this.trays}, three or more ${this.third.toFixed(0)} s`, handOnRobot: this.share(this.onRobot), orOnAPart: this.share(this.onPart), handOnSomething: this.share(this.touching), inFace: this.share(this.inFace),
      byKind: [...this.by].sort((p, q) => q[1][0] - p[1][0]).slice(0, 26).map(([k, [n, on]]) => `${k} ${Math.round(n * EVERY)}s ${Math.round((100 * on) / n)}%`).join(', '),
      again: this.again.length, faces: [...this.faces].sort((p, q) => q[1] - p[1]).slice(0, 14).map(([k, v]) => `${k} ${v.toFixed(0)}`), kinds: [...this.kinds].sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${v}`).join(', '),
    };
  }
}

const boxes = new WeakMap();
function boxFrom(v) {
  if (boxes.has(v)) return boxes.get(v);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) { min[i % 3] = Math.min(min[i % 3], v[i]); max[i % 3] = Math.max(max[i % 3], v[i]); }
  boxes.set(v, { min, max });
  return boxes.get(v);
}
const joint = (hand, i, out) => out.fromArray(hand.nodes, i * 4).multiplyScalar(hand.u.uS.value).applyQuaternion(hand.q).add(hand.p);
const onBench = (node) => Math.abs(node.getWorldPosition(c).x) < 0.95 && Math.abs(c.y) < 0.5;
// the head and the body, as a round thing a little smaller than it is
const inHead = (f, p) => a.copy(p).sub(f.pos).length() < 0.115;
