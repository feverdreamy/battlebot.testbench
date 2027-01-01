// Matches: who fights whom, round by round, and what the agents are told afterwards. How a round ended stays sealed
// in here until the audience has seen it ("shown"); nothing in the state or in any answer gives it away before that.
import { FaceOff } from './faceoff.js';
import { recall, remember } from './resume.js';
import { listed, word } from './util.js';

const PAUSE = 9000;            // ms between two rounds without rebuilding: long enough to read how the last one went
const NEXT_MATCH = 6000;       // ms before the next match in the queue
const WATCHED = 60e3;          // ms at most for the picture to catch up, even on pause
const SILENT = 6e3;            // a visible page sends its place every half second, even while opening the fight
const NO_CONTEST = 'no contest';     // the engine broke three times over: nobody wins or loses by that
const PATIENCE = 10 * 60e3;    // an agent that says nothing for this long doesn't hold up the next round

export class Ring {
  constructor(app) {
    this.app = app;
    this.match = null;
    this.queue = [];
    this.sealed = null;        // { fightId, result, record } waiting to be seen
    this.timer = null;
    this.audience = null;      // timer while a finished fight still has an audience
    this.held = null;          // the fight that waits a moment for somebody who is just finishing
    this.faceoff = new FaceOff(this);
    this.expected = new Map(); // after a restart: key of an agent that was rebuilding → until when the next round waits for it
  }

  // ---- over a restart (resume.js)

  keep() { remember(this); }
  resume() { recall(this); }

  // Somebody is back at the bench. Were they rebuilding, and does the match still wait for it?
  returned(agent, rebuilding, key = agent.key) {
    if (!this.expected.delete(key) || this.match?.phase !== 'between') return false;
    if (rebuilding) this.match.rebuilding.add(agent);
    else setTimeout(() => this.together(), 1000);
    return !!rebuilding;
  }

  public() {
    const m = this.match;
    if (!m) return null;
    const { id, a, b, sides, round, bestOf, wins, phase, fightId, options } = m;
    const nextAt = (phase === 'between' || (phase === 'done' && this.queue.length && !this.held)) ? m.nextAt ?? null : null;
    const returnBy = this.expected.size ? Math.max(...this.expected.values()) : null;
    return { id, a, b, sides, round, bestOf, wins, phase, fightId, options, rebuilding: [...m.rebuilding].map((agent) => agent.id), void: m.void ?? null, stands: m.stands ?? null, nextAt, returnBy, ...this.faceoff.public(m) };
  }

  get busy() {
    return !!this.match && this.match.phase !== 'done';
  }

  // ---- asking for fights

  // a and b are robot ids or agent ids
  request(a, b) {
    const pair = { a: this.entrant(a), b: this.entrant(b) };
    if (!this.busy) this.app.clock.calls([pair.a, pair.b]);
    const again = this.held && [pair.a, pair.b].every((id) => [this.held.a, this.held.b].includes(id));
    if (this.busy) this.queue.push(pair);
    else if (again) this.hurry(true);
    else if (!this.hold(pair)) this.start(pair);
    this.keep();
    this.app.sync();
  }

  // Somebody is just handing in what they have changed: the fight waits for the rest of that minute, at the head of the queue
  hold(pair) {
    const wait = this.app.clock.holds([pair.a, pair.b]);
    if (!wait || pair.now) return false;
    this.held = pair;
    this.queue.unshift(pair);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hurry(), wait + 50);
    const late = this.app.agents.filter((a) => a.time?.phase === 'finish' && [pair.a, pair.b].includes(a.entry?.robotId)).map((a) => a.name);
    this.app.send({ t: 'oops', say: `${listed(late)} ${late.length > 1 ? 'have' : 'has'} ${Math.ceil(wait / 1000)} s left to hand in a change. The fight starts by itself then. Ask for it again to start it now.` });
    return true;
  }

  // Nobody has to be waited for any more, or the person won't wait
  hurry(now = false) {
    if (!this.held || this.busy) return;
    if (!now && this.app.clock.holds([this.held.a, this.held.b])) return;
    this.held.now = true;
    this.next();
  }

  league(ids) {
    const robots = [...new Set(ids.map((id) => this.entrant(id)))];
    if (robots.length < 2) throw new Error('A league needs at least two robots.');
    const pairs = robots.flatMap((a, i) => robots.slice(i + 1).map((b) => ({ a, b })));
    this.queue.push(...spread(pairs));
    if (!this.busy) this.next();
    this.keep();
    this.app.sync();
  }

  entrant(id) {
    const agent = this.app.agents.find((x) => x.id === id);
    if (agent) {
      if (!agent.entry) throw new Error(`${agent.name ?? agent.label} has not submitted a robot yet.`);
      return agent.entry.robotId;
    }
    if (!this.app.store.robot(id)) throw new Error('That robot is not here any more.');
    return id;
  }

  // the agent at a bench whose robot this is, if it is still here
  owner(robotId) {
    return this.app.agents.find((agent) => agent.entry?.robotId === robotId && agent.status !== 'gone') ?? null;
  }

  // Is it in the match that is on? Also when the fight is over and has not been seen yet
  fighting(robotId) {
    const m = this.match;
    return !!m && m.phase !== 'done' && [m.a, m.b].includes(robotId);
  }

  // Somebody has entered another machine in the place of the one that was going to fight
  replaced(old, now) {
    for (const pair of this.queue) for (const side of ['a', 'b']) if (pair[side] === old) pair[side] = now;      // the one that is held is in there too
    this.keep();
  }

  // ---- running them

  next() {
    clearTimeout(this.timer);
    const pair = this.queue.shift();
    this.held = null;
    if (pair && this.hold(pair)) return this.app.sync();
    if (pair && this.app.store.robot(pair.a) && this.app.store.robot(pair.b)) this.start(pair);
    else if (pair) this.next();
    return this.app.sync();
  }

  start({ a, b }) {
    clearTimeout(this.timer);
    this.held = null;
    const options = { ...this.app.options };
    this.match = {
      id: `m${word(6)}`, a, b, sides: this.sides(a, b), round: 0, bestOf: options.bestOf, wins: [0, 0], draws: 0,
      phase: 'computing', fightId: null, options, rebuilding: new Set(), early: false,
    };
    this.round();
  }

  sides(a, b) {
    return [a, b].map((id) => {
      const robot = this.app.store.robot(id);
      const { wins: won, losses: lost, draws: drawn } = this.app.store.standing(id);
      return { robot: robot.name, by: robot.by, model: robot.model, colour: this.owner(id)?.colour ?? robot.colour ?? robot.design.paint?.base, kg: robot.mass, record: { won, lost, drawn }, house: !!robot.house };
    });
  }

  async round() {
    const m = this.match, { app } = this;
    const robots = [m.a, m.b].map((id) => app.store.robot(id));
    if (robots.some((r) => !r)) return this.abandon('One of the robots is gone.');
    m.round++;
    m.phase = 'computing';
    m.early = m.rung = false;
    m.rebuilding.clear();
    m.sides = this.sides(m.a, m.b);
    m.void = null;
    m.nextAt = null;
    m.stands = 0;
    this.app.clock.tests = null;                                 // whoever repairs after it may test again
    robots.forEach((robot, i) => {
      const agent = this.owner(robot.id);
      if (agent) { agent.time = null; this.app.clock.cut(agent, 'Your fight begins.'); }
      agent?.set({ status: 'fighting', station: null });
      agent?.tell(`${robot.name} is in the box against ${robots[1 - i].name}${m.bestOf > 1 ? `, round ${m.round}` : ''}. You get the report as soon as the fight has been watched to the end.`, 'info');
    });
    // Two of the house may have begun already, while somebody looked at them (ahead.js)
    const { designs, options, key } = app.ahead.told(m.a, m.b, m.options.limits ?? app.options.limits, m.options.seconds, m.sides), begun = app.ahead.take(key);
    if (!app.driven) this.faceoff.open(m);       // whoever drives live has to climb in first: duel.js opens it
    let fightId = this.onAir(m, begun?.id);
    // The engine itself broke: that tape is not shown any more, and what follows is another one
    const line = (text, k) => {
      if (k !== 'void') return app.tapes.add(fightId, text);
      app.tapes.drop(fightId);
      if (this.match !== m) return undefined;
      const { why } = JSON.parse(text);
      console.error(`Round ${m.round} of ${m.id} is void and worked out again: ${why}`);
      m.void = { round: m.round, why, at: Date.now(), to: 0, retry: true };
      fightId = this.onAir(m);
      return undefined;
    };

    options.seed = begun?.seed ?? app.ahead.seed();
    try {
      // A mech is driven live by whoever built it (duel.js), everything else fights by its program (arena.js). Same call, same answer
      const live = app.driven && { owners: robots.map((robot) => this.owner(robot.id)), before: between(app, robots), talk: { open: (written) => this.faceoff.open(m, { seen: true, written }), spoken: (side, turns) => this.faceoff.spoken(side, turns), heard: (agent, text) => this.faceoff.heard(agent, text) }, ...app.driving };
      const stands = (n) => { if (this.match === m) { m.stands = n; app.sync(); } };
      if (!begun) await app.ahead.drop();
      else if (live) this.faceoff.open(m, { seen: true });
      if (!begun && !live && m.round === 1) await this.faceoff.drawn(m.a, m.b, m.options.words);
      if (this.match !== m) return undefined;
      const { result, story, facts, seed } = await (begun ? begun.go(line, stands) : (live ? app.duels : app.arena).fight(fightId, ...designs, { ...options, ...live }, line, stands));
      await app.tapes.finish(fightId);
      if (this.match !== m) return undefined;
      const strip = robots.some((robot) => this.owner(robot.id)) ? this.drawn(designs, story.frames) : null;
      this.sealed = { fightId, result, story, facts, strip, designs, at: Date.now(), record: recordOf(fightId, m, robots, result, seed ?? options.seed) };
      if (m.early) this.shown(fightId); else if (m.rung) this.ended(fightId);
      // A fight worked out before Start may finish in the same turn as 'show'. Let the page answer first.
      if (begun && this.sealed && [...app.clients].some((page) => !page.away)) this.audience = setTimeout(() => this.unwatched(), 250);
      else this.unwatched();
    } catch (error) {
      app.tapes.drop(fightId);
      if (this.match === m) this.abandon(`The fight could not be finished. ${error.message}`);
    }
    return undefined;
  }

  // The page goes to the box at once and waits there for the first line of the tape. It has to know who is fighting first.
  onAir(m, id = `f${Date.now().toString(36)}${word(3)}`) {
    const { app } = this, fightId = m.fightId = id;
    app.tapes.begin(fightId);
    m.phase = 'showing';
    this.keep();
    app.send(app.state());
    app.send({ t: 'show', fightId, live: true });
    return fightId;
  }

  // The film strip of a fight, for the reports. → a promise of { picture: its number in the gallery, told: the same in words for
  // each side }
  drawn(designs, frames) {
    const { pool, gallery } = this.app;
    return pool.run('strip', { designs, frames }).then(({ picture, told }) => ({ picture: picture && gallery.keep(Buffer.from(picture)), told }))
      .catch((error) => { console.error(`No film strip: ${error.message}`); return null; });
  }

  // Whoever watches has just heard the last bell. It does not count yet (shown), but was it the last round, both are asked for a last word
  // now: then it is there when the winner stands in the light, and not only on the result sheet
  ended(fightId) {
    const m = this.match, result = this.sealed?.result;
    if (!m || m.fightId !== fightId || m.phase !== 'showing' || m.last) return;
    m.rung = !result;                                             // the page is quicker than the report: as soon as that is there
    if (!result || result.how === NO_CONTEST) return;
    const wins = m.wins.map((n, side) => n + (result.winner === side ? 1 : 0));
    if (seriesOver({ ...m, wins })) this.faceoff.lastWords(m, result, wins);
  }

  // The audience has seen how it ended. Only now does it count.
  shown(fightId) {
    const m = this.match, { sealed } = this;
    if (!m || m.fightId !== fightId || m.phase !== 'showing') return;
    this.faceoff.close(m);
    if (!sealed) { // skipped to the end while it was still being computed
      m.early = true;
      return;
    }
    clearTimeout(this.audience);
    this.sealed = null;
    const { result, record, story, facts, strip, designs } = sealed;
    if (m.round === 1 && m.faceoff?.lines.length) record.words = { before: m.faceoff.lines, after: [] };
    this.app.store.record(record, result.winner);
    this.app.past.keep(fightId, { facts, designs, frames: story.frames });
    if (result.how === NO_CONTEST) m.none = (m.none ?? 0) + 1;                // counts for nobody
    else if (result.winner === null || result.winner === undefined) m.draws++;
    else m.wins[result.winner]++;
    const over = seriesOver(m);
    const rebuild = !over && m.options.rebuild, words = over ? this.faceoff.over(m) : 0;
    if (over) m.phase = 'done';
    if (m.last?.lines.length) this.app.store.said(fightId, m.last.lines);       // said while the evening was still on
    [m.a, m.b].forEach((id, i) => {
      const agent = this.owner(id);
      if (!agent) return;
      const other = record[i ? 'a' : 'b'], { robot: name, by } = m.sides[1 - i];
      agent.lastFight = { fightId, opponent: designs[1 - i] };
      // Only a counted round leaves damage. The design stays whole and a fresh submission supersedes this entry.
      if (result.how !== NO_CONTEST) agent.entry.damage = { fightId, side: i, round: m.round };
      if (other !== id && this.owner(other) !== agent) agent.met.set(other, { id: other, name, by, design: designs[1 - i] });
      agent.set({ status: rebuild || agent.rebuilding ? 'designing' : 'ready', station: null });
      if (rebuild) {
        m.rebuilding.add(agent);
        agent.rebuilding = true;
        this.app.clock.rebuild(agent);
      }
      agent.report(reportFor(m, i, result, story, over), rebuild ? 'rebuild' : 'report', Promise.resolve(strip).then((made) => made && { picture: made.picture, told: made.told?.[i] })).then(() => this.app.keepBench(agent));
    });
    if (over) return this.finish(words);
    m.phase = 'between';
    this.keep();
    this.app.sync();
    if (!m.rebuilding.size) {
      const wait = this.app.quick ? 50 : PAUSE;
      m.nextAt = Date.now() + wait;
      this.timer = setTimeout(() => this.round(), wait);
    }
    return undefined;
  }

  // An agent is happy with its machine for the next round (or has left)
  settled(agent) {
    const m = this.match;
    this.faceoff.left();
    agent.rebuilding = false;
    if (agent.time?.phase === 'rebuild') agent.time = null;
    this.app.rematches.settled(agent);
    if (!m?.rebuilding.delete(agent)) return;
    this.together();
  }

  // Everybody who was rebuilding is done
  together() {
    const m = this.match;
    if (m?.phase === 'between' && !m.rebuilding.size && !this.expected.size) this.round();
  }

  // words: ms the two have for a last word before the next match
  finish(words = 0) {
    this.keep();
    this.app.sync();
    this.soon(words);
  }

  soon(words = 0) {
    clearTimeout(this.timer);
    if (this.queue.length) {
      const wait = Math.max(words, this.app.quick ? 50 : NEXT_MATCH);
      if (this.match) this.match.nextAt = Date.now() + wait;
      this.timer = setTimeout(() => this.next(), wait);
    }
  }

  // Called now and then. One that has said nothing for long, or does nothing but wait although it was asked to submit, goes in as it is
  tick() {
    for (const agent of this.match?.rebuilding ?? []) {
      const quiet = !agent.waiters.size && Date.now() - agent.heard > PATIENCE;
      const idle = agent.waitingSince && !agent.time && Date.now() - agent.waitingSince > PATIENCE;
      if (agent.status === 'gone' || quiet || idle) this.settled(agent);
    }
    for (const [key, until] of this.expected) if (Date.now() > until) { this.expected.delete(key); this.together(); }
    this.app.rematches.tick();
    this.unwatched();
  }

  // Where each visible page has got to. A page in the workshop or watching a different recording holds nothing up.
  watching(client, view) {
    if (view === undefined) return;                    // older pages know only 'away' and 'shown'
    const here = !client.away && typeof view?.fightId === 'string' && view.fightId === this.match?.fightId && Number.isFinite(view.at) && view.at >= 0;
    client.view = here ? { fightId: view.fightId, at: view.at, heard: Date.now() } : null;
    if (here && client.late?.fightId === view.fightId && view.at >= client.late.to - 0.001) client.late = null;
  }

  // Seconds still to be seen are measured on the tape. The limit runs on the wall, and no message resets it.
  // At the end (no 'to') the page itself says 'shown', after the closing pictures.
  waitForPicture(fightId, since, to = null) {
    const m = this.match, now = Date.now(), left = WATCHED - (now - since);
    if (!m || m.phase !== 'showing' || m.fightId !== fightId || m.early) return 0;
    for (const page of this.app.clients) {
      if (page.away || page.late?.fightId === fightId) continue;
      const v = page.view;
      if (v === undefined && to === null) return Math.max(0, left); // a page from before live progress
      if (v?.fightId !== fightId || now - v.heard >= SILENT || (to !== null && v.at >= to - 0.001)) continue;
      if (left > 0) return left;
      // Staying paused cannot cost another minute at every bell. Wait again only after this page catches up.
      if (to !== null) page.late = { fightId, to };
    }
    return 0;
  }

  unwatched() {
    clearTimeout(this.audience);
    if (!this.sealed) return;
    const { fightId, at } = this.sealed, left = this.waitForPicture(fightId, at);
    if (!left) return this.shown(fightId);
    this.audience = setTimeout(() => this.unwatched(), Math.min(250, left));
    this.audience.unref?.();
  }

  // Something went wrong: say so, and carry on with the queue
  abandon(why) {
    this.app.oops(why);
    this.release('The match was called off.');
    if (this.queue.length) this.timer = setTimeout(() => this.next(), 1000);
  }

  // The person stops it. A round nobody saw the end of doesn't count. say: what the two of the match are told, null for nothing
  stop(say = 'The person stopped the match.') {
    this.queue = [];
    this.held = null;
    this.expected.clear();
    clearTimeout(this.timer);
    if (!this.match) return this.keep();
    const unseen = ['computing', 'showing'].includes(this.match.phase) ? this.match.fightId : null;
    this.release(this.match.phase === 'done' ? null : say);
    this.app.arena.stop();
    this.app.duels.stop();
    if (unseen) this.app.tapes.drop(unseen);
  }

  release(say) {
    const m = this.match;
    this.faceoff.close(m);
    this.match = null;
    clearTimeout(this.audience);
    this.sealed = null;
    for (const id of m ? [m.a, m.b] : []) {
      const agent = this.owner(id);
      if (!agent) continue;
      agent.rebuilding = false;
      if (agent.time?.phase === 'rebuild') agent.time = null;
      if (agent.status === 'fighting') agent.set({ status: 'ready' });
      if (say) agent.tell(say, 'info');
    }
    this.keep();
    this.app.sync();
  }
}

// What there is between two machines, for the face-off: who has won how often, and how it ended last
function between(app, [a, b]) {
  const met = app.store.fights.filter((f) => [f.a, f.b].every((id) => [a.id, b.id].includes(id)));
  if (!met.length) return 'You have not met before.';
  const won = (robot) => met.filter((f) => f.winner !== null && (f.winner ? f.b : f.a) === robot.id).length;
  return `You have met ${met.length === 1 ? 'once' : `${met.length} times`}: ${a.name} won ${won(a)}, ${b.name} won ${won(b)}.`;
}

// No robot twice in a row where that can be avoided
function spread(pairs) {
  const left = [...pairs], out = [];
  while (left.length) {
    const last = out.at(-1);
    const i = left.findIndex((p) => !last || ![last.a, last.b].some((id) => id === p.a || id === p.b));
    out.push(...left.splice(Math.max(0, i), 1));
  }
  return out;
}

// A match ends as soon as it is decided: somebody has won most of the rounds, or leads by more than there are rounds
// left (drawn ones count for nobody). Level after the last round: up to two more.
export function seriesOver({ wins, round, bestOf }) {
  if (Math.max(...wins) >= Math.ceil(bestOf / 2)) return true;
  if (round < bestOf) return Math.abs(wins[0] - wins[1]) > bestOf - round;
  return wins[0] !== wins[1] || round >= bestOf + 2;
}

const recordOf = (id, m, robots, result, seed) => ({
  id, a: m.a, b: m.b, names: robots.map((r) => r.name), by: robots.map((r) => r.by), colours: m.sides.map((s) => s.colour),
  winner: result.winner ?? null, how: result.how, t: result.t, say: result.say, when: Date.now(), match: m.id, round: m.round, bestOf: m.bestOf, seed,
  limits: shortLimits(m.options.limits), ...(result.voided ? { voided: result.voided } : {}),
});

const shortLimits = (limits) => limits && { kind: limits.kind ?? 'bot', mass: limits.mass, size: limits.size, place: limits.arena.place };

// What one agent reads after a fight. What comes next is not in it: that depends on when it is read (outlook.js).
export function reportFor(m, i, result, story, over) {
  const won = result.winner === i, drawn = result.winner === null || result.winner === undefined;
  const them = m.sides[1 - i];
  const [me, foe] = [result.stats?.[i] ?? {}, result.stats?.[1 - i] ?? {}];
  const [mine, theirs] = [result.score?.[i], result.score?.[1 - i]];
  const out = [
    `THE FIGHT IS OVER: ${m.sides[i].robot} against ${them.robot} (built by ${them.by}${them.model ? `, ${them.model}` : ''})${m.bestOf > 1 ? `, round ${m.round} of ${m.bestOf}` : ''}.`,
    outcome(m.sides[i].robot, drawn ? 'Nobody won' : won ? 'You won' : 'You lost', result.say ?? result.how),
  ];
  if (mine && theirs && ['judges', 'double knockout'].includes(result.how)) {
    const parts = ['damage', 'aggression', 'control', 'total'].filter((key) => Number.isFinite(mine[key]) && Number.isFinite(theirs[key]));
    if (parts.length) out.push(`Judges' numbers, you to them: ${parts.map((key) => `${key} ${round1(mine[key])} to ${round1(theirs[key])}`).join(', ')}.`);
  }
  const own = ownLines(result.report?.[i], result.say);
  out.push('', ...own, theirLine(me, foe));
  if (result.how !== NO_CONTEST) {
    const lost = me.lost ?? [];
    if (lost.length) out.push('Off your machine: ' + lost.map((l) => `${l.item} (${l.why}, ${l.t} s)`).join(', ') + '.');
    out.push('Your design stays whole. Change any part you want, then submit. The workshop replaces lost parts and mends the rest.');
  }
  // the referee's own count of this (sim/missed.js) stands in the report already
  if (story?.missed?.[i]?.length && !me.missed?.length) out.push('', 'Where your weapon did not reach:', ...story.missed[i].map((line) => `  ${line}`));
  const shed = [story?.shed?.[i] && `you ${story.shed[i]}`, story?.shed?.[1 - i] && `they ${story.shed[1 - i]}`].filter(Boolean);
  if (shed.length) out.push('', `Lost of what was only for show: ${shed.join('; ')}.`);
  const course = notYet(story?.lines ?? [], m.sides[i].robot, own.join('\n'));
  if (course.length) out.push('', 'How it went:', ...course);
  if (m.bestOf > 1) out.push('', `The match stands at ${m.wins[i]} to ${m.wins[1 - i]}${m.draws ? `, ${m.draws} drawn` : ''}${m.none ? `, ${m.none} without a contest` : ''}${over ? ', and that was the last round' : ''}.`);
  return out.filter((line) => line !== null).join('\n');
}

const round1 = (v) => Math.round(v * 10) / 10;

const outcome = (robot, how, say) => (how === 'You won' && say.startsWith(`${robot} wins `) ? `You won ${say.slice(robot.length + 6)}` : `${how}: ${say}`);

// The course of the fight is told to both in the same lines. What gave way on one's own machine stands with its time further up already
const notYet = (lines, robot, told) => lines.filter((line) => { const [, said] = line.split(` s  ${robot}: `); return !said || !told.includes(said); });

// The report of the referee without its first words, which only say again who has won. Why somebody was counted out stays
function ownLines(report, say) {
  if (!report) return [];
  if (say && report.startsWith(say)) return [report.slice(say.length).trim()];           // no contest
  const [first, ...rest] = report.split('\n');
  if (!/^(Won against|Lost to|Level with|Double knockout) /.test(first)) return [first, ...rest];
  const why = /^Lost to .* by knockout at \d+:\d\d: (.+)$/s.exec(first)?.[1];
  return why ? [why[0].toUpperCase() + why.slice(1), ...rest] : rest;
}

// What the report of the one side does not say: what the other one did, and lost where everybody could see it
function theirLine(me, foe) {
  if (!Number.isFinite(foe.dealtJ)) return null;
  const lost = foe.lost?.length ? ` and lost ${listed(foe.lost.map((l) => l.item), 8)}` : '';
  const out = [`They dealt ${Math.round(foe.dealtJ).toLocaleString('en-US')} J in ${foe.hits ?? '?'} hit${foe.hits === 1 ? '' : 's'}${lost}.`];
  if (Number.isFinite(me.topSpeed) && Number.isFinite(foe.topSpeed)) out.push(`Top speed: you ${round1(me.topSpeed)} m/s, they ${round1(foe.topSpeed)}.`);
  const [mine, theirs] = [round1(me.cutFrom ?? 0), round1(foe.cutFrom ?? 0)];
  if (mine || theirs) out.push(`Metal cut away: ${mine} cm3 of yours, ${theirs} of theirs.`);
  return out.join(' ');
}
