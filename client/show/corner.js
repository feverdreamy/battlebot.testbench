// Between two rounds of a mech fight, and the wait before its first bell. FLOW.
//
//   const corner = new Corner(stage, match, { words, people, light, replay })
//   corner.due()               → the round whose bell has rung and after which there is another one, or null. Asked in every picture of the fight
//   corner.begin(round, why)   round: { n, from, to } of the tape, null before the first bell. why: the engine broke in the next one while somebody watched
//   corner.step(real)          → { view, rate, done }. done: the bell
//   corner.duel(state)         what the server says about the two (t: 'duel'): sides[k].thinking = { since, until } or null
//   corner.stop()              everything as it was, at once: somebody seeks, or does not want to see it
//
// The next round may be shown when its line is on the tape. Until then something is seen that belongs here anyway, a piece of three or four seconds at a time,
// and the bell may come at every cut: nobody notices that it waits. In this order:
//   again   the hardest blow of the round, from another side       broke   what it broke, close, with one line that names it
//   work    the two who drive, each with a clock for as long as they think. While there is time to fill it goes round: them, their machines, another blow
//   plan    what each of them tries next, in their own words, if they said something        stands   both, how it stands, the next round
// nextPiece() is all of that order and knows of no picture (test/corner.mjs).
import { blowOf } from '../../sim/scale.js';
import { overOf } from '../box/tape.js';
import { readyRound } from '../box/buffer.js';
import { read } from '../page/screens/blows.js';
import { NEAR as CLOSE_BY, secondsFor } from './faceoff.js';
import { LOOKS } from './light.js';
import { moments } from './replay.js';
import { legible } from './words.js';

export const LEAST = 8;                                  // s from one bell to the next
export const LENGTH = { void: 4.5, broke: 3.0, work: 3.6, face: 3.0, wide: 3.2, stands: 2.8, look: 5 };
const SOON = 1.8;                                        // s after which a piece that only fills the time may be cut
const SHUT = 0.2;                                        // s before the end of the breath at which the corner begins: the last picture there is on a tape that stops there
const NEAR = 0.6;                                        // s between two different blows
const DIM = { lamps: [0.5, 0.5, 0.42], spots: [0, 0], hall: 0.55 }, CLOSE = { lamps: [0.3, 0.3, 0.26], hall: 0.4 };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// What goes round while there is time to fill. Pieces that have nothing to show are left out
const FILL = ['work 0', 'work 1', 'face 1', 'again', 'work 0', 'broke', 'work 1', 'face 0', 'wide'];
// Once all of that has been seen: what there is besides, no picture twice in an evening (waits.js), and the two of them only now and then
const LONG = ['look', 'look', 'again', 'work 0', 'look', 'broke', 'look', 'look', 'work 1', 'look'];

/**
 * Which piece comes now. has: { again, broke: how many different ones there are, plans: [sides], void: is there something to say about a round that did not
 * count }. been: the pieces so far. ready: the next round can be shown. spent: s since the bell. first: this is the wait before the first bell.
 * → 'work 0' …, or null: the bell.
 */
export function nextPiece({ has, been, ready, spent, first = false }) {
  const many = (name) => been.filter((x) => x.startsWith(name)).length;
  if (has.void && !many('void')) return 'void';
  if (has.again && !many('again')) return 'again';
  if (has.broke && !many('broke')) return 'broke';
  if (!ready || (!first && spent + LENGTH.stands < LEAST && !has.plans.some((k) => !been.includes(`plan ${k}`)))) {
    for (let n = been.filter((x) => x.endsWith('*')).length, tries = 0; tries < FILL.length; n++, tries++) {
      const at = n + (been.skipped ?? 0), piece = at < FILL.length ? FILL[at] : LONG[(at - FILL.length) % LONG.length], name = piece.split(' ')[0];
      if ((name === 'again' || name === 'broke') && has[name] <= many(name)) { been.skipped = (been.skipped ?? 0) + 1; n--; continue; }
      return name === 'look' ? `look ${many('look')}*` : `${piece}*`;                                 // the star: it only fills the time
    }
  }
  for (const k of has.plans) if (!been.includes(`plan ${k}`)) return `plan ${k}`;
  return first || many('stands') ? null : 'stands';
}

const STYLE = `
.corner-clock, .corner-stand { position: absolute; opacity: 0; transition: opacity .16s linear; }
.corner-clock { bottom: calc(8.4cqh + var(--under, 0px)); } .corner-stand { top: calc(5.4cqh + var(--over, 0px)); }
.corner-clock.on, .corner-stand.on { opacity: 1; transition-duration: .28s; }
.corner-clock.a, .corner-stand.a { left: calc(10cqh + var(--left, 0px)); } .corner-clock.b, .corner-stand.b { right: calc(10cqh + var(--right, 0px)); text-align: right; }
.corner-clock h2, .corner-stand h2 { margin: 0; font-weight: 700; line-height: 1.15; }
.corner-clock h2 { font-size: max(18px, 3.6cqh); } .corner-clock b { display: block; margin-top: .4cqh; font-size: max(34px, 9.6cqh); font-weight: 800; line-height: .95; letter-spacing: -.02em; }
.corner-stand h2 { font-size: max(24px, 5.6cqh); font-weight: 800; } .corner-stand p { margin: .7cqh 0 0; font-size: max(15px, 3cqh); font-weight: 600; line-height: 1.3; }
.corner-round { left: 0; right: 0; top: calc(5cqh + var(--over, 0px)); text-align: center; font-size: max(26px, 6.2cqh); font-weight: 800; letter-spacing: -.012em; }
`;
const node = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Corner {
  constructor(stage, match, { words, people = [], light, replay = null, waits = null, now = Date.now }) {
    this.waits = waits; this.before = null;
    Object.assign(this, { stage, match, words, people, light, player: replay, now, state: null, passed: 0, on: false, told: new Set() });
  }

  // ---- the tape

  get rounds() { return this.stage.tape?.head?.rounds ?? null; }                                  // { n, seconds, rest } of a fight that comes in rounds
  get bell() { return this.stage.tape.bell ?? null; }
  after(n) { return this.stage.tape.rounds?.find((r) => r.n === n + 1) ?? null; }
  /** Can what follows be shown to its end? */
  get ready() { return readyRound(this.stage.tape, this.after(this.round?.n ?? 0)); }

  due() {
    const { rounds } = this, { tape, t } = this.stage;
    if (!rounds) return null;
    const round = tape.round(t), over = round && overOf(tape, round);
    if (!round || over === null || round.n <= this.passed || round.n >= rounds.n || t < over - SHUT - 0.02 || (this.bell !== null && this.bell <= over + 1e-3)) return null;
    return round;
  }

  /** As far as the tape may run now: to the end of the breath after the bell. null: as far as it goes */
  get gate() {
    const { rounds } = this, { tape, t } = this.stage;
    if (!rounds || this.playing) return null;
    let round = this.on ? this.round : tape.round(t);
    if (!round) return 0;
    if (!this.on && round.n <= this.passed) round = this.after(this.passed);                       // its bell has rung again, and the tape still stands a little before it
    const over = round ? overOf(tape, round) : null;
    return over === null || round.n >= rounds.n || (this.bell !== null && this.bell <= over + 1e-3) ? null : over - SHUT;
  }

  // ---- the course

  duel(state) { this.state = state; }
  /** J from which on a blow is one, as the referee and the pilots count */
  get least() { return blowOf(Math.min(...[0, 1].map((side) => this.stage.fighters[side]?.model.mass ?? 13.6))); }
  thinks(side) { return this.state?.sides?.[side]?.thinking ?? null; }
  person(side) { return this.people.find((p) => p.side === side) ?? null; }

  begin(round, why = null) {
    Object.assign(this, { on: true, round, why, spent: 0, been: [], piece: null, clock: 0 });
    const { tape } = this.stage;
    this.story = round ? read({ head: tape.head, events: tape.events, result: null, bell: round.to + 1 }) : null;
    this.broke = round ? this.damage(round) : [];
    if (why) this.told.add(why);
    this.light.follow(null);
    if (round) this.light.to(DIM, 0.6);
    for (const p of this.people) p.mood('break');
  }

  has() {
    const { round } = this, next = (round?.n ?? 0) + 1, back = this.stage.tape.backs?.findLast((b) => b.n === next && b.retry !== false);
    // the next round broke before anybody has seen it: that is said as well, whenever it happens
    if (back && !this.told.has(back)) { this.told.add(back); this.why ??= { n: back.n, before: true }; }
    const from = this.after(round?.n ?? 0)?.from ?? Infinity;
    this.plans = this.stage.tape.events.filter((e) => e.e === 'plan' && e.text && Math.abs(e.t - from) < 0.05);
    return { again: round && this.player ? this.blows().length : 0, broke: this.broke.length, plans: this.plans.map((e) => e.side), void: Boolean(this.why), next };
  }

  step(real) {
    this.spent += real;
    this.clock += real;
    if (!this.piece) { const done = this.next(); if (done) return done; }
    const { piece, clock } = this;
    if (piece.play) {
      const { rate, done } = this.player.step(real);
      if (done) this.ends();
      return { view: null, rate: done ? 0 : rate, done: false };
    }
    if (piece.clock) this.runs(piece.side);
    const view = piece.shot ? piece.shot.at(clamp(clock / piece.shot.long)) : { ...piece.view, k: clamp(clock / piece.seconds) };
    if (piece.shot) this.before = view;
    this.light.beside(view.name === 'works' ? { ...view, name: 'speak' } : piece.shot && CLOSE_BY.has(view.name) ? { name: 'face', side: view.side } : view);        // a face, wherever it is seen from
    if (clock >= piece.seconds || (piece.fills && clock >= SOON && this.ready)) this.ends();
    return { view, rate: 0, done: false };
  }

  next() {
    const name = nextPiece({ has: this.has(), been: this.been, ready: this.ready, spent: this.spent, first: !this.round });
    if (name === null) { this.stop(); return { view: { name: 'stare', side: null, k: 1 }, rate: 0, done: true }; }
    this.been.push(name);
    const [kind, side] = name.replace('*', '').split(' '), piece = this[`_${kind}`](side === undefined ? null : Number(side));
    this.piece = { fills: name.endsWith('*'), side: side === undefined ? null : Number(side), ...piece };
    this.clock = 0;
    this.piece.begin?.();
    return null;
  }

  ends() {
    if (this.playing) { this.playing = false; this.player.stop(); this.light.to(DIM, 0); }
    this.piece = null;
    this.hide();
  }

  hide() {
    this.words.clear();
    for (const n of [...(this.clocks ?? []), ...(this.stand ?? []), this.title]) n?.classList.remove('on');
  }

  stop() {
    if (!this.on) return;
    if (this.piece) this.ends();
    this.light.follow(null);
    this.light.carry(0);
    this.passed = this.round?.n ?? 0;
    this.on = false;
  }

  reset() { this.stop(); this.passed = 0; }

  // ---- what there is to show

  /** Blows, the hardest first: of this round, and when there is much time of the ones before. The same moment is not shown twice in one corner. Two tonnes that went over
   *  are one, and that may end in the breath after the bell, where the live picture had to stop */
  blows() {
    const { round } = this, { track } = this.player.director, falls = this.stage.size === 'large', all = [{ from: round.from, to: falls ? overOf(this.stage.tape, round) ?? round.to + 0.2 : round.to + 0.2, falls }, { from: 0, to: round.from, falls }].flatMap((span) => moments(track, { ...span, least: this.least / track.unit }).sort((a, b) => b.J - a.J));
    const list = [];
    for (const m of all) if (!list.some((x) => Math.abs(x.t - m.t) < NEAR)) list.push(m);
    return list.slice(0, 4);
  }

  /** What broke in it: the worst thing on each side, the worst of all first. → [{ side, item, text, more }] */
  damage({ from, to }) {
    const list = this.story.moments.filter((m) => m.t >= from && m.t <= to + 1 && m.broke && m.items?.length).sort((a, b) => b.weight - a.weight), sides = new Set();
    return list.filter((m) => !sides.has(m.side) && sides.add(m.side)).map((m) => ({ side: m.side, item: m.items[0], text: m.head, more: m.more }));
  }

  // ---- the pieces: { view, seconds, begin, clock, play }

  _void() {
    const { n, before } = this.why, line = `The game itself broke in round ${n}. ${before ? 'It does not count and is fought again' : 'Nobody loses by that, it begins again'}.`;
    return { view: { name: 'floor', side: null }, seconds: Math.max(LENGTH.void, secondsFor(line)), begin: () => { this.light.to(CLOSE, 0.3); this.words.line(line); } };
  }

  _again() {
    const nth = this.been.filter((x) => x.startsWith('again')).length - 1, moment = this.blows()[nth];
    if (!moment) return { view: { name: 'floor', side: null }, seconds: 0 };
    return { play: true, begin: () => { this.playing = true; this.light.to(LOOKS.full, 0); this.player.play(moment, { looks: 1 }); } };
  }

  _broke() {
    const { side, item, text } = this.broke[this.been.filter((x) => x.startsWith('broke')).length - 1];
    return { view: { name: 'part', side, item }, seconds: Math.max(LENGTH.broke, secondsFor(text)), begin: () => { this.light.to(CLOSE, 0.2); this.light.follow(side, 0.7); this.words.line(text); } };
  }

  // Whoever drives, at work. A house machine has nobody: then it is the machine
  _work(side) {
    const { stage } = this, person = this.person(side), nth = this.been.filter((x) => x === `work ${side}*`).length - 1;
    if (!person) return this._face(side);
    const views = person.place === 'cab' ? ['cab', 'speak'] : ['works', 'works'], name = views[nth % views.length];
    return { view: { name, side, across: nth % 2 === 1 }, side, clock: true, seconds: LENGTH.work, begin: () => { this.dark(); person.look?.(stage.fighters[side].at); this.names(side); } };
  }

  _face(side) { const nth = this.been.filter((x) => x === `face ${side}*`).length; return { view: { name: 'face', side, across: nth % 2 === 0 && nth > 0 }, seconds: LENGTH.face, begin: () => { this.dark(); this.light.follow(side, 0.5); } }; }
  // Something of the two and of the hall that nobody has seen tonight. Not their drawings: after the first bell they do not stand on them any more
  _look() {
    let shot = null;
    for (let k = 0; this.waits && k < 9 && (!shot || shot.what === 'plan'); k++) shot = this.waits.next(null, this.before);
    return shot && shot.what !== 'plan' ? { shot, seconds: Math.min(LENGTH.look, shot.long), begin: () => this.dark() } : this._wide();
  }
  // Both from a corner of the box, from the nearest one that is not beside them. From inside, where no post of the wall stands before them
  inside(high) {
    const { stage } = this, half = stage.place.size / 2, near = 0.36 * half, at = stage.fighters.map((f) => f.at), far = (c) => at.map((p) => Math.hypot(p.x - c[0], p.y - c[1]));
    const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => [x * 0.84 * half, y * 0.8 * half, high * half])).sort((a, b) => (Math.min(...far(a)) < near) - (Math.min(...far(b)) < near) || Math.max(...far(a)) - Math.max(...far(b)));
    return corners[0];
  }
  _wide() {
    return { view: { name: 'stare', side: null, at: this.inside(this.stage.place.size > 12 ? 0.3 : 0.42) }, seconds: LENGTH.wide, begin: () => { this.light.follow(null); this.light.to(DIM, 0.2); } }; }

  // They say it with the headset up: once it is down they lie where their machine lies, behind the wall
  _plan(side) {
    const { text } = this.plans.find((e) => e.side === side), { by, name, colour } = this.match.sides[side], person = this.person(side);
    return { view: { name: !person ? 'face' : person.place === 'cab' ? 'speak' : 'works', side }, seconds: secondsFor(text, 2.4), begin: () => { this.dark(); this.words.say({ by: by ?? name, text, colour, side }); } };
  }

  // Both, how it stands, and which round comes: the picture into which the bell rings
  _stands() {
    return { view: { name: 'stare', side: null, at: this.inside(this.stage.place.size > 12 ? 0.14 : 0.18) }, seconds: LENGTH.stands, begin: () => { this.light.follow(null); this.light.to(DIM, 0.2); for (const p of this.people) p.mood('closed'); this.standing(); } };
  }

  dark() { this.light.follow(null); this.light.to(CLOSE, 0.2); }

  // ---- what is written

  root() {
    if (!document.getElementById('corner-style')) document.head.append(Object.assign(node('style', '', STYLE), { id: 'corner-style' }));
    if (this.clocks) return;
    const { root } = this.words;
    this.clocks = ['a', 'b'].map((k) => node('div', `corner-clock ${k}`));
    this.stand = ['a', 'b'].map((k) => node('div', `corner-stand ${k}`));
    this.title = node('div', 'corner-round');
    root.append(...this.clocks, ...this.stand, this.title);
  }

  names(side) {
    this.root();
    const { by, name, colour, house } = this.match.sides[side], h = node('h2', '', by ?? name);
    if (house) return this.clocks[side].classList.remove('on');                  // a pilot of the house has no thinking time, so there is no clock to show
    h.style.color = legible(colour);
    this.clocks[side].replaceChildren(h, node('b'));
    this.clocks[side].classList.add('on');
    this.words.shade?.(true);
    this.runs(side);
  }

  // A clock beside somebody who thinks. Whoever has answered is ready, and it is the other one or the box they wait for
  runs(side) {
    const own = this.state?.sides?.[side], since = own?.thinking?.since, b = this.clocks?.[side]?.children?.[1], text = since ? time(Math.max(0, (this.now() - since) / 1000)) : own?.gone ? 'Has left' : own && !own.house ? 'Ready' : '';
    if (b && b.textContent !== text) b.textContent = text;
  }

  standing() {
    this.root();
    const { round, story, stage } = this, t = round.to + 1, next = round.n + 1;
    this.stand.forEach((box, side) => {
      const { name, colour } = this.match.sides[side], h = node('h2', '', name), own = story.blows.filter((b) => b.by === side && b.t <= t && b.J >= this.least), most = Math.round(Math.max(0, ...own.map((b) => b.J)));
      h.style.color = legible(colour);
      box.replaceChildren(h, node('p', '', own.length ? `${own.length} blow${own.length > 1 ? 's' : ''} landed, the hardest ${most.toLocaleString('en-US')} J` : 'No blow landed yet'), node('p', '', story.stands(side, t).join(', ') || 'Nothing broken'));
      box.classList.add('on');
    });
    this.title.textContent = next === this.rounds.n ? 'The last round' : `Round ${next} of ${this.rounds.n}`;
    this.title.classList.add('on');
    this.words.shade?.(true);
  }

  dispose() { this.on = false; }
}
