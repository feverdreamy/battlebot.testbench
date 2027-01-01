// A paint a shade lighter or darker, and the lamp that hangs over a room
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { ball, rod, tube, turn } from './kit.js';
import { lamp, roofAt } from './plan.js';

export function tone(hex, k) {                              // the same paint, another day
  const n = parseInt(hex.slice(1), 16);
  return '#' + [16, 8, 0].map((b) => Math.max(0, Math.min(255, Math.round(((n >> b) & 255) * k))).toString(16).padStart(2, '0')).join('');
}

export function pendant(s, [x, y, z], colour, power = 8) {
  const top = roofAt(x) - 0.03;
  s.within({ at: [x, y, z] }, () => {
    s.add(turn([
      [0.235, -0.115], [0.242, -0.112, 0.003], [0.222, -0.055, 0.05], [0.10, 0.060, 0.05], [0.052, 0.085, 0.01],
      [0.050, 0.150, 0.012], [0, 0.156]
    ], { sides: 48, steps: 5 }), { stuff: 'enamel', colour, lux: 90, wob: 0.0008, ink: 0.004 });
    s.add(turn([
      [0.235, -0.115], [0.214, -0.056, 0.05], [0.094, 0.052, 0.05], [0, 0.062]
    ].reverse(), { sides: 48, steps: 5, inside: true }), { stuff: 'enamel', colour: '#f4efe2', lux: 90, wob: 0.0008 });
    s.add(ball(0.046, 24), { stuff: 'glow', colour: '#ffd29a', glow: 9, at: [0, 0, -0.045], light: false });
    s.add(rod(0.026, 0.05), { stuff: 'brass', colour: '#c79a45', at: [0, 0, 0.012], lux: 40 });
    s.add(tube([
      [0, 0, 0.15], [0.004, 0.002, (top - z) * 0.5], [0, 0, top - z]
    ], 0.0075, { sides: 8, step: 0.12, tension: 0.2 }), { stuff: 'canvas', colour: C.ink, lux: 30 });
  });
  lamp([x, y, z - 0.07], power, undefined, 0.05);
}
