// The building of a robot as a text film: time, who, what. To read as a viewer would watch it.
//   node tools/stagefilm.mjs <design.json> --keep history.json     compiles how it came about, piece by piece (takes a while), and keeps that
//   node tools/stagefilm.mjs <history.json> [--limit 25] [--seed 1] [--pause 30] [--crate] [--out film.txt]
import fs from 'node:fs';
import os from 'node:os';
import { COMPONENTS } from '../core/catalog.js';
import { Stage } from '../client/stage/index.js';
import { sectionOf } from '../client/stage/places.js';
import { compiledHistory, dice } from './stagehistory.mjs';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const [file, ...rest] = process.argv.slice(2), given = (name, other) => { const i = rest.indexOf(`--${name}`); return i < 0 ? other : rest[i + 1]; };
const seed = +given('seed', 1), random = dice(seed), pause = +given('pause', 30), limit = +given('limit', 25), withCrate = rest.includes('--crate');
const read = JSON.parse(fs.readFileSync(file, 'utf8'));

if (!Array.isArray(read)) {
  const core = await import('../core/index.js'), design = read.design ?? read;
  await core.initCore();
  const history = compiledHistory(core, design, random, { most: +given('most', 9) });
  fs.writeFileSync(given('keep', 'history.json'), JSON.stringify(history));
  console.log(`${history.length} changes`);
  process.exit(0);
}

const stage = new Stage({ limit, catalogue: COMPONENTS }), lines = [], line = (time, who, text) => lines.push({ time, who, text });
const crate = {}, name = { you: 'mechanic', spare1: 'gloves 2', spare2: 'gloves 3', spare3: 'gloves 4' };
stage.open(null);
stage.agent({ status: 'designing', thinking: 0 });
const now = () => stage.pace.now, run = (seconds) => { for (const end = now() + seconds; now() < end;) stage.step(1 / 30); };

let known = new Set();
for (const { change, model } of read) {
  const bought = model.items.filter((i) => !known.has(i.id) && !model.made[i.use] && !i.auto), wait = pause * (0.4 + 1.2 * random());
  if (bought.length && !change.step) {
    // the agent has a look in the catalogue before it buys
    const first = bought[0], page = { section: sectionOf(first.kind), id: first.use };
    line(now(), 'AGENT', `opens ${page.section} in the catalogue and looks at the ${COMPONENTS[page.id]?.name ?? page.id}`);
    stage.agent({ status: 'designing', station: 'catalogue', page, thinking: 0 });
    run(wait * 0.4);
    if (withCrate) {
      for (const i of bought) crate[i.use] = (crate[i.use] ?? 0) + 1;
      line(now(), 'AGENT', `takes ${bought.length} things for its crate`);
      stage.take({ ...crate });
      run(wait * 0.3);
    }
  }
  line(now(), 'AGENT', change.say ?? change.kind);
  stage.agent({ status: 'designing', station: 'bench', page: null, thinking: 0 });
  stage.change(model, change);
  known = new Set(model.items.map((i) => i.id));
  run(change.step ? 1.5 : wait);
}
line(now(), 'AGENT', 'tests how it drives');
stage.testing({ what: 'drive' });
for (let n = 0; stage.shown.robot !== 'pen' && n < 900; n++) stage.step(1 / 30);
run(10);
line(now(), 'AGENT', 'the test is over: it drives in circles');
stage.tested({ ok: false });
run(12);
line(now(), 'AGENT', 'hands the robot in');
stage.agent({ status: 'ready' });
run(14);

const jobs = stage.pace.log.filter((e) => !e.end || e.cut).map((e) => ({ time: e.time, who: name[e.who] ?? e.who, text: e.cut ? `(stops: ${e.job.say})` : e.job.say, why: e.job.do === 'idle' ? e.job.reason : null }));
const film = [...lines, ...jobs].map((l, i) => ({ ...l, i })).sort((a, b) => a.time - b.time || (a.who === 'AGENT' ? -1 : 0) - (b.who === 'AGENT' ? -1 : 0) || a.i - b.i);
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const text = film.map((l) => `${clock(l.time).padStart(7)}  ${l.who.padEnd(9)} ${l.who === 'AGENT' ? '>> ' : ''}${l.text}${l.why ? `   [because ${l.why}]` : ''}`).join('\n');
const wrong = stage.shown.differences(stage.view);
const sum = `${read.length} changes, ${Math.round(now())} s, ${stage.pace.stats.flurries} clouds of dust, at the end ${wrong.length ? `NOT the same: ${wrong.slice(0, 5).join(', ')}` : 'the bench shows exactly the robot of the agent'}`;
if (given('out')) fs.writeFileSync(given('out'), `${text}\n\n${sum}\n`);
else console.log(text);
console.log(sum);
