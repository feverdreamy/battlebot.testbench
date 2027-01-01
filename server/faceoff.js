// The words of a match. Before the first bell the two builders stand opposite each other: one is asked first, by lot, and the
// other answers. After the last round each may say one sentence more. Nobody's words are made up: whoever says nothing in time
// stands there in silence, and so do house machines. The fight is worked out meanwhile and waits for nobody.
import { tally } from './remember.js';
import { oneLine, sleep } from './util.js';

const LONGEST = 160;           // characters
const LAST = 45e3;             // ms after the last round in which a last word counts
const SIGHT = 8000;            // ms the picture of the other machine may take before somebody is asked without it
const HOLD = 4000;             // ms the working out of the fight waits for these pictures at most
const TURNS = { bot: 1, mech: 2 };          // how often each of them is asked
const QUICK = 10e3;            // ms: when a first line takes longer, nobody is asked a second time

export class FaceOff {
  constructor(ring) {
    this.ring = ring;
    this.app = ring.app;
    this.timer = null;
    this.looks = [];           // promises of what each of the two sees of the other machine
    this.sights = new Map();   // the same as it was drawn: who sees which machine -> promise
  }

  // Before the first round. m.faceoff is what the page sees of it: { lines: [{ side, say, t }], waiting: side or null, until }, t in
  // seconds from its beginning. A match that comes back after a restart goes on where it was
  // seen: both know already what stands opposite them (duel.js has shown it). written: whoever drives live writes the program for the first round between his first
  // word and his second, and nobody is asked a second time before both are done with that
  open(m, { seen = false, written = null } = {}) {
    const { words = 0, limits } = m.options;
    if (m.round !== 1 || !words || ![0, 1].some((side) => this.speaker(m, side))) return;
    const first = m.faceoff?.first ?? Math.floor(Math.random() * 2);
    m.faceoff = { lines: m.faceoff?.lines ?? [], waiting: null, until: null, first, step: m.faceoff?.step ?? 0, steps: 2 * (TURNS[limits?.kind] ?? 1), from: Date.now() };
    this.looks = [0, 1].map((side) => (this.speaker(m, side) && !seen ? this.look(m, side) : null));
    this.written = written;
    this.next(m);
  }

  speaker(m, side) {
    const agent = this.ring.owner(side ? m.b : m.a);
    return agent?.entered ? agent : null;
  }

  // What one of them sees of the other machine: a picture from outside, or words for somebody who can't take in pictures
  async look(m, side) {
    const seen = await this.sightOf(this.speaker(m, side), side ? m.a : m.b);
    return seen && { picture: seen.picture && this.app.gallery.keep(Buffer.from(seen.picture)), sight: seen.sight };
  }

  // Drawn once, however often it is asked for
  sightOf(agent, id) {
    const { design, rev, made } = this.app.store.robot(id), words = agent.eyes.vision !== true || !!agent.driver, key = JSON.stringify([agent.id, id, rev, made, words]), { sights } = this;
    if (!sights.has(key)) {
      sights.set(key, this.app.pool.run('look', { design, options: { view: 'iso', labels: false }, from: 'iso', words, outside: true }, { owner: agent.id }).catch((error) => {
        console.error(`No picture for the face-off: ${error.message}`);
        sights.delete(key);
        return null;
      }));
      if (sights.size > 8) sights.delete(sights.keys().next().value);
    }
    return sights.get(key);
  }

  // A fight that is worked out leaves little of a full computer for anything else, so both pictures are drawn before it begins: while the two still stand on the Match page (ahead.js), or
  // right after Start (ring.js). Resolves when they are there, or after HOLD
  async drawn(a, b, words = this.app.options.words) {
    const both = [[a, b], [b, a]].map(([own, other]) => { const agent = this.ring.owner(own); return words && agent?.entered && this.app.store.robot(other) ? this.sightOf(agent, other) : null; });
    if (both.some(Boolean)) await Promise.race([Promise.all(both), sleep(HOLD)]);
  }

  next(m) {
    this.ask(m).catch((error) => { console.error('The face-off:', error); this.close(m); });
  }

  async ask(m) {
    const f = m.faceoff, on = () => { while (f.step < f.steps && !this.speaker(m, this.turn(f))) f.step++; };
    on();
    if (f.step >= 2 && f.slow) return this.close(m);              // a second line would cost more waiting than it is worth
    if (this.written && f.step >= 2 && f.step < f.steps) {
      const { step } = f, { written } = this;
      f.waiting = f.until = this.written = null;
      this.app.sync();
      await written;
      if (this.ring.match !== m || f.step !== step) return undefined;
      on();
    }
    const { step } = f, side = this.turn(f);
    if (step >= f.steps) return this.close(m);
    f.waiting = side;
    f.until = null;                                               // the time runs from the moment it is asked
    this.app.sync();
    const seen = step < 2 ? await Promise.race([this.looks[side], sleep(SIGHT)]) : null, agent = this.speaker(m, side);
    if (this.ring.match !== m || f.step !== step || f.waiting !== side) return undefined;
    if (!agent) return this.pass(m);
    const { words } = m.options, heard = f.lines.at(-1), them = m.sides[1 - side];
    f.asked = Date.now();
    f.until = f.asked + words * 1000;
    const about = step < 2 ? `Opposite you: ${them.robot}, built by ${them.by}${them.model && them.by !== 'the house' ? ` (${them.model})` : ''}. ${tally(this.app, agent, side ? m.a : m.b)}` : null;
    const silent = step > 0 && this.speaker(m, 1 - side);
    const said = heard && heard.side !== side ? `${them.by} says: "${heard.say}"` : null;
    agent.tell([
      `THE FACE-OFF. The bell has not gone yet. ${said ? 'It is your turn to answer.' : silent ? `${them.by} ${f.lines.some((line) => line.side !== side) ? 'says nothing more' : 'has said nothing'}. It is your turn.` : 'You speak first.'}`, about, seen?.sight, said,
      `say {"text": "…"} within ${words} s: one or two sentences to ${them.by}, ${LONGEST} characters at most, heard by everybody watching. Whoever says nothing stands there in silence. Then call wait.`,
    ].filter(Boolean).join('\n'), 'words', { picture: seen?.picture ?? null });
    this.app.sync();
    this.timer = setTimeout(() => this.pass(m), words * 1000);
    return undefined;
  }

  turn(f) {
    return (f.first + f.step) % 2;
  }

  // On to the next one
  pass(m) {
    clearTimeout(this.timer);
    if (this.ring.match !== m || m.faceoff.waiting === null) return;
    this.unasked(m);
    if (m.faceoff.step < 2 && Date.now() - (m.faceoff.asked ?? 0) > QUICK) m.faceoff.slow = true;
    m.faceoff.step++;
    this.next(m);
  }

  // A question nobody has read yet is no question any more
  unasked(m) {
    for (const side of [0, 1]) this.speaker(m, side)?.take((item) => item.kind === 'words');
  }

  // Everything is said, or the bell goes: the page says so, or it has shown the fight already
  close(m = this.ring.match) {
    clearTimeout(this.timer);
    const f = m?.faceoff;
    if (!f || (f.waiting === null && f.step >= f.steps)) return;
    this.unasked(m);
    Object.assign(f, { waiting: null, until: null, step: f.steps });
    this.app.sync();
  }

  // Resolves when this side has said its last word here, or as many as `turns`, or will not be asked: then it can be asked for something else (duel.js)
  async spoken(side, turns = Infinity) {
    const f = () => this.ring.match?.faceoff, left = () => Array.from({ length: Math.max(0, Math.min(f().steps, 2 * turns) - f().step) }, (_, k) => (f().first + f().step + k) % 2);
    while (f() && left().includes(side)) await sleep(250);
  }

  // Somebody who was going to speak has left the benches
  left() {
    const m = this.ring.match, side = m?.faceoff?.waiting;
    if (typeof side === 'number' && m.faceoff.until && !this.speaker(m, side)) this.pass(m);
  }

  // An agent has said something. → what it is told, or null when it was not a word of the match
  heard(agent, text) {
    const m = this.ring.match, side = m ? [0, 1].find((i) => this.speaker(m, i) === agent) : undefined;
    if (side === undefined) return null;
    const { say, cut } = short(text), f = m.faceoff, other = this.speaker(m, 1 - side), rest = cut ? ` Only this much of it was heard, ${LONGEST} characters at most: "${say}"` : '';
    if (f?.waiting === side && f.until) {
      f.lines.push({ side, say, t: Math.round((Date.now() - f.from) / 100) / 10 });
      const more = f.step + 1 < f.steps && other;
      if (!more) other?.tell(`${agent.name} says: "${say}"`, 'info');       // whoever is asked next reads it there
      this.pass(m);
      this.ring.keep();           // only now: after a restart nobody is asked again who has spoken
      return `Said${other ? `, and ${m.sides[1 - side].by} heard it` : ''}.${rest} Now call wait.`;
    }
    if (this.mayStillSpeak(agent)) {
      m.last.lines.push({ side, say });
      if (m.phase === 'done') this.app.store.said(m.fightId, m.last.lines);       // before that there is no record of it yet
      other?.tell(`After the fight ${agent.name} says: "${say}"`, 'info');
      if (m.phase === 'done' && ![0, 1].some((i) => this.speaker(m, i) && this.mayStillSpeak(this.speaker(m, i)))) this.ring.soon();
      this.app.sync();
      return `Said${other ? `, and ${m.sides[1 - side].by} heard it` : ''}.${rest}`;
    }
    return null;
  }

  // ---- after the last round

  // → ms for which the next match waits for them
  over(m) {
    if (m.options.words && [0, 1].some((side) => this.speaker(m, side))) m.last = { lines: m.last?.lines ?? [], until: Date.now() + (this.app.quick ? m.options.words * 1000 : LAST) };
    return m.last && [0, 1].some((side) => this.speaker(m, side) && !m.last.lines.some((line) => line.side === side)) ? m.last.until - Date.now() : 0;
  }

  // The last bell has gone and the page still shows the end of it. The report comes with `over`, and says it once more to whoever has not spoken
  lastWords(m, { winner = null }, wins) {
    if (!m.options.words || ![0, 1].some((side) => this.speaker(m, side))) return;
    m.last = { lines: [], until: Date.now() + LAST };
    for (const side of [0, 1]) {
      const them = m.sides[1 - side], how = winner === null ? 'Nobody won this round' : winner === side ? 'You have won' : `${them.robot} has won`;
      this.speaker(m, side)?.tell([
        `THE LAST BELL has gone. ${how}${m.bestOf > 1 ? `, and the match stands at ${wins[side]} to ${wins[1 - side]}` : ''}. The hall is still looking at the two machines.`,
        `say {"text": "…"} now, if you like: one sentence to ${them.by} and whoever is watching, ${LONGEST} characters at most. Then call wait: your report comes in a moment.`,
      ].join('\n'), 'words');
    }
  }

  mayStillSpeak(agent) {
    const m = this.ring.match;
    if (!m?.last || !['showing', 'done'].includes(m.phase) || Date.now() > m.last.until) return false;
    const side = [0, 1].find((i) => this.speaker(m, i) === agent);
    return side !== undefined && !m.last.lines.some((line) => line.side === side);
  }

  invitation(agent) {
    if (!this.mayStillSpeak(agent)) return null;
    const m = this.ring.match, them = m.sides[this.speaker(m, 0) === agent ? 1 : 0];
    return `One sentence to ${them.by} and whoever is watching, if you like, in the next ${Math.ceil((m.last.until - Date.now()) / 1000)} s: say {"text": "…"}.`;
  }

  // For the page. last: what was said after the last round
  public(m) {
    const f = m.faceoff;
    return { faceoff: f ? { lines: f.lines, waiting: f.waiting, until: f.until, first: f.first } : null, last: m.last?.lines ?? null };
  }
}

// As much of it as fits: whole sentences, or else whole words
function short(text) {
  const all = oneLine(text, 1000);
  if (all.length <= LONGEST) return { say: all, cut: false };
  const head = all.slice(0, LONGEST + 1), sentence = Math.max(...['. ', '! ', '? '].map((end) => head.lastIndexOf(end)));
  if (sentence > LONGEST / 3) return { say: head.slice(0, sentence + 1), cut: true };
  return { say: `${head.slice(0, Math.max(head.lastIndexOf(' '), LONGEST / 2)).slice(0, LONGEST - 2).trimEnd()} …`, cut: true };
}
