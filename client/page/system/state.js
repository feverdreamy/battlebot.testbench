// WHAT IS GOING ON. The only file that knows the server. Screens read `state` and `benches` and never keep a copy; what somebody presses goes
// through say(). Nothing is made up here: what the server has not said yet is empty, and the screens say so.
//
//   state         the last 'state' message (SPEC.md): agents, robots, match, rematches, queue, fights, options, launch, home. And, from here:
//                 known: the server has said anything at all · online: it is there now · lost: when it was heard last
//                 duel: in a match of mechs, who is thinking since when and until when (server/duel.js), else null
//   benches[id]   what came in other ways about one agent:
//                   model, rev       the machine on the bench as GET /bench/<agent> has it, null while there is none
//                   program          its driver code as it was written, or null
//                   problems         what the inspector finds, [{ say, level, part, wire, ids }], what stops it first
//                   planned          ids that are designed but not on the bench yet
//                   tests            [{ title, at, ok, text, numbers, film, picture, what, robot }], the last one first
//                   log              the lines of the feed, the last one first     says: only what they said to their owner
//                   told             { text, at, answer, read }: what their owner said last, that they have gone on since they got it, and what came back
//                   testing          { what, title, film } while a test runs
//                   does             { tool, about, at }: what they are at between two changes (server/does.js), noted: when they last said something about it themselves
//   say(t, body)  sends something. false: nobody is listening, and the page says so (not for 'shown', which nobody has pressed)
//   on(fn)        after every change. hear('show' | 'oops' | 'invite' | 'photo' | 'online' | 'model' …, fn): one kind of message
import { NAME } from '../../../core/name.js';
import { Net } from '../../net.js';
import { plain } from './words.js';

export const net = new Net();
export const state = {
  known: false, online: false, lost: null, agents: [], robots: [], match: null, queue: [], fights: [], options: {}, launch: [], home: '', duel: null, clock: null, testing: { open: true },
  rematches: { open: [], asked: [] },
};
export const benches = {};
const FEED = 200;
const fresh = () => ({ model: null, rev: null, asked: false, program: null, problems: [], planned: [], tests: [], log: [], says: [], told: null, testing: null, does: null, note: '', noted: 0, span: null, all: false });

// What was heard about somebody is kept on this computer: the server tells a page that has just been opened only the last forty lines of all of them
// together, and what somebody tested or was told an hour ago is still so.   all: this page has been there since they came, so it knows of everything
const KEEP = 'kerf.heard', LINES = 60, TESTED = 14;
let kept = {}, keeping = 0;
try { kept = JSON.parse(localStorage.getItem(KEEP)) ?? {}; } catch { /* a private window keeps nothing */ }
const write = () => {
  clearTimeout(keeping); keeping = 0;
  const now = Object.fromEntries(state.agents.filter((a) => benches[a.id]).map((a) => { const { log, tests, told, span } = benches[a.id]; return [a.id, { log: log.slice(0, LINES), tests: tests.slice(0, TESTED), told, span }]; }));
  try { localStorage.setItem(KEEP, JSON.stringify(now)); } catch { /* full: then it lasts as long as the page */ }
};
const keep = () => { keeping ||= setTimeout(write, 700); };
globalThis.addEventListener?.('pagehide', () => { if (keeping) write(); });
export const benchOf = (id) => (benches[id] ??= Object.assign(fresh(), kept[id], kept[id] && { says: kept[id].log.filter((l) => l.say) }));
// The newest first, each line once: the server tells the last ones again whenever the page comes back to it
const into = (list, line, same) => { if (list.some((x) => x.at === line.at && same(x))) return false; const k = list.findIndex((x) => x.at <= line.at); list.splice(k < 0 ? list.length : k, 0, line); return true; };

// How many minutes somebody has in all. Given more it grows by as much; the server counts anew from the moment in which it was given
const spanOf = (t, had) => {
  if (!t?.until) return null;
  if (had?.from === t.from && had.until === t.until && had.phase === t.phase) return had;
  const later = t.until - (had?.until ?? 0), goesOn = had && had.phase === t.phase, moved = goesOn && Math.abs(later - (t.from - had.from)) < 1500;          // moved: the game was closed for a while, and that does not count
  return { phase: t.phase, from: t.from, until: t.until, of: moved ? had.of : goesOn && t.given && later > 0 ? had.of + later / 60e3 : (t.until - t.from) / 60e3 };
};
export const minutesOf = (a) => (a.time?.until ? Math.max(1, Math.round(benchOf(a.id).span?.of ?? (a.time.until - a.time.from) / 60e3)) : null);
// Whether the server takes a time for somebody: whoever sits at a bench. Those who have entered go on changing their machine in it
export const takesTime = (a) => !['invited', 'arriving', 'fighting', 'gone'].includes(a.status);

// ---- telling the page

const heard = new Set(), kinds = new Map();
let due = false;
export const on = (fn) => { heard.add(fn); return () => heard.delete(fn); };
export const hear = (kind, fn) => { if (!kinds.has(kind)) kinds.set(kind, new Set()); kinds.get(kind).add(fn); return () => kinds.get(kind).delete(fn); };
const tell = (kind, more) => { for (const fn of kinds.get(kind) ?? []) fn(more); };
// several messages in one moment are one change
export const changed = () => { if (due) return; due = true; queueMicrotask(() => { due = false; for (const fn of heard) fn(); }); };

export function say(t, body = {}) {
  if (!net.send(t, body)) { if (t !== 'shown') tell('oops', { say: `${NAME} is not running, so nobody has heard that.` }); return false; }
  if (t === 'say') { const of = body.agent ? [body.agent] : state.agents.map((a) => a.id); for (const id of of) benchOf(id).told = { text: body.text, at: Date.now(), answer: null }; keep(); changed(); }
  return true;
}

// ---- what comes in

net.on('fresh', () => {
  asking.clear();
  for (const [id, b] of Object.entries(benches)) {
    Object.assign(b, { planned: [], testing: null, does: null });
    if (b.asked || b.model) took(id, null);
  }
  tell('fresh');
});

net.on('state', (m) => {
  const { t: _, ...now } = m;
  const before = state.known && since === null ? new Set(state.agents.map((a) => a.id)) : null;
  since = null;
  Object.assign(state, now, { known: true, online: true });
  for (const a of state.agents) {
    const b = benchOf(a.id), span = spanOf(a.time, b.span);
    if (['invited', 'arriving'].includes(a.status) || before && !before.has(a.id)) b.all = true;
    // Earlier speech belongs to the old machine. Keep the history, never promote it as news at a fresh bench.
    if (a.sectionAt && a.sectionAt > (b.sectionAt ?? 0)) {
      if (b.told && b.told.at < a.sectionAt) b.told = null;
      if (b.testing && b.testing.at < a.sectionAt) b.testing = null;
      if (b.does && b.does.at < a.sectionAt) b.does = null;
      b.sectionAt = a.sectionAt;
      keep();
    }
    if (b.note !== a.note) Object.assign(b, { note: a.note, noted: Date.now() });
    if (b.span !== span) { b.span = span; keep(); }
  }
  for (const id of Object.keys(benches)) if (!state.agents.some((a) => a.id === id)) { delete benches[id]; delete kept[id]; keep(); }
  const rules = JSON.stringify(state.options?.limits);
  if (ruled && rules !== ruled) for (const [id, b] of Object.entries(benches)) if (b.model) inspected(id, b);
  ruled = rules;
  changed();
});
// Other limits, the same machine: only what the inspector says about it is new
let ruled = null;
async function inspected(id, b) {
  const { rev } = b, asked = (b.inspected = {});
  try {
    const model = await net.bench(id);
    if (benches[id] !== b || b.inspected !== asked || b.rev !== rev || model?.rev !== rev) return;
    b.problems = remarksOf(model);
    changed();
  } catch (e) { console.warn(e.message); }
}
let since = null;                                                    // the line has just been taken up again: who is here was here before
net.on('online', (online) => {
  Object.assign(state, { online, lost: online ? null : Date.now(), duel: null });
  // the feed is told anew, and what was heard before stays. What was said while nobody listened may be missing
  if (online) { since = Date.now(); for (const b of Object.values(benches)) Object.assign(b, { all: false, testing: null }); }
  tell('online', online);
  changed();
});
net.on('log', (l) => {
  if (!l.agent) return;
  const b = benchOf(l.agent), { agent: _, t: __, ...line } = l;
  const { test, picture, old: again, ...said } = line;               // a test is kept with the tests, and once
  if (test) { if (!again || !b.testing || l.at >= b.testing.at) b.testing = null; into(b.tests, { ...test, title: test.title ?? TESTS[test.what] ?? 'A test', at: l.at, picture: picture ?? null, said: l.text }, (x) => x.what === test.what); }
  if (!into(b.log, said, (x) => x.text === said.text)) return;
  b.log.length = Math.min(b.log.length, FEED);
  if (l.say) { into(b.says, said, (x) => x.text === said.text); if (b.told && !b.told.answer && l.at >= b.told.at) b.told.answer = l.text; }
  keep();
  tell('log', l);
  changed();
});
net.on('testing', ({ t: _, agent, ...film }) => { benchOf(agent).testing = { ...film, title: film.title ?? TESTS[film.what] ?? 'A test', at: Date.now() }; tell('testing', { agent, ...film }); changed(); });
net.on('bench', (m) => tell('bench', m));
net.on('duel', (m) => { state.duel = m.duel; changed(); });
net.on('does', ({ t: _, agent, tool, about }) => { if (!benches[agent]) return; benches[agent].does = { tool, about, at: Date.now() }; if (benches[agent].told) benches[agent].told.read = true; tell('does', { agent, tool, about }); changed(); });
for (const kind of ['show', 'invite', 'photo']) net.on(kind, (m) => { tell(kind, m); });
net.on('oops', (m) => tell('oops', { ...m, say: m.say.replace(/in the box\b/gi, 'in the fight').replace(/the box\b/gi, 'the arena') }));

export const TESTS = {
  power: 'All the electrics', drive: 'How it drives', weapon: 'The weapon at full power', flip: 'Getting back up', hit: 'A strike', spar: 'Sparring', run: 'An experiment of its own',
};

// The machine on a bench has come, or has changed. The house (room.js) fetches it, so it is only asked for once
export function took(agent, model) {
  const b = benchOf(agent);
  Object.assign(b, { model: model?.items?.length ? model : null, asked: true, rev: model?.rev ?? null, program: model?.program ?? null, problems: remarksOf(model) });
  tell('model', { agent, model: b.model });
  changed();
}
// The same without the house: before the rooms are there, on a computer that cannot draw them, and for whoever has no room in it.
// One question at a time, and always for the last state of things. A bench with nothing on it is no mistake: the answer is null
const asking = new Map();
export function askFor(agent) {
  const now = asking.get(agent);
  if (now) { now.more = true; return now.done; }
  const job = { more: false };
  job.done = (async () => {
    let model;
    do { job.more = false; model = await net.bench(agent).catch((e) => { if (e.status === 404 || /404/.test(e.message)) return null; throw e; }); } while (job.more && asking.get(agent) === job);
    if (asking.get(agent) !== job) return null;
    if (benches[agent]) took(agent, model);
    return benches[agent]?.model ?? null;
  })().finally(() => { if (asking.get(agent) === job) asking.delete(agent); });
  asking.set(agent, job);
  return job.done;
}
function remarksOf(model) {
  const wires = new Set((model?.wires ?? []).map((w) => w.id)), items = new Set((model?.items ?? []).map((i) => i.id));
  return (model?.remarks ?? []).map(({ level, say: text, where, ids = [] }) => ({
    level, stops: level === 'stop', where, ids, say: plain(text, model), part: ids.find((id) => items.has(id)) ?? null, wire: ids.find((id) => wires.has(id)) ?? null,
  })).sort((a, b) => b.stops - a.stops);
}

