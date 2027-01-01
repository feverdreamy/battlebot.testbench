// What colour everything is, triangle by triangle: the windings of a motor copper, a steel tooth bright on a painted
// body, bare metal where a hole was drilled through the paint.
//
//   looksOf({ mesh, look, colour, paint, lead }) → { look, colour, tints }
//     mesh     solid.getMesh()
//     look     of the bare material
//     colour   of the whole thing where nothing else was painted on it, or null
//     lead     for components: { look, colour } of the biggest piece, the one a colour given to the item goes on
//     tints    [{ from, to, look, colour, moves }], every triangle in one of them, or null when it is all one thing.
//              Then look and colour say it all; otherwise they are those of most of it
//   colourIn(paint, name) → '#rrggbb' for base, accent, trim, a colour of its own or a plain name such as red, or null
//   coatOf(part) → the colour of the last step that painted all of it, or null

import { wasm } from './geometry.js';
import { tintsOf } from './catalog.js';

const HEX = /^#[0-9a-f]{3,8}$/i;

// What a tin of paint is called, for who does not think in hex
const TINS = {
  black: '#1c1c1c', white: '#f1f0ea', grey: '#8a8d90', gray: '#8a8d90', silver: '#b9bdc1', red: '#c8281e', orange: '#e8680f', yellow: '#f2c014',
  green: '#2f8a3c', lime: '#8fce2a', teal: '#16877f', cyan: '#19a9c4', blue: '#2458b8', navy: '#1b2a4e', purple: '#6b3fa0', violet: '#7d4bc0',
  magenta: '#c0298c', pink: '#ee7fae', brown: '#6d4527', tan: '#c5a273', beige: '#d9cba8', cream: '#efe5c6', gold: '#c79a2e', olive: '#6b6f2a',
  maroon: '#6e1f28', turquoise: '#2bb5a8',
};

export function colourIn(paint, name) {
  if (!name) return null;
  const asked = String(paint?.[name] ?? name).trim();
  return HEX.test(asked) ? asked : TINS[asked.toLowerCase()] ?? null;
}

export function coatOf(part) {
  const step = (part?.steps ?? []).findLast((s) => /^(paint|colou?r)$/i.test(s?.do ?? '') && !s.mask);
  return step ? step.colour ?? step.color ?? null : null;
}

const same = (a, b) => a.look === b.look && a.colour === b.colour && a.moves === b.moves;

export function looksOf({ mesh, look = 'aluminium', colour = null, paint = {}, lead = null }) {
  const runs = [];
  for (const run of tintsOf(mesh, wasm())) {
    const main = lead && run.look === lead.look && run.colour === (lead.colour ?? null);
    const its = lead ? (main && colour) || run.colour : colourIn(paint, run.colour) ?? colour;
    const next = { from: run.from, to: run.to, look: run.look ?? look, colour: its ?? null, moves: run.moves };
    const last = runs.at(-1);
    if (last && same(last, next)) last.to = next.to;
    else runs.push(next);
  }
  if (!runs.length) return { look, colour, tints: null };
  if (lead) return { look: lead.look, colour: colour ?? lead.colour ?? null, tints: runs };
  if (runs.length === 1 && !runs[0].moves) return { look: runs[0].look, colour: runs[0].colour, tints: null };
  const most = biggest(mesh, runs);
  return { look, colour: most.colour, tints: runs };
}

// The look that covers most of the surface
function biggest({ vertProperties: v, triVerts, numProp }, runs) {
  const all = [];
  for (const run of runs) {
    let area = 0;
    for (let t = run.from * 3; t < run.to * 3; t += 3) {
      const [a, b, c] = [triVerts[t] * numProp, triVerts[t + 1] * numProp, triVerts[t + 2] * numProp];
      const [ux, uy, uz] = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]];
      const [wx, wy, wz] = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
      area += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    }
    const seen = all.find((o) => same(o, run));
    if (seen) seen.area += area; else all.push({ ...run, area });
  }
  return all.reduce((m, o) => (o.area > m.area ? o : m));
}
