// Who stands beside its machine, outside the glass, or inside the cab. EVENT.
//
//   people(stage, match, { crew, pilot })  → [{ side, place, ride(up), along(behind), edge(), show(on), cropped(view), talk(on, text), look(at), mood(name), eye(out), step(real), dispose() }]
//
// crew: the page's characters (client/crew/index.js). Without it there is a plain figure in the colour of the agent, about as large. pilot: client/show/pilot.js.
// place: 'lift'  the builder of a small battle bot: comes down behind the machine, goes up again before the bell and watches through the glass
//        'square' the builder of a large one: comes in through the gate with it, stands beside it while they talk, and is outside again when it gets dark
//        'edge'  the pilot of a small mech: beside the box from the start
//        'cab'   the pilot of a large mech, on the seat of model.cab { link, seat: [mm in the frame of that link] }
// A house machine has nobody.
// Whoever wants them in the picture finds them as stage.people[side] and, when they drive, as stage.pilots[side].
//
// standIn('mech', { tall, colour }) → { node, tall, feet: [Object3D], seat: Vector3 }: grey boxes of the right height, to choose lenses with. Never in a real
// match, only in the lab.
import { CabPilot } from './cab.js';
import { Moves, bodyOf } from './pilot.js';
import { BoxGeometry, CapsuleGeometry, Group, Mesh, MeshPhysicalMaterial, SphereGeometry, Vector3 } from 'three';

const BESIDE = [3.02, 0.10, 0.34];             // m from the middle of the box, and over the plate of the lift: right behind the machine, so that they can be left out of a picture of it
const ASIDE = -1.3;                            // m, towards the side from which the evening is seen
const CLEAR = 0.18;                            // m further out than the mark, which is 0.62 m from the glass: the arm of a pilot needs 0.75, or a straight goes through the pane
const HIGH = 1.5;                              // m over the hall floor: the gloves hang 0.2 to 0.4 m under the middle of a pilot, and the rail of the box is 1.07 m high there
const HIGHER = 2.1;                           // the same for whoever drives a large one from beside the yard: its kerb is 1.2 m high
const WITH = [9.0, -1.6, 1.1];                 // m, in the yard: behind the shoulder of the machine, on the side from which one sees it
const EYE_LAYER = 6;                           // where the crew draws eyes and mouths, so that no shadow and no mirror has them
const EYES = { small: 1.02, large: 1.8 };      // m over the hall floor, outside the glass. The kerb of the yard is 1.2 m high
const LOUDER = 9;                              // dB. Beside a fight the voices of the crew are turned down by that much (sound/desk.js); here they are what one listens to
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

export function people(stage, match, { crew: cast = null, Crew = cast, pilot: driver = null, Pilot = driver } = {}) {
  const crew = Crew ? crewFor(stage, Crew) : null, kind = `${match.kind} ${match.size}`, usual = { 'bot small': 'lift', 'bot large': 'square', 'mech large': 'cab' }[kind] ?? 'edge';
  const all = match.sides.flatMap((side, k) => {
    const place = usual === 'cab' && !stage.fighters[k].model.cab ? 'edge' : usual;              // whoever has built no cab stands beside the box
    if (side.house && !side.by && place !== 'cab') return [];                                      // but nobody leaves a cab empty: a machine of the house is driven by somebody of the house
    const p = new Person(stage, k, { place, crew, who: side });
    // a large one without a seat is driven from the edge as well
    if (Pilot && crew && match.kind === 'mech' && place === 'edge') p.drives(new Pilot(p.worker, { mech: bodyOf(stage.fighters[k].model), mark: p.ground(), high: match.size === 'large' ? HIGHER : HIGH, yaw: k ? Math.PI : 0, colour: side.colour }));
    if (place === 'cab' && crew && stage.fighters[k].cab) p.drives(new CabPilot(p.worker, stage.fighters[k].cab));      // buckled up, a glove on each lever
    return [p];
  });
  if (all[0]) all[0].leads = crew;
  stage.people = [0, 1].map((k) => all.find((p) => p.side === k) ?? null);
  stage.pilots = stage.people.map((p) => p?.pilot ?? (match.kind === 'mech' ? p : null));
  return all;
}

// They are lit by the lamps of the box like the machines beside them. A `room` of the workshop would bring its own light with it, so this one brings nothing
const CLEAN = () => ({ seen: new WeakSet(), install() {} });

function crewFor(stage, Crew) {
  stage.eyes?.enable(EYE_LAYER);
  const host = document.createElement('div');                      // nobody has a speech balloon here: the words stand over the picture (words.js)
  return new Crew(stage.scene, { renderer: stage.renderer, camera: stage.camera, key: stage.key, host, room: CLEAN(), fidgets: false, ownLamp: false, into: stage.into });
}

class Person {
  constructor(stage, side, { place, crew, who }) {
    Object.assign(this, { stage, side, place, crew, who, talking: false, route: [], watched: null, shown: true });
    const at = this.lift(stage.place.lid + 0.5);
    if (crew) {
      this.worker = crew.add({ name: who.by ?? who.name, look: who.avatar ?? null, home: at.toArray(), face: [0, 0, at.z] });
      this.ready = this.worker.ready;
      this.look(stage.fighters[side].at);
    } else {
      this.node = plain(who.colour);
      this.node.position.copy(at);
      this.node.rotation.z = side ? Math.PI : 0;
      stage.scene.add(this.node);
    }
  }

  drives(pilot) { this.pilot = pilot; }
  get at() { return this.worker ? this.worker.figure.pos : this.node.position; }
  lift(up) { const x = this.side ? 1 : -1, s = this.stage.place.size / 7; return V(x * BESIDE[0] * s, BESIDE[1] * s, up + BESIDE[2]); }
  // A pilot has their machine before them for the whole evening: a step to the side, or a mech twice their size would hide them in every picture of the two
  ground() {
    const [x, y, floor] = this.stage.place.mark(this.side);
    return this.place === 'edge' && this.stage.place.size < 10 ? [x + (this.side ? CLEAR : -CLEAR), y + ASIDE, floor] : [x, y, floor];
  }
  mark() { const [x, y, floor] = this.ground(); return V(x, y, floor + EYES[this.stage.place.size > 10 ? 'large' : 'small']); }

  // On the plate of the lift, `up` m over the floor of the box. Everything of them goes with it at once
  ride(up) {
    this.route = [];
    const to = this.lift(up);
    if (!this.worker) { this.node.position.copy(to); return; }
    if (this.worker.home.distanceTo(to) > 1) this.goes(to); else this.shift(V(0, 0, to.z - this.worker.home.z));
  }

  // Beside a machine that drives in, `behind` m before both have arrived
  along(behind) {
    const x = this.side ? 1 : -1, most = this.side ? this.stage.place.size / 2 - 0.7 : Infinity;          // there is only one gate, and it is on the side of A
    this.goes(V(x * Math.min(most, WITH[0] + behind), WITH[1], WITH[2]));
  }

  // There at once, hands and all: gloves find their own way and would stay behind
  goes(to, towards = V(0, 0, to.z)) {
    this.route = [];
    if (!this.worker) { this.node.position.copy(to); return; }
    this.shift(to.clone().sub(this.at));
    this.worker.home.copy(to);
    this.worker.figure.put(to, towards);
  }

  shift(way) {
    const { figure, lanes, home } = this.worker, points = new Set([home, figure.pos, figure.goal]);
    for (const lane of lanes) for (const { p, g, sp } of lane.pair.hands) points.add(p).add(g).add(sp);
    for (const p of points) p?.add(way);
  }

  // Outside the glass. Whoever is still over the lid comes down outside: out past the wall first, then down
  edge() {
    if (this.place === 'cab') return;
    const to = this.mark(), { lid } = this.stage.place, high = this.at.z > lid - 0.3 && this.place === 'lift';
    if (high && this.worker) { this.route = [V(to.x, this.at.y, lid + 0.55), to]; this.next(); return; }
    if (!this.worker || this.at.distanceTo(to) > 0.3) { this.goes(to); return; }
    this.route = [];
    this.worker.home.copy(to);
  }

  next() { if (this.route.length) this.worker.home.copy(this.route.shift()); }

  show(on) {
    if (this.node) this.node.visible = on;
    if (this.crew) this.crew.group.visible = on;               // one crew for both
  }

  // In a picture of the machine alone a hand at its edge, or an arm and half a belt of somebody big, is only strange: whose eyes are not in it
  // is not in it at all. Called after everybody has moved
  cropped(view) {
    this.viewed = view;
    if (!this.worker) return;
    const { group } = this.worker.figure, { x, y } = view?.name === 'face' ? this.eye().project(this.stage.camera) : { x: 0, y: 0 };
    group.visible = Math.abs(x) < 1 && Math.abs(y) < 1 && !this.pilot?.nobody && this.sewn !== false;
    if (group.visible) return;
    for (const { pair } of this.worker.lanes) for (const hand of pair.hands) hand.mesh.visible = false;
  }

  // On a busy computer a body is still being sewn when a replay already runs: until then nobody is there, and no gloves fly about by themselves
  get sewn() { const { figure } = this.worker ?? {}; return !(figure?.stage?.renderer && !figure.body); }

  // ---- what they do

  talk(on, text = '') {
    this.talking = on;
    if (!on || !this.worker) return;
    this.worker.do?.({ act: 'gesture', name: 'talk', seconds: Math.min(4, 0.8 + 0.055 * text.length) });
    this.voice = this.stage.sound.play('voice', { who: this.worker.name, look: this.worker.figure.look, text, louder: LOUDER, at: this.at.clone() }) ?? null;
  }

  // Where their eyes go while nothing else is asked of them
  look(at) { this.watched = at; if (this.worker) this.worker.look(at); }

  mood(name, now = false) {
    this.pilot?.mood({ closed: 'fight', dark: 'fight', fight: 'fight', break: 'break', won: 'won', lost: 'lost' }[name] ?? 'stare', name === 'lost' ? { at: this.stage.fighters[this.side]?.at?.toArray?.() } : { now });
    if (!this.worker) return;
    if (name === 'dark') { this.talking = false; this.worker.stop(); }
    if (name === 'fight') this.look(this.stage.fighters[this.side].at);
    if (this.pilot) return;
    if (name === 'won') this.worker.do({ act: 'cheer' });
    if (name === 'lost') this.worker.do({ act: 'sulk' });
  }

  eye(out = V()) { return out.copy(this.at).setZ(this.at.z + 0.06); }
  outline(out = []) { const { x, y, z } = this.at; for (const dx of [-0.24, 0.24]) for (const dy of [-0.24, 0.24]) for (const dz of [-0.2, 0.3]) out.push(V(x + dx, y + dy, z + dz)); return out; }

  step(real) {
    if (this.place === 'cab' && !this.pilot) this.sit();
    if (this.worker) {
      const { figure } = this.worker;
      if (this.talking) figure.talk = Math.max(figure.talk, this.voice?.loud ?? 0.7);
      if (this.route.length && this.at.distanceTo(this.worker.home) < 0.35) this.next();
      if (this.pilot) this.command();
      const { cab } = this.stage.fighters[this.side]; if (this.pilot?.sits && cab && this.pilot.cab !== cab) this.pilot.sits(cab);      // for a replay the machine is made a second time
    } else if (this.watched) this.node.rotation.z = Math.atan2(this.watched.y - this.at.y, this.watched.x - this.at.x);
    if (!this.leads) return;
    // the evening comes first in a picture and the machines after it: whoever sits in one would be where it was a picture ago, and the gloves beside the levers
    const last = this.stage.fighters.findLast((f) => f.cab)?.cab; if (!last) { this.leads.update(real); return; }
    last.then = () => { this.leads?.update(real); for (const p of this.stage.people) if (p?.place === 'cab') p.cropped(p.viewed); };
  }

  // Somebody's mech was hit. The tape has the blow as `Ns`, newton seconds, and which way it went in the box; the pilot wants the change of speed, seen from the mech
  hit(e) {
    if (!this.pilot || !e.Ns || (e.on !== this.side && e.by !== this.side)) return;
    const { model, quat } = this.stage.fighters[this.side], dv = e.Ns / (model.mass ?? 24);
    if (e.on !== this.side) { this.pilot.event({ e: 'land', dv }); return; }
    const ahead = V(1, 0, 0).applyQuaternion(quat), [x, y, z] = e.dir ?? [0, 0, 0], n = Math.hypot(ahead.x, ahead.y) || 1, [c, s] = [ahead.x / n, ahead.y / n];
    this.pilot.event({ e: 'hit', dv, dir: [c * x + s * y, c * y - s * x, z] });
  }

  // What its mech does at this second of the tape, and what the program asks of it. The pilot makes the same movement
  command() {
    const told = this.stage.tape.helm?.(this.side, this.stage.t), mech = this.stage.fighters[this.side];
    if (this.pilot.leans) this.moves ??= new Moves(this.stage.tape, this.side, mech.model);
    const pose = this.moves ? this.moves.at(this.stage.t, told?.pose) : told?.pose;
    if (pose) this.pilot.command(pose, this.stage.t, told);
    if (this.moves && !this.pilot.lean) { const q = this.moves.stood(); if (q) this.pilot.leans(q); }
    if (mech?.quat) this.pilot.leans?.(mech.quat);                       // the tape does not say that a mech has fallen: its pilot sees it by the trunk
  }

  sit() {
    const { built, model, quat } = this.stage.fighters[this.side], { cab } = model;
    const node = cab && built?.linkNodes?.[Math.max(0, model.links?.findIndex((l) => l.id === cab.link) ?? 0)];
    if (!node) return;
    const at = V().fromArray(cab.seat).multiplyScalar(0.001).applyMatrix4(node.matrixWorld);
    this.goes(at, V(1, 0, 0).applyQuaternion(quat).multiplyScalar(4).add(at));
    if (this.node) this.node.quaternion.copy(quat);
  }

  dispose() {
    this.pilot?.dispose?.();
    this.leads?.dispose();
    if (this.node) { this.node.removeFromParent(); this.node.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
  }
}

function plain(colour) {
  const g = new Group(), body = new Mesh(new CapsuleGeometry(0.15, 0.16, 8, 24), new MeshPhysicalMaterial({ color: colour, roughness: 0.55, clearcoat: 0.3 }));
  body.rotation.x = Math.PI / 2;
  g.add(body);
  for (const y of [-0.06, 0.06]) {
    const white = new Mesh(new SphereGeometry(0.045, 20, 14), new MeshPhysicalMaterial({ color: '#f4f1e6', roughness: 0.2 }));
    const dot = new Mesh(new SphereGeometry(0.022, 16, 12), new MeshPhysicalMaterial({ color: '#15171f', roughness: 0.2 }));
    white.position.set(0.125, y, 0.07);
    dot.position.set(0.163, y, 0.055);
    g.add(white, dot);
  }
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return g;
}

// ---- only for the lab

const FRAME = [                                                    // size and place of every box, m, for a machine 3.6 m tall. s: both sides
  ['steel', [0.95, 0.5, 0.14], [0.1, 0.55, 0.07], 'foot'], ['steel', [0.2, 0.2, 0.85], [0.06, 0.55, 0.52], 's'], ['paint', [0.3, 0.26, 0.26], [0.08, 0.55, 0.98], 's'],
  ['steel', [0.24, 0.24, 0.72], [-0.02, 0.52, 1.42], 's'], ['steel', [0.09, 0.09, 0.8], [-0.22, 0.52, 0.95], 's'], ['paint', [0.36, 0.4, 0.36], [0.05, 0.98, 2.72], 's'],
  ['steel', [0.2, 0.2, 0.8], [0.12, 1.06, 2.22], 's'], ['steel', [0.95, 0.24, 0.24], [0.55, 1.06, 1.8], 's'], ['steel', [0.62, 1.0, 0.34], [0, 0, 1.86]],
  ['paint', [0.9, 1.25, 1.0], [0.02, 0, 2.5]], ['dark', [0.55, 0.95, 0.62], [-0.62, 0, 2.55]], ['steel', [0.05, 0.05, 0.75], [0.52, 0.17, 3.25], 's'],
  ['steel', [0.05, 0.05, 0.75], [0.52, 0.5, 3.25], 's'], ['steel', [0.95, 1.1, 0.06], [0.05, 0, 3.6]], ['dark', [0.06, 1.1, 0.75], [-0.42, 0, 3.25]],
];

export function standIn(what, { tall = 3.6, colour = '#d8a321' } = {}) {
  const node = new Group(), k = tall / 3.6, feet = [], look = {
    steel: new MeshPhysicalMaterial({ color: '#6b6e74', metalness: 1, roughness: 0.45 }), paint: new MeshPhysicalMaterial({ color: colour, roughness: 0.5, clearcoat: 0.3 }),
    dark: new MeshPhysicalMaterial({ color: '#1b1d22', roughness: 0.7 }),
  };
  for (const [stuff, size, [x, y, z], how] of FRAME) for (const s of how ? [-1, 1] : [1]) {
    const box = new Mesh(new BoxGeometry(...size.map((v) => v * k)), look[stuff]);
    box.position.set(x * k, y * s * k, z * k);
    box.castShadow = box.receiveShadow = true;
    node.add(box);
    if (how === 'foot') feet.push(box);
  }
  return { node, tall, feet, seat: new Vector3(0.15 * k, 0, 3.27 * k) };
}
