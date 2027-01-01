// The voices of the crew. Nobody says words: what somebody writes is murmured with as many syllables as it has, and a feeling is a small
// phrase of its own. How a voice sounds follows from the body, what it is made of and the name, so it is always the same one.
import { hash, motif, phrase, voiceOf } from './port/voice.js';
import { utter } from './port/mill.js';

const known = new Map();

/** The voice of somebody. who: name or id, look: { body, material, manner, mouth, size, tall } */
export function voice(who = 'somebody', look = {}) {
  const key = `${who} ${look.body} ${look.material} ${look.manner} ${look.mouth} ${look.size} ${look.tall}`;
  if (!known.has(key)) { if (known.size > 60) known.clear(); known.set(key, voiceOf(look, String(who), [])); }
  return known.get(key);
}

// syllables, one after the other, on one stretch of samples
function sing(V, list, sr, r) {
  const parts = list.map((y) => [Math.round(y.t * sr), utter(V, y, sr, r)]),
    out = new Float32Array(Math.max(1, ...parts.map(([at, x]) => at + x.length)));
  for (const [at, x] of parts) for (let k = 0; k < x.length; k++) out[at + k] += x[k];
  return out;
}

/** What somebody writes, murmured. About a second, however long it is */
export function speak({ who, look, haste }, text, sr, r) {
  const V = voice(who, look), { list } = phrase(V, text, { r, haste });
  return sing(V, list, sr, r);
}

// Feelings as phrases: [semitones it starts from, over, to; seconds; vowel; how it begins; how loud; seconds of quiet after it]
const MOODS = {
  pleased: [[0, 3, 2, 0.1, 'm', 'nasal', 0.7, 0.01], [4, 8, 6, 0.24, 'a', 'open', 1, 0]],
  proud: [[-1, 1, 1, 0.12, 'a', 'soft', 0.8, 0.02], [4, 6, 5, 0.1, 'a', 'soft', 0.8, 0.02], [7, 10, 8, 0.32, 'a', 'open', 1, 0]],
  puzzled: [[1, -2, -2, 0.2, 'm', 'nasal', 0.7, 0.03], [-2, 0, 6, 0.27, 'u', 'nasal', 0.8, 0]],
  startled: [[3, 13, 9, 0.15, 'a', 'open', 1, 0]],
  greet: [[2, 5, 4, 0.12, 'e', 'air', 0.8, 0.01], [7, 8, 2, 0.24, 'o', 'glide', 1, 0]],
  bye: [[5, 6, 4, 0.14, 'a', 'soft', 0.8, 0.03], [1, 2, -3, 0.26, 'a', 'soft', 0.8, 0]],
  effort: [[-4, -2, -5, 0.24, 'u', 'nasal', 0.9, 0.06], [-5, -4, -9, 0.17, 'u', 'air', 0.5, 0]],
  sad: [[2, 1, -3, 0.24, 'o', 'open', 0.8, 0.02], [-3, -4, -9, 0.34, 'u', 'glide', 0.6, 0]],
  think: [[-2, -1, -3, 0.42, 'm', 'nasal', 0.7, 0]],
  laugh: [[6, 8, 5, 0.075, 'a', 'air', 0.8, 0.045], [5, 7, 4, 0.075, 'a', 'air', 1, 0.045], [3, 5, 2, 0.08, 'a', 'air', 0.8, 0.05],
    [1, 3, -1, 0.1, 'a', 'air', 0.6, 0]],
  yes: [[0, 1, 0, 0.1, 'm', 'nasal', 0.7, 0.03], [3, 5, 4, 0.17, 'm', 'nasal', 0.9, 0]],
  no: [[3, 3, 2, 0.12, 'm', 'nasal', 0.8, 0.04], [-2, -2, -4, 0.2, 'm', 'nasal', 0.8, 0]],
};
export const FEELINGS = Object.keys(MOODS);

export function mood({ who, look }, name, sr, r) {
  const V = voice(who, look), at = (st) => V.hz * 2 ** (st / 12), own = 0.82 + 0.36 * ((hash(`${who}|${name}`) % 100) / 100), list = [];
  // its own two notes
  if ((name === 'greet' || name === 'bye') && r() < 0.5) return sing(V, motif(V, null, { back: name === 'bye' }).list, sr, r);
  let t = 0;
  for (const [from, over, to, d, v, on, s, rest] of MOODS[name] ?? MOODS.yes) {
    const k = own * r.between(0.92, 1.08), long = (d * r.between(0.9, 1.15)) / (V.rate / 5) ** 0.4, f0 = at(from * k), f2 = at(to * k);
    list.push({ t, d: long, f0, f1: at(over * k), f2, v, w: v, on, s, a: 0.55 + 0.45 * s,
      air: name === 'effort' ? 0.5 : name === 'startled' ? 0.25 : 0, bright: name === 'startled' ? 0.6 : 0, last: false,
      ask: name === 'puzzled' ? 1 : 0 });
    t += long + rest * r.between(0.8, 1.3);
  }
  list.at(-1).last = true;
  return sing(V, list, sr, r);
}
