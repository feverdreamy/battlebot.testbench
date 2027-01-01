// Who has to be named for the recorded sounds, out of the sources in sounds.json.
//   Work With Sounds   CC BY 4.0: the recording, who made it, the licence and that it was changed have to be named
//   BigSoundBank       CC0, by Joseph Sardin: nothing is asked for. He gets a line of thanks
import { NAME } from '../core/name.js';
const BY = 'https://creativecommons.org/licenses/by/4.0/';

// "MechanicalspringhammerATLAS4large" -> "Mechanical spring hammer ATLAS4large" cannot be guessed: names stay as they stand on the
// recording
function works(source) {
  const out = [];
  for (const m of source.matchAll(/Work With Sounds \(/g)) {
    let depth = 1, k = m.index + m[0].length;
    const from = k;
    for (; k < source.length && depth; k++) depth += source[k] === '(' ? 1 : source[k] === ')' ? -1 : 0;
    const inside = source.slice(from, k - 1), after = /^\s*\[([^\]]+)\]/.exec(source.slice(k))?.[1];
    // each may have its owner behind it, or one stands behind them all
    for (const part of inside.matchAll(/([^,[\]]+?)\s*(?:\[([^\]]+)\])?\s*(?:,|$)/g)) {
      const name = part[1].trim(), by = (part[2] ?? after ?? '').replace(/,?\s*CC BY 4\.0/, '').trim();
      if (name && !/^CC BY|notched out$/.test(name)) out.push([name, by]);            // the licence in the same brackets, a word on what was done to it
    }
  }
  // an owner that is only named once in a row of names belongs to those before it
  for (let k = out.length - 2; k >= 0; k--) if (!out[k][1]) out[k][1] = out[k + 1][1];
  return out;
}

/** list: [[source, licence], …] -> { short, long: [lines], recordings: [{ name, by }], check: [what nobody could make out] } */
export function credits(list) {
  const named = new Map(), check = new Set(); let sardin = false, own = false;
  for (const [source = '', licence = ''] of list) {
    for (const [name, by] of works(source)) if (!named.get(name)) named.set(name, by);
    if (/BigSoundBank|Joseph Sardin/i.test(source)) sardin = true;
    if (/original|own/i.test(source)) own = true;
    if (/CC BY(?!-)/.test(licence) && !works(source).length)
      check.add(`CC BY without a recording that could be named: ${source.slice(0, 90)}`);
    if (!/CC0|CC BY 4\.0|own work|public domain/i.test(licence)) check.add(`a licence this script does not know: ${licence}`);
  }
  for (const name of named.keys()) if ([...named.keys()].some((other) => name.startsWith(`${other} `))) named.delete(name);    // 'X electric winch drive': X, used for a winch
  const recordings = [...named].map(([name, by]) => ({ name, by }))
    .sort((a, b) => a.by.localeCompare(b.by) || a.name.localeCompare(b.name));
  for (const r of recordings) if (!r.by) check.add(`nobody is named for the recording ${r.name}`);
  const by = Map.groupBy(recordings, (r) => r.by), long = [];
  if (own) long.push(`Sounds of the machines made for ${NAME} by Neon.`);
  if (recordings.length) {
    long.push('With recordings from Work With Sounds, used under the licence CC BY 4.0. They were cut, filtered and layered with other sounds.');
    for (const [who, rows] of by) long.push(`${who || 'Work With Sounds (partner museum not noted)'}: ${rows.map((r) => r.name).join(', ')}.`);
    long.push(`Licence: ${BY}`);
  }
  if (sardin) long.push('Thank you to Joseph Sardin, whose BigSoundBank gives its recordings to everybody.');
  const short =
    [recordings.length ? `Recordings: Work With Sounds (${[...by.keys()].filter(Boolean).join(', ')}), CC BY 4.0, changed.` : '',
      sardin ? 'Thanks to Joseph Sardin, BigSoundBank.' : '']
    .filter(Boolean).join(' ');
  return { short, long, recordings, check: [...check] };
}
