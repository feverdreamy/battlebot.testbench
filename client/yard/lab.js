// /yard.html: the house and the yard round it, with two recorded agents. No server is needed.
//   ?craft     the hood of the machine is made by hand, step by step
//   ?open      the yard is open from the start        ?view=bay0  one of the places of the camera (eye.js, VIEWS)
//   ?bare      nothing but the picture                ?still      nothing moves by itself; lab.go(seconds) moves it on (for pictures and tests)
import { AGENTS } from '../house/agents.js';
import { Eye } from '../house/eye.js';
import { Hands } from '../house/hands.js';
import { json } from '../house/files.js';
import { Live } from '../house/live.js';
import { VIEWS } from './eye.js';
import { Measure } from './measure.js';
import { crafted, machine, second, steps } from './sample.js';
import { Yard } from './yard.js';

const ask = new URLSearchParams(location.search), canvas = document.querySelector('#stage'), STEP = 1 / 60;
const PEOPLE = AGENTS.slice(0, 2).map(({ name, own, look, robot }, k) => ({ id: 'ab'[k], name, colour: own, look, robot }));

// Somebody designs the machine of sample.js: one step every so many seconds. until: how many of them. from: these are there already
// donor: some of it out of an old car
function build(bay, { every, until, from, donor }) {
  const all = steps(), { stage } = bay; let k = from;
  if (donor) all.forEach((s) => second(s.model));
  bay.open(from ? all[from - 1].model : machine([]));
  const began = stage.pace.now, step = stage.step.bind(stage);
  stage.step = (dt) => { if (k < Math.min(all.length, until) && stage.pace.now - began >= (k - from) * every) { bay.change(all[k].model, { kind: 'item', ids: all[k].ids }); k++; } step(dt); };
}

// The machine stands there but for its hood, and that is made by hand, step by step
function craft(bay, every = 26) {                            // seconds between two steps of the agent
  const all = crafted(), { stage } = bay, step = stage.step.bind(stage); let k = 0;
  bay.open({ ...all[0].model, loose: [] });
  const began = stage.pace.now;
  stage.step = (dt) => { if (k < all.length && stage.pace.now - began >= 2 + k * every) { bay.change(all[k].model, all[k].change); k++; } step(dt); };
}

async function start() {
  if (ask.has('bare')) document.body.classList.add('bare');
  const eye = new Eye(), live = new Live(canvas, eye, { sharpest: Number(ask.get('sharp') ?? 1.5) });
  const lab = globalThis.lab = { eye, live, held: ask.has('still'), VIEWS };
  PEOPLE.forEach(({ robot, ...who }, k) => live.sit(k, who));
  await live.load();
  live.home({ cut: true });
  for (const { id, robot } of PEOPLE) live.open(id, await json(`/look/robots/${robot}.json.gz`));

  const yard = lab.yard = new Yard(live);
  lab.step = (dt) => { lab.hands?.tick(dt); live.step(dt); yard.update(dt); lab.measures?.forEach((m) => m.step(dt)); };
  lab.draw = () => live.picture.render(live.clock);
  // a long way without a picture
  lab.run = async (seconds) => { for (let t = 0, n = 0; t < seconds; t += STEP, n++) { lab.step(STEP); if (n % 120 === 119) await new Promise((r) => setTimeout(r, 0)); } };
  // for pictures: goes on by so many seconds without drawing each of them, then lets the picture settle
  lab.go = async (seconds, settle = 24) => {
    for (let t = 0; t < seconds; t += STEP) { lab.step(STEP); if (Math.round(t / STEP) % 40 === 39) await new Promise((r) => setTimeout(r, 0)); }
    for (let k = 0; k < settle; k++) { lab.step(1e-4); lab.draw(); if (k % 4 === 3) await new Promise((r) => requestAnimationFrame(r)); }
  };
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (lab.held) return;
    lab.step(dt); lab.draw();
  };
  requestAnimationFrame(frame);
  await live.line;
  while (!live.house.store) await new Promise((r) => setTimeout(r, 100));          // the store over the rooms comes last
  const began = performance.now();
  await yard.ready();
  lab.made = Math.round(performance.now() - began);
  PEOPLE.forEach((who, k) => yard.sit(k, who));
  await Promise.all(yard.bays.map((b) => b.stand_.worker.ready));
  lab.build = (k, { every = 25, until = 99, from = 0, donor = ask.has('donor') } = {}) => build(yard.bay(k), { every, until, from, donor });
  if (ask.has('built')) yard.bays.forEach((b) => b.open(machine()));
  lab.measures = yard.bays.map((b) => new Measure(b)); lab.log = lab.measures[0].acts;
  lab.report = (k = 0) => lab.measures[k].report();
  // ?build: in the left bay, ?build=2: in both
  if (ask.has('build')) for (let k = 0; k < Number(ask.get('build') || 1); k++) lab.build(k, { from: Number(ask.get('from') ?? 0), every: Number(ask.get('every') ?? 25), until: Number(ask.get('until') ?? 99) });
  if (ask.has('craft')) craft(yard.bay(0));
  if (ask.has('open')) { yard.still = true; yard.open(); lab.step(STEP); yard.still = false; }
  const { eye: camera } = yard, hands = new Hands(canvas, camera, { pick: (x, y) => yard.pick(x, y, eye.size), near: () => camera.near, pivot: (hit) => hit?.point ?? camera.middle, onClick() {} });
  lab.hands = hands;
  if (ask.has('view')) yard.eye.go(ask.get('view'), { cut: true });
  document.body.dataset.ready = '1';
}

start().catch((e) => { console.error(e.stack ?? e); document.body.dataset.error = e.message; });
