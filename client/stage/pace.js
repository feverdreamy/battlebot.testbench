// The clock. Hands work off the list of jobs from plan.js in the rhythm of their agent. An agent sends a lot at once and then thinks:
// that work is spread over the time until its next change, as far as one can tell from its last pauses (source.wish()). One pair of
// hands, calmly. Only what must be seen makes them quicker: nothing is ever more than `limit` seconds behind the agent, and before a
// test or when a machine is handed in there is a shorter time. The steps to get there, in this order:
//   go a little faster · less ceremony (acts.js: BRISK) · a second pair of hands comes off its hook · faster still · all bolts of a
//   joint in one go (RUSH) · and what still doesn't fit goes together in one cloud of dust, gloves and tools that lasts a few seconds
//   (a "flurry"). Nothing ever jumps into place without one of these. There are never more than two pairs of hands.
//
// Pace knows nothing about robots. It gets jobs from `source` and changes shown.js by the effects in them:
//   source.plan(detail) → jobs     source.born(job) → when the oldest change it is about came in     source.finished(job)
//   source.free(worker) → a job for somebody who has nothing to do, or null     source.wish() → when the agent will probably go on
//   source.full?.() → true when there is no room on the bench for one more tray     source.litter?.() → { acts, say } what gloves clear away before anything else
//   source.lag?.() looks again at what is still to be done, without what somebody has in hand being left out
import { act, mark, RUSH } from './acts.js';

export const LIMIT = 90;            // seconds the bench may be behind the agent
const RESERVE = 14;                 // the plan is to be done that much sooner: an errand that has to wait for room on the bench is not foreseen
const HANDS_FREE = 1.1;             // seconds hands may need to put their tools down before a cloud
const SPARE = ['spare1'];           // the pair of gloves that hangs on a hook beside the bench
// speed: the most that is allowed on this step. In between, only as much of it is used as is needed
export const LADDER = [
  { speed: 1.25, hands: 1, detail: 0 }, { speed: 1.45, hands: 1, detail: 1 }, { speed: 1.4, hands: 2, detail: 1 },
  { speed: 1.65, hands: 2, detail: 1 }, { speed: 1.8, hands: 2, detail: 2 }, { speed: 2.1, hands: 2, detail: 2 },
];
const SLOW = 0.6, CALM = 1;         // the pace when there is all the time in the world, and the most that is asked for to be done by the next change
const TOP = LADDER.length - 1;
const MARGIN = 1.2;                 // seconds a list has to be done before it is due, so that it counts as "in time"
const FLY = 1.9;                    // spare gloves have no feet: they are that much quicker on their way
const RAMP = 0.7;                   // how much the speed changes in a second, at most
const FLURRY = { least: 1.8, most: 4.5, each: 0.028 };
const HOP = 0.45;                   // a pair of gloves comes off its hook, or goes back
const PATIENCE = 1.4;               // seconds a spare pair waits for something to do,
const LONGER = 12;                  // … and when there is work left that somebody else has to get ready first

export class Pace {
  constructor({ shown, places, source, limit = LIMIT, perform = null }) {
    Object.assign(this, { shown, places, source, limit, perform });
    this.now = 0;
    this.speed = 1;
    this.goal = 1;                  // the speed it is on its way to
    this.rung = 0;
    this.jobs = [];                 // waiting, in order
    this.running = new Map();       // machine → { from, until }
    this.workers = ['you', ...SPARE].map((who) => ({ who, at: 'bench', out: who === 'you', job: null, act: null, i: 0, t: 0, hit: 0, waited: 0 }));
    this.due = Infinity;            // everything has to be done by then (a test begins)
    this.flurryAt = Infinity;
    this.checked = this.tuned = 0;
    this.log = [];                  // { time, who, job, end } for films and tests
    this.lastSaid = {};             // the same small thing again is not worth another line
    this.stats = { flurries: 0, forced: 0, slow: 0, cut: 0 };
  }

  get you() { return this.workers[0]; }
  get hands() { return Math.max(LADDER[this.rung].hands, this.jobs.some((j) => this.forGloves(j)) ? 2 : 1); }
  // stays: the owner stays at the bench, where one sees them. A pair of gloves off its hook goes to the shelves and to the machines
  forGloves(job) { return Boolean(this.stays) && (ERRANDS.has(job.do) || (job.do === 'work' && job.acts.some((a) => a.act === 'goTo' && this.places.walk('bench', a.to) > 0))); }
  // May these hands do that? The owner leaves the errands to the gloves; the gloves help at the bench only when it has to go quicker
  mayDo(job, who, hands) { return !this.stays || (who === 'you' ? !this.forGloves(job) : hands > 1 || this.forGloves(job)); }
  get detail() { return LADDER[this.rung].detail; }
  busy(w) { return !!w.job && !w.job.loose; }
  get active() { return this.workers.filter((w) => this.busy(w)).map((w) => w.job); }
  get resting() { return !this.jobs.length && !this.active.length; }
  get done() { return !this.jobs.length && this.active.every((job) => job.loose); }

  // ---- time

  step(dt) {
    for (let left = dt; left > 1e-9; left -= 0.1) this.slice(Math.min(0.1, left));
  }

  slice(h) {
    this.now += h;
    this.speed += Math.max(-RAMP * h, Math.min(RAMP * h, this.goal - this.speed));
    // out of time: the rest of the work is done in a cloud of dust. A machine that is being carried is no work, and nobody lets go of it for that
    if (this.now >= this.flurryAt && (this.jobs.length || this.active.some((j) => !j.scene))) this.flurry();
    else if (this.now - this.checked > 0.7 && !this.resting) this.look();
    for (const w of this.workers) if (w.out || w.job) this.move(w, h);
  }

  // One pair of hands for a moment
  move(w, h) {
    let left = h;
    for (let guard = 0; left > 1e-6 && guard < 60; guard++) {
      if (!w.act && !this.next(w)) { w.waited += left; return; }
      w.waited = 0;
      const { act: a } = w, speed = this.speedOf(w), need = (a.seconds - w.t) / speed;
      if (w.played) {                                                  // somebody plays it: it is over when they say so, or when that takes much too long
        w.t += left * speed;
        const cloud = a.act === 'flurry';                              // it comes last of all, so it cannot wait for anybody
        if (a.open ? !a.over : w.t < (cloud ? a.seconds + HANDS_FREE : a.seconds * 1.8 + (fetches(a) ? 3.5 : 1.5) * Math.max(1, speed))) return;    // an open one (a test drive) lasts as long as it lasts
        if (!a.open && !cloud) this.stats.slow++;
        this.finish(w);
        return;
      }
      const go = Math.min(left, need);
      w.t += go * speed;
      left -= go;
      this.marks(w, a.seconds > 0 ? w.t / a.seconds : 1);
      if (a.open && w.t >= a.seconds - 1e-6) { if (!a.over) { w.t = a.seconds * 0.5; return; } }
      if (w.t >= a.seconds - 1e-6) this.finish(w);
    }
  }

  speedOf(w) { return w.job.loose || w.job.scene ? 1 : this.speed * (w.act.act === 'goTo' && w.who !== 'you' ? FLY : 1); }

  marks(w, k) {
    const { marks } = w.act;
    while (w.hit < marks.length && marks[w.hit].k <= k + 1e-6) this.hit(w);
  }

  hit(w) {
    const { effects } = w.act.marks[w.hit++];
    this.repairSound?.(w.act, effects, w.job);
    for (const e of effects) this.shown.apply(e.who === '*' ? { ...e, who: w.who } : e, this.now);
    if (w.job.run && w.act.act === 'machine') this.running.set(w.job.run.machine, { from: this.now, until: this.now + w.job.run.seconds / Math.max(1, this.speed) });
  }

  finish(w) {
    while (w.hit < w.act.marks.length) this.hit(w);
    if (w.act.to && w.act.act === 'goTo') w.at = w.act.to;
    const { job } = w;
    Object.assign(w, { act: null, played: false });
    if (w.i < job.acts.length) return;
    w.job = null;
    if (job.ends) w.at = job.ends;
    if (job.leaves) w.out = false;
    this.log.push({ time: this.now, who: w.who, job, end: true });
    if (!job.shadow) this.source.finished(job, w);
    this.wake();
  }

  // Whoever only passes the time stops when there is something to do again. whole(): but not with a tray in their hands, then they are only quicker about it
  wake() {
    const { you } = this;
    if (you.job?.do !== 'idle' || this.source.blocked?.()) return;
    this.opened = null;
    if (this.jobs.some((j) => !this.forGloves(j) && this.ready(j))) this.interrupt(you);
  }

  interrupt(w) { if (w.act?.whole) w.act.whole(); else this.cut(w); }

  // The next act of the job in hand, or the next job. false: nothing to do
  next(w) {
    if (!w.job && !this.take(w)) return false;
    const a = w.job.acts[w.i++];
    // the way is as long as it is from where they are now, not from where the plan had them
    if (a.act === 'goTo') a.seconds = this.places.walk(w.at, a.to);
    if (a.seconds <= 0) a.seconds = 0.01;
    Object.assign(w, { act: a, t: 0, hit: 0 });
    w.played = !!this.perform?.(w.who, a, this.control(w, a));
    return true;
  }

  // What whoever plays an act calls: hit() at every moment that counts, done() at the end
  control(w, a) {
    const mine = () => w.act === a && w.played;
    return { speed: this.speedOf(w), job: w.job, hit: () => { if (mine() && w.hit < a.marks.length) this.hit(w); }, done: () => { if (mine()) this.finish(w); } };
  }

  take(w) {
    const litter = w.who !== 'you' && !this.source.blocked?.() ? this.source.litter?.() : null;
    if (litter) { this.start(w, { id: `away:${w.who}`, do: 'hook', loose: true, keys: [], needs: [], where: 'bench', ...litter }); return true; }
    const job = this.choose(w) ?? (w.who === 'you' ? this.source.free(w, this.jobs.length > 0 || this.active.length > 0) : null);
    if (!job) {
      if (w.who !== 'you' && w.out && w.waited > (this.jobs.length ? LONGER : PATIENCE)) this.start(w, { id: `hook:${w.who}`, do: 'hook', loose: true, acts: [act('leave', HOP)], keys: [], needs: [], say: 'back on the hook', leaves: true });
      return !!w.job;
    }
    this.start(w, job);
    return true;
  }

  start(w, job) {
    const from = job.where ?? w.at, first = job.acts[0]?.act === 'goTo';
    if (!first && this.places.walk(w.at, from) > 0) job.acts.unshift(act('goTo', this.places.walk(w.at, from), { to: from }));
    Object.assign(w, { job, i: 0, act: null, waited: 0 });
    if (!(job.loose && this.lastSaid[w.who] === job.say)) this.log.push({ time: this.now, who: w.who, job });
    this.lastSaid[w.who] = job.say;
    // the part whoever passes the time is busy with is wanted now: they leave it
    const { you } = this, about = you.job?.do === 'idle' && w !== you ? (you.act ?? you.job.acts[0])?.on?.about : null;
    if (about && touches(job, about)) this.interrupt(you);
    if (this.log.length > 4000) this.log.splice(0, 2000);
  }

  // ---- who does what

  // Can be begun: everything it needs is done, and its machine has finished
  ready(job) {
    if (job.machine && (this.running.get(job.machine)?.until ?? 0) > this.now) return false;
    // while the robot lies on its back nobody else works on it, and nobody turns it over under somebody's hands
    if (onRobot(job) && this.active.some((j) => onRobot(j) && (j.do === 'under' || job.do === 'under'))) return false;
    if (job.needs.some((id) => this.open.has(id))) return false;
    // no third tray on the bench as long as there is something else to do with what lies there
    return !BRINGS.has(job.do) || !(this.stays && this.source.full?.()) || !this.others(job);
  }

  // Is there work at the bench that does not wait for an errand?
  others(job) {
    if (this.workers.some((w) => this.busy(w) && !ERRANDS.has(w.job.do))) return true;
    return this.jobs.some((j) => j !== job && !ERRANDS.has(j.do) && !j.needs.some((id) => this.open.has(id)));
  }

  get open() { return this.opened ??= new Set([...this.jobs, ...this.active].map((j) => j.id)); }

  choose(w) {
    this.opened = null;
    if (!this.jobs.length) return null;
    if (this.source.blocked?.()) return null;
    // one thing to do, and the one with feet is standing beside it: that is theirs
    const few = LADDER[this.rung].hands < 2 || (!this.busy(this.you) && this.you.job?.do !== 'finish' && this.jobs.filter((j) => this.ready(j)).length < 2);
    if (w.who !== 'you' && few && !this.stays) return null;
    let best = null, score = Infinity;
    for (const job of this.jobs) {
      if (job.order - 40 > score) break;
      if (!this.mayDo(job, w.who, few ? 1 : 2) || !this.ready(job)) continue;
      const s = liking(job, w.who, this.hands) + this.crowded(job, w);
      if (s < score) [best, score] = [job, s];
    }
    // a circle in the plan, which should not happen: somebody has to begin
    if (!best && !(this.stays && (w.who !== 'you' || this.jobs.some((j) => this.forGloves(j)))) && !this.active.length && ![...this.running.values()].some((m) => m.until > this.now)) { best = this.jobs[0]; this.stats.forced++; this.stats.why = `${best.id} waits for ${best.needs.filter((id) => this.open.has(id))} ${best.machine ?? ''}`; }
    if (best) this.jobs.splice(this.jobs.indexOf(best), 1);
    return best;
  }

  // Two pairs of hands keep out of each other's way
  crowded(job, w) {
    if (!job.focus) return 0;
    return this.workers.some((o) => o !== w && o.job?.focus && Math.hypot(...o.job.focus.at.map((v, i) => v - job.focus.at[i])) < 70) ? 1.5 : 0;
  }

  // ---- how fast

  // A new list. Jobs that hands are busy with go on. Looks for the calmest way to have everything done in time
  plan() {
    const lists = new Map(), list = (detail) => { if (!lists.has(detail)) lists.set(detail, this.source.plan(detail)); return lists.get(detail); };
    let rung = 0, late = 0;
    for (; ; rung++) {
      const { speed, hands, detail } = LADDER[rung];
      late = this.lateness(list(detail), hands, speed, rung < TOP ? 0 : -Infinity);
      if (late <= -MARGIN || rung === TOP) break;
    }
    this.use(list(LADDER[rung].detail), rung, late);
  }

  use(jobs, rung, late) {
    Object.assign(this, { jobs, rung, checked: this.now, tuned: this.now, opened: null, goal: this.enough(jobs, rung, late) });
    const first = jobs.reduce((min, j) => Math.min(min, this.last(j)), Math.min(Infinity, ...this.active.map((j) => this.last(j))));
    this.flurryAt = rung === TOP && late > -MARGIN * 0.5 ? first - lasting(jobs.length + this.active.length) - (this.perform ? HANDS_FREE + 0.3 : 0.4) : Infinity;
    this.call();
  }

  // The slowest speed at which this is still done in time: what time there is, is used. In time means before anything is too late, and
  // if that can be done calmly, by the time the agent will probably go on
  enough(jobs, rung, late) {
    const { speed, hands } = LADDER[rung];
    if (late > -MARGIN) return speed;
    const least = this.slowest(jobs, hands, SLOW, speed, -MARGIN);
    if (least >= CALM) return least;
    const wish = Math.max(this.now + 4, this.source.wish?.() ?? 0);
    return this.slowest(jobs, hands, least, CALM, 0, () => wish);
  }

  slowest(jobs, hands, low, high, most, due) {
    if (this.lateness(jobs, hands, low, most, due) <= most) return low;
    for (let i = 0; i < 4; i++) {
      const mid = (low + high) / 2;
      if (this.lateness(jobs, hands, mid, most, due) <= most) high = mid;
      else low = mid;
    }
    return high;
  }

  dueOf(job) { return Math.min(this.due, this.source.born(job) + this.limit - RESERVE); }
  // later than that never
  last(job) { return Math.min(this.due, this.source.born(job) + this.limit); }

  // Is it still going to be in time? If not, one step up at a time
  look() {
    this.checked = this.now;
    if (this.active.some((j) => j.do === 'flurry')) return;
    const { speed, hands, detail } = LADDER[this.rung];
    this.call();
    const calm = this.goal <= CALM && this.now - this.tuned < 5;           // no need to work that out all the time
    if ((calm || this.goal > CALM) && this.lateness(this.jobs, hands, this.goal, 0) <= -MARGIN * 0.5) { this.flurryAt = Infinity; return; }
    const late = this.lateness(this.jobs, hands, speed, 0);
    if (late <= -MARGIN * 0.5) { this.goal = this.enough(this.jobs, this.rung, late); this.tuned = this.now; this.flurryAt = Infinity; return; }
    if (this.rung === TOP) { this.use(this.jobs, TOP, late); return; }
    const rung = this.rung + 1;
    this.use(LADDER[rung].detail === detail ? this.jobs : this.source.plan(LADDER[rung].detail), rung, late);
  }

  // Off the hook, as many as there are hands wanted and things to do right now
  call() {
    const now = this.jobs.filter((j) => this.ready(j)), errands = now.filter((j) => this.forGloves(j)).length, idle = this.workers.filter((w) => w.out && !this.busy(w));
    const owner = idle.includes(this.you) ? 1 : 0;
    let free = errands + Math.max(0, now.length - errands - owner) - (idle.length - owner);
    for (const w of this.workers.slice(1, this.hands)) {
      if (w.out || w.job || --free < 0 || this.source.blocked?.()) continue;
      w.out = true;
      this.start(w, { id: `hop:${w.who}`, do: 'hook', loose: true, acts: [act('join', HOP)], keys: [], needs: [], say: 'comes off the hook to help' });
    }
  }

  // How many seconds too late the worst of these jobs would be done (negative: early), by letting it all happen quickly on paper.
  // enough: no need to go on once it is later than that
  lateness(jobs, hands, speed, enough = Infinity, due = (job) => this.dueOf(job)) {
    const errands = this.stays && jobs.some((j) => this.forGloves(j)), free = this.workers.slice(0, Math.max(hands, errands ? 2 : 1)).map((w) => ({ who: w.who, at: w.job?.ends ?? w.at, t: this.now + (w.job ? this.remaining(w) / speed : w.out ? 0 : HOP) }));
    const ends = new Map(this.workers.filter((w) => this.busy(w)).map((w) => [w.job.id, this.now + this.remaining(w) / speed]));
    const runs = new Map([...this.running].map(([m, r]) => [m, r.until])), ids = new Set([...jobs.map((j) => j.id), ...ends.keys()]), left = [...jobs];
    // turning the robot over happens alone (see ready): it waits for everybody at the robot, and everybody waits for it
    const last = (some) => Math.max(0, ...some.map((j) => ends.get(j.id))), here = this.active.filter(onRobot);
    let atRobot = last(here), alone = last(here.filter((j) => j.do === 'under'));
    let worst = this.active.reduce((most, j) => Math.max(most, ends.get(j.id) - due(j)), -Infinity);
    while (left.length) {
      const w = free.reduce((a, b) => (b.t < a.t ? b : a));
      let best = -1, score = Infinity, soonest = Infinity;
      for (let i = 0; i < left.length; i++) {
        const job = left[i];
        if (best >= 0 && job.order - 40 > score) break;
        if (!this.mayDo(job, w.who, hands)) continue;
        let at = job.machine ? runs.get(job.machine) ?? 0 : 0;
        for (const id of job.needs) if (ids.has(id)) at = Math.max(at, ends.get(id) ?? Infinity);
        if (onRobot(job)) at = Math.max(at, job.do === 'under' ? atRobot : alone);
        if (at > w.t) { soonest = Math.min(soonest, at); continue; }
        const s = liking(job, w.who, hands);
        if (s < score) [best, score] = [i, s];
      }
      if (best < 0) {
        if (soonest < Infinity) { w.t = soonest; w.stuck = null; continue; }
        // there is nothing in it for these hands: they come back when the others have done something
        const later = Math.min(...free.filter((o) => o !== w && o.stuck !== left.length).map((o) => o.t));
        if (later < Infinity) { w.t = later + 1e-3; w.stuck = left.length; continue; }
        best = 0;                                                       // a circle in the plan: the clock would begin with the first, too
      }
      const [job] = left.splice(best, 1), first = job.acts[0]?.act === 'goTo' ? -job.acts[0].seconds : 0;
      const way = this.places.walk(w.at, job.acts[0]?.act === 'goTo' ? job.acts[0].to   : job.where ?? w.at) / (w.who === 'you' ? 1 : FLY);
      w.t += Math.max(0.05, job.seconds + first + way) / speed;
      w.at = job.ends;
      ends.set(job.id, w.t);
      if (onRobot(job)) atRobot = Math.max(atRobot, w.t);
      if (job.do === 'under') alone = w.t;
      if (job.run) runs.set(job.run.machine, w.t + job.run.seconds / speed);
      worst = Math.max(worst, w.t - due(job));
      if (worst > enough) return worst;
    }
    return worst;
  }

  remaining(w) { return Math.max(0, (w.act?.seconds ?? 0) - w.t) + w.job.acts.slice(w.i).reduce((sum, a) => sum + a.seconds, 0); }

  // ---- stopping

  // Drops what is left of a job. What was in the hands is laid down beside the robot
  cut(w) {
    if (!w.job) return;
    const { job } = w;
    if (!job.loose) this.stats.cut++;
    this.log.push({ time: this.now, who: w.who, job, end: true, cut: true });
    this.drop(w);
    Object.assign(w, { job: null, act: null, played: false, i: 0 });
    this.layDown(w);
  }

  // Whoever plays the act is told to leave it: nothing it still does counts
  drop(w) { if (w.played) this.perform?.(w.who, null); }

  layDown(w) {
    const held = this.shown.holding(w.who);
    if (!held.length) return;
    const effects = held.map((t) => (t.kind === 'wire' ? { set: 'gone', key: t.key } : { set: 'to', key: t.key, at: 'tray' }));
    if (this.quick) for (const e of effects) this.shown.apply(e, this.now);
    else this.start(w, { id: `down:${held[0].key}`, do: 'putaway', keys: held.map((t) => t.key), needs: [], acts: [act('laydown', 0.35, { keys: held.map((t) => t.key), to: 'tray', marks: [mark(0.5, ...effects)] })], say: 'puts it down again' });
  }

  // Everything that is left, at once: a cloud with gloves and tools in it, and out of it comes the finished machine
  flurry() {
    this.quick = true;
    for (const w of this.workers) this.cut(w);
    this.quick = false;
    this.running.clear();
    this.flurryAt = Infinity;
    this.source.lag?.();                                               // what was in their hands a moment ago is still to be done
    const jobs = inOrder(this.source.plan(RUSH, true));
    this.jobs = [];
    this.opened = null;
    if (!jobs.length) return;
    this.stats.flurries++;
    const groups = jobs.map((job) => job.acts.flatMap((a) => a.marks.flatMap((m) => m.effects))).filter((g) => g.length);
    const seconds = lasting(jobs.length), a = act('flurry', seconds, { jobs: jobs.map((j) => ({ do: j.do, focus: j.focus ?? null, say: j.say })), marks: groups.map((g, i) => mark(0.08 + (0.86 * (i + 1)) / groups.length, ...g.map((e) => (e.who === '*' ? { ...e, who: 'you' } : e)))) });
    const job = { id: 'flurry', do: 'flurry', order: 0, needs: [], keys: jobs.flatMap((j) => j.keys), jobs, acts: [a], where: 'bench', ends: 'bench', seconds, scene: true, say: `everything that is left goes together in one cloud of dust: ${jobs.length} jobs` };
    this.workers.forEach((w, i) => {
      Object.assign(w, { at: 'bench', out: true });
      this.start(w, i ? { ...job, id: `flurry:${w.who}`, shadow: true, acts: [act('flurry', seconds, { helper: true })] } : job);
    });
  }

  // Nobody has seen anything of it: the picture is as it should be, and the hands stand beside it
  still() {
    for (const w of this.workers) this.drop(w);
    this.jobs = [];
    this.running.clear();
    this.opened = null;
    Object.assign(this, { rung: 0, speed: 1, goal: 1, due: Infinity, flurryAt: Infinity });
    this.workers.forEach((w, i) => Object.assign(w, { at: 'bench', out: i === 0, job: null, act: null, played: false, i: 0, waited: 0 }));
  }
}

// Is something taken into the hands here? That is worth waiting for: a part nobody has picked up would come along through the air by itself
// Whoever has a tray, a lid or a whole arm in the hands gets the time to put it down: ended half way it would drop out of them
const HEAVY = new Set(['mount', 'lidOn', 'lidOff', 'laydown', 'stand']);
const fetches = (a) => HEAVY.has(a.act) || a.marks.some((m) => m.effects.some((e) => e.at === 'hands'));
// Does this job do anything with that thing?
export const touches = (job, key) => job.keys.includes(key) || job.acts.some((a) => a.key === key || a.keys?.includes(key) || a.marks.some((m) => m.effects.some((e) => e.key === key)));

const lasting = (jobs) => Math.max(FLURRY.least, Math.min(FLURRY.most, 1.4 + FLURRY.each * jobs));

const ELSEWHERE = new Set(['trip', 'load', 'collect', 'shop', 'work', 'edges', 'paint', 'putaway', 'program']);
const onRobot = (job) => !ELSEWHERE.has(job.do);

export const ERRANDS = new Set(['trip', 'load', 'collect', 'shop']);
const BRINGS = new Set(['trip', 'collect', 'shop']);                     // these end with a tray on the bench
// How gladly somebody takes a job: the smaller, the sooner. With helpers at the bench it is the gloves that fetch things, a little
// ahead of time: the one with the face stays at the bench, where they are looked at
function liking(job, who, hands) {
  if (hands < 2) return job.order;
  if (ERRANDS.has(job.do)) return job.order - (who === 'you' ? 0 : 9);
  return job.order + (who === 'you' ? 1 : 0);
}

// The jobs in an order in which each has what it needs
function inOrder(jobs) {
  const left = [...jobs], open = new Set(jobs.map((j) => j.id)), out = [];
  while (left.length) {
    const i = Math.max(0, left.findIndex((j) => !j.needs.some((id) => open.has(id))));
    const [job] = left.splice(i, 1);
    open.delete(job.id);
    out.push(job);
  }
  return out;
}
