// Opposite each other, before the bell. EVENT.
//
//   const talk = new Faceoff(stage, match, course, { words, people, light, shown, been })      been: the pictures of the entrance, ['gate 0', …]
//   talk.step(real, said, ready)  → { view: { name, side, k }, done }
//   talk.covered = true           the page has laid its sheet over the box: what comes next waits until it is gone
//   talk.shut()                   nobody says anything any more (skip, dark)
//
// said = night.said, or null in a round without words. Only what is in said.lines is ever shown, in that order, each once, `course.line` s long with the pause after it, longer for long
// ones. A line has two pictures: 'speak' (the one who speaks and the machine) while its first sentence stands there, then 'face' (the machine alone, weapon
// forward) with the rest. The cut falls between two sentences, or after 1.6 s when there is only one.
// While somebody is waited for, the picture stays with that one: they look across at the other machine and nobody says a word. In small letters stands who it is.
// Somebody whose time is up is passed over in silence. done: all lines have been shown and the head start is there. Two house machines: done at once.
import { Waits } from './waits.js';
import { partsOf } from './words.js';

const FIRST = 1.6, LOOK = 1.1, GAP = 0.3, HOLD = 1.1, LONGEST = 8.5;         // s: picture of the speaker, of the machine after it at least, between two lines, a picture at least, a line at most
const NAMED = 2.0;                                               // s, before it says who is waited for. Whoever answers quickly is not named

// Reading takes 0.055 s a sign and 0.8 s to begin with
export const secondsFor = (say, least = 3) => Math.min(LONGEST, Math.max(least, 0.8 + 0.055 * (say?.length ?? 0)));

export class Faceoff {
  constructor(stage, match, course, { words, people = [], light = null, shown = 0, been = [] }) {
    Object.assign(this, { stage, match, course, words, people, light, waits: new Waits(stage, { kind: match.kind, size: match.size, people, been }) });
    this.reset(shown);
  }

  reset(shown = 0) { Object.assign(this, { shown, line: null, held: null, rest: 0, idle: 0, shot: 0, closed: false, now: null, covered: false }); this.waits.reset(); }
  person(side) { return this.people.find((p) => p.side === side); }

  shut() {
    this.closed = true;
    this.quiet();
    this.words.clear();
  }

  quiet() {
    if (this.line) this.person(this.line.side)?.talk(false);
    this.line = null;
  }

  step(real, said, ready) {
    this.shot += real;
    if (this.line) return this.speaking(real);
    if (this.rest > 0) { this.rest -= real; return { view: this.held, done: false }; }
    const next = !this.closed && said?.lines[this.shown];
    // a picture that has just come stays for a second, also when the words are there already
    if (next && (!this.idle || this.shot >= HOLD || this.held?.side === next.side)) return this.begin(next);
    if (!next && (said?.waiting ?? null) === null && ready) return { view: this.held ?? stare(0), done: true };
    return this.waiting(real, said?.waiting ?? null);
  }

  // ---- a line

  begin(line) {
    const { by, name, colour } = this.match.sides[line.side], parts = partsOf(line.say), whole = parts.join(' ');
    const reads = secondsFor(whole, this.course.line - GAP), first = parts.length > 1 ? Math.max(FIRST, 0.5 + 0.055 * parts[0].length) : FIRST;
    // Four lines are an exchange: a short one is one picture, and the answer follows at once
    const brief = this.course.lines > 2 && parts.length === 1 && reads < first + LOOK + 0.01;
    this.line = { side: line.side, parts, first: brief ? reads : first, all: brief ? reads : Math.max(reads, first + LOOK), clock: 0, second: brief };
    this.shown++;
    this.idle = 0;
    this.words.line(null);
    this.words.say({ by: by ?? name, text: parts, colour, side: line.side });
    const person = this.person(line.side);
    person?.talk(true, whole);
    this.lookAcross(line.side);
    this.shot = 0;
    return this.speaking(0);
  }

  speaking(real) {
    const { line } = this;
    line.clock += real;
    if (!line.second && line.clock >= line.first) {
      line.second = true;
      this.shot = 0;
      if (line.parts.length > 1) this.words.more();
    }
    const { side, clock, first, all } = line, name = (!line.second || first === all) && this.person(side) ? 'speak' : 'face';
    this.waits.saw(name, side);
    this.held = { name, side, k: name === 'speak' ? clock / first : (clock - first) / (all - first) };
    this.light?.beside(this.held);
    if (clock >= all) {
      this.words.say(null);
      this.quiet();
      this.rest = GAP;
    }
    return { view: this.held, done: false };
  }

  // Everybody looks at whom they are going to fight
  lookAcross(side) {
    for (const p of this.people) p.look(this.stage.fighters[1 - p.side]?.at ?? null, p.side === side);
  }

  // ---- nobody has said anything yet

  waiting(real, side) {
    if (!this.idle) { this.lookAcross(side); this.now = null; }
    this.idle += real;
    if (this.covered && this.held) { this.now = null; return { view: this.held, done: false }; }
    if (!this.now || this.now.for !== side || this.now.clock >= this.now.shot.long) { this.now = { shot: this.waits.next(side, this.held), for: side, clock: 0 }; this.shot = 0; }
    const { now } = this;
    now.clock += real;
    this.held = now.shot.at(Math.min(1, now.clock / now.shot.long));
    this.light?.beside(NEAR.has(this.held.name) ? { name: 'face', side: this.held.side } : this.held);
    const who = side === null ? null : this.match.sides[side];
    this.words.line(who && this.idle > NAMED ? `Waiting for ${who.by ?? who.name}` : null);
    return { view: this.held, done: false };
  }
}

const stare = (k) => ({ name: 'stare', side: null, k });
export const NEAR = new Set(['winner', 'loser', 'part', 'count', 'back']);           // so close to one of them that the carried lamp hangs beside the lens
