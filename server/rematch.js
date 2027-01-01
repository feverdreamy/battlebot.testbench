// Rematches: two machines are to meet again, and before that both builders get their bench, the store and a time of their own.
// Each keeps its machine, changes it, or builds a new one. The box stays free for others meanwhile. What a builder has entered
// counts until something new of its own passes inspection and is submitted. When both are through, the fight goes to the ring,
// as one fight or best of so many, like any other.
import { inMinutes } from './clock.js';
import { onTheBench } from './outlook.js';
import { clamp, readJson, word, writeJson } from './util.js';

const PATIENCE = 15 * 60e3;       // a builder that says nothing for this long doesn't hold up the other one
const STALE = 60 * 60e3;          // a wish for a rematch that nobody took up
const LONGEST = 600;              // minutes

export class Rematches {
  constructor(app, file) {
    this.app = app;
    this.file = file;
    // { id, minutes, by, sides: [{ robot, key: of its builder's bench, agent, choice, done }] }. After a restart the builders are away until they call
    this.open = (readJson(file) ?? []).map((one) => ({ ...one, sides: one.sides.map((side) => ({ ...side, agent: null, since: Date.now() })) }));
    this.asked = [];              // { robot, against, agent, at }: an agent would like one
  }

  public() {
    const name = (id) => this.app.store.robot(id)?.name ?? null;
    return {
      open: this.open.map(({ id, minutes, by, sides }) => ({ id, minutes, by, sides: sides.map((s) => ({ robot: s.robot, name: name(s.robot), agent: s.agent?.id ?? null, choice: s.choice, done: s.done })) })),
      asked: this.asked.map(({ robot, against, agent }) => ({ robot, against, agent: agent.id, names: [name(robot), name(against)] })),
    };
  }

  save() {
    writeJson(this.file, this.open.map(({ id, minutes, by, sides }) => ({ id, minutes, by, sides: sides.map(({ robot, key, agent, choice, done }) => ({ robot, key: agent?.key ?? key, choice, done })) })));
  }

  // A builder is at its bench again. key: the one that bench had
  rejoin(agent, key = agent.key) {
    const side = this.open.flatMap((one) => one.sides).find((s) => !s.agent && s.key === key);
    if (!side) return;
    Object.assign(side, { agent, key: agent.key, since: Date.now() });
    if (!side.done) agent.rebuilding = true;
    this.save();
  }

  // Where this agent has a side, also when it is through and the other one is not
  of(agent) {
    return this.open.find((one) => one.sides.some((side) => side.agent === agent)) ?? null;
  }

  side(agent) {
    return this.of(agent)?.sides.find((side) => side.agent === agent) ?? null;
  }

  // The robot on the other side of this agent's rematch
  against(agent) {
    return this.of(agent)?.sides.find((side) => side.agent !== agent)?.robot ?? null;
  }

  minutes(agent) {
    return this.of(agent)?.minutes ?? null;
  }

  // ---- starting one

  // a and b are robot ids or agent ids. by: 'person', 'both', or the id of the agent that asked. back: builders that are not
  // here are fetched first; otherwise their robots fight as they are
  begin(given, { minutes = null, by = 'person', back = false, client = null } = {}) {
    const { app } = this, { ring, store } = app, ids = given.map((id) => ring.entrant(id));
    if (ids[0] === ids[1]) throw new Error('A rematch takes two different robots.');
    for (const id of ids) {
      if (ring.busy && [ring.match.a, ring.match.b].includes(id)) throw new Error(`${store.robot(id).name} is still in a match. A rematch can begin when that is over.`);
      if (this.open.some((one) => one.sides.some((side) => side.robot === id))) throw new Error(`${store.robot(id).name} has a rematch coming up already.`);
    }
    if (back) for (const id of ids) app.fetchBuilder(id, client);
    const time = minutes === null || minutes === undefined || minutes === '' ? app.options.clock : clamp(Math.round(Number(minutes)) || 0, 0, LONGEST);
    const one = { id: `r${word(6)}`, minutes: time, by, sides: ids.map((robot) => { const agent = ring.owner(robot); return { robot, key: agent?.key ?? null, agent, choice: null, done: !agent, since: Date.now() }; }) };
    this.open.push(one);
    this.save();
    this.asked = this.asked.filter((ask) => !(ids.includes(ask.robot) && ids.includes(ask.against)));
    for (const { agent, robot } of one.sides) {
      if (!agent) continue;
      Object.assign(agent, { rebuilding: true, kept: null, anew: 0 });
      if (agent.entered) {
        agent.set({ status: 'designing', station: null });
        app.clock.rebuild(agent);
      }
      const other = store.robot(ids.find((id) => id !== robot));
      agent.tell(`${by === 'both' ? 'Both of you asked for it' : by === agent.id ? 'The person says yes' : 'The person wants to see it again'}: there will be a rematch, ${store.robot(robot).name} against ${other.name}.`, 'rebuild', { rematch: one.id });
    }
    this.through(one);
    app.sync();
    return one;
  }

  // An agent would like one. It takes the person, or both builders with somebody there to watch. → what to tell it, null when that settles it
  ask(agent, against) {
    const { app } = this, robot = agent.entry?.robotId, foe = app.store.robot(against);
    if (!robot) throw new Error('You have not submitted a robot yet.');
    if (!foe) throw new Error('That robot is not here any more.');
    if (this.of(agent)) return this.outlook(agent);
    if (app.ring.busy && [app.ring.match.a, app.ring.match.b].includes(robot)) throw new Error('Your match is still on. Ask when it is over.');
    const other = app.ring.owner(against), same = this.asked.find((ask) => ask.agent === agent && ask.against === against);
    if (same) return `You have asked for that already. ${this.waitsFor(foe, other)}`;
    const both = this.asked.some((ask) => ask.robot === against && ask.against === robot);
    app.log(agent, null, `would like a rematch against ${foe.name}`, { say: true });
    this.asked.push({ robot, against, agent, at: Date.now() });
    app.sync();
    if (both && app.watched) {
      this.begin([robot, against], { by: 'both' });
      return null;
    }
    if (!both) other?.tell(`${app.store.robot(robot).name} (${agent.name}) would like a rematch against your ${foe.name}. rematch {} says that you want one too. You need not.`);
    return `The person has been told that you would like a rematch against ${foe.name}. ${this.waitsFor(foe, other)}`;
  }

  waitsFor(foe, other) {
    return `It begins when the person says yes${other ? `, or when ${foe.by} wants one too while somebody is watching` : ''}. Call wait as usual, and go on improving your machine if you like.`;
  }

  // ---- while they build

  // keep: what it has entered fights as it is. change and new only tell the audience what it is up to
  choose(agent, choice) {
    const side = this.side(agent);
    side.choice = choice;
    this.save();
    this.app.log(agent, null, { keep: 'sends the same machine in again', change: 'goes back to the bench to change its machine', new: 'clears the bench and builds a new machine' }[choice]);
    if (choice === 'new') agent.anew = agent.rev + 1;
    if (choice === 'keep') {
      agent.time = null;
      agent.set({ status: 'ready', station: null });
      this.app.ring.settled(agent);
    }
    this.app.sync();
  }

  // It has submitted, chosen to keep, run out of time or left. A robot under a new name takes the place of the old one
  settled(agent) {
    const one = this.of(agent), side = this.side(agent);
    if (!side) return;
    side.robot = agent.entry?.robotId ?? side.robot;
    if (agent.status === 'gone') side.agent = null;
    if (side.done) return;
    side.done = true;
    agent.anew = 0;
    this.save();
    const other = one.sides.find((s) => s !== side).agent;
    if (other?.entered && agent.status !== 'gone') this.app.clock.oneThrough(agent, other);
    this.through(one);
  }

  through(one) {
    if (!this.open.includes(one) || one.sides.some((side) => !side.done)) return;
    this.open = this.open.filter((other) => other !== one);
    this.save();
    const [a, b] = one.sides.map((side) => side.robot);
    if ([a, b].every((id) => this.app.store.robot(id))) this.app.ring.request(a, b);
  }

  // The person doesn't want to wait any longer
  now(id) {
    const one = this.find(id);
    for (const side of one.sides) {
      const { agent, done } = side;
      if (!agent) side.done = true;
      if (done || !agent) continue;
      agent.time = null;
      if (agent.entered) agent.set({ status: 'ready', station: null });
      agent.tell(`The person wants the rematch now, so ${this.app.store.robot(agent.entry.robotId).name} goes in as you last submitted it.`, 'info');
      this.app.ring.settled(agent);
    }
    this.through(one);
  }

  off(id) {
    const one = this.find(id);
    this.open = this.open.filter((other) => other !== one);
    this.save();
    for (const { agent, done } of one.sides) {
      if (!agent) continue;
      if (!done) Object.assign(agent, { rebuilding: false, time: null, anew: 0 });
      if (!done && agent.entered) agent.set({ status: 'ready' });
      agent.tell('The person has called the rematch off. Your entered machine stays as it is.', 'news');
    }
    this.app.sync();
  }

  // All of them at once, and nobody is told: whoever does this has something else to say (section.js)
  clear() {
    this.open = [];
    this.asked = [];
    this.save();
  }

  find(id) {
    const one = this.open.find((other) => other.id === id);
    if (!one) throw new Error('That rematch is not on any more.');
    return one;
  }

  // Called now and then
  tick(now = Date.now()) {
    this.asked = this.asked.filter((ask) => now - ask.at < STALE && ask.agent.status !== 'gone' && this.app.store.robot(ask.against) && ask.agent.entry?.robotId === ask.robot);
    for (const one of [...this.open]) {
      for (const side of one.sides) {
        const { agent, done, since } = side;
        if (!agent && !done && now - since > PATIENCE) {          // it has not come back after a restart
          side.done = true;
          this.through(one);
        }
        if (done || !agent?.entered || agent.waiters.size || now - Math.max(agent.heard, since) < PATIENCE) continue;
        this.app.log(agent, null, 'has not been heard from for a while, so its machine goes in as it is');
        this.app.ring.settled(agent);
      }
    }
  }

  // ---- what an agent reads about it, or null

  outlook(agent) {
    const side = this.side(agent);
    if (!side) return null;
    const { app } = this, foe = app.store.robot(this.against(agent)), other = this.of(agent).sides.find((s) => s !== side);
    const waits = other.done ? null : other.agent?.name ?? foe.by;
    if (side.done) return `REMATCH. ${app.store.robot(side.robot).name} against ${foe.name} starts as soon as ${waits} is ready too. Until then you can go on, and submit something better: the last one you submitted fights.`;
    return [
      `REMATCH against ${foe.name}. The store is open and you have ${agent.deadline ? inMinutes(Math.max(0, agent.deadline - Date.now())) : 'as much time as you want'}. ${onTheBench(app, agent)}`,
      '  Keep it:    rematch {"choose": "keep"}. The machine you entered fights again as it is.',
      '  Change it:  work on it, then submit.',
      '  Build new:  rematch {"choose": "new"} clears your bench. Submitted under a new name it is a robot of its own; the old one stays on the list.',
      `What you entered counts until you submit something else that passes inspection. test {"what": "spar", "against": "${foe.name}"} tries a machine against ${foe.name} as it was. It starts when you are through${waits ? ` and ${waits} is too` : ''}.`,
    ].join('\n');
  }
}
