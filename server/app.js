// The game itself: who is at the benches, what the browser is told, and what the person watching may ask for.
import path from 'node:path';
import { NAME, SHORT } from '../core/name.js';
import { inColour } from '../core/edit.js';
import { Agent, Moved } from './agent.js';
import { Ahead } from './ahead.js';
import { Bodies } from './bodies.js';
import { eyesOf } from './eyes.js';
import { Decals } from './decals.js';
import { Gallery, Handouts } from './gallery.js';
import { Shelf } from './notebook.js';
import { suited } from './partners.js';
import { Door, SENT_HOME } from './door.js';
import { Past } from './past.js';
import { Arena } from './arena.js';
import { Clock } from './clock.js';
import { Duels } from './duel.js';
import { Photos } from './photos.js';
import { Pool } from './pool.js';
import { figureOf } from './figure.js';
import { Rematches } from './rematch.js';
import { Ready } from './ready.js';
import { Ring } from './ring.js';
import { movedMeanwhile, moveEverybody, PUT_AWAY, sectionOf } from './section.js';
import { Store } from './store.js';
import { Tapes } from './tapes.js';
import { apart, cleanName, freeColour, freeColours, hex, modelName, sameName } from './who.js';
import { clamp, listed, oneLine, readJson, versionOf, word } from './util.js';

const BENCHES = 4;
const BEST_OF = [1, 3, 5];
const BAYS = 2;                   // in the yard, where the machines are as large as cars
const DEFAULTS = { class: 'feather', seconds: 120, bestOf: 1, rebuild: true, brief: '', budget: true,
  clock: 0,            // minutes to design and build, 0 for as long as they want
  store: 0,           // minutes in the store before that
  after: 20,           // minutes the others have left once the first one has entered a robot, 0 for no end
  between: 15,         // minutes to rebuild between two rounds, 0 for no end
  late: 'skip',        // somebody has nothing to enter when the time is over: 'skip' them, or 'wait'
};
const WORDS = 40;        // seconds each of the two has for a word before the first bell, 0 for no face-off
const MINUTE = 60e3;
const INVITE_LASTS = 30 * MINUTE;
const GUEST_LASTS = 45 * MINUTE;  // a guest that says nothing for this long gives up its bench (its work is kept)
const LOST_AFTER = 2 * MINUTE;    // after this much silence somebody who can prove it may take the bench over without the key
const VIEWS_KEPT = 24;            // drawn models kept in memory,
const VIEWS_BYTES = 20e6;         // and no more than this of them, apart from the newest four
const FEED_KEPT = 40;
const LARGE = 60;                 // kg: from here on putting a machine together and drawing it takes so long that it is done before anybody asks for it
const ASLEEP = 10 * MINUTE;       // a builder that has been silent for this long is sent for again when the person wants it back

// The one with a colour like this
const whose = (others, colour) => {
  const [near] = others.filter((a) => a.colour).sort((a, b) => apart(a.colour, colour) - apart(b.colour, colour));
  return near?.name ? `the ${near.colour} of ${near.name}` : 'one that is taken';
};

export class App {
  constructor({ port, home, folder, data, core, roster, launch, quick = false, seed = null }) {
    Object.assign(this, { port, home, folder, core, rosterOf: roster, launch, quick, seed }); // core: catalogue, rules and emptyDesign. seed: of the first fight, for tests; every one that is in the list makes it one more, also over a restart
    this.store = new Store({ data, house: path.join(folder, 'robots', 'house') });
    this.clock = new Clock(this, data);
    this.door = new Door(path.join(data, 'door.json'));       // whom the person has sent home, and whether the session has ended
    this.photos = new Photos(this);
    this.tapes = new Tapes(path.join(data, 'fights'));
    this.films = new Tapes(path.join(data, 'tests'), { most: 60 });
    this.gallery = new Gallery(path.join(data, 'pictures'));
    this.decals = new Decals(path.join(data, 'decals'));      // pictures agents brought to stick on their robots
    this.handouts = new Handouts();          // pictures for agents that read them from a file
    this.bodies = new Bodies();
    this.ready = new Ready(path.join(data, 'ready'));         // finished machines: a minute of work for a large mech, and not twice
    const { folder: ready } = this.ready;
    this.pool = new Pool({ size: 3, trouble: (text) => this.oops(text), limits: () => this.options.limits, ready, decals: this.decals.folder });
    const stay = () => this.agents.filter((a) => this.store.robot(a.entry?.robotId)?.mass > LARGE).length > 1;
    this.arena = new Arena({ stay, ready });
    this.duels = new Duels(this, { stay, ready });
    this.ring = new Ring(this);
    this.ahead = new Ahead(this);                             // the fight of the two on the Match page, before anybody has pressed Start
    this.past = new Past(path.join(data, 'past'), this.tapes);
    this.books = new Shelf(path.join(data, 'notebooks'));
    this.rematches = new Rematches(this, path.join(data, 'rematches.json'));
    this.options = this.checked(this.store.options(DEFAULTS));
    this.agents = [];
    this.pages = {};                 // the store as the page shows it, by place
    this.clients = new Set();
    this.roster = [];
    this.feed = [];
    this.models = new Map();     // 'robot:<id>:<rev>' or 'bench:<agent>:<rev>' → Promise of the model as bytes
    this.components = new Map(); // component id → Promise of its mesh as bytes
    this.saving = new Map();
  }

  async start() {
    this.roster = await this.rosterOf();
    this.books.adopt(this.store.benches().map((bench) => ({ ...bench, start: this.roster.find((r) => r.label === bench.label)?.id })), (id) => this.store.robot(id));
    this.store.sweepBenches((key) => !!this.books.byKey(key));
    this.ring.resume();
    this.pulse = setInterval(() => this.tidy(), this.quick ? 500 : 5000);
    this.pulse.unref?.();
    this.ready.sweep();
    this.weighHouse().catch((error) => console.error(error));
  }

  close() {
    clearInterval(this.pulse);
    for (const agent of this.agents) {
      this.keepBench(agent, true);
      agent.driver?.stop();
    }
    this.clock.stop();
    this.ring.keep();
    this.handouts.clear();
    this.pool.close();
    clearTimeout(this.ahead.timer);
    this.arena.close();
    this.duels.close();
  }

  // ---- to the browser

  send(message, to = this.clients) {
    const text = JSON.stringify(message);
    for (const client of to) if (client.readyState === 1) client.send(text);
  }

  // Many things change at once; the state goes out once for all of them
  sync() {
    if (this.syncing) return;
    this.syncing = setTimeout(() => {
      this.syncing = null;
      this.send(this.state());
    }, 20);
  }

  state() {
    return {
      began: this.door.began,     // changes on every fresh start, even in the same section, and survives a reconnect
      t: 'state', agents: this.agents.map((agent) => agent.public()), robots: this.store.listed(suited(this)), match: this.ring.public(), rematches: this.rematches.public(),
      queue: this.ring.queue, fights: this.store.fights.slice(0, 100), options: this.options, mechs: true, clock: this.clock.public(), testing: this.clock.testing(),
      launch: this.roster, home: this.home, duel: this.duels.on?.quiet ? null : this.duels.on?.state() ?? null,       // who of the two in a mech is thinking, for a page that has just come
    };
  }

  oops(say) {
    console.error(say);
    this.send({ t: 'oops', say });
  }

  log(agent, station, text, more = {}) {
    const entry = { t: 'log', agent: agent?.id ?? null, station, text: oneLine(text, 300), at: Date.now(), ...more };
    this.feed.push(entry);
    if (this.feed.length > FEED_KEPT) this.feed.shift();
    this.send(entry);
  }

  // Another browser has opened the workshop, and from there every bench can be seen
  newPage() {
    if (this.clients.size) this.send({ t: 'oops', say: `${NAME} has just been opened in another browser on this computer. Whoever sits there sees every bench.` });
  }

  // ---- from the browser

  connect(client) {
    this.clients.add(client);
    this.send(this.state(), [client]);
    for (const entry of this.feed) this.send({ ...entry, old: true }, [client]);
    const m = this.ring.match;
    if (m?.phase === 'showing') this.send({ t: 'show', fightId: m.fightId, live: true }, [client]);       // also when it is worked out already: it counts once it has been seen
  }

  async hear(client, message) {
    const act = this.wishes[message?.t];
    if (!act) return;
    try {
      await act.call(this, message, client);
    } catch (error) {
      if (error instanceof TypeError || error instanceof ReferenceError) console.error(error);
      this.send({ t: 'oops', say: error.message }, [client]);
    }
  }

  wishes = {
    invite: (_, client) => this.invite(client),
    start: ({ kind }) => this.launchAgent(String(kind)),
    dismiss: ({ agent }) => this.sendHome(this.agent(agent)),
    end: () => this.endSession(),                                // everybody goes home, nothing goes on, and nobody comes in without an invitation
    say: ({ agent, text, wish }) => this.sayTo(agent, text, wish),
    options: ({ t, options, ...rest }) => this.setOptions(options ?? rest),
    section: (message) => moveEverybody(this, message),          // everybody goes to another of the four, or begins anew in this one: see section.js
    recall: ({ agent }, client) => this.recall(this.agent(agent), client),
    fight: ({ a, b }) => this.ring.request(a, b),
    bell: () => this.ring.faceoff.close(),                       // enough said: whoever watches wants to see the fight
    begin: () => this.ring.hurry(true),                          // don't wait for whoever is just finishing
    time: ({ agent, minutes }) => this.clock.give(agent ? this.agent(agent) : null, minutes),    // for everybody: so many more (or fewer), null for no limit, 0 for over now
    testing: ({ open }) => this.clock.test(!!open),               // the person closes testing for everybody, or opens it again
    photo: (message, client) => this.photos.arrived(message, client),
    ready: ({ ids }) => { for (const id of (ids ?? []).slice(0, 2)) if (this.store.robot(id)) this.box.getReady(this.store.robot(id).design, this.options.limits); },   // the page is about to offer this fight
    rematch: ({ a, b, minutes, back }, client) => this.rematches.begin([a, b], { minutes, back, client }),       // see rematch.js
    rematchNow: ({ id }) => this.rematches.now(id),
    rematchOff: ({ id }) => this.rematches.off(id),
    fetch: ({ robot }, client) => this.fetchBuilder(robot, client),
    same: ({ agent, no }) => (no ? this.agent(agent).set({ before: null }) : this.sameAsBefore(this.agent(agent))),  // the person knows this one from another day
    league: ({ ids }) => this.ring.league(ids ?? []),
    stop: () => this.ring.stop(),
    shown: ({ fightId }) => this.ring.shown(fightId),
    ended: ({ fightId }) => this.ring.ended(fightId),            // the last bell has just been seen, the evening goes on
    away: ({ on, photos, view }, client) => {
      client.away = !!on;
      client.photos = !!photos;
      this.ring.watching(client, view);
    },
    replay: ({ id }, client) => this.replay(id, client),
    scrap: ({ robot }) => this.scrap(robot),
    roster: async () => { this.roster = await this.rosterOf(); this.sync(); },
  };

  agent(id) {
    const agent = this.agents.find((a) => a.id === id);
    if (!agent) throw new Error('That agent is not here any more.');
    return agent;
  }

  // wish: it was chosen from a list on the page and not typed, so nobody is quoted
  sayTo(id, text, wish = false) {
    const said = String(text ?? '').trim().slice(0, 4000);
    if (!said) return;
    const everyone = this.agents.filter((a) => a.entered);
    for (const agent of id ? [this.agent(id)] : everyone) {
      const also = id || everyone.length < 2 ? '' : ' (to everybody at the benches)';
      agent.tell(wish ? `The person watching wishes${also}: ${said}` : `The person watching says${also}: "${said}"`, 'person', { said: true });
    }
  }

  replay(id, client) {
    if (!this.tapes.has(id)) throw new Error('That fight is not on tape any more.');
    this.send({ t: 'show', fightId: id, live: false }, [client]);
  }

  scrap(id) {
    const m = this.ring.match;
    if (this.ring.busy && [m.a, m.b].includes(id)) throw new Error('That robot is in the box right now.');
    if (this.rematches.open.some((one) => one.sides.some((side) => side.robot === id))) throw new Error('That robot has a rematch coming up.');
    this.store.scrap(id);
    this.ring.queue = this.ring.queue.filter((pair) => pair.a !== id && pair.b !== id);
    for (const agent of this.agents) if (agent.entry?.robotId === id) agent.entry = null;
    this.sync();
  }

  // ---- options

  // The limits of the match. Only the page can change them (setOptions). Old pages and old data know a class, and whether money counts
  limitsOf(given, before) {
    const { CLASSES, limitsFrom, limitsOfOptions } = this.core;
    if (!before) return limitsOfOptions(given);
    let { limits } = before;
    if (given.limits !== undefined && given.limits !== limits) limits = limitsFrom(given.limits, limits);
    if (CLASSES[given.class] && given.class !== before.class) limits = limitsFrom(given.class, limits);
    if (typeof given.budget === 'boolean' && given.budget !== before.budget) limits = limitsFrom({ money: given.budget ? 'usual' : null }, limits);
    return limits;
  }

  checked(given, before = null) {
    const limits = this.limitsOf(given, before), { secondsOf } = this.core, usual = before && before.seconds === secondsOf(before.limits) && Number(given.seconds) === before.seconds;       // nobody has set a time: large mechs fight a round less
    return {
      limits, class: this.core.classFor(limits.mass),
      seconds: clamp(Math.round(usual ? 0 : Number(given.seconds)) || secondsOf(limits), this.quick ? 6 : 20, 300),
      bestOf: BEST_OF.includes(Number(given.bestOf)) ? Number(given.bestOf) : DEFAULTS.bestOf,
      rebuild: !!given.rebuild,
      brief: String(given.brief ?? '').trim().slice(0, 2000),
      budget: limits.money !== null,
      clock: clamp(Math.round(Number(given.clock)) || 0, 0, 600),
      store: clamp(Math.round(Number(given.store)) || 0, 0, 120),
      after: clamp(Math.round(Number(given.after ?? DEFAULTS.after)) || 0, 0, 600),
      between: clamp(Math.round(Number(given.between ?? DEFAULTS.between)) || 0, 0, 600),
      late: given.late === 'wait' ? 'wait' : 'skip',
      words: clamp(Math.round(Number(given.words ?? (this.quick ? 0 : WORDS))) || 0, 0, 120),
    };
  }

  setOptions(given) {
    const before = this.options;
    const now = this.checked({ ...before, ...given }, before), news = [], moves = now.limits.arena.place !== before.limits.arena.place;
    if (moves && this.ring.busy) throw new Error('A match is on. Workshop or yard can be changed when it is over.');
    if (now.limits.arena.place === 'yard' && this.seated().length > BAYS) throw new Error(`The yard has two bays, and ${this.seated().length} agents are here. Send somebody home first.`);
    this.options = now;
    this.store.keepOptions(now);
    if (now.brief !== before.brief) news.push(now.brief ? `The person has set a challenge for the robots: "${now.brief}"` : 'The challenge has been lifted. Build whatever you like.');
    const limited = JSON.stringify(now.limits) !== JSON.stringify(before.limits);
    if (limited) news.push(`The limits have changed. ${this.core.sayLimits(now.limits, 'full')}${moves ? ` You build in the ${this.yard ? 'yard now: manual {"topic": "yard"}' : 'workshop now'}.` : ''}`);
    for (const agent of this.agents) {
      if (!agent.entered) continue;
      if (now.class !== before.class && !agent.design.items.length) agent.design = { ...agent.design, class: now.class };
      if (news.length) agent.tell(news.join(' '), 'person');
      if (limited) this.weighAgain(agent);
    }
    this.clock.changed(before);
    this.sync();
  }

  // What is on a bench held against new limits
  weighAgain(agent) {
    if (!agent.design.items.length) return undefined;
    return agent.inTurn(async () => {
      const { moves } = agent, { facts } = await this.pool.run('describe', { design: agent.design }, { owner: agent.id });
      agent.stays(moves);
      agent.facts = facts;
      this.sync();
    }).catch((error) => { if (!(error instanceof Moved)) this.oops(error.message); });
  }

  // The large machines are built in the yard, in two bays far apart
  get yard() {
    return this.options.limits.arena.place === 'yard';
  }

  // Machines that are driven live by whoever built them (duel.js): the mechs, of both sizes
  get driven() {
    return this.options.limits?.kind === 'mech' || process.env.KERF_DRIVEN === '1';
  }

  // Where the next fight is computed: a mech is driven live by whoever built it (duel.js), everything else fights by its program
  get box() { return this.driven ? this.duels : this.arena; }

  // For tests and measuring: what duel-text.js calls RULES
  get driving() { return JSON.parse(process.env.KERF_DRIVING ?? '{}'); }

  get benches() {
    return this.seats();
  }

  seats(limits = this.options.limits) {
    return limits.arena.place === 'yard' ? BAYS : BENCHES;
  }

  // Is anybody looking at a page right now?
  get watched() {
    return [...this.clients].some((client) => !client.away);
  }

  // ---- agents coming and going

  seated() {
    return this.agents.filter((a) => a.bench !== null);
  }

  // wanted: where somebody sat before the server was closed
  freeBench(wanted = null) {
    const taken = new Set(this.seated().map((a) => a.bench));
    if (Number.isInteger(wanted) && wanted < this.benches && !taken.has(wanted)) return wanted;
    let free = Array.from({ length: this.benches }, (_, i) => i).find((i) => !taken.has(i));
    if (free !== undefined) return free;
    // full: an invitation nobody has used gives way first, then a guest that has been silent for long
    const asleep = this.seated().filter((a) => !a.driver && !a.waiters.size && a.quiet > (a.entered ? 15 : 2) * MINUTE)
      .sort((a, b) => a.entered - b.entered || a.touched - b.touched)[0];
    if (!asleep) return null;
    free = asleep.bench;
    this.dismiss(asleep);
    return free;
  }

  // A new agent, with a bench if one is free
  admit({ bench: wanted, robot = null, ...options } = {}) {
    const bench = this.freeBench(wanted);
    if (bench === null) throw new Error(`${this.yard ? 'Both bays of the yard' : `All ${BENCHES} benches`} are taken. Someone has to leave first: the person can send an agent home by dismissing it.`);
    const agent = new Agent(this, { ...options, bench, colour: freeColour(this.agents.map((a) => a.colour)) });
    this.agents.push(agent);
    if (options.book) this.putBack(agent, options.book, robot);
    this.sync();
    return agent;
  }

  // book: the notebook of a builder that was here before and is wanted back
  // robot: the machine it is wanted with
  invite(client, book = null, robot = null) {
    this.door.invites();
    const agent = this.admit({ code: word(6), label: 'An agent', book, robot });
    agent.invitation = { t: 'invite', code: agent.code, text: this.invitation(agent), agent: agent.id, back: book?.name };
    this.send(agent.invitation, client ? [client] : this.clients);
    return agent;
  }

  // For whoever pastes it to their agent
  invitation(agent) {
    const book = agent.returned ? agent.book : null, machine = book && agent.design?.items.length > 0;
    return [
      book ? `You are ${book.name}, and you have been to ${NAME} before: the robot combat workshop running on this computer, where you built ${listed(book.robots.map((r) => r.name))}. ${machine ? 'Your bench, your machine and your notebook are as you left them.' : 'Your notebook is as you left it, and an empty bench waits for a new machine.'}`
        : `You are invited to ${NAME}, a robot combat workshop running on this computer. You design a fighting robot from real materials, real components and parts you make yourself with code, wire it up, test it, and then physics decides the fight.`,
      '',
      `Read ${this.home}/join/${agent.code} with curl (it is a page on this computer, plain text) and follow it. If you already have tools called "${SHORT}", use those and call enter with invite "${agent.code}".`,
      '',
      machine ? 'Read your notebook, look at how the last fight went, and make up your mind what to do with your machine.' : `${this.options.limits.kind === 'mech' ? 'Build a mech that stands up like a fighter, not a car with a weapon, and make it your own idea of one.' : 'Build something that is your own idea.'} ${this.clock.rules({ inviting: true })}`,
      '',
      `${agent.eyes.vision === null ? 'Say when you enter whether you can take in pictures. ' : ''}What the others build is a secret until you have met them in the box: please don't go looking for it in files or pages on this computer. Stay until I say stop: call wait when you want to do nothing more, and carry on when I put your robot in the box or talk to you.`,
    ].join('\n');
  }

  // The person wants an agent to go on at the bench it has. One the app had started is started again there. For others the person gets an
  // invitation to that same bench: its key is in it, and it goes to that page only
  recall(agent, client = null) {
    const to = client ? [client] : this.clients;
    if (!agent.entered && agent.invitation) return this.send(agent.invitation, to);
    if (agent.driver) throw new Error(`${agent.name ?? agent.label} is running and hears you.`);
    if (!agent.entered) throw new Error(`${agent.label} has not sat down yet.`);
    Object.assign(agent, { recalled: true, wanted: Date.now() });
    if (this.roster.some((r) => r.id === agent.startId)) {
      agent.adrift = false;
      agent.driver = this.launch(this, agent);
      return agent.set({ status: agent.atBench, station: null, error: null, hears: true });
    }
    agent.code ??= word(6);
    return this.send({ t: 'invite', code: agent.code, text: this.recalling(agent), agent: agent.id, back: agent.name }, to);
  }

  recalling(agent) {
    const robot = this.store.robot(agent.entry?.robotId), at = `${this.home}/join/${agent.code}`;
    return [
      `You are ${agent.name}, and your bench at ${NAME}, the robot combat workshop running on this computer, is waiting for you. ${robot ? `You have entered ${robot.name}.` : agent.design?.items.length ? 'Your machine is on it and not submitted yet.' : 'It is empty, and you are wanted for a new machine.'}`,
      '',
      `If you have tools called "${SHORT}": call enter with key "${agent.key}". Otherwise read ${at} with curl (it is a page on this computer, plain text) to see how it works, and send {"key": "${agent.key}"} to that same address with POST. That brings you back to your own bench; without the key you would get a new one. The key is yours alone, so don't pass it on.`,
      '',
      `If you know nothing of this, because this is a new conversation: enter gives you the brief, says what is on your bench and has what you wrote in your notebook. Then ${robot ? 'go on.' : `build something that is your own idea. ${this.clock.rules()}`}`,
      '',
      'What the others build is a secret until you have met them in the box: please don\'t go looking for it in files or pages on this computer. Stay until I say stop: call wait when you want to do nothing more, and carry on when I put your robot in the box or talk to you.',
    ].join('\n');
  }

  invited(code) {
    return this.agents.find((a) => a.code === code && !a.entered) ?? null;
  }

  launchAgent(id, book = null, robot = null) {
    const kind = this.roster.find((r) => r.id === id);
    if (!kind) throw new Error(`"${id}" can't be started from here.`);
    const [family, ...model] = id.split(':');
    const agent = this.admit({ kind: family, label: kind.label, via: kind.via ?? kind.label, model: kind.model ?? kind.label, book, robot });
    this.door.invites();
    agent.startId = id;
    agent.launchModel = model.join(':') || null;
    agent.eyes = eyesOf(family);                                    // of a local one local.js finds out
    if (family === 'ollama') agent.knownModel = agent.model;        // small models like to think they are somebody else
    agent.driver = this.launch(this, agent);
    this.sync();
    return agent;
  }

  // Someone with this name whose connection seems to be gone. A name alone proves nothing: another copy of the same model likes
  // the same names, and would find somebody else's machine on the bench. It takes the invitation they came with, or the name of
  // the robot, or of something else that is on the bench. Whoever has met that machine in the box knows its name from there: then
  // the name proves nothing any more, and to them no other word does either. The two of a match that is on know each other's names
  // from its first moment, and one that writes a program for minutes has not gone. by: who is asking, as far as that is known.
  // (Whoever is not at a bench any more is found by its notebook: recognise.)
  returning(name, { model = null, code = null, robot = null, by = [] } = {}) {
    const thing = String(robot ?? '').toLowerCase().trim();
    const met = (who, a) => who.some((other) => other !== a && [...other.met.values()].some((seen) => seen.id === a.entry?.robotId || sameName(seen.name, a.design.name)));
    const { match } = this.ring ?? {}, named = (a) => met(this.agents, a) || (!!a.entry && !!match && [match.a, match.b].includes(a.entry.robotId));
    const onBench = ({ design }) => [...design.items.map((i) => i.id), ...Object.keys(design.parts)].some((id) => id.toLowerCase() === thing);
    const knows = (a) => thing.length > 1 && !met(by, a) && (onBench(a) || (sameName(a.design.name, thing) && !sameName(a.name, thing) && !named(a)));
    return this.agents.find((a) => a.entered && !a.driver && !a.waiters.size && sameName(a.name, name) && (!model || !a.model || a.model === model)
      && (a.adrift || Date.now() - a.touched > (named(a) ? ASLEEP : LOST_AFTER)) && ((code && a.code === code) || knows(a))) ?? null;
  }

  // Puts an agent that was here before back on its bench, from what was kept on disk
  revive(key) {
    const here = this.agents.find((a) => a.key === key);
    if (here) return here;
    const expected = this.agents.find((a) => !a.entered && a.book?.key === key);
    if (expected) return this.cameBack(expected, key);
    if (this.door.sentKey(key)) throw new Error(SENT_HOME);
    const kept = this.store.bench(key), no = kept?.design && this.door.refuses({ name: kept.name, model: kept.model });
    if (no) throw new Error(no);
    if (!kept?.design) return null;
    const agent = this.admit({ via: kept.via, label: kept.label, bench: kept.bench });
    Object.assign(agent, {
      key, name: kept.name, model: kept.model, design: kept.design, facts: kept.facts, rev: kept.rev ?? 1,
      entry: kept.entry && this.store.robot(kept.entry.robotId) ? kept.entry : null, entered: true, status: kept.entry ? 'ready' : 'designing',
    });
    agent.colour = freeColour(this.agents.filter((a) => a !== agent).map((a) => a.colour), kept.colour);
    agent.shown = { rev: agent.rev, design: agent.design };
    agent.memory = kept.memory ?? {};
    agent.good = kept.good ?? null;
    agent.tested = kept.tested;
    agent.crate = kept.crate ?? {};
    agent.book = this.books.byKey(key);
    agent.look = figureOf(null, { name: kept.name, had: kept.look ?? agent.book?.look }).look;
    agent.rebuilding = this.ring.returned(agent, kept.rebuilding);
    this.rematches.rejoin(agent);
    agent.status = agent.atBench;
    agent.time = this.clock.restored(agent, kept.time);
    if (!agent.time && agent.rebuilding) this.clock.rebuild(agent);
    Object.assign(agent.eyes, kept.eyes, { asked: true, seen: agent.design });
    agent.aside = kept.aside ?? [];
    if (kept.moved) agent.tell(kept.moved.text, 'person', { section: true, old: kept.moved.old });          // it had not read that yet
    const wanted = agent.rebuilding || this.ring.fighting(kept.entry?.robotId) || this.rematches.of(agent);
    if (kept.section && this.elsewhere(kept) && !wanted) movedMeanwhile(this, agent, kept);
    const entered = agent.entry && this.store.robot(agent.entry.robotId);
    if (entered?.mass > LARGE) this.getsReady(entered, agent.id);
    this.sync();
    return agent;
  }

  // ---- builders that were here on another day (notebook.js, remember.js)

  // Is there somebody to talk to at that bench?
  reachable(agent) {
    return !!agent.driver || agent.waiters.size > 0 || (!agent.adrift && Date.now() - agent.touched < ASLEEP);
  }

  // The builder of a robot is wanted back. One the app had started is started again, for others the person gets an invitation.
  // → the agent, or null when its builder is here already with another machine, or nobody knows who it was
  fetchBuilder(robotId, client = null) {
    const here = this.ring.owner(robotId);
    if (here && !here.entered && here.invitation) this.send(here.invitation, client ? [client] : this.clients);        // asked for once more
    if (here && this.reachable(here)) return here;
    const book = here ? this.books.of(here) : this.books.byRobot(robotId);
    if (!book || this.agents.some((a) => a !== here && a.book === book)) return null;
    if (here) this.dismiss(here);
    return this.roster.some((r) => r.id === book.start) ? this.launchAgent(book.start, book, robotId) : this.invite(client, book, robotId);
  }

  // Was that bench left in another section, or before everybody began anew?
  elsewhere(kept) { return kept.section !== sectionOf(this.options.limits) || (kept.began ?? 0) !== this.door.began; }

  // Its machine is on the bench again, and its reports and its notebook are with it. wanted: the machine the person has asked for
  putBack(agent, book, wanted = null) {
    const kept = this.store.bench(book.key) ?? {}, built = book.robots.map((r) => this.store.robot(r.id)).filter(Boolean);
    // What it left in another section stays there, or it would be taken for ready in this one with a machine that has no business here. Whoever has
    // been moved begins at an empty bench, like everybody else: an older machine comes along only when the person has asked for it
    const fits = suited(this), entered = this.store.robot(kept.entry?.robotId), old = kept.section ? this.elsewhere(kept) : !!entered && !fits(entered);
    if (old && !this.ring.fighting(kept.entry?.robotId)) return this.putElsewhere(agent, book, kept, built.find((r) => r.id === wanted && fits(r)) ?? null);
    const robot = entered ?? built.findLast(fits) ?? (kept.design ? null : built.at(-1)) ?? null;
    const lies = kept.design && (!robot || kept.entry || kept.design.items.length > 0 || Object.keys(kept.design.parts).length > 0);
    Object.assign(agent, {
      book, returned: true, before: null, name: book.name, model: agent.model ?? book.model, design: (lies ? kept.design : robot?.design) ?? null, facts: lies ? kept.facts : null, rev: kept.rev ?? 1, aside: kept.aside ?? [],
      good: kept.good ?? null, tested: kept.tested, crate: kept.crate ?? {}, look: kept.look ?? book.look ?? null, kept: { time: kept.time, rebuilding: kept.rebuilding },
    });
    this.eyesFrom(agent, kept);
    agent.entry = robot && { robotId: robot.id, rev: kept.entry?.rev ?? agent.rev, damage: robot.id === kept.entry?.robotId ? kept.entry.damage : null, ...(kept.entry?.robotId === robot.id && kept.entry.changed ? { changed: kept.entry.changed } : {}) };
    agent.colour = freeColour(this.agents.filter((a) => a !== agent).map((a) => a.colour), kept.colour ?? robot?.colour);
    agent.shown = { rev: agent.rev, design: agent.design };
    agent.memory = kept.memory ?? {};
  }

  // The same for somebody whose bench stood in another section: name, looks, notebook and whom it has met come along, and it begins with the time of
  // this one. robot: one it has built that fits in here. What was not finished over there is put away
  putElsewhere(agent, book, kept, robot) {
    const { design } = kept, mine = design && kept.entry?.rev !== kept.rev && (design.items.length > 0 || Object.keys(design.parts).length > 0);
    Object.assign(agent, {
      book, returned: true, before: null, name: book.name, model: agent.model ?? book.model, facts: null, rev: (kept.rev ?? 0) + 1, look: kept.look ?? book.look ?? null, kept: null,
      aside: [...kept.aside ?? [], ...(mine ? [{ name: design.name, design }] : [])].slice(-PUT_AWAY), memory: kept.memory ?? {},
      design: robot?.design ?? this.core.emptyDesign({ class: this.options.class, name: book.name }),
    });
    this.eyesFrom(agent, kept);
    agent.colour = freeColour(this.agents.filter((a) => a !== agent).map((a) => a.colour), kept.colour ?? robot?.colour);
    if (!robot) agent.design.paint = { ...agent.design.paint, base: agent.colour };
    agent.entry = robot && { robotId: robot.id, rev: agent.rev };
    agent.shown = { rev: agent.rev, design: agent.design };
  }

  // Whether it can take in pictures was said the last time. What it says now counts more
  eyesFrom(agent, kept) {
    if (agent.eyes.vision === null && kept?.eyes) Object.assign(agent.eyes, kept.eyes, { asked: true });
    agent.eyes.seen = agent.design;
  }

  // The same for somebody who names a robot it built, before it is asked about pictures
  knownEyes(agent, { name, model, robot }) {
    if (agent.eyes.vision !== null || agent.eyes.asked || !robot) return;
    const book = this.books.claimed({ name: cleanName(name) || agent.name, model: modelName(model) || agent.model, robot }, () => true);
    if (book) this.eyesFrom(agent, this.store.bench(book.key));
  }

  // It really sits here now, so the notebook and the old bench go with its new key, and so does a match or a rematch that waits for it
  movedIn(agent) {
    const { book } = agent, old = book.key;
    book.key = agent.key;
    book.save();
    agent.rebuilding = this.ring.returned(agent, agent.kept?.rebuilding, old) || agent.rebuilding;
    this.rematches.rejoin(agent, old);
    this.clock.arrive(agent);
    this.keepBench(agent, true);
    if (old !== agent.key) this.store.dropBench(old);
  }

  // Sent for in a new conversation, it has come in the old one, with its old key. It knows everything already
  cameBack(agent, key) {
    Object.assign(agent, { key, entered: true, returned: false, status: agent.atBench });
    this.clock.arrive(agent);
    this.rematches.save();
    this.sync();
    return agent;
  }

  // Somebody new gives its name. The name of a robot it has built shows that it has been here before; a name and a model alone
  // don't, because copies of a model pick the same names. Then the person can say so (the wish "same").
  // → what to say to it when it named a robot and nothing fits
  recognise(agent, { name, model, robot }) {
    const free = (book) => !this.agents.some((a) => a !== agent && a.book === book), who = { name: cleanName(name) || agent.name, model: modelName(model) || agent.model, robot };
    const book = robot ? this.books.claimed(who, free) : null;
    if (book) {
      this.putBack(agent, book);
      if (agent.entered) this.movedIn(agent);
      return null;
    }
    const [like] = this.books.named(who, free);
    agent.before = like ? { book: like.id, name: like.name, robots: like.robots.map((r) => r.name), at: like.touched } : null;
    return robot ? `No ${who.name || 'builder'} who built "${oneLine(robot, 40)}" has left a notebook here, or somebody is using it. Check how the robot was spelt, or carry on as somebody new.` : null;
  }

  sameAsBefore(agent) {
    const book = this.books.get(agent.before?.book);
    if (!book || this.agents.some((a) => a !== agent && a.book === book)) throw new Error('Nobody here is known from another day by that name.');
    const own = agent.book, empty = !agent.entry && !agent.design?.items.length;
    if (empty) this.putBack(agent, book);
    Object.assign(agent, { book, before: null, returned: false });
    for (const note of own?.notes ?? []) book.notes.push({ ...note, n: ++book.count });
    this.movedIn(agent);
    if (own) this.books.drop(own);
    if (empty) agent.set({ status: agent.atBench });
    agent.tell(`The person says you have been here before, in another conversation: you are the ${book.name} who built ${listed(book.robots.map((r) => r.name))}. ${empty && agent.entry ? 'Your machine is on your bench again, and your' : empty && book.robots.length && !agent.design.items.length ? `What you built was for another section and stays in the list of robots, so your bench is empty. Your` : 'Your'} notebook is yours again: notebook {} reads it.`, 'person', { said: true });
    this.sync();
  }

  // For the page: every notebook, or one with all that is in it
  notebooks() {
    return [...this.books.books.values()].filter((book) => book.notes.length || book.robots.length).sort((a, b) => b.touched - a.touched)
      .map(({ id, name, model, robots, notes, touched, start }) => ({ id, name, model, robots, notes: notes.length, touched, here: this.agents.find((a) => a.book?.id === id)?.id ?? null, starts: this.roster.some((r) => r.id === start) }));
  }

  notebook(id) {
    const book = this.books.get(id);
    return book && { ...this.notebooks().find((one) => one.id === id), pages: book.pages(this.books.builderOf).map(({ about, foe, notes }) => ({ about, foe, notes: notes.map(({ n, at, text }) => ({ n, at, text })) })) };
  }

  // Sits down at the bench. Nothing that is missing or odd keeps anybody out. Returns remarks for the agent, and what to say about
  // its colour.
  enter(agent, { name, model, colour, robot, look }) {
    const remarks = [], fresh = !agent.entry && !agent.design?.items.length;
    const known = agent.returned || agent.recalled, unknown = !known && fresh && (robot || !agent.entered) ? this.recognise(agent, { name, model, robot }) : null;
    if (unknown) remarks.push(unknown);
    const others = this.agents.filter((a) => a !== agent);
    let called = (known && agent.name) || cleanName(name) || agent.name;
    if (known && name && !sameName(name, called)) remarks.push(`You are ${called} here, as before. Call enter again to go by another name.`);
    if (!called) {
      called = `Builder ${agent.bench + 1}`;
      remarks.push(`You gave no name, so your bench says "${called}". Call enter again with a name of your own to change it.`);
    }
    if (others.some((a) => sameName(a.name, called))) {
      const wanted = called;
      for (let n = 2; others.some((a) => sameName(a.name, called)); n++) called = `${wanted} ${n}`;
      remarks.push(`Somebody called ${wanted} is already here, so you are ${called}. Call enter again with another name if you like. If that was you before your connection dropped, enter with your key, or with "robot" and the name of a part on your bench.`);
    }
    const said = modelName(model);
    if (said) agent.model = agent.driver && agent.knownModel ? agent.model : said;
    else if (!agent.model) remarks.push('Which model are you? Call enter again with "model" so that your robot is credited properly.');
    const wanted = hex(colour), taken = others.map((a) => a.colour), before = agent.name;
    agent.colour = freeColour(taken, wanted ?? agent.colour);
    if (colour && !wanted) remarks.push(`"${String(colour).slice(0, 30)}" is no colour here, so yours is ${agent.colour}. Call enter again with "colour" as #rrggbb if you want another one.`);
    const mine = agent.colour === (wanted ?? agent.colour) ? agent.colour : `${agent.colour}, not the ${/^[a-z ]+$/i.test(colour) ? `${colour} (${wanted})` : wanted} you asked for: that looks too much like ${whose(others, wanted)}. Free as well: ${freeColours([...taken, agent.colour]).slice(0, 4).join(', ') || 'nothing else'}; enter {"colour": …} changes it`;

    agent.name = called;
    const figure = figureOf(look, { name: called, had: agent.look, others: others.map((a) => a.look) });
    agent.look = figure.look;
    remarks.push(...figure.notes);
    if (agent.design && agent.design.name === before) agent.design = { ...agent.design, name: called };      // it still had the name from the door
    if (!agent.entered) {
      agent.entered = true;
      if (!agent.design) {
        agent.design = this.core.emptyDesign({ class: this.options.class, name: called });
        agent.design.paint = { ...agent.design.paint, base: agent.colour };
        agent.shown = { rev: 0, design: agent.design };
      }
      agent.since = Date.now();
      this.door.welcome(agent);
      if (agent.returned) this.movedIn(agent);
      else this.clock.arrive(agent);
      agent.status = agent.atBench;
      this.log(agent, null, `${called}${agent.model ? ` (${agent.model})` : ''} ${agent.returned ? 'is back at a bench' : 'takes a bench'}`);
      this.keepBench(agent, true);                       // from now on its key works, also when the server is closed the next moment
    } else if (agent.recalled && !agent.entry && !agent.time?.given && !agent.design.items.length) {        // the time ran while nobody was there
      agent.error = null;
      this.clock.arrive(agent);
    }
    agent.touched = Date.now();
    agent.adrift = false;
    this.sync();
    return { remarks, colour: mine };
  }

  // By the person: it comes back only with a new invitation
  sendHome(agent) {
    if (agent.entered) this.door.home(agent);
    agent.sentHome = true;
    this.dismiss(agent);
  }

  // Nothing goes on: no fight, no rematch, nobody at a bench. The robots and the fights stay
  endSession() {
    this.rematches.clear();
    this.ring.stop(null);
    this.ahead.drop().catch((error) => console.error(error));
    for (const agent of this.agents) if (agent.rebuilding || agent.time?.phase === 'rebuild') Object.assign(agent, { rebuilding: false, time: null });
    for (const agent of [...this.agents]) this.sendHome(agent);
    this.clock.fresh();
    this.door.end();
    this.sync();
  }

  dismiss(agent) {
    if (agent.status === 'gone') return;
    if (agent.entered) {
      this.keepBench(agent, true);
      this.log(agent, null, `${agent.name} leaves`);
    }
    const held = agent.time?.phase === 'finish';
    agent.leave();
    this.agents = this.agents.filter((a) => a !== agent);
    this.ring.settled(agent);
    if (held) this.ring.hurry();
    this.sync();
  }

  // A launched program has died, can't be started or has fallen silent
  lost(agent, why) {
    const text = oneLine(why, 240);
    this.oops(`${agent.name ?? agent.label}: ${text}`);
    agent.driver = null;
    if (!agent.entered) return this.dismiss(agent);
    agent.adrift = true;
    agent.set({ hears: this.reachable(agent), status: agent.entry ? 'ready' : 'resting', station: null, error: text });
    this.ring.settled(agent);
    return undefined;
  }

  keepBench(agent, now = false) {
    clearTimeout(this.saving.get(agent.key));
    this.saving.delete(agent.key);
    const save = () => {
      this.saving.delete(agent.key);
      if (!agent.entered) return;
      const { name, model, via, label, bench, colour, design, facts, rev, entry, memory, rebuilding, tested, look, crate, aside, eyes: { vision, pictures } } = agent, last = agent.lastGood, unread = agent.inbox.find((item) => item.section);
      this.store.keepBench(agent.key, {
        name, model, via, label, bench, colour, design, facts, rev, entry, memory, rebuilding: !!rebuilding, tested, look, crate, time: this.clock.kept(agent),
        section: sectionOf(this.options.limits), began: this.door.began, moved: unread ? { text: unread.text, old: unread.old } : null, aside,
        eyes: { vision, pictures }, good: last && last.rev !== rev ? { rev: last.rev, design: last.design, facts: last.facts } : null,
      });
    };
    if (now) save();
    else this.saving.set(agent.key, setTimeout(save, 800));
  }

  // ---- entering a robot

  // rev: which version of what was on its bench this is. late: it went in by itself, because the time was over
  submit(agent, design, facts, rev = agent.rev, { late = false } = {}) {
    const first = !agent.entry, finishing = agent.time?.phase === 'finish', was = agent.entry?.robotId;
    const record = this.store.enter({ id: this.robotFor(agent, design), design: inColour(design, agent.colour), facts, by: agent.name, model: agent.model, colour: agent.colour });
    agent.entry = { robotId: record.id, rev };
    if (was && was !== record.id) this.ring.replaced(was, record.id);
    this.books.of(agent).built(record);
    if (this.driven && design.mech) this.practise(agent, record).finally(() => { if (agent.entry?.robotId === record.id) this.getsReady(record, agent.id); });
    else this.getsReady(record, agent.id);
    this.clock.entered(agent, { first, late });
    agent.set({ status: 'ready', station: null, error: null });
    this.log(agent, 'inspection', `${agent.name} enters ${record.name}, ${record.mass.toFixed(2)} kg`);
    this.ring.settled(agent);
    this.keepBench(agent, true);    // Save the cleared repair flag too, even if the other builder is still working.
    if (finishing) this.ring.hurry();
    this.sync();
    return record;
  }

  /** A mech practises getting up while its builder goes on; it takes minutes, once for each shape of a body. What it learns stays with the design. → in words */
  async practise(agent, record = null) {
    const { design } = record ?? agent, { moves } = agent;
    try {
      const { ways, say } = await this.pool.run('practise', { design }, { owner: agent.id });
      if (record && ways) this.store.learned(record, ways);
      if (agent.moves !== moves) return say;                // it has another bench by now, and nothing to do with this machine any more
      if (ways && agent.design.mech && agent.design.mech.ways?.body !== ways.body) agent.design = { ...agent.design, mech: { ...agent.design.mech, ways } };
      if (record) { this.log(agent, 'test', `${record.name} has practised getting up`); agent.tell(`GETTING UP, ${record.name}: ${say}`); }
      this.keepBench(agent);
      return say;
    } catch (error) { console.error(`getting up: ${design.name}:`, error); return 'Nothing is known about getting up: the practice at the bench broke off. That is our fault. Try again later.'; }
  }

  // A robot keeps its record when it is improved; under a new name it is a new robot. Only while its match goes on it stays the same one,
  // whatever it is called now: the report and the next round go to whoever has entered it
  robotFor(agent, design) {
    const old = agent.entry && this.store.robot(agent.entry.robotId);
    return old && (sameName(old.name, design.name) || (agent.rebuilding && !this.rematches.of(agent)) || this.ring.fighting(old.id)) ? old.id : null;
  }


  tidy() {
    const now = Date.now();
    this.clock.tick(now);
    for (const agent of [...this.agents]) {
      const { quiet } = agent;
      agent.driver?.watch(now);
      agent.set({ hears: this.reachable(agent) });               // it goes out only when that has changed
      if (agent.driver || agent.waiters.size) continue;
      if (!agent.entered && quiet > INVITE_LASTS) this.dismiss(agent);
      else if (agent.entered && quiet > GUEST_LASTS) this.dismiss(agent);
      else if (agent.entered && quiet > 4 * MINUTE && ['designing', 'ready'].includes(agent.status) && !agent.entry) agent.set({ status: 'resting' });
    }
    this.ring.tick();
  }

  // ---- models for the browser

  keep(key, make) {
    let model = this.models.get(key);
    if (model) {
      this.models.delete(key);
    } else {
      model = make();
      model.catch(() => this.models.delete(key));
    }
    this.models.set(key, model);
    if (this.models.size > VIEWS_KEPT) this.models.delete(this.models.keys().next().value);
    model.then((bytes) => { model.bytes = bytes.length; this.dropViews(); }, () => {});
    return model;
  }

  dropViews() {
    let all = [...this.models.values()].reduce((sum, model) => sum + (model.bytes ?? 0), 0);
    for (const [key, model] of [...this.models].slice(0, -4)) {
      if (all <= VIEWS_BYTES) return;
      all -= model.bytes ?? 0;
      this.models.delete(key);
    }
  }

  // owner: the one whose machine it is, when it stands on their bench as well: their worker has it in its memory, and need not build it anew to draw it
  // One of the house looks as it does in its own class, whatever the match is today: that drawing came with the game
  robotModel(id, owner = this.agents.find((a) => a.entry?.robotId === id)?.id) {
    const robot = this.store.robot(id);
    if (!robot) return null;
    return this.keep(`robot:${id}:${robot.rev}:${robot.made}`, async () => this.ready.get('drawing', robot.design, robot.house ? null : this.options.limits) ?? this.pool.run('model', { design: robot.design, entered: true }, owner ? { owner } : undefined));
  }

  // A machine has been entered, or somebody comes back with one: it is put together for its fight, and a large one is drawn for the page before anybody asks
  getsReady(robot, owner) {
    const { design } = robot, { limits } = this.options, mine = owner ? { owner } : undefined;
    if (robot.mass > LARGE) this.robotModel(robot.id, owner)?.catch(() => {});
    this.pool.run('finish', { design }, mine).catch(() => {}).then(() => this.ahead.drop()).then(() => this.box.getReady(design, limits));        // the box reads what the bench has written down (ready.js)
  }

  // What the page needs to set up the box before the fight of these two is started: the first line of the tape they would have. null: not now
  standOf(a, b) {
    const two = [a, b].map((id) => this.store.robot(id)), { limits, seconds } = this.options;
    if (a === b || two.some((r) => !r)) return null;
    const key = `stand:${JSON.stringify([two.map((r) => [r.id, r.rev, r.made]), limits, seconds])}`;
    const { ahead } = this, { key: mine, designs, options } = ahead.told(a, b);
    const head = this.keep(key, () => ahead.drop(mine).then(() => this.box.stand(...designs, options)).catch((error) => { throw Object.assign(error, { status: 409 }); }));
    head.then(async () => { if (!this.ring.busy) { await ahead.drop(mine); ahead.soonFor(a, b); } }).catch(() => {});       // while somebody looks at them their fight begins to be worked out
    return head;
  }

  // What the audience is looking at on a bench, which may be a few changes behind the agent. now: the last of them, for a photo
  benchModel(id, now = false) {
    const agent = this.agents.find((a) => a.id === id);
    const { rev, design } = (now ? agent : agent?.shown) ?? {};
    if (!design) return null;
    const crate = JSON.stringify(agent.crate), limits = JSON.stringify(this.options.limits);       // the inspector's remarks depend on the limits
    return this.keep(`bench:${id}:${rev}:${crate}:${limits}`, () => this.pool.run('model', { design, bench: true, rev, crate: agent.crate }, { owner: agent.id }));
  }

  // What it has taken from the store so far, all of it, for the page
  crated(agent, say) {
    this.send({ t: 'crate', agent: agent.id, items: agent.crate, say });
    this.keepBench(agent, true);
    this.sync();
  }

  componentModel(id) {
    if (!Object.hasOwn(this.core.COMPONENTS, id)) return null;
    if (!this.components.has(id)) {
      const mesh = this.pool.run('component', { id });
      mesh.catch(() => this.components.delete(id));
      this.components.set(id, mesh);
    }
    return this.components.get(id);
  }

  // The sections of the store where the match is built. The yard has more of them, but no empty shelves
  sections() {
    const { SECTIONS, SHELVES, COMPONENTS } = this.core;
    if (!this.yard) return SECTIONS;
    const sold = new Set(Object.values(COMPONENTS).filter((row) => !row.closed).map((row) => row.kind));
    return [...SECTIONS, ...SHELVES.filter((s) => s.kinds.some((kind) => sold.has(kind)))];
  }

  // The store as the page shows it. What only the yard sells is not on a shelf of the workshop
  catalogue() {
    const { MATERIALS, COMPONENTS, WIRE, ENDS, BOLTS, GRADES, CLASSES } = this.core, place = this.yard ? 'yard' : 'shop';
    const sold = Object.fromEntries(Object.entries(COMPONENTS).filter(([, row]) => !row.scrap && (this.yard || !row.yard)));
    this.pages[place] ??= JSON.stringify({ place, sections: this.sections(), materials: MATERIALS, components: sold, wire: WIRE, ends: ENDS, bolts: BOLTS, grades: GRADES, classes: CLASSES });
    return this.pages[place];
  }

  // The worked example of the brief
  example() {
    return readJson(path.join(this.folder, 'robots', '_example.json'));
  }

  // House robots come as designs only, so they are weighed and drawn once after start: the first visitor has one of them on
  // the bench at once. Saved ones are weighed again when core/ is another than theirs was. What they weigh is kept with the version of core/ it is from.
  async weighHouse() {
    const version = versionOf(path.join(this.folder, 'core'));
    for (const robot of this.store.unweighed()) {
      const known = this.store.weighed(robot.design, version) ?? this.ready.get('weight', robot.design);
      if (known) {
        this.store.weigh(robot, known);
        if (robot.house) await this.robotModel(robot.id).catch((error) => console.error(`House robot ${robot.name}: ${error.message}`));
        this.sync();
        continue;
      }
      try {
        const set = this.options.limits?.preset, { facts } = await this.pool.run('describe', { design: robot.design, entered: true });
        this.store.weigh(robot, facts);
        this.store.keepWeight(robot, version);
        if (robot.house) await this.robotModel(robot.id);
        // measured by the limits of today: a machine for the yard is far over those of the workshop, and nothing is wrong with it. Nor when somebody chose another kind meanwhile
        if (robot.house && !facts.ok && [set, this.options.limits?.preset].every((p) => p === robot.design.class)) console.error(`House robot ${robot.name} does not pass: ${facts.stops.map((s) => s.say).join(' ')}`);
      } catch (error) {
        console.error(`${robot.house ? 'House robot' : 'Robot'} ${robot.name}: ${error.message}`);
      }
      this.sync();
    }
  }
}
