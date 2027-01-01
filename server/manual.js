// What an agent is told. brief() is the first page, read once on the way in: what this place is, what one may do, how the work goes, what goes
// wrong most often, and which page to open when. manual(topic) gives a page. For each of the four kinds only what that kind needs.
// Numbers that exist elsewhere (limits, wire, connectors, bolts, the CAD language) are read from there, never typed twice.
import fs from 'node:fs';
import { CHOICES } from './figure.js';
import * as text from './manual-text.js';
import { partnerList, partners } from './partners.js';
import { PROGRAM } from './util.js';

const has = (value) => value !== undefined && value !== null && value !== '';
const kindOf = ({ options, yard }) => ({ mech: options.limits.kind === 'mech', yard: !!yard, quiet: options.limits.arena.quiet, walkers: !!options.limits.walkers });
const pad = (cells, widths) => cells.map((cell, i) => String(cell).padEnd(widths[i] ?? 0)).join('').trimEnd();

// ---- today's rules

// Said in a yard match only: elsewhere nobody has to know that there is one
const YARD = 'YOU BUILD IN THE YARD, a hall with two bays, one for you and one for the other agent, and a store of large parts and whole machines. manual {"topic": "yard"} says what is different there.';

export function today(app) {
  const { core, options, clock, yard } = app;
  return `${core.sayLimits(options.limits, 'full')}
A removable link or switch has to cut the battery off. The box has a ${yard ? 'concrete' : 'steel'} floor, hard walls and a lid.
A fight lasts at most ${options.seconds} seconds${options.bestOf > 1 ? `, best of ${options.bestOf} rounds` : ''}${options.rebuild && options.bestOf > 1 ? ', and you may rebuild your machine between rounds' : ''}.${options.words ? ` Before the first bell the two of you stand opposite each other and may say something, ${options.words} s each: wait tells you when it is your turn.` : ''}${yard ? `\n${YARD}` : ''}
Time: ${clock.rules()}`;
}

export const challenge = ({ options }) => (options.brief ? `THE CHALLENGE, set by the person watching. It goes before everything else:

   ${options.brief.split('\n').join('\n   ')}` : '');

// ---- tables

function weightTable({ core }) {
  const shown = ['ar500', 's7', 'steel-mild', 'ti64', 'al7075', 'al6061', 'az31', 'uhmw', 'pc', 'cfrp', 'tpu'].map((id) => core.MATERIALS[id]).filter(Boolean);
  const widths = [12, 13, 12, 11, 10, 10];
  const rows = shown.map((m) => pad([m.id, (m.density / 10).toFixed(3), m.hardness, m.cut, m.contact, `$${m.price}`], widths));
  return [pad(['material', 'g/cm2 per mm', 'hardness', 'J per mm3', 'ms', 'per kg'], widths), ...rows].map((line) => `   ${line}`).join('\n');
}

function wireTable({ core }) {
  const rows = Object.entries(core.WIRE).filter(([awg]) => awg !== 'hose').map(([awg, w]) => [Number(awg), w]).filter(([awg]) => awg <= 26).sort((a, b) => a[0] - b[0]);
  const widths = [6, 12, 15, 7, 6];
  return [pad(['AWG', 'A all day', 'A for seconds', 'g/m', 'mΩ/m'], widths), ...rows.map(([awg, w]) => pad([awg, w.amps, w.burst, Math.round(w.kgPerM * 1000), (w.ohmPerM * 1000).toFixed(1)], widths))]
    .map((line) => `   ${line}`).join('\n');
}

const endsTable = ({ core }) => `   ${Object.entries(core.ENDS).map(([id, e]) => (e.amps ? `${id} ${e.amps} A` : `${id} for hose`)).join(' · ')}`;

function boltTable({ core }) {
  if (!core.BOLTS || !core.GRADES) return '';
  const shear = (size, grade) => Math.round((0.6 * core.BOLTS[size].area * core.GRADES[grade].uts) / 100) / 10;
  const sizes = ['M3', 'M4', 'M5', 'M6', 'M8'].filter((size) => core.BOLTS[size]);
  return `   One bolt in shear, 8.8 / 12.9: ${sizes.map((size) => `${size} ${shear(size, '8.8')} / ${shear(size, '12.9')} kN`).join(' · ')}`;
}

function shopSections(app) {
  return app.sections().map((s) => `   ${s.id}: ${s.say ?? s.name}`).join('\n');
}

// ---- the worked example

function example(app) {
  const design = app.example?.();
  if (!design) return '';
  const { note, ...document } = design;
  const code = [];
  const compact = {
    ...document,
    parts: Object.fromEntries(Object.entries(document.parts).map(([id, part]) => {
      if (!part.code || part.code.length < 60) return [id, part];
      code.push(`${id}:\n${part.code.trim()}`);
      return [id, { ...part, code: '(below)' }];
    })),
  };
  return `A WORKED EXAMPLE, deliberately modest: "${design.name}"
${design.about ?? ''}
It drives, it passes inspection, and almost anything you think about properly will beat it. It is here to show how the pieces of a design fit together. design {"set": "example"} puts it on your bench if you want to take it apart.

${oneEntryPerLine(compact)}${code.length ? `\n\nThe code of its parts:\n\n${code.join('\n\n')}` : ''}`;
}

// JSON with every item, link and wire on a line of its own
function oneEntryPerLine(document) {
  const lines = Object.entries(document).filter(([, value]) => has(value) && JSON.stringify(value) !== '{}' && JSON.stringify(value) !== '[]').map(([key, value]) => {
    if (Array.isArray(value) && typeof value[0] === 'object') return `"${key}": [\n${value.map((v) => `  ${JSON.stringify(v)}`).join(',\n')}\n]`;
    if (['parts', 'links', 'drives', 'materials'].includes(key)) return `"${key}": {\n${Object.entries(value).map(([id, v]) => `  "${id}": ${JSON.stringify(v)}`).join(',\n')}\n}`;
    return `"${key}": ${JSON.stringify(value)}`;
  });
  return `{ ${lines.join(',\n')} }`;
}

// ---- the parts of the manual, by topic

const massOf = (app) => app.options.limits.mass || 13.6;          // kg, for the sums that are done as examples; without a limit those of the usual class

const OWN = {
  freedom: (app) => text.freedom(kindOf(app)),
  physics: (app) => text.physics({ ...kindOf(app), mass: massOf(app), materials: weightTable(app), bolts: boltTable(app) }),
  building: (app) => text.building({ sections: shopSections(app), clash: app.core.TOLERANCE }),
  wiring: (app) => text.wiring({ wires: wireTable(app), ends: endsTable(app) }),
  cad: (app) => text.cad(app.core.CAD_REFERENCE ?? ''),
  craft: (app) => text.craft(app.core.CRAFT_REFERENCE),
  components: (app) => text.components(app.core.MAKE_REFERENCE),
  driver: null,                                  // topics/driver.js: its place is here
  test: (app, agent) => text.testing({ mass: massOf(app), partners: partnerList(partners(app, agent)) }),
  script: () => text.script(PROGRAM),
  looks: () => text.looks(CHOICES ? ` An object says it more exactly, for example ${JSON.stringify(CHOICES.example)}. What there is:\n${CHOICES.options}` : ''),
  workflow: (app) => text.workflow(kindOf(app)),
  answers: () => text.ANSWERS,
  mistakes: (app) => text.mistakes(kindOf(app)),
  looking: () => text.LOOKING,
  time: (app, agent, { whole } = {}) => text.time(whole ? '' : app.clock.rules()),
  example,
};

// Whoever makes a new kind of part or physics writes its page as well: server/topics/<name>.js with { topic, title, text }, where
// text may be a function of the app. yard: true keeps it for matches in the yard, kind: 'mech' or 'bot' for matches of these. A page with the
// name of one above replaces it. when: says before what it should be read (WHEN below); without it that is when one comes to it.
const folder = new URL('./topics/', import.meta.url);
const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => name.endsWith('.js')).sort() : [];
const PAGES = await Promise.all(files.map((name) => import(new URL(name, folder))));
const LATER = ['looks', 'workflow'];            // new pages stand before the first of these: first what there is, then how to go about it

export function topicsFor(app) {
  const kind = app?.options.limits.kind ?? 'bot', here = (page) => (!page.yard || app?.yard) && (!page.kind || !app || page.kind === kind);
  const given = Object.fromEntries(PAGES.filter(here).map(({ topic, text: say }) => [topic, typeof say === 'function' ? say : () => say]).sort(([a], [b]) => (b === 'yard') - (a === 'yard')));
  const names = Object.keys(OWN), at = Math.min(...LATER.map((name) => names.indexOf(name))), fresh = Object.keys(given).filter((name) => !Object.hasOwn(OWN, name));
  return Object.fromEntries([...names.slice(0, at), ...fresh, ...names.slice(at)].map((name) => [name, given[name] ?? OWN[name]]).filter(([, write]) => write));
}
export const titleOf = (name) => ABOUT[name] ?? PAGES.find((page) => page.topic === name)?.title ?? name;

const RELATED = {
  mech: /driv|pilot|program|code|language|rehears|\bmech|walk|move/,          // whoever pilots a mech: all of this is on that page. Battle bots have none of that name
  freedom: /creativ|anything|allowed|rule|idea|mechanism|linkage|walk|cluster/, physics: /energy|bite|gyro|armou?r|hit|impulse|weight|damage|win|judge|knock/,
  gearbox: /clutch|brake|flywheel/,
  building: /assembl|axle|shaft|bearing|belt|chain|gear|drive|link|item|bolt|fix|weld|coordinate|document|frame|hinge|ram|pneumat/, wiring: /wire|solder|circuit|esc|battery|receiver|gauge|awg|connector|electr|switch|fuse|hose/,
  cad: /shape|code|part|fabricat|extrude|loft|sculpt/, craft: /hand|bend|step|stock|drill|heat|engrave/, components: /make|motor|winding|spring|tank|laminate|material/,
  driver: /pilot|program|tick|house|code|sensor/, test: /spar|bench|experiment|scene|record|partner|opponent/, script: /loop|generat|optimi|search/,
  looks: /dress|paint|colou?r|decal|sticker|laser|cosmetic|decorat|letter|logo|hat\b|wing|face/,
  looking: /look|view|picture|photo|see|eye|vision|image/, time: /clock|minute|deadline|limit|ready|waiting/,
  answers: /report|wait|dry|undo|back|submit|enter|rebuild|round|key|leave|note|rematch|remember/,
};

// The first page. What stands on it has no line in the list of pages, and is no page of its own for whoever reads all of them
const FIRST = ['freedom', 'workflow', 'mistakes'];
const WHEN = [
  ['BEFORE YOU DECIDE WHAT IT IS', ['physics', 'yard', 'whole', 'mech', 'components', 'edges', 'gearbox']],
  ['BEFORE YOU MAKE A PART', ['cad', 'craft', 'bending']],
  ['BEFORE YOU PUT IT TOGETHER', ['building', 'wiring', 'wheels', 'engine', 'oil']],
  ['BEFORE YOU TRY IT', ['driver', 'test', 'looking', 'answers']],
  ['WHEN YOU WANT IT', ['script', 'looks', 'time', 'example']],
];

function pages(app) {
  const all = Object.keys(topicsFor(app)).filter((name) => !FIRST.includes(name)), placed = WHEN.flatMap(([, names]) => names);
  const rows = WHEN.map(([when, names], i) => [when, [...names.filter((name) => all.includes(name)), ...(i === WHEN.length - 1 ? all.filter((name) => !placed.includes(name)) : [])]]);
  return text.pages(rows.filter(([, names]) => names.length).map(([when, names]) => [when, names.map((name) => [name, titleOf(name)])]));
}

const opening = (app) => {
  const kind = kindOf(app);
  return [text.intro(kind), today(app), challenge(app), text.stance(kind), text.freedom(kind), text.decides(kind), text.workflow(kind), text.mistakes(kind)];
};
const joined = (parts) => parts.filter(has).join('\n\n\n');

export const brief = (app) => joined([...opening(app), pages(app), text.LAST]);

// All of it at once, in the order somebody would want to read it
const everything = (app) => joined([...opening(app), ...Object.entries(topicsFor(app)).filter(([name]) => !FIRST.includes(name)).map(([, write]) => write(app, null, { whole: true })), text.LAST]);

// What each topic has to say, for those who read the manual by the piece
const ABOUT = {
  freedom: 'what you may build (nearly everything)', physics: 'materials, hits, bolts, how a fight is judged', building: 'parts, items, links, drives, how things are fixed to each other',
  wiring: 'cells, controllers, wire, connectors', cad: 'the language that describes shapes', craft: 'making a part step by step', components: 'your own motors, springs, bearings, materials',
  driver: 'who drives, and programs of your own', test: 'the test box', script: 'programs that build', looks: 'dressing up yourself and your robot: lights, eyes, wings, decals, paint', workflow: 'an order of work', answers: 'what the tools answer, dry runs, fight reports, rebuilding', looking: 'how to look at any place of your machine', time: 'the clock, and what to do while others still build', mistakes: 'what goes wrong most often', example: 'a whole design, written out',
};

// What small models get wrong when they draw a part, said before they do it: every mistake costs them a round. The numbers about
// the disc are those of robots/_example.json; test/workshop.mjs cuts these shapes and fits them.
export const PART_CODE = `PART CODE, THE SHORT FORM
return circle(66).add(rect(160, 26, {r: 2})).sub(circle(9).move(0, 45).ring(2))
   This is the disc of the worked example: a flat shape in mm round its own middle, cut from plate with "thickness": 8.
return circle(55).add(rect(34, 18).move(62, 0).turn(15).ring(4))
   A disc with four teeth. .ring(n) repeats a shape n times round the middle.
Shapes: circle(r), rect(width, height), poly([[x, y], [x, y], [x, y]]) with three points or more. Nothing more goes between the brackets: .move(x, y) puts a shape somewhere else, .turn(degrees) turns it.
a.add(b) joins two shapes, a.sub(b) cuts b out of a. Each takes one shape, never a list, and shapes that are joined must overlap or the part falls to pieces.
A weapon that takes the place of the example's disc: "id": "disc", "material": "ar500", "thickness": 8. No holes within 35 mm of the middle, because the bearings are bolted on there. Nothing further out than 80 mm, because the axle is 92 mm above the floor. The same on both sides, or it shakes.`;

// The first steps of a way that works for a mech: from one that stands already, or in the yard from what a digger has in it
export const FROM_A_WHOLE = ({ yard }) => (yard ? `Draw it standing first: how high the shoulders are, where you sit, what each arm does, what carries it. Then look for parts. catalogue {"donor": "digger-small"} shows a machine with a diesel, pumps, tracks and an arm that runs on oil. take {"donor": "digger-small", "keep": [ids]} lays what you want of it on your bench, with its leads and hoses: its arm can hang from a shoulder, and its engine can stand low in a trunk. Take it for parts and don't build a digger again. Or begin with an empty bench.`
  : `take {"whole": "humanoid"} puts a finished one on your bench: two legs, two arms, wired; it stands, walks and passes inspection, with steel knuckles on its hands and no armour. "quadruped" has four legs and a turntable on its back. Begin with an empty bench instead if your idea can't grow out of these.
3. Give it something that hurts: take {"whole": "hammer-hand", "to": "palm_r"} lays a hammer in the right hand of the humanoid, and the knuckles of that hand come off. blade-hand, saw-hand and shield-hand go the same way, and so does what you make yourself.`);
const mechWay = (kind) => `A WAY THAT WORKS
1. Decide in two sentences what your mech does to the other one.
2. ${FROM_A_WHOLE(kind)}
${kind.yard ? 3 : 4}. Make it yours, one change at a time: new parts with fabricate or craft, then assemble puts them on, takes others off and moves things. After every change read the lines that begin with NOW.
${kind.yard ? 4 : 5}. test it (power, drive, hit, flip), put right what the numbers say, and submit. A finished mech that you submitted beats a better one that you didn't.`;

// For a small model that runs on this computer: the same page, how to look, a finished machine to read, and a way that works
export function shortBrief(app) {
  const kind = kindOf(app);
  if (kind.mech) return joined([...opening(app), text.LOOKING, pages(app), mechWay(kind), text.LAST]);
  return joined([
    ...opening(app), text.LOOKING, example(app), pages(app), PART_CODE,
    `A WAY THAT WORKS
1. Decide in two sentences what your machine does to the other one.
2. design {"set": "example"} puts the worked example on your bench: a small machine that is wired, drives and passes inspection. Begin with an empty bench instead if your idea can't grow out of it.
3. Make it yours, one change at a time: new parts with fabricate or craft, then assemble puts them on, takes others off and moves things. After every change read the lines that begin with NOW.
4. Weigh before you cut: a steel plate of 340 x 340 x 6 mm is 5.4 kg, and ${app.options.limits.mass === null ? 'all of it has to be moved' : `the whole robot may be ${app.options.limits.mass} kg`}.
5. test it (power, drive, weapon, spar), put right what the numbers say, and submit. A finished robot that you submitted beats a better one that you didn't.`,
    text.LAST,
  ]);
}

const READ_MOST = 4;            // pages in one answer: more than that nobody reads to the end

// → what stands on the pages asked for, one or several ("building, wiring")
export function manual(topic, app, agent = null) {
  const TOPICS = topicsFor(app), wanted = String(topic ?? '').toLowerCase().trim();
  if (['all', 'everything'].includes(wanted)) return everything(app);
  if (['brief', 'first'].includes(wanted)) return brief(app);
  if (!wanted) return `Topics: ${Object.keys(TOPICS).join(', ')}. "brief" is the first page, "all" is every page at once, and long.\n\n${today(app)}${challenge(app) ? `\n\n${challenge(app)}` : ''}`;
  const list = wanted.split(/\s*[,;+]\s*|\s+and\s+/).filter(Boolean), found = [...new Set(list.map((word) => topicOf(word, TOPICS) ?? `?${word}`))];
  const out = found.slice(0, READ_MOST).map((name) => {
    if (name.startsWith('?')) return `There is no topic "${name.slice(1)}". Topics: ${Object.keys(TOPICS).join(', ')}, or all.`;
    agent?.read.add(name);
    return TOPICS[name](app, agent) || `There is nothing on "${name}" here.`;
  });
  if (found.length > READ_MOST) out.push(`${READ_MOST} pages at a time. Still to read: ${found.slice(READ_MOST).join(', ')}.`);
  return joined(out);
}

const topicOf = (word, TOPICS) => (Object.hasOwn(TOPICS, word) ? word : Object.keys(TOPICS).find((key) => key.startsWith(word) || word.startsWith(key)) ?? Object.keys(RELATED).find((key) => TOPICS[key] && RELATED[key].test(word)));
