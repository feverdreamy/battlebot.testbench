// The course of one round, from the dark box to the drawing on the result sheet. EVENT (who owns what: client/show/stage.js).
//
//   const night = new Night(stage, director, { match, round, said, crew, pilot, replay, words, void: why, resume })
//       said          what has been said already, as in night.faceoff(state)
//       crew, pilot   the classes that make a character (client/crew) and one with a headset (show/pilot.js). Without them plain figures stand there
//   night.begin({ at })   the picture is up. at: null for the evening, or a second of the tape to open at (an old fight opens at 0: at the bell)
//   night.step(real)      once in every picture, before the machines are placed. Says in which phase we are, turns the lamps, asks for a view
//   night.view            { name, side, k, still } for the camera (show/camera.js), or null: the director chooses by himself (the fight)
//   night.rate            how fast the tape runs: 0 before the bell and after the end, 1 in the fight. The director may make it slower, nobody makes it faster
//   night.skip()          one press: to the dark before the lamps, or to the wait for the head start when that is not there yet. After the bell of the end:
//                         to the drawing. Pressed there again: to the sheet
//   night.faceoff(state)  what the server says, whenever it changes: { lines: [{ side, say, t }], waiting: side | null, until: ms | null, first: side } or null
//   night.last(words)     after the last round: [{ side, say }], at most one each (state.match.last). null: nobody is asked. []: somebody may still speak
//   night.void(why)       the engine broke: this round does not count and is worked out again. Then a new Night with { void: why } for the new tape, or,
//                         before the bell, with { resume: night.memory() }: it goes on where it was and nobody notices
//   night.on(name, fn)    'phase' (its name), 'done'
//   night.duel(state)     a mech fight that is driven live: who of the two is thinking, and since when (t: 'duel'). Between its rounds is `corner` (corner.js)
//   night.back(line)      the engine broke in a round that somebody has seen a part of: it is said, and the same round begins again
//   night.sheet(taken)    the drawing over the wreck, see finish.js
//   night.jump(t)         somebody seeks: everything before the bell is over, lamps on, no words
//   night.evening()       'from the beginning' of an old fight, or back before second 0
//   night.phase           one of PHASES
//
// match = { kind: 'bot' | 'mech', size: 'small' | 'large', bestOf, wins: [0, 0], sides: [{ name, by, colour, kg, record: { won, lost, drawn }, house, avatar, changed }] }
// round = 1 …. From the second on the course is SHORT.
// A number, a name or a word that is not in match, tape or faceoff is not shown. A field that is missing leaves its line out.
import { Corner } from './corner.js';
import { Entrance, scribeStart } from './entrance.js';
import { Faceoff } from './faceoff.js';
import { Finish } from './finish.js';
import { Light, LOOKS } from './light.js';
import { people } from './people.js';
import { Words } from './words.js';

// Every phase and the method that plays it
const PLAY = {
  load: 'wait', entrance: 'comeIn', faceoff: 'faceEachOther', dark: 'goDark', lamps: 'countDown', fight: 'fighting', corner: 'between', over: 'runOut', replay: 'onceMore',
  words: 'lastTalk', wreck: 'drawIt', done: 'rest', void: 'broken',
};
export const PHASES = Object.keys(PLAY);
const EVENING = new Set(['load', 'entrance', 'faceoff', 'dark', 'lamps']);

// Seconds. All of it is 20 for small bots, 23 for small mechs, 26 for large ones (four lines).
// most: how long the bell waits for a head start that does not come
export const COURSE = {
  bot: {
    small: { entrance: 10.0, line: 3.0, lines: 2, dark: 1.0, lamps: 3.0, most: 40 },
    large: { entrance: 10.0, line: 3.0, lines: 2, dark: 1.2, lamps: 3.0, most: 45 },
  },
  mech: {
    small: { entrance: 7.6, line: 2.8, lines: 4, dark: 1.0, lamps: 3.0, most: 40 },
    large: { entrance: 9.4, line: 3.0, lines: 4, dark: 1.2, lamps: 3.0, most: 45 },
  },
};
export const SHORT = { entrance: 2.4, lines: 0, dark: 0.6, lamps: 3.0 };      // rounds 2 …: both drawings, dark, lamps, bell: 6 s

// The lamps go on one after the other: A stands in light, B, the floor between them. Shares of course.lamps
const COUNTDOWN = [['three', 0], ['pair', 1 / 3], ['between', 2 / 3]];
const SHUT = 0.2;                       // s of nothing between the hatches and the bell
const LOOKS_BETWEEN = 3;                 // pictures between two looks at whoever writes the first round
const HEADSET = 0.56;                    // s until a headset is down (show/pilot.js, WEARS). One sees it come down after the last word; then it gets dark
const SETTLE = { rung: 0.1, bare: 1.8 };        // s to look on after the last picture of the tape. Older tapes end with the last blow, newer ones run on by themselves

export class Night {
  constructor(stage, director, options = {}) {
    const { match = null, round = 1, resume = null } = options;
    Object.assign(this, { stage, director, round, resume, options });
    this.match = complete(match, stage);
    this.course = { ...COURSE[this.match.kind][this.match.size], ...(round > 1 || options.void ? SHORT : {}) };
    this.listeners = { phase: [], done: [] };
    this.phase = 'load';
    this.clock = 0;
    this.rate = 0;
    this.view = null;
    this.faceoff(options.said);
    const words = this.words = options.words ?? new Words(stage), light = this.light = new Light(stage);
    const crowd = this.people = options.people ?? people(stage, this.match, options) ?? [];
    this.way = new Entrance(stage, this.match, { seconds: this.course.entrance, round, short: !this.course.lines, people: crowd, light });
    this.talk = new Faceoff(stage, this.match, this.course, { words, people: crowd, light, shown: resume?.shown ?? 0, been: this.way.course.shots.map(([, name, side]) => `${name} ${side ?? ''}`.trim()) });
    this.finish = new Finish(stage, this.match, { words, people: crowd, light, replay: options.replay ?? null, round, decided: () => this.decided });
    this.corner = new Corner(stage, this.match, { words, people: crowd, light, replay: options.replay ?? null, waits: this.talk.waits });
    this.wrote = []; this.looked = null;                    // writes()
    this.hears();
    scribeStart(stage, this.match);
    light.to(LOOKS.black, 0);
  }

  hears() {
    const fighting = (fn) => (e) => { if (this.phase === 'fight') fn(e); }, { stage } = this;
    stage.on('count', fighting((e) => this.finish.count(e)));
    stage.on('hit', (e) => { for (const p of this.people) p.hit?.(e); });
    stage.on('ref', fighting((e) => this.finish.referee(e)));
    stage.on('bell', fighting((e) => this.ends(e)));
    stage.on('end', () => { if (this.phase === 'fight') this.ends(null); this.tapeOver = this.clock; });
    stage.on('rest', fighting(() => { stage.sound.play('hornEnd'); stage.place.cheer(0.7); }));         // the bell of a round
    stage.on('dry', () => this.pause(true));
    stage.on('wet', () => this.pause(false));
  }

  on(name, fn) { this.listeners[name].push(fn); return this; }

  go(phase) {
    if (phase === this.phase) return;
    Object.assign(this, { phase, clock: 0, closing: null, rate: phase === 'fight' || phase === 'over' ? 1 : 0 });
    for (const fn of this.listeners.phase) fn(phase);
    if (phase === 'done') for (const fn of this.listeners.done) fn();
  }

  // ---- what comes from outside

  faceoff(state) { this.said = { lines: [], waiting: null, until: null, first: 0, ...state }; }
  last(words) { this.finish.last(words); }
  duel(state) { this.corner.duel(state); }
  begin({ at = null } = {}) { if (at === null) this.evening(); else this.jump(at); }

  evening() {
    this.words.clear();
    this.finish.reset();
    this.corner.reset();
    this.talk.reset(this.resume?.shown ?? 0);
    Object.assign(this, { shut: false, lit: 0, paused: null, tapeOver: null, brokenBy: null });
    const { phase = 'entrance' } = this.resume ?? {};
    this.resume = null;
    this.phase = 'load';
    this.way.begin();
    if (phase !== 'entrance' || this.nothing) { this.way.stand(); this.go('faceoff'); } else this.go('entrance');
  }

  // What the Night for the new tape of the same round has to know, so that nobody notices the change. null: the bell has rung, everybody has seen something
  memory() {
    if (!EVENING.has(this.phase)) return null;
    return { phase: this.phase === 'load' || this.phase === 'entrance' ? 'entrance' : 'faceoff', shown: this.talk.shown };
  }

  jump() {
    this.way.end();
    for (const p of this.people) { p.show(true); p.mood('fight', true); }                         // a replay, or somebody who comes in late: they are driving already
    this.words.clear();
    this.corner.reset();
    this.finish.reset();
    this.light.follow(null);
    this.light.to(LOOKS.full, 0);
    Object.assign(this, { paused: null, tapeOver: null, view: null });
    this.go('fight');
  }

  skip() {
    const { phase } = this;
    if (phase === 'load' || phase === 'entrance' || phase === 'faceoff') {
      this.talk.shut();
      this.way.stand();
      if (phase !== 'faceoff' || this.ready) this.go(this.ready ? 'dark' : 'faceoff');
    } else if (phase === 'corner') {
      if (this.corner.ready) { this.corner.stop(); this.bell(); }
    } else if (phase === 'over' || phase === 'replay' || phase === 'words') {
      this.finish.stop();
      this.go(this.drawn ? 'wreck' : 'done');
    } else if (phase === 'wreck') { this.words.clear(); this.go('done'); }
  }

  void(why) {
    this.brokenBy = why;
    if (EVENING.has(this.phase)) return;                         // nobody has seen anything yet: they stand opposite each other a little longer
    this.finish.reset();
    this.light.follow(null);
    this.light.to(LOOKS.count, 0.2);
    this.words.clear();
    this.words.line('The game itself broke. This round does not count and is fought again.');
    this.go('void');
  }

  back(line) {
    this.corner.stop();
    this.words.clear();
    this.go('corner');
    this.corner.begin(this.stage.tape.rounds.find((r) => r.n === line.n - 1) ?? null, line);
  }

  // The tape has run out while it is still being worked out. A break and not a fault: less light, and whoever is waited for by name
  pause(on) {
    if (this.phase !== 'fight' || on === Boolean(this.paused)) return;
    this.paused = on ? { clock: 0 } : null;
    this.rate = on ? 0 : 1;
    this.light.to(on ? LOOKS.count : LOOKS.full, on ? 0.8 : 0.07);
    this.mood(on ? 'break' : 'fight');
    if (!on) this.words.line(null);
  }

  // ---- how it stands

  get ready() { return !this.brokenBy && (this.stage.ahead?.ready ?? true); }

  // Is there nothing on this tape to be fought about? After an engine that broke three times there are a head and an end only
  get nothing() { const { tape } = this.stage; return Boolean(tape?.ended) && (tape.length ?? 0) < 0.5; }

  // Was this the round that decided the match? The rule of the server (seriesOver in server/ring.js): most of the rounds, or a lead that cannot be made up.
  // Level after the last one: up to two more
  get decided() {
    const { bestOf } = this.match, winner = this.stage.tape?.result?.winner ?? null, wins = this.match.wins.map((n, k) => n + (k === winner ? 1 : 0)), lead = Math.abs(wins[0] - wins[1]);
    if (Math.max(...wins) >= Math.ceil(bestOf / 2)) return true;
    return this.round < bestOf ? lead > bestOf - this.round : lead > 0 || this.round >= bestOf + 2;
  }

  // The drawing round the wreck comes once, after the last round, and only when somebody lost
  get drawn() { return this.decided && !this.nothing && (this.stage.tape?.result?.winner ?? null) !== null; }

  mood(name) { for (const p of this.people) p.mood(name); }

  // ---- every picture

  step(real) {
    this.clock += real;
    this[PLAY[this.phase]](real);
    for (const p of this.people) p.step(real);
    for (const p of this.people) p.cropped(this.view);
    this.light.step(real);
    this.words.step(real);
  }

  wait() { this.view = { name: 'sheet', side: null, k: 0 }; }

  comeIn() {
    this.view = this.way.at(this.clock);
    if (this.clock < this.course.entrance) return;
    // nobody has anything to say and nobody has to be waited for: the dark comes at once
    const quiet = !this.course.lines || (!this.said.lines.length && this.said.waiting === null);
    this.go(quiet && this.ready ? 'dark' : 'faceoff');
  }

  faceEachOther(real) {
    if (this.closing !== null) { if (this.clock - this.closing >= HEADSET) this.go('dark'); return; }
    const enough = this.ready || (this.clock > (this.course.most ?? COURSE.bot.small.most) && !this.brokenBy && !this.corner.rounds);
    const { view, done } = this.writes() ? this.corner.step(real) : this.talk.step(real, this.course.lines ? this.said : null, enough);
    this.view = view;
    if (!done) return;
    if (!this.people.some((p) => p.pilot)) { this.go('dark'); return; }
    this.closing = this.clock;
    this.mood('closed');
  }

  // Nobody is saying anything and the first round is still being written or worked out. Whoever writes is seen at it, both of them once; then LOOKS pictures of their machines and of the
  // hall, none of them twice (waits.js), and the two again from the other side. When nobody writes any more there is only the rest of it to see
  writes() {
    const { corner, talk, said } = this, words = talk.line || talk.rest > 0 || said.waiting !== null || said.lines[talk.shown];
    if (words || !corner.rounds) { this.leavesThem(); this.looked = null; return false; }          // they are only asked for words when both have climbed in
    if (corner.on) {
      if (corner.piece || corner.been.length < this.wrote.length + 2) return true;
      this.leavesThem();
      this.looked = { n: 0, last: null };
    }
    const writing = corner.thinks(0) || corner.thinks(1), ended = talk.now && talk.now.clock >= talk.now.shot.long;
    this.looked ??= writing ? null : { n: 0, last: null };
    if (this.looked) {
      if (ended && talk.now !== this.looked.last) { this.looked.last = talk.now; this.looked.n++; }
      if (!writing || !ended || this.looked.n < LOOKS_BETWEEN) return false;
      this.looked = null;
    }
    this.words.line(null);
    corner.begin(null);
    corner.been = Object.assign([...this.wrote], { skipped: -this.wrote.length });                // it goes on where it was, so that they are seen from the other side
    return true;
  }
  // been: what has been seen of the two at work
  leavesThem() { const { corner } = this; if (corner.on && !corner.round) this.wrote = [...corner.been]; corner.stop(); }

  goDark(real) {
    if (this.clock <= real) {
      this.corner.stop();
      this.talk.shut();
      this.light.to(LOOKS.dark, 0.18);
      this.mood('dark');
    }
    this.view = { name: 'stare', side: null, k: 0, still: true };
    this.way.leave(this.clock);
    if (this.clock >= this.course.dark) this.go('lamps');
  }

  countDown() {
    const { lamps, dark } = this.course;
    this.view = { name: 'stare', side: null, k: Math.min(1, this.clock / lamps), still: true };
    if (!this.shut) this.way.leave(this.clock + dark);
    while (this.lit < COUNTDOWN.length && this.clock >= COUNTDOWN[this.lit][1] * lamps) this.light.to(LOOKS[COUNTDOWN[this.lit++][0]], 0.07);
    if (!this.shut && this.clock >= lamps - SHUT) { this.shut = true; this.way.end(); }
    if (this.clock >= lamps) this.bell();
  }

  // The horn is sounded by the arena when 'fight' follows 'lamps'
  bell() {
    this.light.to(LOOKS.full, 0.07);
    if (this.nothing) { this.go('words'); return; }
    this.mood('fight');
    this.view = null;
    this.go('fight');
  }

  fighting(real) {
    const round = this.corner.due();
    if (round) { this.finish.rise(); this.go('corner'); this.corner.begin(round); return this.between(0); }
    this.view = this.finish.counting();
    this.finish.saying(real);
    if (this.paused) this.view = this.waitsFor((this.paused.clock += real));
  }

  between(real) {
    const { view, rate, done } = this.corner.step(real);
    Object.assign(this, { view, rate });
    if (done) this.bell();
  }

  // Between two stretches of a mech fight: whoever is waited for in the picture, and its name in small letters
  waitsFor(clock) {
    const { waiting } = this.said, side = waiting ?? Math.floor(clock / 6) % 2, who = waiting === null ? null : this.match.sides[waiting];
    this.words.line(who ? `${who.by ?? who.name} is deciding` : null);
    return this.people.some((p) => p.side === side) ? { name: 'speak', side, k: (clock % 6) / 6 } : { name: 'stare', side: null, k: (clock % 6) / 6 };
  }

  ends(event) {
    this.paused = null;
    this.rung = Boolean(event);
    if (!event) { this.stage.sound.play('end_horn'); this.stage.place.cheer(1); }         // a bell on the tape is rung by the arena
    this.go('over');
    this.finish.bell(event);
  }

  // The tape is over: the blow that decided it once more, and then whoever won
  runOut() {
    this.view = this.finish.after();
    if (this.tapeOver === null || this.clock < this.tapeOver + (this.rung ? SETTLE.rung : SETTLE.bare)) return;
    this.go(this.finish.again() ? 'replay' : 'words');
  }

  onceMore(real) {
    const { rate, view = null, done } = this.finish.replaying(real);
    Object.assign(this, { rate, view });
    if (done) this.go('words');
  }

  lastTalk(real) {
    const { view, done } = this.finish.talking(real);
    this.view = view;
    if (done) this.go(this.drawn ? 'wreck' : 'done');
  }

  drawIt(real) {
    const { view, done } = this.finish.drawing(real);
    this.view = view;
    if (done) this.go('done');
  }

  rest(real) { this.view = this.finish.still(real); }
  broken() { this.view = { name: 'stare', side: null, k: 0 }; }

  sheet(taken) { return this.finish.sheet(taken); }

  dispose() {
    for (const p of this.people) p.dispose();
    this.corner.dispose();
    this.words.dispose();
    this.finish.dispose();
  }
}

// Every field that somebody may leave out has a place, and nothing is put into it that nobody has said
function complete(match, stage) {
  const { kind = stage.kind ?? 'bot', size = stage.size ?? 'small', bestOf = 1, wins = [0, 0] } = match ?? {};
  const sides = [0, 1].map((k) => {
    const told = match?.sides?.[k] ?? {}, own = stage.tape?.head?.sides?.[k] ?? {}, fighter = stage.fighters?.[k];
    return {
      ...told, name: told.name ?? told.robot ?? fighter?.name ?? own.robot ?? '', by: told.by || own.by || null, colour: told.colour ?? own.colour ?? fighter?.colour ?? '#e8ebee',
      kg: told.kg ?? stage.tape?.head?.robots?.[k]?.mass ?? null, record: told.record ?? null, house: Boolean(told.house),
    };
  });
  return { ...match, kind, size, bestOf, wins, sides };
}
