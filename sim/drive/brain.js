// An agent's program for a stretch of a fight, in QuickJS: the Brain of Testbench (sandbox.js) with the same face, run(), tick(),
// stop(), error, logs, busy, reflexes. One thing had to change. Testbench cuts a program off by the clock. Here the same seed and
// the same programs have to give the same fight on every computer, so what a program may do is counted in work, as in brain.js.
import nodeVm from 'node:vm';
import { DefaultIntrinsics, newQuickJSWASMModule } from 'quickjs-emscripten';
import { worked } from '../../core/cad-prelude.js';
import { bare } from './bare.js';

const PER_TICK = 6, SAVED = 480, START = 1200;     // looks of the engine, one every 10 000 loop turns and calls: the numbers of brain.js
const STUCK = 1500;                                // ms of real work in one single call that never looks up
const LONG = 'Your code ran too long in one tick. Use await wait(...) inside loops.';
const DOORS = ['sense', 'tick', 'flush', 'start', 'run', 'kill', 'why'];
const MEMORY = 16 * 1024 * 1024, STACK = 40 * 1024;

const spare = [];
let base = null;
export async function initDrive() {
  base ??= await newQuickJSWASMModule();
  while (spare.length < 3) spare.push(await newQuickJSWASMModule());
}
const take = () => { const q = spare.pop() ?? base; newQuickJSWASMModule().then((next) => { if (spare.length < 3) spare.push(next); }, () => {}); return q; };

// Node can break off anything at all after a time. Starting that clock costs a little, so only the start of a program is done under it
const box = nodeVm.createContext({ f: null }), script = new nodeVm.Script('f()');
const under = (ms, f) => { box.f = f; try { return script.runInContext(box, { timeout: ms }); } finally { box.f = null; } };

/** Does it parse? null, or what is wrong and in which line. */
export function syntax(code) {
  const rt = base.newRuntime();
  let looks = 0;
  rt.setMemoryLimit(MEMORY); rt.setMaxStackSize(STACK); rt.setInterruptHandler(() => ++looks > 200);
  const c = rt.newContext();
  try {
    const r = c.evalCode(`(async () => {${bare(code)}\n})`, 'move.js');
    if (!r.error) { r.value.dispose(); return null; }
    const e = c.dump(r.error), line = /move\.js:(\d+)/.exec(e?.stack ?? '')?.[1];
    r.error.dispose();
    return e?.message ? `${e.name}: ${e.message}${line ? ` (line ${line})` : ''}` : String(e);
  } catch { return 'SyntaxError: that could not be read'; } finally { try { c.dispose(); rt.dispose(); } catch { /* thrown away with the copy */ } }
}

export class Brain {
  constructor(language) { this.language = language; this.error = null; this.logs = []; this.busy = false; this.reflexes = 0; this.fresh(); }

  fresh() {
    this.dispose();
    this.q = take(); this.sound = true;
    const rt = this.rt = this.q.newRuntime();
    rt.setMemoryLimit(MEMORY); rt.setMaxStackSize(STACK); rt.setInterruptHandler(() => this.look());
    this.allow(1e6);
    this.vm = rt.newContext({ intrinsics: { ...DefaultIntrinsics, Proxy: false, StringNormalize: false } });
    const r = this.vm.evalCode(this.language, 'prelude.js');
    if (r.error) throw new Error(`prelude: ${JSON.stringify(this.vm.dump(r.error))}`);
    this.doors = Object.fromEntries(DOORS.map((n) => [n, this.vm.getProp(r.value, n)]));
    r.value.dispose();
  }

  dispose() {
    const { rt, vm, doors } = this;
    this.vm = this.rt = this.doors = null;
    if (!vm || !this.sound) return;
    try { for (const n in doors) doors[n].dispose(); vm.dispose(); rt.dispose(); } catch { /* the garbage collector has the whole copy */ }
  }

  // ---- work
  allow(looks) { this.bank = looks; this.cuts = 0; this.from = worked(); }
  look() {
    this.bank--;
    if (this.bank >= 0 && worked() - this.from < STUCK) return false;
    this.late = true;
    if (++this.cuts < 4) this.bank = 3;            // a little is left for whatever has to report it
    return true;
  }
  into(looks, f) { if (!this.vm) return null; this.allow(looks); try { return f(); } catch (e) { return this.broken(e); } }
  broken(e) {
    this.sound = false; this.dispose(); this.busy = false; this.reflexes = 0;
    this.error ??= e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'Your code got stuck in a single call that never came back, so it was stopped.' : /call stack/.test(e?.message) ? 'Your code is nested too deeply, so it was stopped.' : 'Your code broke the engine it runs in, so it was stopped.';
    return null;
  }

  // ---- only inside into()
  fault(h) {
    if (this.late) this.bank = 5;
    const r = this.vm.callFunction(this.doors.why, this.vm.undefined, h);
    h.dispose();
    let m = null;
    if (r.error) r.error.dispose(); else { m = this.vm.getString(r.value); r.value.dispose(); }
    if (m === LONG) this.late = true;
    if (/^InternalError: out of memory/.test(m)) this.sick = true;
    this.error ??= m || 'Your code threw something that could not be read.';
    return null;
  }
  call(n, ...a) { const r = this.vm.callFunction(this.doors[n], this.vm.undefined, ...a); return r.error ? this.fault(r.error) : r.value; }
  sense(s) { const h = this.vm.newString(typeof s === 'string' ? s : JSON.stringify(s)); this.call('sense', h)?.dispose(); h.dispose(); }
  jobs() { const r = this.rt.executePendingJobs(4000); if (r.error) this.fault(r.error); }

  /** Starts a program. The old one is dropped; its reflexes stay only if asked. → null or what is wrong */
  run(code, sense, { keep = false } = {}) {
    if (this.record) this.record([code, JSON.stringify(sense), keep]);
    const text = bare(code);
    this.logs = []; this.busy = false; this.error = null;
    if (text.length > 60000) return (this.error = `That program is ${text.length} letters long. 60000 is the most.`);
    if (/(?<![\w$.])\d[\da-fxob_]*n(?![\w$])/i.test(text)) return (this.error = 'BigInt numbers like 10n do not work here. Use plain numbers.');
    if (!this.vm || this.sick || this.late) this.fresh();
    this.sick = this.late = false; this.trouble = 0;
    let ok = false;
    try {
      under(12000, () => this.into(START, () => {
        this.sense(sense);
        const c = this.call('start', keep ? this.vm.true : this.vm.false);
        if (!c) return;
        c.dispose();
        const r = this.vm.evalCode(`(async () => {${text}\n})()`, 'move.js');
        if (r.error) { this.fault(r.error); return; }
        this.call('run', r.value)?.dispose();
        r.value.dispose();
        ok = !this.late;
      }));
    } catch (e) { this.broken(e); }
    this.saved = SAVED;
    if (ok) { this.busy = true; return null; }
    this.stop(false);
    return (this.error ??= this.late ? LONG : 'Your code could not be started.');
  }

  /** 60 times a second → { q: orders, live: { key: [id, x, y, z] } } */
  tick(s) {
    if (this.record) { s = JSON.stringify(s); this.record(s); }
    const none = { q: [], live: {} };
    if (!this.vm) return none;
    this.saved = Math.min(SAVED, (this.saved ?? SAVED) + PER_TICK);
    this.late = false;
    const text = this.into(this.saved, () => {
      this.sense(s); this.jobs(); this.call('tick')?.dispose(); this.jobs();
      this.saved = Math.max(0, this.bank);
      if (this.late) this.bank = 5;
      const v = this.call('flush');
      if (!v) return null;
      const t = this.vm.getString(v);
      v.dispose();
      return t;
    });
    let o = null;
    try { o = JSON.parse(text); } catch { /* it had no time left to answer */ }
    if (this.late && ++this.trouble > 3) { this.error ??= LONG; this.stop(false); return none; }
    if (!o) return none;
    if (o.err) this.error ??= String(o.err);
    if (o.logs?.length) { this.logs.push(...o.logs.map(String)); this.logs.splice(0, Math.max(0, this.logs.length - 200)); }
    this.busy = !!o.busy; this.reflexes = o.reflexes | 0;
    return { q: o.q ?? [], live: o.live ?? {} };
  }

  stop(external = true) {
    if (external) this.record?.(null);
    this.into(50, () => { this.call('kill')?.dispose(); });
    this.busy = false; this.reflexes = 0;
  }
}
