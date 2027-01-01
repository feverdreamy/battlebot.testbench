// Makes what the page loads out of a folder of recorded sounds (WAV and sounds.json, as SOUND PROMPT.md orders them).
//   node tools/sounds.mjs [folder] [--out public/sounds] [--all] [--quiet]        folder: the project's own sounds/ when none is named
//   … --part 2/6   only every sixth recording, beginning with the second: start six of these side by side, and afterwards one without
//                  --part, which finds everything made and writes the list
//
// What is made is written down after every few files, so a run that was stopped goes on where it was.
// Run it again whenever sounds were added: only files that changed are made anew. Writes into public/sounds:
//   *.ogg          Opus. A recording at 96 kHz is written at half its speed, so that a browser that only knows 48 kHz keeps what lies above
// 24 kHz (client/sound/files.js puts the speed right). A loop has a bit of its own end before it and of its beginning after it
//   sounds.json    what the page has to know about each: kind, loudness, speed, how many samples; hold: at how many of them a second the
//                  page keeps it (24000 or 32000 of the 48000), where nothing is lost by that
//   credits.json   who has to be named
// and report.txt beside the script's own notes (made.json): everything that breaks a rule of the order, what is still missing, the sizes.
// The recordings themselves are never touched.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tidy } from '../client/sound/dsp.js';
import { bend } from '../client/sound/files.js';
import { average, loudness, peak } from '../client/sound/measure.js';
import { credits } from './sounds.credits.mjs';
import { check, compare, foreign, rejoin, without } from './sounds.check.mjs';
import { LINES, lineOf } from './sounds.list.mjs';

const VERSION = 8;                                               // one more: everything is made anew
const ROLL = 4800;                                               // samples of itself a loop gets at either end
const BATCH = 24, TOGETHER = 2;                                  // files for one ffmpeg, and how many of those run side by side
const round = (x, n = 2) => Number(x.toFixed(n));

/** Reads a WAV file of 16, 24 or 32 bit, whole numbers or not -> { sr, bits, channels: [Float32Array] } */
export function readWav(bytes) {
  if (bytes.toString('latin1', 0, 4) !== 'RIFF') throw new Error('is no WAV file');
  let at = 12, form = null, data = null;
  while (at + 8 <= bytes.length) {
    const kind = bytes.toString('latin1', at, at + 4), size = bytes.readUInt32LE(at + 4);
    if (kind === 'fmt ')
      form = {
        code: bytes.readUInt16LE(at + 8), count: bytes.readUInt16LE(at + 10), sr: bytes.readUInt32LE(at + 12),
        bits: bytes.readUInt16LE(at + 22)
      };
    // the longer kind of header says further down what is really in it
    if (kind === 'fmt ' && form.code === 0xfffe && size >= 26) form.code = bytes.readUInt16LE(at + 32);
    if (kind === 'data') data = bytes.subarray(at + 8, Math.min(bytes.length, at + 8 + size));
    at += 8 + size + (size & 1);
  }
  if (!form || !data) throw new Error('has no sound in it');
  const { count, sr, bits, code } = form, wide = bits / 8, n = Math.floor(data.length / wide / count), whole = 2 ** (bits - 1);
  if (!(code === 1 && [16, 24, 32].includes(bits)) && !(code === 3 && [32, 64].includes(bits)))
    throw new Error(`is a kind of WAV that cannot be read here (kind ${code}, ${bits} bit): 24 bit whole numbers are what is needed`);
  if (!n) throw new Error('has no sound in it');
  // 1 sample at a time is quick enough
  const read = code === 1 ? (k) => data.readIntLE(k, wide) / whole : bits === 64 ? (k) => data.readDoubleLE(k) : (k) => data.readFloatLE(k);
  return {
    sr, bits, channels: Array.from({ length: count }, (_, c) => Float32Array.from({ length: n }, (_, k) => read((k * count + c) * wide)))
  };
}

/** What has to be done to a recording before it can be used -> the samples as they will be played. says: what was done */
function mend(wav, line, entry, says) {
  let { channels, sr } = wav;
  if (!line.stereo && channels.length > 1) {
    const n = channels.length;
    channels = [channels[0].map((_, k) => channels.reduce((a, x) => a + x[k], 0) / n)];
    says.push('is stereo and was mixed to one channel');
  }
  if (line.loop) {
    const tone = foreign(channels[0], sr, entry.rpm);
    if (tone && /^engine/.test(line.name)) {
      channels = channels.map((x) => without(x, sr, tone.hz));
      says.push(`has a steady tone of ${tone.hz.toFixed(1)} Hz that belongs to none of its turns and carries ${Math.round(tone.share * 100)} % of its energy: taken out in the game's copy`);
    }
    return channels;
  }
  // silence after it has died away (and before it begins) costs a voice and says nothing
  const top = peak(channels), first = channels[0].findIndex((_, k) => channels.some((x) => Math.abs(x[k]) > top * 0.003)); let last = 0;
  for (const x of channels) for (let k = x.length - 1; k > last; k--) if (Math.abs(x[k]) > top * 0.0006) { last = k; break; }
  const from = first > sr * 0.002 ? first - Math.round(sr * 0.0005) : 0;
  const cut = channels[0].length / sr - last / sr - 0.015;
  if (cut > 0.1) says.push(`has ${cut.toFixed(1)} s of silence at its end: cut off`);
  // and what is 56 dB under its loudest instant is lost behind any machine: it only takes up memory
  let heard = 0; for (const x of channels) for (let k = last; k > heard; k--) if (Math.abs(x[k]) > top * 0.0016) { heard = k; break; }
  const to = Math.min(channels[0].length, heard + Math.round(sr * 0.03));
  return channels.map((x) => tidy(x.slice(from, to), sr, { fadeIn: 0, fadeOut: 0.028, floor: 0 }));
}

// At how many samples a second the page may keep it, of the 48000 in the file: a hum with nothing up there needs half the memory.
// -> 24000, 32000 or nothing. What is lost has to lie `far` dB under the whole
function holdOf(channels, sr, line) {
  const p = average(channels[0], 4096), all = p.reduce((a, v) => a + v, 0), far = line.stereo ? -28 : line.loop ? -32 : -36;
  for (const rate of [24000, 32000]) {
    if (line.fine && rate < 32000) continue;                     // slow motion brings down what lies up there
    const edge = Math.floor((0.46 * rate * p.length) / 24000); let lost = 0;
    for (let k = edge; k < p.length; k++) lost += p[k];
    if (10 * Math.log10(lost / all + 1e-12) < far) return rate;
  }
  return 0;
}

// for ffmpeg: a loop goes on for a bit beyond both of its ends, so that no window of its length has a join in it
function rolled(x, loop) {
  if (!loop) return x;
  const out = new Float32Array(x.length + 2 * ROLL);
  for (let k = 0; k < out.length; k++) out[k] = x[(k - ROLL + 4 * x.length) % x.length];
  return out;
}

// bits a second of what is written; a recording at half its speed takes twice the time
function rateOf(line, seconds) {
  const one = line.loop ? 64 : line.fine ? (seconds < 0.7 ? 96 : 60) : line.folder === 'g-menus' || line.folder === 'f-workshop' ? 56 : 72;
  return Math.round(one * (line.stereo ? 1.5 : 1));
}

const run = (args) => new Promise((yes, no) => {
  const child = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); let text = '';
  child.stderr.on('data', (d) => { text += d; });
  child.on('error', () => no(new Error('ffmpeg is needed to make the sounds and was not found.')));
  child.on('exit', (code) => (code ? no(new Error(`ffmpeg: ${text.slice(-600)}`)) : yes()));
});

async function encode(jobs, work) {
  const packs = []; for (let k = 0; k < jobs.length; k += BATCH) packs.push(jobs.slice(k, k + BATCH));
  await Promise.all(Array.from({ length: TOGETHER }, async () => {
    for (let pack = packs.shift(); pack; pack = packs.shift()) {
      const into = [], out = [];
      pack.forEach(({ stem, channels, kbps, target }, k) => {
        const n = channels[0].length, all = new Float32Array(n * channels.length), raw = path.join(work, `${stem}.raw`);
        channels.forEach((x, c) => { for (let i = 0; i < n; i++) all[i * channels.length + c] = x[i]; });
        fs.writeFileSync(raw, new Uint8Array(all.buffer));
        into.push('-f', 'f32le', '-ar', '48000', '-ac', String(channels.length), '-i', raw);
        out.push('-map', `${k}:a`, '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'on', '-application', 'audio', '-map_metadata', '-1',
          '-fflags', '+bitexact',
          '-flags:a', '+bitexact', target);
      });
      await run(['-hide_banner', '-loglevel', 'error', '-y', ...into, ...out]);
      for (const { stem } of pack) fs.rmSync(path.join(work, `${stem}.raw`), { force: true });
    }
  }));
}

// the notes of this script, and those of its parts: what is made already
function known(to) {
  const files = {}, parts = fs.readdirSync(to).filter((f) => /^made(\.\d+)?\.json$/.test(f));
  for (const f of parts) {
    try { const one = JSON.parse(fs.readFileSync(path.join(to, f), 'utf8')); if (one.version === VERSION) Object.assign(files, one.files); }
    catch { /* half written: its files are made once more */ }
  }
  return { files, parts: parts.filter((f) => f !== 'made.json') };
}

export async function sounds({ from, to, all = false, part = null, log = console.log }) {
  const began = performance.now(), worked = process.cpuUsage(), notes = path.join(to, part ? `made.${part[0]}.json` : 'made.json'); let list;
  try { list = JSON.parse(fs.readFileSync(path.join(from, 'sounds.json'), 'utf8')); if (!Array.isArray(list)) throw new Error('it is no list'); }
  catch (error) { throw new Error(`${path.join(from, 'sounds.json')} cannot be read, nothing was changed: ${error.message}`); }
  fs.mkdirSync(to, { recursive: true });
  const was = all ? { files: {}, parts: known(to).parts } : known(to);
  if (part) list = list.filter((_, k) => k % part[1] === part[0] - 1);
  const made = {}, jobs = [], wrong = [], waves = new Map();     // wrong: what cannot be used at all
  const work = path.join(to, `.work${part ? part[0] : ''}`); fs.mkdirSync(work, { recursive: true }); let before = null;
  const save = (done) => fs.writeFileSync(notes, JSON.stringify({ version: VERSION, files: done }));

  for (const entry of list) {
    if (!entry?.file) { wrong.push([entry?.name ?? 'an entry', 'names no file']); continue; }
    entry.file = entry.file.replaceAll('\\', '/'); if (/^mixes\//.test(entry.file)) continue;
    const stem = path.basename(entry.file).replace(/\.wav$/i, ''), full = path.join(from, entry.file);
    const kind = stem.replace(/_\d+$/, ''), line = lineOf(kind);
    if (!line) { wrong.push([entry.file, 'has a name that is not in the order']); continue; }
    if (!fs.existsSync(full)) { wrong.push([entry.file, 'is in the list and not on the disk']); continue; }
    if (!entry.source || !entry.licence) { wrong.push([entry.file, 'has no source or no licence written down: left out']); continue; }
    if (/\bN[CD]\b|non-?commercial|no derivat|all rights reserved/i.test(`${entry.licence} ${entry.source}`)) {
      wrong.push([entry.file, `may not be used in a game that could be sold (${entry.licence}): left out`]); continue;
    }
    const bytes = fs.readFileSync(full),
      mark = createHash('sha1').update(bytes).update(JSON.stringify([entry.rpm, entry.speed, entry.load])).digest('hex').slice(0, 16);
    const target = path.join(to, `${stem}.ogg`), old = was.files[stem];
    if (old?.mark === mark && fs.existsSync(target)) { made[stem] = old; continue; }
    let wav; try { wav = readWav(bytes); } catch (error) { wrong.push([entry.file, error.message]); continue; }
    const says = []; let facts = check(wav, line, entry, says);
    if (line.loop && /^clicks/.test(facts.broken ?? '')) {       // a small fault, and it can be put right in the game's copy
      const better = { ...wav, channels: rejoin(wav.channels, wav.sr) }, anew = [], now = check(better, line, entry, anew);
      if (!now.broken) { const ms = Math.round(((wav.channels[0].length - better.channels[0].length) / wav.sr) * 1000);
        says.splice(0, says.length, ...anew, `clicks where it goes round: joined anew in the game's copy, ${ms} ms shorter`); wav = better; facts = now; }
    }
    if (facts.broken) { wrong.push([entry.file, `${facts.broken}: left out, the computed sound stays`]); continue; }
    // What was only brought up to 96 kHz loses nothing at 48, nor does a loop: in slow motion the machines are heard without their top
    const sr = wav.sr >= 88200 && !line.loop && facts.above > -55 ? 96000 : 48000;
    if (wav.sr !== sr) wav = { ...wav, sr, channels: wav.channels.map((x) => again(x, wav.sr, sr, line.loop)) };
    const channels = mend(wav, line, entry, says), samples = channels[0].length, seconds = samples / sr;
    const lufs = loudness(channels, sr, line.loop ? seconds : 0.2), hold = holdOf(channels, sr, line);
    made[stem] = {
      mark, says, file: entry.file, line: `${line.name}|${line.is}`, look: facts.look, credit: [entry.source, entry.licence],
      page: {
        file: `${stem}.ogg`, name: line.name, ...(line.is ? { is: line.is } : {}), samples, ...(sr !== 48000 ? { rate: sr } : {}), ...(hold ? { hold } : {}),
        ...(line.loop ? { loop: ROLL } : {}),
        ...(channels.length > 1 ? { wide: 1 } : {}), lufs: round(lufs, 1), ...(entry.rpm ? { rpm: facts.rpm ?? entry.rpm } : {}),
        ...(facts.tone ? { tone: Math.round(facts.tone) } : {}),
      },
    };
    waves.set(stem, true);
    jobs.push({ stem, target, kbps: rateOf(line, seconds), channels: channels.map((x) => rolled(x, line.loop)) });
    // the whole folder does not fit into memory: while one part is written the next is read
    if (jobs.length >= BATCH * (part ? 1 : TOGETHER)) {
      await before; const done = { ...made };
      before = encode(jobs.splice(0), work).then(() => save(done)); before.catch(() => {});
    }
  }
  await before; await encode(jobs, work); fs.rmSync(work, { recursive: true, force: true });
  for (const m of Object.values(made)) m.page.bytes = fs.statSync(path.join(to, m.page.file)).size;
  if (part) { save(made); log(`part ${part.join('/')}: ${Object.keys(made).length} sounds, ${waves.size} new${wrong.map((w) => `\n  ${w.join(' ')}`).join('')}`); return { made, wrong }; }

  // what is no longer in the list goes, but only what this script has made
  for (const [stem, m] of Object.entries(was.files)) if (!made[stem]) fs.rmSync(path.join(to, m.page.file), { force: true });
  const onDisk = fs.readdirSync(from, { recursive: true }).map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => /\.wav$/i.test(f) && !f.startsWith('mixes/'));
  for (const f of onDisk) if (!list.some((e) => e.file === f)) wrong.push([f, 'is on the disk and not in the list']);

  const thanks = credits(Object.values(made).map((m) => m.credit));
  fs.writeFileSync(path.join(to, 'sounds.json'), `[\n${Object.values(made).map((m) => JSON.stringify(m.page)).join(',\n')}\n]\n`);
  fs.writeFileSync(path.join(to, 'credits.json'), `${JSON.stringify(thanks, null, 1)}\n`);
  save(made); for (const f of was.parts) fs.rmSync(path.join(to, f), { force: true });
  const used = process.cpuUsage(worked),
    text = report(made, wrong, waves.size, (performance.now() - began) / 1000, (used.user + used.system) / 1e6);
  fs.writeFileSync(path.join(to, 'report.txt'), text);
  log(text);
  return { made, wrong, fresh: waves.size, text, credits: thanks };
}

// the same with another number of samples a second. A loop goes on beyond its ends, so its join stays what it was
function again(x, from, to, loop) {
  const n = Math.round((x.length * to) / from), pad = 256; if (!loop) return bend(x, from / to, n);
  return bend(Float32Array.from({ length: x.length + 2 * pad }, (_, k) => x[(k - pad + 4 * x.length) % x.length]), x.length / n, n, pad);
}

// --- the report ------------------------------------------------------------------------------------------------------

function report(made, wrong, fresh, seconds, worked) {
  const out = [], files = Object.values(made), size = files.reduce((a, m) => a + m.page.bytes, 0),
    mb = (x) => (x / 1e6).toFixed(x < 1e6 ? 2 : 1);
  const told = files.filter((m) => m.says.length), pairs = compare(files),
    miss = LINES.map((l) => [l, l.many - files.filter((m) => m.line === `${l.name}|${l.is}`).length]).filter(([, n]) => n > 0);
  out.push(`${files.length} sounds, ${fresh} of them new or changed, ${mb(size)} MB for the page, in ${seconds.toFixed(0)} s (${worked.toFixed(1)} s of them work of this script).`);
  const long = ([l]) => (l.least + l.most) / 2,
    rest = miss.reduce((a, [l, n]) => a + n * long([l]) * (l.fine ? 2 : 1) * rateOf(l, long([l])) * 125, 0);
  out.push(`${miss.reduce((a, [, n]) => a + n, 0)} of ${LINES.reduce((a, l) => a + l.many, 0)} ordered sounds are still missing. With all of them: about ${mb(size + rest)} MB.`,
    '');
  if (wrong.length) out.push('NOT USED', ...wrong.map(([file, why]) => `  ${file} ${why}`), '');
  out.push('AGAINST THE ORDER', ...(told.length ? told.flatMap((m) => [`  ${m.file}`, ...m.says.map((s) => `      ${s}`)]) : ['  nothing']),
    '');
  if (pairs.length) out.push('BESIDE EACH OTHER', ...pairs.map((s) => `  ${s}`), '');
  const byName = new Map();
  for (const [l, n] of miss)
    byName.set(`${l.folder} ${l.name}`, [...(byName.get(`${l.folder} ${l.name}`) ?? []), `${l.is || ''}${n > 1 ? ` ×${n}` : ''}`.trim()]);
  let folder = ''; out.push('STILL MISSING');
  for (const [key, kinds] of byName) {
    const [f, name] = key.split(' ');
    if (f !== folder) { folder = f; out.push(`  ${f}`); }
    out.push(`      ${name}: ${kinds.map((k) => k || '×1').join(', ')}`);
  }
  return `${out.join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  const root = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2), p = args.indexOf('--part');
  const part = p < 0 ? null : args.splice(p, 2)[1].split('/').map(Number), at = args.indexOf('--out');
  const to = path.resolve(at < 0 ? path.join(root, 'public/sounds') : args.splice(at, 2)[1]),
    from = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(root, 'sounds'));
  sounds({ from, to, part, all: args.includes('--all'),
    log: args.includes('--quiet') ? (t) => console.log(t.split('\n').slice(0, 2).join('\n')) : console.log })
    .catch((error) => { console.error(error.message); process.exit(1); });
}
