// node tools/start-times.mjs feather|car|mech-small|mech-large [seconds] [seed]
// One scripted pair, through the real ring, arena, recording and local HTTP stream. Starts at the
// 'fight' command. Ends when the page's reader has the result and the server has sealed it.
// Does not start a model, open a window, use the installed game, or time rendering or playback.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { App } from '../server/app.js';
import { Agent } from '../server/agent.js';
import { Duel, drive } from '../server/duel.js';
import { loadShelf } from '../server/engine.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const folder = fileURLToPath(new URL('..', import.meta.url));
const [preset, duration = '12', givenSeed = '711373439'] = process.argv.slice(2);
const samples = {
  feather: ['tenderiser', 'flapjack'],
  car: ['yard-sunday-driver', 'yard-night-shift'],
  'mech-small': ['mech-one', 'mech-two'],
  'mech-large': ['surtr-j3df', 'vulcan-goliath-sp6e'],
};
assert(Object.hasOwn(samples, preset), 'Choose feather, car, mech-small or mech-large.');
const seconds = Number(duration), seed = Number(givenSeed), port = 4510;
assert(Number.isInteger(seconds) && seconds >= 6 && seconds <= 300 && seed > 0 && Number.isInteger(seed));
const home = 'http://127.0.0.1:' + port, root = path.join(folder, 'try-data');
fs.mkdirSync(root, { recursive: true });
const data = fs.mkdtempSync(path.join(root, 'start-'));
const app = new App({ folder, data, home, port, seed, quick: true, core: await loadShelf() });
app.options = { ...app.checked({ ...app.options, limits: preset, words: 12, rebuild: false }, app.options), seconds };
app.pool.size = 1;
const tapeServer = http.createServer((req, res) => {
  const id = app.ring.match?.fightId;
  if (id && req.url === '/tape/' + id) app.tapes.send(id, req, res);
  else { res.writeHead(404); res.end(); }
});

let zero = performance.now(), cpu = process.cpuUsage();
const elapsed = () => Math.round(performance.now() - zero);
const tell = (what, more = {}) => console.log(JSON.stringify({ ms: elapsed(), what, ...more }));
const views = new Map();
const robots = [];
const digest = createHash('sha256');
const hits = { hit: 0, wire: 0, drive: 0, off: 0, hurt: 0 };
const opposed = (e) => e.e === 'hit' && [0, 1].includes(e.by) && e.on === 1 - e.by;

// Prepare from the same starting condition on each run. Bench work is measured separately. Hold
// the outside views here so the workshop can go home before the arena worker starts.
async function bench(name, side) {
  const dir = preset === 'mech-large' ? 'cases/2026-12-26' : 'robots/house';
  const file = JSON.parse(fs.readFileSync(path.join(folder, dir, name + '.json')));
  const design = file.design ?? file;
  const task = async (kind, extra = {}) => {
    const from = elapsed();
    const answer = await app.pool.run(kind, { design, ...extra });
    tell(kind, { side, took: elapsed() - from });
    return answer;
  };
  const { facts } = await task('describe');
  const agent = new Agent(app, { bench: side, model: 'scripted' });
  Object.assign(agent, { name: side ? 'Blue' : 'Red', status: 'ready', entered: true, rev: 1, design, facts });
  agent.eyes.vision = false;
  app.agents.push(agent);
  const record = app.store.enter({ design, facts, by: agent.name, model: agent.model });
  agent.entry = { robotId: record.id, rev: agent.rev };
  app.books.of(agent).built(record);
  robots.push(record);
  if (app.driven && design.mech) {
    const { ways } = await task('practise');
    if (ways) app.store.learned(record, ways);
    tell('ways', { side, body: ways?.body ?? null });
  }
  await task('finish', { design: record.design });
  views.set(design.name, await task('look', { design: record.design, from: 'iso', outside: true, words: true }));
  const send = agent.tell.bind(agent);
  agent.tell = (text, kind, more) => {
    send(text, kind, more);
    const question = kind === 'words' ? 'words' : kind !== 'duel' ? null
      : /call ready/.test(text) ? 'ready' : /Write seconds/.test(text) ? 'program' : null;
    if (!question) return;
    tell(question + '?', { side, words: text.trim().split(/\s+/).length });
    setImmediate(async () => {
      tell(question + '!', { side });
      if (question === 'words') {
        assert(app.ring.faceoff.heard(agent, 'Good luck.'));
      } else {
        const answer = await drive(app, agent, question === 'ready' ? 'ready' : 'submit',
          question === 'ready' ? {} : { code: design.driver.words }, null);
        if (answer?.failed) throw new Error(answer.text);
      }
    });
  };
}

// Time complete HTTP lines, separate from creation. Fingerprint all frames, events and the verdict.
// The live header includes a random id and the 'round' marker is scheduling information.
async function read(id, viewer) {
  const response = await fetch(home + '/tape/' + id);
  assert(response.ok);
  let bytes = 0, hit = false, end = false;
  for await (const line of createInterface({ input: Readable.fromWeb(response.body) })) {
    if (!line) continue;
    const ms = elapsed(), l = JSON.parse(line);
    bytes += Buffer.byteLength(line) + 1;
    if (l.k === 'chunk') viewer.view.at = l.t0 + l.n / 60;
    if (l.k === 'chunk' || l.k === 'end') digest.update(line + '\n');
    if (l.k === 'head' || l.k === 'round' || l.k === 'end') tell('reader ' + l.k, { ms, bytes, n: l.n });
    if (l.k === 'end') end = true;
    if (l.k === 'back') tell('back', { ms, to: l.to, why: l.why });
    for (const event of l.events ?? []) {
      if (Object.hasOwn(hits, event.e)) hits[event.e]++;
      if (hit || !opposed(event)) continue;
      tell('reader hit', { ms, t: event.t, joules: event.J });
      hit = true;
    }
  }
  assert(end, 'The tape ended without a result.');
}

async function fight() {
  let tape, sawHit = false;
  const add = app.tapes.add.bind(app.tapes), send = app.send.bind(app);
  app.tapes.add = (id, line) => {
    const ms = elapsed();
    add(id, line);
    if (!line) return;
    const k = /^\{"k":"(\w+)"/.exec(line)?.[1];
    if (k === 'head' || k === 'end' || k === 'round') tell('server ' + k, { ms });
    if (!sawHit && k === 'chunk' && line.includes('"hit"') && JSON.parse(line).events.some(opposed)) {
      sawHit = true;
      tell('server hit', { ms });
    }
  };
  const run = app.box.fight.bind(app.box);
  app.box.fight = (id, a, b, options, line, stands) => {
    tell('worker');
    return run(id, a, b, options, line, (n) => { tell('stands', { n }); stands(n); });
  };
  // Model an open page that reports its place from the start. Follow the HTTP stream at full
  // speed, so this bench run never holds a later round for playback.
  const viewer = { away: false, readyState: 0, view: null };
  app.clients.add(viewer);
  app.send = (message, to) => {
    if (message.t === 'show') {
      tell('show');
      const { fightId } = message;
      viewer.view = { fightId, at: 0, get heard() { return Date.now(); } };
      tape = read(fightId, viewer);
    }
    if (message.t === 'oops') throw new Error(message.say);
    send(message, to);
  };
  const note = Duel.prototype.note;
  Duel.prototype.note = function (what, extra = {}) {
    note.call(this, what, extra);
    if (what === 'fought') tell(what, { n: extra.n, pace: extra.pace });
    else if (['open', 'ready', 'answer', 'stretch', 'round ready', 'end'].includes(what)) tell(what, extra);
  };
  const original = app.ring.round.bind(app.ring);
  let running;
  app.ring.round = () => (running = original());
  const holds = app.clock.holds.bind(app.clock);
  app.clock.holds = (ids) => { const ms = holds(ids); tell('owner wait', { left: ms }); return ms; };
  // Fix the speaking order. The fight seed and the sandbox's random stream are separate.
  app.ring.faceoff.next = function (m) {
    if (m.faceoff.step === 0) m.faceoff.first = 0;
    return Object.getPrototypeOf(this).next.call(this, m);
  };
  zero = performance.now(); cpu = process.cpuUsage();
  tell('start', { preset, seconds, seed, robots: robots.map((r) => r.name) });
  await app.wishes.fight({ a: robots[0].id, b: robots[1].id });
  assert(running && tape);
  await running;
  tell('sealed');
  await tape;
  const { result } = app.ring.sealed, used = process.cpuUsage(cpu);
  tell('result', {
    cpuMs: Math.round((used.user + used.system) / 1000), t: result.t, winner: result.winner,
    how: result.how, voids: result.voided?.length ?? 0, ...hits, sha256: digest.digest('hex'),
  });
  assert.notEqual(result.how, 'no contest');
}

try {
  for (const [side, name] of samples[preset].entries()) await bench(name, side);
  const gone = app.pool.hands.map(({ worker }) => new Promise((yes) => worker.once('exit', yes)));
  app.pool.close();
  await Promise.all(gone);
  app.pool.run = async (kind, { design }) => {
    if (kind === 'strip') return {}; // post-show report artwork is outside this measurement
    assert.equal(kind, 'look');
    return views.get(design.name);
  };
  await new Promise((yes, no) => tapeServer.once('error', no).listen(port, '127.0.0.1', yes));
  await fight();
} finally {
  app.close();
  tapeServer.close();
  await sleep(35);
  assert(path.basename(data).startsWith('start-'));
  assert.equal(path.dirname(fs.realpathSync(data)), fs.realpathSync(root));
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 3 });
}
