// What the two builders say to each other: before the first bell, where they stand opposite each other (server/faceoff.js), and one sentence each
// after the last round. Large and calm, each on their own side and in their own colour. Only what they have said themselves: whoever says nothing
// stands there in silence, and nothing is written about it.
import { button, h } from '../system/pieces.js';

const READ = 3600;                                                   // ms that the last words stay before the fight begins
const line = (x, side, two, fresh = true) => h('p', { className: `spoke ${'ab'[side]}${fresh ? ' fresh' : ''}`, style: `--mine: ${two[side].colour}` }, `“${x.say}”`);

// The face-off of a match that is on. match() → the match, or null when it is over.
// → { node, update(), over: a promise that is kept when the bell may go }. null: there is none
export function faceOff(app, match, two) {
  if (!match()?.faceoff) return null;                                  // a box with evenings says it itself, over the picture: then this stays away (fight.js)
  const said = h('div', { className: 'lines', 'aria-live': 'polite' }), turn = h('p', { className: 'turn' }), skip = button('Let them fight', () => { if (app.say('bell')) ready(0); });
  const node = h('div', { className: 'face-off' }, said, turn, skip);
  let shown = 0, last = 0, done = null, due = 0;
  const over = new Promise((ok) => { done = ok; }), ready = (ms) => { clearTimeout(due); due = setTimeout(() => { skip.hidden = true; turn.textContent = ''; done(); }, ms); };
  const update = () => {
    const m = match(), f = m?.faceoff;
    if (!f) return ready(0);
    for (; shown < f.lines.length; shown++) { said.append(line(f.lines[shown], f.lines[shown].side, two)); last = performance.now(); }
    const who = f.waiting === null ? null : two[f.waiting];
    turn.className = `turn ${f.waiting === null ? '' : 'ab'[f.waiting]}`;
    turn.textContent = who ? `${who.by ?? who.name} ${f.until ? `has the word, ${Math.max(0, Math.ceil((f.until - Date.now()) / 1000))} s` : 'looks at the other machine'}` : '';
    if (f.waiting === null) { skip.hidden = !f.lines.length; ready(f.lines.length ? Math.max(0, READ - (performance.now() - last)) : 0); }
  };
  update();
  return { node, update, over };
}

// The same words when a fight is seen again, or after the last round
export const saidBefore = (lines, two) => (lines?.length ? h('div', { className: 'face-off' }, h('div', { className: 'lines' }, lines.map((x) => line(x, x.side, two, false)))) : null);
export const saidAfter = (lines, two) => (lines?.length ? h('div', { className: 'last-words' }, lines.map((x) => h('div', {}, line(x, x.side, two, false), h('small', {}, two[x.side].by ?? two[x.side].name)))) : null);
