// What an agent is told about metal that bends, folds and tears. The numbers come out of the same sums as in the fight.
import { dentOf, sectionOfLoops, strengthOf } from '../../core/sections.js';

export const topic = 'bending';
export const title = 'metal that bends, folds and tears; crush zones, hooks and forks (machines from 100 kg)';
export const yard = true;                   // only in matches of the yard

const tube = (b, t) => { const a = b / 2, c = a - t; return sectionOfLoops([[[-a, -a], [a, -a], [a, a], [-a, a]], [[-c, -c], [-c, c], [c, c], [c, -c]]]); };
const kN = (N) => Math.round(N / 1000), mm = (x) => x.toFixed(x < 9.5 ? 1 : 0);

/** What a rail of each size does: [size, wall, kg a metre, folds at kN, a metre out from where it is held it bends at kN]. */
function rails(MATERIALS) {
  return [[50, 2], [50, 4], [80, 4], [100, 5], [120, 8]].map(([b, t]) => {
    const s = tube(b, t), k = strengthOf(s, MATERIALS['steel-mild'], b);
    return `   ${b} x ${b} x ${t}: ${(s.area * 0.00785).toFixed(1)} kg/m, folds at ${kN(k.fold)} kN and takes ${Math.round(k.fold * 0.65 / 1000)} kJ for each metre it had, bends at ${mm(k.M1 / 1e6)} kN held a metre away`;
  }).join('\n');
}

function dents(MATERIALS) {
  const row = (name, t, J) => { const d = dentOf(MATERIALS[name], t, { J, a: 12, R: 75 }); return d.torn ? 'goes through' : `${mm(d.deep)} mm`; };
  return [['al6061', 3], ['steel-mild', 3], ['ar500', 3], ['ar500', 8]].map(([m, t]) => `   ${t} mm ${m}: 200 J ${row(m, t, 200)}, 1 kJ ${row(m, t, 1000)}, 5 kJ ${row(m, t, 5000)}`).join('\n');
}

function bought(core) {
  const list = Object.values(core.COMPONENTS ?? {}).filter((c) => c.bends).map((c) => c.id);
  const some = list.length ? ` These bend like your own metal: ${list.slice(0, 12).join(', ')}${list.length > 12 ? ` and ${list.length - 12} more` : ''}.` : '';
  return `BOUGHT PARTS are lumps (motors, axles, batteries): they don't bend, only what holds them gives.${some}`;
}

export function text({ core }) {
  const { MATERIALS } = core;
  return `METAL THAT GIVES
From 100 kg up a machine is not one stiff lump. Whatever you cut from metal bends where it is weakest, folds when it is pushed on end, tears when it has been stretched too far, and stays that way: wheels then stand askew, belts come off, a rotor scrapes. Below 100 kg parts are too stiff for their weight and nothing of this matters.

FOLDING IS GOOD. 1.8 t at 30 km/h are 62 kJ. In a stiff frame they come back as 7 MN and break bolts everywhere; in rails that fold they are gone after 5 cm. Square tube of mild steel:
${rails(MATERIALS)}
So put two or four straight rails of thin wall in front, welded at both ends, and stiff ones where motors, batteries and the axle of the weapon sit. A rail that is already bent holds half as much and less with every blow. Solid bar doesn't fold, it bends.

WHAT BENDS FIRST. A long part held at one end; a part with a hole or a cut across it (half the width left is a quarter of the strength, not half); a plate that only its edges hold. Depth counts most: the same metal twice as high carries twice the load, a tube five times what a flat strip of its weight does. Brace a cantilever with a triangle, or close the frame with a crossbar. Joints count too: a weld is as strong as it is long, four M10 hold about ${kN(4 * 58 * 1040 * 0.6)} kN sideways.

DENTS. A blunt blow in the middle of a free sheet:
${dents(MATERIALS)}
A dent changes the look and what the sheet scrapes on, not the machine. Hard plates (ar500) dent least and crack rather than stretch.

CATCHING. Everything that crosses holds, because it is in the way: a fork under a plate lifts it, a tooth behind a crossbar pulls the whole machine along, two frames can hang in each other. Nothing is glued. It comes out the way it went in, or when something bends or rips. A lip of 10 to 15 mm at the end of a fork keeps the other one from sliding off. If you don't want to be caught: smooth sides, no gap wider than a hand under your edges, no bare crossbars. What sticks in you also holds them: brake, or push the other way.

${bought(core)}`;
}
