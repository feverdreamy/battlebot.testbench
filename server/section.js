// The four sections: small and large battle bots, small and large mechs. The person can move everybody who is here to another one in one
// go, or have them begin anew in the same (the wish "section"). What somebody has entered stays in the list of robots; what only lay on
// the bench is put away with it, and design {"set": "old"} brings it back. Everybody keeps name, colour, notebook, looks and whom they
// have met, and begins at an empty bench with the limits and the time of the new section.
import { challenge, today, titleOf, topicsFor } from './manual.js';
import { stance } from './manual-text.js';
import { listed } from './util.js';

const NAMES = { 'bot/shop': 'SMALL BOTS', 'bot/yard': 'LARGE BOTS', 'mech/shop': 'SMALL MECHS', 'mech/yard': 'LARGE MECHS' };
const OPTIONS = ['bestOf', 'seconds', 'clock', 'store', 'after', 'between', 'rebuild', 'late', 'words', 'brief'];
const FIRST = { 'bot/shop': ['physics', 'driver'], 'bot/yard': ['yard', 'physics', 'whole', 'driver'], 'mech/shop': ['mech', 'whole', 'physics'], 'mech/yard': ['yard', 'mech', 'whole', 'physics'] };
const OTHERWISE = ['physics', 'test', 'driver', 'mech', 'yard'];       // pages that say something else in another section, so having read them does not count
export const PUT_AWAY = 3;                                                   // machines that were on a bench, the last ones

export const sectionOf = ({ kind = 'bot', arena }) => `${kind}/${arena.place}`;

/** The wish of the page: { limits: name of a preset or the limits themselves, options, stay: ids of those who come along }. Refuses with a sentence, or does all of it at once. */
export function moveEverybody(app, { limits, options, stay } = {}) {
  const { ring, options: before } = app, now = wished(app, limits, options), { match: m } = ring;
  if (['computing', 'showing'].includes(m?.phase)) throw new Error(`A fight is on: ${m.sides.map((side) => side.robot).join(' against ')}. Everybody can move as soon as it has been watched to the end, or when you stop it.`);
  const coming = whoComes(app, now, stay), over = !!m || ring.queue.length > 0 || app.rematches.open.length > 0;

  // Whoever leaves a rematch or a match would set the next fight going, so these end first
  app.rematches.clear();
  ring.stop(null);
  app.ahead.drop().catch((error) => console.error(error));
  for (const agent of app.agents) if (agent.rebuilding || agent.time?.phase === 'rebuild') Object.assign(agent, { rebuilding: false, time: null });
  for (const agent of app.agents.filter((a) => !coming.includes(a))) app.sendHome(agent);

  app.options = now;
  app.store.keepOptions(now);
  for (const agent of coming) if (agent.bench >= app.benches) agent.bench = null;
  for (const agent of coming) agent.bench ??= app.freeBench();
  // All of them before the first gets its time: somebody who is ready with an old machine would shorten that of the others
  const old = new Map(coming.map((agent) => [agent, afresh(app, agent)])), same = sectionOf(now.limits) === sectionOf(before.limits);
  app.clock.fresh();
  app.door.fresh();
  for (const agent of coming.filter((a) => a.entered)) {
    begin(app, agent, news(app, agent, { from: before, over, old: old.get(agent), head: same ? `THE PERSON WANTS A NEW START, again in ${nameOf(app)}: everybody builds a new machine.` : `THE PERSON HAS MOVED EVERYBODY TO ${nameOf(app)}.` }));
    app.log(agent, null, same ? 'clears the bench for a new machine' : `moves to ${nameOf(app).toLowerCase()} and begins a new machine`);
  }
  for (const agent of coming) if (agent.invitation && !agent.entered) agent.invitation.text = app.invitation(agent);
  app.sync();
}

/** Somebody comes back to a bench as it was in another section: the others have moved meanwhile. kept: that bench, from the disk */
export function movedMeanwhile(app, agent, kept) {
  const [kind, place] = kept.section.split('/'), from = { limits: { ...app.options.limits, kind, arena: { place } } };
  begin(app, agent, news(app, agent, { from, old: afresh(app, agent), head: `WHILE YOU WERE AWAY THE PERSON HAS MOVED EVERYBODY TO ${nameOf(app)}.` }));
}

const nameOf = (app) => NAMES[sectionOf(app.options.limits)];

// ---- what was asked for

function wished(app, limits, options) {
  const { PRESETS } = app.core, before = app.options, named = typeof limits === 'string' ? limits : limits?.preset;
  if (!limits || !['string', 'object'].includes(typeof limits) || Array.isArray(limits)) throw new Error('Which section? Its limits are missing.');
  if (named && !Object.hasOwn(PRESETS, named)) throw new Error(`There is no class called "${String(named).slice(0, 40)}". There are: ${Object.keys(PRESETS).join(', ')}.`);
  const own = Object.fromEntries(OPTIONS.filter((key) => options?.[key] !== undefined).map((key) => [key, options[key]]));
  const now = app.checked({ ...before, ...own, limits }, before);
  // checked() takes a time that is the same as before for one that nobody has set. Here it was sent along
  return own.seconds === undefined ? now : app.checked({ ...now, seconds: own.seconds }, now);
}

function whoComes(app, { limits }, stay) {
  const here = app.seated(), seats = app.seats(limits), chosen = Array.isArray(stay) && stay.length ? here.filter((agent) => stay.includes(agent.id)) : here;
  if (here.length && !chosen.length) throw new Error('Nobody of those you have chosen is here any more. Choose again.');
  if (chosen.length <= seats) return chosen;
  const names = listed(chosen.map((agent) => agent.name ?? (agent.status === 'invited' ? 'an open invitation' : agent.label)));
  throw new Error(`${limits.arena.place === 'yard' ? `The yard has ${seats} bays` : `The workshop has ${seats} benches`}, and ${chosen.length} ${chosen === here ? 'are here' : 'are to come along'}: ${names}. Choose the ${seats} who come along. The others are sent home, and their machines stay.`);
}

// ---- an empty bench

// As somebody new has it. → what to say about the machine that was on it
function afresh(app, agent) {
  const { design: had, entry } = agent, robot = app.store.robot(entry?.robotId);
  const mine = !!had && (had.items.length > 0 || Object.keys(had.parts).length > 0) && !agent.borrowed && entry?.rev !== agent.rev;
  if (mine) agent.aside = [...agent.aside, { name: had.name, design: had }].slice(-PUT_AWAY);
  const design = had && app.core.emptyDesign({ class: app.options.class, name: agent.name ?? agent.label });
  if (design) design.paint = { ...design.paint, base: agent.colour };
  Object.assign(agent, {
    moves: agent.moves + 1, wanted: Date.now(), design, rev: agent.rev + 1, facts: null, past: [], gone: new Map(), example: null, entry: null, good: null, anew: 0,
    kept: null, rebuilding: false, time: null, tested: undefined, lastTest: null, crate: {}, outfits: undefined, sheet: undefined,
    toldSo: false, waitingSince: null, page: null, station: null, note: '', error: null, sectionAt: Date.now(), lowSaid: 0,
  });
  agent.eyes.seen = design;
  for (const page of OTHERWISE) agent.read.delete(page);
  if (design) agent.show({ kind: 'all', ids: [], say: 'clears the bench' }, design, agent.rev);
  if (robot) return `${robot.name} stays in the list of robots as you entered it.${mine ? ' What you had changed on it since then is put away: design {"set": "old"} brings that version back.' : ''}`;
  return mine ? 'What you had on your bench and had not submitted is put away, not lost: design {"set": "old"} brings it back.' : '';
}

// Its time runs from now, and it hears why. What it has not read yet of the time before is stale, except for reports and what the person said to it
function begin(app, agent, told) {
  Object.assign(agent, { status: 'designing', since: Date.now() });
  app.clock.arrive(agent);
  agent.driver?.section?.();
  agent.inbox = agent.inbox.filter((item) => item.report || item.said);
  agent.tell(told.text, 'person', { section: true, old: told.old });
  app.keepBench(agent, true);
}

// ---- in words

function news(app, agent, { from, over = false, old, head }) {
  const { limits } = app.options, was = { mech: from.limits.kind === 'mech', yard: from.limits.arena.place === 'yard' }, is = { mech: limits.kind === 'mech', yard: app.yard, walkers: !!limits.walkers };
  // Moved twice before it has read the first news: that one told it where its machine went
  const about = old || agent.inbox.find((item) => item.section)?.old || '', pages = FIRST[sectionOf(limits)].filter((name) => topicsFor(app)[name]);
  const text = [
    [head, over ? 'What was on before is over: no match, rematch or next round waits for you.' : ''].filter(Boolean).join(' '),
    [about, `Your bench is empty: you have ${app.yard ? 'bay' : 'bench'} ${agent.bench + 1} now. Your name, your colour and your notebook are as they were.`].filter(Boolean).join(' '),
    '', today(app), challenge(app) ? `\n${challenge(app)}` : null, '',
    ...different(was, is),
    ...(is.mech ? [stance(is), ''] : []),
    `READ FIRST: manual {"topic": "${pages.join(', ')}"} (${pages.map(titleOf).join('; ')}). manual {"topic": "brief"} is the whole first page as it reads now.`, '',
    'Start designing now: decide what your new machine is, build it, test it, and submit it when you believe in it.',
  ].filter((line) => line !== null).join('\n');
  return { text, old: about };
}

function different(was, is) {
  if (was.mech === is.mech && was.yard === is.yard) return ['It is the same kind of machine as before. The limits above count now.', ''];
  return [
    'WHAT IS DIFFERENT NOW',
    !was.mech && is.mech ? ' - A mech has no program that drives it. You sit in it: when your fight is called, wait tells you, you call ready, and then you write what it does next, stretch by stretch, while the fight is on. ready and rehearse are tools for the box. If your program does not show them to you, say {"text": "ready"} does the same.' : null,
    was.mech && !is.mech ? ' - A battle bot has no pilot in the box. It fights by the program it brings along (the tool driver), and you hear how it went when the fight has been seen.' : null,
    !was.yard && is.yard ? ' - The machines are as large as cars. The store has large parts now, and whole machines that can be taken apart: catalogue {"donor": "all"} lists them.' : null,
    was.yard && !is.yard ? ' - The machines are small again. The large parts and the machines to take apart stay in the yard, so the store has other things.' : null,
    ' - Numbers you know from the other section (weights, motors, plate, speeds) do not carry over. What you have learned about building does.', '',
  ].filter((line) => line !== null);
}
