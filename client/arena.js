// A fight on the screen. Reads the tape, builds both machines, and lets things happen when the tape says so.
//
//   const arena = new Arena(host, { hud, match, round, free, evening, loop, quality, onEnd(result), onSkip(result), onLeave(), back })
//       hud        whoever writes words over the picture (the page). Without it the arena has its own, hud.js
//       match      { kind, size, bestOf, wins, sides } of show/night.js. With it there is an evening: how they come in, what they say, lamps, bell, count, the end.
//                  evening: more for it, { said, resume, void, crew }. Without a match: the short introduction, as in the labs
//       free       px { left, top, right, bottom } that the page has covered. May be changed at any time: arena.free = …
//       loop       false: nobody but you calls arena.tick(now)
//       back       what the button says that leads out of the box
//   arena.play(address, { live, sides, from, evening })      live: the fight may still be being worked out. sides: [{ robot, by, colour }], if they are known.
//                  from: begin at this second. evening: true from the dark box, false at the bell. Without it: the evening when it is live or new, the bell for an old one
//   arena.film(address, { live, scene })      a test instead of a fight, in the same box: one machine, no introduction, no bell, nobody who counts
//   arena.now() → { t, phase, sides: [{ name, colour, lost, count }], ahead }    arena.lost() → { [robot]: [ids of parts that are off] }
//   arena.on('count' | 'bell' | 'end' | 'hit' | 'dry' | 'wet', fn)      as they are seen, not as they are worked out
//   arena.night                       the evening (show/night.js), or null
//   arena.reached      the second of the fight that has been seen; its whole length once the end has been seen
//   arena.go() ends the introduction · arena.stop() · arena.dispose()
//   arena.seek(t) · arena.pause(on) · arena.speed = 0.5 | 1 | 2 · arena.setQuality('high' | 'low' | 'auto')
//
// In every picture: the evening (night.step) says how fast the tape runs and what is to be seen; machines, what flies, traces; the camera (director.update);
// the picture. When a tape that is still being worked out has run dry, nothing stands still: the hardest blow that has not been repeated yet is shown again
// slowly, and the fight goes on as soon as there is enough of it.
//
// The rest of the work is done by: look.js (machines), box/room.js (the box), box/rig.js (its light), effects.js, director.js (camera and slow motion), hud.js,
// sound.js, box/post.js (the lens), show/* (the evening).
import { Color, Group, Matrix4, Mesh, NoToneMapping, PCFShadowMap, PerspectiveCamera, Quaternion, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { CLASSES, DEFAULT_CLASS } from '../core/rules.js';
import { Big } from './big/index.js';
import { buildModel, buildSlowly, buildSteps, studioLight } from './look.js';
import { Lens } from './box/post.js';
import { Rig } from './box/rig.js';
import { HIDDEN, Room } from './box/room.js';
import { Yard } from './box/yard.js';
import { Tape } from './box/tape.js';
import { readyRound, RESERVE } from './box/buffer.js';
import { Opening } from './box/opening.js';
import { lettering } from './box/type.js';
import { Director } from './director.js';
import { Effects } from './effects.js';
import { Dressing } from './fun/box.js';
import { cutAhead } from './fun/index.js';
import { Burning } from './fight/burn.js';
import { Grinder } from './fight/grind.js';
import { Shapes } from './fight/shapes.js';
import { dressTyres, Stance } from './fight/stance.js';
import { Traces } from './fight/traces.js';
import { Tremor } from './fight/tremor.js';
import { blowOf } from '../sim/scale.js';
import { Hud } from './hud.js';
import { EyeViews } from './box/eye.js';
import { showInk } from './parts/stuff.js';
import { forWarmUp } from './parts/worn.js';
import { rests } from './house/bench/rests.js';
import { Bundle } from './look/bundle.js';
import { Pool } from './look/pool.js';
import { solidMaterial } from './look/surface.js';
import { Cab } from './show/cab.js';
import { Night } from './show/night.js';
import { Replay } from './show/replay.js';
import { stageOf } from './show/stage.js';
import { Sound } from './sound.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), wait = (ms) => new Promise((r) => setTimeout(r, ms)), shown = () => Promise.race([new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))), wait(120)]);       // until the page has been drawn once more
const STATE = new Set(['cut', 'off', 'split', 'gone', 'wire', 'drive', 'dead', 'fire', 'smoke', 'hit', 'look', 'show']);    // events that change how a machine looks from then on

const PHASE = { load: 'intro', entrance: 'intro', faceoff: 'intro', dark: 'intro', lamps: 'intro', fight: 'fight', corner: 'corner', over: 'over', replay: 'replay', words: 'over', wreck: 'over', void: 'over', done: 'end' };      // what the evening calls it, and what everybody else does
const LANDED = 0.75;                                         // J for each kg of the lighter one: a blow that counts for the referee (sim/judge.js)
const mixed = (a, b, k) => a + (b - a) * k;
const MADE = ['built', 'cab', 'group', 'pieces', 'gone', 'burning', 'live', 'leaks', 'fresh', 'loose', 'spins', 'bodies', 'hulls'];       // what make() makes

// Is the tape about what the box was made for? Its first line has both machines as they are drawn
const same = (a, b, keys) => keys.every((k) => JSON.stringify(a?.[k]) === JSON.stringify(b?.[k]));
const alike = (a, b) => same(a, b, ['kind', 'arena']) && a.robots.length === b.robots.length && a.robots.every((m, k) => { const n = b.robots[k]; return same(m, n, ['name', 'mass', 'price', 'min', 'max', 'com', 'paint', 'links', 'drives', 'looks']) && m.items.length === n.items.length && m.items.every((i, j) => i.id === n.items[j].id && i.mass === n.items[j].mass); });

// One machine in the box.
const isLarge = (model) => !!model.items?.some((i) => i.cells);

export class Fighter {
  constructor(arena, side, model, about) {
    Object.assign(this, { arena, side, model, about });
    this.name = model.name ?? `Robot ${side + 1}`; this.colour = about?.colour ?? model.paint?.base ?? (side ? '#3b7dd8' : '#d8483b'); this.mark = this.colour;
    this.size = Math.max(0.12, Math.hypot(...[0, 1].map((k) => ((model.max?.[k] ?? 150) - (model.min?.[k] ?? -150)) / 1000)) / 2);
    this.tall = Math.max(0.05, ((model.max?.[2] ?? 100) - (model.min?.[2] ?? 0)) / 1000);
    this.com = new Vector3().fromArray(model.com ?? [0, 0, 40]).multiplyScalar(0.001);
    this.large = isLarge(model); this.links = model.links ?? []; this.first = `${side}:${this.links[0]?.id ?? 'frame'}`;
    this.at = new Vector3(); this.was = new Vector3(); this.speed = 0; this.quat = new Quaternion(); this.out = new Float64Array(7); Object.assign(this, arena.copies?.[side]);        // { pool, spare, next }: made before, see copiesOf()
    this.units = this.unitsOf(model); if (this.units.length > 1) { this.size = this.units[0].size; this.com.copy(this.units[0].com); }
    this.make();
  }

  make() {
    this.built = this.taken(); this.built.fine.join();
    this.group = this.built.group; this.arena.scene.add(this.group);
    this.cab = this.model.cab?.levers ? new Cab(this.model.cab, { built: this.built, colour: this.mark }) : null;      // levers, gauges, the pane and the exhaust of who sits in it (show/cab.js)
    if (this.built.worn) this.built.worn.hide(false); else this.arena.dressing?.wear(this.built, this.model, this.dress());
    this.pieces = new Map(); this.gone = new Set(); this.burning = []; this.live = []; this.leaks = []; this.fresh = true; this.loose = new Set();
    this.pinned = this.pinnedLinks();
    // what runs in a track carries the machine as a wheel does: its sprocket and its idler lie on the circles of the band
    const runs = (this.model.drives ?? []).flatMap((d) => (d.type === 'track' && d.band?.circles) || []), inTrack = (l) => runs.some((c) => Math.hypot(c[0] - l.at[0], c[1] - l.at[1], c[2] - l.at[2]) < 2);
    this.spins = this.links.map((l, k) => ({ link: l, k, name: `${this.side}:${l.id}`, wheel: !!l.wheel, track: l.type === 'spin' && !l.wheel && inTrack(l), angle: 0, speed: 0, peak: 0, walks: this.pinned.has(k), rides: this.pinned.has(k) && this.links[l.parent]?.type === 'spin', radius: 0, mark: 0 })).filter((s) => s.link.type === 'spin');
    for (const s of this.spins) s.radius = this.radiusOf(s.link); this.arena.traces?.dress(this);
    this.bodies = this.links.map((l, k) => ({ k, link: l, name: `${this.side}:${l.id}`, parent: l.type !== 'free' && l.parent >= 0 && l.parent !== k ? `${this.side}:${this.links[l.parent].id}` : null, spin: this.spins.find((s) => s.k === k) ?? null }));
    this.shape(); this.stance = new Stance(this); dressTyres(this.built, this.stance); unmirrored(this, 0.02 * Math.max(1, (this.arena.room?.size ?? 7) / 7));
    if (this.large) this.built.fine.gather(this.built.linkNodes); this.bundle?.wear(this.built);
  }

  // Every copy of it has the same surfaces (look/pool.js), and what is stiff and whole on it is drawn at one go (look/bundle.js), whichever copy it is
  like() { return { quality: this.bundle?.quality ?? this.arena.quality, pool: (this.pool ??= new Pool()) }; }
  dress() { return { quality: this.arena.quality, onSound: (s) => this.arena.sound.toot?.(s) }; }
  copy() { return buildModel(this.model, this.like()); }

  // Before a replay both machines are put away and whole ones stand there. Making one takes a second for a large one, more than half of it what it wears, so two
  // are always ready, dressed: made anew after each use, a few ms in a picture. A slow computer keeps one, and needs it most: there it takes three seconds. Whoever comes before one is ready has the rest of it made at once
  taken() {
    const { spare, work } = this; if (spare || !work) { this.spare = this.next ?? null; this.next = null; return spare ?? this.copy(); }
    this.work = null; for (;;) { const { value, done } = work.next(); if (done) return value; }
  }
  *copying(built) {
    let whole = false; try {
      if (!built) for (const b of buildSteps(this.model, this.like())) { built = b; yield; }
      if (!built.worn && this.arena.dressing) yield* this.arena.dressing.steps(built, this.model, { ...this.dress(), hidden: true }); whole = true; return built;
    } finally { if (!whole) built?.dispose(); }
  }
  async more() {
    const { arena } = this, on = () => arena.night && arena.fighters?.includes(this), bare = (b) => b && !b.worn && this.model.looks?.length; if (this.busy || !on()) return; this.busy = true;
    while (on()) {
      const plenty = arena.quality !== 'low';
      if (!this.work) { const k = ['spare', 'next'].find((n) => bare(this[n])); if (k) { const b = this[k]; this[k] = null; this.work = this.copying(b); } else if (!this.spare || (plenty && !this.next)) this.work = this.copying(); else break; }
      await shown(); const { work } = this; if (!work || !on()) continue; const until = performance.now() + (arena.phase === 'fight' ? 3 : 8); let s; do s = work.next(); while (!s.done && performance.now() < until);
      if (s.done && this.work === work) { this.work = null; this[this.spare ? 'next' : 'spare'] = s.value; }
    }
    this.busy = false;
  }
  async pack() {
    const { arena, side } = this, bundle = this.bundle = new Bundle(arena.renderer, { bends: () => { const f = arena.big?.formed[side]; return f?.built === this.built ? f.slots() : null; } });
    await bundle.fill(this.built);
    // A single print can take longer than the budget of more(). Dress the replay copy
    // while the card links its programs, before the first blows if there is time.
    if (this.spare) this.more();
  }

  // The new one is there before the old one goes: a program of the graphics card that nobody uses is thrown away, and making it again takes seconds
  remake() { const old = this.built; this.make(); this.bundle?.forget(old); old.dispose(); this.more(); }

  turns(name) { return this.spins.find((s) => s.name === name); }                   // every time it is made again it has new ones

  // Before the replay the machine is put away as it is, and afterwards it stands there again at once
  putAside() { this.aside = Object.fromEntries(MADE.map((k) => [k, this[k]])); this.group.visible = false; this.built.worn?.hide(); this.make(); this.more(); }
  takeBack() { const { aside, built } = this; if (!aside) return; Object.assign(this, aside, { aside: null }); this.group.visible = true; this.built.worn?.hide(false); this.bundle?.wear(this.built); this.bundle?.forget(built); built.dispose(); }
  forget() { if (this.aside) this.bundle?.forget(this.aside.built); this.aside?.built.dispose(); this.aside = null; }

  // Links that pins tie together (cranks and legs), and whatever carries them: they go round without being a weapon
  pinnedLinks() {
    const set = new Set(); for (const p of this.model.pins ?? []) if (p.type !== 'rope') for (let k of [p.a, p.b]) for (let n = 0; n < 9 && k > 0; n++) { set.add(k); k = this.links[k]?.parent ?? 0; }
    return set;
  }

  // An entry can be several machines that drive about by themselves. Each has its own middle and size, the main one first.
  unitsOf(model) {
    const { links } = this, found = new Map();
    for (const item of model.items ?? []) {
      const plan = item.plan, k = this.rootOf(item.link ?? 0); if (!plan?.length) continue; let u = found.get(k); if (!u) found.set(k, u = { link: k, items: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }); u.items++;
      for (const [x, y] of plan) { u.x0 = Math.min(u.x0, x); u.x1 = Math.max(u.x1, x); u.y0 = Math.min(u.y0, y); u.y1 = Math.max(u.y1, y); }
    }
    const list = [...found.values()].filter((u) => u.link === 0 || u.items > 4).sort((a, b) => a.link - b.link).map((u) => ({ name: `${this.side}:${links[u.link]?.id ?? 'frame'}`, link: u.link, com: new Vector3((u.x0 + u.x1) / 2000, (u.y0 + u.y1) / 2000, this.com.z), size: Math.max(0.1, Math.hypot(u.x1 - u.x0, u.y1 - u.y0) / 2000), at: new Vector3() }));
    return list.length > 1 ? list : [{ name: this.first, link: 0, com: this.com, size: this.size, at: new Vector3() }];
  }

  rootOf(k) { const { links } = this; while (links[k] && links[k].type !== 'free' && links[k].parent >= 0) k = links[k].parent; return k; }
  unitOf(item) { const k = this.rootOf(this.built.byId.get(item)?.spec.link ?? 0); return Math.max(0, this.units.findIndex((u) => u.link === k)); }

  radiusOf(link) {
    const axis = new Vector3().fromArray(link.axis ?? [0, 1, 0]).normalize(), at = new Vector3().fromArray(link.at ?? [0, 0, 0]), d = new Vector3(); let r = 0;
    for (const s of this.built.states) { if (this.links[s.spec.link] !== link) continue; const v = s.raw.v; for (let k = 0; k < v.length; k += 3) { d.set(v[k], v[k + 1], v[k + 2]).sub(at); d.addScaledVector(axis, -d.dot(axis)); r = Math.max(r, d.lengthSq()); } }
    return Math.sqrt(r) / 1000;
  }

  // The outline the camera works with: eight corners for every body, in the robot's frame at rest. What spins is as wide as its circle.
  shape() {
    const boxes = new Map();
    const boxOf = (k) => { let b = boxes.get(k); if (!b) boxes.set(k, (b = { k, unit: this.rootOf(k), lo: new Vector3(9, 9, 9), hi: new Vector3(-9, -9, -9) })); return b; };
    for (const s of this.built.states) {
      if (s.gone || s.spec.sticker) continue; let k = s.spec.link ?? 0; _p.copy(s.frame.min).multiplyScalar(0.001); _v.copy(s.frame.max).multiplyScalar(0.001);
      for (let n = k; n > 0; n = this.links[n]?.parent ?? 0) {
        const l = this.links[n]; if (l?.type !== 'spin' || this.pinned.has(n)) continue;
        k = Math.max(0, l.parent); const axis = _w.fromArray(l.axis ?? [0, 1, 0]), at = l.at.map((x) => x / 1000), mid = _p.clone().add(_v).multiplyScalar(0.5), half = _v.clone().sub(_p).multiplyScalar(0.5), off = mid.clone().sub(_u.fromArray(at)), r = Math.hypot(...['x', 'y', 'z'].map((c) => (Math.abs(axis[c]) > 0.7 ? 0 : Math.abs(off[c]) + half[c] * 0.8)));
        for (const [c, i] of [['x', 0], ['y', 1], ['z', 2]]) if (Math.abs(axis[c]) <= 0.7) { _p[c] = at[i] - r; _v[c] = at[i] + r; }
      }
      const b = boxOf(k); b.lo.min(_p); b.hi.max(_v);
    }
    this.hulls = [...boxes.values()].map(({ k, unit, lo, hi }) => ({ k, unit, name: `${this.side}:${this.links[k]?.id ?? 'frame'}`, corners: Array.from({ length: 8 }, (_, n) => new Vector3(n & 1 ? hi.x : lo.x, n & 2 ? hi.y : lo.y, n & 4 ? hi.z : lo.z)) }));
  }

  // Adds the corners as they stand at time t (world) to `out`. The vectors are lent for this picture only.
  outline(tape, t, out, which = 0) {
    const o = this.out, unit = (this.units[which] ?? this.units[0]).link; if (this.walk) { tape = this.walk.tape; t = this.walk.t; }
    for (const h of this.hulls) {
      if (this.loose.has(h.k) || h.unit !== unit) continue;
      if (tape.pose(h.name, t, o)) { _p.set(o[0], o[1], o[2]); _q.set(o[3], o[4], o[5], o[6]); } else if (!tape.chunks.length) { this.square(_p, _q); } else continue;
      for (const c of h.corners) out.push(lent[nextLent++ % lent.length].copy(c).applyQuaternion(_q).add(_p));
    }
    return out;
  }

  // Where it is put before the fight, for as long as the tape has no pictures yet: opposite each other, wheels on the floor
  square(p, q) { const { head, room } = this.arena, n = head?.robots.length ?? 2, x = n < 2 ? 0 : head?.kind === 'mech' ? (head.arena?.mass >= 100 ? 2.6 : 1.4) : 0.31 * room.half * 2; p.set(this.side ? x : -x, 0, -(this.model.min?.[2] ?? 0) / 1000); q.setFromAxisAngle(_u.set(0, 0, 1), this.side ? Math.PI : 0); return p; }

  // Everything where it is at time t. dt: how much tape has gone by since the last picture, open: how long the shutter is open (s of tape)
  pose(tape, t, dt, open) {
    const { built, out } = this; if (this.walk) { tape = this.walk.tape; t = this.walk.t; }
    this.was.copy(this.at);
    for (const b of this.bodies) this.poseBody(b, tape, t, open);
    if (dt > 0) this.speed = this.at.distanceTo(this.was) / dt;
    for (const u of this.units) if (tape.pose(u.name, t, out)) u.at.copy(u.com).applyQuaternion(_q.set(out[3], out[4], out[5], out[6])).add(_p.set(out[0], out[1], out[2])); else u.at.copy(this.at);
    for (const [name, node] of this.pieces) if (tape.pose(name, t, out)) { node.position.set(out[0], out[1], out[2]); node.quaternion.set(out[3], out[4], out[5], out[6]); node.visible = !this.gone.has(name); }
    this.shift(open); built.dirty = true;
    if (this.fresh) { built.calm(); this.fresh = false; }
    built.update(dt, { floor: 0.001, others: this.arena.fighters?.filter((f) => f !== this).map((f) => f.built) });
    this.strain();
  }

  // Before the bell and after the end a machine is not where the tape has it: on the lift, on the last half metre to its square, at the gate. See show/stage.js
  carry(where, walk = null) { this.carried = where; this.walk = where && walk ? { tape: walk, t: where.walk } : null; }

  // rad that a wheel or a sprocket is turned further than on the tape while the machine is rolled in. The band of a track asks for it too (client/big/bands.js)
  rolls(s) { const c = this.carried; return s && c?.rolled !== undefined && s.radius > 0 ? ((c.ahead ?? 0) / s.radius) * Math.sign(s.link.axis?.[1] || 1) : 0; }

  shift(open) {
    const { group, carried: c, built } = this; if (!c) { if (this.away) { this.away = false; group.position.set(0, 0, 0); group.quaternion.identity(); group.visible = true; } return; }
    const ahead = c.ahead ?? 0; this.away = true; group.visible = c.seen !== false; _u.set(1, 0, 0).applyQuaternion(this.quat).setZ(0).normalize();
    if (c.rolled !== undefined) for (const s of this.spins) if ((s.wheel || s.track) && s.radius > 0) built.setSpin(s.link.id, s.angle + this.rolls(s), 0, open);
    group.quaternion.setFromAxisAngle(UP, c.turn ?? 0); _v.copy(this.at).setZ(0);
    group.position.copy(_v).sub(_w.copy(_v).applyQuaternion(group.quaternion)).addScaledVector(_u, ahead); group.position.z += c.up ?? 0; this.at.applyQuaternion(group.quaternion).add(group.position); group.updateMatrixWorld(true);
  }

  // What hangs on another body is placed as that body carries it, so that an arm or a flail on a fast rotor stays on its joint between two pictures of the tape.
  poseBody(b, tape, t, open) {
    const { built, out } = this, { spin } = b;
    if (b.parent && !this.loose.has(b.k)) {
      if (spin) {
        // a leg goes round with its crank but does not turn: `rides`, no blur
        const now = tape.turn(b.name, t) ?? tape.turning(b.name, b.parent, b.link.axis ?? [0, 1, 0], t, spin.speed);
        if (now) { [spin.angle, spin.speed] = now; spin.peak = Math.max(spin.peak, Math.abs(spin.speed)); built.setSpin(b.link.id, spin.angle, spin.speed, spin.rides ? 0 : open); } else if (spin.speed) { spin.speed = 0; built.setSpin(b.link.id, 0, 0, open); }
        return;
      }
      if (tape.within(b.name, b.parent, t, _p, _q)) { built.setLocal(b.link.id, _p, _q); return; }
    }
    if (tape.pose(b.name, t, out)) { if (b.name === this.first) this.arena.big?.bodyAt(this.side, t, out); _p.set(out[0], out[1], out[2]); _q.set(out[3], out[4], out[5], out[6]); } else if (!b.parent && !tape.chunks.length) this.square(_p, _q); else return;
    if (b.name === this.first) this.stance.settle(tape, t, _p, _q);
    built.setPose(b.link.id, _p, _q); if (b.name === this.first) { this.at.copy(this.com).applyQuaternion(_q).add(_p); this.quat.copy(_q); }
  }

  strain() {                                                // a wire between two pieces that have parted cannot stay whole, whatever the tape forgot
    for (const w of this.built.wires.values()) {
      const p = w.pieces[0]; if (w.pieces.length !== 1 || p.loose || !w.anchors[0] || !w.anchors[1]) continue;
      const g = p.rope.goal, span = g[0].distanceTo(g[g.length - 1]); w.at ??= g[0].distanceTo(g[g.length - 1]);
      if (span > Math.max(w.length * 1.5, w.at * 1.3 + 0.06)) w.unplug(null, 1);
    }
  }

  // The place over `at` (world) where the body it belongs to ends, whichever way up the machine lies
  lid(at) {
    const h = this.hulls.find((x) => x.k === 0); if (!h || at.distanceTo(this.at) > this.size * 1.3) return at; let top = -9;
    for (const c of h.corners) top = Math.max(top, _p.copy(c).applyMatrix4(this.built.linkNodes[0].matrixWorld).z); return at.clone().setZ(Math.max(at.z, mixed(at.z, top, 0.8)));
  }

  piece(name) { if (!this.pieces.has(name)) { const node = new Group(); node.name = name; this.group.add(node); this.pieces.set(name, node); } return this.pieces.get(name); }

  // where an item is (world)
  itemAt(id, out = new Vector3()) { const s = this.built.byId.get(id); if (!s) return out.copy(this.at); s.node.updateWorldMatrix(true, false); return out.copy(s.centre).applyMatrix4(s.node.matrixWorld); }

  // A blow lands at `at` (world) at second t. Where that is on the item it hit, in the item's own frame: the note about it comes up a little later, and by then
  // the machine stands somewhere else. false when the tape has no picture of that second
  struckAt(id, at, tape, t, out = new Vector3()) {
    const node = this.built.byId.get(id)?.node, link = node ? this.built.linkNodes.indexOf(node.parent) : 0, stood = link < 0 ? this.stood(node.parent.name, tape, t) : this.stoodLink(link, tape, t);
    if (!stood) return false; if (node) { node.updateMatrix(); stood.multiply(node.matrix); }
    return out.fromArray(at).applyMatrix4(stood.invert());
  }

  // how a body stood in the box at second t
  stood(name, tape, t) { const o = new Float64Array(7); return tape.pose(name, t, o) ? new Matrix4().compose(new Vector3(o[0], o[1], o[2]), new Quaternion(o[3], o[4], o[5], o[6]), new Vector3(1, 1, 1)) : null; }

  // … and a link: what spins has its angle in the tape, and where it stands from what carries it
  stoodLink(k, tape, t) {
    const own = this.stood(`${this.side}:${this.links[k]?.id ?? 'frame'}`, tape, t), l = this.links[k]; if (own || !l || !(l.parent >= 0) || l.parent === k) return own;
    const turn = tape.turn(`${this.side}:${l.id}`, t), below = this.stoodLink(l.parent, tape, t); if (!turn || !below) return null;
    const at = new Vector3().fromArray(l.at ?? [0, 0, 0]).multiplyScalar(0.001), round = new Matrix4().makeRotationAxis(new Vector3().fromArray(l.axis ?? [0, 1, 0]).normalize(), turn[0]);
    return below.multiply(new Matrix4().makeTranslation(at)).multiply(round).multiply(new Matrix4().makeTranslation(at.negate()));
  }

  // a place given in mm of the robot's frame at rest, as carried by an item or by the first body
  placeOf(at, id = null, out = new Vector3()) { const s = id ? this.built.byId.get(id) : null; out.fromArray(at).multiplyScalar(0.001); if (s) { s.node.updateWorldMatrix(true, false); return out.applyMatrix4(s.node.matrixWorld); } return out.applyMatrix4(this.built.linkNodes[0].matrixWorld); }

  dispose() { this.bundle?.dispose(); this.forget(); this.built.dispose(); this.work?.return(); this.work = null; this.spare?.dispose(); this.next?.dispose(); this.pool?.dispose(); this.bundle = this.spare = this.next = this.pool = null; }
}
const UP = new Vector3(0, 0, 1);
const _p = new Vector3(), _q = new Quaternion(), _v = new Vector3(), _w = new Vector3(), _u = new Vector3(), _size = new Vector2(), _colour = new Color();
// The floor is a dull mirror of less than half the size: wires and screws are lost in it, and are half of all that is drawn. They keep out of it, and
// wires thinner than two dots of the shadow throw none
function unmirrored(fighter, least) {
  const wires = new Set(); for (const w of fighter.built.wires?.values() ?? []) w.object.traverse((o) => { if (o.isMesh) { wires.add(o); if (w.od < 2.6) o.castShadow = false; } });
  fighter.group.traverse((o) => { if (!o.isMesh) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (wires.has(o) || o.userData.fine || (!o.isInstancedMesh && o.frustumCulled && g.boundingSphere.radius < least)) o.layers.set(HIDDEN); });
}
const DRAWN = 6;                                          // layer of the eyes and mouths of the crew (client/crew/port/body.js)
const lent = Array.from({ length: 3000 }, () => new Vector3()); let nextLent = 0;

export class Arena {
  constructor(host, { onEnd = () => {}, onSkip = () => {}, onLeave = null, back = 'Back to the shop', quality = 'auto', hud = null, match = null, round = 1, free = null, evening = {}, loop = true } = {}) {
    Object.assign(this, { host, onEnd, onSkip, onLeave, back, match, round, free, evening, loop }); this.heard = new Map(); this.repeated = new Set(); this.wanted = quality; this.quality = quality === 'low' ? 'low' : 'high';
    this.speed = 1; this.paused = false; this.t = 0; this.done = 0; this.phase = 'load'; this.clock = 0; this.slow = 0; this.fps = 60;
    this.root = document.createElement('div'); this.root.className = 'fight-box'; Object.assign(this.root.style, { position: 'absolute', inset: 0, overflow: 'hidden', background: '#07080c' }); host.append(this.root);
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = NoToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap; this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    Object.assign(this.renderer.domElement.style, { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', opacity: 0, transition: 'opacity .5s' }); this.root.append(this.renderer.domElement);
    this.scene = new Scene(); this.camera = new PerspectiveCamera(36, 16 / 9, 0.03, 60); this.camera.up.set(0, 0, 1); this.camera.layers.enable(HIDDEN); this.camera.layers.enable(DRAWN);
    this.sound = new Sound(); this.hud = hud ?? new Hud(this); this.lens = new Lens(this.renderer, { quality: this.quality });
    this.watch = new ResizeObserver(() => this.fit()); this.watch.observe(this.root); this.fit();
  }

  fit() {
    const w = this.root.clientWidth || 16, h = this.root.clientHeight || 9, limit = this.quality === 'low' ? 1600 * 900 : 2560 * 1600, dpr = devicePixelRatio || 1, room = Math.sqrt(limit / (w * h)), more = this.quality === 'low' || this.plain ? 1 : 1.4, ratio = room < dpr * 1.2 ? Math.min(dpr, room) : Math.min(dpr * more, room); // spare power goes into finer edges
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(_size); this.lens.size(_size.x, _size.y); this.wide = w; this.high = h;
  }

  async play(address, { live = false, sides = null, from = 0, evening = null, test = false, scene = 0 } = {}) {
    const made = from || test || scene ? null : this.made; if (made) { this.live = live; this.hurry?.(); } else { this.stop(); this.live = live; this.stopped = false; this.test = test; this.run = {}; this.tape = new Tape(); }
    const { run, tape } = this, on = () => this.run === run; this.hud.bill(sides); const loaded = tape.read(address, { scene });
    try {
      const [head] = await Promise.all([tape.opened, lettering()]); if (!on()) return;
      if (made) {
        this.hud.bill(sides, head); if (!alike(made.head, head)) { this.stop(); await this.play(address, { live, sides, from, evening, test, scene }); return; }
        rests.begin(); if (!(await made.ready) || !on()) return; this.head = head; this.made = null;
        while (head.rounds && !tape.ended && !(tape.until > 0)) { await wait(40); if (!on()) return; }
        this.place(0, 0); await this.hud.billRead(); if (!on()) return; this.hud.bill(null); this.renderer.domElement.style.opacity = 1; this.begin(0, this.match && (evening ?? live)); return;
      }
      this.hud.bill(sides, head); await shown(); if (!on()) return;                      // both machines are known: their drawings stand there while the box is lit
      if (head.robots.some(isLarge)) {
        if (!test) rests.begin();
        if (!live && !from && !evening && !test && this.match && this.hud.opening) {
          // A recorded round can still be followed by a cutback. Only show the final attempt.
          if (!tape.ended) { await Promise.race([loaded, wait(2100)]); if (!on()) return; }
          if (Opening.until(tape) > 0) {
            this.head = head; this.forgot = tape.forgot; this.phase = 'fight';
            this.opening = new Opening(this);
            this.hud.go(); this.opening.start(); await shown(); if (!on()) return;
          }
        }
        await this.copiesOf(head, on); if (!on()) return; this.lit = 0.3;
      }
      this.set(head, sides); await shown(); if (!on()) return;
      while (!tape.ended && !(tape.until > (head.rounds && !from ? 0 : from + 0.2))) { await wait(40); if (!on()) return; }
      const dark = this.match && !test && (evening ?? (live && !from)); this.place(0, 0); this.opens(); await this.ready(); if (!on()) return;
      this.warm(); this.opening?.draw(); this.lit = 1; await wait(0); if (!on()) return;
      if (!from && !test) { await this.hud.billRead(); if (!on()) return; }
      // The first shot stopped short of every impact. Rebuild the full scene at exactly its last
      // time, or at the time somebody chose on the ruler while the rest was being made.
      if (this.opening) { from = this.opening.requested ?? this.t; this.opening.dispose(); this.opening = null; }
      this.hud.bill(null); this.renderer.domElement.style.opacity = 1; this.begin(from, dark);
      if (this.paused) this.sound.hold(true);
    } catch (error) {
      if (!on()) return;
      this.opening?.dispose(); this.opening = null;
      console.error(error); this.hud.bill(null); this.hud.fail(tape.failed ? tape.failed.message : 'The box could not be drawn on this screen.');
      this.finish(null);
    }
  }

  // THE BOX BEFORE THE FIGHT. Both machines, their copies, the hall and the evening round them are made, and every program of the graphics card with them, while somebody
  // still thinks about pressing Start. head: the first line of the tape these two would have (server/app.js, standOf). Nobody sees or hears any of it. play() lays the
  // tape under it when that comes, if it is about the same two; whatever is not ready yet by then is waited for. → false: nobody wants it any more
  prepare(head, sides = null) {
    this.stop(); this.live = true; this.stopped = this.test = false; const run = this.run = {}, tape = this.tape = new Tape(), on = () => this.run === run; tape.head = head;
    const built = (async () => { await lettering(); if (head.robots.some(isLarge)) await this.copiesOf(head, on); if (!on()) return false; this.lit = 0.3; this.set(head, sides); this.place(0, 0); this.opens(); return true; })();
    const ready = built.then(async (ok) => { if (!ok) return false; await this.ready(120000); if (!on()) return false; this.warm(); this.lit = 1; return true; }); ready.catch(() => {});
    this.made = { head, built, ready }; return ready;
  }

  // A film of the bench: the same box, the same light, one machine and what the bench has put there. The page draws its tests on paper (client/page/system/replay.js)
  film(address, more = {}) { return this.play(address, { ...more, test: true, evening: false }); }

  // The head start. A fight is worked out at about the speed it is shown at, sometimes slower: it begins when nobody will have to wait any more.
  // r: seconds of fight worked out in one real second, measured on this very tape. need, have: seconds of tape
  // Large machines cost most when they meet, and before that nobody has measured it: with those the pace so far counts for 0.6 of what it is
  ahead() {
    if (this.tape.head?.rounds) {
      const { tape } = this, ready = readyRound(tape, tape.rounds[0]);
      // Before the first 'round' line there is work to show, even though none of it can be played yet.
      if (!ready && !tape.rounds.length) return { r: tape.pace?.() ?? null, have: tape.until, need: tape.head.rounds.seconds, ready, late: 0 };
      const have = Math.max(0, tape.open - this.reached);
      return { r: tape.pace?.() ?? null, have, need: ready ? 0 : RESERVE, ready, late: 0 };
    }
    const { tape } = this, have = tape.until - (this.phase === 'fight' ? this.t : 0), long = tape.head?.seconds ?? 60, large = (this.room?.size ?? 7) > 10, r = tape.pace?.() ?? null, pace = Math.max(0.2, r ?? 0.85);
    const need = tape.ended ? 0 : large ? Math.min(long, long * (1 - Math.min(1, 0.6 * pace)) + 3) : Math.max(3, Math.min(25, 60 * (1 - pace))), ready = tape.ended || have >= need; return { r, have, need, ready, late: ready ? 0 : (need - have) / pace };
  }
  enough() { return this.ahead().ready; }

  // A large machine has hundreds of parts: each is made a few milliseconds at a time. The replay copy follows in ready(). The bays
  // hold the same machines once more, and let go of them for as long as the box is there
  async copiesOf(head, on) {
    this.copies = head.robots.map((m) => (isLarge(m) ? { pool: new Pool(), spare: null, next: null } : null)); const { copies, quality } = this;
    let since = performance.now(); const breathe = async () => { if (performance.now() - since > 30) { await new Promise((go) => setTimeout(go)); since = performance.now(); } };
    for (const [k, model] of head.robots.entries()) {
      const c = copies[k]; if (!c) continue;
      await cutAhead(model.looks, breathe); if (!on()) return;
      c.spare = await buildSlowly(model, { quality, pool: c.pool }, { on }); if (!on()) return;
    }
  }

  set(head, sides) {
    this.head = head; const rules = CLASSES[head.arena?.class] ?? CLASSES[DEFAULT_CLASS], size = head.arena?.box ?? rules.box, lid = head.arena?.lid ?? rules.lid;       // newer tapes say themselves where, how large and for how heavy ones
    this.room = new (size > 10 ? Yard : Room)(this.renderer, { size, lid, name: head.arena?.name ?? rules.name, mass: head.arena?.mass ?? rules.mass, place: head.arena?.place, quality: this.quality }); this.scene.add(this.room.group);
    this.camera.far = size > 10 ? 160 : 60; this.camera.updateProjectionMatrix();                             // the dark behind the yard is 80 m away
    this.light = studioLight(this.renderer, this.scene, { mood: 'box', span: Math.min(size * 0.74, 5.4), shadow: this.quality === 'low' ? 2048 : 4096 }); this.rig = new Rig(this.room, this.light, this.scene); this.lens.place = this.rig.air;
    this.scale = clamp(size / 7, 0.55, 1.7);
    this.effects = new Effects(this.room, { quality: this.quality, scale: this.scale }); this.scene.add(this.effects.group);
    this.dressing = Dressing.needed(head.robots) ? new Dressing(this.scene, { half: size / 2, lid, ...(this.quality === 'low' ? { real: 1, round: 0 } : {}) }) : null;
    this.fighters = head.robots.map((m, k) => new Fighter(this, k, m, { ...head.sides?.[k], ...Object.fromEntries(Object.entries(sides?.[k] ?? {}).filter(([, v]) => v != null)) }));
    this.traces = new Traces(this); this.tremor = new Tremor(this.room, this.scale, Big.wanted(head)); this.burning = new Burning(this); this.grinder = new Grinder(this);
    this.tellApart(); this.room.colours(this.fighters.map((f) => f.mark)); this.stage = stageOf(this, { match: this.match }); for (const [name, list] of this.heard) for (const fn of list) this.stage.on(name, fn);
    this.shapes = new Shapes(); this.shapes.begin(this.tape, this.fighters);
    this.director = new Director(this); this.hud.set(this); this.sound.set(this); this.big = Big.wanted(head) ? new Big(this) : null; this.eyes = new EyeViews(this);
  }

  // The evening is there before the first picture: it draws both plans on the floor and turns the lamps down
  opens() {
    if (!this.match || this.test) return; const { stage, director } = this, replay = this.player = new Replay(stage, director, null);
    this.night = new Night(stage, director, { match: this.match, round: this.round, replay, ...this.evening }); replay.words ??= this.night.words;
    this.night.on('phase', (name) => this.turns(name));
  }

  on(name, fn) { if (!this.heard.has(name)) this.heard.set(name, []); this.heard.get(name).push(fn); this.stage?.on(name, fn); return this; }

  // Two machines in nearly the same paint: each gets a colour of its own on its plate and on the tag over it. The same machine twice gets numbers
  tellApart() {
    const [a, b] = this.fighters; if (!b) return; const lab = (hex) => { const c = _colour.set(/^(#|rgb|hsl|[a-z]+$)/i.test(hex ?? '') ? hex : '#888888'), f = (x) => Math.cbrt(x), l = f(0.41 * c.r + 0.54 * c.g + 0.05 * c.b), m = f(0.21 * c.r + 0.68 * c.g + 0.11 * c.b), s = f(0.09 * c.r + 0.28 * c.g + 0.63 * c.b); return [0.21 * l + 0.79 * m, 1.98 * l - 2.43 * m + 0.45 * s, 0.03 * l + 0.78 * m - 0.81 * s]; };      // OKLab: distances as the eye sees them
    const far = (p, q) => Math.hypot(...lab(p).map((x, k) => (x - lab(q)[k]) * (k ? 1.6 : 0.8))); this.alike = far(a.colour, b.colour) < 0.13;
    if (a.name === b.name) { a.name += ' 1'; b.name += ' 2'; }
    if (!this.alike) return; let best = -1;
    const free = ['#ffd21f', '#f4f3ee', '#ff5a1f', '#7fe3ff'], both = free.flatMap((p) => free.filter((q) => q !== p).map((q) => [p, q]));
    for (const [p, q] of both) { const least = Math.min(far(p, q), far(p, a.colour), far(q, b.colour)); if (least > best + 1e-6) { best = least; a.mark = p; b.mark = q; } }
  }

  // The graphics card's programs are worked out side by side while the page stays awake. The first time this takes a moment.
  // The programs for everything that stands in the scene, made beside the picture. Each surface of both machines takes its turn, and there are thousands:
  // in handfuls, or the page stands still for seconds. And nobody asks the card anything before it has gone through what it was given (a fence tells that
  // without stopping): it answers in the order of the questions, and the page would stand still until then
  async programs() {
    const { renderer, scene, camera, lens, fighters } = this, all = [], gl = renderer.getContext(); scene.traverse((o) => { if (o.material) all.push(o); });
    const on = () => this.fighters === fighters && !gl.isContextLost();
    // Feed all the programs before asking for their answers. A fence after every handful used to
    // serialize the driver and the page, even for a handful using just one material.
    let since = performance.now();
    for (let k = 0; k < all.length;) {
      const some = all.slice(k, k += 60), handful = { traverse(each) { some.forEach(each); }, traverseVisible() {} };       // the lamps come from the scene itself
      renderer.setRenderTarget(lens.scene); renderer.compile(handful, camera, scene); renderer.setRenderTarget(null);
      if (performance.now() - since > 8) { await wait(0); if (!on()) return false; since = performance.now(); }
    }
    // Pilot equipment arrives with the face, often after we collected the scene. Its glass,
    // lamps and controllers would otherwise link synchronously in the first floor reflection.
    const pilots = (this.stage?.pilots ?? []).filter((p) => p?.gear && p.ready);
    this.linked = (async () => {
      if (pilots.length) {
        gl.flush();
        const limit = this.opening ? 16000 : this.stage?.size === 'large' ? 10000 : 5000;
        let timer;
        try { await Promise.race([Promise.allSettled(pilots.map((p) => p.ready)), new Promise((done) => { timer = setTimeout(done, limit); })]); }
        finally { clearTimeout(timer); }
        if (!on()) return;
        renderer.setRenderTarget(lens.scene);
        try { for (const p of pilots) renderer.compile(p.gear, camera, scene); }
        finally { renderer.setRenderTarget(null); }
      }
      const fence = document.hidden ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
      if (fence) {
        while (on() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) await wait(8);
        gl.deleteSync(fence);
      }
      for (const p of [...renderer.info.programs]) {
        while (on() && p.program && !p.isReady()) await wait(12);
        if (!on()) return;
        if (!p.program) continue;
        p.getUniforms();             // first use also asks for all attribute locations
        if (performance.now() - since > 8) { await wait(0); since = performance.now(); }
      }
    })();
    return true;
  }

  // lit: 0 … 1, how far the box itself is: machines, hall, programs of the card, everything drawn once. The page shows it while one waits
  // patience: ms for the programs of the card. With nobody waiting there is time for all of them; play() says when somebody is (hurry)
  // With a recorded opening the machines are already moving. Give the graphics card time
  // to finish. A cold driver can still be linking after the usual 12 seconds.
  async ready(patience = this.opening ? 24000 : 12000) {
    this.lit = 0.5; const { renderer, scene, lens } = this, patient = new Promise((go) => { const late = setTimeout(go, patience); this.hurry = () => { this.hurry = null; clearTimeout(late); setTimeout(go, 12000); }; });
    for (const f of this.fighters) if (f.large && !f.bundle) { await f.pack(); if (this.fighters?.includes(f) !== true) return; }
    this.lit = 0.6; this.place(0, 0); this.effects.time(0); for (const f of this.fighters) f.built.prepare(); const spare = forWarmUp(); spare.add(new Mesh(spare.children[0].geometry, solidMaterial(null))); spare.position.z = -40;      // the last one: a piece that was cut off. On a large machine nothing else is drawn like that, and the first cut of the evening stood still for two to five seconds
    scene.add(spare); scene.updateMatrixWorld();
    const box = await this.programs(), sitting = Promise.all((this.stage?.people ?? []).map((p) => p?.ready?.catch(() => {}))); scene.remove(spare); if (!box) return; this.lit = 0.75;      // whoever drives is made beside the picture too: a fight should not begin with an empty cab, but it does not wait long for it
    // Put together the replay copy while the graphics card works on the first one.
    const fighters = this.fighters, on = () => this.fighters === fighters;
    const replay = async () => {
      if (!this.night) return;
      for (const f of fighters) {
        if (!f.spare) f.spare = await buildSlowly(f.model, f.like(), { on });
        if (!on()) return;
        f.more();
      }
    };
    const shaders = Promise.all([this.linked, lens.ready(), showInk(renderer), this.room.marks.ready(), this.traces.wear.ready(), this.big?.ready(), Promise.race([sitting, wait(this.stage?.size === 'large' ? 10000 : 5000)])]);
    await Promise.all([replay(), Promise.race([shaders, patient])]); if (!on()) return;
    this.lit = 0.9; for (const f of fighters) f.more();
  }

  warm() {                                                  // draw everything once out of sight, so that nothing stutters later
    this.big?.warm(); for (const l of this.rig.spots) l.shadow.needsUpdate = true;
    this.place(0, 0); this.effects.time(0); this.director.first();
    for (const f of this.fighters) f.built.prepare();
    this.place(0, 0);
    const { effects: fx } = this, far = new Vector3(0, 0, -40); fx.now = -1000; for (const k of Object.keys(fx.bits)) if (k !== 'flakeDull') fx.scatter(k, far, _v.set(0, 0, 1), 3); fx.sparks(far, _v, 3); fx.puff(far); fx.flame(far); fx.flash(far, '#ffffff', 0.001);
    this.room.marks.list.push([99, 99, 0, 0.01, 0.01, 0, 0, 0]);       // the first mark on the floor, outside the box
    fx.time(0); this.room.update(0, this.lens.h); this.alone = true; this.picture(0); this.alone = false; this.room.shown = true; fx.clear(); this.room.marks.wipe();
  }

  begin(from = 0, dark = false) {
    this.shown = 1; this.phase = 'intro'; this.clock = 0; this.t = 0;
    // An old recording may already contain a whole retry. Apply it before a selected round puts us past the cut.
    if (this.tape.forgot !== this.forgot) this.goesBack();
    this.last = performance.now(); this.sound.start(); if (this.loop) this.renderer.setAnimationLoop((now) => this.tick(now)); this.hud.intro();
    if (this.night) { this.night.begin({ at: dark ? null : from }); if (from) this.seek(from); return; }
    this.room.edge?.on(1); if (from || this.test) { this.phase = 'fight'; this.hud.go(); this.director.go(); if (from) this.seek(from); }       // no introduction and no buzzer: it was on already
  }

  // The evening has gone on to something else
  turns(name) {
    const was = this.phase, act = this.act; this.act = name; this.phase = PHASE[name] ?? 'over'; this.result = this.tape.result;
    if (name === 'fight') for (const side of [0, 1]) this.room.way(side, 0, this.room.lid + 0.5);       // whatever happened before: nothing hangs over them, nothing stands open
    if (name === 'fight' && was === 'corner') this.sound.buzzer('start');
    if (name === 'fight' && was === 'intro') { this.hud.go(); this.director.go(); if (act === 'lamps') this.sound.buzzer('start'); }       // the horn is ours, and the hall answers it
    if (name === 'replay') this.hud.replay?.(true, null); else if (was === 'replay') this.hud.replay?.(false);
    if (name === 'done') { this.hud.over(this.result); this.hud.card(this.result); this.finish(this.result); }
  }

  get reached() {
    if (this.dry) return this.dry.at;
    if (this.night?.corner?.playing) return this.player.back;
    if (this.ended) return this.tape.length || this.tape.until;
    return this.phase === 'fight' || this.phase === 'corner' ? this.t : 0;
  }
  get ended() { return !this.dry && ['over', 'replay', 'end'].includes(this.phase); }

  // --- every picture ----------------------------------------------------------------------------------------------

  tick(now) {
    const real = clamp((now - this.last) / 1000, 0, 0.1); this.last = now;
    this.judgeSpeed(real);
    this.advance(this.paused ? 0 : real, real);
  }

  // real: seconds on the wall that count (0 while paused), always: seconds on the wall
  advance(real, always = real) {
    const { tape, director, night } = this; this.clock += real; let dt = 0; if (tape.forgot !== this.forgot) this.goesBack();
    if (night) night.step(real);
    if (this.dry) dt = this.whileDry(real);
    else if (night) dt = this.runs(real, Math.min(night.rate, director.rate(this.t)) * (this.phase === 'fight' ? this.speed : 1), null, night.phase === 'replay' ? null : night.corner.gate);        // what is shown again runs over the bell of its round
    else if (this.phase === 'intro') { if (!director.intro(this.clock)) this.go(); }
    else if (this.phase === 'fight') dt = this.runs(real, director.rate(this.t) * this.speed);
    else if (this.phase === 'replay') { dt = this.runs(real, director.rate(this.t), director.replayEnd); if (this.t >= director.replayEnd - 1e-4 && real > 0) this.afterReplay(); }
    if (night) { const view = this.dry?.playing ? null : night.view; director.show?.(view); if (view?.kept && director.view) Object.assign(director.view.kept, view.kept); }      // a walk moves the place that a view keeps (show/waits.js)
    this.step(dt, real, always);
  }

  // Lets the tape run on, at most to `until`. At its end it says so, where nothing is ready yet it has run dry
  // gate: the end of a round, where it waits for the corner
  runs(real, rate, until = null, gate = null) {
    const { tape } = this, known = until ?? (tape.ended ? tape.length - 0.02 : tape.until - 0.12), end = Math.min(known, gate ?? Infinity), dt = Math.max(0, Math.min(real * rate, end - this.t)); this.shown = rate; this.t += dt;
    if (until !== null || end === gate || !(real > 0) || !(rate > 0) || this.t < end - 1e-4) return dt;
    if (!tape.ended) { if (this.phase === 'fight') this.runsDry(); return dt; }
    if (!this.night) { if (this.test) this.finish(null); else this.over(); } else if (!this.toldEnd) { this.toldEnd = true; this.stage.say('end', tape.result); }
    return dt;
  }

  // The engine broke in a round, and the tape was cut back to its bell (box/tape.js). Whoever has not come that far sees nothing of it; for whoever has, both
  // stand there again as they stood at that bell, and the evening says why
  goesBack() {
    const { tape, director } = this, l = tape.backs.at(-1), seen = this.t > l.to + 1e-3; this.forgot = tape.forgot; director.track.cut(l.to); director.close?.cut(l.to); this.shapes.next = Math.min(this.shapes.next, tape.events.length);
    if (seen) {
      this.seek(Math.max(0, l.to - 0.02));
      if (l.retry !== false) this.night?.back(l);
    }
    director.film.frame(director.film.aspect, director.film.area, this.t); director.path = null; if (this.done > tape.events.length) this.done = tape.events.length;
  }

  // --- the computer was slower than the fight ----------------------------------------------------------------------------

  // As long as there is something to show again the light stays as it is. After that the evening dims it and shows who is being waited for
  runsDry() {
    this.dry = { at: this.t, since: 0, playing: null, told: false };
    this.hud.busy(true);
    if (!this.repeat()) this.saysDry();
  }
  saysDry() { this.dry.told = true; this.stage.say('dry', { t: this.dry.at }); if (!this.night) this.stands(); }

  // The hardest blow so far that has not been shown twice
  repeat() {
    const { tape, dry, player, director } = this;
    const moment = player?.pick(tape, { dry: true, to: dry.at - 0.2 }).find((m) => !this.repeated.has(m.t));
    const best = moment ?? (!player && director.best());
    if (!best || this.repeated.has(best.t) || best.t > dry.at - 0.2) return false;
    this.repeated.add(best.t); dry.playing = moment ? player : this; this.phase = 'replay'; this.hud.replay?.(true, best);
    if (moment) { this.hud.root?.classList.remove('on'); player.play(best); } else { this.aside(); this.seek(best.t - 1.1, true); director.replay(best); } return true;       // a sheet of its own: no instruments over it
  }

  whileDry(real) {
    const { dry, director } = this; dry.since += real; let dt = 0;
    if (dry.playing) {
      let done; if (dry.playing === this) { dt = this.runs(real, director.rate(this.t), director.replayEnd); done = this.t >= director.replayEnd - 1e-4; } else { const { rate, done: over } = this.player.step(real); dt = this.runs(real, rate, Infinity); done = over; }
      if (!done) return dt;
      if (dry.playing === this) this.takeBack(); else { this.player.stop(); this.hud.root?.classList.add('on'); } director.again?.(null); dry.playing = null; this.phase = 'fight'; this.hud.replay?.(false); dt = 0;
    }
    // so much that it will not happen again a second later, by the pace that is known now
    const { r, have } = this.ahead(), { tape } = this;
    const left = Math.max(0, (tape.head?.seconds ?? 60) - dry.at);
    // Never wait for seconds beyond a closed corner. The server may itself be waiting for us to get there.
    const gate = this.night?.corner.gate;
    const need = tape.head?.rounds ? RESERVE : clamp(left * (1 - (r ?? 0.8)) + 1.5, RESERVE, 12);
    if (tape.ended || have >= need || (gate != null && tape.open >= gate)) {
      this.dry = null;
      this.hud.busy(false);
      if (!this.night && dry.told) { this.rig.lamps(0, 1); this.rig.lamps(1, 1); this.rig.lamps(2, 1); director.show?.(null); }
      if (dry.told) this.stage.say('wet', { t: this.t });
    } else if (!dry.told) this.saysDry();
    return dt;
  }

  stands() { for (const k of [0, 1, 2]) this.rig.lamps(k, 0.5); if (this.director.show) this.director.show({ name: 'stare', side: null, k: 0 }); }

  // Before something is shown once more both machines are put away as they are, and afterwards they stand there again at once
  aside() { if (this.cuts.length) this.carve(true); this.endAt = this.t; for (const f of this.fighters) f.putAside(); }

  takeBack() {
    if (!this.fighters.some((f) => f.aside)) return; const { fighters, hud, tape } = this, t = this.t = this.endAt; this.cuts = []; hud.clear(); this.effects.clear(); for (const f of fighters) f.takeBack();
    for (this.done = 0; this.done < tape.events.length && tape.events[this.done].t <= t + 1e-6; this.done++) if (STATE.has(tape.events[this.done].e)) hud.event(tape.events[this.done], true);
    this.traces.restart(); this.traces.to(t); this.room.edge?.clear(); this.place(t, 0); this.director.jump(t); this.sound.jump();
  }

  step(dt, real, always) {
    const open = Math.max(0.0006, Math.min(dt > 0 ? dt * 0.5 : this.lastOpen ?? 0.004, 1 / 90)); if (dt > 0) this.lastOpen = open;
    this.room.update(real, this.lens.h, dt); this.watchCount();
    this.place(this.t, dt, open);
    this.shapes.ahead(this.t); this.happen(this.t, false); this.carve();
    this.smoulder(dt); this.glitter(dt);
    this.traces.to(this.t); this.tremor.time(this.t); this.big?.frame(this.t, this.camera);
    this.effects.step(dt); this.effects.time(this.t, { shutter: Math.max(open, 0.008), size: _size.set(this.lens.w, this.lens.h) });
    this.director.update(this.t, real, dt); this.lights(real); this.big?.look(this.camera, this.t, this.shown ?? 1);
    this.sound.update(this.t, dt, real, this.shown ?? 1); this.hud.update(this.t, real, always);
    this.picture(real);
  }

  // The light of the fight goes with the lens: it is set when the camera has its place, in the same picture as a cut
  lights(real) {
    const { director, camera } = this, light = this.night?.light, cut = director.cuts !== this.lit; this.lit = director.cuts; if (!light?.film) return; light.film(camera.position, cut, real, director.shot?.hand);
    light.pilot(this.phase === 'fight' && !director.view && !director.mine && director.shot?.near ? director.shot.eye ?? null : null, camera.position);
  }

  // What the machines wear: lamps with their volts and speeds, cloth, hair, smoke, beams
  glitter(dt) {
    const gauges = this.tape.gauge(this.t) ?? [];
    this.fighters.forEach((f, k) => { if (!f.cab) return; f.cab.tells(this.tape.helm(k, this.t), gauges[k]); f.cab.step(dt); f.cab.smoke(this.effects, dt); });
    if (!this.dressing) return;
    const machines = this.fighters.map((f, k) => { const volts = gauges[k]?.volts; f.volts = Math.max(f.volts ?? 0, volts ?? 0); return { built: f.built, power: f.volts > 1 ? clamp((volts ?? f.volts) / f.volts) : 1, speeds: Object.fromEntries(f.spins.filter((s) => !s.wheel).map((s) => [s.link.id, clamp(Math.abs(s.speed) / Math.max(60, s.peak))])) }; });
    this.dressing.update(dt, this.camera, { machines });
  }

  place(t, dt, open = 1 / 120) { for (const f of this.fighters) f.pose(this.tape, t, dt, open); }

  // Every program of the graphics card that was made once stays until the arena goes, also while nothing on the floor needs it
  hoard() { const made = this.renderer.info.programs; if (made.length !== this.known) { this.hoarded ??= new Set(); for (const p of made) if (!this.hoarded.has(p)) { this.hoarded.add(p); p.usedTimes++; } this.known = made.length; } }

  picture(real) {
    const { renderer, scene, camera, lens } = this; this.hoard(); renderer.info.reset(); this.renderer.getDrawingBufferSize(_size);
    if (lens.w !== _size.x || lens.h !== _size.y) lens.size(_size.x, _size.y);
    scene.updateMatrixWorld(); if (!this.finest) for (const f of this.fighters) f.built.fine.look(camera, _size.y); for (const f of this.fighters) f.bundle?.look(this.alone);
    scene.matrixWorldAutoUpdate = false;                      // everything is where it belongs: the floor, the shadows and the picture need not work it out once more each
    this.room.marks.flush(); this.room.scars.flush(); this.room.reflect(scene, camera, _size.x, _size.y);
    lens.flash *= Math.exp(-real * 26); lens.focus = this.director.focus; lens.render(scene, camera, real); scene.matrixWorldAutoUpdate = true; this.eyes?.draw(this.t, this.alone);
  }

  judgeSpeed(real) {                                        // too slow for a while: fewer pixels first, then the plainer picture
    if (this.wanted !== 'auto' || this.paused || document.hidden) return;      // one long frame weighs little; ten of them in a row are a slow computer
    this.fps += (1 / Math.max(real, 1e-3) - this.fps) * 0.02; this.slow = this.fps < 50 ? this.slow + real : 0;
    if (this.slow > 2.5 && this.quality !== 'low') { this.slow = 0; this.fps = 60; if (this.plain) this.setQuality('low', true); else { this.plain = true; this.fit(); } }
  }

  setQuality(quality, by = false) {
    if (!by) this.wanted = quality; const next = quality === 'low' ? 'low' : 'high'; if (next === this.quality) return; this.quality = next;
    this.lens.setQuality(next); this.fit(); if (!this.room) return;
    this.room.floorUniforms.uBox.value.z = next === 'low' ? 0 : 1; this.room.quality = next; const s = this.light.key.shadow; s.mapSize.setScalar(next === 'low' ? 2048 : 4096); s.map?.dispose(); s.map = null;
  }

  // --- the course of the show ---------------------------------------------------------------------------------------

  go() { if (this.night) { this.night.skip(); return; } this.phase = 'fight'; this.t = 0; this.shown = 1; this.hud.go(); this.sound.buzzer('start'); this.director.go(); }

  over() {
    if (this.phase !== 'fight') return;
    const run = this.run, rung = this.tape.bell != null; this.result = this.tape.result; if (!rung) this.bell(); this.phase = 'over'; this.clock = 0; this.hud.over(this.result);
    this.director.over(this.result);
    setTimeout(() => { if (this.run === run && this.phase === 'over') this.replay(); }, rung ? 2200 : 4200);       // the look at the wreck is on the tape already
  }

  bell() { this.sound.buzzer('end'); this.room.cheer(1); this.room.edge?.clear(); }

  replay() {
    const best = this.director.best(); if (!best) return this.finale();
    this.phase = 'replay'; this.hud.replay(true, best); this.aside(); this.seek(best.t - 1.1, true); this.director.replay(best);
  }

  // A blow worth it is shown twice, the second time from another side
  afterReplay() {
    const best = this.director.replayOf; if (best?.score > 500 && !this.twice) { this.twice = true; for (const f of this.fighters) f.remake(); this.seek(best.t - 0.32, true); this.director.replay(best, true); return; }
    this.twice = false; this.hud.replay(false); this.takeBack(); this.finale();
  }

  finale() { this.phase = 'end'; this.shown = 1; this.director.over(this.result); this.hud.card(this.result); this.finish(this.result); }

  finish(result) { if (this.told) return; this.told = true; this.onEnd(result ?? this.tape?.result ?? null); }

  skip() { if (this.told) return; this.told = true; this.onSkip(this.tape?.result ?? null); }

  pause(on = !this.paused) { this.paused = on; this.sound.hold(on); this.hud.paused(on); }

  // Goes to a moment, forwards or back. Machines are put together again and everything that has happened to them until then is done at once.
  seek(t, inside = false) {
    if (this.opening) return this.opening.seek(t);
    if (!this.fighters || this.phase === 'load') return;
    if (!inside) {
      if (this.dry?.playing) {
        if (this.dry.playing === this) this.takeBack();
        else { this.player.stop(); this.hud.root?.classList.add('on'); }
        this.hud.replay?.(false);
        this.phase = 'fight';
      }
      if (this.dry) this.hud.busy(false);
      this.dry = null;
      this.toldEnd = false;
    }
    if (!inside && this.night) this.night.jump(t); else if (!inside && this.phase !== 'fight') { if (this.phase === 'intro') this.go(); else { this.phase = 'fight'; this.hud.again(); } }
    t = clamp(t, 0, Math.max(0, this.tape.open - 0.1)); const back = t < this.t; this.effects.clear(); this.dressing?.clear(); this.tremor.clear(); this.grinder.clear(); this.room.edge?.clear(); this.big?.clear(); this.hud.clearNotes(); if (back) this.traces.restart();
    if (back) this.cuts = []; else if (this.cuts.length) this.carve(true);
    if (!inside) for (const f of this.fighters) f.forget();
    if (back) { if (!inside) { for (const f of this.fighters) f.remake(); } this.done = 0; this.hud.clear(); }
    this.t = t; this.happen(t, true); this.traces.to(t); this.place(t, 0); for (const f of this.fighters) f.built.calm();
    this.director.jump(t); this.sound.jump();
  }

  stop() { this.lit = 0; this.run = null; this.made = this.hurry = null; this.stopped = true; this.tape?.stop(); this.renderer.setAnimationLoop(null); this.sound.stop(); this.clear(); }

  clear() {
    this.opening?.dispose(); this.opening = null;
    rests.end(); if (!this.fighters) for (const c of this.copies ?? []) { c?.spare?.dispose(); c?.next?.dispose(); c?.pool.dispose(); } this.copies = null; this.night?.dispose(); this.night = this.player = this.stage = this.dry = this.act = null; this.toldEnd = false; this.repeated.clear(); this.shapes?.dispose(); this.shapes = null; this.eyes?.dispose(); this.big?.dispose(); this.rig?.dispose(); this.eyes = this.big = this.rig = null;
    this.director?.dispose(); this.fighters?.forEach((f) => f.dispose()); this.traces?.dispose(); this.traces = this.tremor = null; this.dressing?.dispose(); this.dressing = null; this.effects?.dispose(); this.room?.dispose(); this.light?.dispose(); this.fighters = this.effects = this.room = this.light = this.director = null;
    this.t = 0; this.done = 0; this.cuts = []; this.counted = [null, null]; this.blows = new Map(); this.told = false; this.phase = 'load'; this.paused = false; this.forgot = 0;
  }

  dispose() { this.stop(); this.watch.disconnect(); this.sound.dispose(); this.hud.dispose(); this.lens.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.root.remove(); }

  // --- events -----------------------------------------------------------------------------------------------------------

  happen(t, quiet) {
    const { events } = this.tape, over = (k) => k >= events.length || events[k].t > t + 1e-6, past = new Set();
    if (quiet) {                                            // of many cuts in one part only the last one has to be made
      const last = new Map(); for (let k = this.done; !over(k); k++) { const e = events[k], key = `${e.side}:${e.item}`; if (e.e === 'split') last.delete(key); if (e.e === 'cut') { if (last.has(key)) past.add(last.get(key)); last.set(key, k); } }
    }
    for (; !over(this.done); this.done++) {
      const e = events[this.done];
      try { if (past.has(this.done)) this.hud.event(e, true); else if (!quiet || STATE.has(e.e) || e.mesh) this.apply(e, quiet); } catch (error) { console.warn('An event could not be shown.', e, error); }
    }
  }

  // A blow that cuts several parts at once would hold up the picture: one part gets its new shape in every frame. `all` before anything else happens to them
  carve(all) {
    do { const c = this.cuts.shift(); if (!c) return; if (this.cuts.some((x) => x.f === c.f && x.item === c.item) || !this.fighters.includes(c.f)) continue; c.f.built.updateMesh(c.item, c.mesh); this.big?.event(c.e); if (!all) return; } while (this.cuts.length);
  }

  apply(e, quiet) {
    if (this.cuts.length && (quiet || e.e === 'split' || e.e === 'off')) this.carve(true);
    const f = this.fighters[e.side ?? e.on], fx = this.effects, loud = !quiet;
    this.dressing?.event(f?.built, e, quiet);
    if (e.e === 'bell' && loud && this.phase === 'fight') this.bell();                    // before anybody hears of it: the evening goes on at once, and then it is no fight any more
    this.hud.event(e, quiet); if (loud) { this.sound.event(e); this.director.event(e); this.tells(e); }
    switch (e.e) {
      case 'hit': this.strike(e, quiet); break;
      case 'cut': { const s = f?.built.byId.get(e.item); if (!s) break; if (loud) { this.cuts.push({ f, item: e.item, mesh: e.mesh, e }); this.cutAway(f, e, s.spec); break; } f.built.updateMesh(e.item, e.mesh); s.hot = 0; s.u.uHot.value = 0; break; }
      case 'split': f.built.split(e.item, e.mesh, f.piece(e.body), e.left, quiet); this.traces.dress(f); break;
      case 'off': this.comeOff(f, e, quiet); break;
      case 'gone': for (const g of this.fighters) if (g.pieces.has(e.body)) { g.gone.add(e.body); if (loud) fx.dust(g.pieces.get(e.body).getWorldPosition(_v), 2); } break;
      case 'wire': this.wireGoes(f, e, quiet); break;
      case 'drive': this.driveGoes(f, e, quiet); break;
      case 'dead': case 'smoke': if (e.item && (e.e === 'smoke' || /burnt|heat|hot|melt|short/i.test(e.why ?? ''))) f.burning.push({ item: e.item, t: e.t, fire: false }); break;
      case 'fire': f.burning.push({ item: e.item, t: e.t, fire: true }); if (loud) this.room.cheer(0.7); break;
      case 'spark': if (loud) fx.arc(_v.fromArray(e.at), !!e.big); break;
      case 'gas': if (loud) this.vent(f, e); break;
      case 'chip': { const s = f?.built.byId.get(e.item); if (loud && s && e.at) fx.shards(s.spec, _v.fromArray(e.at), UP, Math.max(0.2, (e.mm3 ?? 0) / 1000), 8); break; }       // a flake off the edge of a tooth
      case 'bolt': if (loud && e.at) { const at = _v.fromArray(e.at), d = parseFloat(String(e.size).replace(/^M/, '')) || 5; fx.bolts(Array.from({ length: Math.min(e.gone ?? 1, 8) }, () => ({ at, d })), UP); } break;
      case 'hurt': if (loud) this.inside(f, e); break;
      case 'cutout': if (loud && e.item) fx.arc(f.itemAt(e.item, _v), false); break;      // dark for a moment
      case 'flip': if (loud) this.room.cheer(0.8); break;
      default: if (e.mesh && f?.built?.byId.has(e.item)) { f.built.updateMesh(e.item, e.mesh); const s = f.built.byId.get(e.item); s.hot = s.u.uHot.value = 0; }       // pressed or bent into another shape: nothing fresh, nothing glows
    }
    if (e.e !== 'cut' || quiet) this.big?.event(e);          // it looks at the new solid, and that of a cut one sees comes with carve()
  }

  // What others want to know in the moment it is seen, and the clock of the referee that everybody sees: the line of light round the box (box/edge.js)
  tells(e) {
    const { stage, room: { edge } } = this; if (this.dry?.playing || this.phase === 'replay') return;
    if (e.e === 'hit') { stage.say('hit', e); if (e.J >= (this.felt || LANDED * Math.min(...this.fighters.map((f) => f.model.mass ?? 13.6)))) edge?.quiet(null); }
    if (e.e === 'count') { this.counted[e.side] = { ...e }; edge?.count(e.side, e.n); stage.say('count', e); }
    if (e.e === 'flip') edge?.quiet(null);
    if (e.e === 'rest') stage.say('rest', e);
    if (e.e === 'ref' && e.left > 0) edge?.quiet(e.left, e.left);
    if (e.e === 'ref' && e.stood) { this.counted[e.side] = null; edge?.count(e.side, 0); this.director?.fresh(); }
    if (e.e === 'ref' && (e.stood || e.on)) stage.say('ref', e);
    if (e.e === 'bell') { this.counted = [null, null]; edge?.quiet(null); stage.say('bell', e); }
  }

  // The numbers come 0.75 s apart. When the next one does not come it is up again
  watchCount() { for (const c of this.counted ?? []) if (c && (this.t > c.t + 1.25 || this.t < c.t - 0.05)) { this.counted[c.side] = null; this.room.edge?.count(c.side, 0); } }

  // --- how it stands ---------------------------------------------------------------------------------------------------------

  lost() { return Object.fromEntries((this.fighters ?? []).map((f, k) => [this.head.sides?.[k]?.robot ?? f.model.id ?? k, f.built.states.filter((s) => s.gone).map((s) => s.id)])); }
  now() { return { t: this.t, phase: this.phase, ahead: this.tape ? this.ahead() : null, sides: (this.fighters ?? []).map((f, k) => ({ name: f.name, colour: f.mark, lost: f.built.states.filter((s) => s.gone).map((s) => s.id), count: this.counted?.[k]?.n ?? 0 })) }; }

  strike(e, quiet) {
    const f = this.fighters[e.on], struck = f?.built.byId.get(e.item), other = this.fighters[e.by], tool = other?.built.byId.get(e.with);
    if (f?.cab && e.at) f.cab.struck(_v.fromArray(e.at), e.J ?? 0, e.dir ? _w.fromArray(e.dir) : null);
    if (quiet) return;                                      // its marks are made by fight/traces.js, in the order of the tape
    const { felt } = this, solid = felt && e.by != null && e.by !== e.on && e.J >= felt ? 1 + Math.log2(e.J / felt) : 0; this.tremor.strike(e, felt);
    const facts = this.motion(e, struck, tool), fx = this.effects, power = Math.min(1.4, (this.big ? 0 : (e.Ns ?? 0) / 40) + Math.sqrt(e.J) / 60); fx.now = e.t;      // half a tonne that only leans on something has a lot of push
    fx.hit(e, struck?.spec, tool?.spec, facts); this.grinder.strike(e, facts); this.blows.set(`${e.on}:${e.item}`, { e, ...facts });
    if (solid) this.lens.flash = Math.max(this.lens.flash, Math.min(0.34, 0.10 + 0.06 * solid));                // between two mechs the light jumps with every blow that counts
    if (e.sparks && power > 0.5) this.lens.flash = Math.max(this.lens.flash, 0.16 * power);
    if (power > 0.3) for (const who of new Set([f, other])) if (who && who.at.z < who.tall + 0.1) fx.shudder(who.at, who.size, power * (who === f ? 1 : 0.7));       // whoever stands on the floor shakes the dust off it
    fx.now = this.t;
    if (solid > 1.8) this.room.cheer(clamp(0.16 * solid, 0.25, 0.9)); else if (!felt && e.J > 260) this.room.cheer(clamp((e.J - 200) / 1500, 0.15, 1));
  }

  // Something inside a part broke, often behind a cover: splinters of it, and what comes out of a cell, a wire or a hose
  inside(f, e) {
    const s = f?.built.byId.get(e.item), fx = this.effects; if (!s) return; const at = e.at ? new Vector3().fromArray(e.at) : f.itemAt(e.item, new Vector3());
    if (/dent|bent/.test(e.how)) { fx.puff(at, { thick: 0.12, to: 0.12, life: 0.5 }); return; }
    fx.shards(s.spec, at, UP, 0.6, 7); fx.puff(at, { thick: /holed|leaks/.test(e.how) ? 0.3 : 0.16, to: /holed|leaks/.test(e.how) ? 0.26 : 0.16, life: 0.8 });
    if (/battery|esc|receiver|pdb|bec|switch|fuse|electric|motor/.test(s.spec.kind ?? '') && /holed|cut|cracked/.test(e.how)) fx.arc(at, false);
  }

  // J from which a blow counts between two mechs, the referee's own number. 0: no mechs, there LANDED says it
  get felt() {
    if (this.counts?.of !== this.fighters) this.counts = { of: this.fighters, felt: this.stage?.kind === 'mech' || this.director?.kind === 'mech' ? blowOf(Math.min(...this.fighters.map((f) => f.model.mass || 13.6))) : 0 };
    return this.counts.felt;
  }

  // How the tooth that struck was moving: which way, how fast, and what it turns about
  motion(e, struck, tool) {
    const at = _v.fromArray(e.at), way = new Vector3().fromArray(e.dir ?? [0, 0, 1]), own = tool ? [e.by, tool] : struck ? [e.on, struck] : null; if (!own) return { way, axis: null, tip: 0 };
    const [side, item] = own, f = this.fighters[side], link = f.links[item.spec.link ?? 0], spins = link?.type === 'spin' && !link.wheel, v = this.traces.velocity(side, item.id, at, e.t, _w), tip = v.length();
    if (e.how !== 'bite' && e.how !== 'skid' && tip > 1.5) way.copy(v).normalize();      // of a slide the tape knows where it was pushed, not where it went
    return { way, tip, axis: spins ? new Vector3().fromArray(link.axis ?? [0, 1, 0]).transformDirection(f.built.linkNodes[link.parent ?? 0].matrixWorld) : null };
  }

  // What a cut took away flies off the way the tooth went
  cutAway(f, e, spec) { const b = this.blows.get(`${e.side}:${e.item}`), at = b && e.t - b.e.t < 0.05 ? _v.fromArray(b.e.at) : f.itemAt(e.item, _v); this.effects.shards(spec, at, _u.copy(b?.way ?? _w.set(0, 0, 1)).setZ(Math.max(0.15, b?.way.z ?? 1)).normalize(), e.lost, 3 + Math.min(9, Math.sqrt(b?.e.J ?? 60) * 0.25)); }

  comeOff(f, e, quiet) {
    const { built } = f; let node = null, carried = new Set();
    if (e.body && /^d/.test(e.body)) {
      node = f.piece(e.body); const out = f.out; if (this.tape.pose(e.body, Math.max(this.t, e.t), out)) { node.position.set(out[0], out[1], out[2]); node.quaternion.set(out[3], out[4], out[5], out[6]); }
      // a rotor that leaves together with its bearings keeps turning on the piece that carries it
      f.links.forEach((l, k) => { if (l.type !== 'spin') return; const own = built.states.filter((s) => s.spec.link === k && !s.gone); if (own.length && own.every((s) => e.items.includes(s.id)) && this.tape.has('spin', `${f.side}:${l.id}`, e.t + 0.55)) { node.add(built.linkNodes[k]); carried.add(k); } });
    } else if (!e.body) for (const id of e.items) { const s = built.byId.get(id); if (s) s.node.visible = false; }
    const own = f.links.findIndex((l) => `${f.side}:${l.id}` === e.body); if (own > 0) f.loose.add(own);         // a whole link came off its joint and keeps its name
    const lost = built.detach(e.items, node, carried); f.shape(); if (quiet) return;
    const places = lost.slice(0, 24).map((b) => ({ at: f.placeOf(b.at, b.item), d: Number(/[\d.]+/.exec(b.size ?? 'M5')?.[0] ?? 5) }));
    const first = e.items[0] ?? f.model.items.find((i) => i.link === own)?.id, at = f.itemAt(first, new Vector3());
    this.effects.bolts(places, _w.set(0, 0, 0.8).add(_v.subVectors(at, f.at)).normalize());
    this.effects.puff(at, { colour: '#8b8a88', thick: 0.2, to: 0.3, life: 0.9 }); this.room.cheer(0.75);
  }

  wireGoes(f, e, quiet) {
    const wire = f.built.dropWire(e.id, e.at, e.why); if (!wire || quiet) return;
    if (wire.spec.kind !== 'hose') { f.live.push({ wire, t: e.t, until: e.t + (wire.spec.kind === 'power' ? 2.2 : 0.5), next: e.t }); this.effects.arc(f.placeOf(e.at ?? wire.spec.path[0]), wire.spec.kind === 'power'); }
    else f.leaks.push({ wire, t: e.t });
  }

  driveGoes(f, e, quiet) {
    if (!/snapped|thrown|broke/.test(e.why ?? '')) return;
    f.built.breakRope(e.id); const loop = f.built.breakLoop(e.id); if (!loop || quiet) return;
    const node = f.built.linkNodes[loop.link?.parent ?? 0] ?? f.group; node.updateWorldMatrix(true, false);
    const speed = (f.spins.find((s) => s.link === loop.link)?.speed ?? 0) * loop.radius * loop.sign, step = Math.max(1, Math.floor(loop.spec.path.length / 60));
    this.effects.throwLoop({ points: loop.spec.path.filter((_, k) => k % step === 0).map((p) => new Vector3().fromArray(p).multiplyScalar(0.001).applyMatrix4(node.matrixWorld)), speed, chain: loop.spec.type === 'chain', width: loop.spec.width, up: loop.axis.clone().transformDirection(node.matrixWorld) });
  }

  // Gas leaves at the exhaust of the valve, and out of both ends of a torn hose
  vent(f, e) {
    const link = f.links.find((l) => l.id === e.link), ram = f.model.drives?.find((d) => d.type === 'ram' && d.to === e.link), valve = f.model.items.find((i) => i.kind === 'valve' && (!ram || f.model.wires.some((w) => [w.from, w.to].some((p) => p?.startsWith(`${i.id}.`)) && [w.from, w.to].some((p) => p?.startsWith(`${ram.from}.`))))) ?? f.model.items.find((i) => i.kind === 'valve');
    const at = valve && !f.gone.has(valve.id) ? f.itemAt(valve.id, new Vector3()) : f.placeOf(link?.at ?? [0, 0, 0]); this.effects.jet(at, _w.set(0, 0, 1).applyQuaternion(f.group.quaternion).setZ(0.8).normalize());
  }

  // things that go on for a while: smoke, fire, live ends, tyres
  smoulder(dt) {
    if (!(dt > 0)) return; const { effects: fx, t } = this;
    this.burning.step(dt); this.grinder.step(dt);
    for (const f of this.fighters) {
      f.leaks = f.leaks.filter((l) => {                       // a torn hose hisses until the bottle is shut off or empty
        const age = t - l.t; if (age < 0 || age > 3) return false; const tips = l.wire.tips(), tip = tips[Math.floor(Math.random() * tips.length)];
        if (tip && Math.random() < dt * 34 * (1 - age / 3)) fx.jet(_v.copy(tip).applyMatrix4(f.group.matrixWorld), _w.set(Math.random() - 0.5, Math.random() - 0.5, 0.7).normalize(), 0.35); return true;
      });
      f.live = f.live.filter((l) => { if (t > l.until) return false; if (t >= l.next) { l.next = t + 0.05 + Math.random() * 0.4; const tip = l.wire.tips()[Math.floor(Math.random() * 2)]; if (tip) fx.arc(_v.copy(tip).applyMatrix4(f.group.matrixWorld), false); } return true; });
    }
  }
}
