// /moving-bench.html: one room, one character and a recorded build that is played on their bench. No server is needed.
// ?film=quoin | limpet  ?pause=45 seconds between two changes, about  ?ahead=60 seconds that have passed already when the page opens
// ?by=hand nothing moves by itself: lab.film.step(seconds)  ?sharp=2  ?words shows what is being done  ?still the camera stays where it is
// ?crate the agent takes parts from the store before it uses them   ?bare the empty room   ?calm the calm bench: only small movements
import { Box3, Group, Vector3 } from 'three';
import { Tape } from './bench-lab/tape.js';
import { Watch } from './bench-lab/watch.mjs';
import { json, openRoom } from './bench-lab/room.js';
import { Crew } from './crew/index.js';
import { Bench } from './house/bench.js';
import { HOME, FACE, TOOLS } from './house/bench/floor.js';
import { Shots } from './house/bench/shots.js';
import { placeOf } from './house/eye.js';
import { VIEWS } from './house/things.js';
import { partObject } from './look-lab/shelf.js';

const ask = new URLSearchParams(location.search), byHand = new URLSearchParams(location.search).get('by') === 'hand';
// Played by hand, the same moment always looks the same: the dice are those of the page
// By hand the same thing happens every time, so that a film can be taken in pieces: chance comes from a row of its own, and pictures take nothing from it
let row = Number(ask.get('seed') ?? 7);
if (byHand) Math.random = () => { row = (row + 0x6d2b79f5) >>> 0; let t = Math.imul(row ^ (row >>> 15), row | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const aside = async (draw) => { const keep = row; await draw(); row = keep; };
const $ = (id) => document.querySelector(id);
const LOOK = {
  body: 'bean', wear: ['goggles', 'red scarf', 'antennae'], mouth: 'smile', gloves: { style: 'glove', color: 'cream', cuff: 'tomato' }, eyes: { style: 'sparkle', color: 'amber' }, manner: 'easy',
};

// One part of the store, hung up by its middle: → { holder, size }
function store(meshes, dress) {
  return (id) => {
    if (!meshes[id]) return null;
    const { kind, name } = meshes[id], object = partObject(id, meshes[id], { quality: 'high', kind, name });
    const holder = new Group(), box = new Box3().setFromObject(object), size = box.getSize(new Vector3());
    object.position.sub(box.getCenter(new Vector3()));
    dress(holder.add(object));
    return { holder, size };
  };
}

async function start() {
  const canvas = $('#stage'), lab = globalThis.lab = await openRoom({ canvas, sharpest: Number(ask.get('sharp') ?? 1.5) });
  const { eye, house, picture, set, light, room } = lab, v = VIEWS[ask.get('at') ?? 'bench'];
  eye.goBackTo(placeOf(v.eye, v.at), { cut: true });
  lab.sharp.set(...v.on);
  let clock = 0;
  lab.step = (dt) => {
    clock += dt;
    eye.tick(dt);
    house.update(dt, eye); set.follow();
    lab.lens();
  };
  lab.draw = () => picture.render(clock);
  if (ask.has('bare')) {
    await lab.furnish(new Group(), { spare: !ask.has('nospare') });
    for (let k = 0; k < 60; k++) lab.step(0.05);
    for (let k = 0; k < 24; k++) { lab.step(0.016); lab.draw(); }
    return document.body.classList.add('ready');
  }

  // ---- somebody moves in
  const crew = lab.crew = new Crew(lab.scene, { renderer: lab.renderer, camera: lab.camera, key: light.sun, room: light, host: $('#talk') });
  picture.posed = () => crew.posed();
  const owner = crew.add({ name: 'Wick', look: LOOK, home: HOME, face: FACE, box: TOOLS }), meshes = await lab.parts;
  const bench = lab.bench = new Bench({ room, crew, calm: ask.has('calm'), stock: store(meshes, (o) => light.adopt(o)) });
  await lab.furnish(bench.group, { spare: false });
  room.body.add(crew.group);
  room.person = crew;
  await owner.figure.ready;
  const list = await json(`/film/${ask.get('film') ?? 'quoin'}.json.gz`);
  const tape = new Tape(list, bench, { pause: Number(ask.get('pause') ?? 45), crate: ask.has('crate') });
  const shots = lab.shots = new Shots(eye, bench);
  eye.onTaken = () => shots.letGo();
  addEventListener('keydown', (e) => { if (e.key === 'c') shots.ask(); });

  // the soft shade of what stands on the bench: made again when something has changed, four times a second at most
  let shaded = -1, since = 1;
  const shade = (dt) => {
    since += dt;
    const sign = bench.stage.shown.version + bench.lying.carriers.length + (bench.inHands().size ? 0.5 : 0) + (bench.standing.busy ? performance.now() / 1e6 : 0);
    if (since < 0.25 || (sign === shaded && since < 2)) return;
    since = 0; shaded = sign;
    room.shade = lab.shade.make(bench.group, room.shade ?? undefined);
  };

  bench.patient = byHand;
  const say = () => {
    if (!ask.has('words')) return;
    const { say: text, behind } = bench.doing();
    $('#now').textContent = `${text}${behind > 1 ? `, ${behind.toFixed(0)} s behind` : ''}`;
  };
  const cost = lab.cost = { bench: 0, draw: 0, n: 0 };
  const watch = lab.watch = new Watch(bench);
  const film = lab.film = {
    // everything goes on by so much; drawn: the last of it is a picture
    async step(seconds, { fps = 30 } = {}) {
      const even = Math.round(seconds * fps), n = Math.abs(even / fps - seconds) < 1e-6 ? even : Math.ceil(seconds * fps);
      for (let k = 0; k < n; k++) {
        const dt = n === even ? 1 / fps : Math.min(1 / fps, seconds - k / fps), a = performance.now();
        tape.step(dt);
        bench.step(dt);
        cost.bench += performance.now() - a; cost.n++;
        shots.tick(dt);
        lab.sharp.copy(shots.focus);
        lab.step(dt);
        if (byHand) watch.look();
        await null;
      }
    },
    draw(n = 1) { shade(1); for (let k = 0; k < n; k++) lab.draw(); },
    get time() { return tape.t; },
    // to the console, for tools/benchfilm.mjs: every picture of so many seconds. drawn: how many pictures there are on the screen meanwhile;
    // each is mixed with the ones before it, so 30 a second look rougher than the 60 one sees
    async shoot(seconds, { fps = 30, name = 'film', quality = 0.93, drawn = 2 } = {}) {
      for (let k = 0; k < Math.round(seconds * fps); k++) {
        for (let d = 0; d < drawn; d++) {
          await film.step(1 / fps / drawn, { fps: fps * drawn });
          await aside(() => { shade(1 / fps / drawn); lab.draw(); });
        }
        say();
        console.log(`FRAME ${name} ${canvas.toDataURL('image/jpeg', quality)}`);
      }
    },
    // one good picture every so many seconds
    async stills(n, { every = 6, quality = 0.93 } = {}) {
      for (let k = 0; k < n; k++) {
        await film.step(every - 0.5);
        for (let i = 0; i < 15; i++) { await film.step(1 / 30); await aside(() => { shade(1 / 30); lab.draw(); }); }
        console.log(`FRAME ${tape.t.toFixed(1).padStart(6, '0')} ${canvas.toDataURL('image/jpeg', quality)} ${JSON.stringify(film.facts())}`);
      }
    },
    facts() {
      const { workers, you: { act, job } } = bench.stage.pace, { kind, now, moves } = shots;
      return {
        t: +tape.t.toFixed(1), do: job?.do, act: act?.act, say: job?.say, behind: +bench.stage.behind.toFixed(1),
        shot: `${kind} ${now?.az.toFixed(2)} ${now?.el.toFixed(2)}`, moves, pairs: workers.filter((w) => w.out).length,
      };
    },
  };
  Object.assign(lab, { tape, owner });
  // ahead: where the pictures begin. from: since when somebody has been looking, if that is earlier
  const ahead = Number(ask.get('ahead') ?? 0), from = Number(ask.get('from') ?? ahead);
  shots.ask({ cut: true });
  for (let t = 0; t < ahead; t += 1) {
    if (t === from) { shots.ask({ cut: true }); await film.step(8 / 30); }
    await film.step(1);
    if (t % 4 === 0) await new Promise((ok) => setTimeout(ok));
  }
  await aside(async () => { await lab.compile(bench.group); await lab.compile(crew.group); });
  if (from >= ahead) shots.ask({ cut: true });
  if (byHand) {
    if (from >= ahead) await film.step(8 / 30);
    await aside(() => film.draw(8));
    say();
    return document.body.classList.add('ready');
  }
  let last = performance.now();
  const frame = async (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    await film.step(dt, { fps: 20 });
    shade(dt);
    lab.draw();
    say();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.body.classList.add('ready');
}

start().catch((e) => { console.error(e.stack ?? e); document.body.dataset.error = e.message; });
