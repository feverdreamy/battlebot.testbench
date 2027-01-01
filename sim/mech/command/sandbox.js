// Agent code runs in QuickJS compiled to WebAssembly: its own heap, no files, no network, a hard memory
// cap and a hard time budget per tick. It can only ask the motor layer for movement.
// Nothing an agent writes may stop the room: every way in goes through into(), which sets a deadline and
// keeps whatever goes wrong inside this one brain. Each brain has a copy of the engine to itself, so a copy
// that got damaged can be thrown away.
import { bare } from './bare.js';
import { DefaultIntrinsics } from 'quickjs-emscripten'; import { hard, used, quick } from './host.js';
import { PRELUDE } from './prelude.js';

const spare = []; let base = null, making = null, cell = -1; const now = () => performance.now();
const stock = async (n) => { while (spare.length < n) spare.push(await quick()); };
export async function initSandbox() { if (!base) { base = await quick(); cell = findCounter(base); if (cell < 0) console.error('sandbox: slow built-ins will be noticed late'); } await stock(6); return base; }
const take = () => { const q = spare.pop() || base; if (spare.length < 4) making ||= stock(6).catch((e) => console.error('sandbox:', e.message)).finally(() => { making = null; }); return q; };
// QuickJS looks at the clock once every 10000 steps, which is far too rarely when each step is a slow built-in. This finds where it counts them, so poll() can ask to be called sooner
function findCounter(q) { const c = q.newContext(); try { const see = () => new Int32Array(q.getWasmMemory().buffer, c.ctx.value, 128).slice(); c.evalCode('1').value.dispose(); const a = see(); c.evalCode('for (let i = 0; i < 1000; i++);').value.dispose(); const b = see(); return a.findIndex((v, i) => v > 9000 && v <= 10000 && v - b[i] >= 900 && v - b[i] <= 4000); } catch { return -1; } finally { c.dispose(); } }
// does it parse? Made into a function by the engine that will run it, never called, and in a copy that is thrown away
export function syntax(code) { const rt = base.newRuntime(), end = now() + 60; rt.setMemoryLimit(16 * 1024 * 1024); rt.setMaxStackSize(40 * 1024); rt.setInterruptHandler(() => now() > end); const c = rt.newContext(); try { const r = c.evalCode(`(async () => {${bare(code)}\n})`, 'move.js'); if (!r.error) { r.value.dispose(); return null; } const e = c.dump(r.error); r.error.dispose(); return e?.message ? `${e.name}: ${e.message}${/move\.js:(\d+)/.exec(e.stack || '') ? ` (line ${/move\.js:(\d+)/.exec(e.stack)[1]})` : ''}` : String(e); } catch { return 'SyntaxError: that could not be read'; } finally { try { c.dispose(); rt.dispose(); } catch {} } }
const LONG = 'Your code ran too long in one tick. Use await wait(...) inside loops.', FN = ['sense', 'tick', 'flush', 'start', 'run', 'kill', 'why'];

export class Brain {
  constructor() { this.error = null; this.logs = []; this.busy = false; this.reflexes = 0; this.fresh(); }
  fresh() {
    this.dispose(); this.q = take(); this.sound = true; this.sick = false; this.trouble = 0; this.heat = 0; const rt = (this.rt = this.q.newRuntime()); rt.setMemoryLimit(16 * 1024 * 1024); rt.setMaxStackSize(40 * 1024); rt.setInterruptHandler(() => this.poll()); this.allow(1e9);
    this.vm = rt.newContext({ intrinsics: { ...DefaultIntrinsics, Proxy: false, StringNormalize: false } }); this.at = cell < 0 ? 0 : (this.vm.ctx.value >> 2) + cell; const r = this.vm.evalCode(PRELUDE, 'prelude.js'); if (r.error) throw new Error('prelude: ' + JSON.stringify(this.vm.dump(r.error))); this.f = {}; for (const n of FN) this.f[n] = this.vm.getProp(r.value, n); r.value.dispose();
  }
  dispose() { const { q, rt, vm, f } = this; this.vm = this.rt = this.f = null; if (!vm || !this.sound) return; try { for (const n in f) f[n].dispose(); vm.dispose(); rt.dispose(); if (q !== base && spare.length < 8) spare.push(q); } catch {} }

  // ---- the clock
  allow(ms) { this.cuts = 0; this.more(ms); }
  more(ms) { this.last = now(); this.deadline = this.last + ms; this.steps = this.slow = 0; this.gap = 16; this.count(16); }
  count(n) { if (!this.at) return; if (!this.heap?.length) this.heap = new Int32Array(this.q.getWasmMemory().buffer); this.heap[this.at] = n; }
  // A computer that is busy elsewhere can keep us waiting, and that is not the program's fault. So being late is not enough: it must also have done a lot, or made several slow calls.
  // After breaking something off there are a few ms for whatever has to report it. Three times, and then nothing more until the next tick
  poll() {
    const t = now(), slow = t - this.last > 0.4; this.last = t; this.steps += this.gap; if (slow) this.slow++; this.gap = slow ? 1 : Math.min(this.gap * 4, 10000); this.count(this.gap);
    if (t < this.deadline || (this.steps < 30000 && this.slow < (t < this.deadline + 150 ? 10 : 4))) return false; this.late = true; if (++this.cuts < 4) this.more(4); return true;
  }
  into(ms, f) { if (!this.vm) return null; this.heap = null; this.allow(ms); try { return f(); } catch (e) { return this.broken(e); } }
  // the engine itself gave up (or was broken off): this copy can't be trusted any more
  broken(e) { this.sound = false; this.dispose(); this.busy = false; this.reflexes = 0; this.error ||= e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'Your code got stuck in a single call that never came back, so it was stopped.' : /call stack/.test(e?.message) ? 'Your code is nested too deeply, so it was stopped.' : 'Your code broke the engine it runs in, so it was stopped.'; return null; }

  // ---- inside into() only
  fault(h) { let m = null; if (this.late) this.allow(4); const r = this.vm.callFunction(this.f.why, this.vm.undefined, h); h.dispose(); if (r.error) r.error.dispose(); else { m = this.vm.getString(r.value); r.value.dispose(); } if (m === LONG) this.late = true; if (/^InternalError: out of memory/.test(m)) this.sick = true; this.error ||= m || 'Your code threw something that could not be read.'; return null; }
  call(n, ...a) { const r = this.vm.callFunction(this.f[n], this.vm.undefined, ...a); return r.error ? this.fault(r.error) : r.value; }
  sense(s) { const h = this.vm.newString(JSON.stringify(s)); this.call('sense', h)?.dispose(); h.dispose(); }
  jobs() { const r = this.rt.executePendingJobs(4000); if (r.error) this.fault(r.error); }

  // start a program; the old one is dropped (its reflexes stay only if asked)
  run(code, sense, { keep = false, again = false } = {}) {
    this.error = null; this.logs = []; this.busy = false; this.late = false; this.trouble = 0; this.heat = 0; const clean = bare(code); if (clean.length > 60000) return (this.error = `That program is ${clean.length} letters long. 60000 is the most.`);
    if (/(?<![\w$.])\d[\da-fxob_]*n(?![\w$])/i.test(clean)) return (this.error = 'BigInt numbers like 10n do not work here. Use plain numbers.');
    if (this.vm) this.into(10, () => { this.jobs(); if (this.rt.hasPendingJob()) this.sick = true; }); if (!this.vm || this.sick || this.late) this.fresh(); this.error = null; this.late = false; let ok = false; // something of the last program that will not let go
    try { hard(() => this.into(80, () => { this.sense(sense); const c = this.call('start', keep ? this.vm.true : this.vm.false); if (!c || !this.vm.dump(c)) { this.late = this.sick = true; return; } c.dispose(); const r = this.vm.evalCode(`(async () => {${clean}\n})()`, 'move.js'); if (r.error) return this.fault(r.error); this.call('run', r.value)?.dispose(); r.value.dispose(); ok = !this.late; }), 20000); } catch (e) { this.broken(e); }
    if (this.sick && !again && !this.error) return this.run(code, sense, { again: true }); if (ok) { this.busy = true; return null; } this.stop(); return (this.error ||= this.late ? LONG : 'Your code could not be started.');
  }
  tick(s) {
    const none = { q: [], live: {} }; if (!this.vm) { this.stop(); return none; } const t0 = now(), c0 = used(); this.late = false; let o = null;
    const text = this.into(14, () => { this.sense(s); this.jobs(); this.call('tick')?.dispose(); this.jobs(); this.allow(6); const v = this.call('flush'); if (!v) return null; const t = this.vm.getString(v); v.dispose(); return t; }); if (text != null) try { o = JSON.parse(text); } catch {} if (!this.vm) return none;
    if (!o) this.sick = true; if (!o || this.late) { if (++this.trouble > 3) { this.error ||= LONG; this.stop(); return none; } if (!o) return none; } else this.trouble = 0;
    const W = (this.window ||= { n: 0, wall: 0, cpu: 0 }); W.wall += Math.min(now() - t0, 120); W.cpu += used() - c0; if (++W.n >= 20) { this.heat = Math.max(0, this.heat + Math.min(W.wall, W.cpu) - 5 * W.n); W.n = W.wall = W.cpu = 0; } // twenty ticks at a time, because some systems only count used time in steps of 16 ms. The smaller of the two: a crowded computer is not the program's fault
    if (this.heat > 700) { this.error ||= 'Your code used too much time in every tick, so it was stopped. Do less in your reflexes.'; this.stop(); return none; } // a brain that is always busy would slow everybody down
    if (o.err) this.error ||= String(o.err); if (this.late) this.error ||= LONG; if (Array.isArray(o.logs) && o.logs.length) { this.logs.push(...o.logs.map(String)); if (this.logs.length > 200) this.logs.splice(0, this.logs.length - 200); } this.busy = !!o.busy; this.reflexes = o.reflexes | 0; return { q: Array.isArray(o.q) ? o.q : [], live: o.live || {} };
  }
  stop() { this.into(8, () => { this.call('kill')?.dispose(); }); this.busy = false; this.reflexes = 0; }
}
