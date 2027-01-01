// What the noisy things of the aisle sound like: horns, bells, a gong, a speaker that laughs. Made from a few oscillators each
// time.
//
//   speak(what, { audio, node, to, noise, gain, pitch })    → seconds it lasts
//
// A voice is a list of notes [from, seconds, hertz, hertz at the end, loudness]. struck: loud at once and dying away; otherwise
// blown:
// held until its end. noise: how much air there is in it. shake: [times a second, how deep] of its loudness, sway: the same of its
// pitch
const ring = (hz, seconds, parts) => parts.map(([times, loud, long]) => [0, seconds * long, hz * times, hz * times, loud]);
const HA = [0, 0.17, 0.34, 0.5, 0.68, 0.9];

export const VOICES = {
  honk: { wave: 'sawtooth', cut: 1500, sharp: 5, gain: 0.5, notes: [[0, 0.13, 370, 330], [0.18, 0.34, 370, 300]] },
  horn: { wave: 'sawtooth', cut: 2600, gain: 0.3, noise: 0.1, notes: [[0, 0.8, 311, 309], [0, 0.8, 370, 368], [0, 0.8, 466, 463]] },
  quack: { wave: 'sawtooth', cut: 1100, sharp: 8, gain: 0.7, notes: [[0, 0.16, 300, 190], [0.2, 0.22, 290, 170]] },
  bell: {
    wave: 'sine', struck: true, gain: 0.34,
    notes: ring(1046, 1.7, [[1, 1, 1], [2.02, 0.5, 0.7], [2.98, 0.35, 0.5], [5.4, 0.2, 0.25]])
  },
  cowbell: { wave: 'square', struck: true, cut: 2600, gain: 0.2, notes: ring(560, 0.42, [[1, 1, 1], [1.5, 0.8, 0.8]]) },
  jingle: {
    wave: 'sine', struck: true, gain: 0.32,
    notes: Array.from({ length: 14 }, (_, k) => [k * 0.055 + 0.02 * (k % 3), 0.22, 3100 + 420 * ((k * 5) % 7), 0, 1 - k * 0.05])
  },
  gong: {
    wave: 'sine', struck: true, slow: 0.05, gain: 0.5,
    notes: ring(98, 4.2, [[1, 1, 1], [1.48, 0.7, 0.9], [2.06, 0.6, 0.75], [2.73, 0.45, 0.6], [3.61, 0.35, 0.45], [5.2, 0.2, 0.3]])
  },
  siren: { wave: 'sawtooth', cut: 2000, gain: 0.36, noise: 0.08, notes: [[0, 1.1, 260, 880], [1.1, 1.3, 880, 300]] },
  // a tune of our own, with one tooth of the comb missing
  music: {
    wave: 'triangle', struck: true, gain: 0.5,
    notes: [1047, 1319, 1568, 1319, 1760, 1568, 1175, 0, 1047].map((hz, k) => [k * 0.21, 0.7, hz, hz]).filter(([, , hz]) => hz)
  },
  whistle: {
    wave: 'triangle', gain: 0.24, noise: 0.35, sway: [6, 0.008],
    notes: [[0, 0.9, 880, 932], [0.02, 0.88, 1109, 1175], [0.03, 0.87, 1319, 1397]]
  },
  roar: { wave: 'sawtooth', cut: 620, gain: 0.42, noise: 0.7, shake: [27, 0.5], notes: [[0, 1.3, 96, 52], [0, 1.3, 131, 71]] },
  growl: { wave: 'sawtooth', cut: 420, gain: 0.45, noise: 0.25, shake: [22, 0.8], notes: [[0, 1.1, 66, 58]] },
  laugh: {
    wave: 'sawtooth', cut: 950, sharp: 4, gain: 0.95, noise: 0.15,
    notes: HA.map((t, k) => [t, 0.12 + 0.02 * k, 262 - 17 * k, 205 - 17 * k, 1 - k * 0.08])
  },
  fanfare: {
    wave: 'sawtooth', cut: 2300, gain: 0.26,
    notes: [[0, 0.12, 392], [0.15, 0.12, 392], [0.3, 0.12, 392], [0.45, 0.7, 523], [0.45, 0.7, 659], [0.45, 0.7, 784]]
  },
  beep: { wave: 'square', cut: 3200, gain: 0.14, notes: [[0, 0.08, 1480], [0.14, 0.08, 1480]] },
  purr: {
    wave: 'sawtooth', cut: 260, gain: 0.5, noise: 0.2, shake: [25, 0.9], notes: [[0, 0.75, 44, 41], [0.85, 0.85, 47, 42, 0.8]]
  },
};

export function speak(what, { audio, node, to, noise = null, gain = 1, pitch = 1 }) {
  const v = VOICES[what] ?? VOICES.beep, now = audio.currentTime + 0.01,
    end = Math.max(...v.notes.map(([from, long]) => from + long)) / pitch,
    out = node('Gain', { gain: gain * v.gain }), cut = node(
      'BiquadFilter', { type: 'lowpass', frequency: (v.cut ?? 9000) * pitch, Q: v.sharp ?? 0.7 }
    );
  const drive = [];
  cut.connect(out);
  out.connect(to);
  if (v.shake) {
    const [hz, deep] = v.shake, o = node('Oscillator', { frequency: hz * pitch }),
      by = node('Gain', { gain: gain * v.gain * deep * 0.5 });
    o.connect(by).connect(out.gain);
    drive.push(o);
  }
  // the loudness of one note, of a string that is struck or a pipe that is blown
  const shape = (g, from, long, loud) => {
    const up = v.struck ? v.slow ?? 0.003 : Math.min(0.03, long / 4);
    g.setValueAtTime(0.0001, from);
    g.linearRampToValueAtTime(loud, from + up);
    if (!v.struck) g.setValueAtTime(loud, from + Math.max(up, long - 0.07));
    g.exponentialRampToValueAtTime(0.0008, from + long);
  };
  const each = 1 / Math.sqrt(new Set(v.notes.map(([, , hz]) => hz)).size);
  for (const [at, seconds, hz, last, loud = 1] of v.notes) {
    const from = now + at / pitch, long = seconds / pitch, g = node('Gain', { gain: 0 });
    g.connect(cut);
    shape(g.gain, from, long, loud * each);
    const o = node('Oscillator', { type: v.wave });
    o.frequency.setValueAtTime(hz * pitch, from);
    if (last) o.frequency.linearRampToValueAtTime(last * pitch, from + long);
    if (v.sway) {
      const s = node('Oscillator', { frequency: v.sway[0] }), by = node('Gain', { gain: hz * v.sway[1] });
      s.connect(by).connect(o.frequency);
      drive.push(s);
    }
    o.connect(g);
    o.start(from);
    o.stop(from + long + 0.02);
    if (v.noise && noise) {
      const air = node('BufferSource', { buffer: noise, loop: true }), some = node('Gain', { gain: v.noise });
      air.connect(some).connect(g);
      air.start(from);
      air.stop(from + long + 0.02);
    }
  }
  for (const o of drive) {
    o.start(now);
    o.stop(now + end + 0.05);
  }
  setTimeout(() => out.disconnect(), (end + 0.4) * 1000);
  return end;
}
