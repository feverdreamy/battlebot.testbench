// The crew: the people of the workshop. This is the only file anybody else has to import. README.md says how to use it.
//
//   const crew = new Crew(scene, { renderer, camera, key: sunOrSpot, host: elementOverThePicture });
//   const ada = crew.add({ name: 'Ada', look: { body: 'owl', color: 'teal', wear: ['goggles'] }, home: [0, .75, 1.2], face: [0, 0, 1], box: { at: [.6, .35, .92] } });
//   ada.do({ act: 'place', object: mesh, from: […], at: […] }).when('placed', () => { … });
//   every frame: crew.update(dt)
import { Group } from 'three';
import { Bubbles } from './bubble.js';
import { Effects } from './fx.js';
import { HandShadows } from './hands.js';
import { normalise, nudge, suiting } from './looks.js';
import { V } from './motion.js';
import { Stage } from './stage.js';
import { Worker } from './worker.js';
import './acts-bench.js';
import './acts-near.js';

export { ACTS } from './acts.js';
export { gripsFor } from './acts.js';
export { Assembly } from './assembly.js';
export { TOOLS, makeTool, screw } from './tools.js';
export * as looks from './looks.js';
export { Worker };

export class Crew {
  // into: () => the target a page draws its picture into, when that is not the canvas: shaders are made for one of the two
  // ownLamp: false when the hall has one lamp for the arcs of everybody; it then has to follow fx.lamp (a room of its own for each crew)
  // key: the light whose direction and shadow they share. host: the element speech balloons are put into (positioned, over the canvas)
  // room: the light of the workshop (look-lab/room-light.js); the crew then has its finish. plain: for weak computers. sound(name, { at, strength, worker }): told when something should be heard. on(event): every event of every act
  constructor(scene, { renderer = null, camera = null, key = null, host = null, plain = false, sound = null, on = null, fidgets = true, power = 1, room = null, ownLamp = true, into = null } = {}) {
    Object.assign(this, { scene, renderer, camera, plain, sound, on, fidgets, workers: [], benches: [], clear: [], space: null, time: 0, clock: 0 });
    this.group = new Group();
    this.group.name = 'crew';
    scene.add(this.group);
    // what stays on the bench when somebody goes away: the tool box, the tools at rest, drops of solder
    this.still = new Group();
    this.still.name = 'crew, what stays';
    scene.add(this.still);
    this.stage = new Stage(renderer, { power, room });
    Object.assign(this.stage, { scene, camera, plain });
    this.stage.follow(key);
    this.stage.into = into;
    this.fx = new Effects(this.stage, this.group, { still: this.still, ownLamp });
    this.fx.calm = Boolean(this.stage.room);
    this.shadows = new HandShadows(this.group);
    this.bubbles = new Bubbles(host);
    this.eye = camera ? V() : null;
    this.eyeUp = V(0, 0, 1);
    this.lights();
  }

  // Call it again when lamps with shadows were added to the scene
  lights(key = undefined) { if (key !== undefined) this.stage.follow(key); this.stage.castFrom(this.scene); }
  // Mirrors the hall itself in their eyes and glazes instead of a plain bright studio
  reflect(at = [0, 0, 1.4]) { this.group.visible = false; this.stage.reflect(this.scene, at); this.group.visible = true; }

  // Tells them where a bench is, so that nobody stands in it: { at: [x, y], size: [w, d], z, side }. side: [0, 1] when its owner always
  // stands on the side of +Y, as in a workshop of one's own; left out, they go round it as it suits them
  bench(spec) { this.benches.push(spec); return this; }
  benchFor(worker) { const p = worker.stance?.at ?? worker.figure.pos; return this.benches.find((b) => Math.abs(p.x - b.at[0]) < b.size[0] / 2 + 0.75 && Math.abs(p.y - b.at[1]) < b.size[1] / 2 + 0.75) ?? null; }
  // crew.space = new Space(assembly) (clear.js): hands and tools look for room between the parts that are already in their place
  // What nobody should stand in: { x, y, r }, usually the robot on the bench
  keepClear(...spots) { this.clear = spots; }

  // look: what it said about itself, or nothing: then one that suits its name. No two in the shop look alike
  add({ name = 'somebody', look = null, notes = null, ...rest } = {}) {
    const wanted = look ? normalise(look, { seed: name }) : { look: suiting(name), notes: [] }, moved = nudge(wanted.look, this.workers.map((w) => w.figure.look));
    const worker = new Worker(this, { name, look: moved.look, ...rest });
    worker.notes = [...wanted.notes, ...moved.changed];
    notes?.(worker.notes);
    this.workers.push(worker);
    return worker;
  }

  remove(worker) {
    const i = this.workers.indexOf(worker);
    if (i >= 0) this.workers.splice(i, 1);
    worker.dispose();
  }

  get(name) { return this.workers.find((w) => w.name === name) ?? null; }
  set speed(k) { for (const w of this.workers) w.speed = k; }
  get busy() { return this.workers.some((w) => w.busy); }

  update(dt) {
    dt = Math.min(0.1, Math.max(0, dt));
    this.time += dt;
    const { camera, stage } = this;
    if (camera) { this.eye.setFromMatrixPosition(camera.matrixWorld); this.eyeUp.set(0, 1, 0).transformDirection(camera.matrixWorld); stage.step(this.time, camera); }
    for (const worker of this.workers) worker.update(dt);
    this.elbowRoom(dt);
    this.fx.step(dt, this.time);
    this.shadows.draw(this.workers.flatMap((w) => w.lanes.map((l) => l.pair)));
    stage.settle(this.group); stage.settle(this.still);
    if (camera) this.bubbles.step(dt, camera); else this.bubbles.step(dt, null);
    // a page that draws into its own target (`into`) also draws its own shadows. Asked for here, three.js would draw them in the middle
    // of the picture
    if (!this.stage.into && this.renderer?.shadowMap && this.workers.length) this.renderer.shadowMap.needsUpdate = true;
  }

  // two bodies that meet on their way slide past each other
  elbowRoom(dt) {
    const list = this.workers.map((w) => w.figure);
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k], dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y, d = Math.hypot(dx, dy) || 1e-3, deep = 0.95 * (a.radius + b.radius) - d;
      if (deep <= 0) continue;
      const push = Math.min(deep * 0.5, deep * 6 * dt), x = dx / d, y = dy / d;
      a.pos.x += (x - y * 0.6) * push; a.pos.y += (y + x * 0.6) * push;      // a little sideways too, or they would stand nose to nose
      b.pos.x -= (x - y * 0.6) * push; b.pos.y -= (y + x * 0.6) * push;
    }
  }

  // the skins that move in their shaders, for whoever makes a picture of depths (look-lab/picture.js: posed)
  posed() {
    const skins = this.workers.map((w) => w.figure.body?.skin), hands = this.workers.flatMap((w) => w.lanes.flatMap((lane) => lane.pair.hands.map((hand) => hand.mesh)));
    return [...skins, ...hands].filter((mesh) => mesh?.visible && mesh.userData.depth);
  }

  dispose() {
    for (const worker of [...this.workers]) this.remove(worker);
    this.fx.dispose(); this.shadows.dispose(); this.bubbles.dispose(); this.stage.dispose();
    this.group.removeFromParent(); this.still.removeFromParent();
  }
}
