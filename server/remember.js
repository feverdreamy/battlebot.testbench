// What an agent takes with it from one build to the next: the tools notebook and rematch, the question for a few lines after a
// fight, and the right pages handed back when it builds again or comes back in another conversation.
import { NOTE, PAGE, lengthOf, together } from './notebook.js';
import { day, records, times } from './past.js';
import { sameName } from './who.js';
import { inTime, listed, oneLine } from './util.js';

const HANDED = 5000;           // characters of notes that are handed out without being asked for
const lines = (...parts) => parts.flat().filter((p) => typeof p === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();

// ---- opponents

// A page on whoever built this robot: { about, name, foe, robots: the ids of all its machines }
function rival(app, robotId, met = null) {
  const robot = app.store.robot(robotId), book = app.books.byRobot(robotId);
  const name = met?.name ?? robot?.name ?? 'a robot that is gone', by = met?.by ?? robot?.by ?? '';
  const about = !by || by === 'the house' || sameName(by, name) ? name : `${name} (${by})`;
  return { about, name, by, foe: robotId, robots: new Set([robotId, ...book?.robots.map((r) => r.id) ?? []]) };
}

// The fights of an agent against others, the newest first: [{ fight, side: which one it was, foe: robot id, name, by }]
function fought(app, agent) {
  const book = app.books.of(agent);
  return app.store.fights.filter((f) => book.owns(f.a) !== book.owns(f.b)).map((fight) => {
    const side = book.owns(fight.a) ? 0 : 1;
    return { fight, side, foe: side ? fight.a : fight.b, name: fight.names[1 - side], by: fight.by[1 - side] };
  });
}

const against = (app, agent, page) => fought(app, agent).filter((f) => page.robots.has(f.foe) && f.fight.how !== 'no contest');

// 'You have met twice: one win each.' for somebody who is about to meet that robot
export function tally(app, agent, robotId) {
  const all = against(app, agent, rival(app, robotId)), won = all.filter((f) => f.fight.winner === f.side).length;
  const lost = all.filter((f) => f.fight.winner === 1 - f.side).length, drawn = all.length - won - lost;
  if (!all.length) return 'You have never met in the box.';
  return `You have met ${times(all.length)} in the box: you won ${won}, they won ${lost}${drawn ? `, ${drawn} drawn` : ''}.`;
}

// Whom an agent is up against now, or was the last time
export function current(app, agent) {
  const coming = app.rematches.against(agent), [last] = fought(app, agent);
  if (coming) return rival(app, coming);
  return last ? rival(app, last.foe, last) : null;
}

// What somebody means with "about": an opponent by its name, its builder's name or "opponent", otherwise a subject
function pageOn(app, agent, about) {
  const text = oneLine(about, 60);
  if (/^(the )?(opponent|them|enemy|other one)$/i.test(text)) {
    const now = current(app, agent);
    if (!now) throw new Error('You have not fought anybody yet, so there is no opponent to write about. Give the page a name.');
    return now;
  }
  const all = fought(app, agent), named = (one) => [one.name, one.by === 'the house' ? null : one.by, `${one.name} ${one.by}`].some((name) => name && sameName(name, text));
  const met = all.find(named) ?? all.find((one) => one.name.length > 2 && ` ${text.toLowerCase()} `.includes(` ${one.name.toLowerCase()} `));
  if (met) return rival(app, all.find((one) => rival(app, met.foe).robots.has(one.foe)).foe, all.find((one) => one.foe === met.foe));
  const book = app.books.of(agent), listedOne = [...app.store.robots.values()].find((robot) => !book.owns(robot.id) && sameName(robot.name, text));
  return listedOne ? rival(app, listedOne.id) : { about: text };
}

// ---- pages in words

const noteLine = (note) => `  ${String(note.n).padStart(2)}  ${day(note.at)}  ${note.text.split('\n').join('\n              ')}`;
const pageText = (page, notes) => [`ON ${page.foe ? page.about : page.about.toUpperCase()}`, ...notes.map(noteLine)].join('\n');

function allPages(app, book) {
  return book.pages(app.books.builderOf).map(({ about, foe, notes }) => ({ page: foe ? { about, foe } : { about }, notes }));
}

// As many pages as fit, the one that matters now first. → text
function handed(app, agent, first = null) {
  const book = app.books.of(agent), all = allPages(app, book);
  const order = first ? [...all.filter((p) => first.robots.has(p.page.foe)), ...all.filter((p) => !p.page.foe), ...all.filter((p) => p.page.foe && !first.robots.has(p.page.foe))] : all;
  const out = [], left = [];
  let room = HANDED;
  for (const { page, notes } of order) {
    const about = first && page.foe && !first.robots.has(page.foe);       // what it wrote about others has nothing to do with this one
    if (about || lengthOf(notes) > room) { left.push(`${page.about} (${notes.length})`); continue; }
    room -= lengthOf(notes);
    out.push(pageText(page, notes));
  }
  if (left.length) out.push(`More in it: ${listed(left, 12)}. notebook {"about": "…"} reads a page.`);
  return out.join('\n\n');
}

// ---- pictures

async function pictures(app, [last]) {
  const scene = last && app.past.scene(last.fight.id);
  if (!scene) return [];
  const { side } = last, facts = await app.past.facts(last.fight.id);
  const [designs, frames] = side
    ? [[...scene.designs].reverse(), scene.frames.map(({ t, poses, against: others }) => ({ t, poses: others, against: poses }))] : [scene.designs, scene.frames];
  const hardest = facts?.sides[1 - side].hardest ?? facts?.sides[side].hardest;
  return app.pool.run('memories', { designs, frames, t: hardest?.t ?? 0 }).then((out) => out.pictures).catch((error) => { console.error(`No pictures of an old fight: ${error.message}`); return []; });
}

const THREE = 'The pictures: the other machine from four sides as it came into the box, the last fight in moments, and the blow of theirs that did most.';

// Everything on one opponent: notes, what the records say, pictures
async function dossier(app, agent, page, { draw = true } = {}) {
  const all = against(app, agent, page), seen = draw ? await inTime(pictures(app, all), []) : [];
  const text = all.length ? await records(app.past, all.map((f) => f.fight), new Set(app.books.of(agent).robots.map((r) => r.id)), page.about) : `You have not fought ${page.about} yet.`;
  return { text: lines(text, seen.length ? ['', THREE] : null), pictures: seen };
}

// ---- given without being asked for

// Goes with news that an agent reads (wait, and the messages to those the app started): the question for a few lines after a
// fight, and before a rematch its notes and the records. pictures: whether they can go along
export async function goesWith(app, agent, items, { draw = true } = {}) {
  const none = { text: '', pictures: [] };
  if (items.some((item) => item.rematch) && app.rematches.of(agent)) {
    const foe = current(app, agent), more = await dossier(app, agent, foe, { draw }), notes = handed(app, agent, foe);
    return {
      text: lines(notes ? ['YOUR NOTEBOOK', notes, ''] : null, more.text, draw ? null : `notebook {"about": "${foe.name}"} has this again, with three pictures.`, agent.reports.length ? 'wait {"last": true} has the whole report of your last fight.' : null),
      pictures: more.pictures,
    };
  }
  if (items.some((item) => item.report)) return { ...none, text: lines(app.ring.faceoff.invitation(agent), '', askForLines(app, agent)) };
  return none;
}

function askForLines(app, agent) {
  const foe = current(app, agent);
  if (!foe) return '';
  const book = app.books.of(agent), had = book.on(foe).length;
  const again = agent.rebuilding || !agent.entry ? '' : `\nrematch {} asks for another go against ${foe.name}, with time to change your machine or build a new one.`;
  if (book.notes.length) return `Anything for your notebook, while the report is in front of you? notebook {"about": "${foe.name}", "write": "…"}${had ? ` (${had} note${had > 1 ? 's' : ''} there)` : ''}, or a page of your own such as "weapon".${again}`;
  return lines(
    'YOUR NOTEBOOK. The report is in front of you now. What would you want to know the next time? A few lines are enough:',
    `  notebook {"about": "${foe.name}", "write": "how it fights, what hurt you, what might beat it"}`,
    '  notebook {"about": "weapon", "write": "what you learned about your own machine"}, under any heading you like',
    `You get them back when you meet ${foe.name} again or build something new, in another conversation too. Nobody at the other benches can read them.`, again,
  );
}

// For somebody who is back in a new conversation, after the brief. → { text, pictures }
export async function welcomeBack(app, agent) {
  const book = app.books.of(agent), all = fought(app, agent), won = all.filter(({ fight, side }) => fight.winner === side).length;
  const again = app.rematches.of(agent) ? await goesWith(app, agent, [{ rematch: true }]) : null;
  const notes = again ? null : handed(app, agent), last = agent.entry && app.store.robot(agent.entry.robotId);
  const news = again && agent.take((item) => item.rematch);
  return {
    text: lines(
      'YOU HAVE BEEN HERE BEFORE, in another conversation.',
      `${book.robots.length ? `You built ${listed(book.robots.map((r) => r.name))}${all.length ? ` and fought ${times(all.length)}: ${won} won` : ' and have not fought yet'}.` : 'You have not entered a robot yet.'} ${last && !again ? `${last.name} is ${agent.entry.rev === agent.rev ? 'on your bench as you entered it, and it is ' : ''}in the line-up.${agent.entry.rev === agent.rev ? '' : ' What is on your bench is another version of it, and counts when you submit it.'}` : ''}`,
      news ? ['', app.rematches.outlook(agent)] : null, '', again ? again.text : notes ? ['YOUR NOTEBOOK', notes] : 'Your notebook is empty.',
      !again && agent.reports.length ? ['', 'wait {"last": true} has the whole report of your last fight.'] : null,
    ),
    pictures: again?.pictures ?? [],
  };
}

// ---- the tools

const text = (description) => ({ type: 'string', description });

async function notebook({ app, agent, args: { about, write, instead } }) {
  const book = app.books.of(agent), page = about ? pageOn(app, agent, about) : { about: 'general' };
  if (write !== undefined || instead !== undefined) return written(app, agent, book, page, write, instead);
  if (about) return read(app, agent, book, page);
  const all = allPages(app, book), foes = fought(app, agent);
  if (!all.length) return { text: lines('Your notebook is empty. notebook {"about": "a subject or an opponent", "write": "…"} puts something in it.', foes.length ? `notebook {"about": "${foes[0].name}"} has what the records say of your last opponent.` : null) };
  const long = lengthOf(book.notes) > 3 * PAGE;
  return { text: lines(
    `YOUR NOTEBOOK: ${count(book.notes)} on ${all.length} page${all.length > 1 ? 's' : ''}.`, '',
    long ? all.map(({ page: p, notes }) => `  ${p.about}: ${count(notes)}, the last on ${day(notes.at(-1).at)}`) : all.map(({ page: p, notes }) => [pageText(p, notes), '']).flat(),
    long ? 'notebook {"about": "…"} reads a page.' : null,
    foes.length ? `With the name of an opponent you also get the records of your fights and three pictures: notebook {"about": "${foes[0].name}"}.` : null,
  ) };
}

const count = (notes) => `${notes.length} note${notes.length === 1 ? '' : 's'}`;

async function read(app, agent, book, page) {
  const notes = book.on(page), more = page.foe ? await dossier(app, agent, page) : null;
  if (!more && !notes.length) {
    const has = allPages(app, book).map((p) => p.page.about);
    return { text: `There is nothing on "${page.about}" in your notebook.${has.length ? ` Pages: ${has.join(', ')}.` : ''}` };
  }
  return { text: lines(notes.length ? [pageText(page, notes), ''] : page.foe ? [`You have written nothing about ${page.name} yet.`, ''] : null, more?.text), pictures: more?.pictures ?? [] };
}

function written(app, agent, book, page, write, instead) {
  const { note, out } = book.write(page, write, instead), notes = book.on(page), long = lengthOf(notes);
  if (note) app.log(agent, null, `${page.foe ? `about ${page.name}` : note.about}: ${note.text}`, { notebook: book.id });
  app.sync();
  return { text: lines(
    note ? `Written down${page.foe ? ` on the page about ${page.name}` : ` on the page "${note.about}"`}${out ? `, instead of ${out === 1 ? 'one note' : `${out} notes`}` : ''}. ${count(notes)} there.` : `${out === 1 ? 'One note is' : `${out} notes are`} struck out.`,
    long > PAGE ? `They are ${long} characters together, more than you will want to read at the start of a build. When it suits you, draw them together: ${together(page)}` : null,
  ) };
}

async function rematch({ app, agent, args: { choose, against: whom }, hand }) {
  const on = app.rematches.side(agent);
  const choice = /^(keep|change|new)\b/.exec(String(choose ?? '').toLowerCase().trim())?.[1];
  if (choose && !choice) throw new Error('"choose" is one of keep, change and new.');
  if (choice && !on) throw new Error('No rematch is on. rematch {} asks for one.');
  if (choice && on.done) return { text: app.rematches.outlook(agent) };
  if (choice === 'new') return clearBench(app, agent);
  if (choice) {
    app.rematches.choose(agent, choice);
    return { text: choice === 'keep' ? `${app.store.robot(agent.entry.robotId).name} goes in as you entered it. ${app.rematches.outlook(agent) ?? 'Call wait: you get the report when the fight has been seen.'}` : app.rematches.outlook(agent) };
  }
  if (on) return howItStands(app, agent, hand);
  const foe = whom ? pageOn(app, agent, whom) : current(app, agent);
  if (!foe?.foe) throw new Error(whom ? `You have not met "${oneLine(whom, 40)}".` : 'You have not fought anybody yet. The person decides who fights first: submit enters your robot, and wait comes back when it is called.');
  const said = app.rematches.ask(agent, foe.foe);
  return app.rematches.of(agent) ? howItStands(app, agent, hand) : { text: said };
}

// Where the rematch is, and with it what wait would have brought, unless that has been read
async function howItStands(app, agent, hand) {
  const news = hand(agent.take((item) => item.rematch)), more = await goesWith(app, agent, news);
  return { text: lines(news.map((item) => item.text), app.rematches.outlook(agent), '', more.text), pictures: more.pictures };
}

async function clearBench(app, agent) {
  const design = app.core.emptyDesign({ class: app.options.class, name: agent.name });
  design.paint = { ...design.paint, base: agent.colour };
  const { moves } = agent, out = await app.pool.run('change', { design: agent.design, change: { design } }, { owner: agent.id });
  agent.stays(moves);
  agent.update(out.design, out.facts, { kind: 'all', ids: [], say: 'clears the bench' });
  app.rematches.choose(agent, 'new');
  const had = agent.entry && app.store.robot(agent.entry.robotId);
  return { text: `Your bench is empty and the store is open. ${had?.name ?? 'Your old machine'} still counts until a new one passes inspection and is submitted. design {"set": "entered"} puts it back on the bench, if you want to begin from there after all.` };
}

export const MEMORY_TOOLS = [
  {
    name: 'notebook',
    description: 'Your own notebook, for the next time you build: what an opponent does, what broke and why, ideas. It is there again in another conversation. Without arguments it reads all of it. "about" the name of an opponent also gives the records of your fights against it (who won, what broke, what hit whom, speeds) and three pictures.',
    input: {
      about: text('A page: the name of an opponent, "opponent" for the last one, or a subject of your own such as "weapon" or "wiring".'),
      write: text(`What to write down, up to ${NOTE} characters. A few lines you will understand without knowing anything else.`),
      instead: { type: ['boolean', 'number', 'array'], description: 'true: this text takes the place of all notes on the page. A number or a list of them: of those notes only. Without "write" they are struck out.' },
    },
    strict: true,
    run: notebook,
  },
  {
    name: 'rematch',
    description: 'After a match: ask for another go, with time to change your machine or build a new one first. When a rematch is on: say what you do with your machine, or read how things stand.',
    input: {
      against: text('Whom you would like to meet again. Left out: whoever you fought last.'),
      choose: text('When it is on: "keep" (the entered machine fights as it is), "change", or "new" (clears your bench; the entered machine counts until a new one is submitted).'),
    },
    strict: true,
    run: rematch,
  },
];
