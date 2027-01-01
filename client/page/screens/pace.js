// Time on the tape, including the short rest after each bell. Round starts are read from the recording:
// a count can carry on into the rest, so multiplying a round number by thirty will not find them.
import { nowAt } from '../../box/buffer.js';
import { h } from '../system/pieces.js';
import { clock } from '../system/words.js';

export function roundChoices(fights, id, rounds = []) {
  const record = fights.find((f) => f.id === id);
  const series = record?.match ? fights.filter((f) => f.match === record.match).sort((a, b) => a.round - b.round) : [];
  const choices = [];
  if (rounds.length > 1) for (const { n, from } of rounds) choices.push({ id, at: from, name: `Round ${n}` });
  if (series.length > 1) for (const f of series) {
    choices.push({ id: f.id, at: 0, name: `${rounds.length ? 'Fight' : 'Round'} ${f.round}` });
  }
  return choices;
}

export function replayRounds(app, id, rounds = [], play = null) {
  const choices = roundChoices(app.state.fights, id, rounds);
  if (!choices.length) return null;
  const label = rounds.length === 1 ? 'Replay a fight' : 'Replay a round';
  const select = h('select', { className: 'pick-round', 'aria-label': label },
    h('option', { disabled: true, selected: true }, label), choices.map((c) => h('option', {}, c.name)));
  select.onchange = () => {
    const c = choices[select.selectedIndex - 1];
    select.selectedIndex = 0;                          // the same one may be chosen again
    if (!c) return;
    if (play && c.id === id) play(c.at);
    else app.go({ at: 'fight', id: c.id, tab: c.at });
  };
  return select;
}

export function passage(app, ring, ruler) {
  const { tape } = ring.arena, live = ring.live;
  const here = h('b'), there = h('b');
  const stamp = (label, time) => h('span', { className: 'stamp' }, h('span', {}, label), time);
  const play = (t) => { ring.seek(t); ring.pause(false); };
  const jump = live && h('button', {
    type: 'button', className: 'link now',
    onclick: () => {
      const t = nowAt(tape);
      if (t > ring.t) ring.seek(t);
      ring.pause(false);
    },
  }, 'Go to now');
  const row = h('div', { className: 'passage' }, stamp('Watching', here), ruler, stamp(live ? 'Fought' : 'Length', there), jump);
  let listed = false, previous = '';
  const update = (t) => {
    const at = clock(Math.floor(t)), far = clock(Math.floor(tape.until));
    if (jump) {
      const caught = !ring.paused && nowAt(tape) <= t;
      if (jump.disabled !== caught) jump.disabled = caught;
    }
    if (!live && !listed && tape.ended) {
      listed = true;
      const select = replayRounds(app, ring.fight, tape.rounds, play);
      if (select) row.append(select);
    }
    const words = `${at} of ${far}`;
    if (words === previous) return;
    previous = words;
    here.textContent = at;
    there.textContent = far;
    ruler.setAttribute('aria-valuetext', words);
    ruler.setAttribute('aria-valuemax', Math.ceil(tape.until));
  };
  update(ring.t);
  return { row, update };
}
