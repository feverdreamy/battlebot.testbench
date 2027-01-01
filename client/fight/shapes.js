// New shapes ahead of time. A cut leaves a part with a new surface, and working out how that surface is seen (smooth and sharp corners, the bevel, the
// millimetres round the cut that glow and have lost their paint: look/skin.js) takes 5 to 130 ms: a picture that stands still at the very moment of the
// blow. But the tape knows its cuts before they are seen, so a worker makes them while there is time.
//
//   const shapes = new Shapes()       shapes.begin(tape, fighters)       shapes.ahead(t) in every picture       shapes.dispose()
//
// What is ready hangs on the mesh of the event: mesh.raw = { v, i, fresh, ready }, and look/skin.js takes it from there if it was made for the same look.
// It stays there: what is shown again is not worked out again, and neither are the machines when they are made anew for that. Where there is no worker,
// or it is late, everything goes as it did before.
import { decodeMesh } from '../look/skin.js';
import { threadAt } from '../threads.js';
import { lookIndex, PAINT } from '../look/surface.js';

const AHEAD = 9, AT_ONCE = 6;                                 // s of the fight, and how many wait at the worker at one time

export class Shapes {
  constructor(address = threadAt('fight/shaper.js')) { this.n = 0; this.waiting = new Map(); this.made = 0; this.late = 0; this.address = address; this.worker = undefined; }

  begin(tape, fighters) {
    this.tape = tape; this.fighters = fighters; this.next = 0; this.waiting.clear(); this.known = new Map(); this.plain = [];
    fighters.forEach((f, side) => { for (const item of f.built.states) {
      if (item.suit || item.mover || item.coil || item.clear && item.tints) continue;               // these are put together out of several
      const options = { look: lookIndex(item.spec.look), colour: item.tint, paint: item.mode, rim: item.spec.look === 'titanium' && item.mode === PAINT.raw };
      const band = !item.bolts?.length && f.model?.drives?.find((d) => d.band?.item === item.id)?.band;
      this.known.set(`${side}:${item.id}`, { options, band, raw: item.whole, tints: item.tints, said: false }); if (!f.pool && item.spec.mesh && !item.spec.mesh.raw) this.plain.push([`${side}:${item.id}`, item]);
    } });
  }

  thread() {
    if (this.worker !== undefined) return this.worker;
    try {
      const w = this.worker = new Worker(this.address, { type: 'module' });
      w.onmessage = ({ data }) => { const raw = this.waiting.get(data.n); this.waiting.delete(data.n); if (raw && data.skin) { raw.ready = new Ready(data.skin, data.options, data.tinted); this.made++; } };
      w.onerror = () => { this.worker = null; this.waiting.clear(); w.terminate(); };              // no such file: as before
    } catch { this.worker = null; }
    return this.worker;
  }

  ahead(t) {
    if (!this.tape || this.worker === null) return; const { events } = this.tape;
    while (this.waiting.size < AT_ONCE && this.next < events.length && events[this.next].t < t + AHEAD) {
      const e = events[this.next++]; if (!e.item || !(e.mesh || e.left)) continue; const key = `${e.side ?? e.on}:${e.item}`;
      if (e.e === 'split') { if (e.left) this.ask(key, e.left); } else if (e.mesh) this.ask(key, e.mesh);
    }
    // nothing due: the machines as they came in, for the moment when something is shown once more. Not those that have a pool (look/pool.js): their surfaces are kept there
    while (!this.waiting.size && this.plain.length) { const [key, item] = this.plain.pop(), of = this.known.get(key); item.spec.mesh.raw = item.whole; this.send(item.whole, { key: `${key} new`, raw: item.whole, options: of.options, tints: of.tints }); }
  }

  ask(key, mesh) {
    const of = this.known.get(key); if (!of || mesh.raw || mesh.tints) return; const raw = mesh.raw = decodeMesh(mesh), first = of.said || !of.tints ? null : { raw: of.raw, tints: of.tints }; of.said = true;
    this.send(raw, { key, raw, options: of.options, first, band: of.band });
  }

  send(raw, job) { const w = this.thread(); if (!w) return; const n = ++this.n; this.waiting.set(n, raw); w.postMessage({ n, ...job }); }

  dispose() { this.worker?.terminate(); this.worker = undefined; this.waiting.clear(); this.tape = this.fighters = null; }
}

class Ready {
  constructor(skin, options, tinted) { Object.assign(this, { skin, options, tinted }); }
  // Only what was made for the same material, paint and colour will do
  fits({ look, colour, paint, scale, rim, tints }) { const o = this.options; return look === o.look && paint === o.paint && rim === o.rim && scale === 0.001 && !!tints === this.tinted && `${colour}` === `${o.colour}`; }
}
