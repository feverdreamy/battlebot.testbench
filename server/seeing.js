// The tools for looking: `look` in all its ways, and what comes along with other answers without being asked for.
import { forLooks, onlyLooks } from './looks.js';
import { said as eyesSaid, sees, wants } from './eyes.js';
import { splitPlace, viewsFrom } from './places.js';
import { noRobot, standing } from './standing.js';
import * as tidy from './tidy.js';
import { oneLine } from './util.js';
import { sameName } from './who.js';

const INSTEAD = 'In words, because you can\'t take in pictures:';
const OUTSIDE = 'Of an opponent you have what was to be seen in the box, from any side: "view". Its drawings are its own (no xray, explode, section, only, at or near).';
const lines = (...parts) => parts.flat().filter((p) => typeof p === 'string' && p).join('\n');

// ---- without being asked

// After a change: what the workshop thread thought worth showing, or a photo when only the looks have changed.
// → { pictures, sight } and notes that it has been seen, unless the answer never arrives
export async function glimpsed({ app, agent, lost, show }, before, out) {
  if (!out.saw) return { pictures: [], sight: null };
  const had = agent.eyes.seen;
  agent.eyes.seen = out.design;
  lost(() => { agent.eyes.seen = had; });
  if (sees(agent) && show !== false && before && onlyLooks(app.core, before, out.design, out.change)) {
    const { photo } = await app.photos.take(agent, { view: 'iso' });
    if (photo) return { pictures: [photo], sight: 'THE PICTURE is a photo of it as the person sees it. look {"photo": true, "at": …, "from": …} takes one from anywhere.' };
  }
  return { pictures: [out.picture], sight: out.sight && `${out.picture ? 'THE PICTURE: ' : 'WHAT IT LOOKS LIKE: '}${out.sight}` };
}

// How a part or a strip by itself comes along: 'picture', 'words' or not at all
export const sentAs = (agent, show) => (wants(agent, show) ? (sees(agent) ? 'picture' : 'words') : null);

// ---- look

export async function look({ app, agent, args, lost }) {
  const { robot, only, at, from, near, test, photo, ...options } = args;
  const words = !sees(agent);
  let design = agent.design, whose = '';
  if (robot && !/^(mine|me|my own|own|self)$/i.test(String(robot))) return opponent(app, agent, args, words);
  const thing = !whose && at !== undefined ? shelfThing(app, agent, at) : null;
  if (thing) return ofShelf(app, agent, thing, words);
  if (!design.items.length) return { text: noRobot(agent, app, 'look at') };
  const moment = test === undefined || test === null || test === false ? null : momentOf(agent, test);
  if (photo && !whose && !moment) {
    const taken = await snapshot(app, agent, { at, from: from ?? options.view, near, words });
    if (taken.pictures) return taken;
    whose = `${taken.no} `;
  }
  const out = await app.pool.run('look', { design: moment?.design ?? design, options: { ...options, only: tidy.names(only) }, at, from, near: Number(near) || null, words, moment }, { owner: agent.id });
  if (!robot && !moment && at === undefined && !only) seen(agent, lost);
  const head = moment ? `At ${moment.t.toFixed(2)} s of that test. ` : whose;
  const sight = out.sight ?? `${design.name}, seen from: ${[options.view ?? from ?? 'iso', options.xray && 'see-through', options.explode && 'pulled apart', options.section && 'cut open'].filter(Boolean).join(', ')}.`;
  return { text: lines(words && agent.eyes.vision === null ? eyesSaid(agent) : words ? INSTEAD : null, `${head}${sight}`, robot || moment ? null : `\n${standing(agent, app, { problems: false })}`), pictures: [out.picture] };
}

// A machine it has met: what the audience saw of it, from any side, and nothing of what is inside
async function opponent(app, agent, { robot, only, at, from, near, test, photo, view, xray, explode, section }, words) {
  const met = [...agent.met.values()], last = agent.lastFight?.opponent ?? met.at(-1)?.design;
  const named = met.findLast(({ id, name, by }) => [id, name, by].some((word) => sameName(word, robot)));
  if (last && !named && !/^(the |my |last )*(opponent|foe|enemy|other( one)?|them|theirs)$/i.test(String(robot).trim())) throw new Error(`You have met no machine called "${oneLine(robot, 40)}". look {"robot": "opponent"} shows ${last.name}, the one you fought last.`);
  const design = named?.design ?? last;
  if (!design) throw new Error('You can look at an opponent once you have fought it and the fight has been watched. Until then look {} shows your own machine.');
  if ([only, at, near, xray, explode, section].some((given) => given !== undefined && given !== null && given !== false)) throw new Error(OUTSIDE);
  const side = from ?? view ?? 'iso';
  const out = await app.pool.run('look', { design, options: { view: side, labels: false }, from: side, words, outside: true }, { owner: agent.id });
  const none = photo ? 'No photo: that machine is not on your bench. This is a drawing instead. ' : test !== undefined ? 'The film of your last test shows your own machine: look {"test": 1.5}. ' : '';
  return { text: lines(words ? INSTEAD : null, `${none}${design.name}, ${design === last ? 'the machine you fought' : 'as it was when you fought it'}. ${out.sight ?? `Seen from: ${[side].flat().join(', ')}.`}`), pictures: [out.picture] };
}

function seen(agent, lost) {
  const had = agent.eyes.seen;
  agent.eyes.seen = agent.design;
  lost(() => { agent.eyes.seen = had; });
}

// Something that lies on the shelf or the bench and is not on the robot
function shelfThing(app, agent, at) {
  const id = String(at).trim(), { design } = agent;
  if (design.items.some((i) => i.id === id)) return null;
  if (Object.hasOwn(app.core.COMPONENTS, id)) return id;
  return Object.hasOwn(design.parts, id) && !design.items.some((i) => i.use === id) ? id : null;
}

async function ofShelf(app, agent, id, words) {
  const out = await app.pool.run('thing', { design: agent.design, id, words }, { owner: agent.id });
  const name = app.core.COMPONENTS[id]?.name;
  return { text: lines(name ? `${id}, ${name}, as it lies in the store${forLooks(app.core, agent.design, id) ? ' (for looks only)' : ''}.` : `${id}, made and lying on your bench.`, words ? INSTEAD : null, out.sight), pictures: [out.picture] };
}

// A moment of the last test. true: the last one of it
function momentOf(agent, test) {
  const { lastTest } = agent;
  if (!lastTest?.frames.length) throw new Error('There is no test to look back at. After a test, look {"test": 1.5} shows the moment 1.5 seconds into it, from any side.');
  const at = Number(test), frame = test === true || !Number.isFinite(at) ? lastTest.frames.at(-1) : lastTest.frames.reduce((best, f) => (Math.abs(f.t - at) < Math.abs(best.t - at) ? f : best));
  return { t: frame.t, poses: frame.poses, design: lastTest.design, against: frame.against && lastTest.against ? { design: lastTest.against, poses: frame.against } : null };
}

// A photo by a page that is open, of all of it or of one place
async function snapshot(app, agent, { at, from, near, words }) {
  if (words) return { no: 'A photo is a picture, and you can\'t take those in.' };
  const said = splitPlace(at), views = viewsFrom(from ?? said.from ?? 'iso');
  const place = said.what || near ? await app.pool.run('place', { design: agent.design, what: said.what, near: Number(near) || null }, { owner: agent.id }) : { box: null };
  const { photo, no } = await app.photos.take(agent, { view: views[0], box: place.box });
  if (!photo) return { no: `No photo: ${no}. This is a drawing instead.` };
  return { text: `A photo of ${place.box ? place.say : 'your machine'} on your bench, as the person sees it.`, pictures: [photo] };
}
