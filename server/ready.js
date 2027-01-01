// Machines that are put together once and not before every fight. What compile() makes of a design, what stands in the way of what in it (sim/made.js)
// and what was learned about getting up depend on the design, the limits and the program and on nothing else, and of a large mech that is a minute of
// the processor. So it is written down, and the next fight, the next thread and the next day read it in half a second.
//
//   data/ready/<code>-<key>.<kind>      code: a mark of core/ and sim/ as they are now. After an update nobody finds an old one any more
//   robots/ready/                       the same for the house, made by tools/ready.mjs. Comes with the game and is only read
//
//   kinds   machine   { raw, fit }: as compile() gives it, for pictures, and as the box takes it
//           ways      { ways, can, … }: what sim/mech/learn.js puts on a robot. Beside the machine, because whoever only draws it does not wait for that
//           learned   for whoever learns more later: nobody here writes it
//           drawing   the model for the page, as its text      weight   { mass, price, size }
//
//   new Ready(folder)                      folder null: nothing is kept, and everything else is the same
//   get(kind, design, limits) → value or null          put(kind, design, limits, value)          the door for whoever has more to keep
//   robot(design, limits, { core, sim, learn })        ready for the box, made when it is not there        raw(design, limits, { core })      for pictures, or null
//
// Whoever makes one reads it back from the same bytes: a fight is the same to the last digit whether its machines were made now or a week ago.
// Nobody but the server reads here, and it asks with the whole design in its hand: who may see whose machine is decided before that, as ever.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { threadId } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import v8 from 'node:v8';
import zlib from 'node:zlib';
import { limitsOf, tipOf, under } from '../core/limits.js';
import { pack, unpack } from './baked.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const HOUSE = path.join(ROOT, 'robots', 'ready');
const FORMAT = 'ready 1';                // another number as soon as this file writes something else into them
const MOST = 1.5e9;                      // bytes in data/ready. The longest unused goes first
const HEAD = Buffer.from('bbtready1\n'); // then 20 bytes: the mark of what follows
const OURS = /^[0-9a-f]{10}-[0-9a-f]{40}\.(machine|ways|learned|drawing|weight)(\.\d+-\d+\.new)?$|^[0-9a-f]{40}\.lock$/;
const DAY = 86400e3, STALE = 600e3;      // ms: a lock or a half written file this old belongs to nobody
const ALONE = 0x10000000;                // Windows: as long as it is open nobody else opens it, and when its thread is gone it is closed (UV_FS_O_EXLOCK)

const sha = (...parts) => { const h = createHash('sha1'); for (const p of parts) h.update(p); return h.digest(); };
const pause = new Int32Array(new SharedArrayBuffer(4));
const sleep = (ms) => Atomics.wait(pause, 0, 0, ms);

let mark = null;
/** Of everything a finished machine depends on: core/ and sim/, how it is written down, and the two engines. The same whatever way the lines end */
export function codeMark(root = ROOT) {
  if (mark && root === ROOT) return mark;
  const h = createHash('sha1').update(FORMAT);
  for (const folder of ['core', 'sim', 'robots/ways']) {
    const files = fs.readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(m?js|json|wasm)$/.test(e.name)).map((e) => path.join(e.parentPath, e.name));
    for (const file of files.map((f) => [path.relative(root, f).replace(/\\/g, '/'), f]).sort((a, b) => (a[0] < b[0] ? -1 : 1))) h.update(`${file[0]}\n${fs.readFileSync(file[1], 'latin1').replaceAll('\r\n', '\n')}`, 'latin1');
  }
  h.update(fs.readFileSync(path.join(root, 'server/baked.js'), 'latin1').replaceAll('\r\n', '\n'), 'latin1');
  for (const f of ['manifold-3d', '@dimforge/rapier3d-simd-compat']) h.update(`${f} ${JSON.parse(fs.readFileSync(path.join(root, 'node_modules', f, 'package.json'), 'utf8')).version}`);
  const made = h.digest('hex').slice(0, 10);
  if (root === ROOT) mark = made;
  return made;
}

// What a mech has learned about getting up is kept in its design (sim/mech/learn.js) and does not make another machine of it
const bare = (design) => (design.mech?.ways ? { ...design, mech: { ...design.mech, ways: undefined } } : design);

/** What decides how a machine turns out: the design, and of the limits how fast an edge may go, whether it is a match of mechs, and what looks may weigh and cost. By the others it is only judged, anew each time it is read (core/limits.js, under) */
export function keyOf(design, limits = null) {
  const rules = limits ?? limitsOf(design), looks = design.looks?.length ? [rules.mass ?? null, rules.money ?? null, rules.looks ?? null] : null;
  return sha(JSON.stringify([tipOf(rules), rules.kind === 'mech' && !design.mech, looks, bare(design)])).toString('hex');
}

function written(value) {
  const plain = value instanceof Uint8Array ? value : v8.serialize(value), kind = value instanceof Uint8Array ? 'b' : 'v';
  const small = zlib.zstdCompressSync ? Buffer.concat([Buffer.from(`${kind}z`), zlib.zstdCompressSync(plain)]) : Buffer.concat([Buffer.from(`${kind}r`), zlib.brotliCompressSync(plain, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })]);
  return Buffer.concat([HEAD, sha(small), small]);
}

/** Throws at anything that is not one of ours from beginning to end */
function readOut(bytes) {
  const small = bytes.subarray(HEAD.length + 20);
  if (!bytes.subarray(0, HEAD.length).equals(HEAD) || !sha(small).equals(bytes.subarray(HEAD.length, HEAD.length + 20))) throw new Error('not whole');
  const [kind, way] = small.toString('latin1', 0, 2), plain = way === 'z' ? zlib.zstdDecompressSync(small.subarray(2)) : zlib.brotliDecompressSync(small.subarray(2));
  return kind === 'v' ? v8.deserialize(plain) : plain;
}

export class Ready {
  /** house: folders that are read and never written */
  constructor(folder = null, { house = [HOUSE], most = MOST } = {}) { Object.assign(this, { folder, house, most }); }

  name(kind, design, limits) { return `${codeMark()}-${keyOf(design, limits)}.${kind}`; }

  get(kind, design, limits = null) { return this.read(this.name(kind, design, limits)); }

  read(name) {
    for (const folder of [this.folder, ...this.house].filter(Boolean)) {
      const file = path.join(folder, name);
      let bytes;
      try { bytes = fs.readFileSync(file); } catch { continue; }
      try {
        const value = readOut(bytes);
        if (folder === this.folder) try { if (Date.now() - fs.statSync(file).mtimeMs > DAY / 24) fs.utimesSync(file, new Date(), new Date()); } catch { /* only its age */ }
        return value;
      } catch { if (folder === this.folder) try { fs.rmSync(file); } catch { /* somebody else is making it anew */ } }
    }
    return null;
  }

  /** Nobody ever sees half of one. That there is no room for it is no reason for a fight not to begin */
  put(kind, design, limits, value) { return this.write(this.name(kind, design, limits), written(value)); }

  write(name, bytes) {
    if (!this.folder) return false;
    const file = path.join(this.folder, name), half = `${file}.${process.pid}-${threadId}.new`;
    try {
      fs.mkdirSync(this.folder, { recursive: true });
      fs.writeFileSync(half, bytes);
      fs.renameSync(half, file);
      this.sweep();
      return true;
    } catch (error) {
      try { fs.rmSync(half, { force: true }); } catch { /* the next sweep takes it */ }
      console.error(`A finished machine could not be kept: ${error.message}`);
      return false;
    }
  }

  /** What is from an older program goes, then the longest unused until there is room. Anything that is not from here stays */
  sweep() {
    const now = Date.now(), ours = [];
    let names;
    try { names = fs.readdirSync(this.folder); } catch { return; }                     // nothing has been kept yet
    for (const name of names) {
      if (!OURS.test(name)) continue;
      const file = path.join(this.folder, name);
      try {
        const { size, mtimeMs } = fs.statSync(file), old = now - mtimeMs > STALE;
        if (/\.(new|lock)$/.test(name) ? old : !name.startsWith(codeMark())) fs.rmSync(file); else if (!/\.(new|lock)$/.test(name)) ours.push({ file, size, mtimeMs });
      } catch { /* somebody has it open, or was quicker */ }
    }
    let all = ours.reduce((s, f) => s + f.size, 0);
    for (const { file, size } of ours.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (all <= this.most) break;
      try { fs.rmSync(file); all -= size; } catch { /* as above */ }
    }
  }

  // → a function that opens it again, or null: somebody else is at it
  lock(name) {
    const file = path.join(this.folder, `${sha(name).toString('hex')}.lock`), windows = process.platform === 'win32';
    fs.mkdirSync(this.folder, { recursive: true });
    if (!windows) try { if (Date.now() - fs.statSync(file).mtimeMs > STALE) fs.rmSync(file); } catch { /* there is none */ }
    try {
      const fd = fs.openSync(file, windows ? fs.constants.O_RDWR | fs.constants.O_CREAT | ALONE : 'wx');
      return () => { fs.closeSync(fd); try { fs.rmSync(file); } catch { /* the next one has it already */ } };
    } catch (error) { if (['EBUSY', 'EEXIST', 'EPERM', 'EACCES'].includes(error.code)) return null; throw error; }
  }

  /** What is there, or what make() gives, from the same bytes either way. Two who want the same one wait for each other */
  once(kind, design, limits, make) {
    const name = this.name(kind, design, limits), make_ = () => { const bytes = written(make()); this.write(name, bytes); return readOut(bytes); };
    let value = this.read(name);
    if (value || !this.folder) return value ?? make_();
    let open = null;
    try { while (!(open = this.lock(name))) { sleep(150); if ((value = this.read(name))) return value; } } catch (error) { console.error(`No room for finished machines: ${error.message}`); return make_(); }
    try { return this.read(name) ?? make_(); } finally { open(); }
  }

  /** raw: from compile(), when somebody has it in his hands. What a thread has built before does not matter: compile() gives the same */
  machine(design, limits, { core, sim, raw = null }) {
    return this.once('machine', design, limits, () => {
      raw ??= core.compile(structuredClone(bare(design)), { limits });
      sim.putTogether(raw, raw.limits);
      return pack({ raw, fit: sim.forAnother(raw) });
    });
  }

  /** As the box takes it. learn(robot): what a mech has to know before its first fight; it is asked once */
  robot(design, limits, { core, sim, learn = null }) {
    let both;
    try { both = this.machine(design, limits, { core, sim }); } catch (error) {
      if (error instanceof WebAssembly.RuntimeError) throw error;
      const robot = core.compile(structuredClone(design), { limits });            // one that cannot even be put into a box: whoever wants to fight with it is told why there
      if (learn && design.mech) learn(robot);
      return robot;
    }
    const known = learn && both.fit.design.mech ? this.once('ways', design, limits, () => { const robot = this.awake(structuredClone(both.raw), design, limits, core); learn(robot); return pack({ ways: robot.ways, can: robot.can, learned: robot.learned }); }) : {};
    return sim.arrived(Object.assign(this.awake(both.fit, design, limits, core), known));
  }

  /** As compile() gives it, for whoever only looks at it, or null: nobody has put it together yet, and for a look that would be too much */
  raw(design, limits, { core }) {
    const both = this.get('machine', design, limits);
    return both && this.awake(both.raw, design, limits, core);
  }

  awake(packed, design, limits, core) {
    const robot = under(unpack(packed, core.wasm()), limits);
    if (design.mech?.ways) robot.design.mech.ways = design.mech.ways;
    return robot;
  }
}
