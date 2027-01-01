// A fight that is driven live by the agents that built the machines: the match of Testbench (match.js there) in the arena of
// this game. For the ring it has the face of arena.js: fight() takes two designs and gives every line of the tape as soon as it
// exists, then { result, story, facts, seed }. In between it asks both agents for one stretch after the other.
//
// Testbench hides the thinking behind the tape: its physics computes 15 seconds in a moment, and the agents write while they are
// watched. Our machines cost about as much time as they are seen. So three things are different here:
//   AHEAD    the question for the next stretch goes out when the one before begins to be computed, not when it is over. The first one of all goes out as soon as
//            both have climbed in and each has said a word: its programs are written while the two are looked at, and fought while the last words are said. It is the
//            whole first round, for nobody can know more in the middle of it than at its beginning (whoever is asked ahead has seen nothing of it yet)
//   ROUNDS   the page waits for { k: 'round', ready }. A live viewer that can refill its buffer may start the first round
//            earlier. Between later rounds the waiting belongs in the corner (client/show/corner.js)
//   AGAIN    whoever is late does not stand there with his guard up, as in Testbench: here a machine that stands is counted out.
//            The program it had runs once more
// The words before the first bell belong to faceoff.js alone; a side is asked for its first stretch when it has said its first one, and for
// the second when it has said its last.
// A watch fault first cuts the tape back to a checkpoint in the worker. When that fails too, the same programs fight
// the round again from its bell. After the third void round it is no contest, as in sim/index.js.
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { HOUSE } from '../sim/drive/house.js';
import { sees, through } from './eyes.js';
import { OVER, RULES, MANUAL, backInfo, codeAsk, invite, roundInfo } from './duel-text.js';
import { NURSERY } from './pool.js';
import { oneLine, sleep } from './util.js';

const MOST_WAIT = 46;                                  // s a call stays open, as in Testbench: longer and some programs hang up
const SILENCE = 90;                                    // s without a sign of life from the thread while it computes: it is stuck
const REST = 150;                                      // s without a fight, and the thread goes with all its memory
const STAYS = 45 * 60e3;                               // ms: but not while somebody waits here with a large machine
const LEAD = 2.5;                                      // s between a round that is ready and its bell, at least: it gets dark and the lamps come on, or both are shown as they stand there (client/show/night.js, corner.js)
const OPENING = 5;                                     // s of the first round in hand for a page that can refill during a fight
const LOOKS = 2.5;                                     // s of the fight between two looks at whether it is time to ask for the next programs
const LEAVES = 3000;                                   // ms a thread has to put down a fight nobody wants. Then it goes, and another one builds the next two
const middle = (all) => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0;

export class Duels {
  constructor(app, { rest = REST, file, stay = () => false, ready = null } = {}) { Object.assign(this, { app, rest, file, stay, ready, on: null, thread: null }); }       // file: the worker's, for tests. ready: the folder of the finished machines

  /** A machine that has just been handed in is put together in advance. Not while a fight is on: the thread has enough to do. */
  getReady(design, limits = null) {
    if (this.on || this.closed) return;
    this.hire().ask('ready', { design, limits }).catch(() => {});
    this.goLater();
  }

  /** As in arena.js: both put together, and the first line of the tape they would have. */
  stand(a, b, options) {
    if (this.on || this.closed) return Promise.reject(new Error('A fight is on.'));
    const head = this.hire().ask('stand', { a, b, options });
    this.goLater();
    return head;
  }

  hire() {
    if (!this.thread || this.thread.closed) this.thread = new Thread(this.file, this.ready);
    return this.thread;
  }
  goLater() { this.used = Date.now(); this.look(); }
  // stay(): somebody here has a large machine that waits for its fight. Putting two mechs together again takes minutes on a full computer
  look() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (this.on) return; if (Date.now() - this.used < STAYS && this.stay()) this.look(); else this.leave('Nobody needed it any more.'); }, this.rest * 1000);
    this.timer.unref?.();
  }
  leave(why) { this.thread?.close(why); this.thread = null; }

  // stands(n): how many of the two are put together until then, as in arena.js
  fight(id, a, b, options, line, stands = null) {
    if (this.on) return Promise.reject(new Error('Another fight is still on.'));
    clearTimeout(this.timer);
    const duel = this.on = new Duel(this.app, id, [a, b], options, line);
    duel.stands = stands;
    duel.hire = () => { duel.thread = this.hire(); };
    return duel.run().finally(() => {
      duel.close();
      this.on = null;
      this.goLater();
      if (process.env.KERF_DUEL_LOG) fs.writeFileSync(process.env.KERF_DUEL_LOG, JSON.stringify({ id, born: duel.born, notes: duel.notes, trace: duel.trace }));
    });
  }

  /** A fight that was begun ahead (ahead.js) and that nobody wants any more. The thread stays, with every machine it has put together, unless it is lost in thought. */
  async leaveIt() {
    const { on, thread } = this;
    if (!on) return;
    on.stop('Nobody wants it any more.');
    const heard = await Promise.race([thread.ask('leave').then(() => true, () => false), sleep(LEAVES)]);
    if (!heard && this.thread === thread) this.leave('Nobody wants it any more.');
    for (let k = 0; this.on === on && k < 100; k++) await sleep(10);
  }
  aloud() { if (this.on) { this.on.quiet = false; this.on.show(); } }
  get busy() { return Boolean(this.on); }

  stop() { if (this.on) { this.on.stop('The fight was stopped.'); this.leave('The fight was stopped.'); } }
  close() { this.closed = true; clearTimeout(this.timer); this.stop(); this.leave('The arena is closed.'); }
}

// The thread that computes it (duelworker.js). ask() gives it something to do and resolves with what came of it
class Thread {
  constructor(file = new URL('./duelworker.js', import.meta.url), ready = null) {
    this.calls = new Map(); this.n = 0; this.closed = null; this.alive = Date.now();
    this.file = file;
    this.heard = () => {}; this.fell = () => {};       // whoever has it at the moment
    this.worker = new Worker(file, { resourceLimits: NURSERY, workerData: { ready } });
    this.worker.unref();
    this.worker.on('message', (m) => {
      this.alive = Date.now();
      if (m.n === undefined) return this.heard(m);
      const call = this.calls.get(m.n);
      this.calls.delete(m.n);
      if (!this.calls.size) this.worker.unref();
      return m.error ? call?.no(new Error(m.error)) : call?.yes(m.did);
    });
    this.worker.on('error', (error) => { this.close(`The arena crashed: ${error.message}`); this.fell(this.closed); });
    this.worker.on('exit', () => { if (!this.closed) { this.close('The arena stopped.'); this.fell(this.closed); } });
  }
  ask(act, data = {}) {
    return new Promise((yes, no) => {
      if (this.closed) return no(new Error(this.closed));
      this.worker.ref();
      this.calls.set(++this.n, { yes, no });
      this.alive = Date.now();
      return this.worker.postMessage({ n: this.n, act, ...data });
    });
  }
  close(why) { if (this.closed) return; this.closed = why; for (const call of this.calls.values()) call.no(new Error(why)); this.worker.terminate(); }
}

export class Duel {
  // options.owners: the agent of each side, or null for a machine of the house. options.before: what there is between them, in words
  // options.quiet: nobody has started it yet, and the page hears nothing of it (ahead.js)
  // options.talk: the face-off of the match (faceoff.js), { open(), spoken(side), heard(agent, text) }: all words belong to it
  constructor(app, id, designs, { owners = [null, null], before = 'You have not met before.', talk = null, rules = {}, seed = 1, quiet = false, ...options }, line) {
    Object.assign(this, { app, id, designs, options, before, talk, seed, quiet, line });
    this.rules = { ...RULES, ...rules };
    this.seconds = options.seconds;
    this.sides = designs.map((design, i) => ({ i, agent: owners[i], name: design.name, by: owners[i]?.name ?? 'the house', open: null, turn: Promise.resolve(), rehearsed: 0, took: [], programs: [], ready: !owners[i], report: null, gone: false }));
    this.part = 'ready';
    this.voided = [];
    this.given = [];                                    // the stretches of the round that is on, as they were handed in: { s, programs, notes }
    this.notes = [];                                    // when what was asked, answered and computed, for whoever measures: { at, what, … }
    this.born = Date.now();
  }

  note(what, more = {}) {
    const note = { at: (Date.now() - this.born) / 1000, what, ...more };
    this.notes.push(note);
    if (process.env.KERF_DUEL_LOG) fs.appendFileSync(`${process.env.KERF_DUEL_LOG}.txt`, `${JSON.stringify(note)}
`);
  }

  hire() { this.thread = new Thread(); }
  take() {
    this.hire();
    this.thread.fell = (why) => { if (!this.fighting) this.stop(why); };          // in a stretch it is like any other fault of the game: compute() says so, and back() begins the round again
    this.thread.heard = (m) => {
      if (m.stands !== undefined) return this.stands?.(m.stands);
      if (m.mark !== undefined) return this.middle?.(m);
      if (m.recovery) {
        const { to, first, keptEvents, why, t } = m.recovery;
        this.note('checkpoint', { round: this.round, t, to, why });
        return this.rewind(this.round, { to, first, keptEvents, why }, false);
      }
      if (m.line === undefined) return undefined;       // a sign of life and nothing else
      this.computed = m.t;
      if (m.mind) this.mind = m.mind;
      this.line(m.line, m.k);
      return this.clear();
    };
  }

  // kept: what the thread would need to stand where it stands, should it be another one
  async ask(act, data) {
    const did = await this.thread.ask(act, data);
    if (did?.past) this.kept = { past: did.past, seed: did.seed };
    return did;
  }

  /** What the thread is told at the beginning. */
  start() {
    const rounds = Math.ceil(this.seconds / this.rules.round);
    // the bell of the end rings when all rounds are fought. Between them the clock of the tape goes on while both come to rest
    return { id: this.id, a: this.designs[0], b: this.designs[1], options: { ...this.options, seed: this.seed, seconds: this.seconds + (rounds - 1) * this.rules.rest, rounds: { n: rounds, seconds: this.rules.round, rest: this.rules.rest } } };
  }

  // A few seconds in private, in a thread of its own, so that the fight that is being computed goes on
  async rehearse(side, code, theirs) {
    if (!code) return 'There is nothing to rehearse: put your program in "code".';
    const packed = this.aside && !this.aside.closed ? null : await this.ask('pack');
    if (packed) this.aside = new Thread(this.thread.file);
    const at = await this.ask('where');
    this.note('rehearsal', { side: side.i });
    try {
      const { text } = await this.aside.ask('rehearse', { id: this.id, packed, options: this.options, side: side.i, codes: side.i ? [theirs, code] : [code, theirs], at, seconds: this.rules.rehearsal });
      return `REHEARSAL, ${this.rules.rehearsal} seconds from where you both were just now. ${this.sides[1 - side.i].name} did what it did last. Both machines were whole in it, whatever they have lost by now.
${text}`;
    } catch (error) { return `The rehearsal broke off: ${error.message}`; }
  }

  stop(why) {
    if (this.stopped) return;
    this.stopped = why;
    clearInterval(this.pulse); clearInterval(this.looking);
    this.aside?.close(why);
    if (this.thread) { this.thread.heard = this.thread.fell = () => {}; }
    for (const side of this.sides) side.open?.close(null);
    this.halt?.(new Error(why));
  }

  close() { this.stop('The fight is over.'); for (const { agent } of this.sides) if (agent?.duel?.duel === this) agent.duel = null; this.show(); }

  // ---- what the page knows besides the tape: who is thinking since when, and nothing of what. Never a plan before it is fought
  state() {
    const over = this.part === 'over';                  // the page is still in the middle of it: nobody hears from here that it is over
    return { fightId: this.id, part: over ? 'fight' : this.part, round: this.round ?? 0,
      readyUntil: this.part === 'ready' ? this.readyUntil ?? null : null,
      ...(this.recovery && Date.now() - this.recovery.at < 9000 && { recovery: this.recovery }),
      sides: this.sides.map(({ name, by, open, ready, agent, gone }) => ({ name, by, ready, thinking: open && !over ? { since: open.at, until: open.until } : null, house: !agent, gone })) };
  }
  show() { if (!this.quiet) this.app.send?.({ t: 'duel', duel: this.stopped ? null : this.state() }); }

  // ---- asking. One question at a time for each of them; the next one waits until this one is answered or its time is up
  put(side, limit, text, n = null, sight = null) {
    const { agent } = side;
    const asked = side.turn.then(() => sight).then((picture) => {
      if (this.stopped || !agent || this.left(side)) return null;
      return new Promise((resolve) => {
        const at = side.asked = Date.now(), until = at + limit * 1000;
        const close = (answer) => {
          if (side.open !== open) return;
          clearTimeout(open.timer);
          side.open = null;
          side.took.push((Date.now() - at) / 1000);
          this.note('answer', { side: side.i, n, took: (Date.now() - at) / 1000, late: !answer });
          this.show();
          resolve(answer);
        };
        const open = side.open = { n, at, until, close, text: text(picture), mistakes: 0, timer: setTimeout(() => close(null), limit * 1000) };
        side.rehearsed = 0;
        this.note('ask', { side: side.i, n });
        agent.take((item) => item.kind === 'duel');     // an older question nobody answered is none any more
        agent.tell(open.text, 'duel', { picture: picture ? this.app.gallery?.keep(Buffer.from(picture)) ?? null : null });
        this.show();
      });
    });
    side.turn = asked.catch(() => {});
    return asked;
  }

  /** Has it gone home? Then nobody waits for it, and the program it had goes on driving. */
  left(side) {
    if (side.agent?.status !== 'gone') return false;
    if (!side.gone) { side.gone = true; this.note('gone', { side: side.i }); this.show(); }
    side.open?.close(null);
    return true;
  }

  // ---- the fight
  async run() {
    this.take();
    const halted = new Promise((_, no) => { this.halt = no; });
    halted.catch(() => {});
    this.pulse = setInterval(() => this.line('', 'pulse'), 20000);          // an empty line, so that no program between here and the page takes the silence for the end
    this.looking = setInterval(() => this.look(), 500);
    try { return await Promise.race([this.course(), halted]); } catch (error) { throw this.stopped ? new Error(this.stopped) : error; }
  }

  look() {
    for (const side of this.sides) this.left(side);
    if (this.computing && Date.now() - this.thread.alive > SILENCE * 1000) { const why = `The arena got stuck: nothing happened for ${SILENCE} seconds.`; this.thread.close(why); if (!this.fighting) this.stop(why); }
  }

  async course() {
    let now = await this.ask('open', this.start());
    this.note('open', { t: now.t });
    await this.everybodyIn(now);
    this.talk?.open(new Promise((yes) => { this.written = yes; }));                    // the second words of each come when both have written their first program
    now = await this.rounds(now);
    this.part = 'over';
    const end = await this.ask('end', { voided: this.voided, nobody: !!this.nobody });
    this.clear(true);
    this.note('end', { t: end.result.t, how: end.result.how });
    for (const { agent } of this.sides) if (agent && agent.status !== 'gone') agent.tell(OVER, 'duel');
    return end;
  }

  // In a match of mechs every machine is one, whether its design says so or not (core/robot.js)
  isMech(i) { return Boolean(this.designs[i].mech) || this.options.limits?.kind === 'mech'; }

  // The other machine from outside: what anybody in the hall sees. A picture for those who can see, words for the others. When there
  // is a face-off, faceoff.js shows it
  async lookAt(side) {
    if (!side.agent || this.app.ring?.match?.faceoff) return null;
    const design = this.designs[1 - side.i], words = !sees(side.agent);
    try {
      const out = await this.app.pool.run('look', { design, options: { view: 'iso', labels: false }, from: 'iso', words, outside: true }, { owner: side.agent.id });
      return { text: words ? out.sight ?? '' : `The picture is ${design.name} as it stands there.`, picture: out.picture ?? null };
    } catch { return null; }
  }

  // What he sees at that moment, over his own shoulder, for those who can see. The question does not wait for it longer than 3 s
  sight(side, now) {
    if (!side.agent || !sees(side.agent) || !now.poses) return null;
    const { i } = side, [me, foe] = [now.at[i], now.at[1 - i]], from = Date.now(), order = i ? [1, 0] : [0, 1];
    const view = [Math.atan2(me.y - foe.y, me.x - foe.x) * 180 / Math.PI + 18, 24];
    const drawn = this.app.pool.run('shoulder', { designs: order.map((k) => this.designs[k]), poses: order.map((k) => now.poses[k]), t: now.t, view }, { owner: side.agent.id })
      .then(({ picture }) => { this.note('seen', { side: i, took: (Date.now() - from) / 1000 }); return picture; }).catch(() => null);
    return Promise.race([drawn, sleep(this.rules.sight * 1000)]).then((picture) => picture || null);
  }

  async everybodyIn({ sheets, limbs }) {
    this.show();
    // the time runs from the moment the last of them has been called
    await Promise.all(this.sides.filter((side) => side.agent).map(async (side) => {
      const { agent, i } = side, them = this.sides[1 - i];
      agent.duel = new Pilot(this, side);
      const look = await this.lookAt(side);
      if (this.stopped || this.left(side)) return;
      side.invited = true;
      agent.tell(invite({ mine: side.name, theirs: them.name, by: them.by, before: this.before, look: look?.text, manual: MANUAL({ limbs: limbs[i], sheet: sheets[i], mech: this.isMech(i) }, this.seconds) }), 'duel', { picture: look?.picture ? this.app.gallery?.keep(Buffer.from(look.picture)) ?? null : null });
    }));
    this.readyUntil = Date.now() + this.rules.ready * 1000;
    this.show();
    const ok = await this.until(() => this.sides.every((s) => s.ready || s.gone), this.rules.ready);
    if (this.stopped) throw new Error(this.stopped);
    const out = this.sides.filter((s) => !s.ready);
    if (!ok || out.length) throw new Error(`${out.map((s) => s.by).join(' and ')} did not climb in.`);
    this.note('ready');
  }

  until(f, seconds) { return new Promise((yes) => { const end = Date.now() + seconds * 1000, look = () => (this.stopped || f() ? yes(!this.stopped) : Date.now() > end ? yes(false) : setTimeout(look, 50)); look(); }); }

  // ---- stretches: { n, round, from, to (seconds of the round), bell: it is the last of its round, last: of the fight }
  // 15 seconds each, as in Testbench. When the slower of the two needs long for his answers, a round is one stretch for both, and so is the first one when
  // somebody has to write for it
  get slow() { return Math.max(...this.sides.map((side) => middle(side.took))) > this.rules.slow; }
  stretchAfter(s) {
    const { round, stretch } = this.rules, open = !s || s.bell, no = open ? (s?.round ?? 0) + 1 : s.round, from = open ? 0 : s.to;
    if (open) this.length = this.slow || (no === 1 && this.sides.some((side) => side.agent)) ? round : stretch;
    const whole = Math.min(round, this.seconds - (no - 1) * round), to = Math.min(whole, from + this.length);
    return { n: s ? s.n + 1 : 0, round: no, from, to, bell: to >= whole, last: to >= whole && no * round >= this.seconds };
  }
  // when that is by the clock of the tape, which goes on while both roll out after a bell, and longer when one of them is being counted (duelworker.js, rest). bells: known once the round before is over
  begins(round) { return this.bells?.[round] ?? (round > 1 ? this.begins(round - 1) + this.rules.round + this.rules.rest : 0); }

  // Asks one of them for a stretch. stood: how things stood when it was asked, or a promise of that. runs: the stretch that is being fought meanwhile
  async code(side, s, stood, runs = null) {
    if (!side.agent) return { code: this.designs[side.i].driver?.words ?? HOUSE, plan: '' };
    if (s.n < 2) await this.talk?.spoken(side.i, s.n ? Infinity : 1);         // its words come first: one before the first program, the last one before the second
    const now = await stood;
    if (!now?.both || now.over) return null;                                  // it was over before anybody could be asked
    const limit = !s.n ? this.rules.first : this.isThere(side) ? this.rules.later : Math.min(this.rules.later, this.rules.slow);
    const answer = await this.put(side, limit, (picture) => {
      side.want = { at: this.begins(s.round) + s.from, seconds: s.to - s.from };
      return codeAsk({ s, rounds: Math.ceil(this.seconds / this.rules.round), runs, situation: now.both[side.i].text, report: side.report, late: side.late, again: side.programs.length > 0, limit, picture });
    }, s.n, this.sight(side, now));
    side.late = answer ? null : s;
    side.missed = answer ? 0 : (side.missed ?? 0) + 1;
    return answer;
  }

  /** Whoever let a question pass and did nothing about it, not even too late, or let two pass, is not waited for that long again. One try, and it has its time back */
  isThere(side) { return !side.missed || (side.missed < 2 && Math.max(side.tried ?? 0, side.agent.driver?.heard ?? 0) > side.asked + 1000); }

  async rounds(now) {
    let s = this.stretchAfter(null), next = Promise.all(this.sides.map((side) => this.code(side, s, now)));
    this.part = 'fight';
    for (;;) {
      const got = await next, bell = this.begins(s.round);
      if (this.stopped) throw new Error(this.stopped);
      if (!s.n) this.written?.();
      if (!s.from) this.given = [];
      this.round = s.round;
      this.show();
      this.note('stretch', s);
      if (s.bell) this.whole = { round: s.round, from: bell, to: bell + s.to, rest: s.last ? 0 : this.rules.rest };           // the last programs of this round are in
      // Who is quick is asked for the next one in the middle of a stretch that is a whole round, for then there is something to tell: as late as his answer is still there when that
      // stretch has been computed, and at half of it at the latest. Who is slow needs all the time there is
      const after = s.last ? null : this.stretchAfter(s), half = s.to - s.from > this.rules.stretch && !this.slow && this.sides.some((side) => side.agent), run = half ? { ...s, at: s.from } : s;
      s.looks = half ? Array.from({ length: Math.floor(this.rules.stretch / LOOKS) }, (_, k) => bell + s.from + (k + 1) * LOOKS) : [];
      const then = half ? new Promise((yes) => { this.middle = (m) => {
        const at = m.t - bell, takes = 1.2 * Math.max(...this.sides.map((side) => middle(side.took)));
        if (m.mark !== undefined && at < s.from + this.rules.stretch - 0.1 && (s.to - at) / this.pace() > takes) return;
        this.middle = null;
        if (m.reports) { run.at = Math.round(at); m.reports.forEach((text, i) => { this.sides[i].report = { text, s: { ...s, to: run.at } }; }); }
        yes(m);
      }; }) : now;
      next = after && Promise.all(this.sides.map((side) => this.code(side, after, then, run)));
      next?.catch(() => {});                             // nobody may be waiting for it any more
      const programs = got.map((answer, i) => { if (answer) this.sides[i].programs.push(answer.code); return answer?.code ?? null; });
      const notes = got.flatMap((answer, side) => (answer?.plan ? [{ e: 'plan', side, text: answer.plan }] : answer ? [] : [{ e: 'late', side, again: this.sides[side].programs.length > 0, ...(this.sides[side].gone && { gone: true }) }]));
      if (!s.from) notes.unshift({ e: 'round', n: s.round });
      this.given.push({ s, programs, notes });
      now = await this.fought(s.round);
      this.middle?.(now);                                // over before its middle
      if (s.bell) this.tellRound(s, now);
      if (this.nobody || now.over || !after) {
        if (!s.bell) this.whole = { round: s.round, from: bell, to: now.t, rest: 0 };              // over before its bell: that is all of this round
        for (const side of this.sides) side.open?.close(null);
        return now;
      }
      // The two may write ahead while the picture catches up. Only a complete round has a 'ready' line:
      // waiting between its two programs could leave the page waiting for the very thing we are holding.
      if (s.bell && !this.quiet) await this.seen(s.round, bell + s.to);
      s = after;
    }
  }

  async seen(round, to) {
    const since = Date.now(), left = () => this.app.ring?.waitForPicture?.(this.id, since, to);
    let ms = left();
    if (!ms) return;
    while (ms && !this.stopped) {
      await sleep(Math.min(ms, 200));
      ms = left();
    }
    this.note('watched', { round, to, seconds: (Date.now() - since) / 1000 });
  }

  // Computes the stretch that has just been handed in. When the engine breaks in it the whole round goes back to its bell and is
  // fought again with the same programs, twice at most
  async fought(round) {
    for (let k = this.given.length - 1; ;) {
      const now = await this.compute(this.given[k]);
      if (now.broken) { if (!await this.back(round, now.broken)) return now; k = 0; } else if (++k >= this.given.length || now.over) return now;
    }
  }

  async compute({ s, programs, notes }) {
    const bell = this.begins(s.round);
    this.began = { at: Date.now(), t: bell + s.from, took: this.mind?.took ?? 0 };
    this.computing = this.fighting = true;
    try {
      let now = await this.ask('stretch', { to: bell + s.to, bell, programs, notes, last: s.bell, final: s.last, marks: [...s.looks] });
      const pace = now.pace.fight / Math.max(0.01, now.pace.wall - (now.pace.thought ?? 0)), { rounded } = now;
      if (!now.broken) this.paces = [...(this.paces ?? []), pace].slice(-3);
      this.began = null;
      this.note('fought', { n: s.n, pace: now.pace, numbers: now.numbers, over: !!now.over, broken: now.broken ?? undefined });
      if (process.env.KERF_DUEL_LOG) (this.trace ??= []).push(...now.trace);
      now.reports.forEach((text, i) => { this.sides[i].report = { text, s }; });
      if (!now.over && !now.broken && s.bell && !s.last) {
        now = await this.ask('rest', { seconds: this.rules.rest });
        (this.bells ??= {})[s.round + 1] = now.t;
        (this.boundaries ??= {})[s.round + 1] = now.boundary;
      }
      if (s.bell && !now.broken) this.clear(true);          // whole, to its last frame
      return { ...now, rounded };
    } catch (error) {
      if (this.stopped || !this.thread.closed) throw error;
      this.began = null;                                 // the thread itself is gone. Nobody loses a fight by that either
      return { t: this.computed ?? bell, broken: { t: this.computed ?? bell, why: goneBy(this.thread.closed) } };
    } finally { this.computing = this.fighting = false; }
  }

  // Tell the page immediately, including while it is still opening the tape.
  // A checkpoint keeps the round ready. Only a retry takes its bell back.
  rewind(round, cut, retry) {
    const at = Date.now();
    this.computed = cut.to;
    this.recovery = { round, to: cut.to, at, retry };
    this.show();
    this.line(JSON.stringify({ k: 'back', n: round, ...cut, at, retry }), 'back');
  }

  // The worker could not recover in place. → may the round be fought again?
  async back(round, broken) {
    const to = this.begins(round), times = this.voided.filter((v) => v.round === round).length + 1, more = times <= this.rules.again;
    console.error(`Round ${round} of ${this.id} is void${more ? ' and fought again' : ''}: ${broken.why}`);
    this.voided.push({ round, t: broken.t, why: broken.why, seed: this.seed + times - 1 });
    this.note('void', { round, ...broken });
    const gone = this.thread.closed;                     // then another one takes over. After the third in one round the fight is off
    if (gone && !more) { this.stop(gone); throw new Error(gone); }
    this.nobody = !more;
    if (!more) return false;
    if (this.whole?.round === round) this.whole.said = false;
    this.rewind(round, { to, why: broken.why, ...this.boundaries?.[round] }, true);
    for (const { agent } of this.sides) agent?.tell(backInfo({ round, why: broken.why }), 'info');
    if (gone) this.take();
    this.computing = !gone;                              // a new one builds both machines first and says nothing meanwhile
    try { await this.ask('again', { bell: to, seed: this.seed + times, ...(gone && { start: { ...this.start(), ...this.kept } }) }); } finally { this.computing = false; }
    this.note('begun again', { round });
    return true;
  }

  tellRound(s, { rounded, over, broken }) {
    if (!rounded || over || broken || s.last) return;
    this.sides.forEach(({ agent }, i) => agent?.tell(roundInfo({ round: s.round, text: rounded[i] }), 'info'));
  }

  // s of the fight in a second, without what goes through a mech's head
  pace() {
    const { began, mind } = this, done = began ? this.computed - began.t : 0, live = done >= 2 ? [done / Math.max(0.001, (Date.now() - began.at) / 1000 - (mind?.took ?? 0) + began.took)] : [], known = [...(this.paces ?? []), ...live];
    return known.length ? Math.min(...known) : 0.5;
  }

  // The viewer reports its place while it is visible, even before the first bell.
  watching() {
    const now = Date.now();
    for (const page of this.app.clients ?? []) {
      if (!page.away && page.view?.fightId === this.id && now - page.view.heard < 6000) return true;
    }
    return false;
  }

  // By default wait for enough of a round that it should play without running dry. Its last programs
  // are in, and the page rings the bell no sooner than LEAD after it has heard of this.
  clear(over = false) {
    const { whole } = this;
    if (!whole || whole.said) return;
    // The pace goes up and down with whatever else the computer does: the slowest of the last three stretches and of this one counts,
    // and three tenths of that are kept in hand
    const { mind = { spent: 0, took: 0, left: 0 } } = this, pace = 0.7 * this.pace();
    const ahead = (this.computed ?? 0) - whole.from, long = whole.to - whole.from + whole.rest;        // with the breath after its bell
    // A small mech that goes down goes through its way up in its head first (sim/mech/rise.js), and for that long nothing comes. Each of them may do that once more, right now or in the last
    // second of the round, and as long as it is allowed to. What that costs is known as soon as somebody has done it; until then: a box with one mech in it, about half of a fight
    const held = mind.left * Math.max(mind.spent > 2 ? mind.took / mind.spent / 0.7 : 0, 0.5 / pace);
    const need = Math.min(long - (held ? 0.05 : 0.5), Math.max(2, held - LEAD + 2, long - pace * (long + LEAD - held)));
    if (!over && ahead < need) {
      // On a slow computer waiting for the whole round can hide an already recorded blow for minutes.
      // Only the page that reports its position knows how to cover gaps and refill while watching.
      if (whole.round !== 1 || ahead < OPENING || !this.watching()) return;
    }
    whole.said = true;
    this.line(JSON.stringify({ k: 'round', n: whole.round, from: whole.from, to: whole.to, ready: true }), 'round');
    this.note('round ready', { round: whole.round, computed: ahead });
  }
}

// why a thread ended, for people
const goneBy = (why) => (/memory/.test(why) ? 'the computer had no memory left for it' : /stuck/.test(why) ? 'nothing moved on any more' : 'the arena crashed');

// ---- the tools of an agent that sits in its machine. tools.js asks here first; what is not here goes on as always
class Pilot {
  constructor(duel, side) { Object.assign(this, { duel, side, agent: side.agent, hints: 0 }); }

  tool(name) { if (name !== 'wait') { this.hints = 0; this.side.tried = Date.now(); } return { ready: this.ready, submit: this.submit, rehearse: this.rehearse, wait: this.wait, say: this.say }[name]?.bind(this) ?? null; }

  async ready() {
    this.side.ready = true; this.duel.note('climbs in', { side: this.side.i }); this.duel.show();
    return this.news('You are in.');
  }

  // What comes next for it, or after a while that nothing has
  async news(first, signal = null, seconds = MOST_WAIT) {
    const { agent, side } = this;
    if (!agent.inbox.length) await agent.listen(seconds, signal);
    const items = agent.take((item) => !item.report);
    const text = items.map((item) => item.text).join('\n\n') || (side.open ? side.open.text : 'Nothing yet. Call wait.');
    return { text: [first, text].filter(Boolean).join('\n\n'), pictures: items.map((item) => item.picture && this.duel.app.gallery?.read(item.picture)).filter(Boolean), items };
  }

  async wait({ signal, args }) {
    // somebody who waits when it is his own move would wait for ever, so he is told. Whoever goes on doing nothing but that is told more slowly
    if (this.hint() && ++this.hints > 2) await sleep(4000);
    const hint = this.hint();
    return hint ? { text: hint } : this.news(null, signal, Math.min(270, Number(args?.seconds) || MOST_WAIT));
  }

  hint() {
    const { side, agent } = this;
    if (agent.inbox.length) return null;
    if (side.open) return `It is YOUR move, and everybody is waiting for you. ${this.left()}\n\n${side.open.text}`;
    return !side.ready && side.invited ? 'You have been called into the box. Call ready, and the face-off begins. If you have no tool of that name, say {"text": "ready"} does the same.' : null;
  }

  left() { const { open } = this.side; return open ? `You have ${Math.max(0, Math.round((open.until - Date.now()) / 1000))} seconds left.` : ''; }

  // The words of the match belong to faceoff.js. Anything else would tell the people watching how it goes on before they have seen it,
  // because the page is behind the fight
  async say({ args }) {
    const text = oneLine(args.text, 1000);
    if (this.side.invited && !this.side.ready && /^ready\W*$/i.test(text)) return this.ready();            // a program that asked for its tools before there were mechs may not have that one
    const said = text && this.duel.talk?.heard(this.agent, text);
    if (said) return this.news(said);
    return { text: `Nobody hears you from outside now. What you want to say in the fight, say in your program: say('...'). It is heard at that moment. ${this.left()}`, failed: true };
  }

  async submit({ args, signal }) {
    const { side, duel } = this, open = side.open;
    if (!args.code) return { text: 'You are in the box: submit takes { "code": "...", "plan": "..." } for your next stretch.', failed: true };
    if (!open) return { text: 'It is not time to submit yet. Call wait.', failed: true };
    if (open.mistakes < duel.rules.mistakes) {
      const { mistake } = await duel.ask('paper', { side: side.i, code: args.code, ...side.want }).catch((error) => { if (duel.stopped || !duel.voided.length && !duel.thread.closed) throw error; return {}; });      // nobody there who could try it: taken as it is
      if (mistake && side.open === open) { open.mistakes++; duel.note('mistake', { side: side.i }); return { text: `Not handed in yet. On paper your program stopped with an error: ${mistake}\nFix it and submit again. Nobody saw this. ${this.left()}`, failed: true }; }
    }
    if (side.open !== open) return { text: 'That came too late: the program you had runs once more. Call wait.', failed: true };
    open.close({ code: String(args.code), plan: oneLine(args.plan, 120) });
    return this.news('Handed in.', signal);
  }

  async rehearse({ args }) {
    const { side, duel } = this;
    if (!side.open) return { text: 'There is nothing to rehearse for now. Call wait.', failed: true };
    const { open } = side;
    if (typeof args.code !== 'string' || !args.code.trim()) return { text: 'Put your program in "code". No rehearsal used.', failed: true };
    const { mistake } = await duel.ask('readable', { code: args.code });
    if (mistake) return { text: `I could not read the program. ${mistake} No rehearsal used.`, failed: true };
    if (side.open !== open) return { text: 'That stretch has ended. Call wait.', failed: true };
    if (side.rehearsed >= duel.rules.rehearsals) return { text: `You have used all ${duel.rules.rehearsals} rehearsals for this stretch. Submit when you are ready. ${this.left()}`, failed: true };
    side.rehearsed++;
    const them = duel.sides[1 - side.i];
    const out = await duel.rehearse(side, args.code, them.programs.at(-1) ?? null);
    return { text: `${out}\n\nNobody saw this. ${this.left()}` };
  }
}

const ELSEWHERE = new Set(['enter', 'manual', 'help', 'brief', 'leave']);

// Runs one of them for tools.js, in the shape call() answers in
export async function drive(app, agent, name, args, signal) {
  if (!agent.duel || ELSEWHERE.has(name)) return null;
  const run = agent.duel.tool(name) ?? (() => ({ text: 'The fight is on and the bench is far away. In the box there are ready, submit, rehearse, wait, say and manual.', failed: true }));
  agent.touched = Date.now();
  const answer = await run({ app, args: args ?? {}, signal });
  if (!answer) return null;
  return {
    text: answer.text, pictures: through(agent, answer.pictures).map((p) => Buffer.from(p)), failed: !!answer.failed,
    arrived(ok) { if (!ok && answer.items?.length) agent.unread(answer.items); },
  };
}
