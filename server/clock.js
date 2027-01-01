// Time: how long everybody has, who is told what about it and when, and what happens when it is over.
//
// There is one clock for building, and it is the same for everybody (this.shared): it begins when the first of them sits down, whoever comes later has
// what is left of it, handing something in stops it for nobody, and the person makes it longer or shorter for all of them at once. As long as it runs
// everybody has it, also who has entered already: they go on making their machine better.
//
// agent.time is null (as long as they want) or
//   { phase, from, until, told, given, why }
//   phase   store   in the store, before the design time begins. The first piece of work begins it early
//           design   designing and building: the shared clock
//           rebuild  between two rounds
//           grace    the time was over and nothing passed inspection: a few minutes to put that right
//           finish   already entered, and changing something when the person asked for the fight
//           out      it is over and nothing went in: the others don't wait for this one, but it may still submit
//           free     the same, and the person wants to wait for it
//   until   when it is over, or null for no end. told: which marks have been said (minutes left)
//   given   the person has set it
import path from 'node:path';
import { readJson, writeJson } from './util.js';
import { adviceFor } from './advice.js';

export const MINUTE = Number(process.env.KERF_MINUTE) || 60e3;      // shorter in tests
const MARKS = [10, 5, 2, 1];
const GRACE = 3, FINISH = 1;
const SILENT = 15;             // minutes without a sign of life, while somebody else is ready, that count as having stopped
const BACK = 5;                // what somebody gets at least who comes back after the time ran out without them
const LAST = 5;                // minutes before the end in which nobody tests any more, or the last third of a short time
const BEAT = 30e3;             // how often it is written down that the server is running
const DAY = 86400e3;
const OURS = 2e3;              // ms an answer may take in the extra minutes before the time it needs is ours: that clock stands for the rest of it
const ACTIVE = 3;              // minutes since the last call of somebody who is still working on an entered machine

export const inMinutes = (ms) => {
  const left = ms / MINUTE;
  if (left < 0.9) return left < 0.6 ? 'less than a minute' : 'about a minute';
  const n = Math.round(left);
  return `${n} minute${n === 1 ? '' : 's'}`;
};

// Which marks somebody hears who has so many minutes: half of it, and 10, 5, 2 and 1
export function marksOf(total) {
  const fixed = MARKS.filter((m) => m <= total * 0.8), half = total / 2;
  const own = half > 1 && !fixed.some((m) => Math.abs(m - half) < Math.max(1.5, total * 0.1));
  return (own ? [...fixed, half] : fixed).sort((a, b) => b - a);
}

export class Clock {
  constructor(app, data) {
    this.app = app;
    this.file = path.join(data, 'alive.json');
    const { at = null, outages = [], shared = null, tests = null } = readJson(this.file, {}) ?? {};
    const now = Date.now();
    this.tests = tests;            // false: the person has closed testing. true: they have opened it although little time is left. null: as the time says
    this.shared = shared && at ? { ...shared, from: shared.from + now - at, until: shared.until && shared.until + now - at } : null;
    this.outages = [...outages, ...(at ? [[at, now]] : [])].filter(([, to]) => now - to < DAY);     // when nobody could work here
    this.beat(now);
  }

  beat(now = Date.now()) {
    if (now - (this.beaten ?? 0) < Math.min(BEAT, MINUTE)) return;
    this.beaten = now;
    this.stop(now);
  }

  stop(now = Date.now()) {
    writeJson(this.file, { at: now, outages: this.outages, shared: this.shared ?? undefined, tests: this.tests ?? undefined });
  }

  get options() {
    return this.app.options;
  }

  // ---- setting it

  set(agent, phase, minutes, more = {}) {
    const from = Date.now();
    agent.time = { phase, from, until: minutes === null ? null : from + minutes * MINUTE, told: [], given: false, ...more };
    this.app.keepBench(agent);
    this.app.sync();
  }

  // Somebody has sat down at an empty bench, or the person has changed the times
  arrive(agent) {
    const { store, clock } = this.options, had = agent.kept?.time;
    agent.kept = null;
    if (agent.entry && !agent.rebuilding) agent.time = this.runs && this.others(agent).length ? this.mine() : null;
    else if (had) agent.time = this.restored(agent, had);        // back in another conversation, in the middle of it
    else if (agent.rebuilding) this.rebuild(agent);
    else if (store) this.set(agent, 'store', store);
    else this.design(agent, clock || null);
  }

  // ---- the one clock for building

  get runs() { const { shared } = this; return !!shared && (shared.until === null || shared.until > Date.now()); }

  // Those for whom it runs
  together() { return this.app.agents.filter((a) => a.entered && !['gone', 'fighting'].includes(a.status) && !a.rebuilding && !this.app.rematches?.of(a)); }

  // It as somebody has it. What is past already is not told any more
  mine() {
    const { from, until, given } = this.shared, left = (until - Date.now()) / MINUTE;
    return { phase: 'design', from, until, given: !!given, told: until === null ? [] : marksOf((until - from) / MINUTE).filter((m) => left <= m) };
  }

  // It begins, or the person has moved its end: from now on that is so for all of them
  share(shared, who = this.together()) {
    this.shared = shared;
    for (const agent of who) { agent.time = shared && this.mine(); this.app.keepBench(agent); }
    this.stop();
    this.app.sync();
  }

  // The design time begins. Whoever comes later has the same end as the others; when nobody else is here, or it is over, it begins anew
  design(agent, minutes) {
    const now = Date.now();
    if (this.runs && this.others(agent).some((a) => !a.rebuilding && a.time?.phase === 'design')) { agent.time = this.mine(); this.app.keepBench(agent); this.app.sync(); return; }
    this.share(minutes ? { from: now, until: now + minutes * MINUTE, given: false } : null, [agent, ...this.together().filter((a) => a !== agent && a.time?.phase !== 'store' && !a.entry)]);
  }

  // Everybody begins anew, in another section or in this one
  fresh() { this.shared = this.tests = null; for (const agent of this.together()) agent.time = null; }

  // For the page
  public() { const { shared } = this; return shared && { from: shared.from, until: shared.until, given: !!shared.given }; }

  // Building begins, so the time in the store is over
  begin(agent) {
    if (agent.time?.phase !== 'store') return null;
    this.design(agent, this.options.clock || null);
    return agent.time ? `Your time in the store ends here and your design time begins: ${inMinutes(agent.time.until - Date.now())}.` : 'Your time in the store ends here. There is no limit on the design time.';
  }

  // Between two rounds, or before a rematch, which can have a time of its own (0: no end)
  rebuild(agent) {
    const minutes = this.app.rematches?.minutes(agent) ?? this.options.between;
    if (minutes) this.set(agent, 'rebuild', minutes);
    else agent.time = null;
  }

  // What the time to rebuild is the time before
  before(agent) {
    return this.app.rematches?.of(agent) ? 'the rematch' : 'the next round';
  }

  // ---- testing, which is where the time goes

  // Why somebody may not test any more, or ''
  shut(agent) {
    const { time } = agent, left = time?.until ? time.until - Date.now() : Infinity;
    const why = time?.phase === 'finish' ? 'The fight is about to begin, so nobody tests any more.' : this.tests === false ? 'The person watching has closed testing for everybody.'
      : this.tests === null && (time?.phase === 'grace' || ['design', 'rebuild'].includes(time?.phase) && left <= Math.min(LAST * MINUTE, (time.until - time.from) / 3)) ? `Testing is closed: ${inMinutes(Math.max(0, left))} left.` : '';
    return why && `${why} Finish what is on your bench and submit it, then wait. inspect still says whether it passes.`;
  }

  // The person's switch. Whatever test is running ends with it
  test(open) {
    const who = this.seated();
    this.tests = open ? null : false;
    if (open && who.some((a) => this.shut(a) && a.time?.phase !== 'finish')) this.tests = true;
    for (const agent of who) {
      const why = this.shut(agent);
      if (why) this.cut(agent, why);
      agent.tell(open ? 'The person watching has opened testing again.' : why, 'person');
      agent.untested = !!why;
    }
    this.app.log(who[0], null, open ? 'Testing is open again' : 'Nobody tests any more');
    this.stop();
    this.app.sync();
  }

  // A test that is running, or a program that tests, ends now: a fight does not wait for it
  cut(agent, why) { this.app.pool?.drop(agent.id, (job) => job.kind === 'bench' || job.kind === 'script' && job.data.tests, why); }

  seated() { return this.app.agents.filter((a) => a.entered && !['gone', 'fighting'].includes(a.status)); }

  // For the page. by: who has closed it
  testing() {
    const who = this.seated(), open = !who.length || who.some((a) => !this.shut(a));
    return { open, by: open ? null : this.tests === false ? 'person' : 'time' };
  }

  // ---- others

  others(agent) {
    return this.app.agents.filter((a) => a !== agent && a.entered && a.status !== 'gone');
  }

  // Those who are done and here to see a fight. One that has said nothing for long is not waiting for anybody
  ready(agent) {
    return this.others(agent).filter((a) => a.entry && !a.entry.changed && a.status === 'ready' && !a.rebuilding && (a.waiters.size || Date.now() - a.heard < SILENT * MINUTE));
  }

  // Those who are still at it and whom the others wait for
  building(agent) {
    return this.others(agent).filter((a) => !a.entry && a.time?.phase !== 'out');
  }

  // Somebody has entered a robot. first: they had none in before. The clock goes on for everybody, also for them
  entered(agent, { first }) {
    if (agent.rebuilding || agent.time?.phase !== 'design' || !this.runs) agent.time = null;
    const still = this.building(agent);
    if (!first) return;
    for (const other of still) other.tell(`${nameOf(agent)} is ready.${other.time?.phase === 'design' && other.time.until ? ' Your time stays as it is.' : ''}`, 'info');
    if (!still.length) this.lastCall(agent);
  }

  // One side of a rematch is through. When the other one is as well, the first may be changing something again
  oneThrough(agent, other) {
    if (!other.rebuilding) this.lastCall(agent, other);
    else other.tell(`${nameOf(agent)} is ready.`, 'info');
  }

  // Everybody is in. foe: only that one, before a rematch: it begins by itself, so whoever is still changing something gets a minute to hand that in
  lastCall(last, foe = null) {
    for (const agent of (foe ? [foe] : this.others(last)).filter((a) => a.entry && !a.rebuilding)) {
      if (foe && this.changing(agent)) this.lastMinute(agent, `${nameOf(last)} is ready, so the rematch can start.`);
      else agent.tell(`${nameOf(last)} is ready, so ${foe ? 'the rematch starts' : 'everybody is in. The person starts the fight when they like'}.${agent.entry.rev !== agent.rev ? ' What you have changed since you entered counts only if you submit it.' : ''}`, 'info');
    }
  }

  // Is somebody who has entered at work on something they have not handed in?
  changing(agent) { return agent.entry.rev !== agent.rev && !agent.waiters.size && Date.now() - agent.heard < ACTIVE * MINUTE; }
  lastMinute(agent, why) {
    this.set(agent, 'finish', FINISH);
    this.cut(agent, 'The fight is about to begin.');
    tellTime(agent, `${why} What you have changed since you entered is not in the box yet: you have ${inMinutes(FINISH * MINUTE)} to submit it. Otherwise the version you entered fights.`, 'clock');
  }

  // The person has asked for the fight: whoever is still changing something has a last minute, and for the two of them the clock is over
  calls(robotIds) {
    for (const agent of this.app.agents.filter((a) => a.entry && !a.rebuilding && robotIds.includes(a.entry.robotId) && a.time?.phase !== 'finish')) {
      if (this.changing(agent)) this.lastMinute(agent, 'The person starts the fight.');
      else if (agent.time?.phase === 'design') agent.time = null;
    }
    if (!this.together().some((a) => a.time?.phase === 'design')) this.shared = null;
  }

  // How long a fight between these robots has to wait for somebody who is just finishing. 0: not at all
  holds(robotIds) {
    const left = this.app.agents.filter((a) => a.time?.phase === 'finish' && robotIds.includes(a.entry?.robotId)).map((a) => a.time.until - Date.now());
    return Math.max(0, ...left);
  }

  // ---- the person's hand on it

  // minutes: so many more, or less than none for so many fewer; null: no limit; 0: over now. Always for all of them: for everybody who rebuilds when
  // that is what this one does, and else for everybody who builds. agent may be left out
  give(agent, minutes) {
    const again = this.app.agents.filter((a) => a.rebuilding && a.status !== 'gone'), re = agent ? agent.rebuilding : again.length > 0, who = re ? again : this.together(), now = Date.now();
    if (agent && !agent.entered) throw new Error(`${agent.label} has not sat down yet.`);
    if (agent?.status === 'fighting') throw new Error(`${agent.name} is in the box.`);
    if (!who.length) throw new Error('Nobody is building.');
    const more = Number(minutes), all = who.length > 1 ? ' That goes for everybody.' : '';
    if (minutes === 0) {
      if (!re) this.shared = { from: now, ...this.shared, until: now, given: true };
      for (const a of who) if (!a.entry || a.rebuilding || a.time) this.over(a, now, { now: true });
      return this.app.sync();
    }
    if (minutes !== null && !(more && Math.abs(more) <= 600)) throw new Error('Give a number of minutes, up to 600.');
    const last = who.map((a) => a.time).filter((t) => t?.until > now).sort((x, y) => y.until - x.until)[0], time = !re && this.runs ? this.shared : last;      // the store or the extra minutes, when it does not run
    const end = time?.until > now ? time.until + (time.phase === 'store' ? this.options.clock * MINUTE : 0) : now;
    const until = minutes === null ? null : Math.max(now + MINUTE, end + more * MINUTE), from = (!re && this.shared?.from) || (end > now ? time.from : now);
    if (re) for (const a of who) this.set(a, 'rebuild', null, { from, until, given: true });
    else this.share({ from, until, given: true }, who);
    const n = Math.abs(more), many = `${n} ${end > now ? (more > 0 ? 'more ' : '') : ''}minute${n === 1 ? '' : 's'}`;
    for (const a of who) {
      const isIn = a.entry && !a.rebuilding ? ' You are in already: go on making your machine better if you like, and submit it again. Until then the version you entered counts.' : '';
      tellTime(a, minutes === null ? `The person watching has taken the time limit away.${all} Take the time you need.${isIn}`
        : `The person watching has ${more > 0 ? `given you ${many}` : `made the time ${many} shorter`}. You have ${inMinutes(until - now)} now.${all}${isIn}`, 'person');
    }
    this.app.log(who[0], null, minutes === null ? 'There is no time limit any more' : more > 0 ? `Everybody gets ${many}` : `The time is ${many} shorter`);
    return undefined;
  }

  // The rules have changed while people are at work
  changed(before) {
    const now = this.options, { app } = this, at = Date.now(), say = (agent, minutes) => tellTime(agent, minutes ? `The person has set a time limit: you have ${inMinutes(minutes * MINUTE)} from now.` : 'The person has lifted the time limit.', 'person');
    if (now.clock !== before.clock) {
      const who = this.together().filter((a) => a.time?.phase !== 'store');
      this.share(now.clock ? { from: at, until: at + now.clock * MINUTE, given: false } : null, who);
      for (const agent of who) say(agent, now.clock);
    }
    if (now.between !== before.between) for (const agent of app.agents.filter((a) => a.entered && a.rebuilding && !a.time?.given && !app.rematches?.of(a))) {
      if (now.between) this.set(agent, 'rebuild', now.between); else agent.time = null;
      say(agent, now.between);
    }
  }

  // ---- telling

  // The mark that is due and has not been said, or null
  mark(agent, now = Date.now()) {
    const { time } = agent;
    if (!time?.until || ['finish', 'grace'].includes(time.phase) || agent.entry && !agent.rebuilding && agent.entry.rev === agent.rev) return null;      // whoever is done is left in peace
    const left = (time.until - now) / MINUTE, total = (time.until - time.from) / MINUTE;
    if (left <= 0) return null;
    const due = marksOf(total).filter((m) => left <= m + 0.02 && !time.told.includes(m));
    return due.length ? { due, left, half: Math.abs(left - total / 2) < total * 0.08 } : null;
  }

  // The notice for the answer that is going out now, whatever the tool. → { text, undo } or null. Said once
  notice(agent) {
    const found = this.mark(agent);
    if (!found) return null;
    const { time } = agent, { due, left, half } = found;
    time.told.push(...due);
    const head = `${half ? 'Half of your time is over: ' : ''}${inMinutes(left * MINUTE)} left${{ store: ' in the store', rebuild: ` before ${this.before(agent)}` }[time.phase] ?? ''}.`;
    return {
      text: `TIME. ${head[0].toUpperCase()}${head.slice(1)} ${adviceFor(agent, this.app, left)}`,
      undo: () => { time.told = time.told.filter((m) => !due.includes(m)); agent.wakeAll(); },
    };
  }

  // The quiet line under every other answer
  line(agent) {
    const { time } = agent;
    if (!time?.until) return time?.phase === 'out' ? 'Your time is over and nothing is entered. submit still takes your machine as soon as it passes inspection.' : '';
    const left = inMinutes(Math.max(0, time.until - Date.now()));
    return {
      store: `Time left in the store: ${left}. The design time begins after it, or with your first part.`,
      design: `Design time left: ${left}.${this.shut(agent) ? ' Testing is closed.' : ''}`, rebuild: `Time left before ${this.before(agent)}: ${left}.`,
      grace: `Extra time left to get it through inspection: ${left}.`, finish: `Time left to submit what you have changed: ${left}.`,
    }[time.phase] ?? '';
  }

  // What the brief says about it
  rules({ inviting = false } = {}) {
    const sharing = this.runs && this.together().filter((a) => a.time?.phase === 'design').length > (inviting ? 0 : 1);
    const { store, clock, between, late, bestOf, rebuild } = this.options;
    return [
      store ? `You begin with ${store} minutes in the store, to look at what there is and decide. The design time begins when they are over, or as soon as you make or fit the first part.` : null,
      clock ? `${sharing ? `Everyone shares ${clock} minutes to design and build. You get the time left on the clock.` : `You have ${clock} minutes to design and build.`} It is one clock, the same for everybody. The first builder starts it and handing something in stops it for nobody. The person can make it longer or shorter. You are told when half of it is over and when 10, 5, 2 and 1 minutes are left. In the last ${Math.min(LAST, Math.floor(clock / 3))} minutes nobody can test any more, so try things out before that.` : 'You have as much time as you want to begin with. Use it: the difference between a first idea and a tested one is most of the fight.',
      clock ? `When the time is over, the last version of your machine that passed inspection goes in by itself. If there never was one you get ${GRACE} more minutes, and then ${late === 'wait' ? 'the others wait for you' : 'the others fight without you'}. So get something that drives and passes early, and make it better from there.` : null,
      rebuild && bestOf > 1 && between ? `Between two rounds you have ${between} minutes to rebuild.` : null,
    ].filter(Boolean).join(' ');
  }

  // ---- what the workshop itself needs

  // The clock everybody shares runs straight on, whatever is worked out: the person sees it and can add to it. Only the few extra minutes to get through
  // inspection stand while a big change is worked out on a full computer. → call it when the answer is there
  working(agent) {
    const work = (agent.atWork ??= { calls: 0, since: 0 });
    if (!work.calls++) work.since = Date.now();
    return () => {
      const { time } = agent, ours = this.ours(agent);
      if (--work.calls) return;                    // another call of the same agent is still being answered
      if (!time?.until || !ours) return;
      Object.assign(time, { from: time.from + ours, until: time.until + ours });
    };
  }

  // ms the clock of somebody has been standing by now
  ours(agent, now = Date.now()) {
    return agent.atWork?.calls && agent.time?.phase === 'grace' ? Math.max(0, now - Math.max(agent.atWork.since, agent.time.from) - OURS) : 0;
  }

  // ---- when it is over

  // Called every few seconds
  tick(now = Date.now()) {
    this.beat(now);
    for (const agent of this.app.agents.filter((a) => a.entered && a.status !== 'gone')) {
      if (agent.time?.until && now >= agent.time.until + this.ours(agent, now)) this.over(agent, now);
      else if (agent.waiters.size && this.mark(agent, now)) agent.wakeAll();
      else if (this.stopped(agent, now)) this.over(agent, now, { silent: true });
      const why = this.shut(agent);
      if (!!why === !!agent.untested) continue;
      agent.untested = !!why;
      if (why && agent.time?.phase !== 'finish') agent.tell(why, 'clock');
      this.app.sync();
    }
  }

  // Building, silent for long, and somebody waits
  stopped(agent, now) {
    if (agent.entry || agent.waiters.size || ['out', 'free'].includes(agent.time?.phase)) return false;
    return now - agent.heard > SILENT * MINUTE && this.ready(agent).length > 0;
  }

  over(agent, now, { silent = false, now: asked = false } = {}) {
    const { phase } = agent.time ?? { phase: 'design' }, { app } = this;
    if (phase === 'store' && !silent && !asked) return this.storeOver(agent);
    if (phase === 'finish') return this.finished(agent);
    if (agent.rebuilding) return this.roundOver(agent);
    if (agent.entry) return this.better(agent);
    const good = agent.lastGood ?? (agent.facts?.ok && agent.design.items.length ? agent : null);
    const why = silent ? 'You had said nothing for a long time' : asked ? 'The person has ended your design time' : 'The design time is over';
    if (good) {
      const record = app.submit(agent, good.design, good.facts, good.rev, { late: true });
      return tellTime(agent, `${why}. ${record.name} has been entered as it ${good.rev === agent.rev ? 'stood on your bench' : `was when it last passed inspection, ${agent.rev - good.rev} change${agent.rev - good.rev > 1 ? 's' : ''} ago`}. You can still improve it and submit again until the fight begins.`, 'rebuild');
    }
    if (phase !== 'grace' && !silent && !asked) {
      this.set(agent, 'grace', GRACE);
      agent.set({ error: 'Out of time, and the machine does not pass inspection yet.' });
      return tellTime(agent, `${why}, and nothing of yours has passed inspection yet. You have ${GRACE} more minutes. ${adviceFor(agent, app, GRACE, { all: true })}`, 'rebuild');
    }
    return this.without(agent, why);
  }

  // The clock is over for somebody who is in already: what they have made better since goes in, if it passes
  better(agent) {
    const good = agent.lastGood;
    agent.time = null;
    if (good && good.rev > agent.entry.rev) {
      const record = this.app.submit(agent, good.design, good.facts, good.rev, { late: true });
      return tellTime(agent, `The time is over. ${record.name} goes in as it ${good.rev === agent.rev ? 'stands on your bench' : 'was when it last passed inspection'}.`, 'info');
    }
    if (agent.entry.rev !== agent.rev) tellTime(agent, 'The time is over. The version you entered fights: what you have changed since does not pass inspection.', 'info');
    this.app.keepBench(agent);
    return this.app.sync();
  }

  storeOver(agent) {
    this.design(agent, this.options.clock || null);
    tellTime(agent, `Your time in the store is over. ${agent.time ? `You have ${inMinutes(agent.time.until - Date.now())} to design and build.` : 'Now build: there is no limit on that.'} You can go back to the store whenever you need something.`, 'clock');
    this.app.log(agent, null, `${agent.name} starts building`);
  }

  finished(agent) {
    agent.time = null;
    tellTime(agent, agent.entry?.rev === agent.rev ? 'The fight can start.' : 'The minute is over. The version you entered goes into the box; what you have changed since stays on your bench and counts when you submit it.', 'info');
    this.app.ring.hurry();
    this.app.sync();
  }

  roundOver(agent) {
    const good = agent.lastGood, over = `The time before ${this.before(agent)} is over`;
    agent.time = null;
    if (good && good.rev > (agent.entry?.rev ?? 0)) {
      const record = this.app.submit(agent, good.design, good.facts, good.rev, { late: true });
      return tellTime(agent, `${over}. ${record.name} goes in as it ${good.rev === agent.rev ? 'stands on your bench' : 'was when it last passed inspection'}.`, 'info');
    }
    tellTime(agent, `${over}. ${agent.entry?.rev === agent.rev ? 'Your machine goes in as it was, repaired.' : 'What is on your bench does not pass inspection, so the machine you had entered goes in, repaired.'}`, 'info');
    agent.set({ status: 'ready' });
    return this.app.ring.settled(agent);
  }

  // Nothing to enter, not even after the extra time
  without(agent, why) {
    const waits = this.options.late === 'wait', others = this.others(agent).filter((a) => a.entry);
    this.set(agent, waits ? 'free' : 'out', null);
    agent.set({ error: 'Out of time, and nothing that passes inspection.' });
    tellTime(agent, `${why}, and there is nothing that could go into the box. ${waits ? 'The person wants to wait for you, so go on, and submit as soon as it passes.' : 'The others don\'t wait for you any more. You can still finish it: submit takes it as soon as it passes, and it fights when the person likes.'} ${adviceFor(agent, this.app, 0)}`, 'rebuild');
    if (!waits) for (const other of others) other.tell(`${nameOf(agent)} has run out of time without a machine that passes inspection. The match goes on without it.`, 'info');
    this.app.log(agent, null, `${agent.name} is out of time with nothing that passes inspection. ${waits ? 'The others wait' : 'The match goes on without it'}`);
    if (!waits && others.length > 1 && !this.building(agent).length) this.lastCall(agent);
  }

  // ---- over a restart

  // What is written down with the bench
  kept(agent) {
    const { time } = agent;
    return time && { ...time, at: Date.now() };
  }

  // The server was not running for a while, and that doesn't count. Whoever comes back too late gets a little
  restored(agent, time) {
    if (time?.phase === 'design' && !agent.rebuilding && this.runs) return this.mine();
    if (!time || (agent.entry && !agent.rebuilding && time.phase !== 'finish')) return null;
    const { at, ...kept } = time, now = Date.now();
    if (!kept.until) return kept;
    const lost = this.outages.reduce((sum, [from, to]) => sum + Math.max(0, to - Math.max(from, at)), 0);
    const out = { ...kept, from: kept.from + lost, until: kept.until + lost };
    if (out.until - now >= BACK * MINUTE || agent.entry && !agent.rebuilding) return out;
    if (kept.back) return out;                   // once only
    return { ...out, back: true, from: now, until: Math.max(out.until, now + Math.min(BACK, (kept.until - kept.from) / MINUTE) * MINUTE), told: [] };
  }
}

// Whoever has not met them yet hears no name of a robot, only whose it is
const nameOf = (agent) => agent.name ?? agent.label;

// What somebody hears about their own time replaces what they have not read yet about it
function tellTime(agent, text, kind) {
  agent.inbox = agent.inbox.filter((item) => !item.time);
  agent.tell(text, kind, { time: true });
}
