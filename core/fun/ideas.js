// Ideas for a robot, only for somebody who asks. They go by what is there: how large the free sides are and what is not worn yet.
// No marks, no
// taste: a list one can take from or leave.
//   ideasFor({ items, links }, design, turn)  → text. turn: how often it was asked, so that the next answer is another one
import { SHORT } from '../name.js';
import { FAMILIES, LOOKS } from './list.js';
import { sceneOf } from './place.js';
import { placesOf } from './places.js';
import { SCHEMES } from './schemes.js';
import { listed, round } from './words.js';

const FOR = {
  top: [
    'bobble-hat', 'dragon-horns', 'fin-back', 'beacon', 'crown', 'rubber-duck', 'mohawk', 'flag', 'cat-ears', 'spoiler', 'cape',
    'lettering'
  ],
  front: ['googly-eyes', 'moustache', 'led-matrix', 'row-of-teeth', 'headlamp', 'clown-nose', 'glow-eye', 'eyes-angry'],
  left: ['flames', 'lettering-outlined', 'stripes', 'feather-wing', 'number', 'scale-pattern', 'checkers', 'bat-wing'],
  back: ['number-plate', 'fox-tail', 'exhausts', 'lizard-tail', 'streamers', 'stencil-lettering'],
};
const NAMES = { top: 'top', front: 'front', left: 'left side', back: 'back' };

export function ideasFor({ items, links }, design, turn = 0) {
  const scene = sceneOf({ items: items.filter((i) => !i.sticker && i.mesh), links }),
    worn = new Set((design.looks ?? []).map((l) => l.use)), out = [], places = new Map(placesOf(scene).map((p) => [p.side, p.fields.find((f) => !f.turns) ?? p.fields[0]]));
  for (const [side, uses] of Object.entries(FOR)) {
    const place = places.get(side); if (!place) continue;
    const free = uses.filter((u) => LOOKS[u] && !worn.has(u)), use = free[(turn * 2 + out.length) % free.length],
      other = free[(turn * 2 + 1 + out.length) % free.length];
    if (!use) continue;
    const ask = {
      use, on: place.on, face: side, ...(side === 'left' || /eye|horn|wing|ear/.test(use) ? { both: true } : {}),
      ...('text' in LOOKS[use].takes ? { text: design.name ?? SHORT.toUpperCase() } : {})
    };
    out.push(`The ${NAMES[side]}: ${place.on} has ${place.free.w} x ${place.free.h} mm free. ${LOOKS[use].name}, for example: ${JSON.stringify(ask)}${other && other !== use ? `. Or ${LOOKS[other].name.toLowerCase()}` : ''}.`);
  }
  const schemes = Object.entries(SCHEMES), some = [0, 1, 2].map((k) => schemes[(turn * 3 + k) % schemes.length]);
  const fresh = FAMILIES.filter((f) => !f.ids.some((id) => worn.has(id))).map((f) => f.family);
  return [
    ...out,
    `Whole outfits in one call: ${some.map(([id, s]) => `${id} (${s.say ?? s.name})`).join(', ')}, and ${schemes.length - 3} more.`,
    fresh.length ? `Shelves you have taken nothing from: ${listed(fresh, 8)}.` : ''
  ].filter(Boolean).join('\n');
}
