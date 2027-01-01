// Everything that is written. text, face, curve, slant, space and fit mean the same everywhere; size is the height of a capital.
import { Pen } from './pen.js';

const field = (size, text, more = 1) => [size * (text.length * 1.15 + 2) * more, size * 2.2];
const lines = (text) => String(text).split('|').map((t) => t.trim()).filter(Boolean).slice(0, 6);

// A line of letters on a pen just large enough for it
function written({ size, takes, colours }, options, finish = 'vinyl') {
  const all = lines(takes.text || 'NAME'), wide = Math.max(...all.map((t) => t.length)),
    p = new Pen(...field(size, 'x'.repeat(wide)).map((v, k) => v * (k ? all.length : 1)));
  let most = 0;
  all.forEach((text, k) => {
    most = Math.max(
      most,
      p.text(
        text,
        {
          face: takes.face
            ?? 'park', size, y: ((all.length - 1) / 2 - k) * size
              * 1.4, curve: takes.curve, slant: takes.slant, space: takes.space, fit: takes.fit, colour: colours[0], finish,
                ...options
        }
      )
    );
  });
  return trimmed(p);
}

/** Cuts the sheet down to what is on it */
export function trimmed(p, margin = 1) {
  let [w, h] = [0, 0];
  for (const l of p.layers) for (const loop of l.loops) for (const [x, y] of loop) {
    w = Math.max(w, Math.abs(x));
    h = Math.max(h, Math.abs(y));
  }
  p.w = 2 * (w + margin); p.h = 2 * (h + margin); return p.done();
}

export const letters = {
  lettering: (s) => written(s, {}),
  'raised-letters': (s) => written(s, {}),        // only their outlines: ../../../client/fun/graphics/plates.js casts them
  'lettering-outlined': (s) => written(s, { outline: [s.size * 0.09, s.colours[1]] }),
  'lettering-block': (s) => written(
    s, { outline: [s.size * 0.07, s.colours[1]], shadow: [s.size * 0.17, -s.size * 0.17, s.colours[2]] }
  ),

  number({ size, takes, colours }) {
    const r = size * 0.98, p = new Pen(r * 2.1, r * 2.1), text = String(takes.text || '7');
    if (takes.shape === 'disc') {
      p.fill(colours[1], p.circle(r));
      p.fill(colours[0], p.cut(p.circle(r * 0.95), p.circle(r * 0.91)));
    }
    if (takes.shape === 'square') {
      p.fill(colours[1], p.rect(r * 2, r * 1.7, { r: r * 0.12 }));
      p.fill(colours[0], p.cut(p.rect(r * 1.9, r * 1.6, { r: r * 0.09 }), p.rect(r * 1.82, r * 1.52, { r: r * 0.07 })));
    }
    p.text(text, { face: takes.face, size: size * (text.length > 2 ? 0.8 : 1), fit: r * 1.5, colour: colours[0] });
    return trimmed(p);
  },

  'brush-lettering'({ size, takes, colours, rnd }) {
    const text = String(takes.text || 'NAME'), p = new Pen(...field(size, text)),
      width = p.text(text, { face: 'brush', size, curve: takes.curve, fit: takes.fit, colour: colours[0], finish: 'brush' });
    const n = Math.round(takes.drips * text.length * 1.6);
    for (let k = 0; k < n; k++) {
      const x = (rnd() - 0.5) * width * 0.94, long = size * (0.25 + rnd() * 0.7), t = size * (0.035 + rnd() * 0.03);
      p.fill(
        colours[0],
        p.join(
          p.stroke([[x, -size * 0.36], [x, -size * 0.36 - long]], (q) => t * (1.1 - q * 0.4)),
          p.circle(t * 0.72, x, -size * 0.36 - long)
        ),
        { finish: 'brush' }
      );
    }
    return trimmed(p);
  },

  'stencil-lettering': (s) => {
    const p = new Pen(...field(s.size, s.takes.text));
    lines(s.takes.text || 'UNIT 7').forEach((t, k, all) => softText(p, t, s, ((all.length - 1) / 2 - k) * s.size * 1.4));
    return trimmed(p);
  },

  chalk({ size, takes, colours }) {
    const p = new Pen(...field(size, takes.text));
    lines(takes.text || 'BACK SOON').forEach(
      (t, k, all) => p.text(
        t, { face: 'marker', size, y: ((all.length - 1) / 2 - k) * size * 1.5, fit: takes.fit, colour: colours[0], finish: 'chalk' }
      )
    );
    return trimmed(p);
  },
};

function softText(p, text, { size, takes, colours }, y) {
  // the letters on a pen of their own first, so that they can be sprayed as one shape
  const q = new Pen(p.w, p.h); q.text(text, { face: 'stencil', size, y, fit: takes.fit, colour: '#000000' });
  p.written = true; p.fill(colours[0], q.layers[0].loops, { finish: 'spray', soft: takes.soft * size * 0.05 });
}
