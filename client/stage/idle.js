// What somebody does at the bench while there is nothing to build: always for a reason, and the reason comes from the agent (what it
// has just called up: a page of the store, the manual, a measurement, its note), from its machine (what the inspector says) or from the
// work just done (chips on the bench, wheels nobody has turned yet). Every reason counts once. No call for a while means that the agent
// thinks: then they stay at the robot with their hands, or read and draw. No way of doing so comes twice within two minutes. Whatever
// they do here may be broken off at any moment.
import { act, goTo } from './acts.js';
import { middle } from './read.js';
import { the } from './words.js';

export const AGAIN = 120;           // seconds until the same thing may be done again
const LONGER = 20;                 // seconds that something quiet may take longer than usual
const STILL = ['hands', 'peer', 'ponder', 'lean'], TIRED = 60;       // hands that only lie there: after one of these something with a tool, a part or a page first, for so many seconds
const STALE = 60;                  // a call of the agent that is older than this is not shown any more
// The ways to pass the time. on: a hand is on the robot meanwhile. from: seconds without any news before somebody comes to that.
// long: it can go on for longer
export const WAYS = {
  hands: { on: true, long: true, say: 'goes over it with both hands: does anything give?' }, edge: { on: true, say: 'follows an edge with a finger' },
  knock: { on: true, say: 'knocks on the plates and listens' }, joint: { on: true, say: 'moves it by hand and feels how it runs' },
  tight: { on: true, say: 'puts the key on a few bolts again: all tight' }, gauge: { on: true, say: 'measures it with the calliper' },
  offer: { on: true, say: 'holds the next part against its place' }, peer: { on: true, long: true, say: 'bends down and looks at it from near' },
  polish: { on: true, from: 20, say: 'wipes the robot with the rag' }, ponder: { on: true, long: true, say: 'thinks, one hand on the robot' },
  mug: { on: true, from: 25, say: 'has a sip from the mug, one hand on the robot' }, meter: { on: true, say: 'puts the meter on two joints' },
  drawing: { on: true, long: true, say: 'reads the drawing' }, pencil: { say: 'draws a part to see whether it can work' }, write: { say: 'writes down how large it is by now' },
  weigh: { say: 'turns a part over in the hands' }, edges: { say: 'takes the sharp edges off a part with a file' }, sweep: { from: 15, say: 'wipes the bench' }, lean: { long: true, from: 30, say: 'leans on the bench and looks at it' },
};
// What a call of the agent looks like at the bench. If they have only just done that, the next one of the row
export const CALLS = {
  catalogue: ['slate', 'weigh'], manual: ['manual', 'drawing'], preview: ['pencil', 'drawing'], measure: ['gauge', 'edge', 'knock'], inspect: ['peer', 'gauge', 'tight', 'hands'],
  look: ['peer', 'hands', 'knock'], driver: ['program', 'write'], script: ['program', 'write'], note: ['write'],
};
const SAYS = {
  write: (c) => (c.text ? 'writes it down' : undefined),
  slate: (c) => `reads about ${c.name ?? c.section ?? c.ids?.[0] ?? 'parts'} in the catalogue`, manual: (c) => `looks up "${c.heading ?? 'the manual'}" in the manual`, program: () => 'writes the program of the driver',
};

// The same numbers every time, so that a film can be made again
function dice(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const lengthen = (a, s) => {
  a.seconds += s;
  if (a.on?.do) a.on.do.seconds = (a.on.do.seconds ?? 7) + s;
};

export class Idle {
  constructor(places) {
    this.places = places;
    this.had = new Set();          // reasons that were good for something already
    this.turn = 0;
    this.worries = 0;
    this.sorts = new Map();
    this.done = new Map();         // way → when they last did that
    this.none = new Map();         // way → the robot at which there was nothing to do that with
    this.calls = [];               // what the agent has called up and nobody has shown yet: [{ tool, … , at }]
    this.heard = null;             // the number of its last call
    this.now = 0;
    this.held = 0;                 // how many times in a row their hands were on the robot
    this.random = dice(5);
    this.news = { spins: [], wires: [], bolts: [], mess: 0, tools: 0 };      // what the work left to be checked
  }

  // A job is done: is there something in it that somebody would check afterwards?
  after(job, view) {
    const { news } = this;
    news.mess += job.mess ?? 0;
    news.tools += job.do === 'fit' || job.do === 'wire' ? 1 : 0;
    if (job.do === 'fit') {
      const item = view.items.get(job.item);
      if (item?.wheel && item.kind === 'wheel') news.spins.push(item.linkId);
      const bolts = job.acts.filter((a) => a.act === 'bolt').flatMap((a) => a.points);
      news.bolts.push(...bolts.slice(0, 1));
    }
    if (job.do === 'wire') news.wires.push(...job.acts.filter((a) => a.act === 'solder' || a.act === 'plug').map((a) => ({ at: a.at, port: a.port })));
    if (job.do === 'flurry') news.mess += 2;
  }

  // first(): something whoever plays it wants done before anything else (an empty tray is in the way), or null
  // urgent(): is there something of that kind now, so that nobody finishes a pastime first?
  // can(way, { view, ids, call }): whoever plays it looks whether there is something to do that with → what the hands need for it, or null
  // agent: what the server says about it (page, note, thinking, station, status, call). → a job
  // live: the battery is connected, so nobody turns a wheel or a weapon by hand
  job({ view, agent = {}, test = null, quiet = 0, live = false, now = this.now }) {
    Object.assign(this, { live, now });
    const here = Boolean(this.can);                                        // the owner stays at the bench (house/bench.js)
    const found = this.first?.() ?? (here ? this.called(view, agent) : this.browse(agent) ?? this.noted(view, agent)) ?? this.worry(view, test) ?? this.check(view) ?? this.ready(view) ?? this.calm(view, agent, quiet);
    if (found.kind) this.done.set(found.kind, now);
    return this.as(found);
  }
  as(found) { return { id: `idle:${found.reason}`, do: 'idle', loose: true, needs: [], keys: [], where: 'bench', ends: 'bench', ...found }; }

  // ---- what the agent does

  // call: { n: a number of its own, tool, … }, see house/bench.js. → is it a new one?
  hear(call, now) {
    if (!call || call.n === this.heard) return false;
    this.heard = call.n;
    this.calls = [...this.calls, { ...call, at: now }].slice(-4);
    return true;
  }

  // Is there something to show for it that has not been shown in the last two minutes?
  wants(call) { return (CALLS[call.tool] ?? []).some((kind) => this.fresh(kind)); }

  // Has it called up something that hands could show now?
  pending(now) { this.now = now; return Boolean(this.urgent?.()) || this.calls.some((call) => now - call.at < STALE && this.wants(call)); }

  // The latest first: that is what it is busy with
  called(view) {
    this.calls = this.calls.filter((c) => this.now - c.at < STALE);
    while (this.calls.length) {
      const call = this.calls.pop();
      for (const kind of CALLS[call.tool] ?? []) {
        const found = this.fresh(kind) && this.way(kind, view, { call, ids: call.ids ?? [], reason: `the agent has called up: ${call.tool}` });
        if (found) return { ...found, say: SAYS[kind]?.(call) ?? found.say };
      }
    }
    return null;
  }

  // ---- ways to pass the time

  fresh(kind) { return this.now - (this.done.get(kind) ?? -1e9) >= AGAIN; }

  // One of them, or null when there is nothing to do that with
  way(kind, view, more = {}) {
    const on = this.can ? this.can(kind, { view, live: this.live, ...more }) : {};
    if (!on) return null;
    const { say = SAYS[kind]?.({}) } = WAYS[kind] ?? {};
    return { kind, reason: more.reason ?? 'the agent is thinking', acts: [act('near', on.seconds ?? 7, { way: kind, on, ids: more.ids ?? [], call: more.call ?? null })], say: on.say ?? say };
  }

  // The agent has opened another page, or the same one again
  turned() { for (const reason of this.had) if (reason.startsWith('page:')) this.had.delete(reason); }

  once(reason) {
    if (this.had.has(reason)) return false;
    if (this.had.size > 400) this.had.clear();
    this.had.add(reason);
    return true;
  }

  // The agent has a page of the catalogue open: they stand at that shelf and have the thing in their hands
  browse({ page, station }) {
    if (!page || station !== 'catalogue') return null;
    const ids = page.id ? [].concat(page.id) : (page.ids ?? []).slice(0, 6), first = ids[0] ?? null;
    const shelf = page.section ? `shelf:${page.section}` : first ? this.places.shelfOf(first) : 'shelf:motors', what = page.section ?? page.search ?? first ?? '';
    const walk = goTo(shelf, 0);                                            // the clock knows how far it is
    const key = `page:${page.section}|${page.search}|${ids.join()}`;
    if (!this.once(key)) {
      // still the same page: the next thing on it, then a look at the labels, and so on
      const others = (page.ids ?? []).filter((id) => id !== page.id), n = this.turn++, id = n % 2 ? null : others[(n / 2) % Math.max(1, others.length)];
      if (!id) return { reason: 'the agent has that page open for some time now', ends: shelf, where: shelf, acts: [walk, act('read', 5, { at: shelf, ids })], say: 'reads the labels on the shelf', calm: true };
      return { reason: `${id} is on the page the agent reads`, ends: shelf, where: shelf, acts: [walk, act('examine', 2.4, { at: shelf, id, weigh: true }), act('putBack', 0.7, { at: shelf, what: [id], sample: true })], say: `compares it with ${the(this.places.nameOf(id))}`, calm: true };
    }
    const acts = [walk, act('look', 1.6, { at: shelf, ids })];
    if (page.id && first) acts.push(act('examine', 2.2, { at: shelf, id: first, weigh: true }), act('putBack', 0.7, { at: shelf, what: [first], sample: true }));
    else acts.push(act('point', 1.2, { at: shelf, ids: ids.slice(0, 3) }));
    return { reason: `the agent has ${what} open in the catalogue`, where: shelf, ends: shelf, acts, say: page.id ? `takes ${the(this.places.nameOf(first))} off the shelf, weighs it in the hand and puts it back` : `looks along the shelf${page.section ? ` with the ${page.section}` : ''}${page.search ? ` for "${page.search}"` : ''}` };
  }

  // Something doesn't add up, says the inspector or the last test
  worry(view, test) {
    if (test && test.mood === 'bad' && this.once(`test:${test.n}`)) {
      const spot = middle([...view.items.values()].slice(0, 6).map((i) => i.mid));
      return { reason: 'the last test went wrong', acts: [act('look', 1.5, { at: spot }), act('scratch', 1.4), act('look', 1.6, { at: spot, close: true })], focus: { at: spot, r: 160 }, say: 'looks for what went wrong in the test' };
    }
    // not one after the other for ever: after each of them they do two other things first, and three of the same sort are enough
    if (this.worries > 0) { this.worries--; return null; }
    const sort = (r) => `remark:${r.say.replace(/\{.*?\}/g, '').replace(/[\w-]*[\d_][\w.-]*/g, '').slice(0, 70)}`, name1 = (r) => `${sort(r)}:${r.where}`;
    const about = view.remarks.find((r) => r.ids.length && !this.had.has(name1(r)) && !this.had.has(`worry:${r.ids[0]}`) && (this.sorts.get(sort(r)) ?? 0) < 3);
    if (!about) { this.worries = 0; return null; }
    this.worries = 2;
    this.once(name1(about));
    this.once(`worry:${about.ids[0]}`);                                     // the same part is not looked at twice for two remarks
    this.sorts.set(sort(about), (this.sorts.get(sort(about)) ?? 0) + 1);
    const items = about.ids.map((id) => view.items.get(id) ?? null).filter(Boolean).slice(0, 2), wires = about.ids.map((id) => view.wires.get(id)).filter(Boolean);
    const spots = [...items.map((i) => i.mid), ...wires.map((w) => middle(w.of.path))];
    if (!spots.length) return null;
    const name = items[0]?.label ?? wires[0].label;
    if (this.can) {
      const way = /lead|power|signal|current|wire|volt|battery|\bV\b/i.test(about.say) ? 'meter' : 'gauge';
      return this.fresh(way) ? this.way(way, view, { ids: about.ids, reason: `the inspector says: ${about.say}` }) : null;
    }
    if (/lead|power|signal|current|wire|volt|battery|\bV\b/i.test(about.say)) {
      return {
        reason: `the inspector says: ${about.say}`, focus: { at: spots[0], r: 90 }, remark: about,
        acts: [act('probe', 3.6, { points: spots.map((at) => ({ at })) }), act('look', 0.8, { at: spots[0], close: true }), act('read', 3, { on: 'drawing' })], say: `puts the meter on ${the(name)} and looks into the wiring plan`,
      };
    }
    return {
      reason: `the inspector says: ${about.say}`, focus: { at: spots[0], r: 90 }, remark: about,
      acts: [act('look', 1, { at: spots[0], close: true }), act('measure', 2, { points: spots.map((at) => ({ at })), size: items[0]?.size ?? null }), act('read', 3, { on: 'drawing' })], say: `measures ${the(name)} and compares it with the drawing`,
    };
  }

  // What the last piece of work left to be seen to
  check(view) {
    const { news } = this;
    if (this.can) return this.checked(view);
    if (news.spins.length && !this.live) {
      const links = [...new Set(news.spins.splice(0))].filter((id) => view.links.some((l) => l.id === id)).slice(0, 2);
      if (links.length) return { reason: 'the wheels are new', acts: links.map((link) => act('spin', 1.3, { link })), say: 'turns the wheels by hand: do they run freely?' };
    }
    if (news.wires.length > 1) {
      const points = news.wires.splice(0).slice(0, 3);
      return { reason: 'the wiring is new', acts: [act('probe', 2 + points.length * 0.8, { points })], focus: { at: points[0].at, r: 80 }, say: 'goes over the new joints with the meter' };
    }
    if (news.bolts.length > 3) {
      const points = news.bolts.splice(0).slice(-3);
      return { reason: 'a lot of new bolts', acts: [act('tug', 0.5 + points.length * 0.7, { points })], focus: { at: points[0].at, r: 80 }, say: 'puts the wrench on a few bolts again: all tight' };
    }
    if (news.mess > 0) {
      news.mess = 0;
      return { reason: 'there are chips on the bench', acts: [act('wipe', 2.6, { with: 'brush' })], say: 'sweeps the chips off the bench' };
    }
    return null;
  }

  // The same at the bench, where whoever plays it knows what can be reached
  checked(view) {
    const { news } = this, links = news.spins.splice(0), wires = news.wires.splice(0), bolts = news.bolts.splice(0);
    const say = (found, reason) => found && { ...found, reason };
    if (links.length && this.fresh('joint')) { const found = this.way('joint', view, { ids: links }); if (found) return { ...found, reason: 'the wheels are new', say: 'turns the wheels by hand: do they run freely?' }; }
    if (wires.length > 1 && this.fresh('meter')) { const found = this.way('meter', view, { points: wires }); if (found) return say(found, 'the wiring is new'); }
    if (bolts.length > 3 && this.fresh('tight')) { const found = this.way('tight', view, { points: bolts.slice(-3) }); if (found) return say(found, 'a lot of new bolts'); }
    if (news.mess > 0) { news.mess = 0; if (this.fresh('sweep')) return say(this.way('sweep', view), 'there are chips on the bench'); }
    return null;
  }

  // within(key), from whoever plays it: can that part be reached, or does something lie on it?
  // Parts that are made and wait for their place, and tools that lie about
  ready(view) {
    const { news } = this, part = [...view.loose.values()].find((l) => (this.within?.(`loose:${l.id}`) ?? true) && !this.had.has(`part:${l.id}:${l.of.mass}`));
    if (part && this.can) {
      this.once(`part:${part.id}:${part.of.mass}`);
      const kind = ['edges', 'weigh', 'gauge'].find((k) => this.fresh(k)), found = kind && this.way(kind, view, { ids: [part.id], reason: `${part.id} has just been made` });
      return found || null;
    }
    if (part) {
      this.once(`part:${part.id}:${part.of.mass}`);
      const name = the(part.id.replaceAll('_', ' ')), how = this.turn++ % 2;
      const acts = how ? [act('examine', 2, { key: `loose:${part.id}` }), act('measure', 1.8, { key: `loose:${part.id}`, size: part.size })] : [act('grind', 2.6, { keys: [`loose:${part.id}`], what: 'edges', with: 'file' })];
      return { reason: `${part.id} has just been made`, acts, say: how ? `turns ${name} over and measures it` : `takes the sharp edges off ${name} with a file` };
    }
    if (news.tools < 7 || this.can) return null;
    news.tools = 0;
    return { reason: 'tools lie all over the bench', acts: [act('tidy', 4, { what: 'tools' })], say: 'hangs the tools back on the board' };
  }

  // The agent has said what it is about: they look at the piece that is in it
  noted(view, { note }) {
    if (!note || !this.once(`note:${note}`)) return null;
    const words = note.toLowerCase(), about = [...view.items.values()].find((i) => i.label.length > 3 && words.includes(i.label.toLowerCase())) ?? [...view.items.values()].find((i) => i.id.length > 3 && new RegExp(`\\b${i.id}\\b`, 'i').test(note));
    if (!about) return { reason: 'the agent has written a note', acts: [act('talk', Math.min(5, 1.5 + note.length / 30), { text: note }), act('look', 1.2, { ids: [] })], say: `says what comes next: "${note.slice(0, 90)}"` };
    return { reason: `the note is about ${about.label}`, focus: { at: about.mid, r: Math.max(80, about.long) }, acts: [act('talk', Math.min(5, 1.5 + note.length / 30), { text: note, at: about.mid }), act('look', 2, { at: about.mid, ids: [about.id], close: true })], say: `bends over ${the(about.label)}: "${note.slice(0, 90)}"` };
  }

  // Nothing else is left: slowly, with the hands on the robot as often as not, and nothing that they have done in the last two minutes
  calm(view, agent, quiet) {
    const all = Object.keys(WAYS), rested = (kind) => this.now - (this.done.get(kind) ?? -1e9);
    // after a page a hand on the robot, and two of those before the next page. Some things one only comes to after a while
    const lay = Math.min(...STILL.map(rested)) < TIRED;
    const worth = new Map(all.map((kind) => [kind, 30 * this.random() - (lay && STILL.includes(kind) ? 90 : 0) + (Boolean(WAYS[kind].on) === (this.held < 3) ? 60 : 0) + (quiet >= (WAYS[kind].from ?? 0) ? 100 : 0)]));
    const fresh = all.filter((kind) => this.fresh(kind)).sort((a, b) => worth.get(b) - worth.get(a));
    // when hardly anything is left, what can go on for longer comes last
    const left = fresh.filter((kind) => this.none.get(kind) !== view.model);
    if (left.length < 5) fresh.sort((a, b) => Number(Boolean(WAYS[a].long)) - Number(Boolean(WAYS[b].long)));
    for (const kind of [...fresh, ...all.filter((k) => !this.fresh(k)).sort((a, b) => rested(b) - rested(a))]) {
      const found = this.way(kind, view);
      if (!found) { this.none.set(kind, view.model); continue; }
      const { on, long } = WAYS[kind], next = all.filter((k) => !this.fresh(k)).map((k) => AGAIN - rested(k));
      this.held = on ? this.held + 1 : 0;
      // what is left has to last until the first of the others is good again
      if (long && next.length) lengthen(found.acts[0], Math.max(0, Math.min(LONGER, Math.min(...next) / Math.max(1, left.length) - found.acts[0].seconds)));
      return { ...found, calm: true };
    }
    return { reason: agent.thinking ? 'the agent is thinking' : 'nothing to do', acts: [act('think', 5)], say: 'thinks', calm: true };
  }
}
