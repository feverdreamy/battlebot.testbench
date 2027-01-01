// Everything one sees and feels of a big machine, for the arena. A machine without cells has none of it and costs nothing.
//
//   big = new Big(arena, { size, sun, light, shade })   sun: shadow of the strongest lamp for each metre of height (x, y); light, shade: what white dust sends back
//                                            arena: { scene, renderer, tape, fighters: [{ built, model? }] }, or { …, head: { robots } }
//   big.event(e, quiet)                      every event, after the arena has done its own part (a new solid has to be there already)
//   big.frame(t, camera)                     every picture, after the machines have been put in their places
//   big.bodyAt(side, t, pose) → true         while metal is soft: a better place for the body than the tape has between two of its frames. Before the wheels are turned: it puts bent hubs and wires where they are now
//   big.warm()                               before the one picture that is drawn out of sight: everything of ours is in it, so nothing stutters in the first crash
//   big.look(camera, t, rate)                last of all: the ground moves under the camera. rate: how fast the tape runs in this picture; slowed down nothing shakes
//                                            what all of it sounds like, the desk knows by itself (client/sound/events.js)
//   big.pace(t) → 1 … 1/8                    how fast the tape should run. Slow only while metal folds
//   big.eye                                  where to stand in the yard: big.eye.place(camera, t, where)
//   big.clear()                              after a jump in time (nothing depends on it, it only lets go of what was ready)
//   Big.wanted(head)                         is there a big machine on this tape
import { Group } from 'three';
import { Clouds } from './clouds.js';
import { Dust } from './dust.js';
import { Eye, Pace } from './eye.js';
import { Floor } from './floor.js';
import { AHEAD, Formed } from './formed.js';
import { bandsOf } from './bands.js';
import { Cables } from './cables.js';
import { Leaks, follow, soften } from './leaks.js';
import { Shake } from './shake.js';

const OURS = new Set(['form', 'soft', 'burst', 'tyre', 'track', 'crack', 'crater', 'wet', 'spray', 'steam', 'hit', 'stall', 'start']);

export class Big {
  static wanted(head) { return !!head?.robots?.some((m) => m.items.some((i) => i.cells)); }

  constructor(arena, { size = arena.head?.arena?.box ?? 24, ground = true, sun, light, shade } = {}) {
    this.arena = arena; this.models = arena.head?.robots ?? arena.fighters.map((f) => f.model); this.told = { frame: 0 };
    this.on = Big.wanted({ robots: this.models }); this.group = new Group(); this.group.name = 'big'; this.learnt = 0;
    this.shake = new Shake(this.models.map((m) => m.mass)); this.pacing = new Pace(); this.eye = new Eye({ size }); this.turn = { x: 0, y: 0, z: 0 };
    if (!this.on) { this.formed = []; return; }
    this.formed = arena.fighters.map((f, k) => new Formed(f.built, this.models[k]));
    const has = { pose: (side, t) => this.pose(side, t), formed: this.formed, models: this.models };
    this.dust = new Dust(has); this.leaks = new Leaks(has); this.floor = ground ? new Floor({ sun }) : null; this.clouds = new Clouds({ light, shade });
    this.group.add(this.dust.group, this.leaks.mesh, this.clouds.mesh); if (this.floor) this.group.add(this.floor.mesh); arena.scene.add(this.group);
    this.stood = arena.fighters.map((f) => f.built); this.tyres = arena.fighters.map((f, k) => soften(f.built, this.models[k])); this.bands = arena.fighters.map((f, k) => bandsOf(f.built, this.models[k])); this.thrown = new Map(); this.cables = arena.fighters.map((f, k) => new Cables(f.built, this.models[k]));
    this.learn();
  }

  // The tape is known some seconds before it is shown: whatever comes is made ready in between
  learn() {
    const all = this.arena.tape?.events ?? []; if (all.length === this.learnt) return; this.learnt = all.length;
    const news = all.filter((e) => OURS.has(e.e)); this.shake.learn(news); this.pacing.learn(news); if (!this.on) return;
    this.formed.forEach((f, side) => f.learn(all.filter((e) => e.side === side && (e.e === 'split' || OURS.has(e.e)))));
    for (const e of news) if (e.e === 'track' && e.off && !this.thrown.has(`${e.side}:${e.item}`)) this.thrown.set(`${e.side}:${e.item}`, e.t); this.dust.learn(news); this.leaks.learn(news); this.floor?.learn(news);
  }

  bodyAt(side, t, out) {
    const f = this.formed[side]; if (!f) return false; this.learn(); this.cables[side].lay(f.wiresAt(t));      // now, because the machine moves its wires before frame() is called
    const { tape } = this.arena; return f.bodyAt(t, out, (at, o) => tape.pose(`${side}:frame`, at, o), tape.head?.fps ?? 60);
  }

  pose(side, t) {
    const { tape } = this.arena, name = `${side}:frame`, a = _a, b = _b, first = tape.pose(name, t, a) ? name : `${side}:${this.models[side].links[0].id}`;
    if (!tape.pose(first, t, a)) return null; tape.pose(first, Math.max(0, t - 1 / 60), b);
    const v = t > 1 / 60 ? [0, 1, 2].map((c) => (a[c] - b[c]) * 60) : [0, 0, 0];
    return { p: [a[0], a[1], a[2]], q: [a[3], a[4], a[5], a[6]], v };
  }

  event(e) { if (!this.on || (e.e !== 'cut' && e.e !== 'split')) return; this.same(); this.formed[e.side]?.changed(e.item); }
  same() { this.arena.fighters.forEach((f, k) => { if (this.formed[k] && this.formed[k].built !== f.built) { this.formed[k].rewire(f.built); this.tyres[k] = soften(f.built, this.models[k]); if (f.aside?.built !== this.stood[k]) for (const b of this.bands[k]) b.dispose(); this.stood[k] = f.built; this.bands[k] = bandsOf(f.built, this.models[k]); this.cables[k] = new Cables(f.built, this.models[k]); } }); }

  // How far a band has run is how far its sprocket has turned, up to the moment it came off
  run(t) { const { tape } = this.arena; this.bands.forEach((all, side) => { for (const b of all) { const now = tape.turn(`${side}:${b.link}`, Math.min(t, this.thrown.get(`${side}:${b.item}`) ?? Infinity)); if (now) b.time(now[0] + (this.arena.fighters[side]?.rolls?.(this.arena.fighters[side].turns(`${side}:${b.link}`)) ?? 0)); this.formed[side].cellNow(b.item, b.own.uBandQ.value, b.own.uBandP.value); } }); }

  frame(t, camera = this.arena.camera) {
    this.learn(); if (!this.on) return; const start = performance.now(); this.same();
    // first what is coming: it may bring finer triangles for a part that is bent already, and those have to be laid out before they are drawn
    const until = start + this.budget(t); for (const f of this.formed) if (performance.now() < until) f.work(until - performance.now(), t); if (performance.now() < until) this.dust.work(t, until);
    const ready = performance.now(); this.told.work = ready - start;
    this.formed.forEach((f, k) => {
      f.blurred(false); f.show(t); f.settle(this.arena.renderer);
      const cables = this.cables[k]; cables.lay(f.wiresAt(t));
      cables.ahead(f.forms.find((x) => x.t > t && x.t < t + AHEAD)?.state?.wires);
    }); this.tyres.forEach(follow); this.run(t);
    this.dust.time(t); this.leaks.time(t, camera);
    this.clouds.begin(); this.dust.into(this.clouds, t); this.leaks.into(this.clouds, t); this.clouds.end(camera);
    if (this.floor) { const w = this.floor.water(t); this.floor.time(t, w ? this.shake.speed(t, w[0], w[1]) : 0); }
    this.told.frame = performance.now() - ready;
  }

  /** ms of a picture that go into getting ready: 2 when nothing is near, up to 6 in the last two seconds before metal folds. A wreck of 46 parts takes about 0.8 s. */
  budget(t) { let near = Infinity; for (const f of this.formed) for (const x of f.forms) if (x.t > t) near = Math.min(near, x.t - t); return near > AHEAD ? 2 : near > 2 ? 3 : 6; }

  /** The program that works out bent corners, made beside the picture */
  ready() { return Promise.all(this.formed.map((f) => f.program(this.arena.renderer, this.arena.lens.scene))); }

  // Also what the first seconds bring is prepared here, while nobody waits for a picture: a crash right after the start finds its triangles ready
  warm() {
    if (!this.on) return; this.learn(); const until = performance.now() + 1500; for (const f of this.formed) while (performance.now() < until && f.work(50, 0)); for (const m of [this.dust.flakes.mesh, this.dust.crumbs.mesh, this.leaks.mesh, this.clouds.mesh, this.floor?.mesh]) if (m) { m.visible = true; const g = m.geometry; if (g.instanceCount !== undefined && !g.instanceCount) g.instanceCount = 1; }
    for (const f of this.formed) { f.warm(); f.settle(this.arena.renderer); } this.dust.upto = -2; if (this.floor) this.floor.shown = -1;
  }

  // Only for a fight of big machines: a small one keeps its own camera and its own time
  look(camera, t, rate = 1) {
    if (!this.on) return false;
    const o = this.shake.at(t, camera.position, this.turn, Math.min(1, Math.max(0, (1 - rate) * 4))); if (!o.x && !o.y && !o.z) return false;
    camera.rotateX(o.x); camera.rotateY(o.y); camera.rotateZ(o.z); return true;
  }

  pace(t) { return this.on ? this.pacing.at(t) : null; }
  clear() { this.learnt = -1; this.learn(); }
  dispose() { this.group.removeFromParent(); for (const all of this.bands ?? []) for (const b of all) b.dispose(); for (const f of this.formed) f.dispose(); this.dust?.dispose(); this.leaks?.dispose(); this.floor?.dispose(); this.clouds?.dispose(); }
}
const _a = new Float64Array(7), _b = new Float64Array(7);
