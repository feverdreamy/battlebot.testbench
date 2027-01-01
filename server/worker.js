// One workshop computer (see pool.js). Everything that touches geometry, pictures or physics happens in here.
import { parentPort, workerData } from 'node:worker_threads';
import { loadCore, loadSim, loadBrains } from './engine.js';
import { changeOf } from './change.js';
import { filmed } from './film.js';
import { afterChange, fromOutside, look, partInWords, strip } from './glimpse.js';
import { handwork } from './handwork.js';
import { thickened } from './making.js';
import { measure } from './measure.js';
import { busy, tidySoon } from './memory.js';
import { memories } from './memories.js';
import { shrink } from './decals.js';
import { dressedPicture, picturesFrom, remarksOn } from './dressed.js';
import { onBench } from './onbench.js';
import { partsPicture, robotPicture, stepsPicture, filmStrip } from './pictures.js';
import { boxRound, findPlace, splitPlace, viewsFrom } from './places.js';
import { circuitNews, whatIsNew } from './readout.js';
import { Ready } from './ready.js';
import { runScript } from './script.js';
import { isLarge, learnWays, learned, practiceOf, sayWays, textOf } from '../sim/mech/learn.js';
import { tryDriver } from './trydriver.js';

const TOO_MUCH_MEMORY = 1.6e9; // bytes of WebAssembly and typed arrays; the thread is swapped for a fresh one after that
const HOLLOW = 250e6;          // so much memory of the CAD kernel, with next to nothing in it, and it is swapped when it has a rest

let core = null;
let limits = null;        // of the match, as they were when this job was given out
const lately = new Map(); // design as text → compiled robot, the last few
const kept = new Ready(workerData?.ready ?? null), others = new Map();      // finished machines on the disk (ready.js), and those of them that were asked for last

picturesFrom(workerData?.decals ?? null);

async function open() {
  core ??= await loadCore();
  return core;
}

function compiled(design) {
  const key = `${limits?.tip}${textOf(design)}`;          // how fast an edge may go is part of the machine; the rest is only a verdict
  let robot = lately.get(key);
  if (robot) lately.delete(key);
  else robot = core.compile(design, { limits });
  if (design?.mech?.ways && robot.design?.mech && !robot.learned) { robot.design.mech.ways = design.mech.ways; robot.ways = undefined; }
  lately.set(key, robot);
  if (lately.size > 4) lately.delete(lately.keys().next().value);
  return core.under(robot, limits);
}

// Somebody else's machine, or one that has been entered: it does not change under anybody's hands, so it is read from the disk if it is there.
// box: as it stands in a fight, and put together for that if nobody has yet; else as compile() gives it, to look at
let sim = null;
function finished(design, { box = false } = {}) {
  const text = JSON.stringify(design), mine = !box && lately.get(`${limits?.tip}${text}`), key = `${box}${JSON.stringify(limits ?? null)}${text}`;
  if (mine) return core.under(mine, limits);
  const robot = others.get(key) ?? (box ? kept.robot(design, limits, { core, sim }) : kept.raw(design, limits, { core }));
  if (!robot) return compiled(design);
  others.delete(key); others.set(key, robot);
  if (others.size > 4) others.delete(others.keys().next().value);
  return robot;
}

// WebAssembly memory never shrinks. After a monster of a robot the thread is as large as that for good.
const hollow = () => core.wasmBytes() > Math.max(HOLLOW, 5 * core.keptBytes());

// The other one in a test, under the same limits. A machine that meets a copy of itself needs a second one
const opponentOf = (design, against) => against && (JSON.stringify(design) === JSON.stringify(against) ? core.compile(against, { limits }) : finished(against, { box: true }));
// A mech is driven at the bench in the language of the box, whose programs run in a WebAssembly of their own
const wheel = async () => { if (limits?.kind === 'mech') await (await import('../sim/drive/brain.js')).initDrive(); };
// It gets up at the bench as it would in the box: by what it has learned (sim/mech/learn.js)
const practised = (robot) => { if (robot.design?.mech) learnWays(robot, { seconds: 0 }); return robot; };
const benched = (loaded) => { sim = loaded; return (design, what, options) => sim.bench(practised(compiled(design)), what, { ...options, limits, against: opponentOf(design, options.against) }); };

const readout = (robot, full) => core.describe(robot, { full });       // what an agent reads about its machine

// After a change: only what it made new or different, unless the whole is asked for
const news = (before, robot, full) => (full ? readout(robot, true) : whatIsNew(core, before, robot).join('\n'));

// What is only asked of a mech: can it stand, step, reach, get up, whoever drives it (sim/mech/viable.js), and what the words of its pilot
// do on this body (sim/mech/controls/sheet.js). A body neither of them can read is no reason to say nothing about the rest
// whole: its ways up as well, which take up to 20 s of the processor: asked for once, when the body is handed in
async function bodyText(robot, whole) {
  const [{ viable }, { controls, sheet }] = await Promise.all([import('../sim/mech/viable.js'), import('../sim/mech/controls.js')]), out = {};
  try { const v = viable(robot, { quick: !whole }); out.can = v.says.slice(0, 12); out.up = v.up?.say ?? null; } catch (error) { console.error(`viable: ${robot.name}:`, error); }
  try { out.sheet = sheet(controls(practised(robot))); } catch (error) { console.error(`sheet: ${robot.name}:`, error); }
  return out;
}

const circuitText = (before, robot) => circuitNews(core, before, robot).join('\n') || 'Nothing is wired yet.';

// What the rest of the server needs to know about a robot, without the geometry.
function facts(robot) {
  const { problems } = robot, stops = problems.filter((p) => p.level === 'stop');
  return {
    name: robot.name, class: robot.class, about: robot.design.about ?? '', mass: robot.mass, price: robot.price, size: robot.size, com: robot.com,
    ok: !stops.length, stops, warns: problems.filter((p) => p.level !== 'stop'), items: robot.items.length,
    parts: Object.keys(robot.design.parts ?? {}).length, links: robot.links.length - 1, wires: robot.design.wires?.length ?? 0,
    masses: Object.fromEntries(robot.items.map((item) => [item.id, item.mass])),
  };
}

const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)); // has its own buffer, so it moves without copying
const base64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');
const packed = (mesh) => ({ v: base64(mesh.v), i: base64(mesh.i) });
const plain = ({ mesh, solid, hulls, stages, ...rest }) => rest; // a result without the geometry, small enough to send around

function madeFrom(design, id, spec) {
  const result = core.fabricate({ ...spec, id, materials: design.materials, parts: design.parts, paint: design.paint });
  // heat treatment turns the material into another one, which only this thread knows by name
  const material = result.material ?? spec.material;
  return { id, spec: { ...spec, code: undefined, steps: undefined }, hand: !!spec.steps?.length, ...result, material, materialName: core.MATERIALS[material]?.name };
}

const JOBS = {
  // Applies a change to a design. With something wrong in the change it throws, and nothing is altered.
  // glance: how the agent wants to be shown what has changed (glimpse.js)
  async change({ design, change, picture, circuit, full, glance }) {
    const next = core.edit(design, change);
    const robot = compiled(next.design), before = design.items?.length ? compiled(design) : null;
    const out = {
      design: next.design, said: next.said, change: changeOf(design, next.design), facts: facts(robot),
      text: news(before, robot, full),
    };
    if (circuit) out.circuit = circuitText(before, robot);
    if (change.driver || change.design?.driver?.mode === 'code') out.driver = await tryDriver(robot, loadBrains);
    if (picture && robot.items.length) out.picture = robotPicture(core, robot, picture);
    return { ...out, ...afterChange(core, robot, glance, before) };
  },

  // Puts looks on. ask: what core.redress() takes, or { set: { looks, paint } } to go back to an earlier outfit
  async dress({ design, ask, ideas, view, near }) {
    const done = ask.set ? { ...ask.set, touched: [], said: [] } : core.redress(design, ask), { looks: _, ...bare } = design;
    const wearing = (looks) => core.edit(design, { design: { ...bare, paint: done.paint, ...(looks.length ? { looks } : {}) } }).design;
    let next = wearing(done.looks), robot = compiled(next);
    // An outfit is made for robots in general: what has no place on this one stays on the shelf
    const homeless = ask.scheme ? (robot.worn?.problems ?? []).map((p) => p.id).filter((id) => !done.touched.includes(id)) : [];
    if (homeless.length) {
      next = wearing(done.looks.filter((l) => !homeless.includes(l.id))); robot = compiled(next);
      done.said.push(`Left out, because this robot has no place for it: ${homeless.join(', ')}.`);
    }
    const changed = JSON.stringify([design.looks ?? [], design.paint]) !== JSON.stringify([next.looks ?? [], next.paint]), { worn } = robot;
    const lostIds = new Set((worn?.problems ?? []).map((p) => p.id)), mine = done.touched.filter((id) => lostIds.has(id));
    if (mine.length) throw new Error(`Nothing has changed. ${worn.problems.filter((p) => mine.includes(p.id)).map((p) => `${p.id}: ${p.say}`).join(' ')}`);
    const show = near ? [near] : done.touched, all = !!ask.scheme || !!ask.set || !show.length, told = Map.groupBy(robot.looks ?? [], (l) => l.of), lost = worn?.problems ?? [], remarks = remarksOn(robot);
    const one = [...told].filter(([id]) => all || show.includes(id)).map(([id, pieces]) => core.tell(pieces, remarks[id])), wrong = lost.map((p) => `Not on: ${p.id}. ${p.say}`);
    const news = done.touched.length ? `dressed it up: ${done.touched.slice(0, 5).join(', ')}${done.touched.length > 5 ? ` and ${done.touched.length - 5} more` : ''}` : ask.scheme ? `put on the ${ask.scheme} outfit` : ask.set ? 'went back to an earlier outfit' : 'changed the outfit';
    return {
      design: next, facts: facts(robot), changed, touched: done.touched, say: news, ...(ideas ? { ideas: core.ideasFor(robot, next, ideas) } : {}),
      text: [...done.said, ...wrong, ...one, worn?.said ?? 'It wears nothing.'].join('\n'), picture: robot.items.length ? dressedPicture(core, robot, { ids: show, near: !!near, view: view && !/^(mirror|photo)$/i.test(view) ? view : undefined }) : null,
    };
  },

  // A picture somebody has just brought: a small copy of it, for the drawings
  decal: ({ id }) => shrink(workerData.decals, id),

  // Where there is room for looks, and a picture with the names in it
  async places({ design }) {
    const robot = compiled(design), scene = core.dressingScene({ items: robot.items.filter((i) => !i.sticker && i.mesh), links: robot.links });
    return { text: core.tellPlaces(core.placesOf(scene), robot.name), pictures: [robotPicture(core, robot, { view: 'iso', grid: false })] };
  },

  // Makes parts. Good ones go on the bench even when others in the same batch failed.
  async fabricate({ design, parts, as = 'picture' }) {
    const results = [], good = {};
    for (const [id, asked] of Object.entries(parts)) {
      const given = thickened(design, id, asked);
      let result;
      try {
        const tried = core.edit(design, { parts: { [id]: given } }).design;
        result = madeFrom(tried, id, tried.parts[id]);
      } catch (error) {
        result = { id, spec: given, ok: false, error: error.message, logs: [], notes: [] };
      }
      results.push(result);
      if (result.ok) good[id] = given;
    }
    const next = core.edit(design, { parts: good });
    const robot = compiled(next.design);
    const made = results.filter((r) => r.ok);
    return {
      design: next.design, said: next.said, change: changeOf(design, next.design), facts: facts(robot),
      picture: made.length && as === 'picture' ? partsPicture(core, made) : null, sight: made.length && as === 'words' ? partInWords(core, made) : null, results: results.map(plain),
    };
  },

  // Works on one part step by step and keeps what it looked like after each step.
  async craft({ design, id, given, doing, undo, as = 'picture' }) {
    const before = design.parts[id];
    // Somebody who reaches for new stock under an old name is making that part again
    const anew = !!before && /^stock$/i.test(doing[0]?.do ?? '');
    const kept = anew ? [] : (before?.steps ?? []).slice(0, undo ? -undo : undefined);
    if (anew) given = { code: null, thickness: null, make: null, ...given };
    let at = design, failed = null;
    const stages = [];
    const attempt = (steps, say, step = null) => {
      const tried = core.edit(at, { parts: { [id]: { ...given, steps } } }).design;
      const result = madeFrom(tried, id, tried.parts[id]);
      const why = String(result.error ?? '').replace(/^step \d+ \([^)]*\):\s*/, ''); // the number is said once, further up
      if (!result.ok) throw new Error(why);
      at = tried;
      stages.push({ ...result, design: tried, say, step: handwork(step) });
    };
    try {
      if (!doing.length) attempt(kept, undo ? `undid ${undo} step${undo > 1 ? 's' : ''} on ${id}` : `looked at ${id}`);
      for (let n = 1; n <= doing.length; n++) attempt([...kept, ...doing.slice(0, n)], `${id}: ${doing[n - 1]?.do ?? 'a step'}`, doing[n - 1]);
    } catch (error) {
      failed = { step: kept.length + stages.length + 1, do: doing[stages.length], error: error.message };
    }
    return {
      design: at, failed, anew: anew && stages.length > 0, facts: facts(compiled(at)), steps: at.parts[id]?.steps ?? [],
      stages: stages.map((stage, k) => ({ ...plain(stage), change: { kind: 'part', ids: [id], say: stage.say, ...(stage.step ? { step: { ...stage.step, n: k + 1, of: stages.length } } : {}) } })),
      picture: stages.length && as === 'picture' ? stepsPicture(core, stages) : null, sight: stages.length && as === 'words' ? partInWords(core, stages.slice(-1).map((s) => ({ ...s, id }))) : null,
    };
  },

  // Runs the agent's program. Its changes are sent out while it is still running.
  async script({ design, code, full, partners, glance, shut }, { tell }) {
    const bench = benched(await loadSim());
    await wheel();
    const show = (change, next) => tell({ change, design: next });
    const out = await runScript({ core, bench, compile: compiled, limits, design, code, show, partners, shut });
    const robot = compiled(out.design);
    return {
      ...out, facts: facts(robot), text: out.changes ? news(design.items?.length ? compiled(design) : null, robot, full) : '',
      ...(out.changes ? afterChange(core, robot, glance) : {}),
    };
  },

  async measure({ design, a, b }) {
    return measure(compiled(design), a, b, core);
  },

  // A place on it or all of it, from anywhere, or a moment of a test. words: in words and letters instead of a picture
  // outside: of somebody else's machine, so nothing is named, neither in the picture nor in the words
  async look({ design, options, at, from, near, words, moment, outside }) {
    const robot = outside ? finished(design) : compiled(design), against = moment?.against && { target: finished(moment.against.design), poses: moment.against.poses };
    const said = splitPlace(at), place = said.what ? findPlace(robot, said.what) : { ids: null, box: null };
    if (!place) throw new Error(`There is nothing here that looks like "${said.what}". Items: ${robot.items.map((i) => i.id).join(', ')}. A wire, a drive, a port such as "pack.out" or a point [x, y, z] works too.`);
    const views = from || said.from ? viewsFrom(from ?? said.from) : options.view ? viewsFrom(options.view) : null;
    if (outside && words) return { picture: null, sight: views.slice(0, 2).map((view) => fromOutside(core, robot, view)).join('\n') };
    if (!words && !place.ids && !place.box && !near && !moment) return { picture: robotPicture(core, robot, { ...options, view: views ?? 'iso' }), sight: null };
    const { explode, xray, section, only, labels } = options;
    const scene = moment ? { poses: moment.poses, t: moment.t, ...(against ? { against } : {}) } : {};
    const shots = (views ?? [null]).slice(0, words ? 2 : 4).map((view) => look(core, robot, {
      ids: place.ids, box: place.box, say: place.ids ? place.say : null, from: view && [view], near, words, labels, ...scene,
      xray: !!xray, ...(only?.length ? { only } : {}), ...(Number(explode) > 0 ? { explode: Math.min(1, Number(explode)) } : {}), ...(section ? { section: String(section).toLowerCase().replace(/\s/g, '') } : {}),
    }));
    return { picture: words ? null : shots.length > 1 ? core.sheet(shots.map((s) => s.picture), 2) : shots[0].picture, sight: shots.map((s) => s.sight).join('\n') };
  },

  // Where something is, for the page's camera: the box round it in mm
  async place({ design, what, near }) {
    const robot = compiled(design), place = findPlace(robot, what);
    if (!place) throw new Error(`There is nothing here that looks like "${what}". Items: ${robot.items.map((i) => i.id).join(', ')}.`);
    const box = place.box ?? (place.ids ? boxRound(robot, place.ids) : null), half = near && Math.max(8, near) / 2;
    const middle = box?.min.map((n, k) => (n + box.max[k]) / 2);
    return { say: place.say, box: half && middle ? { min: middle.map((n) => n - half), max: middle.map((n) => n + half) } : box };
  },

  // A thing from the store as it is, or a part that is made but not fitted
  async thing({ design, id, words }) {
    let one;
    if (Object.hasOwn(design.parts ?? {}, id)) one = madeFrom(design, id, design.parts[id]);
    else one = bought(id);
    if (!one.ok) throw new Error(`${id} can't be shown, it was not made: ${one.error}`);
    return words ? { sight: partInWords(core, [one]) } : { picture: partsPicture(core, [one]) };
  },

  // What mechanics says a mech can do, and the sheet of whoever will drive it. whole: whether it gets up from the floor, too (bodies.js keeps it)
  async body({ design, whole }) {
    const robot = compiled(design);
    return robot.design.mech ? bodyText(robot, whole) : {};
  },

  // entered: it is one that has been entered or belongs to the house
  async describe({ design, picture, words, longest, entered = false }) {
    const robot = entered ? finished(design) : compiled(design), whole = readout(robot, true);
    const out = { facts: facts(robot), text: whole.length > longest ? `${readout(robot, false)}\n\nThat is the short form: every one of its ${robot.items.length} items with its wires and joints fills ${whole.length.toLocaleString('en-US')} characters. inspect {"full": true} gives all of it, design {"get": "an id"} and measure {"a": "an id"} one of them.` : whole };
    if (robot.design.driver?.mode === 'code') out.driver = await tryDriver(robot, loadBrains);
    if (picture && !words) out.picture = robotPicture(core, robot, picture);
    if (picture && words && robot.items.length) out.sight = look(core, robot, { words }).sight;
    return out;
  },

  /** A mech practises getting up, up to `seconds` of this thread. ways: what goes into its design (sim/mech/learn.js) */
  async practise({ design, seconds = 120 }) {
    const robot = compiled(design);
    if (isLarge(robot)) return { ways: null, say: 'A large mech does not get up again: when it falls, the fight is over.' };
    const ways = learned(robot) ?? practiceOf(robot, { seconds });
    return { ways, say: sayWays(ways) };
  },

  // Tries the machine out. The film of it goes out while the test is still running.
  async bench({ design, what, options }, { tell }) {
    const sim = await loadSim();
    await wheel();
    const result = await filmed(sim, core, (line) => tell({ film: line }), () => benched(sim)(design, what, options));
    const other = options.against ? finished(options.against) : null;
    // the frames stay with the agent, who may want to see a moment of it from another side
    const frames = (result.frames ?? []).slice(0, 40).map(({ t, poses, against }) => ({ t, poses, against }));
    return { ok: result.ok, text: result.text, numbers: result.numbers, picture: result.picture ?? filmStrip(core, compiled(design), result.frames, other), frames, sight: strip(compiled(design), result.frames, other) };
  },

  // The moments that counted in a real fight, for the report. See story.js for the frames.
  // told: the same in words, for each of the two in turn
  async strip({ designs, frames }) {
    const mine = finished(designs[0]), theirs = finished(designs[1]), turned = frames.map((f) => ({ ...f, poses: f.against, against: f.poses }));
    return { picture: filmStrip(core, mine, frames, theirs), told: [strip(mine, frames, theirs), strip(theirs, turned, mine)] };
  },

  // What whoever drives one of them live sees at this moment: over his own shoulder at the other. view: [azimuth, elevation]
  async shoulder({ designs, poses, t, view }) {
    const mine = finished(designs[0]), theirs = finished(designs[1]);
    return { picture: core.draw(mine, { view, w: 640, h: 420, labels: false, grid: true, poses: poses[0], t, against: { target: theirs, poses: poses[1] } }) };
  },

  // The same again, large and from outside, for somebody who meets that machine once more
  async memories({ designs, frames, t }) {
    const mine = finished(designs[0]), theirs = finished(designs[1]);
    return { pictures: memories(core, mine, theirs, frames, t) };
  },

  // What the browser draws. Parts that are made but not fitted yet come along as `loose`.
  // bench: how its pieces are held and made as well, for the page's own hands (onbench.js)
  // entered: as in describe(); then the drawing is kept as well
  async model({ design, bench = false, rev, crate = {}, entered = false }) {
    const robot = entered ? finished(design) : compiled(design), drawn = core.model(robot);
    if (bench) Object.assign(drawn, onBench(robot, design), { rev, crate });   // the mirror waits for this exact design
    drawn.program = design.driver?.code ?? null;
    const fitted = new Set((design.items ?? []).map((item) => item.use));
    const waiting = Object.entries(design.parts ?? {}).filter(([id]) => !fitted.has(id));
    drawn.loose = waiting.map(([id, spec]) => loosePart(design, id, spec)).filter(Boolean);
    const out = bytes(drawn);
    if (entered) kept.put('drawing', design, limits, out);
    return out;
  },

  // One that has just been entered is written down for its fight. It is in the memory of this thread, so the box need not build it once more
  async finish({ design }) {
    sim ??= await loadSim();
    const mine = lately.get(`${limits?.tip}${JSON.stringify(design)}`), same = mine && !design.mech?.ways && JSON.stringify(mine.limits) === JSON.stringify(limits);
    kept.machine(design, limits, { core, sim, raw: same ? mine : null });
    return true;
  },

  async component({ id }) {
    const tints = core.tintOf(id);
    const solid = core.solidOf(id, core.wasm());
    const mesh = core.meshOf(solid);
    solid.delete();
    return bytes({ id, look: tints[0]?.look, colour: tints[0]?.colour ?? null, tints, mesh: packed(mesh) });
  },
};

// Something from the store as the drawing takes it: which triangle has which colour is read off its solid
function bought(id) {
  const solid = core.solidOf(id, core.wasm()), looks = core.looksOf({ mesh: solid.getMesh(), lead: core.tintOf(id)?.[0] ?? null }), mesh = core.meshOf(solid);
  solid.delete();
  return { ok: true, id, mesh, ...looks, spec: { material: core.COMPONENTS[id].material } };
}

function loosePart(design, id, spec) {
  const made = madeFrom(design, id, spec);
  if (!made.ok) return null;
  return {
    id, material: made.material, look: made.look ?? core.MATERIALS[made.material]?.look ?? null, colour: made.colour ?? null, tints: made.tints ?? null, finish: spec.finish ?? null,
    process: spec.steps?.length ? 'hand' : made.process, mass: made.mass, price: made.price, size: made.size, mesh: packed(made.mesh),
  };
}

parentPort.on('message', async ({ id, kind, data, limits: today }) => {
  busy();
  limits = today;
  try {
    await open();
  } catch (error) {
    // a module that failed to load stays failed in this thread, so ask for a fresh one
    console.error(error);
    parentPort.postMessage({ id, error: `The workshop could not open: ${error.message}`, retire: true });
    return;
  }
  try {
    const tell = (news) => parentPort.postMessage({ id, news });
    const result = await JOBS[kind](data, { tell });
    const moving = result instanceof Uint8Array ? [result.buffer] : []; // models are large, so they move instead of being copied
    const { external, arrayBuffers } = process.memoryUsage();
    parentPort.postMessage({ id, result, retire: external + arrayBuffers > TOO_MUCH_MEMORY, hollow: hollow() }, moving);
  } catch (error) {
    // the CAD kernel is a WebAssembly module: once it has fallen over, this thread can't be trusted any more
    const fallen = !(error instanceof Error) || error instanceof WebAssembly.RuntimeError || /unreachable|memory access out of bounds|Aborted/.test(error.message);
    const bug = error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError;
    if (fallen || bug) console.error(`[${kind}]`, String(error?.stack ?? error).split('\n').slice(0, 5).join('\n'));
    parentPort.postMessage({
      id, retire: fallen,
      error: fallen ? `The CAD kernel gave up on that (${error?.message ?? error}). Simplify the shape and try again.` : error.message,
    });
  } finally {
    tidySoon(core.putAwayPaper);
  }
});

open().then(() => parentPort.postMessage({ ready: true }), () => {});
