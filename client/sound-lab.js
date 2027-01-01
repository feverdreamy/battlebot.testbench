// A page for listening and looking: every sound of Kerf on a button, with its picture and its numbers.
//   sound.html                        play them, turn the knobs
//   sound.html?sheet=work             a sheet of pictures of one group (work, fight, voices, room, or names with commas)
// sound.html?scene=shop a whole scene through the mixing desk, worked out without a loudspeaker: loudness over time (shop, fight, yard,
// walls)
import { Desk } from './sound/desk.js';
import { desk, GROUPS, loop, play, RUNS, SHOTS } from './sound/index.js';
import { SCENES, eyeAt } from './sound/scenes.js';
import { make } from './sound/shots.js';
import { loudness, measure, spectrum } from './sound/measure.js';
import { STUFF } from './sound/matter.js';
import { FEELINGS } from './sound/voices.js';

const ask = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const el = (tag, set = {}, ...inside) => { const e = Object.assign(document.createElement(tag), set); e.append(...inside); return e; };
const SR = 48000, LOW = 40, HIGH = 16000;

// --- pictures --------------------------------------------------------------------------------------------------------

const INK = [[18, 20, 58], [35, 41, 122], [86, 104, 196], [160, 186, 232], [250, 250, 240]];
const ink = (u) => {
  const x = Math.max(0, Math.min(3.999, u * 4)), i = x | 0; return INK[i].map((a, k) => a + (INK[i + 1][k] - a) * (x - i));
};

/** Time to the right, pitch upwards (40 Hz to 16 kHz), brighter is louder; the outline of the sound below it */
function draw(canvas, x, sr, { range = 72, outline = 0.22 } = {}) {
  const w = canvas.width, tall = canvas.height, h = Math.round(tall * (1 - outline)), c = canvas.getContext('2d'), N = 2048,
    image = c.createImageData(w, h), cols = [];
  let top = -200;
  c.fillStyle = '#12143a'; c.fillRect(0, 0, w, tall);
  for (let i = 0; i < w; i++) {
    const p = spectrum(x, Math.round((i / w) * x.length - N / 2), N), col = new Float32Array(h);
    for (let j = 0; j < h; j++) {
      const f = (y) => LOW * (HIGH / LOW) ** (y / h), a = Math.max(1, Math.floor((f(h - 1 - j) * N) / sr)),
        b = Math.max(a + 1, Math.ceil((f(h - j) * N) / sr));
      let v = 0;
      for (let k = a; k < b; k++) v = Math.max(v, p[k] ?? 0);
      col[j] = 20 * Math.log10(v + 1e-9);
      if (col[j] > top) top = col[j];
    }
    cols.push(col);
  }
  cols.forEach((col,
    i) => { for (let j = 0; j < h; j++) {
      const [r, g, b] = ink((col[j] - top + range) / range), k = (j * w + i) * 4;
      image.data[k] = r;
      image.data[k + 1] = g;
      image.data[k + 2] = b;
      image.data[k + 3] = 255;
    } });
  c.putImageData(image, 0, 0);
  c.font = '11px "National Park", sans-serif';
  c.fillStyle = 'rgba(232,235,238,.7)';
  c.strokeStyle = 'rgba(232,235,238,.18)';
  for (const [f, word] of [[100, '100 Hz'], [1000, '1 kHz'], [10000, '10 kHz']]) {
    const y = Math.round(h - (h * Math.log(f / LOW)) / Math.log(HIGH / LOW)) + 0.5;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
    c.lineWidth = 3;
    c.strokeStyle = '#12143a';
    c.strokeText(word, w - 48, y - 3);
    c.fillText(word, w - 48, y - 3);
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(232,235,238,.18)';
  }
  let most = 1e-6; for (const v of x) most = Math.max(most, Math.abs(v)); c.fillStyle = '#e8ebee';
  for (let i = 0; i < w; i++) {
    let a = 0;
    for (let k = Math.floor((i / w) * x.length); k < ((i + 1) / w) * x.length; k++) a = Math.max(a, Math.abs(x[k]));
    const y = ((a / most) * (tall - h - 6)) / 2;
    c.fillRect(i, h + (tall - h) / 2 - y, 1, Math.max(1, 2 * y));
  }
}

const words = (m) =>
  `${m.seconds.toFixed(2)} s, ${m.lufs.toFixed(1)} LUFS, peak ${m.peak.toFixed(1)} dB, crest ${m.crest.toFixed(0)} dB, middle ${Math.round(m.middle)} Hz, 20 dB down after ${m.falls.toFixed(2)} s`;

// --- the page with the buttons ---------------------------------------------------------------------------------------

const near = { x: 0, y: 0, z: 1 }, running = new Map();
const knobs = { material: 'steel', force: 0.6, size: 0, speed: 1, away: 1, side: 0, mood: 'pleased', body: 'bunny' };

function told(name) {
  const o = { at: near, material: knobs.material, force: knobs.force, speed: knobs.speed }; if (knobs.size) o.size = knobs.size;
  if (name === 'voice') return { at: near, who: `lab ${knobs.body}`, look: { body: knobs.body }, mood: knobs.mood };
  if (name === 'hit' || name === 'crash')
    return { at: near, material: knobs.material, by: 'hard', energy: (name === 'crash' ? 40000 : 3000) * knobs.force ** 3 };
  return o;
}

function put() {
  const s = SHOTS[$('now').dataset.name] ?? RUNS[$('now').dataset.name] ?? { reach: 2 }, far = s.reach * knobs.away;
  near.x = far * Math.sin(knobs.side * 1.4);
  near.y = far * Math.cos(knobs.side * 1.4);
  near.z = 0;
}

function show(name, o) {
  const { at, ...rest } = o, made = make(name, rest, SR);
  $('now').dataset.name = name;
  $('now').textContent = name;
  draw($('picture'), made.channels[0], SR);
  $('numbers').textContent = words(measure(made.channels, SR));
  return made;
}

function press(name) {
  $('now').dataset.name = name;
  put();
  const o = told(name);
  if (o.speed === 1) delete o.speed;
  const made = show(name, o);
  play(name, { ...o, ready: Promise.resolve(made) });
}

function machineRow(name) {
  const run = RUNS[name], start = { ...run.of.start, ...run.start }, box = el('div', { className: 'machine' }),
    button = el('button', { textContent: name });
  const sliders = Object.entries(start).filter(([k, v]) => typeof v === 'number' && !['on', 'speed'].includes(k)).map(([k, v]) => {
    const most = {
      rpm: name === 'engine' ? 6000 : v > 0 ? v * 1.6 : 12000, v: 3, left: 14, right: 14, mass: v * 4 || 10, cylinders: 12, litres: 8,
      idle: 2000, most: 8000, load: name === 'roll' || name === 'gantry' ? v * 4 : 1, teeth: 6, poles: 10, gear: 30, radius: 0.8
    }[k] ?? (v > 1 ? v * 3 : 1);
    const input =
      el('input',
        {
          type: 'range', min: k === 'move' ? -1 : 0, max: most, step: most / 200, value: v,
          oninput: () => running.get(name)?.set({ [k]: +input.value })
        });
    return el('label', {}, `${k} `, input);
  });
  button.onclick = () => {
    if (running.has(name)) { running.get(name).stop(); running.delete(name); button.classList.remove('on'); return; }
    $('now').dataset.name = name;
    put();
    const first = Object.fromEntries(sliders.map((s) => [s.textContent.trim(), +s.querySelector('input').value]));
    running.set(name, loop(name, { ...first, material: knobs.material, at: run.group === 'room' ? null : near }));
    button.classList.add('on');
    show(name, { ...first, material: knobs.material, seconds: 3 });
  };
  box.append(button, ...sliders); return box;
}

function page() {
  const d = desk(); d.listen(eyeAt([0, 0, 0])); d.room('hall'); const list = $('list');
  for (const [key, title] of Object.entries(GROUPS)) {
    const names = Object.keys(SHOTS).filter((n) => SHOTS[n].group === key);
    if (names.length)
      list.append(el('h2', { textContent: title }),
        el('p', {}, ...names.map((n) => el('button', { textContent: n, onclick: () => press(n) }))));
  }
  list.append(el('h2', { textContent: 'Machines that keep running' }), ...Object.keys(RUNS).map(machineRow));
  recordings(list);
  const pick = (id, values, set) => {
    const s = el('select', { onchange: () => set(s.value) }, ...values.map((v) => el('option', { textContent: v, value: v })));
    $('knobs').append(el('label', {}, `${id} `, s));
    return s;
  };
  const slide = (id, min, max, value, set) => {
    const s = el('input', { type: 'range', min, max, step: (max - min) / 100, value, oninput: () => set(+s.value) });
    $('knobs').append(el('label', {}, `${id} `, s));
  };
  pick('material', Object.keys(STUFF), (v) => { knobs.material = v; });
  slide('force', 0, 1, 0.6, (v) => { knobs.force = v; });
  slide('size (m, left: as usual)', 0, 1.5, 0, (v) => { knobs.size = v; });
  slide('speed', 1, 5, 1, (v) => { knobs.speed = v; });
  slide('distance', 0.3, 10, 1, (v) => { knobs.away = v; put(); }); slide('left to right', -1, 1, 0, (v) => { knobs.side = v; put(); });
  pick('voice', ['bunny', 'bear', 'cat', 'frog', 'bird', 'robot', 'dragon', 'ghost', 'crab', 'whale', 'cactus', 'crystal'],
    (v) => { knobs.body = v; });
  pick('mood', FEELINGS, (v) => { knobs.mood = v; });
  pick('room', ['hall', 'store', 'box', 'yard'], (v) => d.room(v));
  pick('stage', ['shop', 'fight', 'yard'], (v) => d.setStage(v));
  pick('weather', ['now and then', 'rain', 'dry'], (v) => d.rain({ rain: true, dry: false }[v]));
  for (const [key, title] of Object.entries(GROUPS)) slide(title, 0, 1, d.volume(key), (v) => d.volume(key, v));
  $('scenes').append(...Object.keys(SCENES).map((n) => el('button', { textContent: `scene: ${n}`, onclick: () => perform(n) })));
  show('hammer', {});
}

/** Every recording by itself, as it was delivered: no room, no level of the game, nothing beside it. For finding one that is wrong */
async function recordings(list) {
  const all = await fetch('/sounds/sounds.json').then((a) => (a.ok ? a.json() : []), () => []), kinds = new Map(); let on = null;
  for (const one of all) kinds.set(one.name, [...(kinds.get(one.name) ?? []), one]);
  const listen = async (one, button) => {
    const at = desk().start() && desk().at, same = on?.button === button; on?.source.stop(); on = null; if (!at || same) return;
    const heard = await at.decodeAudioData(await (await fetch(`/sounds/${one.file}`)).arrayBuffer()), source = at.createBufferSource(), g = at.createGain();
    // 96,000 samples a second are written as if they were 48,000. A loop goes round until it is pressed again
    source.buffer = heard; source.playbackRate.value = (one.rate ?? 48000) / 48000; g.gain.value = 10 ** ((-20 - one.lufs) / 20);
    if (one.loop) Object.assign(source, { loop: true, loopStart: one.loop / 48000, loopEnd: (one.loop + one.samples) / 48000 });
    source.connect(g).connect(at.destination); source.start(0, one.loop ? one.loop / 48000 : 0);
    on = { source, button }; button.classList.add('on'); source.onended = () => button.classList.remove('on');
  };
  list.append(el('h2', { textContent: `The ${all.length} recordings, each by itself` }), ...[...kinds].map(([name, row]) => el('p', { textContent: `${name} ` },
    ...row.map((one) => { const b = el('button', { textContent: one.file.slice(name.length).replace(/^_|\.ogg$/g, '').replaceAll('_', ' ') || 'play' }); b.onclick = () => listen(one, b); return b; }))));
}

/** Plays a scene aloud, on the page's own desk */
function perform(name) {
  const d = desk(), scene = SCENES[name];
  d.start();
  d.setStage(scene.stage);
  d.room(scene.room);
  d.listen(eyeAt(scene.eye));
  for (const [t, act] of scene.acts) setTimeout(() => act(d), t * 1000);
  setTimeout(() => { d.setStage('shop'); d.room('hall'); d.listen(eyeAt([0, 0, 0])); }, scene.seconds * 1000);
}

// --- sheets ----------------------------------------------------------------------------------------------------------

async function sheet(which) {
  const names = GROUPS[which] ? Object.keys({ ...SHOTS, ...RUNS }).filter((n) => (SHOTS[n] ?? RUNS[n]).group === which) : which.split(',');
  document.body.className = 'sheet';
  const host = $('sheet'), out = {};
  for (const name of names) {
    const made = make(name, name === 'voice' ? { look: { body: 'bunny' }, mood: 'pleased' } : {}, SR, 5), m = measure(made.channels, SR),
      c = el('canvas', { width: 300, height: 170 });
    out[name] = m;
    host.append(el('figure', {}, c,
      el('figcaption', {}, el('b', { textContent: name }),
        ` ${m.seconds.toFixed(1)} s, ${m.lufs.toFixed(0)} LUFS, crest ${m.crest.toFixed(0)}`)));
    draw(c, made.channels[0], SR);
    await null;
  }
  return out;
}

/** A scene through the real desk with an OfflineAudioContext, in steps of 50 ms. -> { left, right, sr } */
export async function render(name, { before = null } = {}) {
  const scene = SCENES[name], context = new OfflineAudioContext(2, SR * scene.seconds, SR), d = new Desk({ context, local: true });
  d.distant = false;
  d.weather.next = Infinity;
  d.start();
  d.listen(eyeAt(scene.eye));
  d.setStage(scene.stage);
  d.room(scene.room);
  before?.(d);
  const jobs = new Set(), play_ = d.play.bind(d);
  d.play = (...a) => { const s = play_(...a); if (s.ready) { jobs.add(s.ready); s.ready.finally(() => jobs.delete(s.ready)); } return s; };
  const acts = [...scene.acts].sort((a, b) => a[0] - b[0]),
    settle = async () => { await Promise.all(jobs); await new Promise((go) => setTimeout(go, 0)); };
  await new Promise((go) => setTimeout(go, 400));                  // the echo of the room is worked out
  for (let t = 0; t < scene.seconds - 0.05; t += 0.05)
    context.suspend(t)
      .then(async () => { while (acts.length && acts[0][0] <= t + 0.05) acts.shift()[1](d, t); d.tick(0.05); await settle();
        context.resume(); });
  const out = await context.startRendering(); return { left: out.getChannelData(0), right: out.getChannelData(1), sr: SR, desk: d };
}

/** Draws how loud it is from moment to moment, and says it in numbers */
function curve(canvas, channels, sr) {
  const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height, y = (db) => 8 + ((-db - 6) / 60) * (h - 20),
    wide = Math.round(sr * 0.4), values = [];
  for (let k = 0; k + wide < channels[0].length; k += Math.round(sr * 0.1))
    values.push(loudness(channels.map((x) => x.subarray(k, k + wide)), sr, 0.4));
  c.fillStyle = '#12143a'; c.fillRect(0, 0, w, h); c.fillStyle = '#9aa3d8'; c.font = '12px "National Park"';
  for (const db of [-10, -20, -30, -40, -50, -60]) { c.fillRect(0, y(db), w, 0.5); c.fillText(`${db} LUFS`, 4, y(db) - 2); }
  c.strokeStyle = '#e8ebee';
  c.lineWidth = 1.5;
  c.beginPath();
  values.forEach((v, k) => c.lineTo((k / values.length) * w, y(Math.max(-66, v))));
  c.stroke();
  const sorted = [...values].sort((p, q) => p - q), m = measure(channels, sr);
  return {
    seconds: m.seconds, loudest: +Math.max(...values).toFixed(1), median: +sorted[sorted.length >> 1].toFixed(1),
    quietest: +sorted[0].toFixed(1), whole: +loudness(channels, sr, m.seconds).toFixed(1), peak: +m.peak.toFixed(1), bad: m.bad
  };
}

async function scene(name) {
  document.body.className = 'sheet';
  const { left, right } = await render(name), host = $('sheet'), big = el('canvas', { width: 1500, height: 430 }),
    over = el('canvas', { width: 1500, height: 200 });
  host.append(big, over);
  draw(big, left, SR, { range: 90 });
  const says = curve(over, [left, right], SR);
  host.append(el('p', { textContent: `scene ${name}: ${JSON.stringify(says)}` }));
  return says;
}

window.lab = { SCENES, eyeAt, Desk, sheet, scene, render, measure, loudness, draw, curve, make, desk };
window.ready =
  document.fonts.ready.then(() => (ask.get('sheet') ? sheet(ask.get('sheet')) : ask.get('scene') ? scene(ask.get('scene')) : page()));
window.ready.catch((error) => { console.error(error); });
