// The machines of the house, put together before the game goes to anybody: compiled, with what they know of getting up, weighed and drawn (server/ready.js).
//   node tools/ready.mjs             makes what is missing in robots/ready/, the largest first, and takes away what is from an older core/ or sim/
//   node tools/ready.mjs --one <robots/house/name.json>          that one, here and now
// After every change to core/ or sim/ they are made anew, and tools/setup.mjs takes them along. Without them the game is the same, only its first fights wait.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { limitsOf } from '../core/limits.js';
import { HOUSE, Ready, codeMark } from '../server/ready.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), HOMES = path.join(ROOT, 'robots', 'house');
const MOST = 5, EACH = 1.6e9, REST = 2.5e9;        // at once; bytes for one of them; bytes that stay free for everybody else
const kindsOf = (design, limits) => ['machine', 'drawing', 'weight', ...(design.mech || limits.kind === 'mech' ? ['ways'] : [])];
const read = (file) => JSON.parse(fs.readFileSync(path.join(HOMES, file), 'utf8'));

/** → [{ name, design, kg, files: those that are there, lacks }] of the house, the largest first */
export function houseMachines(folder = HOUSE) {
  const ready = new Ready(folder, { house: [] });
  return fs.readdirSync(HOMES).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => {
    const design = read(f), limits = limitsOf(design), files = [], lacks = [];
    for (const kind of kindsOf(design, limits)) { const name = ready.name(kind, design, limits); (fs.existsSync(path.join(folder, name)) ? files : lacks).push(name); }
    return { name: f.replace(/\.json$/, ''), design, kg: limits.mass ?? 0, files, lacks };
  }).sort((a, b) => b.kg - a.kg || JSON.stringify(b.design).length - JSON.stringify(a.design).length);
}

async function one(name) {
  const { loadCore, loadSim } = await import('../server/engine.js'), { Pool } = await import('../server/pool.js'), { learnWays } = await import('../sim/mech/learn.js');
  const design = read(`${path.basename(name, '.json')}.json`), limits = limitsOf(design), ready = new Ready(HOUSE, { house: [] }), core = await loadCore(), sim = await loadSim();
  ready.robot(design, limits, { core, sim, learn: (r) => learnWays(r, { seconds: 0 }) });
  const pool = new Pool({ size: 1, limits: () => limits, ready: HOUSE });                                // as the game draws and weighs it
  try {
    const { facts: { mass, price, size } } = await pool.run('describe', { design, entered: true }, { seconds: 600 });
    await pool.run('model', { design, entered: true }, { seconds: 600 });
    ready.put('weight', design, limits, { mass, price, size });
  } finally { pool.close(); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ticks = () => os.cpus().reduce(([idle, all], { times: t }) => [idle + t.idle, all + t.idle + t.user + t.sys + t.irq], [0, 0]);

/** Is there room for one more? Never the last half of the processor, never the last gigabytes */
async function room(running) {
  if (!running) return true;
  if (running >= MOST || os.freemem() < REST + EACH) return false;
  const [i0, a0] = ticks(); await sleep(700); const [i1, a1] = ticks();
  return (i1 - i0) / Math.max(1, a1 - a0) > 0.4;
}

export async function makeAll(say = console.log) {
  const from = Date.now();
  new Ready(HOUSE, { house: [] }).sweep();
  const all = houseMachines(), waiting = all.filter((m) => m.lacks.length), running = new Set(), failed = [];
  while (waiting.length || running.size) {
    if (!waiting.length || !await room(running.size)) { await Promise.race([...running, sleep(1500)]); continue; }
    const m = waiting.shift(), t = Date.now(), child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', m.name], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let wrong = '';
    child.stderr.on('data', (d) => { wrong += d; });
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* gone already */ }
    const done = new Promise((yes) => { child.on('close', (code) => { running.delete(done); if (code) failed.push(m.name); say(code ? `  ${m.name}: not made. ${wrong.trim().split('\n').slice(0, 4).join(' ')}` : `  ${m.name}: ${((Date.now() - t) / 1000).toFixed(0)} s`); yes(); }); });
    running.add(done);
  }
  const files = houseMachines().flatMap((m) => m.files), bytes = files.reduce((s, f) => s + fs.statSync(path.join(HOUSE, f)).size, 0);
  say(`${all.length - failed.length} of ${all.length} house machines are ready: ${files.length} files, ${(bytes / 1e6).toFixed(0)} MB, ${((Date.now() - from) / 1000).toFixed(0)} s. For core/ and sim/ as they are now (${codeMark()}).`);
  return !failed.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--one');
  if (i > 0) { await one(process.argv[i + 1]); process.exit(0); }
  process.exit(await makeAll() ? 0 : 1);
}
