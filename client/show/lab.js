// The page for trying the pilots out: /pilot.html
//   ?view=wide | a | b | behind-a | …      where the camera stands (VIEWS)    ?at=12.4   that second, and it stands still    ?who=Wick,Ada    ?hold=1
//   ?tape=/strip/tape/fight.json           two real mechs out of a recording instead of the two stand-ins (taped.js)
//   ?sheet=down | up | off                 everybody's head in a headset, for its fit     ?cost=1   how long the pilots take
// lab.go(t, view)    that second as a finished picture (tools/shot.mjs)
import { Color, HemisphereLight, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { Crew } from '../crew/index.js';
import { bringSkin } from '../crew/figure.js';
import { calm } from '../crew/calm.js';
import { readPacked } from '../house/packed.js';
import { AGENTS } from '../house/agents.js';
import { Picture } from '../look-lab/picture.js';
import { HallLight } from './hall-light.js';
import { check, cost, odd } from './measure.js';
import { Pilot } from './pilot.js';
import { FLOOR, Machine, MARK, Ring } from './ring.js';
import { Sparring } from './sparring.js';
import { strips } from './strip.js';
import { Taped, TapedMachine } from './taped.js';

const ask = new URLSearchParams(location.search), V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const LOOKS = Object.fromEntries(AGENTS.map((a) => [a.name, a.look])), OWN = Object.fromEntries(AGENTS.map((a) => [a.name, a.own]));
Object.assign(OWN, { Fig: '#6d3f56', Pip: '#7ba4b6' });
// Somebody of the house by name, or anybody: cat.glasses.tophat, bean:1.3x0.8 (how tall, how wide)
const lookOf = (name) => LOOKS[name] ?? (([body, ...wear]) => { const [b, size] = body.split(':'), [tall, wide] = (size ?? '1x1').split('x').map(Number); return { body: b, tall, wide, wear }; })(name.replace(/(\d)\.(\d)/g, '$1,$2').split('.').map((x) => x.replace(/,/g, '.')));

// Where a camera stands. o: 0 for the one on the left, 1 for the one on the right. Everything looks at where they really are
const pilot = (l, o) => l.pilots[o].figure.pos.clone(), mech = (l, o) => l.spar[o ? 'b' : 'a'].doll.p.chest.clone().add(V(0, 0, FLOOR)), to = (o) => (o ? 1 : -1);
// pilot and mech side by side, both going the same way: as wide as it takes to have the two in it
const beside = (o) => (l) => {
  const p = pilot(l, o), m = mech(l, o), from = V(to(o) * 1.95, -3.1, 1.32), a = Math.atan2(p.x + to(o) * 0.30 - from.x, p.y - from.y), b = Math.atan2(m.x - to(o) * 0.55 - from.x, m.y - from.y), mid = (a + b) / 2, half = Math.abs(a - b) / 2 + 0.05;
  const low = Math.min(p.z - 0.25, 0.98); return { from, at: V(from.x + Math.sin(mid) * 3, from.y + Math.cos(mid) * 3, Math.max(0.72, low + 0.02)), fov: Math.max(24, 2 * Math.atan(Math.tan(half) / l.camera.aspect) * 180 / Math.PI), on: p, f: 6.5 };
};
const over = (o) => (l) => { const p = pilot(l, o), m = mech(l, o); return { from: V(to(o) * 3.42, -1.02, 1.56), at: V((p.x + m.x) / 2 - to(o) * 0.05, (p.y + m.y) / 2 + 0.02, 0.98), fov: 35, on: p, f: 3.4 }; };
const face = (o) => (l) => {                                    // from half in front of wherever it looks, on the side of the hall
  const p = pilot(l, o), who = l.pilots[o], h = who.hands, low = p.z < 0.7, w = low ? who.base : who.figure.yaw, sides = [0.72, -0.72].map((a) => V(Math.cos(w + a), Math.sin(w + a), 0)), way = sides[0].y < sides[1].y ? sides[0] : sides[1];
  return { from: p.clone().addScaledVector(way, 1.28).setZ(low ? 0.74 : p.z + 0.06), at: p.clone().lerp(h.R.at, 0.16).lerp(h.L.at, 0.16).add(V(0, 0, 0.01)), fov: 34, on: p.clone().addScaledVector(way, 0.15), f: 5.6 };
};
const front = (o) => (l) => { const p = pilot(l, o), m = mech(l, o); return { from: V(m.x - to(o) * 1.15, m.y - 1.35, 0.98), at: V((m.x * 1.4 + p.x * 0.6) / 2, (m.y + p.y) / 2, 0.98), fov: 38, on: m, f: 5 }; };
export const VIEWS = {
  wide: (l) => ({ from: V(0.1, -9.2, 1.75), at: V(0, 0, 1.02), fov: 20.5, on: l.mid(), f: 13 }),
  a: beside(0), b: beside(1), 'over-a': over(0), 'over-b': over(1), 'face-a': face(0), 'face-b': face(1), 'front-a': front(0), 'front-b': front(1),
};

class Lab {
  constructor() {
    const canvas = document.querySelector('#stage'), renderer = this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false;
    this.scene = new Scene(); this.camera = new PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 40); this.camera.up.set(0, 0, 1);
    this.clock = 0; this.sharp = V(0, 0, 1); this.view = ask.get('view') ?? 'wide';
  }

  async start() {
    const { renderer, scene, camera } = this, sheet = ask.get('sheet'), names = this.names = (ask.get('who') ?? 'Wick,Ada').split(',');
    const colours = [0, 1].map((i) => calm(OWN[names[i]] ?? '#c8402a'));
    this.light = new HallLight();
    this.picture = new Picture(renderer, scene, camera, this.light); Object.assign(this.picture, { air: 0, exposure: 0.92, glow: 0.05, aperture: 8, corners: 0.8, grain: 0.016 });
    this.ring = new Ring(renderer, scene, colours); this.light.sun = this.ring.key; this.picture.hidden.push(...this.ring.hidden);
    this.crew = new Crew(scene, { renderer, camera, key: this.ring.key, host: document.querySelector('#talk'), room: this.light, fidgets: false, ownLamp: true, into: () => this.picture.targets.main });
    this.picture.posed = () => this.crew.posed();
    addEventListener('resize', () => this.resize()); this.resize();
    if (sheet) await this.sheet(sheet, names); else await this.fight(names, colours);
    this.light.adopt(scene); this.crew.lights();
    this.crew.update(1 / 60);
    renderer.setRenderTarget(this.picture.targets.main); const done = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null);
    await Promise.all([done, this.picture.prepare()]);
  }

  resize() { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.picture.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 1.5)); this.picture.fresh = true; }

  async bring(name) {
    if (!LOOKS[name]) return;
    await readPacked(`/look/bodies/${name}.bin`).then(({ key, groups: { fine, rough }, more }) => bringSkin(key, { fine: { ...fine, ...more.fine }, rough: { ...rough, ...more.rough } })).catch((e) => console.warn(e.message));
  }

  async fight(names, colours) {
    await Promise.all(names.map((n) => this.bring(n)));
    const tape = ask.get('tape'), onEvent = (side, e) => this.told(side, e);
    this.spar = tape ? await Taped.read(tape, { onEvent }) : new Sparring({ onEvent });
    this.pilots = names.slice(0, 2).map((name, i) => {
      const x = i ? MARK : -MARK, w = this.crew.add({ name, look: lookOf(name), home: [x, 0, 1.1], face: [0, 0, 1.1] });
      return new Pilot(w, { mech: tape ? this.spar.facts[i] : this.spar.facts, mark: [x, 0, 0.02], colour: colours[i], yaw: i ? Math.PI : 0, clear: 0.71 });
    });
    await Promise.all(this.pilots.map((p) => p.ready));
    this.machines = [0, 1].map((k) => (tape ? new TapedMachine(this.ring.group, this.spar, k, colours[k]) : new Machine(this.ring.group, this.spar[k ? 'b' : 'a'].doll, colours[k])));
    this.machines.forEach((m) => { m.group.position.z = FLOOR; });
    const [a, b] = this.pilots; a.mood('stare', { at: b.figure.pos }); b.mood('stare', { at: a.figure.pos });
    for (const p of this.pilots) { p.act = null; p.up = 1; p.wearing = 'up'; p.own = 1; }
  }

  told(side, e) {
    const list = side === 'both' ? this.pilots : [this.pilots[side === 'a' ? 0 : 1]];
    for (const p of list) if (e.e === 'mood') { const other = this.pilots[this.pilots[0] === p ? 1 : 0], i = this.pilots.indexOf(p); p.mood(e.name, { at: e.name === 'won' ? null : e.name === 'lost' ? this.spar[i ? 'b' : 'a'].doll.p.chest.clone().setZ(0.35) : e.name === 'fight' ? null : other.figure.pos }); if (e.name === 'won') p.on = V(0.3 * (i ? 1 : -1), -6, 1.2); } else p.event(e);
  }

  mid() { const a = this.spar.a.doll.p.chest, b = this.spar.b.doll.p.chest; return V((a.x + b.x) / 2, (a.y + b.y) / 2, 1.0); }

  step(dt) {
    this.clock += dt;
    if (this.spar) {
      this.spar.step(dt);
      this.pilots.forEach((p, i) => p.command(this.spar[i === 1 ? 'b' : 'a'].pose, this.spar.t));
      if (this.spar.trunk) this.pilots.forEach((p, i) => p.leans(this.spar.trunk(i === 1 ? 1 : 0)));      // a real tape says nothing of falls: the pilot sees it by the trunk
      for (const m of this.machines) m.update();
    }
    this.crew.update(dt);
    if (this.spar && !this.free) this.stand();
  }

  stand() { const v = (VIEWS[this.view] ?? VIEWS.wide)(this), { camera } = this; camera.fov = v.fov; camera.position.copy(v.from); camera.lookAt(v.at); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); this.sharp.copy(v.on); this.picture.on = this.sharp; this.picture.aperture = v.f; }

  draw() { this.renderer.shadowMap.needsUpdate = true; this.picture.rooms = [{ shift: [0, 0], prepare: () => { this.renderer.shadowMap.needsUpdate = true; } }]; this.picture.render(this.clock); }

  // to that second of the fight; the last quarter second is drawn as it goes by
  async go(t, view = this.view, o = {}) {
    this.view = view; this.free = Boolean(o.from);
    if (o.from) { this.camera.fov = o.fov ?? 36; this.camera.position.set(...o.from); this.camera.lookAt(...o.at); this.camera.updateProjectionMatrix(); this.sharp.set(...(o.on ?? o.at)); this.picture.on = this.sharp; this.picture.aperture = o.f ?? 5; }
    const fps = 60, n = Math.max(0, Math.round((t - this.clock) * fps));
    for (let i = 0; i < n; i++) { this.step(1 / fps); if (i >= n - 8) this.draw(); if (i % 60 === 59) await new Promise((r) => setTimeout(r, 0)); }
    this.camera.updateMatrixWorld(); this.picture.focus = Math.max(0.05, -this.sharp.clone().applyMatrix4(this.camera.matrixWorldInverse).z);
    for (let i = 0; i < 10; i++) this.draw();
    return this.facts();
  }

  check(seconds) { return check(this, seconds); }
  cost(pictures) { return cost(this, pictures); }
  odd() { return odd(this); }
  strips(o) { return strips(this, o); }
  lookOf(name) { return lookOf(name); }
  // how deep every headset came out, and why
  fits() { const r = (x) => Math.round(x * 100) / 100; return this.pilots.map((p, i) => { const { fit: f, rest, high, shift } = p.headset, flat = [...rest].sort((a, b) => a - b); return [this.names[i], { w: r(f.w), h: r(f.h), R: r(f.R), front: r(f.front), rest: [r(flat[0]), r(flat[flat.length >> 1]), r(flat.at(-1))], eye: f.eyeD.slice(0, 2).map(r), s: r(f.eyes[0].s), up: r(high), shift: shift.map(r) }]; }); }

  facts() {
    if (!this.pilots) return {};
    const n = (x) => +x.toFixed(3);
    return { t: n(this.spar.t), log: this.spar.log, pilots: this.pilots.map((p) => ({ at: p.figure.pos.toArray().map(n), yaw: n(p.figure.yaw), up: p.up, off: p.headset.off, noise: n(p.noise), hands: ['R', 'L'].map((s) => p.hands[s].at.toArray().map(n)) })) };
  }

  // Heads in a grid, one body beside the other. sheetTo(state, turn) shows them another way without loading anything again
  async sheet(state, names) {
    this.ring.group.visible = false; this.scene.background = new Color('#8fa8a0'); this.scene.add(this.fill = new HemisphereLight('#fff4e4', '#7b6a5c', 0.9));
    const cols = Number(ask.get('cols') ?? 6), rows = Math.ceil(names.length / cols), gapX = 0.86, gapZ = 0.80;
    this.pilots = []; this.names = names;
    await Promise.all(names.map((n) => this.bring(n)));
    for (const [i, name] of names.entries()) {
      const x = ((i % cols) - (cols - 1) / 2) * gapX, z = 1.1 + ((rows - 1) / 2 - Math.floor(i / cols)) * gapZ, look = lookOf(name);
      const w = this.crew.add({ name, look, home: [x, 0, z], face: [x, -1, z] });
      this.pilots.push(new Pilot(w, { mark: [x, 0, z - 1.08], yaw: -Math.PI / 2, clear: 9, colour: OWN[name] ? calm(OWN[name]) : null }));
    }
    await Promise.all(this.pilots.map((p) => p.ready));
    this.free = true; this.camera.fov = 24; const far = Math.max(rows * gapZ, cols * gapX / this.camera.aspect) / 2 / Math.tan(12 * Math.PI / 180) * 1.04;
    this.camera.position.set(0, -far, 1.32); this.camera.lookAt(0, 0, 1.10); this.camera.updateProjectionMatrix(); this.picture.on = V(0, 0, 1.1); this.picture.aperture = 99;
    for (const s of this.ring.spots) s.intensity = 0; this.ring.key.position.set(-1.6, -4.5, 4);
    await this.sheetTo(state, Number(ask.get('turn') ?? 0.5), false);
  }

  async sheetTo(state, turn = 0.5, draws = true) {
    for (const p of this.pilots) {
      const yaw = -Math.PI / 2 + turn, on = p.mark.clone().add(V(Math.cos(yaw) * 2, Math.sin(yaw) * 2, 1.08));
      p.mood({ down: 'fight', up: 'stare', off: 'lost', won: 'won' }[state] ?? 'break', { at: on }); if (state === 'down') p.on = null;
      p.pose = { yaw, hands: { handL: [0.37, 0.10, 1.40], handR: [0.25, -0.13, 1.40] } }; p.body.x[7] = p.yaw = yaw; p.mechYaw = null; p.away = 0;
    }
    if (!draws) return;
    for (let i = 0; i < 150; i++) this.step(1 / 60);
    for (let i = 0; i < 12; i++) { this.step(1 / 240); this.draw(); }
  }
}

const lab = globalThis.lab = new Lab();
lab.start().then(async () => {
  const at = ask.get('at');
  if (at !== null) { await lab.go(Number(at)); document.body.classList.add('ready'); return; }
  if (ask.has('sheet')) { await lab.sheetTo(ask.get('sheet'), Number(ask.get('turn') ?? 0.5)); document.body.classList.add('ready'); return; }
  document.body.classList.add('ready');
  if (ask.has('hold')) return;
  let last = performance.now();
  const frame = (now) => { const dt = clamp((now - last) / 1000, 0, 0.05); last = now; if (lab.held) return; lab.step(dt); lab.draw(); if (lab.spar.t > 35) location.reload(); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  addEventListener('keydown', (e) => { const list = Object.keys(VIEWS), k = Number(e.key) - 1; if (list[k]) lab.view = list[k]; });
}).catch((e) => { console.error(e.stack ?? e); document.body.dataset.error = e.message; document.body.classList.add('ready'); });
