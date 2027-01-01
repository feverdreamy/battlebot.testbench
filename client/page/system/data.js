// Large things that are fetched once, when somebody first needs them, all from the server:
//   robot(id)          a robot that is kept, as GET /robot/<id> has it (it may be drawn while the server is still building it)
//   catalogue()        what is on the shelves, for the place the match is built in; asked for again when that place changes
//   component(id)      one part of the store with its shape
//   notebook(id)       what an agent has written down, by the id of the book (never kept: it grows)      notebooks()  all there are
//   film(id)           a test, read while it is still being made: { scenes: [{ tape, robots, props }], ended, failed }
import { Tape } from '../../box/tape.js';
import { net, state } from './state.js';

export const robot = (id) => net.robot(id);
export const component = (id) => net.component(id);
export const notebook = (id) => net.json(`/notebook/${encodeURIComponent(id)}`);
export const notebooks = () => net.json('/notebooks');

let shelves = null;
// The server was away: what could not be fetched meanwhile is asked for again
export const forget = () => { shelves = null; };
export function catalogue() {
  const place = state.options.limits?.arena?.place ?? 'shop';
  if (shelves?.place !== place) {
    const asked = net.json(`/catalogue?place=${place}`);              // the browser keeps what it got for some minutes, and there are two of them
    shelves = { place, asked };
    asked.catch(() => { if (shelves?.asked === asked) shelves = null; });
  }
  return shelves.asked;
}

const films = new Map();
export function film(id) {
  if (!films.has(id)) {
    const f = { scenes: [], ended: false, failed: null };
    f.done = read(`/film/${encodeURIComponent(id)}`, f).catch((e) => { f.failed = e; films.delete(id); }).finally(() => { f.ended = true; });
    films.set(id, f);
    if (films.size > 6) films.delete(films.keys().next().value);
  }
  return films.get(id);
}
async function read(address, f) {
  const reply = await fetch(address);
  if (!reply.ok) throw new Error('That test is not on film any more.');
  const reader = reply.body.pipeThrough(new TextDecoderStream()).getReader();
  let left = '';
  for (;;) {
    const { value, done } = await reader.read(), lines = (left + (value ?? '')).split('\n');
    left = done ? '' : lines.pop();
    for (const text of lines) if (text.trim()) {
      const l = JSON.parse(text);
      if (l.k === 'head') { const before = f.scenes.at(-1); f.scenes.push({ tape: new Tape(), robots: l.same ? before.robots : l.robots, props: l.props ?? [], sides: l.sides ?? [] }); }
      f.scenes.at(-1)?.tape.line(l);
    }
    if (done) return;
  }
}
