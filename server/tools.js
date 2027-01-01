// The tools agents build with (SPEC.md section 10), the same over MCP, over plain web requests and for agents the app starts.
// A handler gets ({ app, agent, args }) and returns { text, pictures }. Whatever goes wrong comes back as readable text.
import { NAME } from '../core/name.js';
import { inColour } from '../core/edit.js';
import { Moved, builtFrom } from './agent.js';
import { alreadyGone } from './change.js';
import { drive } from './duel.js';
import { ASK, glanceOf, hear, said as eyesSaid, sees, through } from './eyes.js';
import { dressing } from './looks.js';
import { doing } from './does.js';
import { dress, dressTool } from './dress.js';
import { manual, brief, titleOf, topicsFor } from './manual.js';
import { outlook } from './outlook.js';
import { choose, inARow, partners } from './partners.js';
import { glimpsed, look, sentAs } from './seeing.js';
import { MEMORY_TOOLS, goesWith, welcomeBack } from './remember.js';
import { take } from './taking.js';
import { noRobot, nowLine, problemLines, standing, whatNext } from './standing.js';
import * as tidy from './tidy.js';
import { SENT_HOME } from './door.js';
import { PROGRAM, inTime, kg, listed, money, oneLine, sleep, word } from './util.js';

const NOTE = { type: 'string', description: 'Optional: what you are doing and why, in a sentence. The person watching reads it.' };
const text = (description) => ({ type: 'string', description });
const number = (description) => ({ type: 'number', description });
const yes = (description) => ({ type: 'boolean', description });
const object = (description) => ({ type: 'object', description, additionalProperties: true });
const list = (description, items = { type: 'object', additionalProperties: true }) => ({ type: 'array', description, items });
const schema = (properties, required = []) => ({ type: 'object', properties: { ...properties, note: NOTE }, ...(required.length ? { required } : {}) });

const TESTS = ['power', 'drive', 'weapon', 'flip', 'hit', 'spar', 'run'];
const WAIT = { most: 280, usual: 110 };
const DRY = yes('Only try it: answers with the clashes, the weight and the money it would lead to, and changes nothing.');
const FULL = yes('Answer with the whole read-out instead of only what is new.');
const SHOW = yes('true: a picture of it with this answer. false: none this time. Left out: whenever enough is new.');

const readUp = (topics) => `Read up on something: ${Object.keys(topics).join(', ')}. "brief" is what you got when you came in, "all" every page at once.`;

export const TOOLS = [
  {
    name: 'enter',
    description: 'Come in and take a bench. Answers with the brief: what this place is, the limits of today, how the work goes, and which page of the manual to open when. Call it first. Call it again to change your name, model, colour or look.',
    input: schema({
      name: text('A name of your own, for the title block at your bench. Something another copy of you would not pick.'),
      model: text('Which model you are, as exactly as you know, for example "Claude Opus 5.6" or "GPT-6.3".'),
      colour: text('Your colour as #rrggbb. Your robot starts in it; you can paint it otherwise later.'),
      invite: text('The invitation code, if you were given one.'),
      vision: yes('Can you take in pictures? true or false. With true you get a picture of your work every so often and can look at anything from anywhere; with false everything is told to you in words.'),
      look: { type: ['string', 'object'], description: 'What you look like at your bench, for the person: a few words such as "a grey owl with goggles and a red scarf", or an object as in manual {"topic": "looks"}. Left out, it is made up from your name.' },
      pictures: text('How often without asking: "often" after nearly every change, "some" once enough is new (this is usual), "none" only when you ask.'),
      key: text('Only to come back: the key you were given when you first entered. Your bench is as you left it.'),
      robot: text('Only to come back without your key: the name of a robot you built here, today or in another conversation (or of a part on your bench, if it is not entered yet). With your name it gives you your bench and your notebook back.'),
    }),
    run: enter,
  },
  {
    name: 'catalogue',
    station: 'catalogue',
    description: 'The store: raw materials, motors, controllers, cells, wheels, bearings, shafts, belts, gears, pneumatics, wire, connectors, odds and ends, all with real numbers and prices. Without arguments: the list of sections. Give a section, a search word, or one id for the full data sheet with its size, ports and axis.',
    input: schema({
      section: text('A section id from the list, for example "materials" or "motors".'),
      search: text('Words to look for in names, kinds and descriptions.'),
      id: text('One material or component, for its full data sheet. Several separated by commas is fine.'),
      whole: text('Something made of several parts: a whole robot, a set, or a bought part such as a joint drive. What is in it, what it weighs and costs. "all" lists the robots and sets.'),
      class: text('"all" shows what is meant for lighter and heavier robots too. Nothing stops you using it.'),
    }),
    yard: {
      donor: text('A donor machine: what is in it, whole and in parts. "all" lists those in the hall.'),
      fits: text('What can be joined to a part of the yard: its id and one of its faces or ports, as in "eng-petrol-1200.bell".'),
      suits: number('What is meant for a machine of so many kg, instead of the limit of today.'),
    },
    run: catalogue,
  },
  {
    name: 'take',
    station: 'catalogue',
    description: 'Fetch things from the store and lay them on your bench, to have them at hand before you build. Free, and nothing has to be taken first: assemble gets whatever it needs by itself.',
    input: schema({
      items: object('{"component id": how many you want to have on the bench in all}. 0 puts it back.'),
      say: text('What they are for, in a few words. The person reads it.'),
      whole: text('Instead of items: a whole robot or a set from the store, a bought part to be opened, or the id of one in your design. It goes straight into your design. See manual {"topic": "whole"}.'),
      keep: list('Which of its parts you keep. The rest is sold and pays for a part of the price.', { type: 'string' }),
      at: list('Where it goes, in mm: the zero of the whole thing, also when you keep only some of it.', { type: 'number' }),
      rot: list('How it is turned about its zero, in degrees about x, y and z.', { type: 'number' }),
      on: text('The link of yours it moves with.'),
      to: text('The part of yours it is screwed to.'),
      as: text('The word in front of its names, when yours are the same.'),
    }),
    yard: { donor: text('Take a donor machine apart instead: its id. keep goes with it.') },
    run: (call) => take(call, { change: assemble, lines }),
  },
  {
    name: 'fabricate',
    station: 'fabrication',
    description: 'Make a part from raw material with CAD code, or design a component of your own (motor, battery pack, spring, ram, tank, gear, pulley, sprocket) with "make". A 2D shape plus thickness is cut from plate, a 3D shape is milled from a block or 3D printed, depending on the material. Any shape you can describe in code. Answers with mass, price, size, anything odd, and a picture. The part then lies on your bench under its id and can be used any number of times. Send the same id again to remake it.',
    input: schema({
      id: text('Name for the part: letters, digits and _.'),
      material: text('Material id from the catalogue, or one you defined with assemble {"materials": …}.'),
      code: text('JavaScript that builds the shape; its last expression or return value is the part. Millimetres. See manual {"topic": "cad"}.'),
      thickness: number('For a 2D shape: plate thickness in mm.'),
      infill: number('For printed parts: 10 to 100 percent.'),
      finish: text('Surface, for example "raw", "ground", "painted".'),
      colour: text('"base", "accent" or "trim" (your paint) or #rrggbb. Leave out for bare material.'),
      make: text('Instead of code: motor, battery, spring, ram, tank, gear, pulley or sprocket, with its own fields next to it. See manual {"topic": "components"}.'),
      parts: object('Several at once: {"blade": {"material": …, "code": …}, "side": {…}}.'),
      show: SHOW,
    }),
    makes: true,
    open: true,                             // a component has fields of its own, and core says which of them nobody reads
    run: fabricate,
  },
  {
    name: 'craft',
    station: 'fabrication',
    description: 'Work on one part by hand, step by step, like at a real bench: take stock, saw, drill, mill, turn, bend, roll, grind, join, heat treat, engrave, file, press, paint, or a step of code. Shows the piece after every step. Works on new parts and on ones made with fabricate. Undo takes steps back.',
    input: schema({
      id: text('The part to work on, or a new name.'),
      do: list('Steps in order, for example [{"do":"stock","shape":"plate","size":[200,80,6]},{"do":"bend","line":[[50,-40],[50,40]],"angle":35,"radius":12},{"do":"drill","at":[0,0,3],"dir":[0,0,-1],"d":8}]. All steps: manual {"topic": "craft"}.'),
      undo: number('How many of the last steps to take back first.'),
      material: text('Material id, needed for a new part.'),
      show: SHOW,
    }),
    makes: true,
    open: true,
    run: craft,
  },
  {
    name: 'assemble',
    station: 'assembly',
    description: 'Put parts and components on the robot, set up what moves, connect the drives. Everything is merged by id: send only what is new or different, {"items":[{"id":"left","at":[0,120,40]}]} just moves it. Answers with weight, money, what is wrong, everything that is new or different, and, once enough has changed, a picture of the place that changed; inspect has the whole read-out. {"dry": true} tries it without changing anything.',
    input: schema({
      items: list('What sits where: {id, use: part or component id, at: [x,y,z] mm, rot: [rx,ry,rz] degrees, link, fix: one or a list of several, mirror: "y" for the other side (it turns the place round too: give the same at and rot), cut, on, drive}.'),
      links: object('What moves: {"rotor": {"on":"frame","type":"spin|hinge|slide|free","at":[x,y,z],"axis":[0,1,0],"limits":[a,b]}}.'),
      drives: object('What makes it move: {"weapon": {"type":"direct|belt|chain|gear|servo|ram|spring|latch|rack|worm|winch","from":"motor id","to":"link id", …}}.'),
      pins: list('Extra joints that close loops, for linkages: {id, a, b, type: hinge|ball|slide, at, axis}, or a rope or chain {id, a, b, type: rope, at: where it holds on to a, to: where it holds on to b, length}.'),
      mech: { type: ['object', 'string'], description: 'What makes a mech of it, so that it keeps itself on its feet: {"feet": {"footL": {"link": "ankle_l"}}, "hands": {"handR": {"link": "wrist_r"}}, "gyros": [{"tilt": "cradle", "wheel": "ring"}]}, the last link of each limb. "rise": {"back": [[0.4, {"hip_l": -1.2}]]} are the poses by which it gets up (topic whole). A whole robot brings it along. "none" makes a battle bot of it again.', additionalProperties: true },
      touches: list('Pairs of links that push on each other, for cams and ratchets: [["cam","follower"]].', { type: 'array', items: { type: 'string' } }),
      materials: object('Materials of your own: laminates {"layers":[…]} and heat treatment {"from":"s7","heat":{"hrc":52}}.'),
      remove: list('Ids to take off: items, parts, links, drives, wires or pins.', { type: 'string' }),
      paint: object('{"base":"#…","accent":"#…","trim":"#…"}'),
      name: text('The name of your robot.'),
      about: text('One or two sentences on the idea behind it.'),
      dry: DRY,
      full: FULL,
      show: SHOW,
    }),
    also: ['parts', 'wires', 'driver', 'class'],     // belongs to another tool, or to the person, but does no harm here
    strict: true,
    run: assemble,
  },
  {
    name: 'wire',
    station: 'wiring',
    description: 'Run wires, leads and gas hoses between ports, and choose how each end is joined. Nothing works without them. Answers with the circuit as traced from the cells: what feeds each motor, what is still missing, resistance, voltage drop and the weakest point at full load.',
    input: schema({
      wires: list('{id, from: "pack.out", to: "kill.in", awg: 10, ends: ["xt90","solder"], via: [[x,y,z]], strain: true, ties: true, sleeve: "braid", swap: false}. Merged by id.'),
      remove: list('Wire ids to pull out.', { type: 'string' }),
      dry: DRY,
      show: SHOW,
    }),
    strict: true,
    run: wire,
  },
  {
    name: 'look',
    description: 'Look at anything, from any side, as near as you like: all of your robot, one part, a joint, a wire, a point, something from the store, a moment of your last test, or the opponent after a fight. Ask as you would ask somebody next to you: {"at": "the left weapon bearing", "from": "below"}. {"photo": true} is a photo as the person sees it, for paint and looks. Costs nothing but the call.',
    input: schema({
      at: text('What to look at: an item, link, wire or drive id, a port "pack.out", a point "[0, 40, 25]", a component from the store, or words: "the wires of the weapon controller", "between disc and cheek_l", "the bolts of side_l". Left out: all of it.'),
      from: text('Where to stand: "below", "the left", "behind, a little above", or two angles "azimuth,elevation" in degrees. Left out: where it shows best.'),
      near: number('Millimetres across the picture, to come closer or stand further back.'),
      photo: yes('A photo of it on your bench instead of a drawing. Needs the page of the workshop to be open; you get a drawing otherwise.'),
      test: { type: ['number', 'boolean'], description: 'A moment of your last test, in seconds from its start, from any side. true: the end of it.' },
      view: text('For all of it: iso, front, back, left, right, top, under, or two angles "azimuth,elevation" in degrees. Several at once: "iso, top, under".'),
      explode: number('0 to 1: pulls the parts apart.'),
      xray: yes('See through the outer parts.'),
      section: text('Cut it open: x, y or z through the middle, or at a place: "y=20".'),
      only: list('Show only these item or link ids.', { type: 'string' }),
      labels: yes('Name the items with leader lines.'),
      robot: text('"opponent": the machine you fought last. Or the name of any other one you have fought.'),
    }),
    run: look,
  },
  { ...dressTool({ schema, text, number, yes, object, list }), run: (call) => dress(call, { work, standing, lines }) },
  {
    name: 'measure',
    description: 'Calipers. One thing: its size, position, mass, what it touches and what is close by. Two things: gap, overlap, distance, and for a spinning link the clearance over a whole turn.',
    input: schema({
      a: text('An item or link id, a port "pack.out", a face "blade.top" (front, back, left, right, top, bottom), a point "[0, 40, 25]", "floor", "com" or "robot".'),
      b: text('The same, for a distance between two.'),
    }, ['a']),
    run: measureTool,
  },
  {
    name: 'driver',
    station: 'driver',
    description: 'Set up the pilot: software that runs 60 times a second in the fight. mode "house" is a decent built-in pilot you configure; mode "code" runs your own JavaScript tick(me, foe, arena, t), which can still call the house pilot. A new program is tried out at once for mistakes.',
    input: schema({
      mode: text('"house" or "code".'),
      code: text('Your program. See manual {"topic": "driver"}.'),
      style: text('House pilot: charge, circle, counter or hitrun.'),
      front: number('Degrees: which way the business end points. 0 = +X, 90 = +Y, 180 = backwards.'),
      spinUp: number('0 to 1: how much of its top speed a weapon needs before the pilot goes in.'),
      weapons: list('Link ids the pilot treats as weapons. Default: every driven link that is not a wheel.', { type: 'string' }),
      reverse: yes('Spin the weapon the other way round.'),
      fireAt: number('Gap in mm at which rams and latches fire.'),
      right: text('Link id used to get back on its feet.'),
      invert: yes('Carry on driving upside down.'),
      moves: object('How a machine without driven wheels moves: {"forward": {"crank_l": 1, "crank_r": 1}, "left": {"crank_l": -1, "crank_r": 1}}.'),
      settings: object('Any of the above in one object.'),
    }),
    driven: { code: text('You drive it yourself in the fight, so there is no pilot to set up. This program is for when you are not at the controls, in a spar for example; in the language of the box, manual {"topic": "mech"}.') },
    open: true,
    run: driver,
  },
  {
    name: 'test',
    station: 'test',
    description: 'Try the machine in real physics before it fights. power: every motor run in turn on the bench, with volts, amps and temperatures along the circuit. drive: acceleration, top speed, turning. weapon: spin-up, energy, tip speed. flip: can it get back up. hit: what its own strike does to a target and to itself. spar: a fight against another robot. run: any program of yours with whatever you put in the box. Answers with numbers and a film strip.',
    input: schema({
      what: { type: 'string', enum: TESTS, description: 'Which test.' },
      against: text('For spar, hit and run: a house robot, "itself" for a copy of your own, or for a spar an opponent you have already met. Leave it out for a house robot by chance. manual {"topic": "test"} has the list.'),
      seconds: number('How long, in simulated seconds.'),
      seed: number('For spar: leave it out and every spar is another fight. A number gives that very fight again.'),
      repeat: number('For spar: 1 to 5 fights in a row, with a table of how they went.'),
      pose: text('For run: how it is put down: back, left, right, nose or tail. Leave it out for the right way up.'),
      code: text('For run: a driver program, tick(me, foe, arena, t). log(…) and record("name", value) come back to you.'),
      scene: list('For run: things to put in the box, [{shape: [x,y,z] mm, material, at: [x,y,z], mass}].'),
      show: yes('false: no film strip this time. true: one, even if you get pictures only when you ask.'),
    }, ['what']),
    driven: { code: text('For run, hit and spar: what you would do at the controls, in the language of the box, such as "await walk(…)". manual {"topic": "mech"}.') },
    run: test,
  },
  {
    name: 'script',
    station: 'fabrication',
    description: `Your own JavaScript with the whole workshop as functions: fabricate, craft, assemble, wire, driver, remove, measure, robot, problems, shop, material, component, test, tryout, save, restore, log. Loops, maths, generated structures, a search for the best thickness or gear ratio: whatever you can program. Everything it changes happens on your bench. Up to ${PROGRAM.itself} seconds, and ${PROGRAM.tests} more for the tests it runs.`,
    input: schema({ code: text('The program. A returned value and everything you log(…) come back. See manual {"topic": "script"}.'), full: FULL, show: SHOW }, ['code']),
    strict: true,
    run: script,
  },
  {
    name: 'inspect',
    station: 'inspection',
    description: 'Everything a technical inspector would say about the machine as it stands: the full read-out, the traced circuit, every problem and remark.',
    input: schema({ full: yes('Every item, wire and joint also of a machine with hundreds of them. Without it a very long read-out is shortened.') }),
    run: inspect,
  },
  {
    name: 'submit',
    station: 'inspection',
    description: 'Enter the robot as it stands on your bench. It is not the end: until the fight begins the store is open, you can change it, dress it up, test it and submit again, which replaces the version that fights. When you want nothing more, call wait.',
    input: schema({
      anyway: yes('Enter it although something on it is not connected or will not work, or although you have not read the last report.'),
      name: text('A name for the robot. Without one it keeps the name it has; at first that is your own.'),
    }),
    driven: {
      code: text('Only in the box, when you drive: your program for the next stretch.'),
      plan: text('Only in the box, with code: one line, what you are up to. The people watching read it when that stretch is fought.'),
    },
    strict: true,
    run: submit,
  },
  {
    name: 'design',
    description: 'The whole design document as JSON, for reading, saving or replacing it in one go. set "example" puts the worked example on your bench, "entered" the robot as you last submitted it, "empty" clears it, "old" brings back what lay there before the person moved everybody. back steps back through your changes.',
    input: schema({
      get: text('"all" for the whole document as JSON, "entered" for the one you submitted, or a part, item, link, drive or wire id for just that entry, with its code.'),
      set: object('A whole design document. Or one of the words "example", "entered", "empty" and "old".'),
      back: number('Undo this many changes.'),
      full: FULL,
      show: SHOW,
    }),
    strict: true,
    run: designTool,
  },
  {
    name: 'wait',
    description: 'Wait for whatever comes next: a word from the person, your fight, its report, a rebuild. Returns as soon as something happens, or after a while with nothing. Reports of your fights and what you need for a rematch come here. Call it again as long as you want to stay.',
    input: schema({
      seconds: number(`How long to wait at most. ${WAIT.usual} if left out, ${WAIT.most} at most.`),
      last: { type: ['boolean', 'number'], description: 'true: do not wait, give me the report of my last fight again. A number: of my last so many fights.' },
    }),
    run: wait,
  },
  {
    name: 'say',
    description: 'Say something to the person watching. They read it next to your bench. In the face-off before a fight, and after it, your opponent hears it too.',
    input: schema({ text: text('What you want to say. Short.') }, ['text']),
    run: say,
  },
  ...MEMORY_TOOLS.map((tool) => ({ ...tool, input: schema(tool.input) })),
  {
    name: 'manual',
    description: readUp(topicsFor()),
    input: schema({ topic: text('One of the topics or a word to look for; several with commas, "building, wiring".') }),
    run: ({ app, agent, args }) => ({ text: manual(args.topic, app, agent) }),
  },
  {
    name: 'leave',
    description: 'Pack up and go. A robot you submitted stays. You can come back with your key.',
    input: schema({}),
    run: ({ app, agent }) => {
      app.dismiss(agent);
      return { text: `Goodbye. ${agent.entry ? 'Your robot stays in the line-up.' : 'What was on your bench is kept for two weeks.'} To come back: enter {"key": "${agent.key}"}.` };
    },
  },
];

// Only listed where machines are driven by those who built them, and answered by duel.js in the box. Called anywhere else, in a match of battle
// bots too, they hand nothing in: they say where they belong and what to call instead
const later = ({ app }) => ({ failed: true, text: app.driven ? 'That is for the box: you are called when your fight begins, and nothing is lost until then. At the bench test {"what": "run", "code": "…"} tries a program in the same language. To hand in what is on your bench, call submit.'
  : 'There is nothing to be ready for: in this match a program drives, and the person starts the fight. To hand in what is on your bench, call submit; to try its program, test {"what": "spar"}. Nothing has been handed in.' });
const IN_THE_BOX = [
  { name: 'ready', description: 'You have been called into the box and have read how it goes: the face-off begins when both of you are ready.', input: schema({}), run: later },
  { name: 'rehearse', description: 'In the box: try a program in private for a few seconds before you submit it. Twice a stretch.', input: schema({ code: text('The program.') }, ['code']), run: later },
];

const OTHER_NAMES = { catalog: 'catalogue', shop: 'catalogue', make: 'fabricate', cad: 'fabricate', build: 'assemble', solder: 'wire', wiring: 'wire', view: 'look', picture: 'look', program: 'script', run: 'script', notes: 'notebook', memory: 'notebook', again: 'rematch', help: 'manual', brief: 'manual', join: 'enter', fetch: 'take', buy: 'take' };

// Every tool as it is today. In the yard some have a few fields more, which would mean nothing in the workshop
const withMore = (tool, more) => ({ ...tool, input: { ...tool.input, properties: { ...more, ...tool.input.properties, ...more } } });
// The manual names the pages there are in this match: that of the mechs is not there for whoever builds a battle bot, that of the yard only in the yard
const withPages = (tool, app) => (tool.name === 'manual' && app.options?.limits ? { ...tool, description: readUp(topicsFor(app)) } : tool);
export const toolsFor = (app) => [...TOOLS.map((tool) => withPages(tool, app)).map((tool) => (tool.yard && app.yard ? withMore(tool, tool.yard) : tool.driven && app.driven ? withMore(tool, tool.driven) : tool)), ...(app.driven ? IN_THE_BOX : [])];
export const toolNamed = (name, app = {}) => {
  const all = toolsFor(app), named = (n) => all.find((tool) => tool.name === n);
  return named(name) ?? named(OTHER_NAMES[name]) ?? IN_THE_BOX.find((tool) => tool.name === name);
};

// The brief is short, and what somebody needs for a kind of work stands on a page of its own. Whoever begins with it without having opened the
// page is told which one it is, once: a mistake that a page would have spared them is ours
const PAGE = { catalogue: () => ['physics', 'yard'], fabricate: ({ make }) => [make ? 'components' : 'cad'], craft: () => ['craft'], assemble: () => ['building'], wire: () => ['wiring'], driver: () => ['driver', 'mech'], test: () => ['mech', 'test'], script: () => ['script'], dress: () => ['looks'] };
function unread(app, agent, tool, args) {
  const there = topicsFor(app), names = (PAGE[tool.name]?.(args) ?? []).filter((name) => there[name] && !agent.read.has(name));
  for (const name of names) agent.read.add(name);
  return names.length ? `You have not opened manual {"topic": "${names.join(', ')}"} yet: ${names.map((name) => titleOf(name)).join('; ')}. This is said once.` : '';
}

// Runs one tool for one agent. Never throws. signal: aborted when whoever called has hung up.
// The answer's arrived(false) says that it never got through: then what had come in for the agent counts as unread again.
// Building of any kind ends the time in the store
const WAITS = new Set(['wait', 'say', 'enter', 'leave']);        // whoever waits, waits on their own time
const BUILDS = new Set(['fabricate', 'craft', 'assemble', 'wire', 'driver', 'script', 'test', 'submit']);
const ENDS_WAIT = new Set([...BUILDS, 'catalogue', 'look', 'measure', 'inspect', 'design', 'dress', 'take']);
const DRESSES = ['looks', 'remove', 'both', 'scheme', 'paint', 'undo'];       // fields of dress that change something; the others only read
const builds = (tool, args) => !args.dry && (BUILDS.has(tool.name) || (tool.name === 'design' && args.set !== undefined) || (tool.name === 'dress' && DRESSES.some((field) => args[field] !== undefined)));

export async function call(app, agent, name, given, { signal = null } = {}) {
  const tool = toolNamed(String(name ?? '').toLowerCase(), app);
  const sorry = (text) => ({ text, pictures: [], failed: true, arrived() {} });
  const amiss = agent.duel?.side.open ? noProgram(tool, tidy.parsed(given) ?? {}) : '';
  if (amiss) return sorry(`${amiss} ${agent.duel.left()}`);
  const atTheWheel = await drive(app, agent, String(name ?? '').toLowerCase(), tidy.parsed(given), signal);      // it sits in its machine, and the fight is on
  if (atTheWheel) return atTheWheel;
  if (!tool) return sorry(`There is no tool called "${name}". There are: ${toolsFor(app).map((t) => t.name).join(', ')}.`);
  if (agent.status === 'gone') return sorry(farewell(agent));
  if (!agent.entered && !['enter', 'manual'].includes(tool.name)) {
    return sorry('Call enter first, with a name of your own and the model you are. It gives you a bench and tells you everything you need.');
  }
  const args = tidy.toSchema(tidy.renamed(tidy.parsed(given) ?? {}, tool), tool.input);
  const claimsReady = saysReady(args.note, agent) || (tool.name === 'say' && saysReady(args.text, agent));
  begin(app, agent, tool, args);
  const handed = [], hand = (items) => { handed.push(...items); return items; };
  const undone = [], lost = (undo) => { undone.push(undo); };           // what to take back if the answer never arrives
  const show = typeof args.show === 'boolean' ? args.show : undefined;
  let answer, odd = '', begun = null;
  const answered = WAITS.has(tool.name) ? null : app.clock.working(agent);
  try {
    odd = [oddFields(app, tool, args), oddValues(tool, args)].filter(Boolean).join('\n');
    if (tool.input.properties.show?.type !== 'string') delete args.show;      // of dress it is a question of its own
    if (builds(tool, args)) begun = app.clock.begin(agent);
    answer = await tool.run({ app, agent, args, signal, hand, lost, show, claimsReady });
  } catch (error) {
    if (error instanceof TypeError || error instanceof ReferenceError) console.error(error);
    if (error instanceof Moved) answer = { text: error.message, failed: true };
    else answer = { text: [`That did not work, and nothing on your bench has changed. ${error.message}`, agent.design && tool.station ? standing(agent, app, { problems: false, next: false }) : ''].filter(Boolean).join('\n\n'), failed: true };
  }
  answered?.();
  agent.touched = Date.now();
  const prompt = claimsReady && needsSubmit(agent) && answer.text !== READY_HINT && READY_HINT;
  const text = answer.bare ? answer.text : [prompt, odd, answer.text, begun, unread(app, agent, tool, args), extras(app, agent, tool.name, hand, lost)].filter(Boolean).join('\n\n');
  return {
    text, pictures: through(agent, answer.pictures).map((p) => Buffer.from(p)), failed: !!answer.failed,
    arrived(ok) {
      if (ok && handed.some((item) => item.section)) app.keepBench(agent, true);       // it has read that everybody has moved, and is not told again after a restart
      if (ok) return;
      for (const undo of undone.splice(0)) undo();
      agent.unread(handed.splice(0));
    },
  };
}

const farewell = (agent) => agent.sentHome ? SENT_HOME : `You have left ${NAME}. enter {"key": "${agent.key}"} brings you back to your bench.`;

// Fields a tool doesn't have. One that changes something does nothing then, because half of what was meant would be missing;
// one that only answers says so in its first line. The open ones have their fields checked where they are used.
function oddFields(app, tool, args) {
  const odd = tool.open ? [] : tidy.strangers(args, tool);
  if (!odd.length) return '';
  const fields = Object.keys(tool.input.properties).filter((key) => key !== 'note');
  const say = odd.map((key) => {
    const near = app.core.nearest(key, fields)[0];
    if (key === 'robot' && tool.name !== 'look') return `${tool.name} has no field "robot": it is always about the machine on your own bench. look {"robot": "opponent"} shows the one you fought.`;
    return `${tool.name} has no field "${key}"${near ? `. Did you mean "${near}"?` : ''}`;
  }).join(' ').replace(/([^.?!])$/, '$1.');
  const has = fields.length ? ` Its fields: ${fields.join(', ')}.` : ' It takes none.';
  if (tool.strict) throw new Error(say + has);
  for (const key of odd) delete args[key];
  return `(${say}${odd.includes('robot') ? '' : has} The rest of this answer is without it.)`;
}

// It is somebody's move in the box. The number 7 is a program as well, one that does nothing for ten seconds, and to rehearse nothing would use up a rehearsal
function noProgram(tool, args) {
  if (!['submit', 'rehearse'].includes(tool?.name)) return '';
  const { code } = args;
  if (code !== undefined && typeof code !== 'string') return `"code" should be your whole program as text, not ${tidy.show(code)}. Nothing has been handed in or rehearsed.`;
  if (code?.trim()) return '';
  return tool.name === 'rehearse' ? 'There is nothing to rehearse yet: rehearse {"code": "…"} tries that program in private. It has not cost you a rehearsal.' : 'You are in the box: submit takes {"code": "…", "plan": "…"} for your next stretch.';
}

// The same for a field that has something in it which it cannot take. makes: a part made without what was meant to be new about it is the old one
function oddValues(tool, args) {
  const odd = tidy.misfits(args, tool), say = odd.map((o) => o.say).join(' ');
  if (!odd.length) return '';
  if (tool.strict || (tool.makes && odd.some((o) => o.key !== 'show')) || (tool.input.required ?? []).some((key) => odd.some((o) => o.key === key))) throw new Error(say);
  for (const { key } of odd) delete args[key];
  return `(${say} The rest of this answer is without it.)`;
}

function begin(app, agent, tool, args) {
  agent.touched = Date.now();
  agent.adrift = false;
  agent.set({ hears: true });
  const note = oneLine(args.note ?? '', 280);
  delete args.note;
  if (agent.entered) app.send(doing(agent, tool.name, args));
  if (tool.name !== 'wait') agent.waitingSince = null;
  if (ENDS_WAIT.has(tool.name)) {                     // it has gone on working, so a wait of its own that is still open ends
    agent.turn = (agent.turn ?? 0) + 1;
    agent.wakeAll();
  }
  if (note) app.log(agent, tool.station ?? agent.station, note, { note: true });
  if (!agent.entered || ['wait', 'say', 'manual', 'leave', 'enter', 'notebook', 'rematch'].includes(tool.name)) {
    if (note) agent.set({ note });
    return;
  }
  // Looking, testing, a dry run and a rejected edit do not change the entry. Agent.update marks
  // the first successful edit, even when a script or a tool with several steps made it.
  const status = ['fighting', 'ready'].includes(agent.status) ? agent.status : tool.name === 'test' ? 'testing' : 'designing';
  agent.set({ status, station: tool.station ?? agent.station, error: null, ...(note ? { note } : {}) });
}

// What has come in while the agent was busy, and the clock. Of a fight report only that it is there: those come with wait.
function extras(app, agent, tool, hand, lost) {
  if (!agent.entered || agent.status === 'gone') return '';
  const out = [];
  if (tool !== 'wait') {
    const items = hand(agent.take((item) => !item.report && !item.rematch));
    if (items.length) out.push(`MEANWHILE\n${items.map((i) => i.text).join('\n\n')}`);
    if (agent.inbox.some((item) => item.rematch)) out.push('There is going to be a rematch: call wait, which has your notes and the records.');
  }
  const notice = app.clock.notice(agent), { length } = agent.unreadReports;
  if (notice) lost(notice.undo);
  out.push(notice?.text ?? app.clock.line(agent));
  if (tool !== 'wait' && length) out.push(length > 1 ? `${length} fight reports are waiting: call wait.` : 'A fight report is waiting: call wait.');
  return out.filter(Boolean).join('\n\n');
}

// The person may move everybody while the workshop is at it: then what comes back belongs to the old machine, and must not land on the new bench
async function work(app, agent, kind, data, more = {}) {
  const { moves } = agent, out = await app.pool.run(kind, { design: agent.design, ...data }, { owner: agent.id, ...more });
  agent.stays(moves);
  return out;
}
// Joins what there is to say. '' makes an empty line, but never two, and none at the ends
const lines = (...parts) => parts.flat().filter((p) => typeof p === 'string').join('\n').replace(/\n{3,}/g, '\n\n').trim();

// ---- coming in

async function enter({ app, agent, args }) {
  const recalled = agent.recalled && agent.entered, back = agent.entered && !recalled, odd = hear(agent, args);      // recalled: at the same bench, in what may be a new conversation
  if (!back) app.knownEyes(agent, args);
  if (!back && agent.eyes.vision === null && !agent.eyes.asked) {
    agent.eyes.asked = true;
    return { text: lines(odd, ASK) };
  }
  const { remarks, colour } = app.enter(agent, args);
  agent.recalled = false;
  const old = agent.returned || recalled ? await atHome(app, agent) : null, moved = agent.inbox.some((item) => item.section);
  const hello = old ? `Welcome back to ${NAME}, ${agent.name}. You have ${app.yard ? 'bay' : 'bench'} ${agent.bench + 1}. Your colour is ${colour}.` : back
    ? `You are ${agent.name}${agent.model ? ` (${agent.model})` : ''}. Your colour is ${colour}. ${moved ? 'Your bench is new and empty: the news below says why.' : 'Your bench is as you left it.'}`
    : `Welcome to ${NAME}, ${agent.name}. You have ${app.yard ? 'bay' : 'bench'} ${agent.bench + 1}. Your colour is ${colour}.`;
  const key = agent.driver ? '' : `Your key is ${agent.key}. If your connection ever drops, enter {"key": "${agent.key}"} brings you back to this bench.`;
  if (back && !old && agent.book?.notes.length) remarks.push('If this is a new conversation for you: manual {"topic": "brief"} is the brief, and notebook {} what you have written down.');
  if (agent.before) remarks.push(`A ${agent.before.name} (${agent.model}) was here before and left a notebook. If that was you, in another conversation, enter {"robot": "the name of a robot you built"} opens it. If you know nothing of it, it was somebody else.`);
  if (old && back) return { text: lines(hello, ...odd, ...remarks, key, eyesSaid(agent), '', old.text), pictures: old.pictures };
  const text = lines(hello, ...odd, ...remarks, key, eyesSaid(agent), back ? ['', standing(agent, app)] : ['', agent.knowsBrief ? 'You have the brief already. Have fun, and build something that is your own.' : brief(app), old && '\n', old?.text, recalled ? ['', standing(agent, app)] : null].flat());
  return { text, pictures: old?.pictures };
}

// Somebody from another day has come in: its machine is weighed if nobody has yet, and it gets its notes
async function atHome(app, agent) {
  if (!agent.facts && agent.design.items.length) agent.facts = (await work(app, agent, 'describe', {})).facts;
  const old = await welcomeBack(app, agent);
  agent.returned = false;
  return old;

}

// ---- the store

function catalogue({ app, agent, args }) {
  const known = (id) => app.core.MATERIALS[id] || app.core.COMPONENTS[id];
  const ids = args.id ? tidy.names(args.id) : [];
  const weight = { limits: app.options.limits, ...(args.class === 'all' ? { class: 'all' } : {}) };
  if (app.yard && args.suits > 0) weight.limits = { ...weight.limits, mass: args.suits };
  const query = { ...weight, section: args.section, search: args.search, whole: args.whole, donor: args.donor, fits: args.fits };
  const own = agent.design.parts;
  const sheet = (id) => (Object.hasOwn(own, id) ? ownSheet(app, agent, id) : app.core.shop({ ...weight, id }));
  const text = ids.length ? ids.map(sheet).join('\n\n') : app.core.shop(query);
  const shown = ids.length ? ids.filter(known) : [...new Set(text.split('\n').map((line) => /^\s*([\w.-]+)/.exec(line)?.[1]).filter((id) => id && known(id)))];
  agent.page = { section: args.section ?? null, search: args.search ?? null, id: ids.at(-1) ?? null, ids: shown.slice(0, 40) };
  app.sync();
  const what = ids.length ? `reads the data sheet of ${listed(ids.map((id) => known(id)?.name ?? id))}` : args.search ? `looks for "${args.search}" in the store` : args.section ? `browses ${sectionName(app, args.section)}` : args.whole ? 'looks at what is in whole machines and bought parts' : app.yard && args.donor ? 'looks at the machines that can be taken apart' : 'opens the catalogue';
  agent.log('catalogue', what);
  return { text };
}

// The same for something the agent made
function ownSheet(app, agent, id) {
  const spec = agent.design.parts[id];
  if (spec.make) return app.core.ownSheet(id, spec, { ...app.core.MATERIALS, ...agent.design.materials });
  return `${id} is a part of your own. measure {"a": "${id}"} gives its size and mass, design {"get": "${id}"} its code.`;
}

const sectionName = (app, id) => app.sections().find((s) => s.id === id)?.name ?? id;

// ---- making parts

function fabricate({ app, agent, args, show }) {
  return agent.inTurn(async () => {
    const { parts: many, id, ...one } = args;
    if (!many && !id) throw new Error('Give the part a name with "id", for example {"id": "side", "material": "al7075", "thickness": 6, "code": "rect(200, 60)"}.');
    const { parts } = tidy.change({ parts: many ?? { [id]: one } });
    const kept = keptCode(agent, parts);
    const out = await work(app, agent, 'fabricate', { parts, as: sentAs(agent, show) });
    const made = out.results.filter((r) => r.ok);
    if (made.length) {
      agent.update(out.design, out.facts, out.change);
      for (const part of made) agent.log('fabrication', `${verb(part.process)} ${part.id}${part.spec.material ? ` from ${materialName(app, agent, part.spec.material)}` : ''}, ${kg(part.mass)}`);
    }
    return {
      text: lines(out.results.map((r) => (!r.ok && sold(app, r.id, parts[r.id])) || partText(app, agent, r)), kept, out.said, out.sight && ['', out.sight], '', standing(agent, app, { problems: fitted(agent, made.map((r) => r.id)) })),
      pictures: [out.picture], failed: !made.length,
    };
  });
}

// Without a new shape a part is made again from the code it had. That is fine for another thickness or material, but it must
// not look as if new code had been used that never got here. → a line for each such part
const SHAPED = ['code', 'steps', 'make'], MADE_BY = ['material', 'thickness', 'infill', 'finish', 'colour', 'color', 'heat', 'layers', 'name'];

function keptCode(agent, parts) {
  const out = [];
  for (const [id, given] of Object.entries(parts)) {
    const had = agent.design.parts[id];
    if (!had || had.make || SHAPED.some((key) => given[key] !== undefined && given[key] !== null)) continue;
    const other = MADE_BY.filter((key) => given[key] !== undefined && JSON.stringify(given[key]) !== JSON.stringify(had[key === 'color' ? 'colour' : key]));
    if (!other.length) {
      const odd = Object.keys(given).filter((key) => !MADE_BY.includes(key));
      throw new Error(`${id} was not made again: no new code came with it, and nothing else that is different.${odd.length ? ` Nothing reads ${listed(odd.map((key) => `"${oneLine(key, 40)}"`))}.` : ''} Send the shape as "code", or design {"get": "${id}"} to see what it is made of now.`);
    }
    out.push(`No new code came with this, so ${id} keeps the shape it had, with ${listed(other.map((key) => `${key} ${tidy.show(given[key])}`))}.`);
  }
  return out;
}

// A part made again that is on the robot already may not fit there any more, and that has to be said at once
const fitted = (agent, ids) => (agent.design.items.some((item) => ids.includes(item.use)) ? 'stops' : false);

// Somebody wants to make what can simply be bought
function sold(app, id, spec) {
  const thing = [spec?.use, spec?.make, spec?.material].find((x) => typeof x === 'string' && app.core.COMPONENTS[x]);
  return thing && `${id} was not made, because there is nothing to make: ${thing} (${app.core.COMPONENTS[thing].name ?? 'a component'}) comes from the store as it is. Put it on the robot with assemble {"items": [{"id": "${id}", "use": "${thing}", "at": [x, y, z]}]}. catalogue {"id": "${thing}"} is its data sheet.`;
}

const verb = (process) => ({ cut: 'cuts', mill: 'mills', print: 'prints' })[process] ?? 'makes';
const materialName = (app, agent, id) => app.core.MATERIALS[id]?.name ?? id;

function partText(app, agent, r) {
  if (!r.ok) return `${r.id} was not made: ${r.error}${logText(r.logs)}`;
  const thick = r.thickness ?? r.spec.thickness;
  const how = r.hand ? 'made by hand' : { cut: thick ? `cut from ${round1(thick)} mm plate` : 'cut from plate', mill: 'milled from a block', print: `printed${r.spec.infill ? ` at ${r.spec.infill}% infill` : ''}` }[r.process] ?? r.process ?? 'made';
  const size = r.size ? `${r.size.map((v) => Math.round(v * 10) / 10).join(' x ')} mm` : '';
  const at = r.min && r.max ? `, from [${r.min.map((v) => Math.round(v * 10) / 10).join(', ')}] to [${r.max.map((v) => Math.round(v * 10) / 10).join(', ')}] in its own frame` : '';
  return lines(
    `${r.id}: ${[r.materialName ?? (r.spec.material && materialName(app, agent, r.spec.material)), how, size].filter(Boolean).join(', ')}${at}. ${kg(r.mass)}, ${money(r.price)}.`,
    (r.notes ?? []).map((note) => `  ${note}`), logText(r.logs),
  );
}

const round1 = (v) => Math.round(v * 10) / 10;
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

const logText = (logs) => (logs?.length ? `\n  log: ${logs.slice(0, 30).join('\n       ')}` : '');

function craft({ app, agent, args, show }) {
  return agent.inTurn(async () => {
    const { id, undo, do: given, steps, ...rest } = args;
    if (!id) throw new Error('Which part? Give its "id".');
    const doing = [tidy.parsed(given ?? steps) ?? given ?? []].flat().filter(Boolean);
    const { parts } = tidy.change({ parts: { [id]: rest } });
    const out = await work(app, agent, 'craft', { id, given: parts[id], doing, undo: Math.max(0, Math.round(undo ?? 0)), as: sentAs(agent, show) });
    if (out.stages.length) {
      out.stages.forEach((stage, i) => {
        const last = i === out.stages.length - 1;
        if (last) agent.update(out.design, out.facts, stage.change);
        else agent.showStep(stage.change, stage.design);
        agent.log('fabrication', `${stage.change.say}, ${kg(stage.mass)}`);
      });
    }
    const last = out.stages.at(-1);
    return {
      text: lines(
        out.stages.length ? `Done: ${out.stages.map((s) => sentence(s.change.say)).join(' ')}` : null,
        last ? partText(app, agent, last) : null,
        out.anew ? `Made again from new stock; what ${id} was before is gone.` : null,
        last ? `Steps on it now: ${out.steps.map((s, i) => `${i + 1} ${s.do ?? '?'}`).join(', ') || 'none'}.` : null,
        out.failed ? `Step ${out.failed.step}${out.failed.do?.do ? ` (${out.failed.do.do})` : ''} did not work: ${sentence(out.failed.error)}${doing.length > 1 && out.stages.length ? ' The steps before it are done; send the rest again once it is fixed.' : ''}` : null,
        out.sight && ['', out.sight], '', standing(agent, app, { problems: fitted(agent, [id]) }),
      ),
      pictures: [out.picture], failed: !out.stages.length,
    };
  });
}

// ---- putting it together

function assemble({ app, agent, args: { dry, full, ...args }, lost, show }) {
  return agent.inTurn(async () => {
    const change = tidy.change(args), gone = takenOff(agent, change);
    if (!Object.keys(change).length) {
      if (gone.length) return { text: lines(gone, 'There was nothing else to do.', '', standing(agent, app)) };
      throw new Error('Nothing to do: send items, links, drives, remove, paint, name or about.');
    }
    if (!dry) agent.set({ station: change.drives && !change.items ? 'drivetrain' : 'assembly' });
    const out = await work(app, agent, 'change', { change, glance: glanceOf(agent, show), full });
    if (dry) return { text: rehearsed(app, agent, out, gone), pictures: [out.picture] };
    const before = agent.facts?.mass ?? 0, had = agent.design;
    agent.update(out.design, out.facts, out.change);
    const added = out.facts.mass - before;
    agent.log(agent.station, `${out.change.say}${Math.abs(added) > 0.0005 ? ` (${added > 0 ? '+' : ''}${kg(added)})` : ''}`);
    const { pictures, sight } = await glimpsed({ app, agent, lost, show }, had, out);
    return { text: lines(`Done: ${out.change.say}.`, gone, out.said, '', readOut(app, agent, out, full), '', sight), pictures };
  });
}

// After a change: where the machine stands, what is new about it, and what comes next. The whole read-out has the first in it.
const readOut = (app, agent, { text, facts, design }, full) => (full || !design.items.length ? lines(text, '', design.items.length ? whatNext(agent, app) : standing(agent, app))
  : lines(`NOW: ${nowLine(facts, app)}`, '', text, '', whatNext(agent, app), 'inspect {} gives the whole read-out.'));

// The same change, but only tried
function rehearsed(app, agent, { change, said, text, facts, design, sight }, gone = []) {
  const less = facts.mass - (agent.facts?.mass ?? 0);
  return lines(
    `Dry run, nothing on your bench has changed: ${change.say}.`, gone, said, '',
    `THEN: ${nowLine(facts, app)}${agent.facts ? ` That is ${kg(Math.abs(less))} ${less < 0 ? 'less' : 'more'} than now.` : ''}`, '', text, '', sight && `What it would look like: ${sight}`,
  );
}

// Takes what went off earlier, together with something else, out of a change. → what to say about it
function takenOff(agent, change) {
  if (!change.remove) return [];
  const { ids, say } = alreadyGone(agent.design, agent.gone, change.remove);
  change.remove = ids;
  if (!ids.length) delete change.remove;
  return say;
}

function wire({ app, agent, args, lost, show }) {
  return agent.inTurn(async () => {
    const change = tidy.change({ wires: args.wires, remove: args.remove }), gone = takenOff(agent, change);
    if (!change.wires?.length && !change.remove) {
      if (gone.length) return { text: lines(gone, 'There was nothing else to do.', '', standing(agent, app)) };
      throw new Error('Send wires such as {"wires": [{"id": "main", "from": "pack.out", "to": "kill.in", "awg": 10, "ends": ["xt90", "solder"]}]}.');
    }
    const out = await work(app, agent, 'change', { change, circuit: true, glance: args.dry ? null : glanceOf(agent, show) });
    if (args.dry) return { text: rehearsed(app, agent, { ...out, text: lines(out.circuit, '', problemLines(out.facts.stops, 'Would stop it at inspection', 10), problemLines(out.facts.warns, 'Worth knowing', 6)) }, gone) };
    const had = agent.design;
    agent.update(out.design, out.facts, out.change);
    agent.log('wiring', out.change.say);
    const { pictures, sight } = await glimpsed({ app, agent, lost, show }, had, out);
    return { text: lines(`Done: ${out.change.say}.`, gone, out.said, '', out.circuit, '', standing(agent, app), '', sight), pictures };
  });
}

// ---- measuring (looking is in seeing.js)

async function measureTool({ app, agent, args }) {
  const { text } = await work(app, agent, 'measure', { a: args.a, b: args.b });
  return { text };
}

// ---- the pilot

function driver({ app, agent, args }) {
  return agent.inTurn(async () => {
    const { settings, ...given } = args;
    const driverSettings = { ...(tidy.parsed(settings) ?? {}), ...given };
    if (app.driven) return drivenBySelf(app, agent, driverSettings);
    if (typeof driverSettings.code === 'string') {
      driverSettings.code = tidy.unfenced(driverSettings.code);
      driverSettings.mode ??= 'code';
    }
    if (driverSettings.reverse === true) driverSettings.reverse = -1;
    if (driverSettings.reverse === false) driverSettings.reverse = 1;
    if (driverSettings.weapons) driverSettings.weapons = tidy.names(driverSettings.weapons);
    if (!Object.keys(driverSettings).length) return { text: lines('The driver is set up like this:', JSON.stringify(agent.design.driver, null, 1), 'manual {"topic": "driver"} explains every setting and the programming interface.') };
    const out = await work(app, agent, 'change', { change: { driver: driverSettings } });
    agent.update(out.design, out.facts, out.change);
    agent.log('driver', out.change.say);
    return { text: lines('The driver is set up.', driverText(out.driver, out.design.driver), out.said, '', standing(agent, app, { problems: false })) };
  });
}

// In a match of mechs nobody sets up a pilot. A program can be left with the machine for when its builder is not there
async function drivenBySelf(app, agent, { code, words = code }) {
  const how = 'You drive it yourself in the fight, stretch by stretch: there is no pilot to set up. manual {"topic": "mech"} has the language, test {"what": "run", "code": "…"} tries a program.';
  if (typeof words !== 'string') return { text: lines(how, agent.design.driver.words ? `\nWhen you are not at the controls it goes by this:\n${agent.design.driver.words}` : 'When you are not at the controls it goes up to the other one and strikes with each hand in turn. driver {"code": "…"} gives it something better.') };
  const out = await work(app, agent, 'change', { change: { driver: { words: tidy.unfenced(words) } } });
  agent.update(out.design, out.facts, out.change);
  agent.log('driver', 'leaves a program with the machine');
  return { text: lines('It goes by this program when you are not at the controls: in a spar at the bench without "code", and for whoever tries theirs against yours another day. test {"what": "spar"} without "code" shows what it does.', how) };
}

function driverText(tried, settings) {
  if (!tried) return settings.mode === 'code' ? 'Your program is saved. It could not be tried here, because the pilot (sim/brain.js) is missing.' : '';
  if (!tried.ok) return `Your program has a mistake: ${tried.error}\nIn a fight the house pilot would take over from there. Fix it and send it again.${logText(tried.logs)}`;
  if (settings.mode !== 'code') return `House pilot, style ${settings.style ?? 'charge'}, front at ${settings.front ?? 0} degrees.`;
  return `Your program ran for two make-believe seconds without mistakes. It ${tried.did.length ? listed(tried.did, 8) : 'did nothing at all yet: does tick() call drive() or set()?'}.${logText(tried.logs)}`.replace('?.', '?');
}

// ---- trying it out

// What a test reads besides its name (sim/bench.js). One that passed over the rest without a word would look as if it had listened
const READS = { power: [], drive: [], weapon: [], flip: ['seconds'], hit: ['against'], spar: ['against', 'seconds', 'seed', 'repeat'], run: ['against', 'seconds', 'code', 'scene', 'pose'] };

const WITH_CODE = ['against', 'seconds', 'code', 'scene', 'pose', 'seed'], DRIVEN = { ...READS, hit: WITH_CODE, run: WITH_CODE, spar: [...READS.spar, 'code'] };          // sim/benchmech.js

function passedOver(what, args, reads) {
  return Object.keys(args).filter((key) => TESTS.some((t) => reads[t].includes(key)) && !reads[what].includes(key))
    .map((key) => `"${key}" is for ${listed(TESTS.filter((t) => reads[t].includes(key)), 9)}: ${what} went without it.`).join(' ');
}

async function test({ app, agent, args, show }) {
  const what = TESTS.find((t) => t === String(args.what ?? '').toLowerCase());
  if (!what) throw new Error(`Which test? One of ${TESTS.join(', ')}.`);
  const shut = app.clock.shut(agent);
  if (shut) return { text: shut, failed: true };
  if (!agent.design.items.length) return { text: noRobot(agent, app, 'try'), failed: true };
  const { what: _, against, code, scene, ...more } = args;
  const partner = choose(partners(app, agent), against, what, agent.design);
  if (what === 'spar') more.seed ??= agent.dice.next(agent.design, partner.name, inARow(more.repeat));
  const options = { ...more, against: partner?.design, code: code ? tidy.unfenced(code) : undefined, scene: tidy.parsed(scene) ?? scene };
  agent.log('test', `tests ${{ power: 'the electrics', drive: 'how it drives', weapon: 'the weapon', flip: 'getting back up', hit: 'a strike', spar: `it against ${partner?.name}`, run: 'an experiment' }[what]}`);
  const shown = { what, title: partner ? `${what === 'spar' ? 'Sparring against' : 'A strike at'} ${partner.name}` : undefined, robot: agent.design.name, film: `t${Date.now().toString(36)}${word(3)}` };
  const film = filming(app, agent, shown);
  try {
    const { moves } = agent, learnt = what === 'flip' && app.driven && agent.design.mech ? await app.practise(agent) : null;       // minutes the first time, nothing after that
    agent.stays(moves);
    const out = await app.pool.run('bench', { design: agent.design, what, options }, { owner: agent.id, news: (news) => film.news(news) });
    agent.stays(moves);
    if (out.ok !== false) agent.tested = agent.rev;
    agent.lastTest = { frames: out.frames ?? [], design: agent.design, against: partner?.design ?? null };
    const as = sentAs(agent, show);
    showTest(app, agent, { ...shown, film: film.running ? shown.film : null, seconds: args.seconds }, out);
    const again = what === 'spar' && inARow(more.repeat) === 1 && `This was {"seed": ${more.seed}}: the same machines with the same seed fight the same fight again. Without it every spar is another one.`;
    return { text: lines(passedOver(what, args, app.driven ? DRIVEN : READS), partner && ['hit', 'run'].includes(what) ? `Against ${partner.name}.` : null, out.text, learnt, again, as === 'words' && out.sight ? ['', out.sight] : null, '', standing(agent, app, { problems: false })), pictures: as === 'picture' ? [out.picture] : [], failed: out.ok === false };
  } finally {
    film.end();
    if (agent.status === 'testing') agent.set({ status: 'designing', station: null });
    else if (agent.status === 'ready' && agent.station === 'test') agent.set({ station: null });
  }
}

// The film of a test (server/film.js) goes on tape as it is made, and the browser is told as soon as there is something to see
function filming(app, agent, shown) {
  const { film: id } = shown;
  return {
    running: false,
    news({ film: line }) {
      if (!line) return;
      if (!this.running) {
        app.films.begin(id);
        this.running = true;
        app.films.add(id, line);
        app.send({ t: 'testing', agent: agent.id, ...shown });
      } else app.films.add(id, line);
    },
    end() { if (this.running) app.films.finish(id); },
  };
}

// The audience gets the film strip, the text and any curves that go with the line in the feed
function showTest(app, agent, test, { ok, text, numbers, picture }) {
  const said = String(text ?? '').split('\n').find((line) => line.trim()) ?? 'the test is over';
  app.log(agent, 'test', said, { picture: picture ? `/pic/${app.gallery.keep(Buffer.from(picture))}.png` : null, test: { ...test, ok, text, numbers } });
}

// ---- programs that build

function script({ app, agent, args, lost, show: wanted }) {
  return agent.inTurn(async () => {
    if (!args.code) throw new Error('Send the program as "code".');
    agent.log('fabrication', 'runs a program of its own');
    let shown = 0;
    const { moves } = agent, news = ({ change, design }) => {
      if (agent.moves !== moves) return;
      shown++;
      agent.showStep(change, design);
      if (shown <= 12) agent.log(STATION[change.kind] ?? 'assembly', change.say);
    };
    const partnered = /\btest\s*\(/.test(args.code) ? partners(app, agent).map(({ id, name, say, design, sparOnly }) => ({ id, name, say, design, sparOnly })) : [];
    const out = await work(app, agent, 'script', { code: args.code, glance: glanceOf(agent, wanted), full: args.full, partners: partnered, tests: /\btest\s*\(/.test(args.code), shut: app.clock.shut(agent) }, { news });
    const had = agent.design;
    if (out.changes) agent.update(out.design, out.facts, { kind: 'all', ids: [], say: 'finished the program' });
    if (out.tests) agent.tested = agent.rev;
    const { pictures, sight } = await glimpsed({ app, agent, lost, show: wanted }, had, { ...out, change: { kind: 'all', ids: [] } });
    const value = out.value === null || out.value === undefined ? null : `It returned: ${clip(typeof out.value === 'string' ? out.value : JSON.stringify(out.value), 6000)}`;
    return {
      text: lines(
        out.error ? `The program stopped: ${out.error}${out.changes ? '\nWhat it had done up to there is on your bench; design {"back": 1} takes all of it back.' : '\nNothing on your bench has changed.'}` : `The program ran through in ${out.seconds.toFixed(1)} s and made ${out.changes} change${out.changes === 1 ? '' : 's'}.`,
        value, out.logs.length ? `Log:\n${clip(out.logs.join('\n'), 12000)}` : null, '', out.changes ? readOut(app, agent, out, args.full) : standing(agent, app, { problems: false }), '', sight,
      ),
      pictures, failed: !!out.error,
    };
  });
}

const STATION = { part: 'fabrication', item: 'assembly', move: 'assembly', link: 'assembly', drive: 'drivetrain', wire: 'wiring', driver: 'driver' };
const clip = (text, most) => (text.length > most ? `${text.slice(0, most)}\n(${text.length - most} more characters left out)` : text);

// ---- inspection and entry

// Some programs an agent runs in refuse an answer of more than 25,000 tokens; a machine of 370 items filled 73,000 characters
const LONGEST = 40000;

async function inspect({ app, agent, args }) {
  if (!agent.design.items.length) return { text: noRobot(agent, app, 'inspect') };
  const as = sentAs(agent);
  const out = await work(app, agent, 'describe', { picture: as && { view: 'iso, under' }, words: as === 'words', longest: args.full ? undefined : LONGEST }), body = await bodyOf(app, agent);
  agent.facts = out.facts;
  agent.log('inspection', out.facts.ok ? 'the inspector finds nothing against it' : `the inspector finds ${out.facts.stops.length} thing${out.facts.stops.length > 1 ? 's' : ''} against it`);
  app.sync();
  return { text: lines(out.text, '', agent.design.driver?.mode === 'code' ? driverText(out.driver, agent.design.driver) : null, out.sight && ['', out.sight, ''], bodyLines(agent, body), '', whatNext(agent, app)), pictures: [out.picture] };
}

// Of a mech: what its body can do, whoever drives it, and the sheet of what the words of its pilot do on it. {} for anything else
const bodyOf = (app, agent, whole = false) => (agent.design.mech || app.options.limits.kind === 'mech' ? app.bodies.of(agent.design, app.options.limits, whole, () => work(app, agent, 'body', { whole })) : {});

function bodyLines(agent, { can, up, sheet, whole }) {
  if (!can && !sheet) return null;
  const out = ['', 'WHAT THE BODY CAN DO, whoever drives it (mechanics on paper, nobody has tried it yet):'];
  if (!can) out.push('That could not be worked out for this one. It is a fault of the game and says nothing about your machine.');
  else out.push(...(can.length ? can : ['It stands, moves, turns and lasts: nothing is in the way of that.']), whole ? (can.includes(up) ? null : up) : 'Whether it gets up again when it has fallen is worked out when you submit it.');
  if (sheet) out.push('', sheet === agent.sheet ? 'The sheet of your body reads as it did last time.' : `YOUR BODY, FOR WHOEVER DRIVES IT\n${sheet}`);
  agent.sheet = sheet ?? agent.sheet;
  return out;
}

function submit({ app, agent, args }) {
  // A program for the box that comes when nobody is in it any more: it must not hand in the machine on the bench once more
  if ((args.code ?? args.plan) !== undefined) return { text: 'What you wrote is for the box, and you are at your bench: no stretch of a fight waits for a program from you now, and nothing has been handed in. Call wait. To hand in the machine that lies here, call submit without "code" and "plan".', failed: true };
  return agent.inTurn(async () => {
    if (!agent.design.items.length) return { text: noRobot(agent, app, 'submit'), failed: true };
    if (agent.rebuilding && agent.unreadReports.length && !args.anyway) {
      if (app.rematches.of(agent)) return { text: 'Not submitted yet: this would start the rematch, and you have not read the report of your last fight. Call wait, or submit {"anyway": true}.', failed: true };
      const { round } = app.ring.match;
      return { text: `Not submitted yet: this would start round ${round + 1}, and you have not read the report of round ${round}. submit {"anyway": true} goes ahead without it.`, failed: true };
    }
    if (args.name || !agent.design.name || agent.design.name === 'Untitled') {
      const name = String(args.name ?? '').trim() || agent.name;
      const named = await work(app, agent, 'change', { change: { name } });
      agent.update(named.design, named.facts, named.change);
    }
    if (agent.borrowed && !args.anyway) {
      return { text: 'This is still the worked example, built exactly as it came. It is modest on purpose and loses to most machines, and a copy of it says nothing about you as a designer. Change it into a machine of your own first: another weapon, other wheels, armour, a shape nobody else would think of. If you really want to send it in like this, submit {"anyway": true}.', failed: true };
    }
    const out = await work(app, agent, 'describe', {});
    agent.facts = out.facts;
    if (!out.facts.ok) {
      app.sync();
      return { text: lines(`${agent.design.name} is not entered yet. These are the sport's own rules or things that can't exist, so they have to be put right first:`, problemLines(out.facts.stops, 'Stops it at inspection', 20), '', 'Everything else is your own decision.'), failed: true };
    }
    const dead = deadThings(out);
    if (dead.length && !args.anyway) {
      return { text: lines(`${agent.design.name} would pass, but part of it will not work in the box:`, dead.map((d) => `  - ${d}`), '', 'Put it right, or submit {"anyway": true} if you mean it like that.'), failed: true };
    }
    const again = !!agent.entry && !agent.rebuilding;
    const record = app.submit(agent, agent.design, out.facts);
    agent.take((item) => item.kind === 'info');          // the outlook says how things stand
    return { text: lines(
      `${record.name} is entered${again ? ', and this version fights from now on' : ''}: ${kg(record.mass)}, ${money(record.price)}, ${out.facts.items} items, ${out.facts.wires} wires.`,
      agent.readiness === 'ready' && 'You are ready. If you make a change, submit again when you are ready.',
      problemLines(out.facts.warns, 'Remarks that stay with it', 6),
      app.driven && agent.design.mech && !app.yard && ['', 'It practises getting up from the floor at the bench now, while you go on. You are told what came of it.'],
      '', outlook(app, agent), whileWaiting(app, agent),
    ) };
  });
}

// What the inspector marks as dead: it may go into the box, but it will not do anything there
function deadThings(out) {
  const found = out.facts.warns.filter((p) => p.dead).map((p) => p.say);
  if (out.driver && !out.driver.ok) found.push(`Your driver program has a mistake (${out.driver.error}); the house pilot would drive instead.`);
  return found;
}

// ---- the document itself

// What it has learned at the bench (sim/mech/learn.js) stays with the design, in long rows of numbers that say nothing to anybody
const drawn = (design) => { if (!design.mech?.ways) return design; const { ways, ...mech } = design.mech; return { ...design, mech }; };

function designTool({ app, agent, args, lost, show }) {
  return agent.inTurn(async () => {
    if (args.back) return stepBack(app, agent, Math.max(1, Math.round(args.back)));
    if (args.set !== undefined) return replaceDesign({ app, agent, lost, show }, args.set, args.full);
    const wanted = String(args.get ?? 'all');
    // the document goes out by itself, so that it can be saved and read as JSON
    if (/^(all|true|whole|everything|design)?$/i.test(wanted)) return { text: written(drawn(agent.design)), bare: true };
    if (/^(entered|submitted)$/i.test(wanted)) return { text: written(drawn(enteredDesign(app, agent))), bare: true };
    const { design } = agent;
    const found = { part: design.parts[wanted], link: design.links[wanted], drive: design.drives[wanted], material: design.materials?.[wanted], item: design.items.find((i) => i.id === wanted), wire: design.wires.find((w) => w.id === wanted), mech: wanted === 'mech' ? drawn(design).mech : null, driver: wanted === 'driver' ? design.driver : undefined };
    const entries = Object.entries(found).filter(([, value]) => value);
    if (!entries.length) {
      const groups = ['parts', 'items', 'links', 'drives', 'wires', 'pins', 'materials'], group = groups.find((g) => g === wanted || g === `${wanted}s`);
      const has = group && design[group], count = has ? (Array.isArray(has) ? has.length : Object.keys(has).length) : 0;
      if (count) return { text: Array.isArray(has) ? `[\n${has.map((x) => ` ${JSON.stringify(x)}`).join(',\n')}\n]` : `{\n${Object.entries(has).map(([k, x]) => ` ${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(',\n')}\n}`, bare: true };
      if (group) throw new Error(`The design has no ${group} yet.`);
      throw new Error(`Nothing in the design is called "${wanted}". Get "all", one group (${groups.filter((g) => design[g] && Object.keys(design[g]).length).join(', ')}), or the id of one part, item, link, drive or wire.`);
    }
    return { text: entries.map(([kind, value]) => `${kind} ${wanted}: ${JSON.stringify({ ...value, code: undefined }, null, 1)}${value.code ? `\ncode:\n${value.code}` : ''}`).join('\n\n') };
  });
}

// Of a machine with hundreds of items a third of it would be the spaces before the lines
function written(design) {
  const text = JSON.stringify(design, null, 1);
  return text.length > LONGEST ? JSON.stringify(design) : text;
}

async function stepBack(app, agent, steps) {
  if (!agent.past.length) throw new Error('There is nothing to go back to.');
  const to = agent.past.at(-Math.min(steps, agent.past.length));
  const kept = agent.past.slice(0, agent.past.indexOf(to));
  const out = await work(app, agent, 'describe', { design: to.design });
  agent.update(to.design, out.facts, { kind: 'all', ids: [], say: `went back ${steps} change${steps > 1 ? 's' : ''}` });
  agent.past = kept;
  agent.log('assembly', `goes back ${steps} change${steps > 1 ? 's' : ''}`);
  return { text: lines(`Back to how it was ${steps} change${steps > 1 ? 's' : ''} ago.`, '', standing(agent, app)) };
}

function enteredDesign(app, agent) {
  const record = app.store.robot(agent.entry?.robotId);
  if (!record) throw new Error('You have not submitted a robot yet. design {} is the one on your bench, and submit enters it.');
  return record.design;
}

const DOES = {
  example: ['puts the worked example on the bench to start from', 'The worked example is on your bench, under your name for now. It is deliberately modest: take it apart, replace what you like, or only look how it is done.'],
  entered: ['puts the robot as it was entered back on the bench', 'Your bench has the robot as you last submitted it. What was there before is one step back: design {"back": 1}.'],
  empty: ['clears the bench', 'Your bench is empty.'],
  old: ['puts an older machine back on the bench', 'What lay on your bench before the person moved everybody is there again. It was made for other limits.'],
};

async function replaceDesign({ app, agent, lost, show }, given, full) {
  const asked = typeof given === 'string' ? given.trim().toLowerCase() : '';
  const word = { new: 'empty', submitted: 'entered' }[asked] ?? (Object.hasOwn(DOES, asked) ? asked : null);
  let design;
  if (word === 'example') {
    design = app.example();
    if (!design) throw new Error('There is no worked example here.');
    design.name = agent.name;
  } else if (word === 'entered') design = enteredDesign(app, agent);
  else if (word === 'old') {
    if (!agent.aside.length) throw new Error('Nothing of yours has been put away. What you have submitted is in the list of robots.');
    ({ design } = agent.aside.at(-1));
  } else if (word === 'empty') {
    design = app.core.emptyDesign({ class: app.options.class, name: agent.name });
    design.paint = { ...design.paint, base: agent.colour };
  } else {
    design = tidy.parsed(given);
    if (!design || typeof design !== 'object' || Array.isArray(design)) throw new Error('"set" takes a whole design document as an object, or one of the words "example", "entered", "empty" and "old".');
  }
  design = inColour(design, agent.colour);
  const [log, say] = DOES[word] ?? ['puts a whole design on the bench', 'Done.'];
  const out = await work(app, agent, 'change', { change: { design }, glance: glanceOf(agent, show), full });
  const had = agent.design;
  agent.update(out.design, out.facts, { kind: 'all', ids: [], say: log });
  if (word === 'example') agent.example = builtFrom(out.design);
  if (word === 'entered') agent.entry.rev = agent.rev;          // so it counts as unchanged
  if (word === 'old') agent.aside = agent.aside.slice(0, -1);   // said once more it brings the one before that
  agent.log('assembly', log);
  const notes = word === 'empty' && agent.book?.notes.length ? 'What you have written down is in notebook {}.' : null;
  const { pictures, sight } = await glimpsed({ app, agent, lost, show }, had, out);
  return { text: lines(say, notes, out.said, '', readOut(app, agent, out, full), '', sight), pictures };
}

// ---- company

const READY_HINT = 'Say submit to be ready. Call submit {} to enter the machine on your bench.';
const needsSubmit = (a) => ['building', 'entered'].includes(a.readiness);

// A direct declaration, not a question, a condition, an opponent's name or “almost ready”.
export function saysReady(value, agent) {
  if (typeof value !== 'string') return false;
  const words = value.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
  return words.split(/[.!]+/).some((part) => {
    let text = part.trim();
    for (const own of [agent.name, agent.design?.name]) {
      const start = typeof own === 'string' && own && `${own.toLowerCase()} is `;
      if (start && text.startsWith(start)) text = text.slice(start.length);
    }
    return /^(?:(?:i am|i'm|im|we are|we're|my (?:bot|robot|machine|mech) is|the (?:bot|robot|machine|mech) is) )?(?:all |now |fully )?ready(?: to (?:go|fight|start)| for (?:the )?(?:fight|match|next round)| now)?$/.test(text);
  });
}

async function wait({ app, agent, args, signal, hand, claimsReady }) {
  if (args.last) return readAgain(app, agent, args.last === true ? 1 : Math.max(1, Math.round(args.last)), hand);
  if (!agent.inbox.length && needsSubmit(agent) && (claimsReady || (agent.entry?.changed && agent.reminded !== agent.rev))) {
    agent.reminded = agent.rev;
    return { text: READY_HINT };
  }
  const waited = waitedFor(app, agent);
  if (waited) return { text: waited };
  agent.waitingSince ??= Date.now();
  const { turn } = agent;
  const seconds = Math.min(WAIT.most, Math.max(1, args.seconds ?? WAIT.usual)), until = Date.now() + (app.quick ? Math.min(seconds, 20) : seconds) * 1000;
  while (Date.now() < until && !signal?.aborted) {
    if (!await agent.listen((until - Date.now()) / 1000, signal)) break;
    if (agent.status === 'gone') return { text: agent.sentHome ? SENT_HOME : `The person has sent you home. ${farewell(agent)}`, failed: true };
    if (agent.turn !== turn) return { text: 'You have gone on working, so this wait ends here. Call it again when you want nothing more.' };
    await sleep(60);                            // what belongs together arrives together
    if (signal?.aborted) break;
    const items = hand(agent.take());           // none when a second wait of the same agent was quicker
    if (!items.length && app.clock.mark(agent)) return { text: `Nothing new. ${outlook(app, agent)}` };       // the time comes with every answer
    if (!items.length) continue;
    agent.waitingSince = null;
    const reports = items.map((item) => item.report).filter(Boolean), more = await goesWith(app, agent, items);
    if (reports.length) app.keepBench(agent);
    const film = await strips(app, agent, reports);
    return { text: lines(items.map((item) => item.text).join('\n\n'), '', reports.length || items.some((item) => item.rematch) ? outlook(app, agent) : null, film.words, film.late, '', more.text), pictures: [...items.map((item) => item.picture && app.gallery.read(item.picture)).filter(Boolean), ...film.pictures, ...more.pictures] };
  }
  if (signal?.aborted) return { text: '' };     // nobody is listening any more, and nothing was taken
  return { text: lines(`Nothing new. ${outlook(app, agent)}`, whileWaiting(app, agent, true)) };
}

// Somebody who calls wait although the others wait for them hears that at once, but only the first time
function waitedFor(app, agent) {
  const others = app.clock.ready(agent);
  if (agent.entry || agent.toldSo || !others.length || agent.inbox.length) return null;
  agent.toldSo = true;
  return `${listed(others.map((a) => a.name))} ${others.length > 1 ? 'are' : 'is'} ready and ${others.length > 1 ? 'wait' : 'waits'} for you: nothing will happen until you have submitted. ${standing(agent, app)}\n\nIf you mean to wait all the same, call wait again.`;
}

// Entered, and others are still at it: being ready is not the end
function whileWaiting(app, agent, short = false) {
  const busy = app.clock.building(agent), planned = app.ring.busy || app.ring.queue.length;
  if (!agent.entry || agent.rebuilding) return null;
  const look = dressing(app.core, !!toolNamed('dress'));
  if (short && !busy.length) return null;
  return lines(
    busy.length || !planned ? `You need not sit still${busy.length ? ' until then' : ''}. The store is open: buy more, change parts, test. Or dress it up: ${look}, and ${sees(agent) ? 'look {"photo": true} shows it as the person sees it, so go back and forth until it is right' : 'look {} tells you in words how it stands'}. What you entered stays entered until you submit again, and a new version is welcome until the fight begins.` : null,
    short ? null : 'When you want nothing more, call wait: it returns when the person speaks, when the others are ready, and when your fight has been seen.',
  );
}

// The film strips of these fights, as far as they are drawn in time. → { pictures, words, late: what to say when one is not there yet }
async function strips(app, agent, reports) {
  await inTime(Promise.all(reports.map((report) => report.drawn)));
  return {
    pictures: reports.map((report) => report.picture && app.gallery.read(report.picture)), words: agent.eyes.vision !== true ? reports.map((report) => report.told).filter(Boolean).join('\n') : null,
    late: reports.some((report) => report.drawn && !report.done) ? 'The film strip is still being drawn. wait {"last": true} has it in a moment.' : null,
  };
}

// Reports that were read, or lost on the way
async function readAgain(app, agent, n, hand) {
  if (!agent.reports.length) return { text: 'You have not had a fight yet, so there is no report.' };
  const reports = agent.reports.slice(-Math.max(n, agent.unreadReports.length));
  hand(agent.take((item) => reports.includes(item.report)));
  const film = await strips(app, agent, reports);
  return { text: lines(reports.map((report) => report.text).join('\n\n'), film.words, film.late), pictures: film.pictures };
}

function say({ app, agent, args }) {
  const said = String(args.text ?? '').trim().slice(0, 1000);
  if (!said) throw new Error('Nothing to say: put it in "text".');
  app.log(agent, null, said, { say: true });
  return { text: app.ring.faceoff.heard(agent, said) ?? 'Said.' };
}
