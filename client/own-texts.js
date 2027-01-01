// three.js keeps one set of shader texts (ShaderChunk) for everything on a page, but the page has several pictures, and each is lit in its own way:
// the house by its light map and probes (look-lab/chunks.js), the box by lamps that go on and off (box/rig.js), the drawing by neither.
//
//   ownTexts(renderer, { name: text, ... })      from now on this renderer, and no other, makes its shaders with these texts
//
// Whoever writes into ShaderChunk itself changes the others too: the box then waited for a picture of the corners that only the house
// has, and the graphics card drew neither machines nor floor.
import { ShaderChunk } from 'three';

const own = new WeakMap();

export function ownTexts(renderer, texts) {
  const mine = own.get(renderer);
  if (mine) { Object.assign(mine, texts); return; }
  const now = { ...texts };
  own.set(renderer, now);
  // every shader is made inside one of these two (compileAsync calls compile)
  for (const name of ['render', 'compile']) {
    const was = renderer[name];
    renderer[name] = function (...all) {
      const before = {};
      for (const k in now) { before[k] = ShaderChunk[k]; ShaderChunk[k] = now[k]; }
      try { return was.apply(this, all); } finally { Object.assign(ShaderChunk, before); }
    };
  }
}
