// Plays a recording on a bench without any picture: for tests and measurements.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Scene } from 'three';
import { Crew } from '../crew/index.js';
import { Bench } from '../house/bench.js';
import { Tape } from './tape.js';

// Labels are painted on a canvas; without a page there is one that nobody can see
const nowhere = new Proxy(() => {}, { get: (_, key) => (key === 'width' ? 10 : key === Symbol.toPrimitive ? () => 0 : nowhere), set: () => true, apply: () => nowhere });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, getContext: () => nowhere, style: {} }) };

export function makeBench({ perform = true, calm = false, stock } = {}) {
  const scene = new Scene(), crew = perform ? new Crew(scene, {}) : null, bench = new Bench({ room: { name: 'Wick' }, crew, perform, calm, stock });
  scene.add(bench.group);
  return { scene, crew, bench };
}
// The same dice every time, so that what went wrong once can be looked at again
export function dice(seed) {
  let s = seed;
  Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const recording = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`../../public/film/${name}.json.gz`, import.meta.url))));
export { Tape };
