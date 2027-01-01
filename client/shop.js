// The shop: /shop.html. Four agents, each in a room of their own, and the store above them. What the page does, in order:
//   1. the bare room (3 files, 6 MB), dark: that is the first picture
//   2. the owner of the room one looks at, their robot and their shelf; the light goes on, and the close shot begins
//   3. the other rooms, one after the other, then the store
// ?at=home|bench|room|shelf|machines|lift|store  (without it: the close shot)   ?who=0..3   ?n=4 rooms   ?speed=2   ?sharp=1
// ?still stops after some pictures   ?measure times them   ?shine: for tools/set/shine.js
import { Group, NoToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { bringSkin } from './crew/figure.js';
import { AGENTS } from './house/agents.js';
import { Eye, placeOf } from './house/eye.js';
import { cutEdges, pits } from './house/frame.js';
import { studio } from './house/ground.js';
import { House } from './house/house.js';
import { readPacked } from './house/packed.js';
import { makePage } from './house/page.js';
import { W } from './house/plan.js';
import { Shade } from './house/shade.js';
import { Shadows } from './house/shadows.js';
import { namePlate } from './house/signs.js';
import { takeShine } from './house/take-shine.js';
import { Things, VIEWS } from './house/things.js';
import { Picture } from './look-lab/picture.js';
import { gridsOf, lightMap, RoomLight } from './look-lab/room-light.js';
import { makeSet } from './look-lab/set.js';
import { makeShelf } from './look-lab/shelf.js';
import { Maker } from './shop/maker.js';
import { Operator } from './shop/operator.js';
import { Stock } from './shop/store.js';

const ask = new URLSearchParams(location.search), started = performance.now(), times = { spent: {} };
const agents = AGENTS.slice(0, Number(ask.get('n') ?? AGENTS.length));
const cols = Math.min(2, agents.length), rows = Math.max(...agents.map((a) => a.row)) + 1;
const who = agents[Number(ask.get('who') ?? 0)] ?? agents[0];

const tick = (name) => { times[name] = Math.round(performance.now() - started); };
// kept as soon as there is a first picture
let ok; const drawn = Object.assign(new Promise((done) => { ok = done; }), { ok });
const breathe = () => new Promise((r) => setTimeout(r, 0));
const clamp01 = (x) => Math.min(1, Math.max(0, x));

async function json(url) {
  const { body, ok } = await fetch(url);
  if (!ok) throw new Error(`${url} is not there`);
  return new Response(url.endsWith('.gz') ? body.pipeThrough(new DecompressionStream('gzip')) : body).json();
}

// ------------------------------------------------------------------------------------------------ files

// a body that tools/bodies.mjs has made beforehand
function takeBody({ key, groups: { fine, rough }, more }) {
  const skin = { fine: { ...fine, ...more.fine }, rough: { ...rough, ...more.rough } };
  bringSkin(key, drawn.then(() => skin));
}

// Everything is asked for once, and early: it is on its way while the page does something else
const files = {
  robots: new Map(),
  robot(name) {
    if (!this.robots.has(name)) this.robots.set(name, json(`/look/robots/${name}.json.gz`));
    return this.robots.get(name);
  },
  bodies: new Map(),
  body(name) {
    if (!this.bodies.has(name)) this.bodies.set(name, readPacked(`/look/bodies/${name}.bin`).then(takeBody).catch((e) => console.warn(`${name} is made here: ${e.message}`)));
    return this.bodies.get(name);
  },
  start() {
    this.parts = json('/look/parts.json.gz'); this.shelves = json('/look/rooms.json'); this.robot(who.robot); this.body(who.name);
    this.room = Promise.all([
      readPacked('/look/room.set.bin'), readPacked('/look/room.light.bin'),
      ask.has('shine') ? null : readPacked('/look/room.shine.bin').catch(() => null),
    ]);
  },
  rest() {
    this.aisle = Promise.all([readPacked('/look/aisle.set.bin'), readPacked('/look/aisle.light.bin')]);
    for (const { robot, name } of agents) { this.robot(robot); this.body(name); }
  },
};

// ------------------------------------------------------------------------------------------------ the camera's lens

// Where the lens stands open and where it is nearly shut: [metres to what is sharp, f]
const STOPS = [[0.04, 64], [0.1, 30], [0.25, 13], [0.6, 10], [1.4, 12], [2.6, 14], [4.8, 22], [9, 60]];
function apertureAt(d) {
  const k = STOPS.findIndex(([m]) => m >= d);
  if (k === 0) return STOPS[0][1];
  if (k < 0) return STOPS.at(-1)[1];
  const [near, f0] = STOPS[k - 1], [far, f1] = STOPS[k];
  return f0 * (f1 / f0) ** (Math.log(d / near) / Math.log(far / near));
}

function setLens({ picture, eye, camera, house, page, sharp }) {
  const away = eye.away(eye.now.at), outside = clamp01(away / 7), shot = page.operator?.on ? page.operator : null;
  if (shot) sharp.copy(shot.focus);
  picture.on = sharp;
  picture.aperture = away > 9 ? 99 : (shot?.aperture ?? apertureAt(sharp.distanceTo(camera.position))) * (1 + 40 * eye.passing);
  picture.corners = 0.9 * clamp01((11 - away) / 4);
  // very near, bright metal fills the picture: the eye would close a little. And what stands even nearer must not be cut open
  const far = sharp.distanceTo(camera.position), near = clamp01(1 - far / 0.3);
  if (Math.abs(far / (eye.near ?? 1) - 1) > 0.02) { eye.near = far; eye.dirty = true; }
  picture.exposure = 0.63 + 0.07 * outside - 0.20 * near;
  picture.air = house.focus?.row >= rows ? 0 : 0.0024 * clamp01(1 - outside * 1.15);
  picture.airAt = house.focus?.shift ?? [0, 0];
}

// Flights to places with a name, and what is sharp there
function makeWays(eye, sharp) {
  const goto = (view, how) => { sharp.copy(view.on); eye.goBackTo(view.place, how); };
  const goHome = (how) => { sharp.set(cols * 2.7 - 2.3, 0, rows * 1.5); eye.goHome(how); };
  const viewOf = (name, { shift: [x, z] }) => {
    const { eye: from, at, on } = VIEWS[name];
    return { place: placeOf(from, at, [x, z]), on: new Vector3(on[0] + x, on[1], on[2] + z) };
  };
  return { goto, goHome, viewOf };
}

// ------------------------------------------------------------------------------------------------ the page

async function start() {
  files.start();
  const lab = globalThis.lab = await bareRoom(), { house, picture, set, scene, renderer, eye } = lab;
  const { goto, goHome, viewOf } = Object.assign(lab, makeWays(eye, lab.sharp));
  const first = lab.first = house.rooms.find((r) => r.name === who.name), at = ask.get('at'), cut = { cut: true };
  if (at === 'home') goHome(cut);
  else goto(viewOf(at ?? 'bench', at === 'store' ? house.aisles[first.col] : first), cut);
  lab.page = makePage({ canvas: renderer.domElement, ...lab });
  picture.posed = () => house.rooms.filter((r) => r.maker && r.place.here > 0.004).flatMap((r) => r.maker.crew.posed());

  let clock = 0;
  lab.step = (dt) => {
    clock += dt; lab.page.tick(dt); eye.tick(dt); lab.page.where();
    house.update(dt, eye); set.follow(); house.store?.set.follow();
    tend(lab, dt); setLens(lab);
  };
  lab.draw = () => picture.render(clock);
  picture.measuring = ask.has('measure');

  house.focus = first; lab.step(0); set.root.updateMatrixWorld(true);
  // the owner of the first room is made while the card is still busy with the shaders of the bare room. Their own shaders wait: a card
  // that has forty to make at once has none of them ready soon
  const bare = Promise.all([compile(lab, scene), picture.prepare()]), furnished = ask.has('shine') ? null : furnish(lab, first);
  await bare; tick('room shaders'); lab.draw(); tick('drawn');
  renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); tick('first picture'); drawn.ok();
  if (ask.has('shine')) { lab.shine = () => takeShine(lab); return document.body.classList.add('ready'); }

  const loop = lab.loop = run(lab);
  await furnished; tick('first room');
  if (!at) lab.page.watch(first);
  files.rest();
  for (const r of house.rooms) namePlate(r).then((plate) => house.namePlate(r, plate));
  for (const r of house.rooms) if (r !== first) { await furnish(lab, r); await breathe(); }
  tick('all rooms');
  await openStore(lab); tick('store');
  if (ask.has('still')) loop.left = Number(ask.get('still') || 60); else document.body.classList.add('ready');
}

function run(lab) {
  const loop = { left: Infinity, held: false }, speed = Number(ask.get('speed') ?? 1);
  let last = performance.now();
  const frame = (now) => {
    if (loop.left-- <= 0) return document.body.classList.add('ready');
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (loop.held) return;                                   // tools/shot.mjs goes on by hand
    lab.step(dt * speed); lab.draw();
  };
  requestAnimationFrame(frame); return loop;
}

async function bareRoom() {
  const canvas = document.querySelector('#stage');
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = NoToneMapping;
  const scene = new Scene(), camera = new PerspectiveCamera(36, innerWidth / innerHeight, 0.03, 60), eye = new Eye(camera, { cols, rows });
  const [shapes, lights, shine] = await files.room; tick('files');

  const light = new RoomLight(renderer, scene, lights, shapes), set = makeSet(shapes, light.map, camera);
  const picture = new Picture(renderer, scene, camera, light);
  scene.add(light.adopt(set.root)); picture.hidden.push(...set.ink);
  if (shine) light.mirror(shine); else light.dark();
  const shadows = new Shadows(renderer, scene, light, set.root), ground = studio({ cols, rows });
  const house = new House({ renderer, scene, camera, picture, light, set, shadows, cols, rows });
  house.addOutside(ground, cutEdges({ cols, rows }), pits({ cols }));
  for (const agent of agents) house.addRoom(agent);

  const resize = () => {
    eye.resize(innerWidth, innerHeight, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    picture.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, Number(ask.get('sharp') ?? 1.5))); picture.fresh = true;
  };
  addEventListener('resize', resize); resize();
  const things = new Things(house), shade = new Shade(renderer, shapes), sharp = new Vector3();
  return { renderer, scene, camera, eye, picture, light, set, house, things, shade, sharp, times, stock: null, studio: ground };
}

// Shaders made beforehand only fit when they are made for the picture they are drawn into
function compile({ renderer, picture, camera, scene }, object) {
  renderer.setRenderTarget(picture.targets.main);
  const done = renderer.compileAsync(object, camera, scene);
  renderer.setRenderTarget(null); return done;
}

// ------------------------------------------------------------------------------------------------ who lives there

// The owner of a room, their robot and their shelf. In small pieces, so that the picture goes on
async function furnish(lab, r) {
  const { house, things, light } = lab, lap = stopwatch();
  const [model, meshes, own] = await Promise.all([files.robot(r.robot), files.parts, files.shelves, files.body(r.name)]); lap('file');
  const maker = new Maker(lab, r, () => lab.stock);
  await maker.arrive(model, breathe, lap); maker.step(0);
  const shelf = light.adopt(makeShelf(own[r.name].shelf, meshes)); lap('shelf'); await breathe(); lap('waited');
  await drawn;
  await Promise.all([maker.crew.group, maker.group, shelf].map((o) => compile(lab, o))); lap('shaders');
  maker.shadeBench(); lap('shade');
  house.furnish(r, { maker, shelf });
  maker.crew.lights(); maker.operator = new Operator(lab.eye, maker);
  things.addWork(r);
}

function stopwatch() {
  let mark = performance.now();
  return (name) => { const now = performance.now(); times.spent[name] = Math.round((times.spent[name] ?? 0) + now - mark); mark = now; };
}

async function openStore(lab) {
  const { house, picture, light, camera, things } = lab, [[shapes, lights], meshes] = await Promise.all([files.aisle, files.parts]);
  const set = makeSet(shapes, lightMap(lights.size, lights.groups.light.map), camera), shelves = makeShelf(shapes.parts, meshes);
  picture.hidden.push(...set.ink); light.adopt(set.root); light.adopt(shelves); shelves.force(false);
  const all = new Group(); all.add(set.root, shelves); await compile(lab, all);
  lab.stock = new Stock({ places: shapes.parts, meshes, shelves, light, aisles: house.aisles });
  house.addStore(set, { spot: shapes.spot, grids: gridsOf(lights.grids, lights.groups) }, shelves, lab.stock); things.addStore();
}

// Everybody goes on working whether one looks or not. Whoever one is with moves in every picture, seen from across the street in
// every second one, and behind a wall ten times a second, one after the other
const FAR_STEP = 1 / 31, HIDDEN_STEP = 0.095, SHADE_NEAR = 0.6, SHADE_FAR = 4;
function tend({ house, eye }, dt) {
  const across = eye.away(eye.now.at) > 7;
  let shaded = false;
  for (const r of house.rooms) {
    const { maker } = r;
    if (!maker) continue;
    maker.owed = (maker.owed ?? 0) + dt;
    const with_ = r.place === house.focus || r === house.focus, seen = house.picture.rooms.includes(r.place.pass);
    if (!with_ && maker.owed < (seen ? (across ? FAR_STEP : 0) : HIDDEN_STEP) && !(seen && r.away)) continue;
    const owed = Math.min(0.1, maker.owed); maker.owed = 0;
    maker.step(owed);
    // one bench at a time gets its shade again
    if (!shaded && maker.changed && maker.shaded > (r === house.focus ? SHADE_NEAR : SHADE_FAR)) { maker.shadeBench(); shaded = true; }
    if (maker.ready) maker.rest(owed, r === house.focus);
  }
}

start().catch((e) => { console.error(e.stack ?? e); document.body.dataset.error = e.message; });
