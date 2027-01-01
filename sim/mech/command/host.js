// The clock and the engine of the sandbox, from Testbench (sim/host.js), without its physics.
import nodeVm from 'node:vm';
import { newQuickJSWASMModule } from 'quickjs-emscripten';

// Node's own timeout can break off anything at all, but starting it takes a millisecond: only used when a new program begins.
// What runs in this context is our own call into QuickJS, never a word an agent wrote.
const box = nodeVm.createContext({ f: null });
const script = new nodeVm.Script('f()');
export const hard = (f, ms) => { box.f = f; try { return script.runInContext(box, { timeout: ms }); } finally { box.f = null; } };

/** ms this program really worked. */
export const used = () => { const u = process.threadCpuUsage ? process.threadCpuUsage() : process.cpuUsage(); return (u.user + u.system) / 1000; };
export const quick = () => newQuickJSWASMModule();
