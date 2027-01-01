// Everything the house is made of that lies ready on the server, and the bodies of its people. Each file is asked for once, and early:
// it is on its way while the page does something else.
import { bringSkin, order } from '../crew/figure.js';
import { readPacked } from './packed.js';
import { threadAt } from '../threads.js';

const LOOK = '/look/', TAILORS = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency ?? 4) / 4)));       // the page itself needs the others

export async function json(url) {
  const { body, ok } = await fetch(url);
  if (!ok) throw new Error(`${url} is not there`);
  return new Response(url.endsWith('.gz') ? body.pipeThrough(new DecompressionStream('gzip')) : body).json();
}

export class Files {
  constructor({ drawn = Promise.resolve(), shine = true } = {}) {
    Object.assign(this, { drawn, bodies: new Map(), wardrobe: null });
    this.room = Promise.all([readPacked(`${LOOK}room.set.bin`), readPacked(`${LOOK}room.light.bin`), shine ? readPacked(`${LOOK}room.shine.bin`).catch(() => null) : null]);
  }

  // what is only wanted after the first picture
  get aisle() { return (this._aisle ??= Promise.all([readPacked(`${LOOK}aisle.set.bin`), readPacked(`${LOOK}aisle.light.bin`)])); }
  get parts() { return (this._parts ??= json(`${LOOK}parts.json.gz`)); }
  get shelves() { return (this._shelves ??= json(`${LOOK}rooms.json`)); }

  // A body takes about five seconds to make. So it is looked for first: among those that lie ready (tools/bodies.mjs), then among
  // those this browser has made before. Whoever needs it (crew/figure.js) finds it by its key
  body(look) {
    const { key, message } = order(look);
    if (!this.bodies.has(key)) {
      const skin = this.find(key).catch(() => null).then((found) => found ?? this.sew(key, message));
      this.bodies.set(key, skin);
      bringSkin(key, skin.then(async (done) => { await this.drawn; return done; }));
    }
    return this.bodies.get(key);
  }

  async find(key) {
    this.wardrobe ??= json(`${LOOK}bodies/index.json`).catch(() => ({}));
    const file = (await this.wardrobe)[key];
    return file ? unpacked(await readPacked(`${LOOK}bodies/${file}`)) : kept('readonly', (store) => store.get(key));
  }

  // Made here, on threads of their own, two at a time. The next visit finds it
  async sew(key, message) {
    const skin = await tailors.make(message);
    kept('readwrite', (store) => store.put(skin, key)).catch(() => null);
    return skin;
  }
}

const unpacked = ({ groups: { fine, rough }, more }) => ({ fine: { ...fine, ...more.fine }, rough: { ...rough, ...more.rough } });

const tailors = {
  threads: [], jobs: new Map(), n: 0,
  make(message) {
    const n = ++this.n, thread = this.free();
    thread.busy++;
    return new Promise((ok, no) => { this.jobs.set(n, { ok, no, thread }); thread.postMessage({ n, ...message }); });
  },
  free() {
    const idle = this.threads.find((t) => !t.busy);
    if (idle || this.threads.length >= TAILORS) return idle ?? this.threads.reduce((a, b) => (b.busy < a.busy ? b : a));
    const thread = Object.assign(new Worker(threadAt('crew/port/tailor.js'), { type: 'module' }), { busy: 0 });
    thread.onmessage = ({ data }) => this.done(data);
    thread.onerror = (e) => { for (const [n, job] of this.jobs) if (job.thread === thread) this.done({ n, error: e.message || 'the thread that makes bodies stopped' }); };
    this.threads.push(thread);
    return thread;
  },
  done({ n, r, error }) {
    const { ok, no, thread } = this.jobs.get(n) ?? {};
    if (!thread) return;
    this.jobs.delete(n); thread.busy--;
    if (error) no(new Error(error)); else ok(r);
  },
};

// The drawer of the browser for bodies. Typed arrays go in as they are
let drawer = null;
function open() {
  drawer ??= new Promise((ok, no) => {
    const ask = indexedDB.open('kerf bodies', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore('skins');
    ask.onsuccess = () => ok(ask.result);
    ask.onerror = () => no(ask.error);
  });
  return drawer;
}
async function kept(mode, work) {
  const ask = work((await open()).transaction('skins', mode).objectStore('skins'));
  return new Promise((ok, no) => { ask.onsuccess = () => ok(ask.result); ask.onerror = () => no(ask.error); });
}
