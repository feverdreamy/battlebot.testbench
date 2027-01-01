// What hands do when they talk, think, wait or are glad. Taken over from Siliconbox and given longer arms.
// Each is a script for Play (motion.js) that yields what both hands want in this frame. rel is [right, up, forward] of the body, in bodies.
import { any, between, clamp, smooth, V } from './motion.js';

const BODY = 0.068;                                   // the gestures were written down for a body of this radius
const other = (k) => (k === 'R' ? 'L' : 'R'), sideOf = (k) => (k === 'R' ? 1 : -1);
const hump = (a, b, u) => smooth(0, a, u) * (1 - smooth(1 - b, 1, u));
const put = (want) => ({ ...want, rel: want.rel.map((x) => x / BODY) });
const both = (of) => ({ R: put(of(1)), L: put(of(-1)) });
const one = (k, a, b = null) => ({ [k]: put(a), ...(b ? { [other(k)]: put(b) } : {}) });

// w: the worker. Its figure says where it is; w.fx draws the marks
export const GESTURES = {
  *wave(w, { seconds = between(1.4, 2.1), hand = any(['R', 'L']) } = {}) {
    const s = sideOf(hand), f = between(8.5, 12), wide = between(0.32, 0.5), high = between(0.035, 0.085);
    for (let t = 0; t < seconds;) {
      const a = Math.sin(t * f) * wide * hump(0.25, 0.2, t / seconds) + s * 0.12;
      t += yield one(hand, { rel: [s * 0.128 + Math.sin(a) * 0.062, high - 0.03 + Math.cos(a) * 0.062, 0.055], up: [Math.sin(a) * 1.15, Math.cos(a), 0.06], palm: [s * -0.12, 0, 1], pose: wide > 0.42 ? 'spread' : 'open' });
    }
  },

  *think(w, { seconds = between(2.2, 4) } = {}) {
    const hand = any(['R', 'L']), s = sideOf(hand), f = between(4.5, 6.5);
    let mark = 0.7;
    for (let t = 0; t < seconds;) {
      const tap = Math.max(0, Math.sin(t * f)) * smooth(0.1, 0.6, Math.sin(t * 1.1 + s));
      if (t > mark) { mark = t + between(1.8, 3); if (!w.quiet) w.mark('ask', { size: 0.045 }); }
      t += yield one(hand, { rel: [s * 0.030, -0.082 - tap * 0.007, 0.082], up: [-s * 0.25, 1, -0.08], palm: [-s * 0.8, 0, -0.6], pose: 'point' }, { rel: [-s * 0.062, -0.122, 0.052], up: [s, 0.12, 0.25], palm: [0, 1, -0.1], pose: 'loose' });
    }
  },

  *clap(w, { times = 3 + Math.floor(Math.random() * 3) } = {}) {
    const beat = between(0.25, 0.34);
    for (let i = -1; i < times; i++) for (let t = 0, hit = i < 0; t < beat;) {
      const u = t / beat, open = i < 0 ? 1 : u < 0.38 ? 1 - (u / 0.38) ** 2 : smooth(0.5, 1, u), d = 0.0092 + 0.055 * open;
      if (!hit && u > 0.38) { hit = true; w.fx.mark('burst', w.at([0, -0.026, 0.118]), { size: 0.075, life: 0.22, rise: 0, tint: w.tint }); w.sound?.('clap'); }
      t += yield both((s) => ({ rel: [s * d, -0.058 + (s > 0 ? 0.005 : 0) * (1 - open), 0.092], up: [s * (0.55 * open - 0.06), 1, 0.38], palm: [-s, 0, 0.25 * open], pose: 'flat', k: 2.6, touch: 1 }));
    }
  },

  *shrug(w, { seconds = between(1, 1.5) } = {}) {
    const high = between(0.01, 0.035);
    for (let t = 0; t < seconds;) {
      const e = hump(0.22, 0.22, t / seconds);
      w.figure.tilt = 0.12 * e;
      t += yield both((s) => ({ rel: [s * (0.118 + 0.014 * e), high * e - 0.035, 0.055], up: [s * 0.85, 0.42, 0.30], palm: [-s * 0.15, 0.70, 0.72], pose: 'lift' }));
    }
    w.figure.tilt = 0;
  },

  *thumbs(w, { seconds = between(1, 1.5), hand = any(['R', 'L']) } = {}) {
    const s = sideOf(hand);
    for (let t = 0; t < seconds;) {
      const e = Math.exp(-Math.max(0, t - 0.28) * 7) * Math.sin(Math.max(0, t - 0.28) * 24) * smooth(0.26, 0.32, t);
      t += yield one(hand, { rel: [s * 0.108, 0.004 + 0.012 * e, 0.088], up: [-s * 0.62, -0.05, 0.80], th: [s * 0.10 + 0.1 * e, 1, 0], pose: 'thumbs' });
    }
  },

  *cheer(w, { seconds = between(1.6, 2.3) } = {}) {
    const f = between(9, 12), n = any(['fist', 'spread', 'open']);
    let hop = 0.12;
    w.figure.glad = 1.6;
    for (let t = 0; t < seconds;) {
      const e = hump(0.16, 0.25, t / seconds), b = Math.abs(Math.sin(t * f * 0.5));
      if (t > hop) { hop = t + 0.55; w.figure.vel.z += 0.75; w.figure.bump(-0.8); w.mark(any(['star', 'burst']), { size: 0.05, spread: 0.3 }); }
      t += yield both((s) => ({ rel: [s * (0.105 + 0.012 * Math.sin(t * f + s)), -0.02 + e * (0.095 + 0.028 * b), 0.04], up: [s * 0.28, 1, 0.05], palm: [-s * 0.15, 0, 1], pose: n, k: 1.6 }));
    }
  },

  *sulk(w, { seconds = between(2, 3) } = {}) {
    let sigh = 0.5;
    for (let t = 0; t < seconds;) {
      w.figure.sad = Math.max(w.figure.sad, hump(0.12, 0.2, t / seconds));
      if (t > sigh) { sigh = 99; w.figure.bump(-1.2); w.mark('sweat', { size: 0.05 }); }
      t += yield both((s) => ({ rel: [s * 0.088, -0.128 - 0.006 * Math.sin(t * 1.6), 0.04], up: [-s * 0.05, -1, 0.2], palm: [-s, 0, -0.1], pose: 'loose', k: 0.7 }));
    }
  },

  // while it speaks: showing, beating time, pointing out
  *talk(w, { seconds = 99 } = {}) {
    let all = 0, ph = 0;
    while (all < seconds && w.figure.talk > 0.02) {
      const k = any(['R', 'L', 'both', 'both']), T = between(0.55, 1.15), kind = any(['show', 'show', 'beat', 'wide']), a = [between(0.105, 0.13), between(-0.055, 0.015), between(0.06, 0.092)], n = 1 + Math.floor(Math.random() * 2);
      ph++;
      for (let t = 0; t < T;) {
        const b = Math.sin(clamp((t - 0.16) / (T - 0.16), 0, 1) * Math.PI * n), e = b * b, out = {};
        for (const [q, s] of [['R', 1], ['L', -1]]) {
          if (k !== q && k !== 'both') continue;
          const rel = [s * (a[0] + (kind === 'wide' ? 0.022 * e : 0)), a[1] + (kind === 'show' ? 0.018 : -0.016) * e, a[2] + 0.012 * e];
          out[q] = put(kind === 'show' ? { ph, rel, up: [s * 0.72, 0.62, 0.32], palm: [-s * 0.28, 0.55, 0.78], pose: 'lift' } : kind === 'wide' ? { ph, rel, up: [s * (0.3 + 0.3 * e), 1, 0.1], palm: [-s * 0.3, 0.1, 1], pose: e > 0.4 ? 'spread' : 'open' }
            : { ph, rel, up: [s * 0.12, 0.92, 0.45], palm: [-s * 0.5, -0.1, 0.85], pose: 'pinch' });
        }
        const dt = yield out;
        t += dt; all += dt;
      }
    }
  },

  *stretch(w, { seconds = between(1.9, 2.7) } = {}) {
    for (let t = 0; t < seconds;) {
      const e = Math.sin(Math.PI * clamp(t / seconds, 0, 1)) ** 0.8, shake = 0.004 * Math.sin(t * 22) * smooth(0.7, 1, e);
      t += yield both((s) => ({ rel: [s * (0.092 + e * 0.038) + shake, -0.01 + e * 0.118, 0.035 - 0.03 * e], up: [s * (0.12 + e * 0.40), 1, -0.12 * e], palm: [-s * 0.2, 0.05, 1], pose: e > 0.5 ? 'spread' : 'loose' }));
    }
  },

  *twiddle(w, { seconds = between(1.8, 3.2) } = {}) {
    const f = between(7, 10) * any([-1, 1]);
    for (let t = 0, a = 0; t < seconds;) {
      const dt = yield both((s) => ({ rel: [s * 0.037, -0.066 + s * Math.sin(a) * 0.0088, 0.098 + s * Math.cos(a) * 0.0088], up: [-s, 0.10, 0.16], palm: [0, -0.35, -1], pose: 'point', k: 1.6, touch: 1 }));
      t += dt; a += dt * f * hump(0.2, 0.2, t / seconds);
    }
  },

  // rubs the hands together: let us begin
  *dust(w, { seconds = between(0.9, 1.4) } = {}) {
    const f = between(12, 16);
    for (let t = 0; t < seconds;) {
      const q = Math.sin(t * f) * smooth(0.2, 0.35, t);
      t += yield both((s) => ({ rel: [s * 0.0098, -0.062 + s * q * 0.015, 0.092 + s * 0.002], up: [-s * 0.12, 1, 0.45], palm: [-s, 0, 0], pose: 'flat', touch: 1 }));
    }
  },

  // a hand over the eyes, looking at something further off
  *shade(w, { seconds = between(1.8, 3) } = {}) {
    const hand = any(['R', 'L']), s = sideOf(hand);
    for (let t = 0; t < seconds;) t += yield one(hand, { rel: [s * (0.052 + 0.006 * Math.sin(t * 1.7)), 0.072, 0.082], up: [-s, 0.10, 0.18], palm: [0, -0.9, -0.42], pose: 'flat' });
  },

  *sleep(w, { seconds = 1e9 } = {}) {
    let mark = 1.5;
    for (let t = 0; t < seconds;) {
      const b = Math.sin(t * 1.1) * 0.0025;
      if (t > mark) { mark = t + between(1.6, 2.6); w.mark('z', { size: 0.03 + Math.random() * 0.02, life: 1.8, rise: 0.22, side: 0.6 }); }
      t += yield { R: put({ rel: [0.030, -0.092 + b, 0.05], up: [-1, 0.06, 0.12], palm: [0, 1, 0.12], pose: 'flat', touch: 1 }), L: put({ rel: [-0.028, -0.108 + b, 0.052], up: [1, 0.1, 0.12], palm: [0, 1, 0.12], pose: 'flat', touch: 1 }) };
    }
  },

  *point(w, { at, seconds = between(1.1, 1.8) } = {}) {
    const to = V().copy(at), d = V(), f = w.figure, hand = d.copy(to).sub(f.pos).dot(f.right) > 0 ? 'R' : 'L', s = sideOf(hand), beat = between(6, 9);
    for (let t = 0; t < seconds;) {
      d.copy(to).sub(f.pos).addScaledVector(f.right, s * 0.06);
      const l = d.length() || 1, r = f.radius * (1.75 + 0.26 * smooth(0.2, 0.42, t) - 0.15 * Math.sin(t * beat) * hump(0.3, 0.3, t / seconds)), p = V().copy(f.pos).addScaledVector(d, r / l).addScaledVector(f.right, s * 0.06);
      t += yield { [hand]: { at: p, up: V().copy(d).divideScalar(l), palm: [-s * 0.45, -0.9, 0], pose: 'point' } };
    }
  },
};
